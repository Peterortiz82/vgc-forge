import {
  Battle,
  Dex,
  type Pokemon as SimPokemon,
  Teams,
} from "pokemon-showdown";
import { CompetitiveSet, PokemonProfile, StatSpread } from "@/types/domain";
import { VGC_LEVEL } from "@/lib/pokemon/stats";

/**
 * Damage numbers taken from the game itself.
 *
 * The roadmap called for `@smogon/calc`, but that library cannot be correct for
 * this format. Pokémon Champions changes the stat formula (no IVs, no level, EVs
 * added directly — see `src/lib/pokemon/stats.ts`) and changes the base power or
 * accuracy of two dozen moves. A mainline calculator fed Champions data produces
 * confidently wrong numbers, which is worse than none.
 *
 * So this module treats the installed `pokemon-showdown` Champions
 * implementation as the oracle, exactly as invariant 1 already does for
 * legality: it builds a scratch battle, then reads all sixteen damage rolls out
 * of `battle.actions.getDamage`. Everything the real game does — Champions
 * stats, Champions move data, items, abilities, spread reduction, weather,
 * terrain, Tera, type effectiveness — is applied because it *is* the game
 * computing it.
 *
 * Server-only: `pokemon-showdown` is a `serverExternalPackages` entry and cannot
 * be bundled for the browser.
 */

/** How Showdown randomizes damage: sixteen rolls from 85% to 100%. */
const DAMAGE_ROLLS = 16;

/**
 * How many Pokémon a scratch battle can hold per side.
 *
 * Both bounds come from the format rather than being assumed. A doubles battle
 * needs at least two per side or the engine dereferences a null active slot, and
 * it cannot accept more than the format's picked team size — Reg M-B is bring
 * four, so passing six silently fails team preview and leaves nothing on the
 * field.
 */
export function sideCapacity(formatId: string): { min: number; max: number } {
  try {
    const format = Dex.formats.get(formatId);
    const ruleTable = Dex.formats.getRuleTable(format);
    const picked = ruleTable.pickedTeamSize ?? ruleTable.maxTeamSize ?? 6;
    return {
      min: format.gameType === "doubles" ? 2 : 1,
      max: Math.max(2, picked),
    };
  } catch {
    return { min: 2, max: 4 };
  }
}

export type DamageEntity = {
  /** Showdown display name, e.g. "Flutter Mane" or "Charizard-Mega-Y". */
  displayName: string;
  set: Pick<
    CompetitiveSet,
    "ability" | "item" | "nature" | "evs" | "moves" | "teraType"
  > & { ivs?: Partial<StatSpread> };
};

export type FieldOptions = {
  weather?: "sunnyday" | "raindance" | "sandstorm" | "snowscape";
  terrain?:
    "electricterrain" | "grassyterrain" | "mistyterrain" | "psychicterrain";
  trickRoom?: boolean;
};

export type DamageOptions = {
  /** Net stat stages in play, e.g. { atk: -1 } after an Intimidate. */
  attackerBoosts?: Partial<Record<Exclude<keyof StatSpread, "hp">, number>>;
  defenderBoosts?: Partial<Record<Exclude<keyof StatSpread, "hp">, number>>;
  /** Force a critical hit. Benchmarks default to no crit. */
  crit?: boolean;
  attackerTerastallized?: boolean;
  defenderTerastallized?: boolean;
  /**
   * True when only one opposing Pokémon remains, which removes the x0.75
   * spread penalty from moves that hit both foes.
   */
  singleTargetRemaining?: boolean;
  field?: FieldOptions;
};

export type DamageOutcome = {
  /** All sixteen rolls, low to high. */
  rolls: number[];
  minDamage: number;
  maxDamage: number;
  minPercent: number;
  maxPercent: number;
  defenderMaxHp: number;
  /** True when the highest roll still leaves the defender alive. */
  survivesOne: boolean;
  /** Rolls that would KO, out of sixteen. */
  koRolls: number;
  /** Hits needed at the average roll. */
  hitsToKo: number;
  /** "guaranteed OHKO", "43.8% chance to OHKO", "2HKO" ... */
  koText: string;
};

const round1 = (value: number) => Math.round(value * 10) / 10;

/**
 * Extracts all sixteen damage rolls for one attacker/defender/move out of a live
 * `Battle`.
 *
 * Works on any battle, including one mid-replay, so the arena can show exact
 * damage previews for the position actually on the field — current boosts,
 * current items, current weather — rather than an idealised recalculation.
 *
 * Two safeguards make it non-destructive:
 *
 * - `suppressMessages` stops the engine announcing crits and effectiveness.
 * - the log length is captured and restored, so any handler that does append is
 *   rolled back rather than leaking a phantom line into the player's log.
 *
 * The rolls are obtained by substituting `battle.randomizer` with each of the
 * sixteen deterministic outcomes in turn, rather than sampling. Randomization
 * happens partway through the damage pipeline — STAB, type effectiveness and item
 * modifiers all apply after it — so scaling one result afterwards would round
 * differently from the real game.
 */
export function damageRolls(
  battle: Battle,
  source: SimPokemon,
  target: SimPokemon,
  moveName: string,
  options: DamageOptions = {},
): DamageOutcome | undefined {
  const move = battle.dex.getActiveMove(moveName);
  if (!move?.exists || !move.basePower || move.category === "Status")
    return undefined;
  move.willCrit = options.crit ?? false;

  /**
   * The x0.75 doubles penalty hangs off `move.spreadHit`, which the engine sets
   * while *executing* a move (`targets.length > 1`) rather than from the move's
   * target type. `getDamage` on its own therefore reports single-target damage, so
   * spread moves have to be flagged explicitly or every Heat Wave reads ~33% too
   * high.
   */
  const hitsBothFoes =
    move.target === "allAdjacentFoes" || move.target === "allAdjacent";
  const liveFoes = target.side.active.filter(
    (mon: SimPokemon | null) => !!mon && !mon.fainted,
  ).length;
  move.spreadHit =
    hitsBothFoes && liveFoes > 1 && !options.singleTargetRemaining;

  /**
   * Some items act during the damage pipeline and consume themselves doing it —
   * a Colbur Berry halving a super-effective Dark move calls `useItem()` from
   * inside `onSourceModifyDamage`. Left alone, roll 1 would be computed with the
   * berry and rolls 2-16 without it, which is how a sixteen-roll spread ended up
   * twice as wide as the engine's 85-100%.
   */
  const snapshot = (mon: SimPokemon) => ({
    mon,
    item: mon.item,
    itemState: { ...mon.itemState },
    lastItem: mon.lastItem,
    usedItemThisTurn: mon.usedItemThisTurn,
  });
  const restore = (entry: ReturnType<typeof snapshot>) => {
    entry.mon.item = entry.item;
    entry.mon.itemState = { ...entry.itemState };
    entry.mon.lastItem = entry.lastItem;
    entry.mon.usedItemThisTurn = entry.usedItemThisTurn;
  };
  const items = [snapshot(source), snapshot(target)];

  const logLength = battle.log.length;
  const originalRandomizer = battle.randomizer.bind(battle);
  const tr = Math.trunc;
  const rolls: number[] = [];
  try {
    for (let roll = 0; roll < DAMAGE_ROLLS; roll += 1) {
      // Every roll starts from the same state, so the only thing that varies is
      // the randomizer.
      for (const entry of items) restore(entry);
      battle.randomizer = (baseDamage: number) =>
        tr(tr(baseDamage * (100 - roll)) / 100);
      const value = battle.actions.getDamage(source, target, move, true);
      rolls.push(typeof value === "number" && value > 0 ? value : 0);
    }
  } catch {
    return undefined;
  } finally {
    battle.randomizer = originalRandomizer;
    for (const entry of items) restore(entry);
    battle.log.length = logLength;
  }

  if (rolls.every((value) => value === 0)) return undefined;
  rolls.sort((a, b) => a - b);
  const maxHp = target.maxhp;
  if (!maxHp) return undefined;
  const minDamage = rolls[0];
  const maxDamage = rolls[rolls.length - 1];
  // Measured against remaining HP, because "does this KO" is about the Pokémon in
  // front of you, not a full-health hypothetical.
  const remaining = Math.max(1, target.hp || maxHp);
  const koRolls = rolls.filter((value) => value >= remaining).length;
  const average = rolls.reduce((sum, value) => sum + value, 0) / rolls.length;
  const hitsToKo = Math.max(1, Math.ceil(remaining / Math.max(average, 1)));
  return {
    rolls,
    minDamage,
    maxDamage,
    minPercent: round1((minDamage / maxHp) * 100),
    maxPercent: round1((maxDamage / maxHp) * 100),
    defenderMaxHp: maxHp,
    survivesOne: maxDamage < remaining,
    koRolls,
    hitsToKo,
    koText: describeKo(koRolls, hitsToKo),
  };
}

function pokemonSet(entity: DamageEntity) {
  return {
    name: "",
    species: entity.displayName,
    item: entity.set.item ?? "",
    ability: entity.set.ability ?? "",
    moves: [...entity.set.moves],
    nature: entity.set.nature ?? "Serious",
    evs: entity.set.evs,
    ivs: {
      hp: 31,
      atk: 31,
      def: 31,
      spa: 31,
      spd: 31,
      spe: 31,
      ...entity.set.ivs,
    },
    gender: "",
    shiny: false,
    level: VGC_LEVEL,
    happiness: 255,
    pokeball: "",
    hpType: "",
    gigantamax: false,
    dynamaxLevel: 10,
    teraType: entity.set.teraType ?? "",
  };
}

/**
 * A scratch battle used purely as a calculator.
 *
 * Both sides are loaded up front and left at neutral stat stages, so results are
 * stated at +0 rather than silently including a switch-in Intimidate. Callers ask
 * for specific boosts when they want them. Held open across many queries because
 * constructing a battle costs far more than a damage roll.
 */
export class DamageArena {
  private readonly battle: Battle;
  private readonly attackerMons: SimPokemon[];
  private readonly defenderMons: SimPokemon[];

  /** How many entries on each side are real rather than padding. */
  readonly attackerCount: number;
  readonly defenderCount: number;

  constructor(
    formatId: string,
    attackers: DamageEntity[],
    defenders: DamageEntity[],
  ) {
    if (!attackers.length || !defenders.length)
      throw new Error("A damage arena needs at least one Pokémon per side.");
    const { min, max } = sideCapacity(formatId);
    if (attackers.length > max || defenders.length > max)
      throw new Error(
        `A ${formatId} scratch battle holds at most ${max} per side; batch larger tables.`,
      );
    this.attackerCount = attackers.length;
    this.defenderCount = defenders.length;
    // Doubles needs two bodies per side even when only one is being measured, so
    // short sides are padded with a repeat. Padding is never addressable: the
    // real counts above bound every lookup.
    const pad = (entities: DamageEntity[]) => {
      const padded = [...entities];
      while (padded.length < min) padded.push(entities[entities.length - 1]);
      return padded;
    };
    const p1 = pad(attackers);
    const p2 = pad(defenders);
    this.battle = new Battle({
      formatid: formatId as never,
      // Fixed seed: nothing here should depend on chance, and a stable seed keeps
      // the calculator reproducible if a future change does consume the PRNG.
      seed: "1,2,3,4",
      strictChoices: false,
    });
    this.battle.setPlayer("p1", {
      name: "calc-a",
      team: Teams.pack(p1.map(pokemonSet) as never),
    });
    this.battle.setPlayer("p2", {
      name: "calc-b",
      team: Teams.pack(p2.map(pokemonSet) as never),
    });
    // Team preview must be answered before Pokémon exist on the field.
    const pick = (count: number) =>
      `team ${Array.from({ length: count }, (_, i) => i + 1).join("")}`;
    this.battle.choose("p1", pick(p1.length));
    this.battle.choose("p2", pick(p2.length));
    if (this.battle.requestState === "teampreview")
      throw new Error("Scratch battle did not leave team preview.");
    this.attackerMons = this.battle.p1.pokemon.slice(0, this.attackerCount);
    this.defenderMons = this.battle.p2.pokemon.slice(0, this.defenderCount);
    this.resetBoosts();
  }

  private resetBoosts() {
    for (const mon of [...this.attackerMons, ...this.defenderMons])
      mon.clearBoosts();
  }

  /** Final in-game stats, useful for showing what a benchmark was computed from. */
  stats(side: "attacker" | "defender", index: number): StatSpread | undefined {
    const mon = (side === "attacker" ? this.attackerMons : this.defenderMons)[
      index
    ];
    if (!mon) return undefined;
    return { hp: mon.maxhp, ...mon.storedStats } as StatSpread;
  }

  /** All sixteen rolls for one attacker/defender/move combination. */
  damage(
    attackerIndex: number,
    defenderIndex: number,
    moveName: string,
    options: DamageOptions = {},
  ): DamageOutcome | undefined {
    const source = this.attackerMons[attackerIndex];
    const target = this.defenderMons[defenderIndex];
    if (!source || !target) return undefined;

    this.resetBoosts();
    for (const [stat, stage] of Object.entries(options.attackerBoosts ?? {}))
      source.boosts[stat as "atk"] = stage;
    for (const [stat, stage] of Object.entries(options.defenderBoosts ?? {}))
      target.boosts[stat as "atk"] = stage;

    const restoreField = this.applyField(options.field);
    try {
      return damageRolls(this.battle, source, target, moveName, options);
    } finally {
      restoreField();
      this.resetBoosts();
    }
  }

  /**
   * Applies weather/terrain for one calculation and returns an undo function.
   *
   * A source Pokémon is required: `Field#setWeather` throws "setting weather
   * without a source" when called outside an event context, because the engine
   * needs to know who set it (Cloud Nine, Primordial Sea and friends all care).
   * The previous weather is restored rather than cleared, since an ability like
   * Drought may have put it there on switch-in.
   */
  private applyField(field: FieldOptions | undefined) {
    if (!field) return () => {};
    const { battle } = this;
    const source = this.attackerMons[0];
    const previousWeather = battle.field.weather;
    const previousTerrain = battle.field.terrain;
    if (field.weather)
      battle.field.setWeather(field.weather as never, source, null);
    if (field.terrain)
      battle.field.setTerrain(field.terrain as never, source, null);
    if (field.trickRoom)
      battle.field.addPseudoWeather("trickroom" as never, source, null);
    return () => {
      if (field.weather) {
        battle.field.clearWeather();
        if (previousWeather)
          battle.field.setWeather(previousWeather as never, source, null);
      }
      if (field.terrain) {
        battle.field.clearTerrain();
        if (previousTerrain)
          battle.field.setTerrain(previousTerrain as never, source, null);
      }
      if (field.trickRoom)
        battle.field.removePseudoWeather("trickroom" as never);
    };
  }

  /** Releases the underlying battle so its listeners do not linger. */
  dispose() {
    try {
      this.battle.destroy();
    } catch {
      // A destroyed-twice battle is harmless; nothing depends on the result.
    }
  }
}

function describeKo(koRolls: number, hitsToKo: number): string {
  if (koRolls === DAMAGE_ROLLS) return "guaranteed OHKO";
  if (koRolls > 0)
    return `${round1((koRolls / DAMAGE_ROLLS) * 100)}% chance to OHKO`;
  if (hitsToKo <= 2) return "2HKO";
  return `${hitsToKo}HKO`;
}

/**
 * Convenience wrapper for a single hypothetical calculation. Prefer holding a
 * `DamageArena` when computing a table, since each construction builds a battle.
 */
export function calculateDamage(
  formatId: string,
  attacker: DamageEntity,
  defender: DamageEntity,
  moveName: string,
  options: DamageOptions = {},
): DamageOutcome | undefined {
  const arena = new DamageArena(formatId, [attacker], [defender]);
  try {
    return arena.damage(0, 0, moveName, options);
  } finally {
    arena.dispose();
  }
}

/** Maps a profile plus its set onto the shape the arena wants. */
export const damageEntity = (
  profile: Pick<PokemonProfile, "displayName">,
  set: DamageEntity["set"],
): DamageEntity => ({ displayName: profile.displayName, set });
