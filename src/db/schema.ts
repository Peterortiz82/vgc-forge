import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const datasetStatus = pgEnum("dataset_status", [
  "importing",
  "ready",
  "failed",
  "superseded",
]);
export const datasetSource = pgEnum("dataset_source", [
  "official",
  "showdown",
  "smogon-chaos",
  "tournament",
]);

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  // Reserved for a future OAuth/hosted provider. First-party email+password
  // sign-in stores nothing here, so it stays nullable and unused.
  externalAuthId: text("external_auth_id").unique(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

/**
 * Server-side sessions. Only the SHA-256 of the session token is stored, so a
 * database dump cannot be replayed as a live session.
 */
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("sessions_user_idx").on(table.userId),
    index("sessions_expires_idx").on(table.expiresAt),
  ],
);

export const games = pgTable("games", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  generation: integer("generation").notNull(),
  platform: text("platform").notNull(),
  current: boolean("current").default(false).notNull(),
});

export const formats = pgTable(
  "formats",
  {
    id: text("id").primaryKey(),
    gameId: text("game_id")
      .references(() => games.id)
      .notNull(),
    name: text("name").notNull(),
    regulation: text("regulation").notNull(),
    showdownFormatId: text("showdown_format_id"),
    officialRulesUrl: text("official_rules_url").notNull(),
    validFrom: timestamp("valid_from", { withTimezone: true }),
    validUntil: timestamp("valid_until", { withTimezone: true }),
    teamSize: integer("team_size").default(6).notNull(),
    bringSize: integer("bring_size").default(4).notNull(),
    speciesClause: boolean("species_clause").default(true).notNull(),
    itemClause: boolean("item_clause").default(true).notNull(),
    restrictedLimit: integer("restricted_limit"),
    openTeamSheet: boolean("open_team_sheet").default(true).notNull(),
    active: boolean("active").default(false).notNull(),
    rulesHash: text("rules_hash").notNull(),
    rules: jsonb("rules").$type<Record<string, unknown>>().notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("formats_game_idx").on(table.gameId),
    index("formats_active_idx").on(table.active),
  ],
);

export const sourceRecords = pgTable(
  "source_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    formatId: text("format_id")
      .references(() => formats.id)
      .notNull(),
    kind: datasetSource("kind").notNull(),
    label: text("label").notNull(),
    url: text("url").notNull(),
    retrievedAt: timestamp("retrieved_at", { withTimezone: true }).notNull(),
    contentHash: text("content_hash").notNull(),
    authoritative: boolean("authoritative").default(false).notNull(),
  },
  (table) => [
    uniqueIndex("source_records_content_idx").on(
      table.formatId,
      table.contentHash,
    ),
  ],
);

export const pokemon = pgTable(
  "pokemon",
  {
    id: text("id").primaryKey(),
    nationalDex: integer("national_dex").notNull(),
    displayName: text("display_name").notNull(),
    baseSpeciesId: text("base_species_id"),
    formName: text("form_name"),
    types: jsonb("types").$type<string[]>().notNull(),
    baseStats: jsonb("base_stats").$type<Record<string, number>>().notNull(),
    canonicalData: jsonb("canonical_data")
      .$type<Record<string, unknown>>()
      .notNull(),
  },
  (table) => [
    index("pokemon_national_dex_idx").on(table.nationalDex),
    index("pokemon_base_species_idx").on(table.baseSpeciesId),
  ],
);

export const formatPokemon = pgTable(
  "format_pokemon",
  {
    formatId: text("format_id")
      .references(() => formats.id)
      .notNull(),
    pokemonId: text("pokemon_id")
      .references(() => pokemon.id)
      .notNull(),
    legal: boolean("legal").notNull(),
    restricted: boolean("restricted").default(false).notNull(),
    mythical: boolean("mythical").default(false).notNull(),
    legalAbilities: jsonb("legal_abilities").$type<string[]>().notNull(),
    legalMoves: jsonb("legal_moves").$type<string[]>().notNull(),
    legalItems: jsonb("legal_items").$type<string[]>(),
    sourceRecordId: uuid("source_record_id").references(() => sourceRecords.id),
  },
  (table) => [
    primaryKey({ columns: [table.formatId, table.pokemonId] }),
    index("format_pokemon_legal_idx").on(table.formatId, table.legal),
  ],
);

export const competitiveDatasets = pgTable(
  "competitive_datasets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    formatId: text("format_id")
      .references(() => formats.id)
      .notNull(),
    source: datasetSource("source").notNull(),
    month: text("month").notNull(),
    ratingCutoff: integer("rating_cutoff").notNull(),
    sampleSize: bigint("sample_size", { mode: "number" }).notNull(),
    sourceUrl: text("source_url").notNull(),
    contentHash: text("content_hash").notNull(),
    status: datasetStatus("status").notNull(),
    error: text("error"),
    importedAt: timestamp("imported_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("datasets_version_idx").on(
      table.formatId,
      table.month,
      table.ratingCutoff,
      table.contentHash,
    ),
    index("datasets_selection_idx").on(
      table.formatId,
      table.status,
      table.month,
      table.ratingCutoff,
    ),
  ],
);

export const pokemonUsage = pgTable(
  "pokemon_usage",
  {
    datasetId: uuid("dataset_id")
      .references(() => competitiveDatasets.id, { onDelete: "cascade" })
      .notNull(),
    pokemonId: text("pokemon_id")
      .references(() => pokemon.id)
      .notNull(),
    usage: doublePrecision("usage").notNull(),
    rawCount: bigint("raw_count", { mode: "number" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.datasetId, table.pokemonId] }),
    index("pokemon_usage_rank_idx").on(table.datasetId, table.usage),
  ],
);

export const teammateStats = pgTable(
  "teammate_stats",
  {
    datasetId: uuid("dataset_id")
      .references(() => competitiveDatasets.id, { onDelete: "cascade" })
      .notNull(),
    pokemonId: text("pokemon_id")
      .references(() => pokemon.id)
      .notNull(),
    teammateId: text("teammate_id")
      .references(() => pokemon.id)
      .notNull(),
    count: bigint("count", { mode: "number" }).notNull(),
    conditionalUsage: doublePrecision("conditional_usage").notNull(),
    lift: doublePrecision("lift").notNull(),
    effectiveSampleSize: bigint("effective_sample_size", {
      mode: "number",
    }).notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.datasetId, table.pokemonId, table.teammateId],
    }),
    index("teammate_lookup_idx").on(
      table.datasetId,
      table.pokemonId,
      table.lift,
    ),
  ],
);

export const optionType = pgEnum("option_type", [
  "move",
  "item",
  "ability",
  "nature",
  "spread",
  "tera",
  "counter",
]);

export const optionUsage = pgTable(
  "option_usage",
  {
    datasetId: uuid("dataset_id")
      .references(() => competitiveDatasets.id, { onDelete: "cascade" })
      .notNull(),
    pokemonId: text("pokemon_id")
      .references(() => pokemon.id)
      .notNull(),
    type: optionType("type").notNull(),
    option: text("option").notNull(),
    usage: doublePrecision("usage").notNull(),
    count: doublePrecision("count"),
  },
  (table) => [
    primaryKey({
      columns: [table.datasetId, table.pokemonId, table.type, table.option],
    }),
    index("option_usage_lookup_idx").on(
      table.datasetId,
      table.pokemonId,
      table.type,
      table.usage,
    ),
  ],
);

export const observedSets = pgTable(
  "observed_sets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    datasetId: uuid("dataset_id")
      .references(() => competitiveDatasets.id, { onDelete: "cascade" })
      .notNull(),
    pokemonId: text("pokemon_id")
      .references(() => pokemon.id)
      .notNull(),
    ability: text("ability").notNull(),
    item: text("item").notNull(),
    nature: text("nature").notNull(),
    teraType: text("tera_type"),
    evs: jsonb("evs").$type<Record<string, number>>().notNull(),
    ivs: jsonb("ivs").$type<Record<string, number>>(),
    moves: jsonb("moves").$type<string[]>().notNull(),
    roles: jsonb("roles").$type<string[]>().notNull(),
    confidence: doublePrecision("confidence").notNull(),
    observedCount: bigint("observed_count", { mode: "number" }),
    correlationSource: text("correlation_source").notNull(),
  },
  (table) => [
    index("observed_sets_lookup_idx").on(
      table.datasetId,
      table.pokemonId,
      table.confidence,
    ),
  ],
);

export const metaThreats = pgTable(
  "meta_threats",
  {
    datasetId: uuid("dataset_id")
      .references(() => competitiveDatasets.id, { onDelete: "cascade" })
      .notNull(),
    pokemonId: text("pokemon_id")
      .references(() => pokemon.id)
      .notNull(),
    rank: integer("rank").notNull(),
    score: doublePrecision("score").notNull(),
    evidence: jsonb("evidence").$type<Record<string, unknown>>().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.datasetId, table.pokemonId] }),
    index("meta_threat_rank_idx").on(table.datasetId, table.rank),
  ],
);

export const generatedTeams = pgTable(
  "generated_teams",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    formatId: text("format_id")
      .references(() => formats.id)
      .notNull(),
    datasetId: uuid("dataset_id")
      .references(() => competitiveDatasets.id)
      .notNull(),
    anchorPokemonId: text("anchor_pokemon_id")
      .references(() => pokemon.id)
      .notNull(),
    mode: text("mode").notNull(),
    team: jsonb("team").$type<Record<string, unknown>[]>().notNull(),
    score: doublePrecision("score").notNull(),
    confidence: doublePrecision("confidence").notNull(),
    generatorVersion: text("generator_version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("generated_teams_user_idx").on(table.userId, table.createdAt),
    index("generated_teams_repro_idx").on(
      table.formatId,
      table.datasetId,
      table.anchorPokemonId,
      table.mode,
    ),
  ],
);

export const recommendationScores = pgTable(
  "recommendation_scores",
  {
    teamId: uuid("team_id")
      .references(() => generatedTeams.id, { onDelete: "cascade" })
      .notNull(),
    pokemonId: text("pokemon_id")
      .references(() => pokemon.id)
      .notNull(),
    score: doublePrecision("score").notNull(),
    breakdown: jsonb("breakdown").$type<Record<string, number>>().notNull(),
    reasons: jsonb("reasons").$type<string[]>().notNull(),
  },
  (table) => [primaryKey({ columns: [table.teamId, table.pokemonId] })],
);

export const validationResults = pgTable(
  "validation_results",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    teamId: uuid("team_id")
      .references(() => generatedTeams.id, { onDelete: "cascade" })
      .notNull(),
    validator: text("validator").notNull(),
    valid: boolean("valid").notNull(),
    issues: jsonb("issues").$type<Record<string, unknown>[]>().notNull(),
    rulesHash: text("rules_hash").notNull(),
    validatedAt: timestamp("validated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("validation_results_team_idx").on(table.teamId)],
);

export const userPreferences = pgTable("user_preferences", {
  userId: uuid("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .primaryKey(),
  defaultFormatId: text("default_format_id").references(() => formats.id),
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});
