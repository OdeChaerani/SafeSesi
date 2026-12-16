-- Skenario dibuat dosen dan tidak melewati alur persetujuan: status tinjauan tidak dipakai.
DROP INDEX IF EXISTS public.ix_scenarios_catalog;
ALTER TABLE public.scenarios DROP COLUMN IF EXISTS review_status;
DROP TYPE IF EXISTS public.review_status;
CREATE INDEX IF NOT EXISTS ix_scenarios_catalog ON public.scenarios USING btree (visibility) WHERE (deleted_at IS NULL);
