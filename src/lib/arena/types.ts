import { CompetitiveSet } from "@/types/domain";

/**
 * Shared arena vocabulary. Kept free of `pokemon-showdown` imports so both the
 * server engine and the browser can use these types.
 */

export type AiLevel = "random" | "coach" | "tournament";

export const AI_LEVELS: {
  id: AiLevel;
  label: string;
  description: string;
}[] = [
  {
    id: "random",
    label: "Random",
    description:
      "Picks a legal move at random. An honest baseline, and the only opponent that will never read you.",
  },
  {
    id: "coach",
    label: "Coach",
    description:
      "Plays the best damage it can see, protects when it is about to lose a Pokémon, and sets its speed control. Teaches fundamentals.",
  },
  {
    id: "tournament",
    label: "Tournament",
    description:
      "Searches one turn ahead over both sides' options, predicts your move from the payoff matrix plus your habits this game, and plays around Protect.",
  },
];

export type BattleMember = {
  speciesId: string;
  displayName: string;
  set: CompetitiveSet;
};

/** Everything needed to reconstruct a battle from turn zero. */
export type BattleSpec = {
  formatId: string;
  /** Showdown's own PRNGSeed string. */
  seed: string;
  player: BattleMember[];
  opponent: BattleMember[];
};

export type ActivePokemonView = {
  /** Showdown position id, e.g. "p1a". */
  position: string;
  speciesId: string;
  displayName: string;
  spriteUrl?: string;
  types: string[];
  level: number;
  hp: number;
  maxHp: number;
  hpPercent: number;
  fainted: boolean;
  status?: string;
  boosts: Record<string, number>;
  ability?: string;
  item?: string;
  /** Final in-game stats, so the UI can show the speed race. */
  stats?: Record<string, number>;
  /**
   * The moves this Pokémon may actually pick right now. Taken from the engine's
   * request, so a Pokémon locked into a charging move, Choice item or Encore
   * shows only what it is allowed to do — and `move 1` means the first entry
   * here, not the first move it knows.
   */
  moves?: MoveView[];
  /** True when the engine is offering fewer moves than the Pokémon knows. */
  locked?: boolean;
  /** Whether the opponent's set is known. Open Team Sheets makes this true. */
  revealed: boolean;
};

export type MoveView = {
  id: string;
  name: string;
  type: string;
  category: string;
  basePower: number;
  accuracy: number | true;
  priority: number;
  /**
   * The engine's target type for this move *right now*. Undefined when the
   * request offers no target — a Pokémon locked into a charging move must be
   * commanded as `move 1` with no target, and adding one is rejected.
   */
  target?: string;
  pp: number;
  maxPp: number;
  disabled: boolean;
  /** Damage preview per opposing slot, filled in by the server. */
  damage?: {
    targetPosition: string;
    minPercent: number;
    maxPercent: number;
    koText: string;
    kos: boolean;
  }[];
};

export type BenchPokemonView = {
  speciesId: string;
  displayName: string;
  spriteUrl?: string;
  hpPercent: number;
  fainted: boolean;
  status?: string;
  /** 1-based index in the Showdown switch command. */
  switchIndex: number;
  active: boolean;
};

export type SideView = {
  name: string;
  active: (ActivePokemonView | undefined)[];
  bench: BenchPokemonView[];
  /** Side conditions in play, e.g. tailwind with turns left. */
  conditions: { id: string; name: string; turns?: number }[];
};

export type FieldView = {
  weather?: string;
  terrain?: string;
  pseudoWeather: string[];
};

/**
 * What the viewer is being asked for. Mirrors Showdown's request states so the
 * UI never has to guess.
 */
export type RequestView =
  | { kind: "teampreview"; maxChosen: number }
  | { kind: "move"; slots: { position: string; canSwitch: boolean }[] }
  | { kind: "switch"; slots: { position: string; index: number }[] }
  | { kind: "wait" }
  | { kind: "done" };

export type BattleView = {
  turn: number;
  ended: boolean;
  /** "player" | "opponent" | undefined for a tie. */
  winner?: "player" | "opponent";
  request: RequestView;
  player: SideView;
  opponent: SideView;
  field: FieldView;
  /** Human-readable turn log, already filtered to what the player may see. */
  log: LogEntry[];
  /** Speed order for the current turn, fastest first (or slowest under Trick Room). */
  speedOrder: { position: string; displayName: string; speed: number }[];
  trickRoom: boolean;
};

/**
 * Target types that take an explicit slot number in the choice command.
 *
 * Shared by the AI and the UI so they cannot disagree about whether a move needs a
 * target. Spread moves, self-targeting moves, field moves and anything the engine
 * has locked must be issued bare — adding a target is rejected outright.
 */
const TARGETED_TYPES = new Set([
  "normal",
  "any",
  "adjacentFoe",
  "adjacentAlly",
  "adjacentAllyOrSelf",
]);

export const needsTarget = (move: Pick<MoveView, "target">) =>
  !!move.target && TARGETED_TYPES.has(move.target);

export type LogEntry = {
  turn: number;
  text: string;
  kind: "turn" | "move" | "damage" | "faint" | "status" | "field" | "info";
  side?: "player" | "opponent";
};
