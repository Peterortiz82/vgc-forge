export const POKEMON_TYPES = [
  "Normal",
  "Fire",
  "Water",
  "Electric",
  "Grass",
  "Ice",
  "Fighting",
  "Poison",
  "Ground",
  "Flying",
  "Psychic",
  "Bug",
  "Rock",
  "Ghost",
  "Dragon",
  "Dark",
  "Steel",
  "Fairy",
] as const;
export type PokemonType = (typeof POKEMON_TYPES)[number];
export type TeamRole =
  | "Physical attacker"
  | "Special attacker"
  | "Bulky attacker"
  | "Fast attacker"
  | "Trick Room attacker"
  | "Trick Room setter"
  | "Tailwind setter"
  | "Icy Wind / Electroweb"
  | "Fake Out"
  | "Intimidate"
  | "Redirection"
  | "Weather setter"
  | "Terrain setter"
  | "Weather abuser"
  | "Terrain abuser"
  | "Priority damage"
  | "Setup"
  | "Haze / stat reset"
  | "Screens"
  | "Healing support"
  | "Status disruption"
  | "Pivoting"
  | "Wide Guard"
  | "Defensive switch"
  | "Primary win condition"
  | "Mixed attacker"
  | "Setup sweeper"
  | "Choice-item attacker"
  | "Speed-control support"
  | "Damage reduction"
  | "Weather abuser"
  | "Terrain abuser"
  | "Recovery support"
  | "Sleep pressure"
  | "Taunt"
  | "Haze"
  | "Clear Smog"
  | "Quick Guard"
  | "Follow Me"
  | "Rage Powder"
  | "Helping Hand"
  | "Coaching"
  | "Disable"
  | "Encore"
  | "Offensive pressure"
  | "Restricted Pokémon"
  | "Secondary win condition";
export type PlaystyleTag =
  "Balance" | "Hyper offense" | "Bulky offense" | "Trick Room" | "Weather";
export type SpeedMode = "Automatic" | "Fast" | "Trick Room" | "Mixed";
export type RiskPreference = "Consistent" | "Flexible" | "Aggressive";
export type StatSpread = {
  hp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
};
export type PokemonProfile = {
  speciesId: string;
  displayName: string;
  dexNumber: number;
  types: [PokemonType, PokemonType?];
  baseStats: StatSpread;
  roles: TeamRole[];
  styleTags: PlaystyleTag[];
  speedModes: SpeedMode[];
  setTemplateIds: string[];
  commonPartnerIds: string[];
  /** Known legal options for the loaded format. Empty means the source did not provide learnset evidence. */
  legalAbilities?: string[];
  legalMoves?: string[];
  restricted?: boolean;
  mythical?: boolean;
  baseSpeciesId?: string;
  battleOnly?: string | string[];
  requiredItem?: string;
  spriteUrl?: string;
};
export type CompetitiveSet = {
  id: string;
  speciesId: string;
  name: string;
  formatIds: string[];
  ability: string;
  item: string;
  teraType?: PokemonType;
  nature: string;
  evs: StatSpread;
  ivs?: Partial<StatSpread>;
  moves: [string, string, string, string];
  roles: TeamRole[];
  styleTags: PlaystyleTag[];
  speedModes: SpeedMode[];
  confidence: "sample" | "low" | "medium" | "high";
  source?: { label: string; date?: string };
  notes: string[];
};
export type VgcFormat = {
  id: string;
  name: string;
  generation: number;
  game: string;
  rulesetLabel: string;
  showdownFormatId?: string;
  sourceLabel?: string;
  restrictedPokemonLimit?: number;
  mythicalAllowed?: boolean;
  /** When present, this format's source has supplied a complete species allowlist. */
  legalSpeciesIds?: string[];
  /** A format cannot generate a team until a matching competitive snapshot exists. */
  datasetStatus?: "fallback" | "import-required" | "ready";
  speciesClause: boolean;
  itemClause: boolean;
};
export type SeedEvidence = {
  speciesUsage: Record<string, number>;
  teammateWeights: Record<string, Record<string, number>>;
  snapshotDate: string;
  sourceLabel: string;
};
export type RecommendationBreakdown = {
  candidateId: string;
  totalScore: number;
  roleCoverageScore: number;
  defensiveSynergyScore: number;
  offensiveCoverageScore: number;
  speedCompatibilityScore: number;
  playstyleScore: number;
  partnerDataScore: number;
  redundancyPenalty: number;
  itemConflictPenalty: number;
  reasons: string[];
  cautions: string[];
};
export type TeamSlot = {
  speciesId: string;
  set: CompetitiveSet;
  origin: "selected" | "generated";
  locked: boolean;
  customized?: boolean;
  breakdown?: RecommendationBreakdown;
  recommendationReason?: string;
};
export type Preferences = {
  playstyle: "No preference" | PlaystyleTag;
  speedMode: SpeedMode;
  risk: RiskPreference;
};
export type TeamAnalysis = {
  roleCoverage: {
    label: string;
    status: "covered" | "partial" | "missing";
    detail: string;
  }[];
  weaknesses: {
    type: PokemonType;
    weak: number;
    resistant: number;
    immune: number;
    severity: "high" | "medium" | "low";
  }[];
  fastest: PokemonProfile;
  slowest: PokemonProfile;
  speedControl: string[];
  priorityUsers: string[];
  summary: string;
  leads: { pair: string; purpose: string }[];
  missingRoles: TeamRole[];
};
export type EvidenceKind = "verified" | "observed" | "derived";
export type TeamPlaybook = {
  title: string;
  subtitle: string;
  formatName: string;
  identity: {
    archetype: string;
    summary: string;
    winConditions: string[];
    speedPlan: string;
    riskPlan: string;
  };
  members: {
    speciesId: string;
    name: string;
    item: string;
    ability: string;
    moves: string[];
    roles: TeamRole[];
    job: string;
  }[];
  suggestedLeads: {
    names: [string, string];
    title: string;
    purpose: string;
    useWhen: string;
    caution: string;
  }[];
  matchups: {
    title: string;
    plan: string;
    tools: string[];
  }[];
  pressureMap: {
    type: PokemonType;
    weakNames: string[];
    safeSwitches: string[];
    severity: "high" | "medium" | "low";
  }[];
  previewChecklist: string[];
  provenance: {
    kind: EvidenceKind;
    label: string;
    detail: string;
  }[];
  disclaimer: string;
};
export type ValidationIssue = {
  severity: "error" | "warning";
  code: string;
  message: string;
  slot?: number;
  field?: string;
};
