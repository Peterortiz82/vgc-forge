CREATE TABLE "battles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"format_id" text NOT NULL,
	"dataset_id" uuid NOT NULL,
	"team_id" uuid,
	"mode" text NOT NULL,
	"seed" jsonb NOT NULL,
	"player_team" jsonb NOT NULL,
	"opponent_team" jsonb NOT NULL,
	"opponent_label" text NOT NULL,
	"opponent_source" text NOT NULL,
	"ai_level" text NOT NULL,
	"choices" jsonb NOT NULL,
	"status" text NOT NULL,
	"turn" integer DEFAULT 0 NOT NULL,
	"result" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "drill_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"scenario_id" uuid,
	"battle_id" uuid,
	"dataset_id" uuid NOT NULL,
	"prompt" jsonb NOT NULL,
	"answer" jsonb NOT NULL,
	"score" double precision NOT NULL,
	"feedback" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scenarios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"source_battle_id" uuid,
	"dataset_id" uuid NOT NULL,
	"turn" integer NOT NULL,
	"label" text NOT NULL,
	"difficulty" text NOT NULL,
	"spec" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "generated_teams" ADD COLUMN "name" text;--> statement-breakpoint
ALTER TABLE "generated_teams" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "generated_teams" ADD COLUMN "preferences" jsonb;--> statement-breakpoint
ALTER TABLE "generated_teams" ADD COLUMN "parent_team_id" uuid;--> statement-breakpoint
ALTER TABLE "generated_teams" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "generated_teams" ADD COLUMN "archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "generated_teams" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "battles" ADD CONSTRAINT "battles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "battles" ADD CONSTRAINT "battles_format_id_formats_id_fk" FOREIGN KEY ("format_id") REFERENCES "public"."formats"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "battles" ADD CONSTRAINT "battles_dataset_id_competitive_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."competitive_datasets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "battles" ADD CONSTRAINT "battles_team_id_generated_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."generated_teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drill_attempts" ADD CONSTRAINT "drill_attempts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drill_attempts" ADD CONSTRAINT "drill_attempts_scenario_id_scenarios_id_fk" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drill_attempts" ADD CONSTRAINT "drill_attempts_battle_id_battles_id_fk" FOREIGN KEY ("battle_id") REFERENCES "public"."battles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drill_attempts" ADD CONSTRAINT "drill_attempts_dataset_id_competitive_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."competitive_datasets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_source_battle_id_battles_id_fk" FOREIGN KEY ("source_battle_id") REFERENCES "public"."battles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenarios" ADD CONSTRAINT "scenarios_dataset_id_competitive_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."competitive_datasets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "battles_user_idx" ON "battles" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "battles_team_idx" ON "battles" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "drill_attempts_user_idx" ON "drill_attempts" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "drill_attempts_kind_idx" ON "drill_attempts" USING btree ("user_id","kind");--> statement-breakpoint
CREATE INDEX "scenarios_user_idx" ON "scenarios" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "scenarios_dataset_idx" ON "scenarios" USING btree ("dataset_id","difficulty");--> statement-breakpoint
ALTER TABLE "generated_teams" ADD CONSTRAINT "generated_teams_parent_team_id_generated_teams_id_fk" FOREIGN KEY ("parent_team_id") REFERENCES "public"."generated_teams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "generated_teams_lineage_idx" ON "generated_teams" USING btree ("parent_team_id","version");--> statement-breakpoint
CREATE INDEX "option_usage_option_idx" ON "option_usage" USING btree ("dataset_id","type","option");--> statement-breakpoint
CREATE INDEX "teammate_reverse_idx" ON "teammate_stats" USING btree ("dataset_id","teammate_id");