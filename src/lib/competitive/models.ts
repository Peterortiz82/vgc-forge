import {
  CompetitiveSet,
  PokemonProfile,
  TeamRole,
  VgcFormat,
} from "@/types/domain";

export type DatasetStatus = "ready" | "failed" | "fallback";

export type CompetitiveDataset = {
  id: string;
  format: VgcFormat;
  month: string;
  ratingCutoff: number;
  sampleSize: number;
  source: "smogon-chaos" | "fallback" | "tournament";
  sourceUrl?: string;
  importedAt: string;
  status: DatasetStatus;
  failureReason?: string;
};

export type UsageRecord = {
  speciesId: string;
  usage: number;
  rawCount: number;
};

export type TeammateRecord = {
  speciesId: string;
  teammateId: string;
  count: number;
  conditionalUsage: number;
  lift: number;
  sampleSize: number;
};

export type OptionUsage = {
  name: string;
  usage: number;
  count?: number;
};

export type SpeciesCompetitiveData = {
  speciesId: string;
  usage: UsageRecord;
  abilities: OptionUsage[];
  items: OptionUsage[];
  moves: OptionUsage[];
  teraTypes: OptionUsage[];
  natures: OptionUsage[];
  spreads: OptionUsage[];
  checksAndCounters: OptionUsage[];
  roles: TeamRole[];
};

/**
 * A deliberately file-backed normalized store. The project has no database
 * configured, so this is the durable import boundary rather than pretending a
 * database exists. It can be mapped one-for-one to tables later.
 */
export type CompetitiveSnapshot = {
  schemaVersion: 1;
  datasets: CompetitiveDataset[];
  profiles: PokemonProfile[];
  sets: CompetitiveSet[];
  species: SpeciesCompetitiveData[];
  teammates: TeammateRecord[];
  metaThreats: UsageRecord[];
};

export type ImportSummary = {
  dataset: CompetitiveDataset;
  pokemonCount: number;
  teammateCount: number;
  warningCount: number;
};
