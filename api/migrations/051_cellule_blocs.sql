BEGIN;

-- ADR-0050 amendment 2026-12-02 (#1262): the Cellule store's facts become
-- Blocs de Cellules. ONE layout for every resource: a Bloc is the Cellules of
-- one target that differ only along the resource version's declared packed
-- axis, stored as an array of values and an array of Statuts de Cellule.
-- A resource without a packed axis stores Blocs of length 1; there is no
-- second (scalar) layout and no scalar side table.
--
-- Migration 050 has been applied live. This file converts its rows IN PLACE
-- (one Cellule -> one Bloc of length 1, same provenance, same comparison), then
-- drops the per-Cellule relations. `densite` is the only resource in the store
-- today; the conversion is generic and leaves every fact identical.
--
-- Like every migration in this directory, this file OWNS its transaction: apply
-- it with psql --set ON_ERROR_STOP=on and WITHOUT --single-transaction.

-- The closed Statut de Cellule set, as codes. Codes keep packed status arrays
-- byte-cheap (ADR-0050 amendment C). The name function is the one spelling of
-- the API contract; a stored row never carries a status it cannot name.
CREATE OR REPLACE FUNCTION cellule_statut_nom(code smallint) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $m051_statut$
  SELECT CASE code
    WHEN 1 THEN 'measured' WHEN 2 THEN 'suppressed'
    WHEN 3 THEN 'not_available' WHEN 4 THEN 'unsupported'
    WHEN 5 THEN 'not_published' END
$m051_statut$;

-- Per-element law helpers, IMMUTABLE SQL so a CHECK may call them.
-- « a value exists if and only if the Cellule is measured », plus finiteness
-- (parity with 050). `unnest` pairs arrays position by position (#1254 finding:
-- the naive `generate_subscripts` form is 8.6x more expensive for the same law).
CREATE OR REPLACE FUNCTION cellule_nombres_iff_mesure(
    v double precision[], s smallint[]) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $m051_nombres$
  SELECT cardinality(v) = cardinality(s)
     AND array_position(s, NULL) IS NULL
     AND (SELECT bool_and(CASE WHEN val IS NULL THEN st <> 1::smallint
                               ELSE st = 1::smallint AND val NOT IN
                                 ('Infinity'::float8,'-Infinity'::float8,'NaN'::float8) END)
            FROM (SELECT unnest(v) AS val, unnest(s) AS st) AS z) IS TRUE
$m051_nombres$;

CREATE OR REPLACE FUNCTION cellule_membres_iff_mesure(
    v boolean[], s smallint[]) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $m051_membres$
  SELECT cardinality(v) = cardinality(s)
     AND array_position(s, NULL) IS NULL
     AND (SELECT bool_and(CASE WHEN st = 1::smallint THEN val IS NOT NULL
                               ELSE val IS NULL END)
            FROM (SELECT unnest(v) AS val, unnest(s) AS st) AS z) IS TRUE
$m051_membres$;

-- The packed-axis declaration: an array of coordinate objects, one per
-- position, in the version's declared order (ADR-0050 E). No packed axis is
-- one position with no coordinates, so `axis_length` is always >= 1.
CREATE OR REPLACE FUNCTION cellule_axe_valide(axe jsonb, longueur smallint)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $m051_axe$
  SELECT jsonb_typeof(axe) = 'array'
     AND jsonb_array_length(axe)::bigint = longueur::bigint
     AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(axe) e
                      WHERE jsonb_typeof(e) <> 'object')
$m051_axe$;

-- Declared filterable measures (ADR-0050 H): none by default, never a blank
-- measure name when a resource does declare some.
CREATE OR REPLACE FUNCTION cellule_mesures_filtrables_valides(m text[])
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $m051_filtrables$
  SELECT m IS NULL OR cardinality(m) = 0
     OR (SELECT bool_and(x IS NOT NULL AND length(trim(x)) > 0)
           FROM unnest(m) AS x) IS TRUE
$m051_filtrables$;

-- An optional reason per element: either absent, or one non-blank string per
-- position (NULL where there is no reason).
CREATE OR REPLACE FUNCTION cellule_motifs_valides(m text[], longueur smallint)
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $m051_motifs$
  SELECT m IS NULL
     OR (cardinality(m) = longueur
         AND (SELECT bool_and(x IS NULL OR length(trim(x)) > 0)
                FROM unnest(m) AS x) IS TRUE)
$m051_motifs$;

-- A group statistic per packed position: null when nobody is eligible,
-- otherwise finite (the 050 rule, element by element).
CREATE OR REPLACE FUNCTION cellule_statistiques_valides(
    v double precision[], eligibles integer) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $m051_groupes$
  SELECT (SELECT bool_and(CASE WHEN eligibles = 0 THEN val IS NULL
                               ELSE val IS NOT NULL AND val NOT IN
                                 ('Infinity'::float8,'-Infinity'::float8,'NaN'::float8) END)
            FROM unnest(v) AS val) IS TRUE
$m051_groupes$;

-- A territory position per packed position: the 050 measured/status law,
-- element by element (rank, ties and rank size present only when measured).
CREATE OR REPLACE FUNCTION cellule_positions_valides(
    v double precision[], s smallint[], r integer[], tc integer[], rz integer[])
RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $m051_positions$
  SELECT cardinality(v) = cardinality(s) AND cardinality(v) = cardinality(r)
     AND cardinality(v) = cardinality(tc) AND cardinality(v) = cardinality(rz)
     AND (SELECT bool_and(
            CASE WHEN st = 1::smallint THEN
              val IS NOT NULL AND val NOT IN
                ('Infinity'::float8,'-Infinity'::float8,'NaN'::float8)
              AND rk IS NOT NULL AND tc2 IS NOT NULL AND rz2 IS NOT NULL
              AND rk > 0 AND tc2 > 0 AND rz2 > 0
              AND rk <= rz2 AND tc2 <= rz2 AND rk + tc2 <= rz2 + 1
            ELSE val IS NULL AND rk IS NULL AND tc2 IS NULL AND rz2 IS NULL END)
          FROM (SELECT unnest(v) AS val, unnest(s) AS st, unnest(r) AS rk,
                       unnest(tc) AS tc2, unnest(rz) AS rz2) AS z) IS TRUE
$m051_positions$;

-- The version's descriptor declaration: the packed axis (values + order) and
-- the declared filterable measures (none by default, ADR-0050 H).
ALTER TABLE cellule_resource_descriptor
  ADD COLUMN IF NOT EXISTS axis_length smallint NOT NULL DEFAULT 1
    CHECK (axis_length >= 1),
  ADD COLUMN IF NOT EXISTS packed_axis jsonb NOT NULL DEFAULT '[{}]'::jsonb,
  ADD COLUMN IF NOT EXISTS filterable_measures text[] NOT NULL DEFAULT '{}';

DO $m051_descriptor$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint c
                  JOIN pg_class t ON t.oid = c.conrelid
                  JOIN pg_namespace n ON n.oid = t.relnamespace
                  WHERE c.conname = 'cellule_resource_descriptor_axe'
                    AND n.nspname = current_schema()) THEN
    ALTER TABLE cellule_resource_descriptor ADD CONSTRAINT
      cellule_resource_descriptor_axe
      CHECK (cellule_axe_valide(packed_axis, axis_length));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint c
                  JOIN pg_class t ON t.oid = c.conrelid
                  JOIN pg_namespace n ON n.oid = t.relnamespace
                  WHERE c.conname = 'cellule_resource_descriptor_mesures'
                    AND n.nspname = current_schema()) THEN
    ALTER TABLE cellule_resource_descriptor ADD CONSTRAINT
      cellule_resource_descriptor_mesures
      CHECK (cellule_mesures_filtrables_valides(filterable_measures));
  END IF;
END
$m051_descriptor$;

-- A Bloc rows reference the declaration's cardinality by foreign key, so a
-- length mismatch is impossible at rest as well as in the per-element CHECK.
-- Replay-safe: the unique constraint is created only when absent (dropping it
-- would fail while the Bloc/group foreign keys depend on it).
DO $m051_axe_longueur$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint c
                  JOIN pg_class t ON t.oid = c.conrelid
                  JOIN pg_namespace n ON n.oid = t.relnamespace
                  WHERE c.conname = 'cellule_resource_descriptor_axe_longueur'
                    AND n.nspname = current_schema()) THEN
    ALTER TABLE cellule_resource_descriptor ADD CONSTRAINT
      cellule_resource_descriptor_axe_longueur
      UNIQUE (resource_id, content_version, axis_length);
  END IF;
END
$m051_axe_longueur$;

-- One stored Bloc de Cellules (facts). Exactly one typed value array: numbers
-- for a measured numeric Cellule, booleans for a membership (decision 2).
CREATE TABLE IF NOT EXISTS cellule_bloc (
    resource_id text NOT NULL,
    content_version text NOT NULL,
    bloc_key text NOT NULL CHECK (bloc_key ~ '^[A-Za-z0-9_.:-]{1,64}$'),
    target_id text NOT NULL CHECK (length(target_id) > 0),
    target_type text NOT NULL CHECK (target_type IN
      ('commune','epci','departement','region','reference')),
    axis_length smallint NOT NULL CHECK (axis_length >= 1),
    values double precision[],
    values_boolean boolean[],
    statuses smallint[] NOT NULL,
    reasons text[],
    support_count bigint CHECK (support_count IS NULL OR support_count >= 0),
    denominator_count bigint CHECK (denominator_count IS NULL OR denominator_count >= 0),
    PRIMARY KEY (resource_id, content_version, target_id, bloc_key),
    FOREIGN KEY (resource_id, content_version, axis_length)
      REFERENCES cellule_resource_descriptor(resource_id, content_version, axis_length),
    CONSTRAINT cellule_bloc_valeur CHECK (
      (values IS NOT NULL AND values_boolean IS NULL
       AND cardinality(values) = axis_length
       AND cellule_nombres_iff_mesure(values, statuses))
      OR (values IS NULL AND values_boolean IS NOT NULL
       AND cardinality(values_boolean) = axis_length
       AND cellule_membres_iff_mesure(values_boolean, statuses))),
    CONSTRAINT cellule_bloc_etats CHECK (
      cardinality(statuses) = axis_length
      AND array_position(statuses, NULL) IS NULL
      AND statuses <@ ARRAY[1,2,3,4,5]::smallint[]),
    CONSTRAINT cellule_bloc_motifs CHECK (
      cellule_motifs_valides(reasons, axis_length)),
    CHECK (denominator_count IS NULL OR support_count IS NULL
        OR denominator_count >= support_count)
);

-- Provenance per Bloc (ADR-0050 amendment D): one set of source vintages shared
-- by all its Cellules.
CREATE TABLE IF NOT EXISTS cellule_bloc_source (
    resource_id text NOT NULL,
    content_version text NOT NULL,
    target_id text NOT NULL,
    bloc_key text NOT NULL,
    source_id text NOT NULL,
    vintage_id text NOT NULL,
    PRIMARY KEY (resource_id, content_version, target_id, bloc_key, source_id, vintage_id),
    FOREIGN KEY (resource_id, content_version, target_id, bloc_key)
      REFERENCES cellule_bloc(resource_id, content_version, target_id, bloc_key)
      ON DELETE CASCADE,
    FOREIGN KEY (source_id, vintage_id) REFERENCES source_vintage(source_id, vintage_id)
);

CREATE OR REPLACE FUNCTION assert_cellule_bloc_has_source() RETURNS trigger
LANGUAGE plpgsql AS $m051_source$
DECLARE cle record;
BEGIN
 IF TG_OP = 'DELETE' THEN
   cle := OLD;
 ELSE
   cle := NEW;
 END IF;
 IF EXISTS (SELECT 1 FROM cellule_bloc f WHERE
   f.resource_id=cle.resource_id AND f.content_version=cle.content_version
   AND f.target_id=cle.target_id AND f.bloc_key=cle.bloc_key)
   AND NOT EXISTS (SELECT 1 FROM cellule_bloc_source s WHERE
     s.resource_id=cle.resource_id AND s.content_version=cle.content_version
     AND s.target_id=cle.target_id AND s.bloc_key=cle.bloc_key) THEN
   RAISE EXCEPTION 'cellule bloc lacks a source-vintage association';
 END IF;
 RETURN NULL;
END $m051_source$;
-- Re-runnable: the trigger names are stable, so a replay drops and recreates
-- them instead of failing on an existing trigger.
DROP TRIGGER IF EXISTS cellule_bloc_source_required ON cellule_bloc;
DROP TRIGGER IF EXISTS cellule_bloc_source_not_empty ON cellule_bloc_source;
CREATE CONSTRAINT TRIGGER cellule_bloc_source_required
AFTER INSERT OR UPDATE ON cellule_bloc DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION assert_cellule_bloc_has_source();
CREATE CONSTRAINT TRIGGER cellule_bloc_source_not_empty
AFTER INSERT OR UPDATE OR DELETE ON cellule_bloc_source DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION assert_cellule_bloc_has_source();

-- The comparison store, packed along the same axis (amendment G): one group
-- statistic and one territory position per Bloc, with the producer's evidence
-- counts as declared columns (no resource-specific table).
-- Rename the 050 relations first: their names now belong to the packed layout.
DO $m051_renames$
BEGIN
  IF to_regclass('cellule_comparison_territory') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema=current_schema()
                    AND table_name='cellule_comparison_territory'
                    AND column_name='territory_id')
     AND NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema=current_schema()
                    AND table_name='cellule_comparison_territory'
                    AND column_name='axis_length') THEN
    ALTER TABLE cellule_comparison_territory RENAME TO cellule_comparison_territory_050;
    ALTER TABLE cellule_comparison_group RENAME TO cellule_comparison_group_050;
    ALTER TABLE cellule_comparison_source RENAME TO cellule_comparison_source_050;
  END IF;
END
$m051_renames$;

CREATE TABLE IF NOT EXISTS cellule_comparison_group (
    resource_id text NOT NULL,
    content_version text NOT NULL,
    bloc_key text NOT NULL,
    comparison_context text NOT NULL CHECK (length(trim(comparison_context)) > 0),
    group_id text NOT NULL CHECK (length(trim(group_id)) > 0),
    cohort_type text NOT NULL CHECK (cohort_type IN
      ('commune','epci','departement','region')),
    statistic text NOT NULL CHECK (length(trim(statistic)) > 0),
    statistic_values double precision[] NOT NULL,
    member_count integer NOT NULL CHECK (member_count > 0),
    eligible_count integer NOT NULL CHECK (eligible_count >= 0),
    missing_count integer NOT NULL CHECK (missing_count >= 0),
    lineage_source_count integer NOT NULL CHECK (lineage_source_count >= 0),
    axis_length smallint NOT NULL CHECK (axis_length >= 1),
    PRIMARY KEY (resource_id, content_version, comparison_context, group_id,
                 cohort_type, bloc_key),
    FOREIGN KEY (resource_id, content_version, axis_length)
      REFERENCES cellule_resource_descriptor(resource_id, content_version, axis_length),
    CHECK (member_count = eligible_count + missing_count),
    CONSTRAINT cellule_comparison_group_statistiques CHECK (
      cardinality(statistic_values) = axis_length
      AND cellule_statistiques_valides(statistic_values, eligible_count))
);

CREATE TABLE IF NOT EXISTS cellule_comparison_territory (
    resource_id text NOT NULL,
    content_version text NOT NULL,
    bloc_key text NOT NULL,
    comparison_context text NOT NULL,
    group_id text NOT NULL,
    cohort_type text NOT NULL CHECK (cohort_type IN
      ('commune','epci','departement','region')),
    territory_id text NOT NULL REFERENCES territory_reference(territory_id),
    values double precision[] NOT NULL,
    statuses smallint[] NOT NULL,
    ranks integer[] NOT NULL,
    tie_counts integer[] NOT NULL,
    rank_sizes integer[] NOT NULL,
    axis_length smallint NOT NULL CHECK (axis_length >= 1),
    PRIMARY KEY (resource_id, content_version, comparison_context, group_id,
                 cohort_type, bloc_key, territory_id),
    FOREIGN KEY (resource_id, content_version, comparison_context, group_id,
                 cohort_type, bloc_key)
      REFERENCES cellule_comparison_group(resource_id, content_version,
        comparison_context, group_id, cohort_type, bloc_key) ON DELETE CASCADE,
    CONSTRAINT cellule_comparison_territory_etats CHECK (
      cardinality(statuses) = axis_length
      AND array_position(statuses, NULL) IS NULL
      AND statuses <@ ARRAY[1,2,3,4,5]::smallint[]),
    CONSTRAINT cellule_comparison_territory_positions CHECK (
      cardinality(values) = axis_length
      AND cardinality(ranks) = axis_length
      AND cardinality(tie_counts) = axis_length
      AND cardinality(rank_sizes) = axis_length
      AND cellule_positions_valides(values, statuses, ranks, tie_counts, rank_sizes))
);

CREATE TABLE IF NOT EXISTS cellule_comparison_source (
    resource_id text NOT NULL,
    content_version text NOT NULL,
    bloc_key text NOT NULL,
    comparison_context text NOT NULL,
    group_id text NOT NULL,
    cohort_type text NOT NULL,
    source_id text NOT NULL,
    vintage_id text NOT NULL,
    PRIMARY KEY (resource_id, content_version, comparison_context, group_id,
                 cohort_type, bloc_key, source_id, vintage_id),
    FOREIGN KEY (resource_id, content_version, comparison_context, group_id,
                 cohort_type, bloc_key)
      REFERENCES cellule_comparison_group(resource_id, content_version,
        comparison_context, group_id, cohort_type, bloc_key) ON DELETE CASCADE,
    FOREIGN KEY (source_id, vintage_id) REFERENCES source_vintage(source_id, vintage_id)
);

-- Convert the 050 facts and provenance in place. Only when the 050 relations
-- are still present: this file is replay-safe, so a second run changes nothing.
DO $m051_conversion$
BEGIN
  IF to_regclass('cellule_fact') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema=current_schema()
                    AND table_name='cellule_fact' AND column_name='value') THEN
    INSERT INTO cellule_bloc(resource_id, content_version, bloc_key, target_id,
        target_type, axis_length, values, values_boolean, statuses, reasons,
        support_count, denominator_count)
    SELECT f.resource_id, f.content_version, f.cellule_key, f.target_id,
      f.target_type, 1,
      CASE WHEN f.value_boolean IS NULL THEN ARRAY[f.value] END,
      CASE WHEN f.value_boolean IS NOT NULL THEN ARRAY[f.value_boolean] END,
      ARRAY[(CASE f.status
        WHEN 'measured' THEN 1 WHEN 'suppressed' THEN 2
        WHEN 'not_available' THEN 3 WHEN 'unsupported' THEN 4
        ELSE 5 END)::smallint],
      CASE WHEN f.reason IS NULL THEN NULL ELSE ARRAY[f.reason] END,
      f.support_count, f.denominator_count
    FROM cellule_fact f;

    INSERT INTO cellule_bloc_source(resource_id, content_version, target_id,
        bloc_key, source_id, vintage_id)
    SELECT s.resource_id, s.content_version, s.target_id, s.cellule_key,
      s.source_id, s.vintage_id
    FROM cellule_fact_source s;

    IF to_regclass('cellule_comparison_group_050') IS NOT NULL THEN
      INSERT INTO cellule_comparison_group(resource_id, content_version, bloc_key,
          comparison_context, group_id, cohort_type, statistic, statistic_values,
          member_count, eligible_count, missing_count, lineage_source_count,
          axis_length)
      SELECT g.resource_id, g.content_version, g.cellule_key,
        g.comparison_context, g.group_id, g.cohort_type, g.statistic,
        ARRAY[g.statistic_value], g.member_count, g.eligible_count,
        g.missing_count, g.lineage_source_count, 1
      FROM cellule_comparison_group_050 g;

      INSERT INTO cellule_comparison_territory(resource_id, content_version,
          bloc_key, comparison_context, group_id, cohort_type, territory_id,
          values, statuses, ranks, tie_counts, rank_sizes, axis_length)
      SELECT t.resource_id, t.content_version, t.cellule_key,
        t.comparison_context, t.group_id, t.cohort_type, t.territory_id,
        ARRAY[t.value],
        ARRAY[(CASE t.status
          WHEN 'measured' THEN 1 WHEN 'suppressed' THEN 2
          WHEN 'not_available' THEN 3 WHEN 'unsupported' THEN 4
          ELSE 5 END)::smallint],
        ARRAY[t.rank], ARRAY[t.tie_count], ARRAY[t.rank_size], 1
      FROM cellule_comparison_territory_050 t;

      INSERT INTO cellule_comparison_source(resource_id, content_version, bloc_key,
          comparison_context, group_id, cohort_type, source_id, vintage_id)
      SELECT l.resource_id, l.content_version, l.cellule_key,
        l.comparison_context, l.group_id, l.cohort_type, l.source_id, l.vintage_id
      FROM cellule_comparison_source_050 l;
    END IF;

    DROP TABLE IF EXISTS cellule_comparison_territory_050,
      cellule_comparison_group_050, cellule_comparison_source_050;
    DROP TABLE IF EXISTS cellule_fact_source, cellule_fact, cellule_dimension;
    DROP FUNCTION IF EXISTS assert_cellule_fact_has_source();
  END IF;
END
$m051_conversion$;

GRANT SELECT ON cellule_bloc, cellule_bloc_source,
  cellule_comparison_group, cellule_comparison_territory,
  cellule_comparison_source, cellule_resource_descriptor TO lusk_reader;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON cellule_bloc, cellule_bloc_source,
  cellule_comparison_group, cellule_comparison_territory,
  cellule_comparison_source, cellule_resource_descriptor
  FROM lusk_reader;
GRANT SELECT, INSERT, UPDATE, DELETE ON cellule_bloc, cellule_bloc_source,
  cellule_comparison_group, cellule_comparison_territory,
  cellule_comparison_source, cellule_resource_descriptor
  TO lusk_publisher;

COMMIT;
