import { moveName as displayMove } from "@/lib/pokemon/names";
import { createPrng, type Prng } from "./prng";
import { needsTarget as moveNeedsTarget } from "./types";
import type { ActivePokemonView, AiLevel, BattleView, MoveView } from "./types";

/**
 * The arena's opponents.
 *
 * Framework-agnostic on purpose: this consumes a `BattleView` and returns a
 * Showdown choice string, never touching the simulator. That makes every level
 * unit-testable without a battle, and — more importantly — keeps the AI a *pure
 * function of stored state*, which the replay-based engine requires. An AI that
 * consulted the clock or `Math.random()` would make every replay diverge.
 *
 * Three levels, each a real step up rather than a difficulty multiplier:
 *
 * - **Random** picks uniformly among legal actions. The honest baseline.
 * - **Coach** plays the best damage it can see and covers the obvious mistakes,
 *   which is what a human learning the format is trying to beat.
 * - **Tournament** searches one turn ahead over a payoff matrix of both sides'
 *   options, predicts your action from that matrix plus your habits *this game*,
 *   and plays around Protect.
 *
 * Determinism comes from three rules, applied everywhere below: candidates are
 * built in a fixed order, sorted with explicit tie-break keys, and randomness is
 * only ever a last resort from a seeded PRNG.
 */

export type PolicyContext = {
  /** The battle from the AI's own perspective, with both sides' damage previews. */
  view: BattleView;
  level: AiLevel;
  /** The battle seed, so the PRNG is reproducible. */
  seed: string;
  /** How many choices have already been made; separates one decision from the next. */
  choiceIndex: number;
  /** The human's prior choice commands this battle, used to model their habits. */
  opponentHistory: string[];
};

/** A single slot's intended action, before the slots are joined into one command. */
type SlotAction = {
  command: string;
  /** Higher is better. Only meaningful within one slot. */
  score: number;
  /** Which foe position this attacks, when it attacks a single target. */
  targetPosition?: string;
  moveId?: string;
  isProtect: boolean;
  /**
   * Expected share of each target's health removed, keyed by position. A map
   * rather than a single number so spread moves and per-target overkill can both
   * be handled correctly when a whole turn is scored.
   */
  damageByTarget: Record<string, number>;
  /** Total across targets, for ranking one slot's options against each other. */
  expectedDamage: number;
  kos: boolean;
};

const PROTECT_MOVES = new Set([
  "protect",
  "detect",
  "spikyshield",
  "banefulbunker",
  "burningbulwark",
  "silktrap",
  "kingsshield",
  "obstruct",
  "wideguard",
  "quickguard",
]);

const SPEED_CONTROL = new Set([
  "tailwind",
  "trickroom",
  "icywind",
  "electroweb",
  "bulldoze",
  "stringshot",
]);

const FIELD_MOVES = new Set([
  "tailwind",
  "trickroom",
  "sunnyday",
  "raindance",
  "sandstorm",
  "snowscape",
  "electricterrain",
  "grassyterrain",
  "mistyterrain",
  "psychicterrain",
  "reflect",
  "lightscreen",
  "auroraveil",
]);

/** Which pseudo-weather or side condition a field move would set, if any. */
const FIELD_EFFECT: Record<string, string> = {
  tailwind: "tailwind",
  trickroom: "trickroom",
  reflect: "reflect",
  lightscreen: "lightscreen",
  auroraveil: "auroraveil",
};

const livingActives = (view: BattleView, side: "player" | "opponent") =>
  view[side].active.filter(
    (mon): mon is ActivePokemonView => !!mon && !mon.fainted,
  );

/** Expected fraction of the target's *remaining* health this move removes. */
function expectedDamageShare(move: MoveView, targetPosition: string): number {
  const preview = move.damage?.find(
    (entry) => entry.targetPosition === targetPosition,
  );
  if (!preview) return 0;
  const average = (preview.minPercent + preview.maxPercent) / 200;
  // An accuracy check is a real cost; treat a 90% move as worth 90% of its damage.
  const accuracy = move.accuracy === true ? 1 : move.accuracy / 100;
  return average * accuracy;
}

/** The hardest hit a foe active can land on one of ours, as a share of its health. */
function incomingThreat(
  view: BattleView,
  myPosition: string,
): { share: number; kos: boolean } {
  let share = 0;
  let kos = false;
  for (const foe of livingActives(view, "opponent")) {
    for (const move of foe.moves ?? []) {
      const preview = move.damage?.find(
        (entry) => entry.targetPosition === myPosition,
      );
      if (!preview) continue;
      const value = preview.maxPercent / 100;
      if (value > share) share = value;
      if (preview.kos) kos = true;
    }
  }
  return { share, kos };
}

/**
 * Enumerates a slot's candidate actions in a fixed order.
 *
 * Ordering is by move slot rather than by score, so the sort that follows is the
 * only thing that decides preference and equal scores always resolve the same way.
 */
function candidatesFor(
  view: BattleView,
  mon: ActivePokemonView,
  slotIndex: number,
  level: AiLevel,
): SlotAction[] {
  const foes = livingActives(view, "opponent");
  const actions: SlotAction[] = [];
  const threat = incomingThreat(view, mon.position);
  const fieldUp = new Set([
    ...view.field.pseudoWeather,
    ...view.player.conditions.map((condition) => condition.id),
  ]);

  for (const [moveIndex, move] of (mon.moves ?? []).entries()) {
    if (move.disabled || move.pp <= 0) continue;
    const slotNumber = moveIndex + 1;
    const id = move.id;

    // Whether a slot number is required is decided by the target type alone, never
    // by category: Encore and Parting Shot are status moves that still need one,
    // and issuing them bare is rejected.
    const needsTarget = moveNeedsTarget(move);

    if (move.category === "Status") {
      let score = 0;
      if (PROTECT_MOVES.has(id)) {
        // Protect is only worth a turn when something is actually coming.
        score = threat.kos ? 9 : threat.share > 0.55 ? 5 : 0.5;
      } else if (FIELD_MOVES.has(id)) {
        const effect = FIELD_EFFECT[id];
        // Never re-set something already up: that is the classic wasted turn.
        score =
          effect && fieldUp.has(effect) ? 0 : SPEED_CONTROL.has(id) ? 7 : 4;
      } else {
        score = 1.5;
      }
      const base = {
        score,
        moveId: id,
        isProtect: PROTECT_MOVES.has(id),
        damageByTarget: {},
        expectedDamage: 0,
        kos: false,
      };
      if (!needsTarget)
        actions.push({ command: `move ${slotNumber}`, ...base });
      else
        for (const foe of foes)
          actions.push({
            command: `move ${slotNumber} ${foe.position.endsWith("b") ? 2 : 1}`,
            targetPosition: foe.position,
            ...base,
          });
      continue;
    }

    if (!needsTarget) {
      const damageByTarget: Record<string, number> = {};
      for (const foe of foes)
        damageByTarget[foe.position] = expectedDamageShare(move, foe.position);
      const total = Object.values(damageByTarget).reduce(
        (sum, value) => sum + value,
        0,
      );
      const kos = foes.some((foe) =>
        move.damage?.some(
          (entry) => entry.targetPosition === foe.position && entry.kos,
        ),
      );
      actions.push({
        command: `move ${slotNumber}`,
        score: total * 10 + (kos ? 4 : 0),
        moveId: id,
        isProtect: false,
        damageByTarget,
        expectedDamage: total,
        kos,
      });
      continue;
    }

    for (const foe of foes) {
      // Showdown numbers foe slots 1 and 2 by field position, not by list order.
      const targetNumber = foe.position.endsWith("b") ? 2 : 1;
      const share = expectedDamageShare(move, foe.position);
      const kos =
        move.damage?.some(
          (entry) => entry.targetPosition === foe.position && entry.kos,
        ) ?? false;
      actions.push({
        command: `move ${slotNumber} ${targetNumber}`,
        // Finishing a Pokémon is worth more than the raw damage suggests.
        score: share * 10 + (kos ? 6 : 0) + (move.priority > 0 && kos ? 2 : 0),
        targetPosition: foe.position,
        moveId: id,
        isProtect: false,
        damageByTarget: { [foe.position]: share },
        expectedDamage: share,
        kos,
      });
    }
  }

  // Switching out of a losing matchup, but only when there is somewhere to go
  // and the engine has not trapped this slot.
  const slot =
    view.request.kind === "move" ? view.request.slots[slotIndex] : undefined;
  if (level !== "random" && threat.kos && slot?.canSwitch !== false) {
    const bench = view.player.bench.filter(
      (entry) => !entry.active && !entry.fainted,
    );
    for (const entry of bench)
      actions.push({
        // Worth less than a KO but more than dying for nothing.
        command: `switch ${entry.switchIndex}`,
        score: 3.5,
        isProtect: false,
        damageByTarget: {},
        expectedDamage: 0,
        kos: false,
      });
  }

  if (!actions.length)
    actions.push({
      command: "move 1",
      score: 0,
      isProtect: false,
      damageByTarget: {},
      expectedDamage: 0,
      kos: false,
    });
  return actions;
}

/** Stable ordering: score, then damage, then the command text. Never random. */
const byPreference = (a: SlotAction, b: SlotAction) =>
  b.score - a.score ||
  b.expectedDamage - a.expectedDamage ||
  a.command.localeCompare(b.command);

/**
 * How likely the human is to Protect this turn.
 *
 * Blends a flat prior with how often they have actually protected so far *this
 * battle*. Reproducible because the history is the stored choice list, which is
 * exactly what a replay already has.
 */
function protectTendency(history: string[]): number {
  const moveChoices = history.filter((choice) => choice.includes("move"));
  if (!moveChoices.length) return 0.2;
  const protects = moveChoices.filter((choice) =>
    /protect|detect|spikyshield|banefulbunker|silktrap|wideguard|quickguard/i.test(
      choice,
    ),
  ).length;
  // Shrunk toward the prior so one early Protect does not convince it entirely.
  return (protects + 1) / (moveChoices.length + 4);
}

/**
 * Values a candidate pairing analytically rather than by forking the simulator.
 *
 * Forking would mean replaying the battle once per cell of the matrix, which is
 * both slow and a source of divergence. All the inputs needed — exact damage both
 * ways, speed order, who KOs whom — are already in the view.
 */
function evaluate(
  view: BattleView,
  mine: SlotAction[],
  theirs: SlotAction[],
  protectChance: number,
): number {
  const myActives = livingActives(view, "player");
  const foeActives = livingActives(view, "opponent");
  const speedRank = new Map(
    view.speedOrder.map((entry, index) => [entry.position, index]),
  );

  /**
   * Remaining health per position, as a share. Tracking it is what stops the
   * search from loving lines that aim both attacks at one target: the second hit
   * is clamped to whatever health is actually left, so overkill scores nothing.
   */
  const foeHealth = new Map(
    foeActives.map((mon) => [
      mon.position,
      Math.max(0.01, mon.hpPercent / 100),
    ]),
  );
  const myHealth = new Map(
    myActives.map((mon) => [mon.position, Math.max(0.01, mon.hpPercent / 100)]),
  );

  // Positions shielded this turn. A move into a Protect is a wasted turn, which
  // is the single most valuable thing a one-ply search can see.
  const protectedByThem = new Set(
    theirs.flatMap((action, index) =>
      action.isProtect ? [foeActives[index]?.position].filter(Boolean) : [],
    ) as string[],
  );
  const protectedByMe = new Set(
    mine.flatMap((action, index) =>
      action.isProtect ? [myActives[index]?.position].filter(Boolean) : [],
    ) as string[],
  );

  /**
   * Applies one side's damage, clamped, and returns the value it earned.
   *
   * Damage into a Protect is credited at a discount rather than erased. A single
   * turn's view otherwise treats blocking as making the threat disappear, when in
   * reality it only delays it — which made the search rate double Protect as the
   * best line in most positions. Combined with the tempo cost below, Protect now
   * earns its keep only when it is actually saving something.
   */
  const BLOCKED_CREDIT = 0.45;
  const PROTECT_TEMPO_COST = 1.2;

  const applyDamage = (
    actions: SlotAction[],
    health: Map<string, number>,
    shielded: Set<string>,
    uncertainty: number,
  ) => {
    let earned = 0;
    for (const action of actions) {
      for (const [position, share] of Object.entries(action.damageByTarget)) {
        const remaining = health.get(position);
        if (remaining === undefined || remaining <= 0) continue;
        if (shielded.has(position)) {
          earned += Math.min(remaining, share) * 10 * BLOCKED_CREDIT;
          continue;
        }
        const dealt = Math.min(remaining, share * uncertainty);
        health.set(position, remaining - dealt);
        earned += dealt * 10;
        // A KO only pays when the damage actually finishes the job.
        if (remaining - dealt <= 0) earned += 6;
      }
      if (action.moveId && SPEED_CONTROL.has(action.moveId)) earned += 3;
      else if (action.moveId && FIELD_MOVES.has(action.moveId)) earned += 1.5;
      // Protecting is a turn not spent progressing the game.
      if (action.isProtect) earned -= PROTECT_TEMPO_COST;
    }
    return earned;
  };

  // My damage is discounted by the chance they shield a slot I cannot see;
  // theirs is not, because I am choosing my own Protects explicitly.
  let value = applyDamage(
    mine,
    foeHealth,
    protectedByThem,
    1 - protectChance * 0.3,
  );
  value -= applyDamage(theirs, myHealth, protectedByMe, 1);

  // Moving first matters: a KO that lands before theirs is worth strictly more.
  const fastest = (actives: ActivePokemonView[]) =>
    Math.min(...actives.map((mon) => speedRank.get(mon.position) ?? 99), 99);
  if (fastest(myActives) < fastest(foeActives)) value += 1.5;
  return value;
}

/** Cartesian product of per-slot candidate lists, capped to stay cheap. */
function combos(perSlot: SlotAction[][], limit: number): SlotAction[][] {
  let out: SlotAction[][] = [[]];
  for (const slot of perSlot) {
    const next: SlotAction[][] = [];
    for (const partial of out)
      for (const action of slot) next.push([...partial, action]);
    out = next.slice(0, limit);
  }
  return out;
}

/**
 * The AI's choice for the current request, as a Showdown command.
 *
 * Returns undefined when the AI has nothing to do (`wait` or the battle is over),
 * so callers can tell "no action needed" from "chose to pass".
 */
export function chooseAction(context: PolicyContext): string | undefined {
  const { view, level, seed, choiceIndex, opponentHistory } = context;
  const prng = createPrng(seed, choiceIndex, level);

  if (view.request.kind === "wait" || view.request.kind === "done")
    return undefined;

  if (view.request.kind === "teampreview")
    return chooseTeamPreview(view, level, prng);

  if (view.request.kind === "switch") {
    const available = view.player.bench.filter(
      (entry) => !entry.active && !entry.fainted,
    );
    if (!available.length) return "pass";
    const ordered = [...available].sort(
      (a, b) => b.hpPercent - a.hpPercent || a.switchIndex - b.switchIndex,
    );
    // One command per slot that needs replacing, in slot order.
    const picks: string[] = [];
    const used = new Set<number>();
    for (const _slot of view.request.slots) {
      const pick =
        level === "random"
          ? ordered.filter((entry) => !used.has(entry.switchIndex))[
              prng.int(
                ordered.filter((entry) => !used.has(entry.switchIndex)).length,
              )
            ]
          : ordered.find((entry) => !used.has(entry.switchIndex));
      if (!pick) {
        picks.push("pass");
        continue;
      }
      used.add(pick.switchIndex);
      picks.push(`switch ${pick.switchIndex}`);
      void _slot;
    }
    return picks.join(", ");
  }

  // A move request. Build candidates per slot, then decide by level.
  const slots = view.request.slots;
  const perSlot = slots.map((slot, index) => {
    const mon = view.player.active.find(
      (entry) => entry?.position === slot.position,
    );
    if (!mon || mon.fainted) return [];
    return candidatesFor(view, mon, index, level).sort(byPreference);
  });

  const commandFor = (actions: (SlotAction | undefined)[]) =>
    actions
      .map((action, index) =>
        action ? action.command : perSlot[index]?.length ? "move 1" : "pass",
      )
      .join(", ");

  if (level === "random")
    return commandFor(perSlot.map((actions) => prng.pick(actions)));

  if (level === "coach")
    // Best action per slot, evaluated independently. No modelling of the foe.
    return commandFor(perSlot.map((actions) => actions[0]));

  // Tournament: a one-ply max-min over a payoff matrix.
  const myOptions = combos(
    perSlot.map((actions) => actions.slice(0, 3)),
    9,
  );
  const foeSlots = livingActives(view, "opponent").map((mon, index) =>
    candidatesFor(
      // The foe's candidates are built from their own perspective, which means
      // swapping the two sides of the view rather than re-deriving it.
      { ...view, player: view.opponent, opponent: view.player },
      mon,
      index,
      "coach",
    ).sort(byPreference),
  );
  const foeOptions = combos(
    foeSlots.map((actions) => actions.slice(0, 3)),
    9,
  );
  const protectChance = protectTendency(opponentHistory);
  const replies = foeOptions.length ? foeOptions : [[]];
  // The reply they are most likely to actually make: each of their slots playing
  // its own best action, which is what their candidate lists are already sorted by.
  const predicted = replies[0];

  let best: { command: string; value: number } | undefined;
  for (const mine of myOptions) {
    let worst = Number.POSITIVE_INFINITY;
    for (const theirs of replies)
      worst = Math.min(worst, evaluate(view, mine, theirs, protectChance));
    const likely = evaluate(view, mine, predicted, protectChance);
    /**
     * Blended rather than pure max-min. Assuming the opponent always finds their
     * single best answer makes the AI cower: it prefers lines that cannot be
     * punished over lines that win, which measured *worse* than the greedy Coach.
     * Weighting the likely reply higher, with the worst case as a real but
     * minority voice, is what makes searching a turn ahead pay off.
     */
    const value = likely * 0.7 + worst * 0.3;
    const command = commandFor(mine);
    if (
      !best ||
      value > best.value ||
      // Explicit tie-break so equal lines always resolve the same way.
      (value === best.value && command.localeCompare(best.command) < 0)
    )
      best = { command, value };
  }
  return best?.command ?? commandFor(perSlot.map((actions) => actions[0]));
}

/**
 * Team preview: which four to bring, and in what order.
 *
 * Deliberately simple — it leads with its two bulkiest-plus-fastest and keeps the
 * rest — because a good bring-four needs matchup evidence the AI does not have at
 * preview time, and pretending otherwise would make the drill dishonest.
 */
function chooseTeamPreview(
  view: BattleView,
  level: AiLevel,
  prng: Prng,
): string {
  const size = view.request.kind === "teampreview" ? view.request.maxChosen : 4;
  const indexes = view.player.bench.map((entry) => entry.switchIndex);
  if (level === "random") {
    // Fisher-Yates with the seeded PRNG, so shuffles replay identically.
    const shuffled = [...indexes];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = prng.int(i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return `team ${shuffled.slice(0, size).join("")}`;
  }
  return `team ${indexes.slice(0, size).join("")}`;
}

export type RankedAction = {
  command: string;
  /** Blended one-ply value. Higher is better; only comparable within one position. */
  value: number;
  /** Loss against the best available line, in the same units. Zero is optimal. */
  regret: number;
  /** Plain-language account of what this line does, for coaching feedback. */
  summary: string;
};

/**
 * Every candidate line for the current position, ranked and annotated.
 *
 * Powers two things beyond the AI itself: the scenario puzzles' scoring (how much
 * worse was your answer than the best line) and the post-game review's "what the
 * coach would have played". Sharing the evaluator means the coaching and the
 * opponent cannot disagree about what a good turn looks like.
 */
export function rankActions(
  view: BattleView,
  opponentHistory: string[] = [],
  limit = 12,
): RankedAction[] {
  if (view.request.kind !== "move") return [];
  const perSlot = view.request.slots.map((slot, index) => {
    const mon = view.player.active.find(
      (entry) => entry?.position === slot.position,
    );
    if (!mon || mon.fainted) return [];
    return candidatesFor(view, mon, index, "tournament").sort(byPreference);
  });
  /**
   * Every legal line, not just the AI's shortlist.
   *
   * The AI can afford to look at its best few options, but grading cannot: a
   * player who picks something unusual deserves to be told what it costs, not
   * scored zero because their answer was never enumerated. `evaluate` is pure
   * arithmetic over numbers already in the view, so the full cross-product is
   * cheap.
   */
  const myOptions = combos(perSlot, 256);
  const foeSlots = livingActives(view, "opponent").map((mon, index) =>
    candidatesFor(
      { ...view, player: view.opponent, opponent: view.player },
      mon,
      index,
      "coach",
    ).sort(byPreference),
  );
  const foeOptions = combos(
    foeSlots.map((actions) => actions.slice(0, 3)),
    9,
  );
  const replies = foeOptions.length ? foeOptions : [[]];
  const protectChance = protectTendency(opponentHistory);

  const scored = myOptions.map((mine) => {
    let worst = Number.POSITIVE_INFINITY;
    for (const theirs of replies)
      worst = Math.min(worst, evaluate(view, mine, theirs, protectChance));
    const likely = evaluate(view, mine, replies[0], protectChance);
    const command = perSlot
      .map((actions, index) =>
        mine[index] ? mine[index].command : actions.length ? "move 1" : "pass",
      )
      .join(", ");
    return {
      command,
      value: likely * 0.7 + worst * 0.3,
      regret: 0,
      summary: describeLine(view, mine),
    };
  });

  scored.sort(
    (a, b) => b.value - a.value || a.command.localeCompare(b.command),
  );
  const best = scored[0]?.value ?? 0;
  return scored
    .slice(0, limit)
    .map((entry) => ({ ...entry, regret: best - entry.value }));
}

/** A one-line account of what a turn's combined actions actually do. */
function describeLine(view: BattleView, actions: SlotAction[]): string {
  const foeName = (position: string) =>
    livingActives(view, "opponent").find((mon) => mon.position === position)
      ?.displayName ?? position;
  const parts = actions.map((action) => {
    if (action.command.startsWith("switch")) return "switches out";
    if (action.isProtect) return "protects";
    // Display names, not ids: this string is read by a person being coached.
    const move = action.moveId ? displayMove(action.moveId) : "moves";
    if (action.targetPosition)
      return `${move} into ${foeName(action.targetPosition)}${action.kos ? " (KO)" : ""}`;
    const hits = Object.values(action.damageByTarget).filter(
      (share) => share > 0,
    );
    return hits.length > 1 ? `${move} across both` : move;
  });
  return parts.join(" + ");
}

export { protectTendency };
