BEGIN;

-- ADR-0050 amendment 2026-12-02 (#1219): the generic Bloc store declares the
-- evidence counts its reads publish, and the source vintage declares the
-- provenance its reads publish. Both are generic columns: no AEDAR table, no
-- AEDAR branch, nothing that names the resource.
--
-- 051 introduced the Bloc layout and the packed comparison store. `aedar` is
-- the first resource whose fixed-comparison references carry address/observed
-- evidence per group, and whose territory summaries carry a per-territory
-- TYPEQU count. The names below are the evidence vocabulary the producer and
-- the API already publish (`n_addresses`, `n_observed`, `n_typequ`,
-- `coverage_status`); the store only declares them.
--
-- Like every migration in this directory, this file OWNS its transaction: apply
-- it with psql --set ON_ERROR_STOP=on and WITHOUT --single-transaction.

-- Evidence counts on a stored Bloc (facts and territory summaries alike).
-- Nullable: a resource that publishes none keeps NULL, never a fabricated zero.
ALTER TABLE cellule_bloc
  ADD COLUMN IF NOT EXISTS n_addresses bigint,
  ADD COLUMN IF NOT EXISTS n_observed bigint,
  ADD COLUMN IF NOT EXISTS n_typequ integer,
  ADD COLUMN IF NOT EXISTS coverage_status text;

-- Evidence counts on a packed group statistic. The reference-only and pooled
-- AEDAR groups publish these per group; a resource without them keeps NULL.
ALTER TABLE cellule_comparison_group
  ADD COLUMN IF NOT EXISTS n_addresses bigint,
  ADD COLUMN IF NOT EXISTS n_observed bigint,
  ADD COLUMN IF NOT EXISTS n_typequ integer,
  ADD COLUMN IF NOT EXISTS coverage_status text;

-- A packed group statistic may carry a per-position Statut, exactly like a
-- Bloc: a producer can publish an absent position inside an otherwise measured
-- group. `statuses` stays nullable so a resource that publishes only values
-- keeps the 051 contract unchanged.
ALTER TABLE cellule_comparison_group
  ADD COLUMN IF NOT EXISTS statuses smallint[];

-- Replace the 051 group-statistic law with the one that accepts an optional
-- per-position status array (the value-present rule is unchanged when absent).
DO $m052_groupe_law$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint c
              JOIN pg_class t ON t.oid = c.conrelid
              JOIN pg_namespace n ON n.oid = t.relnamespace
              WHERE c.conname = 'cellule_comparison_group_statistiques'
                AND n.nspname = current_schema()) THEN
    ALTER TABLE cellule_comparison_group
      DROP CONSTRAINT cellule_comparison_group_statistiques;
  END IF;
  ALTER TABLE cellule_comparison_group ADD CONSTRAINT
    cellule_comparison_group_statistiques CHECK (
      cardinality(statistic_values) = axis_length
      AND ((statuses IS NULL
            AND cellule_statistiques_valides(statistic_values, eligible_count))
        OR (statuses IS NOT NULL
            AND cardinality(statuses) = axis_length
            AND array_position(statuses, NULL) IS NULL
            AND statuses <@ ARRAY[1,2,3,4,5]::smallint[]
            AND cellule_nombres_iff_mesure(statistic_values, statuses))));
END
$m052_groupe_law$;

-- Vintage provenance published by the reads (the #1219 provenance defect: the
-- artefact carries these values, the legacy AEDAR tables copied them per row,
-- and the store had nowhere to put them). Generic vintage columns, never an
-- AEDAR copy in the descriptor.
ALTER TABLE source_vintage
  ADD COLUMN IF NOT EXISTS url text,
  ADD COLUMN IF NOT EXISTS licence text,
  ADD COLUMN IF NOT EXISTS attribution text;

-- Light, replay-safe domain checks. They reject a negative evidence count or a
-- blank status; they deliberately impose no cross-column ratio (AEDAR publishes
-- n_observed as a sum over TYPEQU coordinates and the producer's own law is the
-- authority on it).
DO $m052_checks$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint c
                  JOIN pg_class t ON t.oid = c.conrelid
                  JOIN pg_namespace n ON n.oid = t.relnamespace
                  WHERE c.conname = 'cellule_bloc_evidence'
                    AND n.nspname = current_schema()) THEN
    ALTER TABLE cellule_bloc ADD CONSTRAINT cellule_bloc_evidence CHECK (
      (n_addresses IS NULL OR n_addresses >= 0)
      AND (n_observed IS NULL OR n_observed >= 0)
      AND (n_typequ IS NULL OR n_typequ >= 0)
      AND (coverage_status IS NULL OR length(trim(coverage_status)) > 0));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint c
                  JOIN pg_class t ON t.oid = c.conrelid
                  JOIN pg_namespace n ON n.oid = t.relnamespace
                  WHERE c.conname = 'cellule_comparison_group_evidence'
                    AND n.nspname = current_schema()) THEN
    ALTER TABLE cellule_comparison_group ADD CONSTRAINT
      cellule_comparison_group_evidence CHECK (
        (n_addresses IS NULL OR n_addresses >= 0)
        AND (n_observed IS NULL OR n_observed >= 0)
        AND (n_typequ IS NULL OR n_typequ >= 0)
        AND (coverage_status IS NULL OR length(trim(coverage_status)) > 0));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint c
                  JOIN pg_class t ON t.oid = c.conrelid
                  JOIN pg_namespace n ON n.oid = t.relnamespace
                  WHERE c.conname = 'source_vintage_provenance'
                    AND n.nspname = current_schema()) THEN
    ALTER TABLE source_vintage ADD CONSTRAINT source_vintage_provenance CHECK (
      (url IS NULL OR length(trim(url)) > 0)
      AND (licence IS NULL OR length(trim(licence)) > 0)
      AND (attribution IS NULL OR length(trim(attribution)) > 0));
  END IF;
END
$m052_checks$;

COMMIT;
