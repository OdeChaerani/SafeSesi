-- SafeSesi: struktur database lengkap (semua migrasi supabase/migrations diputar berurutan).
-- Untuk database baru: jalankan seluruh berkas ini sekali, lalu seed_skenario.sql.
-- Ini bukan dump pg_dump; kalau skema berubah, buat ulang dari migrasi terbaru.

-- ===== migrations\20261116000000_init_schema.sql =====



SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_graphql" WITH SCHEMA "graphql";






CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE TYPE "public"."ambivalence_lean" AS ENUM (
    'toward_change',
    'toward_status_quo',
    'both'
);


ALTER TYPE "public"."ambivalence_lean" OWNER TO "postgres";


CREATE TYPE "public"."consent_kind" AS ENUM (
    'data_use',
    'microphone',
    'camera'
);


ALTER TYPE "public"."consent_kind" OWNER TO "postgres";


CREATE TYPE "public"."disclosure_level" AS ENUM (
    'guarded',
    'medium',
    'high'
);


ALTER TYPE "public"."disclosure_level" OWNER TO "postgres";


CREATE TYPE "public"."evaluation_status" AS ENUM (
    'running',
    'completed',
    'failed'
);


ALTER TYPE "public"."evaluation_status" OWNER TO "postgres";


CREATE TYPE "public"."facial_expression" AS ENUM (
    'neutral',
    'happy',
    'sad',
    'angry',
    'disgust',
    'fear',
    'surprise'
);


ALTER TYPE "public"."facial_expression" OWNER TO "postgres";


CREATE TYPE "public"."feedback_kind" AS ENUM (
    'strength',
    'improvement',
    'alternative_response'
);


ALTER TYPE "public"."feedback_kind" OWNER TO "postgres";


CREATE TYPE "public"."global_dimension" AS ENUM (
    'cultivating_change_talk',
    'softening_sustain_talk',
    'partnership',
    'empathy'
);


ALTER TYPE "public"."global_dimension" OWNER TO "postgres";


CREATE TYPE "public"."mi_process" AS ENUM (
    'engaging',
    'focusing',
    'evoking',
    'planning',
    'insufficient_evidence'
);


ALTER TYPE "public"."mi_process" OWNER TO "postgres";


CREATE TYPE "public"."miti_code" AS ENUM (
    'GI',
    'P',
    'PWP',
    'Q',
    'SR',
    'CR',
    'AF',
    'SEEK',
    'EA',
    'CONFRONT'
);


ALTER TYPE "public"."miti_code" OWNER TO "postgres";


CREATE TYPE "public"."review_status" AS ENUM (
    'draft',
    'reviewed',
    'approved'
);


ALTER TYPE "public"."review_status" OWNER TO "postgres";


CREATE TYPE "public"."scenario_visibility" AS ENUM (
    'class',
    'catalog'
);


ALTER TYPE "public"."scenario_visibility" OWNER TO "postgres";


CREATE TYPE "public"."session_status" AS ENUM (
    'in_progress',
    'completed'
);


ALTER TYPE "public"."session_status" OWNER TO "postgres";


CREATE TYPE "public"."speaker" AS ENUM (
    'counselor',
    'client'
);


ALTER TYPE "public"."speaker" OWNER TO "postgres";


CREATE TYPE "public"."topic_source" AS ENUM (
    'main_problem',
    'history_impact',
    'expectation_change_context',
    'hidden_fact'
);


ALTER TYPE "public"."topic_source" OWNER TO "postgres";


CREATE TYPE "public"."user_role" AS ENUM (
    'student',
    'lecturer',
    'admin'
);


ALTER TYPE "public"."user_role" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."build_scenario_snapshot"("p_scenario_id" bigint) RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    AS $$
    SELECT jsonb_build_object(
        'scenario',      to_jsonb(sc) - 'owner_id' - 'deleted_at',
        'persona',       to_jsonb(p)  - 'scenario_id',
        'case',          to_jsonb(c)  - 'scenario_id',
        'initial_state', to_jsonb(i)  - 'scenario_id',
        'hidden_facts',  COALESCE((SELECT jsonb_agg(to_jsonb(h) - 'id' - 'scenario_id' ORDER BY h.sort_order)
                                   FROM scenario_hidden_facts h WHERE h.scenario_id = sc.id), '[]'::jsonb))
    FROM scenarios sc
    JOIN scenario_personas p       ON p.scenario_id = sc.id
    JOIN scenario_cases c          ON c.scenario_id = sc.id
    JOIN scenario_initial_states i ON i.scenario_id = sc.id
    WHERE sc.id = p_scenario_id;
$$;


ALTER FUNCTION "public"."build_scenario_snapshot"("p_scenario_id" bigint) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."check_miti_rules"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    v_speaker      speaker;
    v_turn_session bigint;
    v_eval_session bigint;
BEGIN
    SELECT t.speaker, t.session_id INTO v_speaker, v_turn_session FROM turns t WHERE t.id = NEW.turn_id;
    SELECT e.session_id INTO v_eval_session FROM evaluations e WHERE e.id = NEW.evaluation_id;

    IF v_turn_session IS DISTINCT FROM v_eval_session THEN
        RAISE EXCEPTION 'Turn % does not belong to the session of evaluation %', NEW.turn_id, NEW.evaluation_id;
    END IF;
    IF v_speaker <> 'counselor' THEN
        RAISE EXCEPTION 'MITI codes apply to counselor turns only (turn %)', NEW.turn_id;
    END IF;

    IF NEW.code IN ('SR', 'CR') AND EXISTS (
        SELECT 1 FROM miti_codes m
        WHERE m.evaluation_id = NEW.evaluation_id AND m.turn_id = NEW.turn_id
          AND m.code IN ('SR', 'CR') AND m.id <> NEW.id) THEN
        RAISE EXCEPTION 'A turn may have only one reflection code (SR or CR)';
    END IF;
    IF NEW.code IN ('P', 'PWP') AND EXISTS (
        SELECT 1 FROM miti_codes m
        WHERE m.evaluation_id = NEW.evaluation_id AND m.turn_id = NEW.turn_id
          AND m.code IN ('P', 'PWP') AND m.id <> NEW.id) THEN
        RAISE EXCEPTION 'A turn may have only one persuasion code (P or PWP)';
    END IF;
    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."check_miti_rules"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."purge_deleted_sessions"("days" integer DEFAULT 30) RETURNS integer
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    n integer;
BEGIN
    DELETE FROM sessions s
    WHERE s.deleted_at < now() - make_interval(days => days)
      AND NOT EXISTS (
            SELECT 1 FROM sessions c
            WHERE c.parent_session_id = s.id
              AND (c.deleted_at IS NULL OR c.deleted_at >= now() - make_interval(days => days)));
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END;
$$;


ALTER FUNCTION "public"."purge_deleted_sessions"("days" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."purge_old_refresh_tokens"("days" integer DEFAULT 7) RETURNS integer
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    n integer;
BEGIN
    DELETE FROM refresh_tokens
    WHERE LEAST(expires_at, COALESCE(revoked_at, expires_at)) < now() - make_interval(days => days);
    GET DIAGNOSTICS n = ROW_COUNT;
    RETURN n;
END;
$$;


ALTER FUNCTION "public"."purge_old_refresh_tokens"("days" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."set_updated_at"() OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."class_members" (
    "id" bigint NOT NULL,
    "class_id" bigint NOT NULL,
    "user_id" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone
);


ALTER TABLE "public"."class_members" OWNER TO "postgres";


ALTER TABLE "public"."class_members" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."class_members_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."class_scenarios" (
    "id" bigint NOT NULL,
    "class_id" bigint NOT NULL,
    "scenario_id" bigint NOT NULL,
    "assigned_by" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."class_scenarios" OWNER TO "postgres";


ALTER TABLE "public"."class_scenarios" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."class_scenarios_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."classes" (
    "id" bigint NOT NULL,
    "name" "text" NOT NULL,
    "academic_year" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone
);


ALTER TABLE "public"."classes" OWNER TO "postgres";


ALTER TABLE "public"."classes" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."classes_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."client_state_log" (
    "id" bigint NOT NULL,
    "session_id" bigint NOT NULL,
    "turn_id" bigint,
    "emotion_type" "text" NOT NULL,
    "emotion_cause" "text",
    "disclosure_level" "public"."disclosure_level" NOT NULL,
    "disclosure_trigger" "text",
    "reasons_to_change" "text",
    "reasons_to_maintain" "text",
    "ambivalence_lean" "public"."ambivalence_lean" NOT NULL,
    "discord_present" boolean NOT NULL,
    "discord_context" "text",
    "discord_response" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."client_state_log" OWNER TO "postgres";


ALTER TABLE "public"."client_state_log" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."client_state_log_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."consents" (
    "id" bigint NOT NULL,
    "user_id" bigint NOT NULL,
    "kind" "public"."consent_kind" NOT NULL,
    "version" "text" NOT NULL,
    "granted" boolean NOT NULL,
    "recorded_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."consents" OWNER TO "postgres";


ALTER TABLE "public"."consents" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."consents_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."evaluations" (
    "id" bigint NOT NULL,
    "session_id" bigint NOT NULL,
    "status" "public"."evaluation_status" DEFAULT 'running'::"public"."evaluation_status" NOT NULL,
    "guideline_version" "text" NOT NULL,
    "model_version" "text",
    "assessed_duration_seconds" integer,
    "limitation_notes" "text",
    "session_summary" "text",
    "completed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "evaluations_assessed_duration_seconds_check" CHECK (("assessed_duration_seconds" >= 0))
);


ALTER TABLE "public"."evaluations" OWNER TO "postgres";


ALTER TABLE "public"."evaluations" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."evaluations_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."face_observations" (
    "id" bigint NOT NULL,
    "session_id" bigint NOT NULL,
    "time_ms" integer NOT NULL,
    "turn_id" bigint,
    "expression" "public"."facial_expression",
    "score" numeric(5,4),
    "usable" boolean DEFAULT true NOT NULL,
    "note" "text",
    CONSTRAINT "face_observations_score_check" CHECK ((("score" >= (0)::numeric) AND ("score" <= (1)::numeric))),
    CONSTRAINT "face_observations_time_ms_check" CHECK (("time_ms" >= 0))
);


ALTER TABLE "public"."face_observations" OWNER TO "postgres";


ALTER TABLE "public"."face_observations" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."face_observations_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."feedback_items" (
    "id" bigint NOT NULL,
    "evaluation_id" bigint NOT NULL,
    "kind" "public"."feedback_kind" NOT NULL,
    "turn_id" bigint,
    "content" "text" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL
);


ALTER TABLE "public"."feedback_items" OWNER TO "postgres";


ALTER TABLE "public"."feedback_items" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."feedback_items_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."miti_codes" (
    "id" bigint NOT NULL,
    "evaluation_id" bigint NOT NULL,
    "turn_id" bigint NOT NULL,
    "unit_no" integer DEFAULT 1 NOT NULL,
    "code" "public"."miti_code" NOT NULL,
    "excerpt" "text" NOT NULL,
    "reason" "text" NOT NULL,
    "uncertainty_note" "text",
    CONSTRAINT "miti_codes_unit_no_check" CHECK (("unit_no" > 0))
);


ALTER TABLE "public"."miti_codes" OWNER TO "postgres";


ALTER TABLE "public"."miti_codes" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."miti_codes_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."miti_globals" (
    "id" bigint NOT NULL,
    "evaluation_id" bigint NOT NULL,
    "dimension" "public"."global_dimension" NOT NULL,
    "score" smallint,
    "reason" "text" NOT NULL,
    "evidence_turn_nos" integer[] DEFAULT '{}'::integer[] NOT NULL,
    CONSTRAINT "miti_globals_score_check" CHECK ((("score" >= 1) AND ("score" <= 5)))
);


ALTER TABLE "public"."miti_globals" OWNER TO "postgres";


ALTER TABLE "public"."miti_globals" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."miti_globals_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."process_observations" (
    "id" bigint NOT NULL,
    "evaluation_id" bigint NOT NULL,
    "process" "public"."mi_process" NOT NULL,
    "start_turn_no" integer,
    "end_turn_no" integer,
    "excerpt" "text",
    "reason" "text" NOT NULL,
    CONSTRAINT "process_observations_check" CHECK ((("end_turn_no" IS NULL) OR ("start_turn_no" IS NULL) OR ("end_turn_no" >= "start_turn_no")))
);


ALTER TABLE "public"."process_observations" OWNER TO "postgres";


ALTER TABLE "public"."process_observations" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."process_observations_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE SEQUENCE IF NOT EXISTS "public"."refresh_token_family_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."refresh_token_family_seq" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."refresh_tokens" (
    "id" bigint NOT NULL,
    "user_id" bigint NOT NULL,
    "family_id" bigint NOT NULL,
    "token_hash" "text" NOT NULL,
    "expires_at" timestamp with time zone NOT NULL,
    "revoked_at" timestamp with time zone,
    "replaced_by" bigint,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "refresh_tokens_check" CHECK (("expires_at" > "created_at"))
);


ALTER TABLE "public"."refresh_tokens" OWNER TO "postgres";


ALTER TABLE "public"."refresh_tokens" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."refresh_tokens_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."scenario_cases" (
    "scenario_id" bigint NOT NULL,
    "main_problem" "text" NOT NULL,
    "history_impact" "text",
    "expectation_change_context" "text" NOT NULL,
    "health_condition" "text",
    "initial_summary" "text"
);


ALTER TABLE "public"."scenario_cases" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."scenario_hidden_facts" (
    "id" bigint NOT NULL,
    "scenario_id" bigint NOT NULL,
    "code" "text" NOT NULL,
    "short_title" "text" NOT NULL,
    "fact" "text" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "min_disclosure_level" "public"."disclosure_level" DEFAULT 'medium'::"public"."disclosure_level" NOT NULL
);


ALTER TABLE "public"."scenario_hidden_facts" OWNER TO "postgres";


ALTER TABLE "public"."scenario_hidden_facts" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."scenario_hidden_facts_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."scenario_initial_states" (
    "scenario_id" bigint NOT NULL,
    "emotion_type" "text" NOT NULL,
    "emotion_cause" "text",
    "disclosure_level" "public"."disclosure_level" NOT NULL,
    "disclosure_trigger" "text",
    "reasons_to_change" "text",
    "reasons_to_maintain" "text",
    "ambivalence_lean" "public"."ambivalence_lean" NOT NULL,
    "discord_present" boolean DEFAULT false NOT NULL,
    "discord_context" "text",
    "discord_response" "text"
);


ALTER TABLE "public"."scenario_initial_states" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."scenario_personas" (
    "scenario_id" bigint NOT NULL,
    "name" "text" NOT NULL,
    "age" integer NOT NULL,
    "gender" "text" NOT NULL,
    "education" "text",
    "occupation" "text",
    "marital_status" "text",
    "family_background" "text",
    "personality" "text" NOT NULL,
    "communication_style" "text" NOT NULL,
    "additional_background" "text",
    CONSTRAINT "scenario_personas_age_check" CHECK ((("age" >= 10) AND ("age" <= 120)))
);


ALTER TABLE "public"."scenario_personas" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."scenarios" (
    "id" bigint NOT NULL,
    "title" "text" NOT NULL,
    "owner_id" bigint NOT NULL,
    "visibility" "public"."scenario_visibility" DEFAULT 'class'::"public"."scenario_visibility" NOT NULL,
    "review_status" "public"."review_status" DEFAULT 'draft'::"public"."review_status" NOT NULL,
    "change_target" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone
);


ALTER TABLE "public"."scenarios" OWNER TO "postgres";


ALTER TABLE "public"."scenarios" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."scenarios_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."session_topics" (
    "id" bigint NOT NULL,
    "session_id" bigint NOT NULL,
    "sort_order" integer NOT NULL,
    "name" "text" NOT NULL,
    "source" "public"."topic_source" NOT NULL,
    "hidden_fact_code" "text",
    CONSTRAINT "session_topics_check" CHECK ((("source" = 'hidden_fact'::"public"."topic_source") = ("hidden_fact_code" IS NOT NULL)))
);


ALTER TABLE "public"."session_topics" OWNER TO "postgres";


ALTER TABLE "public"."session_topics" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."session_topics_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."sessions" (
    "id" bigint NOT NULL,
    "student_id" bigint NOT NULL,
    "scenario_id" bigint NOT NULL,
    "class_id" bigint,
    "parent_session_id" bigint,
    "scenario_snapshot" "jsonb" NOT NULL,
    "status" "public"."session_status" DEFAULT 'in_progress'::"public"."session_status" NOT NULL,
    "started_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "ended_at" timestamp with time zone,
    "duration_seconds" integer,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "sessions_check" CHECK ((("ended_at" IS NULL) OR ("ended_at" >= "started_at"))),
    CONSTRAINT "sessions_check1" CHECK ((("parent_session_id" IS NULL) OR ("parent_session_id" <> "id"))),
    CONSTRAINT "sessions_duration_seconds_check" CHECK (("duration_seconds" >= 0))
);


ALTER TABLE "public"."sessions" OWNER TO "postgres";


ALTER TABLE "public"."sessions" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."sessions_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."topic_notes_log" (
    "id" bigint NOT NULL,
    "session_topic_id" bigint NOT NULL,
    "turn_id" bigint,
    "description" "text" DEFAULT ''::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."topic_notes_log" OWNER TO "postgres";


ALTER TABLE "public"."topic_notes_log" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."topic_notes_log_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."turns" (
    "id" bigint NOT NULL,
    "session_id" bigint NOT NULL,
    "turn_no" integer NOT NULL,
    "speaker" "public"."speaker" NOT NULL,
    "content" "text" NOT NULL,
    "start_ms" integer NOT NULL,
    "end_ms" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "turns_check" CHECK (("end_ms" >= "start_ms")),
    CONSTRAINT "turns_start_ms_check" CHECK (("start_ms" >= 0)),
    CONSTRAINT "turns_turn_no_check" CHECK (("turn_no" > 0))
);


ALTER TABLE "public"."turns" OWNER TO "postgres";


ALTER TABLE "public"."turns" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."turns_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."users" (
    "id" bigint NOT NULL,
    "name" "text" NOT NULL,
    "email" "text" NOT NULL,
    "password_hash" "text",
    "role" "public"."user_role" NOT NULL,
    "activation_token_hash" "text",
    "activation_token_expires_at" timestamp with time zone,
    "activated_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone
);


ALTER TABLE "public"."users" OWNER TO "postgres";


ALTER TABLE "public"."users" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."users_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE OR REPLACE VIEW "public"."v_code_counts" AS
 SELECT "evaluation_id",
    "code",
    "count"(*) AS "total"
   FROM "public"."miti_codes"
  GROUP BY "evaluation_id", "code";


ALTER VIEW "public"."v_code_counts" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."v_sessions_for_lecturer" AS
 SELECT "s"."id",
    "s"."student_id",
    "s"."scenario_id",
    "s"."class_id",
    "s"."parent_session_id",
    "s"."scenario_snapshot",
    "s"."status",
    "s"."started_at",
    "s"."ended_at",
    "s"."duration_seconds",
    "s"."created_at",
    "s"."updated_at",
    "s"."deleted_at",
    "u"."id" AS "lecturer_id"
   FROM (("public"."sessions" "s"
     JOIN "public"."class_members" "cm" ON ((("cm"."class_id" = "s"."class_id") AND ("cm"."deleted_at" IS NULL))))
     JOIN "public"."users" "u" ON ((("u"."id" = "cm"."user_id") AND ("u"."role" = 'lecturer'::"public"."user_role") AND ("u"."deleted_at" IS NULL))))
  WHERE (("s"."class_id" IS NOT NULL) AND ("s"."deleted_at" IS NULL));


ALTER VIEW "public"."v_sessions_for_lecturer" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."v_summary_measures" AS
 WITH "c" AS (
         SELECT "miti_codes"."evaluation_id",
            "count"(*) FILTER (WHERE ("miti_codes"."code" = 'Q'::"public"."miti_code")) AS "q",
            "count"(*) FILTER (WHERE ("miti_codes"."code" = 'SR'::"public"."miti_code")) AS "sr",
            "count"(*) FILTER (WHERE ("miti_codes"."code" = 'CR'::"public"."miti_code")) AS "cr",
            "count"(*) FILTER (WHERE ("miti_codes"."code" = 'AF'::"public"."miti_code")) AS "af",
            "count"(*) FILTER (WHERE ("miti_codes"."code" = 'SEEK'::"public"."miti_code")) AS "seek",
            "count"(*) FILTER (WHERE ("miti_codes"."code" = 'EA'::"public"."miti_code")) AS "ea",
            "count"(*) FILTER (WHERE ("miti_codes"."code" = 'P'::"public"."miti_code")) AS "p",
            "count"(*) FILTER (WHERE ("miti_codes"."code" = 'CONFRONT'::"public"."miti_code")) AS "confront"
           FROM "public"."miti_codes"
          GROUP BY "miti_codes"."evaluation_id"
        )
 SELECT "e"."id" AS "evaluation_id",
    "round"(((100.0 * ("c"."cr")::numeric) / (NULLIF(("c"."sr" + "c"."cr"), 0))::numeric), 2) AS "pct_cr",
    "round"(((("c"."sr" + "c"."cr"))::numeric / (NULLIF("c"."q", 0))::numeric), 2) AS "reflection_question_ratio",
    (("c"."af" + "c"."seek") + "c"."ea") AS "total_mia",
    ("c"."p" + "c"."confront") AS "total_mina",
    ( SELECT "avg"("g"."score") AS "avg"
           FROM "public"."miti_globals" "g"
          WHERE (("g"."evaluation_id" = "e"."id") AND ("g"."dimension" = ANY (ARRAY['cultivating_change_talk'::"public"."global_dimension", 'softening_sustain_talk'::"public"."global_dimension"])))) AS "technical_global",
    ( SELECT "avg"("g"."score") AS "avg"
           FROM "public"."miti_globals" "g"
          WHERE (("g"."evaluation_id" = "e"."id") AND ("g"."dimension" = ANY (ARRAY['partnership'::"public"."global_dimension", 'empathy'::"public"."global_dimension"])))) AS "relational_global"
   FROM ("public"."evaluations" "e"
     LEFT JOIN "c" ON (("c"."evaluation_id" = "e"."id")));


ALTER VIEW "public"."v_summary_measures" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."vocal_observations" (
    "id" bigint NOT NULL,
    "session_id" bigint NOT NULL,
    "turn_id" bigint NOT NULL,
    "speaking_rate" numeric(6,3),
    "mean_pitch" numeric(8,3),
    "mean_energy" numeric(10,5),
    "rate_ratio" numeric(6,3),
    "pitch_ratio" numeric(6,3),
    "energy_ratio" numeric(6,3),
    "usable" boolean DEFAULT true NOT NULL,
    "note" "text",
    CONSTRAINT "vocal_observations_mean_energy_check" CHECK (("mean_energy" >= (0)::numeric)),
    CONSTRAINT "vocal_observations_mean_pitch_check" CHECK (("mean_pitch" >= (0)::numeric)),
    CONSTRAINT "vocal_observations_speaking_rate_check" CHECK (("speaking_rate" >= (0)::numeric))
);


ALTER TABLE "public"."vocal_observations" OWNER TO "postgres";


ALTER TABLE "public"."vocal_observations" ALTER COLUMN "id" ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME "public"."vocal_observations_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."vocal_session_averages" (
    "session_id" bigint NOT NULL,
    "speaking_rate" numeric(6,3),
    "mean_pitch" numeric(8,3),
    "mean_energy" numeric(10,5)
);


ALTER TABLE "public"."vocal_session_averages" OWNER TO "postgres";


ALTER TABLE ONLY "public"."class_members"
    ADD CONSTRAINT "class_members_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."class_scenarios"
    ADD CONSTRAINT "class_scenarios_class_id_scenario_id_key" UNIQUE ("class_id", "scenario_id");



ALTER TABLE ONLY "public"."class_scenarios"
    ADD CONSTRAINT "class_scenarios_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."classes"
    ADD CONSTRAINT "classes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."client_state_log"
    ADD CONSTRAINT "client_state_log_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."consents"
    ADD CONSTRAINT "consents_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."evaluations"
    ADD CONSTRAINT "evaluations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."evaluations"
    ADD CONSTRAINT "evaluations_session_id_key" UNIQUE ("session_id");



ALTER TABLE ONLY "public"."face_observations"
    ADD CONSTRAINT "face_observations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."feedback_items"
    ADD CONSTRAINT "feedback_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."miti_codes"
    ADD CONSTRAINT "miti_codes_evaluation_id_turn_id_code_key" UNIQUE ("evaluation_id", "turn_id", "code");



ALTER TABLE ONLY "public"."miti_codes"
    ADD CONSTRAINT "miti_codes_evaluation_id_turn_id_unit_no_key" UNIQUE ("evaluation_id", "turn_id", "unit_no");



ALTER TABLE ONLY "public"."miti_codes"
    ADD CONSTRAINT "miti_codes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."miti_globals"
    ADD CONSTRAINT "miti_globals_evaluation_id_dimension_key" UNIQUE ("evaluation_id", "dimension");



ALTER TABLE ONLY "public"."miti_globals"
    ADD CONSTRAINT "miti_globals_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."process_observations"
    ADD CONSTRAINT "process_observations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."refresh_tokens"
    ADD CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."refresh_tokens"
    ADD CONSTRAINT "refresh_tokens_token_hash_key" UNIQUE ("token_hash");



ALTER TABLE ONLY "public"."scenario_cases"
    ADD CONSTRAINT "scenario_cases_pkey" PRIMARY KEY ("scenario_id");



ALTER TABLE ONLY "public"."scenario_hidden_facts"
    ADD CONSTRAINT "scenario_hidden_facts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."scenario_hidden_facts"
    ADD CONSTRAINT "scenario_hidden_facts_scenario_id_code_key" UNIQUE ("scenario_id", "code");



ALTER TABLE ONLY "public"."scenario_initial_states"
    ADD CONSTRAINT "scenario_initial_states_pkey" PRIMARY KEY ("scenario_id");



ALTER TABLE ONLY "public"."scenario_personas"
    ADD CONSTRAINT "scenario_personas_pkey" PRIMARY KEY ("scenario_id");



ALTER TABLE ONLY "public"."scenarios"
    ADD CONSTRAINT "scenarios_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."session_topics"
    ADD CONSTRAINT "session_topics_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."session_topics"
    ADD CONSTRAINT "session_topics_session_id_name_key" UNIQUE ("session_id", "name");



ALTER TABLE ONLY "public"."session_topics"
    ADD CONSTRAINT "session_topics_session_id_sort_order_key" UNIQUE ("session_id", "sort_order");



ALTER TABLE ONLY "public"."sessions"
    ADD CONSTRAINT "sessions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."topic_notes_log"
    ADD CONSTRAINT "topic_notes_log_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."turns"
    ADD CONSTRAINT "turns_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."turns"
    ADD CONSTRAINT "turns_session_id_turn_no_key" UNIQUE ("session_id", "turn_no");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vocal_observations"
    ADD CONSTRAINT "vocal_observations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vocal_observations"
    ADD CONSTRAINT "vocal_observations_turn_id_key" UNIQUE ("turn_id");



ALTER TABLE ONLY "public"."vocal_session_averages"
    ADD CONSTRAINT "vocal_session_averages_pkey" PRIMARY KEY ("session_id");



CREATE INDEX "ix_class_members_user" ON "public"."class_members" USING "btree" ("user_id") WHERE ("deleted_at" IS NULL);



CREATE INDEX "ix_consents_user" ON "public"."consents" USING "btree" ("user_id", "kind", "recorded_at" DESC);



CREATE INDEX "ix_face_observations_session" ON "public"."face_observations" USING "btree" ("session_id", "time_ms");



CREATE INDEX "ix_feedback_items_evaluation" ON "public"."feedback_items" USING "btree" ("evaluation_id", "kind", "sort_order");



CREATE INDEX "ix_miti_codes_evaluation" ON "public"."miti_codes" USING "btree" ("evaluation_id", "code");



CREATE INDEX "ix_process_observations_evaluation" ON "public"."process_observations" USING "btree" ("evaluation_id");



CREATE INDEX "ix_refresh_tokens_family" ON "public"."refresh_tokens" USING "btree" ("family_id");



CREATE INDEX "ix_refresh_tokens_user" ON "public"."refresh_tokens" USING "btree" ("user_id") WHERE ("revoked_at" IS NULL);



CREATE INDEX "ix_scenarios_catalog" ON "public"."scenarios" USING "btree" ("visibility", "review_status") WHERE ("deleted_at" IS NULL);



CREATE INDEX "ix_scenarios_owner" ON "public"."scenarios" USING "btree" ("owner_id") WHERE ("deleted_at" IS NULL);



CREATE INDEX "ix_sessions_class" ON "public"."sessions" USING "btree" ("class_id", "started_at" DESC) WHERE (("deleted_at" IS NULL) AND ("class_id" IS NOT NULL));



CREATE INDEX "ix_sessions_parent" ON "public"."sessions" USING "btree" ("parent_session_id") WHERE ("parent_session_id" IS NOT NULL);



CREATE INDEX "ix_sessions_student" ON "public"."sessions" USING "btree" ("student_id", "started_at" DESC) WHERE ("deleted_at" IS NULL);



CREATE INDEX "ix_vocal_observations_session" ON "public"."vocal_observations" USING "btree" ("session_id");



CREATE UNIQUE INDEX "uq_class_members_active" ON "public"."class_members" USING "btree" ("class_id", "user_id") WHERE ("deleted_at" IS NULL);



CREATE UNIQUE INDEX "uq_classes_name_year_active" ON "public"."classes" USING "btree" ("name", "academic_year") WHERE ("deleted_at" IS NULL);



CREATE UNIQUE INDEX "uq_client_state_initial" ON "public"."client_state_log" USING "btree" ("session_id") WHERE ("turn_id" IS NULL);



CREATE UNIQUE INDEX "uq_client_state_turn" ON "public"."client_state_log" USING "btree" ("session_id", "turn_id") WHERE ("turn_id" IS NOT NULL);



CREATE UNIQUE INDEX "uq_topic_notes_initial" ON "public"."topic_notes_log" USING "btree" ("session_topic_id") WHERE ("turn_id" IS NULL);



CREATE UNIQUE INDEX "uq_topic_notes_turn" ON "public"."topic_notes_log" USING "btree" ("session_topic_id", "turn_id") WHERE ("turn_id" IS NOT NULL);



CREATE UNIQUE INDEX "uq_users_email_active" ON "public"."users" USING "btree" ("lower"("email")) WHERE ("deleted_at" IS NULL);



CREATE OR REPLACE TRIGGER "trg_classes_updated" BEFORE UPDATE ON "public"."classes" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_evaluations_updated" BEFORE UPDATE ON "public"."evaluations" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_miti_codes_rules" BEFORE INSERT OR UPDATE ON "public"."miti_codes" FOR EACH ROW EXECUTE FUNCTION "public"."check_miti_rules"();



CREATE OR REPLACE TRIGGER "trg_scenarios_updated" BEFORE UPDATE ON "public"."scenarios" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_sessions_updated" BEFORE UPDATE ON "public"."sessions" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_users_updated" BEFORE UPDATE ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



ALTER TABLE ONLY "public"."class_members"
    ADD CONSTRAINT "class_members_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id");



ALTER TABLE ONLY "public"."class_members"
    ADD CONSTRAINT "class_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."class_scenarios"
    ADD CONSTRAINT "class_scenarios_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."class_scenarios"
    ADD CONSTRAINT "class_scenarios_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id");



ALTER TABLE ONLY "public"."class_scenarios"
    ADD CONSTRAINT "class_scenarios_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id");



ALTER TABLE ONLY "public"."client_state_log"
    ADD CONSTRAINT "client_state_log_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."client_state_log"
    ADD CONSTRAINT "client_state_log_turn_id_fkey" FOREIGN KEY ("turn_id") REFERENCES "public"."turns"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."consents"
    ADD CONSTRAINT "consents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."evaluations"
    ADD CONSTRAINT "evaluations_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."face_observations"
    ADD CONSTRAINT "face_observations_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."face_observations"
    ADD CONSTRAINT "face_observations_turn_id_fkey" FOREIGN KEY ("turn_id") REFERENCES "public"."turns"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."feedback_items"
    ADD CONSTRAINT "feedback_items_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "public"."evaluations"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."feedback_items"
    ADD CONSTRAINT "feedback_items_turn_id_fkey" FOREIGN KEY ("turn_id") REFERENCES "public"."turns"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."miti_codes"
    ADD CONSTRAINT "miti_codes_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "public"."evaluations"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."miti_codes"
    ADD CONSTRAINT "miti_codes_turn_id_fkey" FOREIGN KEY ("turn_id") REFERENCES "public"."turns"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."miti_globals"
    ADD CONSTRAINT "miti_globals_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "public"."evaluations"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."process_observations"
    ADD CONSTRAINT "process_observations_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "public"."evaluations"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."refresh_tokens"
    ADD CONSTRAINT "refresh_tokens_replaced_by_fkey" FOREIGN KEY ("replaced_by") REFERENCES "public"."refresh_tokens"("id");



ALTER TABLE ONLY "public"."refresh_tokens"
    ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."scenario_cases"
    ADD CONSTRAINT "scenario_cases_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."scenario_hidden_facts"
    ADD CONSTRAINT "scenario_hidden_facts_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."scenario_initial_states"
    ADD CONSTRAINT "scenario_initial_states_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."scenario_personas"
    ADD CONSTRAINT "scenario_personas_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."scenarios"
    ADD CONSTRAINT "scenarios_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."session_topics"
    ADD CONSTRAINT "session_topics_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."sessions"
    ADD CONSTRAINT "sessions_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id");



ALTER TABLE ONLY "public"."sessions"
    ADD CONSTRAINT "sessions_parent_session_id_fkey" FOREIGN KEY ("parent_session_id") REFERENCES "public"."sessions"("id");



ALTER TABLE ONLY "public"."sessions"
    ADD CONSTRAINT "sessions_scenario_id_fkey" FOREIGN KEY ("scenario_id") REFERENCES "public"."scenarios"("id");



ALTER TABLE ONLY "public"."sessions"
    ADD CONSTRAINT "sessions_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."topic_notes_log"
    ADD CONSTRAINT "topic_notes_log_session_topic_id_fkey" FOREIGN KEY ("session_topic_id") REFERENCES "public"."session_topics"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."topic_notes_log"
    ADD CONSTRAINT "topic_notes_log_turn_id_fkey" FOREIGN KEY ("turn_id") REFERENCES "public"."turns"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."turns"
    ADD CONSTRAINT "turns_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vocal_observations"
    ADD CONSTRAINT "vocal_observations_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vocal_observations"
    ADD CONSTRAINT "vocal_observations_turn_id_fkey" FOREIGN KEY ("turn_id") REFERENCES "public"."turns"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vocal_session_averages"
    ADD CONSTRAINT "vocal_session_averages_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE CASCADE;



ALTER TABLE "public"."class_members" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."class_scenarios" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."classes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."client_state_log" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."consents" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."evaluations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."face_observations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."feedback_items" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."miti_codes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."miti_globals" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."process_observations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."refresh_tokens" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."scenario_cases" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."scenario_hidden_facts" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."scenario_initial_states" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."scenario_personas" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."scenarios" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."session_topics" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."sessions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."topic_notes_log" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."turns" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."users" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."vocal_observations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."vocal_session_averages" ENABLE ROW LEVEL SECURITY;




ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";


GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";

























































































































































REVOKE ALL ON FUNCTION "public"."build_scenario_snapshot"("p_scenario_id" bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."build_scenario_snapshot"("p_scenario_id" bigint) TO "service_role";



GRANT ALL ON FUNCTION "public"."check_miti_rules"() TO "anon";
GRANT ALL ON FUNCTION "public"."check_miti_rules"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."check_miti_rules"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."purge_deleted_sessions"("days" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."purge_deleted_sessions"("days" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."purge_old_refresh_tokens"("days" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."purge_old_refresh_tokens"("days" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "service_role";


















GRANT ALL ON TABLE "public"."class_members" TO "service_role";



GRANT ALL ON SEQUENCE "public"."class_members_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."class_scenarios" TO "service_role";



GRANT ALL ON SEQUENCE "public"."class_scenarios_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."classes" TO "service_role";



GRANT ALL ON SEQUENCE "public"."classes_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."client_state_log" TO "service_role";



GRANT ALL ON SEQUENCE "public"."client_state_log_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."consents" TO "service_role";



GRANT ALL ON SEQUENCE "public"."consents_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."evaluations" TO "service_role";



GRANT ALL ON SEQUENCE "public"."evaluations_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."face_observations" TO "service_role";



GRANT ALL ON SEQUENCE "public"."face_observations_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."feedback_items" TO "service_role";



GRANT ALL ON SEQUENCE "public"."feedback_items_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."miti_codes" TO "service_role";



GRANT ALL ON SEQUENCE "public"."miti_codes_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."miti_globals" TO "service_role";



GRANT ALL ON SEQUENCE "public"."miti_globals_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."process_observations" TO "service_role";



GRANT ALL ON SEQUENCE "public"."process_observations_id_seq" TO "service_role";



GRANT ALL ON SEQUENCE "public"."refresh_token_family_seq" TO "service_role";



GRANT ALL ON TABLE "public"."refresh_tokens" TO "service_role";



GRANT ALL ON SEQUENCE "public"."refresh_tokens_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."scenario_cases" TO "service_role";



GRANT ALL ON TABLE "public"."scenario_hidden_facts" TO "service_role";



GRANT ALL ON SEQUENCE "public"."scenario_hidden_facts_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."scenario_initial_states" TO "service_role";



GRANT ALL ON TABLE "public"."scenario_personas" TO "service_role";



GRANT ALL ON TABLE "public"."scenarios" TO "service_role";



GRANT ALL ON SEQUENCE "public"."scenarios_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."session_topics" TO "service_role";



GRANT ALL ON SEQUENCE "public"."session_topics_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."sessions" TO "service_role";



GRANT ALL ON SEQUENCE "public"."sessions_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."topic_notes_log" TO "service_role";



GRANT ALL ON SEQUENCE "public"."topic_notes_log_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."turns" TO "service_role";



GRANT ALL ON SEQUENCE "public"."turns_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."users" TO "service_role";



GRANT ALL ON SEQUENCE "public"."users_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."v_code_counts" TO "service_role";



GRANT ALL ON TABLE "public"."v_sessions_for_lecturer" TO "service_role";



GRANT ALL ON TABLE "public"."v_summary_measures" TO "service_role";



GRANT ALL ON TABLE "public"."vocal_observations" TO "service_role";



GRANT ALL ON SEQUENCE "public"."vocal_observations_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."vocal_session_averages" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";
































RESET search_path;

-- ===== migrations\20261116092711_evaluation_debug_feedback_evidence.sql =====
-- Evaluasi MITI: pesan kegagalan, jejak debug pengodean, dan bukti umpan balik.

ALTER TABLE public.evaluations
    ADD COLUMN error_message text,  -- diisi saat status = 'failed'
    ADD COLUMN coding_debug jsonb;  -- unit sebelum/sesudah aturan penghitungan + aturan yang berlaku

ALTER TABLE public.feedback_items
    ADD COLUMN excerpt text,
    ADD COLUMN evidence_turn_nos integer[] NOT NULL DEFAULT '{}';

-- ===== migrations\20261120151003_feedback_explanation.sql =====
-- Penjelasan Feedback Agent untuk alternative_response (content berisi kalimat alternatifnya).
-- Nullable: jenis feedback lain menyimpan penjelasan di content, dan evaluasi lama tidak punya nilai ini.

ALTER TABLE public.feedback_items
    ADD COLUMN explanation text;

-- ===== migrations\20261120160342_counselor_word_timestamps.sql =====
-- Penanda waktu per kata dari STT untuk giliran konselor yang diucapkan (pengamatan vokal, Rubrik 2.6).
-- Isi: [{"word": "...", "start_ms": 0, "end_ms": 0}], milidetik sejak awal sesi.
-- NULL untuk giliran klien dan giliran konselor yang diketik.

ALTER TABLE public.turns
    ADD COLUMN word_timestamps jsonb;

-- ===== migrations\20261120232958_persona_avatar_file.sql =====
-- Avatar 3D klien: nama file di frontend/public/models/ (mis. 'girl1.glb').
-- NULL = frontend memilih avatar default menurut gender. Bagian identitas dasar klien,
-- jadi boleh dikirim ke mahasiswa bersama nama/usia/gender.
-- Hanya nama file sederhana agar tidak bisa dipakai sebagai path ke lokasi lain.

ALTER TABLE public.scenario_personas
    ADD COLUMN avatar_file text
    CONSTRAINT scenario_personas_avatar_file_check CHECK (avatar_file ~ '^[A-Za-z0-9_-]+\.glb$');

-- ===== migrations\20261124120000_token_purpose.sql =====
-- Token sekali pakai di users (activation_token_*) kini punya tujuan: 'activation' (akun belum aktif)
-- atau 'reset' (atur ulang kata sandi oleh admin, hanya untuk akun yang sudah aktif).
-- Baris lama otomatis 'activation'.

ALTER TABLE public.users
    ADD COLUMN activation_token_purpose text NOT NULL DEFAULT 'activation'
    CONSTRAINT users_activation_token_purpose_check CHECK (activation_token_purpose IN ('activation', 'reset'));

-- ===== migrations\20261124130000_admin_audit_log.sql =====
-- Catatan audit tindakan admin. Sengaja TIDAK menyimpan token, hash token, maupun tautan.
-- Belum ada endpoint baca. Kolom action dibatasi; tambahkan nilai baru lewat migrasi tersendiri.

CREATE TABLE public.admin_audit_log (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id       bigint NOT NULL REFERENCES public.users (id),
    target_user_id bigint NOT NULL REFERENCES public.users (id),
    action         text NOT NULL CONSTRAINT admin_audit_log_action_check CHECK (action IN ('issue_reset_token')),
    ip             text,
    created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_admin_audit_log_target ON public.admin_audit_log (target_user_id, created_at DESC);

-- Sama seperti tabel lain: tanpa ini role API Supabase (anon/authenticated) bisa membaca dan menulisnya.
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_audit_log FROM anon, authenticated;

-- ===== migrations\20261125000000_user_profiles.sql =====
-- Profil mahasiswa dan dosen. Admin tidak punya baris profil.
-- npm / asal_institusi hanya data identitas: TIDAK menentukan akses kelas.
-- FK gabungan (user_id, role) menjamin profil hanya menempel ke pengguna dengan role yang cocok, dan
-- role pengguna yang sudah punya profil tidak bisa diganti diam-diam.
-- ON DELETE RESTRICT: akun dihapus secara soft delete (deleted_at); hard delete harus gagal selama
-- profil masih ada, agar identitas tidak ikut terhapus tanpa disadari.

ALTER TABLE public.users
    ADD CONSTRAINT users_id_role_key UNIQUE (id, role);

CREATE TABLE public.students (
    user_id        bigint PRIMARY KEY,
    role           public.user_role NOT NULL DEFAULT 'student'
                   CONSTRAINT students_role_check CHECK (role = 'student'),
    npm            text
                   CONSTRAINT students_npm_check
                   CHECK (npm IS NULL OR (npm = btrim(npm) AND char_length(npm) BETWEEN 1 AND 30)),
    asal_institusi text
                   CONSTRAINT students_asal_institusi_check
                   CHECK (asal_institusi IS NULL
                          OR (asal_institusi = btrim(asal_institusi) AND char_length(asal_institusi) BETWEEN 1 AND 100)),
    CONSTRAINT students_identity_check CHECK (npm IS NOT NULL OR asal_institusi IS NOT NULL),
    CONSTRAINT students_user_fkey FOREIGN KEY (user_id, role)
        REFERENCES public.users (id, role) ON DELETE RESTRICT
);

-- Tanpa filter deleted_at: NPM milik satu orang; akun yang dihapus dipulihkan, bukan dibuat ulang.
CREATE UNIQUE INDEX uq_students_npm ON public.students (lower(npm));

CREATE TABLE public.lecturers (
    user_id bigint PRIMARY KEY,
    role    public.user_role NOT NULL DEFAULT 'lecturer'
            CONSTRAINT lecturers_role_check CHECK (role = 'lecturer'),
    nip     text NOT NULL
            CONSTRAINT lecturers_nip_check CHECK (nip = btrim(nip) AND char_length(nip) BETWEEN 1 AND 30),
    CONSTRAINT lecturers_user_fkey FOREIGN KEY (user_id, role)
        REFERENCES public.users (id, role) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX uq_lecturers_nip ON public.lecturers (lower(nip));

-- Sama seperti tabel lain: RLS aktif tanpa policy, dan role API Supabase tidak diberi akses
-- (default privileges proyek memberi ALL ke anon/authenticated untuk tabel baru).
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lecturers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.students, public.lecturers FROM anon, authenticated;

-- ===== migrations\20261125010000_revoke_public_access.sql =====
-- Tutup akses lewat API Supabase. Aplikasi hanya mengakses database lewat backend (DATABASE_URL),
-- jadi role anon dan authenticated tidak butuh hak apa pun di skema public.
-- Hak postgres (pemilik) dan service_role tidak diubah.

-- (a) View dijalankan dengan hak PEMANGGIL, sehingga RLS tabel di bawahnya berlaku.
ALTER VIEW public.v_sessions_for_lecturer SET (security_invoker = true);
ALTER VIEW public.v_code_counts SET (security_invoker = true);
ALTER VIEW public.v_summary_measures SET (security_invoker = true);

-- (b) Cabut semua hak yang sudah ada. "ALL TABLES" mencakup view.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM anon, authenticated;

-- (c) Objek BARU buatan postgres (role yang menjalankan migrasi) tidak lagi diberi hak.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
-- PostgreSQL tetap memberi EXECUTE ke PUBLIC pada setiap fungsi baru (default global, sengaja tidak
-- diubah di sini). WAJIB: setiap migrasi yang membuat fungsi di skema public mencabutnya sendiri:
--   REVOKE EXECUTE ON FUNCTION public.nama_fungsi(tipe) FROM PUBLIC, anon, authenticated;

-- (d) Fungsi yang sudah ada (termasuk fungsi pemicu): tutup juga jalur PUBLIC.
-- Pemicu yang sudah terpasang tetap jalan; hak EXECUTE hanya diperiksa saat pemicu dibuat.
REVOKE EXECUTE ON FUNCTION
    public.build_scenario_snapshot(bigint),
    public.purge_deleted_sessions(integer),
    public.purge_old_refresh_tokens(integer),
    public.check_miti_rules(),
    public.set_updated_at()
FROM PUBLIC, anon, authenticated;

-- ===== migrations\20261126000000_audit_account_actions.sql =====
-- Aksi audit baru: pembuatan akun dan pengiriman ulang tautan aktivasi.
-- Tidak membuat tabel, view, atau fungsi baru, jadi tidak ada hak yang perlu dicabut.
-- Setelah diterapkan di lokal, jalankan supabase/local/check_public_access.sql (hasil yang benar: LULUS).

ALTER TABLE public.admin_audit_log
    DROP CONSTRAINT admin_audit_log_action_check,
    ADD CONSTRAINT admin_audit_log_action_check
        CHECK (action IN ('issue_reset_token', 'create_user', 'resend_activation'));

-- ===== migrations\20261201151223_miti_globals_split_evidence.sql =====
-- Rubrik SafeSesi 3.2: bukti skor global dipisah menjadi giliran yang mendukung dan yang membatasi skor.
-- Data lama tidak membedakan keduanya, jadi seluruh evidence_turn_nos dipindah ke supporting_turn_nos.
-- Tidak ada hak baru: kolom mengikuti hak tabel miti_globals yang sudah ada.

ALTER TABLE public.miti_globals
    ADD COLUMN supporting_turn_nos integer[] NOT NULL DEFAULT '{}',
    ADD COLUMN limiting_turn_nos integer[] NOT NULL DEFAULT '{}';

UPDATE public.miti_globals SET supporting_turn_nos = evidence_turn_nos;

ALTER TABLE public.miti_globals DROP COLUMN evidence_turn_nos;

-- ===== migrations\20261202030000_face_observation_details.sql =====
-- Pengamatan wajah (Rubrik 2.6): selain label teratas, simpan peluang 7 kelas, keyakinan pendeteksi wajah,
-- dan jumlah wajah di frame. Alasan frame tidak layak (no_face, low_confidence, face_too_small) ada di kolom note.
-- face_observations.session_id sudah ON DELETE CASCADE (data wajah ikut terhapus bersama sesi).
-- Tidak ada hak baru: kolom mengikuti hak tabel face_observations yang sudah ada.

ALTER TABLE public.face_observations
    ADD COLUMN scores jsonb,
    ADD COLUMN detection_confidence numeric(5,4),
    ADD COLUMN face_count smallint,
    ADD CONSTRAINT face_observations_scores_check CHECK (scores IS NULL OR jsonb_typeof(scores) = 'object'),
    ADD CONSTRAINT face_observations_confidence_check CHECK (detection_confidence IS NULL OR detection_confidence BETWEEN 0 AND 1),
    ADD CONSTRAINT face_observations_face_count_check CHECK (face_count IS NULL OR face_count >= 0),
    -- Kiriman ulang batch (jaringan gagal) tidak menggandakan data.
    ADD CONSTRAINT face_observations_session_time_key UNIQUE (session_id, time_ms);

-- ===== migrations\20261203000000_class_scenario_due.sql =====
-- Tenggat latihan kelas, diisi dosen saat menetapkan skenario ke kelas.
-- due_at kosong = tanpa tenggat. lock_after_due = true: setelah tenggat latihan tidak bisa dimulai lagi
-- (false: tetap bisa dikerjakan dan hanya berlabel terlambat). Tidak ada tabel atau fungsi baru,
-- dan hak akses tabel class_scenarios tidak berubah.
ALTER TABLE public.class_scenarios
    ADD COLUMN due_at timestamptz,
    ADD COLUMN lock_after_due boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT class_scenarios_lock_needs_due CHECK (NOT lock_after_due OR due_at IS NOT NULL);

-- ===== migrations\20261204000000_session_reviews.sql =====
-- Tinjauan dosen atas sesi kelas: tag "sudah ditinjau" ditambah catatan opsional, satu baris per dosen per sesi.
-- Tidak ada nilai atau skor: nilai akademik diselesaikan di luar aplikasi. Baris ada = dosen itu sudah menandai.
-- reviewed_at tetap saat catatan diedit; updated_at diisi trigger. Syarat penandaan (sesi kelas selesai,
-- dosen mengelola kelasnya) dijaga di backend, bukan di sini.
CREATE TABLE public.session_reviews (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    session_id  bigint NOT NULL REFERENCES public.sessions (id) ON DELETE CASCADE,
    reviewer_id bigint NOT NULL REFERENCES public.users (id),
    note        text CONSTRAINT session_reviews_note_check CHECK (char_length(note) BETWEEN 1 AND 2000),
    reviewed_at timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT session_reviews_session_reviewer_key UNIQUE (session_id, reviewer_id)
);

CREATE TRIGGER trg_session_reviews_updated BEFORE UPDATE ON public.session_reviews
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Sama seperti tabel lain: RLS aktif tanpa policy, dan role API Supabase tidak diberi akses.
-- Backend memakai role postgres lewat DATABASE_URL, jadi tidak ada GRANT tambahan (seperti admin_audit_log).
ALTER TABLE public.session_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.session_reviews FROM anon, authenticated;

-- Dosen peninjau (ahli atau peneliti) yang boleh menerima data debug evaluasi. Dosen biasa tidak.
-- Ditetapkan lewat SQL manual, tanpa UI admin. Hak akses tabel lecturers tidak berubah.
ALTER TABLE public.lecturers
    ADD COLUMN is_reviewer boolean NOT NULL DEFAULT false;

-- ===== migrations\20261209000000_turns_sent_ms.sql =====
-- Waktu kirim giliran (ms sejak awal sesi), terpisah dari start_ms/end_ms (awal dan akhir ucapan).
-- NULL pada giliran lama: tampilan memakai akhir ucapan sebagai gantinya.
ALTER TABLE public.turns
    ADD COLUMN sent_ms integer,
    ADD CONSTRAINT turns_sent_ms_check CHECK (sent_ms IS NULL OR sent_ms >= 0);

-- ===== migrations\20261212000000_sessions_end_reason.sql =====
-- Penyebab sesi berakhir: 'manual' (mahasiswa mengakhiri) atau 'idle' (berakhir otomatis karena tidak ada
-- aktivitas melebihi IDLE_LIMIT_MINUTES). NULL pada sesi yang belum berakhir dan pada sesi lama;
-- sesi lama berstatus 'completed' dibaca sebagai 'manual' oleh aplikasi (tanpa mengubah data yang ada).
ALTER TABLE public.sessions
    ADD COLUMN end_reason text,
    ADD CONSTRAINT sessions_end_reason_check CHECK (end_reason IS NULL OR end_reason IN ('manual', 'idle')),
    ADD CONSTRAINT sessions_end_reason_status_check CHECK (end_reason IS NULL OR status = 'completed');

-- ===== migrations\20261213000000_session_reviews_score.sql =====
-- Nilai dosen 0-100 pada tinjauan sesi. Wajib: menandai sesi sebagai ditinjau berarti memberi nilai;
-- catatan tetap opsional. Satu nilai per dosen per sesi (baris yang sama dengan catatan).
-- Aturan "satu sesi dinilai per dosen per mahasiswa per tugas" dijaga di backend, bukan di sini.
-- NOT NULL aman karena tabel belum berisi baris di database lokal; bila ada database lain yang sudah
-- berisi tinjauan lama, baris itu harus ditangani dulu sebelum migrasi ini dijalankan.
ALTER TABLE public.session_reviews
    ADD COLUMN score smallint NOT NULL
    CONSTRAINT session_reviews_score_check CHECK (score BETWEEN 0 AND 100);

-- ===== migrations\20261214000000_class_scenario_attempt_limits.sql =====
-- Aturan percobaan pada penugasan latihan kelas, diisi dosen saat menugaskan.
-- max_attempts: batas percobaan per mahasiswa (percobaan = sesi pertama beserta sesi lanjutannya; sesi tanpa
-- percakapan tidak dihitung). required_sessions: jumlah sesi dalam satu percobaan agar percobaan itu lengkap.
-- Penugasan yang sudah ada menjadi 1 percobaan dan 1 sesi. Tidak ada tabel atau fungsi baru,
-- dan hak akses tabel class_scenarios tidak berubah.
ALTER TABLE public.class_scenarios
    ADD COLUMN max_attempts smallint NOT NULL DEFAULT 1
        CONSTRAINT class_scenarios_max_attempts_check CHECK (max_attempts BETWEEN 1 AND 5),
    ADD COLUMN required_sessions smallint NOT NULL DEFAULT 1
        CONSTRAINT class_scenarios_required_sessions_check CHECK (required_sessions BETWEEN 1 AND 5);

-- ===== migrations\20261215000000_class_scenario_overrides.sql =====
-- Pengaturan khusus per mahasiswa pada satu latihan kelas, diberikan dosen (mis. sesi terputus karena gangguan internet).
-- due_at menggantikan tenggat kelas untuk mahasiswa itu; max_attempts menggantikan batas percobaan kelas.
-- Kolom kosong = mengikuti pengaturan kelas. Aturan kunci setelah tenggat tetap ikut penugasan kelas.
-- Syarat pemberian (dosen mengelola kelas, mahasiswa anggota aktif) dijaga di backend, bukan di sini.
-- Baris ikut terhapus bila penugasan skenarionya dihapus dari kelas.
CREATE TABLE public.class_scenario_overrides (
    id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    class_id     bigint NOT NULL,
    scenario_id  bigint NOT NULL,
    student_id   bigint NOT NULL REFERENCES public.users (id),
    due_at       timestamptz,
    max_attempts smallint
        CONSTRAINT class_scenario_overrides_attempts_check CHECK (max_attempts BETWEEN 1 AND 5),
    reason       text
        CONSTRAINT class_scenario_overrides_reason_check CHECK (char_length(reason) BETWEEN 1 AND 500),
    created_by   bigint NOT NULL REFERENCES public.users (id),
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT class_scenario_overrides_key UNIQUE (class_id, scenario_id, student_id),
    CONSTRAINT class_scenario_overrides_assignment_fkey
        FOREIGN KEY (class_id, scenario_id) REFERENCES public.class_scenarios (class_id, scenario_id) ON DELETE CASCADE,
    CONSTRAINT class_scenario_overrides_gives_something CHECK (due_at IS NOT NULL OR max_attempts IS NOT NULL)
);

CREATE TRIGGER trg_class_scenario_overrides_updated BEFORE UPDATE ON public.class_scenario_overrides
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Sama seperti tabel lain: RLS aktif tanpa policy, dan role API Supabase tidak diberi akses.
-- Backend memakai role postgres lewat DATABASE_URL, jadi tidak ada GRANT tambahan.
ALTER TABLE public.class_scenario_overrides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.class_scenario_overrides FROM anon, authenticated;

-- ===== migrations\20261216000000_password_reset_requests.sql =====
-- Permintaan atur ulang kata sandi dari pengguna yang lupa. Admin melihat daftarnya, lalu menerbitkan
-- tautan reset yang sudah ada (api/admin.py) dan menyampaikannya sendiri; kata sandi tidak pernah dilihat admin.
-- Yang disimpan hanya user_id: email yang diketik pemohon tidak dicatat, jadi tidak ada data dari
-- orang yang bukan pengguna terdaftar. Permintaan terbuka = handled_at kosong.
-- Satu pengguna paling banyak punya satu permintaan terbuka, jadi mengirim berulang tidak menumpuk daftar.
CREATE TABLE public.password_reset_requests (
    id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    bigint NOT NULL REFERENCES public.users (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    handled_at timestamptz,
    handled_by bigint REFERENCES public.users (id),
    outcome    text
        CONSTRAINT password_reset_requests_outcome_check CHECK (outcome IN ('link_issued', 'dismissed')),
    -- Ditangani = ketiganya terisi; terbuka = ketiganya kosong.
    CONSTRAINT password_reset_requests_handled_check
        CHECK ((handled_at IS NULL) = (handled_by IS NULL) AND (handled_at IS NULL) = (outcome IS NULL))
);

CREATE UNIQUE INDEX uq_password_reset_requests_open ON public.password_reset_requests (user_id) WHERE handled_at IS NULL;
CREATE INDEX idx_password_reset_requests_open_created ON public.password_reset_requests (created_at) WHERE handled_at IS NULL;

-- Sama seperti tabel lain: RLS aktif tanpa policy, dan role API Supabase tidak diberi akses.
ALTER TABLE public.password_reset_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.password_reset_requests FROM anon, authenticated;

-- Admin bisa menolak permintaan tanpa menerbitkan tautan; aksinya dicatat di log audit.
ALTER TABLE public.admin_audit_log
    DROP CONSTRAINT admin_audit_log_action_check,
    ADD CONSTRAINT admin_audit_log_action_check
        CHECK (action IN ('issue_reset_token', 'create_user', 'resend_activation', 'dismiss_reset_request'));

-- ===== migrations\20261217000000_user_photos.sql =====
-- Foto profil: berkasnya di bucket privat profile-photos (Supabase Storage), di sini hanya penunjuk dan waktunya.
-- photo_path berisi nama objek di bucket; photo_updated_at dipakai frontend sebagai versi (cache) foto.
ALTER TABLE public.users
    ADD COLUMN photo_path text,
    ADD COLUMN photo_updated_at timestamptz,
    ADD CONSTRAINT users_photo_check
        CHECK ((photo_path IS NULL) = (photo_updated_at IS NULL)
               AND (photo_path IS NULL OR char_length(photo_path) BETWEEN 1 AND 200));

-- Bucket privat tanpa policy di storage.objects: hanya kunci layanan (backend) yang bisa mengakses.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('profile-photos', 'profile-photos', false, 153600, ARRAY['image/webp', 'image/jpeg', 'image/png'])
ON CONFLICT (id) DO NOTHING;

-- Aksi audit baru: admin mengubah atau menghapus akun (termasuk foto).
ALTER TABLE public.admin_audit_log
    DROP CONSTRAINT admin_audit_log_action_check,
    ADD CONSTRAINT admin_audit_log_action_check
        CHECK (action IN ('issue_reset_token', 'create_user', 'resend_activation',
                          'dismiss_reset_request', 'update_user', 'delete_user'));

-- ===== migrations\20261218000000_restore_user_audit.sql =====
-- Aksi audit baru: admin memulihkan akun yang dihapus.
ALTER TABLE public.admin_audit_log
    DROP CONSTRAINT admin_audit_log_action_check,
    ADD CONSTRAINT admin_audit_log_action_check
        CHECK (action IN ('issue_reset_token', 'create_user', 'resend_activation',
                          'dismiss_reset_request', 'update_user', 'delete_user', 'restore_user'));

-- ===== migrations\20261219000000_drop_review_status.sql =====
-- Skenario dibuat dosen dan tidak melewati alur persetujuan: status tinjauan tidak dipakai.
DROP INDEX IF EXISTS public.ix_scenarios_catalog;
ALTER TABLE public.scenarios DROP COLUMN IF EXISTS review_status;
DROP TYPE IF EXISTS public.review_status;
CREATE INDEX IF NOT EXISTS ix_scenarios_catalog ON public.scenarios USING btree (visibility) WHERE (deleted_at IS NULL);

-- ===== migrations\20261220000000_drop_class_scenario_max_attempts.sql =====
-- Latihan kelas selalu satu percobaan; batas percobaan tidak lagi diatur per penugasan kelas.
-- Kelebihan percobaan untuk kasus khusus tetap lewat class_scenario_overrides.max_attempts (total, bukan tambahan).
-- Dicek sebelum migrasi: tidak ada baris class_scenarios dengan max_attempts > 1, jadi tidak ada data yang hilang.
-- Constraint class_scenarios_max_attempts_check ikut terhapus bersama kolomnya.
ALTER TABLE public.class_scenarios DROP COLUMN max_attempts;

-- ===== migrations\20261221000000_rename_seed_hidden_fact_titles.sql =====
-- Judul fakta tersembunyi (scenario_hidden_facts.short_title) pada empat skenario seed dipertegas
-- agar Peran C (prompt 1.1.0) menilai "inti topik" dari judul yang tidak ambigu.
--
-- Pencocokan ketat: judul skenario seed + kode fakta + judul LAMA persis. Skenario buatan dosen tidak
-- ikut berubah, dan menjalankan migrasi dua kali tidak mengubah apa pun (judul lama sudah tidak ada).
-- Skenario 'Sulit rutin bergerak (Kelas Uji, DEV)' adalah salinan skenario Rina dari seed.sql (data uji lokal).
--
-- Tempat judul disimpan:
--   scenario_hidden_facts.short_title   -> DIUBAH di sini (init_schema.sql baris 668-672)
--   sessions.scenario_snapshot (jsonb)  -> TIDAK diubah: snapshot dibekukan saat sesi dibuat (init_schema.sql baris 788)
--   session_topics.name                 -> TIDAK diubah: harus tetap sama dengan snapshot sesinya; sesi lanjutan memakai snapshot
--                                          sesi induk, jadi catatan topik tetap cocok lewat nama (init_schema.sql baris 757)
-- Sesi yang sudah berjalan tetap memakai judul lama; hanya sesi baru yang memakai judul baru.
--
-- Satu blok DO berjalan atomik: gagal di tengah = tidak ada yang berubah. Jumlah baris dicetak lewat NOTICE.
--
-- SQL pembalik (jalankan manual bila perlu, pencocokan sama ketatnya):
--   UPDATE public.scenario_hidden_facts f SET short_title = r.judul_lama
--   FROM public.scenarios s,
--        (VALUES ('Diminta berhenti merokok', 'H1', 'Pengalaman mencoba berhenti', 'Pengalaman mencoba berhenti merokok'),
--                ('Kewalahan membagi waktu', 'H4', 'Pengalaman bersama orang tua soal tanggung jawab', 'Orang tua mempertanyakan tanggung jawab yang tidak dituntaskan'),
--                ('Sulit rutin bergerak', 'H3', 'Rasa kecewa karena pola mulai lalu berhenti', 'Rasa kecewa karena kebiasaan jalan pagi terhenti'),
--                ('Sulit rutin bergerak (Kelas Uji, DEV)', 'H3', 'Rasa kecewa karena pola mulai lalu berhenti', 'Rasa kecewa karena kebiasaan jalan pagi terhenti'),
--                ('Ragu melanjutkan kuliah', 'H4', 'Rasa malu dan takut gagal lagi', 'Malu pernah berhenti kuliah dan takut gagal lagi')
--        ) AS r(judul_skenario, kode, judul_lama, judul_baru)
--   WHERE s.id = f.scenario_id AND s.title = r.judul_skenario AND f.code = r.kode AND f.short_title = r.judul_baru;
DO $$
DECLARE
    v_rows integer;
BEGIN
    UPDATE public.scenario_hidden_facts f
    SET short_title = r.judul_baru
    FROM public.scenarios s,
         (VALUES
            ('Diminta berhenti merokok', 'H1', 'Pengalaman mencoba berhenti', 'Pengalaman mencoba berhenti merokok'),
            ('Kewalahan membagi waktu', 'H4', 'Pengalaman bersama orang tua soal tanggung jawab', 'Orang tua mempertanyakan tanggung jawab yang tidak dituntaskan'),
            ('Sulit rutin bergerak', 'H3', 'Rasa kecewa karena pola mulai lalu berhenti', 'Rasa kecewa karena kebiasaan jalan pagi terhenti'),
            ('Sulit rutin bergerak (Kelas Uji, DEV)', 'H3', 'Rasa kecewa karena pola mulai lalu berhenti', 'Rasa kecewa karena kebiasaan jalan pagi terhenti'),
            ('Ragu melanjutkan kuliah', 'H4', 'Rasa malu dan takut gagal lagi', 'Malu pernah berhenti kuliah dan takut gagal lagi')
         ) AS r(judul_skenario, kode, judul_lama, judul_baru)
    WHERE s.id = f.scenario_id
      AND s.title = r.judul_skenario
      AND f.code = r.kode
      AND f.short_title = r.judul_lama;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    RAISE NOTICE 'scenario_hidden_facts.short_title diubah: % baris', v_rows;
END
$$;

-- ===== migrations\20261222000000_client_leaving_signal.sql =====
-- Keputusan Peran A: klien memutuskan berpamitan atau mengakhiri sesi pada giliran ini.
-- Hanya dipakai untuk saran mengakhiri sesi dan audit; tidak memengaruhi disclosure, discord, atau ambivalensi.
-- Tabel yang sudah ada diubah (bukan tabel atau fungsi baru), jadi hak akses tabel tidak berubah.
ALTER TABLE public.client_state_log
    ADD COLUMN client_leaving boolean NOT NULL DEFAULT false,
    ADD COLUMN leaving_reason text;

-- ===== migrations\20261223000000_user_deactivate_audit.sql =====
-- Aksi audit baru: admin menonaktifkan dan mengaktifkan kembali akun (menggantikan delete_user dan restore_user).
-- Nilai lama tetap sah agar baris audit yang sudah ada tidak melanggar CHECK.
ALTER TABLE public.admin_audit_log
    DROP CONSTRAINT admin_audit_log_action_check,
    ADD CONSTRAINT admin_audit_log_action_check
        CHECK (action IN ('issue_reset_token', 'create_user', 'resend_activation',
                          'dismiss_reset_request', 'update_user', 'delete_user', 'restore_user',
                          'deactivate_user', 'reactivate_user'));

