import {
  Battle,
  Dex,
  type Pokemon as SimPokemon,
  Teams,
} from "pokemon-showdown";
import { damageRolls } from "@/lib/damage/oracle";
import { VGC_LEVEL } from "@/lib/pokemon/stats";
import {
  ActivePokemonView,
  BattleMember,
  BattleSpec,
  BattleView,
  BenchPokemonView,
  LogEntry,
  MoveView,
  RequestView,
  SideView,
} from "./types";

/**
 * The arena's battle engine: a replay, not a session.
 *
 * A Showdown battle is a pure function of `(format, seed, both teams, the ordered
 * list of choices)`. Rather than holding a live `BattleStream` in server memory —
 * which cannot survive a serverless invocation and cannot be unit tested — every
 * request rebuilds the battle from stored inputs and feeds the choices back in.
 * Forty `choose()` calls is single-digit milliseconds.
 *
 * That buys four things at once: no sticky server state, bit-exact determinism
 * (invariant 5 extends to the arena), resumability, and turn-by-turn review for
 * free — a past position is just a replay truncated early.
 *
 * Server-only: `pokemon-showdown` is a `serverExternalPackages` entry.
 */

export type ReplayResult = {
  battle: Battle;
  /** Choices that the engine actually accepted, which may be fewer than supplied. */
  accepted: string[];
  /** Set when a stored choice was rejected, which means the replay diverged. */
  rejected?: { index: number; choice: string; reason: string };
};

/**
 * Normalizes a team to the format's level.
 *
 * `Battle` does not apply `adjustLevel` — that happens in `TeamValidator`, and
 * `sim/pokemon.js` simply reads `set.level`. A team handed straight to
 * `setPlayer` keeps whatever level it carries, so random-battle opponents would
 * arrive at level 48-52 in a level-50 format and every damage number would
 * disagree with the benchmarks.
 */
function packTeam(members: BattleMember[], formatId: string): string {
  const level = levelFor(formatId);
  return Teams.pack(
    members.map((member) => ({
      name: "",
      species: member.displayName,
      item: member.set.item ?? "",
      ability: member.set.ability ?? "",
      moves: [...member.set.moves],
      nature: member.set.nature ?? "Serious",
      evs: member.set.evs,
      ivs: {
        hp: 31,
        atk: 31,
        def: 31,
        spa: 31,
        spd: 31,
        spe: 31,
        ...member.set.ivs,
      },
      gender: "",
      shiny: false,
      level,
      happiness: 255,
      pokeball: "",
      hpType: "",
      gigantamax: false,
      dynamaxLevel: 10,
      teraType: member.set.teraType ?? "",
    })) as never,
  );
}

export function levelFor(formatId: string): number {
  try {
    const ruleTable = Dex.formats.getRuleTable(Dex.formats.get(formatId));
    return ruleTable.adjustLevel ?? ruleTable.maxLevel ?? VGC_LEVEL;
  } catch {
    return VGC_LEVEL;
  }
}

/** How many Pokémon this format brings to the field, from the format itself. */
export function pickedTeamSize(formatId: string): number {
  try {
    const ruleTable = Dex.formats.getRuleTable(Dex.formats.get(formatId));
    return ruleTable.pickedTeamSize ?? ruleTable.maxTeamSize ?? 4;
  } catch {
    return 4;
  }
}

/**
 * Rebuilds a battle and applies the stored choices in order.
 *
 * A rejected choice is reported rather than thrown: it means the stored history
 * no longer matches the engine (a `pokemon-showdown` upgrade, say), and the caller
 * would rather show the battle up to that point than fail the whole page.
 */
export function replay(spec: BattleSpec, choices: string[]): ReplayResult {
  const battle = new Battle({
    formatid: spec.formatId as never,
    seed: spec.seed as never,
    // Strict so a bad choice surfaces as an error instead of silently doing
    // nothing and leaving the replay one turn behind forever.
    strictChoices: true,
  });
  battle.setPlayer("p1", {
    name: "You",
    team: packTeam(spec.player, spec.formatId),
  });
  battle.setPlayer("p2", {
    name: "Opponent",
    team: packTeam(spec.opponent, spec.formatId),
  });

  const accepted: string[] = [];
  for (const [index, choice] of choices.entries()) {
    const side = choice.startsWith("p2|") ? "p2" : "p1";
    const command =
      choice.startsWith("p1|") || choice.startsWith("p2|")
        ? choice.slice(3)
        : choice;
    try {
      battle.choose(side, command);
      accepted.push(choice);
    } catch (error) {
      return {
        battle,
        accepted,
        rejected: {
          index,
          choice,
          reason: error instanceof Error ? error.message : "Rejected choice.",
        },
      };
    }
  }
  return { battle, accepted };
}

/** Prefix a choice with the side that made it, so the stored list is unambiguous. */
export const sideChoice = (side: "p1" | "p2", command: string) =>
  `${side}|${command}`;

/**
 * Splits Showdown's omniscient log into what one side may see.
 *
 * The protocol marks private information with `|split|SIDEID` followed by two
 * lines: the first is what SIDEID sees, the second is what everyone else sees.
 * `Battle` exposes no helper for this, so the filter lives here — and it is the
 * single thing keeping hidden HP values off the opponent's side of the screen.
 */
export function logForSide(log: string[], sideId: "p1" | "p2"): string[] {
  const out: string[] = [];
  for (let index = 0; index < log.length; index += 1) {
    const line = log[index];
    if (!line.startsWith("|split|")) {
      out.push(line);
      continue;
    }
    const owner = line.slice("|split|".length);
    const own = log[index + 1];
    const shared = log[index + 2];
    const chosen = owner === sideId ? own : shared;
    if (chosen !== undefined && chosen !== "") out.push(chosen);
    index += 2;
  }
  return out;
}

const PROTOCOL_LABELS: Record<string, LogEntry["kind"]> = {
  turn: "turn",
  move: "move",
  "-damage": "damage",
  "-heal": "damage",
  faint: "faint",
  "-status": "status",
  "-curestatus": "status",
  "-boost": "status",
  "-unboost": "status",
  "-weather": "field",
  "-fieldstart": "field",
  "-fieldend": "field",
  "-sidestart": "field",
  "-sideend": "field",
  switch: "info",
  drag: "info",
  replace: "info",
  "-crit": "damage",
  "-supereffective": "damage",
  "-resisted": "damage",
  "-immune": "damage",
  "-miss": "info",
  "-fail": "info",
  "-activate": "info",
  "-ability": "info",
  "-item": "info",
  "-enditem": "info",
  "-start": "status",
  "-end": "status",
  "-mega": "info",
  "-terastallize": "info",
  cant: "info",
  win: "info",
  tie: "info",
};

/** "p1a: Kingambit" -> { side, name } */
function parseIdent(value: string | undefined) {
  if (!value) return undefined;
  const [position, name] = value.split(": ");
  return {
    position: position?.trim(),
    side: position?.startsWith("p1")
      ? ("player" as const)
      : ("opponent" as const),
    name: name?.trim() ?? position?.trim() ?? "",
  };
}

/**
 * Turns the wire protocol into sentences a person can read. Deliberately covers
 * the common cases well rather than every message exhaustively; anything
 * unrecognised is dropped instead of leaking raw protocol into the UI.
 */
export function readableLog(lines: string[]): LogEntry[] {
  const entries: LogEntry[] = [];
  let turn = 0;
  for (const line of lines) {
    if (!line.startsWith("|")) continue;
    const parts = line.slice(1).split("|");
    const [tag, ...args] = parts;
    const kind = PROTOCOL_LABELS[tag];
    if (!kind) continue;
    const actor = parseIdent(args[0]);
    const push = (text: string, side?: LogEntry["side"]) =>
      entries.push({ turn, text, kind, side: side ?? actor?.side });
    switch (tag) {
      case "turn":
        turn = Number(args[0]) || turn;
        push(`Turn ${turn}`, undefined);
        break;
      case "move":
        push(`${actor?.name} used ${args[1]}.`);
        break;
      case "-damage": {
        const hp = args[1]?.split(" ")[0] ?? "";
        const percent = hp.includes("/")
          ? `${Math.round((Number(hp.split("/")[0]) / Number(hp.split("/")[1])) * 100)}%`
          : hp === "0"
            ? "0%"
            : hp;
        push(`${actor?.name} dropped to ${percent}.`);
        break;
      }
      case "-heal": {
        const hp = args[1]?.split(" ")[0] ?? "";
        const percent = hp.includes("/")
          ? `${Math.round((Number(hp.split("/")[0]) / Number(hp.split("/")[1])) * 100)}%`
          : hp;
        push(`${actor?.name} healed to ${percent}.`);
        break;
      }
      case "faint":
        push(`${actor?.name} fainted.`);
        break;
      case "switch":
      case "drag":
      case "replace":
        push(`${actor?.name} came in.`);
        break;
      case "-status":
        push(`${actor?.name} was ${args[1]}.`);
        break;
      case "-curestatus":
        push(`${actor?.name} shook off ${args[1]}.`);
        break;
      case "-boost":
        push(`${actor?.name} raised its ${args[1]} by ${args[2]}.`);
        break;
      case "-unboost":
        push(`${actor?.name} had its ${args[1]} lowered by ${args[2]}.`);
        break;
      case "-crit":
        push("A critical hit.");
        break;
      case "-supereffective":
        push("It was super effective.");
        break;
      case "-resisted":
        push("It was resisted.");
        break;
      case "-immune":
        push(`${actor?.name} was immune.`);
        break;
      case "-miss":
        push("The attack missed.");
        break;
      case "-fail":
        push(`It failed for ${actor?.name}.`);
        break;
      case "-weather":
        if (args[0] && args[0] !== "none")
          push(`Weather: ${args[0]}.`, undefined);
        break;
      case "-fieldstart":
        push(`${args[0]?.replace("move: ", "")} went up.`, undefined);
        break;
      case "-fieldend":
        push(`${args[0]?.replace("move: ", "")} ended.`, undefined);
        break;
      case "-sidestart":
        push(
          `${args[1]?.replace("move: ", "")} on ${args[0]?.startsWith("p1") ? "your" : "their"} side.`,
          args[0]?.startsWith("p1") ? "player" : "opponent",
        );
        break;
      case "-sideend":
        push(
          `${args[1]?.replace("move: ", "")} faded from ${args[0]?.startsWith("p1") ? "your" : "their"} side.`,
          args[0]?.startsWith("p1") ? "player" : "opponent",
        );
        break;
      case "-ability":
        push(`${actor?.name}'s ${args[1]}.`);
        break;
      case "-activate":
        push(`${actor?.name}: ${args[1]?.replace("move: ", "") ?? "effect"}.`);
        break;
      case "-item":
        push(`${actor?.name} has ${args[1]}.`);
        break;
      case "-enditem":
        push(`${actor?.name} used its ${args[1]}.`);
        break;
      case "-start":
        push(`${actor?.name}: ${args[1]?.replace("move: ", "") ?? ""}.`);
        break;
      case "-end":
        push(`${actor?.name}: ${args[1]?.replace("move: ", "") ?? ""} ended.`);
        break;
      case "-mega":
        push(`${actor?.name} Mega Evolved.`);
        break;
      case "-terastallize":
        push(`${actor?.name} Terastallized to ${args[1]}.`);
        break;
      case "cant":
        push(`${actor?.name} could not move.`);
        break;
      case "win":
        push(`${args[0]} won.`, undefined);
        break;
      case "tie":
        push("The battle was a tie.", undefined);
        break;
      default:
        break;
    }
  }
  return entries;
}

const spriteFor = (battle: Battle, speciesId: string) => {
  const species = battle.dex.species.get(speciesId);
  return species.exists
    ? `https://play.pokemonshowdown.com/sprites/dex/${species.spriteid}.png`
    : undefined;
};

/** One entry of `request.active[i].moves`. */
type RequestMove = {
  move: string;
  id: string;
  pp?: number;
  maxpp?: number;
  target?: string;
  disabled?: boolean;
};

function activeView(
  battle: Battle,
  mon: SimPokemon | null,
  options: {
    revealed: boolean;
    withMoves: boolean;
    foes: SimPokemon[];
    /**
     * The engine's own move list for this slot. Authoritative when present: a
     * Pokémon locked into a charging move, Choice item, Encore or Disable is
     * offered fewer moves than it knows, and `move 1` then means the first
     * *permitted* move rather than the first slot it owns. Building options from
     * `moveSlots` instead is how you generate illegal choices.
     */
    requestMoves?: RequestMove[];
    /** True when the engine is only offering a subset, so the UI can say why. */
    locked?: boolean;
  },
): ActivePokemonView | undefined {
  if (!mon) return undefined;
  const view: ActivePokemonView = {
    position: `${mon.side.id}${"abc"[mon.position] ?? "a"}`,
    speciesId: mon.species.id,
    displayName: mon.species.name,
    spriteUrl: spriteFor(battle, mon.species.id),
    types: mon.getTypes(),
    level: mon.level,
    hp: mon.hp,
    maxHp: mon.maxhp,
    hpPercent: mon.maxhp ? Math.round((mon.hp / mon.maxhp) * 100) : 0,
    fainted: mon.fainted,
    status: mon.status || undefined,
    boosts: { ...mon.boosts },
    // Open Team Sheets is part of this format's real ruleset, so showing the
    // opponent's ability and item is how the game is actually played.
    ability: options.revealed ? mon.getAbility().name : undefined,
    item:
      options.revealed && mon.item
        ? battle.dex.items.get(mon.item).name
        : undefined,
    stats: { hp: mon.maxhp, ...mon.storedStats },
    revealed: options.revealed,
  };
  if (!options.withMoves) return view;
  view.locked = options.locked;
  // The engine's list wins when we have it; `moveSlots` is only a fallback for
  // frames with no live request, such as a mid-battle review position.
  const source: RequestMove[] =
    options.requestMoves ??
    mon.moveSlots.map((slot) => ({
      move: battle.dex.moves.get(slot.id).name,
      id: slot.id,
      pp: slot.pp,
      maxpp: slot.maxpp,
      disabled: !!slot.disabled,
    }));
  view.moves = source.map((slot) => {
    const move = battle.dex.moves.get(slot.id);
    const owned = mon.moveSlots.find((entry) => entry.id === slot.id);
    const entry: MoveView = {
      id: slot.id,
      name: slot.move || move.name,
      type: move.type,
      category: move.category,
      basePower: move.basePower,
      accuracy: move.accuracy,
      priority: move.priority,
      // Left undefined when the engine offers no target: a locked charging move
      // must be issued without one, so we must not substitute the move's own.
      target: options.requestMoves ? slot.target : move.target,
      pp: slot.pp ?? owned?.pp ?? move.pp,
      maxPp: slot.maxpp ?? owned?.maxpp ?? move.pp,
      disabled: !!slot.disabled,
    };
    // Damage previews come from the live battle, so they include the boosts,
    // items and weather actually in play rather than an idealised recalculation.
    const previews = options.foes.flatMap((foe) => {
      if (foe.fainted) return [];
      const outcome = damageRolls(battle, mon, foe, slot.id, {
        singleTargetRemaining:
          options.foes.filter((f) => !f.fainted).length < 2,
      });
      if (!outcome) return [];
      return [
        {
          targetPosition: `${foe.side.id}${"abc"[foe.position] ?? "a"}`,
          minPercent: outcome.minPercent,
          maxPercent: outcome.maxPercent,
          koText: outcome.koText,
          kos: !outcome.survivesOne,
        },
      ];
    });
    if (previews.length) entry.damage = previews;
    return entry;
  });
  return view;
}

function sideView(
  battle: Battle,
  sideId: "p1" | "p2",
  options: { revealed: boolean; withMoves: boolean },
): SideView {
  const side = sideId === "p1" ? battle.p1 : battle.p2;
  const foes = (sideId === "p1" ? battle.p2 : battle.p1).active.filter(
    (mon): mon is SimPokemon => !!mon,
  );
  const request = side.activeRequest as
    | { active?: ({ moves?: RequestMove[]; trapped?: boolean } | null)[] }
    | undefined;
  return {
    name: side.name,
    active: side.active.map((mon, index) => {
      const slot = request?.active?.[index];
      const requestMoves = slot?.moves;
      return activeView(battle, mon, {
        ...options,
        foes,
        requestMoves,
        // Fewer permitted moves than the Pokémon owns means it is locked into
        // something — a charging move, a Choice item, Encore.
        locked:
          !!requestMoves && !!mon && requestMoves.length < mon.moveSlots.length,
      });
    }),
    bench: side.pokemon.map((mon, index): BenchPokemonView => ({
      speciesId: mon.species.id,
      displayName: mon.species.name,
      spriteUrl: spriteFor(battle, mon.species.id),
      hpPercent: mon.maxhp ? Math.round((mon.hp / mon.maxhp) * 100) : 0,
      fainted: mon.fainted,
      status: mon.status || undefined,
      switchIndex: index + 1,
      active: mon.isActive,
    })),
    conditions: Object.entries(side.sideConditions).map(([id, condition]) => ({
      id,
      name: battle.dex.conditions.get(id).name || id,
      turns: (condition as { duration?: number }).duration,
    })),
  };
}

function requestView(battle: Battle, sideId: "p1" | "p2"): RequestView {
  if (battle.ended) return { kind: "done" };
  const side = sideId === "p1" ? battle.p1 : battle.p2;
  /**
   * A side that has already answered is waiting, even though the engine leaves
   * `activeRequest` in place. Without this check a driver keeps being told the
   * side still owes a decision, and `Side#choose` silently *overwrites* the
   * existing choice rather than erroring — so the AI loop would push the same
   * command forever and the turn would never resolve.
   */
  if (side.isChoiceDone()) return { kind: "wait" };
  const request = side.activeRequest as
    | {
        teamPreview?: boolean;
        maxChosenTeamSize?: number;
        forceSwitch?: boolean[];
        active?: { trapped?: boolean }[];
        wait?: boolean;
      }
    | undefined;
  if (!request || request.wait) return { kind: "wait" };
  if (request.teamPreview)
    return {
      kind: "teampreview",
      maxChosen: request.maxChosenTeamSize ?? pickedTeamSize(battle.format.id),
    };
  if (request.forceSwitch)
    return {
      kind: "switch",
      slots: request.forceSwitch.flatMap((needed, index) =>
        needed ? [{ position: `${sideId}${"abc"[index] ?? "a"}`, index }] : [],
      ),
    };
  if (request.active)
    return {
      kind: "move",
      slots: request.active.map((slot, index) => ({
        position: `${sideId}${"abc"[index] ?? "a"}`,
        canSwitch: !slot?.trapped,
      })),
    };
  return { kind: "wait" };
}

/**
 * The whole battle from one side's perspective, ready to render.
 *
 * `player` always means *the viewer*, so passing "p2" produces the AI's view of
 * the same battle — which is exactly what the policy layer consumes.
 *
 * `withMoves` gates the damage previews because they are the expensive part —
 * sixteen rolls per move per target — and a review frame does not need them.
 * `withFoeMoves` adds the same previews for the other side: legitimate under this
 * format's Open Team Sheets, instructive for a training app, and required by the
 * one-turn search the Tournament AI runs.
 */
export function viewFor(
  battle: Battle,
  sideId: "p1" | "p2" = "p1",
  options: {
    withMoves?: boolean;
    withFoeMoves?: boolean;
    revealOpponent?: boolean;
  } = {},
): BattleView {
  const withMoves = options.withMoves ?? true;
  const withFoeMoves = options.withFoeMoves ?? false;
  const foeId = sideId === "p1" ? "p2" : "p1";
  // Open Team Sheets is in this format's ruleset, so the opponent's sets are
  // legitimately known. The engine reads them from our own stored teams rather
  // than the protocol, which does not carry them at the `sim` layer.
  const revealOpponent = options.revealOpponent ?? true;
  const trickRoom = !!battle.field.getPseudoWeather("trickroom");
  const actives = [...battle.p1.active, ...battle.p2.active].filter(
    (mon): mon is SimPokemon => !!mon && !mon.fainted,
  );
  const speedOrder = actives
    .map((mon) => ({
      position: `${mon.side.id}${"abc"[mon.position] ?? "a"}`,
      displayName: mon.species.name,
      speed: mon.getStat("spe"),
    }))
    .sort((a, b) => (trickRoom ? a.speed - b.speed : b.speed - a.speed));

  const mySide = sideId === "p1" ? battle.p1 : battle.p2;
  const winner = battle.ended
    ? battle.winner === mySide.name
      ? ("player" as const)
      : battle.winner
        ? ("opponent" as const)
        : undefined
    : undefined;

  return {
    turn: battle.turn,
    ended: battle.ended,
    winner,
    request: requestView(battle, sideId),
    player: sideView(battle, sideId, { revealed: true, withMoves }),
    opponent: sideView(battle, foeId, {
      revealed: revealOpponent,
      withMoves: withFoeMoves,
    }),
    field: {
      weather: battle.field.effectiveWeather() || undefined,
      terrain: battle.field.terrain || undefined,
      pseudoWeather: Object.keys(battle.field.pseudoWeather),
    },
    log: readableLog(logForSide(battle.log, sideId)),
    speedOrder,
    trickRoom,
  };
}

/** Releases the battle's listeners once a request is done with it. */
export function dispose(battle: Battle) {
  try {
    battle.destroy();
  } catch {
    // A destroyed-twice battle is harmless; nothing depends on the result.
  }
}
