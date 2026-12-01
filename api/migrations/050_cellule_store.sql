BEGIN;

-- ADR-0050 (#1216): the Cellule store. STRICTLY ADDITIVE — no existing table,
-- row, marker, constraint or grant is changed; `resource_publication` gains one
-- column whose default keeps every current resource on its shape's tables.
-- Applying this DDL alone moves no resource: `storage` stays 'legacy' until an
-- operator explicitly moves a resource with `apply --to-cellules <id>`.
--
-- Every resource shape is stored here the same way (ADR-0050 decision 1): one
-- declared dimension of Cellules per resource version, one fact store keyed
-- (resource, version, target, cellule), per-Cellule provenance many-to-many with
-- source_vintage, and one producer-computed comparison store. Nothing here is
-- specific to a shape; the shape -> Cellules conversion happens once, when the
-- Artefact de ressource is built (decision 11).
--
-- Like every migration in this directory, this file OWNS its transaction: apply
-- it with psql --set ON_ERROR_STOP=on and WITHOUT --single-transaction.

-- Which store a live resource lives in. Readers select the store from this
-- column, never from the shape and never from a table's presence.
ALTER TABLE resource_publication
  ADD COLUMN IF NOT EXISTS storage text NOT NULL DEFAULT 'legacy'
  CHECK (storage IN ('legacy','cellule'));

-- The declared dimension of Cellules for one resource version: one compact key
-- per coordinate combination (decision 8). A fact or a comparison row can only
-- reference a declared Cellule, so a fact outside the dimension cannot exist.
CREATE TABLE IF NOT EXISTS cellule_dimension (
    resource_id text NOT NULL REFERENCES resource_publication(resource_id) ON DELETE CASCADE,
    content_version text NOT NULL CHECK (length(content_version) > 0),
    cellule_key text NOT NULL CHECK (cellule_key ~ '^[A-Za-z0-9_.:-]{1,64}$'),
    coordinates jsonb NOT NULL CHECK (jsonb_typeof(coordinates) = 'object'),
    PRIMARY KEY (resource_id, content_version, cellule_key)
);

-- One published fact for one target (decision 1, 2, 7). The value is a NUMBER or
-- a BOOLEAN (a membership), exactly one of them, and only when the Cellule is
-- « mesurée »; any other Statut de Cellule carries neither and may carry a
-- reason. support_count/denominator_count are the producer's nullable evidence
-- counts for a numeric value: they are generic (no shape branch) and they keep
-- the existing scalar response contract identical.
CREATE TABLE IF NOT EXISTS cellule_fact (
    resource_id text NOT NULL,
    content_version text NOT NULL,
    cellule_key text NOT NULL,
    target_id text NOT NULL CHECK (length(target_id) > 0),
    target_type text NOT NULL CHECK (target_type IN
      ('commune','epci','departement','region','reference')),
    value double precision,
    value_boolean boolean,
    status text NOT NULL CHECK (status IN
      ('measured','suppressed','not_available','unsupported','not_published')),
    reason text CHECK (reason IS NULL OR length(trim(reason)) > 0),
    support_count bigint CHECK (support_count IS NULL OR support_count >= 0),
    denominator_count bigint CHECK (denominator_count IS NULL OR denominator_count >= 0),
    PRIMARY KEY (resource_id, content_version, target_id, cellule_key),
    FOREIGN KEY (resource_id, content_version, cellule_key)
      REFERENCES cellule_dimension(resource_id, content_version, cellule_key)
      ON DELETE CASCADE,
    CHECK ((status = 'measured' AND ((value IS NOT NULL) <> (value_boolean IS NOT NULL))
            AND (value IS NULL OR
                 value NOT IN ('Infinity'::float8,'-Infinity'::float8,'NaN'::float8)))
        OR (status <> 'measured' AND value IS NULL AND value_boolean IS NULL)),
    CHECK (denominator_count IS NULL OR support_count IS NULL
        OR denominator_count >= support_count)
);

-- Provenance per Cellule, many-to-many with the shared source vintages
-- (decision 5).
CREATE TABLE IF NOT EXISTS cellule_fact_source (
    resource_id text NOT NULL,
    content_version text NOT NULL,
    target_id text NOT NULL,
    cellule_key text NOT NULL,
    source_id text NOT NULL,
    vintage_id text NOT NULL,
    PRIMARY KEY (resource_id, content_version, target_id, cellule_key, source_id, vintage_id),
    FOREIGN KEY (resource_id, content_version, target_id, cellule_key)
      REFERENCES cellule_fact(resource_id, content_version, target_id, cellule_key)
      ON DELETE CASCADE,
    FOREIGN KEY (source_id, vintage_id) REFERENCES source_vintage(source_id, vintage_id)
);

-- A Cellule that exists carries at least one source vintage: an explicit status
-- says more than an absence, and the legacy scalar store already refuses a fact
-- without provenance. Deferred so a writer may insert facts before sources.
CREATE OR REPLACE FUNCTION assert_cellule_fact_has_source() RETURNS trigger
LANGUAGE plpgsql AS $m050_fact_source$
DECLARE cle record;
BEGIN
 IF TG_OP = 'DELETE' THEN
   cle := OLD;
 ELSE
   cle := NEW;
 END IF;
 IF EXISTS (SELECT 1 FROM cellule_fact f WHERE
   f.resource_id=cle.resource_id AND f.content_version=cle.content_version
   AND f.target_id=cle.target_id AND f.cellule_key=cle.cellule_key)
   AND NOT EXISTS (SELECT 1 FROM cellule_fact_source s WHERE
     s.resource_id=cle.resource_id AND s.content_version=cle.content_version
     AND s.target_id=cle.target_id AND s.cellule_key=cle.cellule_key) THEN
   RAISE EXCEPTION 'cellule fact lacks a source-vintage association';
 END IF;
 RETURN NULL;
END $m050_fact_source$;
CREATE CONSTRAINT TRIGGER cellule_fact_source_required
AFTER INSERT OR UPDATE ON cellule_fact DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION assert_cellule_fact_has_source();
CREATE CONSTRAINT TRIGGER cellule_fact_source_not_empty
AFTER INSERT OR UPDATE OR DELETE ON cellule_fact_source DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION assert_cellule_fact_has_source();

-- The published comparison store, computed by the producer and never recomputed
-- by the API (decision 3): a group statistic and a territory position keyed the
-- same way as the facts. `comparison_context`, `group_id` and `cohort_type` keep
-- the existing comparison vocabulary (they are the ADR's `context` and group
-- identity, refined because one resource serves several groups per context).
CREATE TABLE IF NOT EXISTS cellule_comparison_group (
    resource_id text NOT NULL,
    content_version text NOT NULL,
    cellule_key text NOT NULL,
    comparison_context text NOT NULL CHECK (length(trim(comparison_context)) > 0),
    group_id text NOT NULL CHECK (length(trim(group_id)) > 0),
    cohort_type text NOT NULL CHECK (cohort_type IN
      ('commune','epci','departement','region')),
    statistic text NOT NULL CHECK (length(trim(statistic)) > 0),
    statistic_value double precision,
    member_count integer NOT NULL CHECK (member_count > 0),
    eligible_count integer NOT NULL CHECK (eligible_count >= 0),
    missing_count integer NOT NULL CHECK (missing_count >= 0),
    lineage_source_count integer NOT NULL CHECK (lineage_source_count >= 0),
    PRIMARY KEY (resource_id, content_version, comparison_context, group_id,
                 cohort_type, cellule_key),
    FOREIGN KEY (resource_id, content_version, cellule_key)
      REFERENCES cellule_dimension(resource_id, content_version, cellule_key)
      ON DELETE CASCADE,
    CHECK (member_count = eligible_count + missing_count),
    CHECK ((eligible_count = 0 AND statistic_value IS NULL) OR
      (eligible_count > 0 AND statistic_value IS NOT NULL AND
       statistic_value NOT IN ('Infinity'::float8,'-Infinity'::float8,'NaN'::float8)))
);

CREATE TABLE IF NOT EXISTS cellule_comparison_territory (
    resource_id text NOT NULL,
    content_version text NOT NULL,
    cellule_key text NOT NULL,
    comparison_context text NOT NULL,
    group_id text NOT NULL,
    cohort_type text NOT NULL CHECK (cohort_type IN
      ('commune','epci','departement','region')),
    territory_id text NOT NULL REFERENCES territory_reference(territory_id),
    value double precision,
    status text NOT NULL CHECK (status IN
      ('measured','suppressed','not_available','unsupported','not_published')),
    rank integer CHECK (rank IS NULL OR rank > 0),
    tie_count integer CHECK (tie_count IS NULL OR tie_count > 0),
    rank_size integer CHECK (rank_size IS NULL OR rank_size > 0),
    PRIMARY KEY (resource_id, content_version, comparison_context, group_id,
                 cohort_type, cellule_key, territory_id),
    FOREIGN KEY (resource_id, content_version, comparison_context, group_id,
                 cohort_type, cellule_key)
      REFERENCES cellule_comparison_group(resource_id, content_version,
        comparison_context, group_id, cohort_type, cellule_key) ON DELETE CASCADE,
    CHECK ((status = 'measured' AND value IS NOT NULL AND
            value NOT IN ('Infinity'::float8,'-Infinity'::float8,'NaN'::float8)
            AND rank IS NOT NULL AND tie_count IS NOT NULL AND rank_size IS NOT NULL)
        OR (status <> 'measured' AND value IS NULL AND rank IS NULL
            AND tie_count IS NULL AND rank_size IS NULL)),
    CHECK (status <> 'measured' OR (rank <= rank_size AND tie_count <= rank_size))
);

-- Comparison lineage through the same source-vintage link (decision 5).
CREATE TABLE IF NOT EXISTS cellule_comparison_source (
    resource_id text NOT NULL,
    content_version text NOT NULL,
    cellule_key text NOT NULL,
    comparison_context text NOT NULL,
    group_id text NOT NULL,
    cohort_type text NOT NULL,
    source_id text NOT NULL,
    vintage_id text NOT NULL,
    PRIMARY KEY (resource_id, content_version, comparison_context, group_id,
                 cohort_type, cellule_key, source_id, vintage_id),
    FOREIGN KEY (resource_id, content_version, comparison_context, group_id,
                 cohort_type, cellule_key)
      REFERENCES cellule_comparison_group(resource_id, content_version,
        comparison_context, group_id, cohort_type, cellule_key) ON DELETE CASCADE,
    FOREIGN KEY (source_id, vintage_id) REFERENCES source_vintage(source_id, vintage_id)
);

-- The resource version's own descriptor, exactly as the Artefact de ressource
-- carries it, plus the Règle d'absence it declares: what an absent Cellule means
-- for this version — 'missing' (manquante, the default: unknown, never zero,
-- never false) or 'no' (a closed membership list). Typed, from one closed set,
-- never free JSON (decision 2).
CREATE TABLE IF NOT EXISTS cellule_resource_descriptor (
    resource_id text NOT NULL REFERENCES resource_publication(resource_id) ON DELETE CASCADE,
    content_version text NOT NULL CHECK (length(content_version) > 0),
    absence_rule text NOT NULL CHECK (absence_rule IN ('missing','no')),
    descriptor jsonb NOT NULL CHECK (jsonb_typeof(descriptor) = 'object'),
    PRIMARY KEY (resource_id, content_version)
);

GRANT SELECT ON cellule_dimension, cellule_fact, cellule_fact_source,
  cellule_comparison_group, cellule_comparison_territory,
  cellule_comparison_source, cellule_resource_descriptor TO lusk_reader;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON cellule_dimension, cellule_fact,
  cellule_fact_source, cellule_comparison_group, cellule_comparison_territory,
  cellule_comparison_source, cellule_resource_descriptor FROM lusk_reader;
GRANT SELECT, INSERT, UPDATE, DELETE ON cellule_dimension, cellule_fact,
  cellule_fact_source, cellule_comparison_group, cellule_comparison_territory,
  cellule_comparison_source, cellule_resource_descriptor TO lusk_publisher;

COMMIT;
