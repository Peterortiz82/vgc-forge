CREATE TYPE "public"."dataset_source" AS ENUM('official', 'showdown', 'smogon-chaos', 'tournament');--> statement-breakpoint
CREATE TYPE "public"."dataset_status" AS ENUM('importing', 'ready', 'failed', 'superseded');--> statement-breakpoint
CREATE TYPE "public"."option_type" AS ENUM('move', 'item', 'ability', 'nature', 'spread', 'tera', 'counter');--> statement-breakpoint
CREATE TABLE "competitive_datasets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"format_id" text NOT NULL,
	"source" "dataset_source" NOT NULL,
	"month" text NOT NULL,
	"rating_cutoff" integer NOT NULL,
	"sample_size" bigint NOT NULL,
	"source_url" text NOT NULL,
	"content_hash" text NOT NULL,
	"status" "dataset_status" NOT NULL,
	"error" text,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "format_pokemon" (
	"format_id" text NOT NULL,
	"pokemon_id" text NOT NULL,
	"legal" boolean NOT NULL,
	"restricted" boolean DEFAULT false NOT NULL,
	"mythical" boolean DEFAULT false NOT NULL,
	"legal_abilities" jsonb NOT NULL,
	"legal_moves" jsonb NOT NULL,
	"legal_items" jsonb,
	"source_record_id" uuid,
	CONSTRAINT "format_pokemon_format_id_pokemon_id_pk" PRIMARY KEY("format_id","pokemon_id")
);
--> statement-breakpoint
CREATE TABLE "formats" (
	"id" text PRIMARY KEY NOT NULL,
	"game_id" text NOT NULL,
	"name" text NOT NULL,
	"regulation" text NOT NULL,
	"showdown_format_id" text,
	"official_rules_url" text NOT NULL,
	"valid_from" timestamp with time zone,
	"valid_until" timestamp with time zone,
	"team_size" integer DEFAULT 6 NOT NULL,
	"bring_size" integer DEFAULT 4 NOT NULL,
	"species_clause" boolean DEFAULT true NOT NULL,
	"item_clause" boolean DEFAULT true NOT NULL,
	"restricted_limit" integer,
	"open_team_sheet" boolean DEFAULT true NOT NULL,
	"active" boolean DEFAULT false NOT NULL,
	"rules_hash" text NOT NULL,
	"rules" jsonb NOT NULL,
	"verified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "games" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"generation" integer NOT NULL,
	"platform" text NOT NULL,
	"current" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "generated_teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"format_id" text NOT NULL,
	"dataset_id" uuid NOT NULL,
	"anchor_pokemon_id" text NOT NULL,
	"mode" text NOT NULL,
	"team" jsonb NOT NULL,
	"score" double precision NOT NULL,
	"confidence" double precision NOT NULL,
	"generator_version" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "meta_threats" (
	"dataset_id" uuid NOT NULL,
	"pokemon_id" text NOT NULL,
	"rank" integer NOT NULL,
	"score" double precision NOT NULL,
	"evidence" jsonb NOT NULL,
	CONSTRAINT "meta_threats_dataset_id_pokemon_id_pk" PRIMARY KEY("dataset_id","pokemon_id")
);
--> statement-breakpoint
CREATE TABLE "observed_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dataset_id" uuid NOT NULL,
	"pokemon_id" text NOT NULL,
	"ability" text NOT NULL,
	"item" text NOT NULL,
	"nature" text NOT NULL,
	"tera_type" text,
	"evs" jsonb NOT NULL,
	"ivs" jsonb,
	"moves" jsonb NOT NULL,
	"roles" jsonb NOT NULL,
	"confidence" double precision NOT NULL,
	"observed_count" bigint,
	"correlation_source" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "option_usage" (
	"dataset_id" uuid NOT NULL,
	"pokemon_id" text NOT NULL,
	"type" "option_type" NOT NULL,
	"option" text NOT NULL,
	"usage" double precision NOT NULL,
	"count" double precision,
	CONSTRAINT "option_usage_dataset_id_pokemon_id_type_option_pk" PRIMARY KEY("dataset_id","pokemon_id","type","option")
);
--> statement-breakpoint
CREATE TABLE "pokemon" (
	"id" text PRIMARY KEY NOT NULL,
	"national_dex" integer NOT NULL,
	"display_name" text NOT NULL,
	"base_species_id" text,
	"form_name" text,
	"types" jsonb NOT NULL,
	"base_stats" jsonb NOT NULL,
	"canonical_data" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pokemon_usage" (
	"dataset_id" uuid NOT NULL,
	"pokemon_id" text NOT NULL,
	"usage" double precision NOT NULL,
	"raw_count" bigint NOT NULL,
	CONSTRAINT "pokemon_usage_dataset_id_pokemon_id_pk" PRIMARY KEY("dataset_id","pokemon_id")
);
--> statement-breakpoint
CREATE TABLE "recommendation_scores" (
	"team_id" uuid NOT NULL,
	"pokemon_id" text NOT NULL,
	"score" double precision NOT NULL,
	"breakdown" jsonb NOT NULL,
	"reasons" jsonb NOT NULL,
	CONSTRAINT "recommendation_scores_team_id_pokemon_id_pk" PRIMARY KEY("team_id","pokemon_id")
);
--> statement-breakpoint
CREATE TABLE "source_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"format_id" text NOT NULL,
	"kind" "dataset_source" NOT NULL,
	"label" text NOT NULL,
	"url" text NOT NULL,
	"retrieved_at" timestamp with time zone NOT NULL,
	"content_hash" text NOT NULL,
	"authoritative" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teammate_stats" (
	"dataset_id" uuid NOT NULL,
	"pokemon_id" text NOT NULL,
	"teammate_id" text NOT NULL,
	"count" bigint NOT NULL,
	"conditional_usage" double precision NOT NULL,
	"lift" double precision NOT NULL,
	"effective_sample_size" bigint NOT NULL,
	CONSTRAINT "teammate_stats_dataset_id_pokemon_id_teammate_id_pk" PRIMARY KEY("dataset_id","pokemon_id","teammate_id")
);
--> statement-breakpoint
CREATE TABLE "user_preferences" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"default_format_id" text,
	"settings" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"external_auth_id" text,
	"email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_external_auth_id_unique" UNIQUE("external_auth_id")
);
--> statement-breakpoint
CREATE TABLE "validation_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"team_id" uuid NOT NULL,
	"validator" text NOT NULL,
	"valid" boolean NOT NULL,
	"issues" jsonb NOT NULL,
	"rules_hash" text NOT NULL,
	"validated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "competitive_datasets" ADD CONSTRAINT "competitive_datasets_format_id_formats_id_fk" FOREIGN KEY ("format_id") REFERENCES "public"."formats"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "format_pokemon" ADD CONSTRAINT "format_pokemon_format_id_formats_id_fk" FOREIGN KEY ("format_id") REFERENCES "public"."formats"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "format_pokemon" ADD CONSTRAINT "format_pokemon_pokemon_id_pokemon_id_fk" FOREIGN KEY ("pokemon_id") REFERENCES "public"."pokemon"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "format_pokemon" ADD CONSTRAINT "format_pokemon_source_record_id_source_records_id_fk" FOREIGN KEY ("source_record_id") REFERENCES "public"."source_records"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "formats" ADD CONSTRAINT "formats_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generated_teams" ADD CONSTRAINT "generated_teams_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generated_teams" ADD CONSTRAINT "generated_teams_format_id_formats_id_fk" FOREIGN KEY ("format_id") REFERENCES "public"."formats"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generated_teams" ADD CONSTRAINT "generated_teams_dataset_id_competitive_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."competitive_datasets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generated_teams" ADD CONSTRAINT "generated_teams_anchor_pokemon_id_pokemon_id_fk" FOREIGN KEY ("anchor_pokemon_id") REFERENCES "public"."pokemon"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meta_threats" ADD CONSTRAINT "meta_threats_dataset_id_competitive_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."competitive_datasets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meta_threats" ADD CONSTRAINT "meta_threats_pokemon_id_pokemon_id_fk" FOREIGN KEY ("pokemon_id") REFERENCES "public"."pokemon"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "observed_sets" ADD CONSTRAINT "observed_sets_dataset_id_competitive_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."competitive_datasets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "observed_sets" ADD CONSTRAINT "observed_sets_pokemon_id_pokemon_id_fk" FOREIGN KEY ("pokemon_id") REFERENCES "public"."pokemon"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "option_usage" ADD CONSTRAINT "option_usage_dataset_id_competitive_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."competitive_datasets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "option_usage" ADD CONSTRAINT "option_usage_pokemon_id_pokemon_id_fk" FOREIGN KEY ("pokemon_id") REFERENCES "public"."pokemon"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pokemon_usage" ADD CONSTRAINT "pokemon_usage_dataset_id_competitive_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."competitive_datasets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pokemon_usage" ADD CONSTRAINT "pokemon_usage_pokemon_id_pokemon_id_fk" FOREIGN KEY ("pokemon_id") REFERENCES "public"."pokemon"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recommendation_scores" ADD CONSTRAINT "recommendation_scores_team_id_generated_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."generated_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recommendation_scores" ADD CONSTRAINT "recommendation_scores_pokemon_id_pokemon_id_fk" FOREIGN KEY ("pokemon_id") REFERENCES "public"."pokemon"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_records" ADD CONSTRAINT "source_records_format_id_formats_id_fk" FOREIGN KEY ("format_id") REFERENCES "public"."formats"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teammate_stats" ADD CONSTRAINT "teammate_stats_dataset_id_competitive_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."competitive_datasets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teammate_stats" ADD CONSTRAINT "teammate_stats_pokemon_id_pokemon_id_fk" FOREIGN KEY ("pokemon_id") REFERENCES "public"."pokemon"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teammate_stats" ADD CONSTRAINT "teammate_stats_teammate_id_pokemon_id_fk" FOREIGN KEY ("teammate_id") REFERENCES "public"."pokemon"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_default_format_id_formats_id_fk" FOREIGN KEY ("default_format_id") REFERENCES "public"."formats"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "validation_results" ADD CONSTRAINT "validation_results_team_id_generated_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."generated_teams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "datasets_version_idx" ON "competitive_datasets" USING btree ("format_id","month","rating_cutoff","content_hash");--> statement-breakpoint
CREATE INDEX "datasets_selection_idx" ON "competitive_datasets" USING btree ("format_id","status","month","rating_cutoff");--> statement-breakpoint
CREATE INDEX "format_pokemon_legal_idx" ON "format_pokemon" USING btree ("format_id","legal");--> statement-breakpoint
CREATE INDEX "formats_game_idx" ON "formats" USING btree ("game_id");--> statement-breakpoint
CREATE INDEX "formats_active_idx" ON "formats" USING btree ("active");--> statement-breakpoint
CREATE INDEX "generated_teams_user_idx" ON "generated_teams" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "generated_teams_repro_idx" ON "generated_teams" USING btree ("format_id","dataset_id","anchor_pokemon_id","mode");--> statement-breakpoint
CREATE INDEX "meta_threat_rank_idx" ON "meta_threats" USING btree ("dataset_id","rank");--> statement-breakpoint
CREATE INDEX "observed_sets_lookup_idx" ON "observed_sets" USING btree ("dataset_id","pokemon_id","confidence");--> statement-breakpoint
CREATE INDEX "option_usage_lookup_idx" ON "option_usage" USING btree ("dataset_id","pokemon_id","type","usage");--> statement-breakpoint
CREATE INDEX "pokemon_national_dex_idx" ON "pokemon" USING btree ("national_dex");--> statement-breakpoint
CREATE INDEX "pokemon_base_species_idx" ON "pokemon" USING btree ("base_species_id");--> statement-breakpoint
CREATE INDEX "pokemon_usage_rank_idx" ON "pokemon_usage" USING btree ("dataset_id","usage");--> statement-breakpoint
CREATE UNIQUE INDEX "source_records_content_idx" ON "source_records" USING btree ("format_id","content_hash");--> statement-breakpoint
CREATE INDEX "teammate_lookup_idx" ON "teammate_stats" USING btree ("dataset_id","pokemon_id","lift");--> statement-breakpoint
CREATE INDEX "validation_results_team_idx" ON "validation_results" USING btree ("team_id");