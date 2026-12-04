BEGIN;

-- ADR-0050 / #1300.
--
-- 1. `target_type` is part of a Bloc's identity. The Bloc key becomes
--    (resource_id, content_version, target_type, target_id, bloc_key). A
--    preset pooled aggregate is a Bloc of a *group territory* (its target_type
--    is the declared comparison context, e.g. `density_class`, `littoral`), so
--    a group code equal to an administrative territory id in the same version
--    can no longer collide; and provenance must name the (target_type,
--    target_id) pair it belongs to. `cellule_bloc_source` gains a `target_type`
--    column, backfilled from `cellule_bloc` in this transaction, and its key
--    and foreign key reference the widened Bloc key.
-- 2. `target_type` stays non-blank. The 051 closed administrative set is
--    widened: a group territory's type is any non-blank value the version's
--    descriptor declares; the store does not interpret it.
--
-- Transactional and replayable. Applying it twice is a no-op. Like every
-- migration in this directory, this file OWNS its transaction: apply it with
-- psql --set ON_ERROR_STOP=on and WITHOUT --single-transaction. Existing
-- `densite` rows are preserved.

-- (2) widened target-type check (replayable).
DO $m053_target_type$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint c
              JOIN pg_class t ON t.oid = c.conrelid
              JOIN pg_namespace n ON n.oid = t.relnamespace
              WHERE c.conname = 'cellule_bloc_target_type_check'
                AND n.nspname = current_schema()) THEN
    ALTER TABLE cellule_bloc DROP CONSTRAINT cellule_bloc_target_type_check;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint c
                  JOIN pg_class t ON t.oid = c.conrelid
                  JOIN pg_namespace n ON n.oid = t.relnamespace
                  WHERE c.conname = 'cellule_bloc_target_type_check'
                    AND n.nspname = current_schema()) THEN
    ALTER TABLE cellule_bloc ADD CONSTRAINT cellule_bloc_target_type_check
      CHECK (length(trim(target_type)) > 0);
  END IF;
END
$m053_target_type$;

-- (1a) provenance names its target type.
ALTER TABLE cellule_bloc_source ADD COLUMN IF NOT EXISTS target_type text;

UPDATE cellule_bloc_source AS s
   SET target_type = b.target_type
  FROM cellule_bloc AS b
 WHERE s.resource_id = b.resource_id
   AND s.content_version = b.content_version
   AND s.target_id = b.target_id
   AND s.bloc_key = b.bloc_key
   AND s.target_type IS NULL;

-- The provenance triggers are DEFERRABLE INITIALLY DEFERRED. Flush the events
-- queued by this backfill before any later ALTER TABLE in this transaction;
-- PostgreSQL rejects `SET NOT NULL` while trigger events are pending. ALL keeps
-- the guard correct if any earlier statement in the caller queued events too.
-- SET CONSTRAINTS is transaction-local; COMMIT still checks all later events.
SET CONSTRAINTS ALL IMMEDIATE;

DO $m053_no_orphan$
DECLARE orphan bigint;
BEGIN
  SELECT count(*) INTO orphan FROM cellule_bloc_source WHERE target_type IS NULL;
  IF orphan > 0 THEN
    RAISE EXCEPTION
      'cellule_bloc_source row has no matching cellule_bloc target type';
  END IF;
END
$m053_no_orphan$;

ALTER TABLE cellule_bloc_source ALTER COLUMN target_type SET NOT NULL;

-- (1b) drop the foreign keys into the widened key first.
DO $m053_drop_fks$
DECLARE fk record;
BEGIN
  FOR fk IN
    SELECT conname FROM pg_constraint
     WHERE contype = 'f'
       AND conrelid = 'cellule_bloc_source'::regclass
       AND confrelid = 'cellule_bloc'::regclass
  LOOP
    EXECUTE format('ALTER TABLE cellule_bloc_source DROP CONSTRAINT %I', fk.conname);
  END LOOP;
END
$m053_drop_fks$;

-- (1c) widened primary keys.
ALTER TABLE cellule_bloc_source DROP CONSTRAINT IF EXISTS cellule_bloc_source_pkey;
ALTER TABLE cellule_bloc DROP CONSTRAINT IF EXISTS cellule_bloc_pkey;

ALTER TABLE cellule_bloc
  ADD CONSTRAINT cellule_bloc_pkey
    PRIMARY KEY (resource_id, content_version, target_type, target_id, bloc_key);

ALTER TABLE cellule_bloc_source
  ADD CONSTRAINT cellule_bloc_source_pkey
    PRIMARY KEY (resource_id, content_version, target_type, target_id, bloc_key,
                 source_id, vintage_id);

-- (1d) recreate the provenance foreign key on the widened key (replayable).
DO $m053_fk$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint c
                  WHERE c.conname = 'cellule_bloc_source_bloc_fkey'
                    AND c.conrelid = 'cellule_bloc_source'::regclass) THEN
    ALTER TABLE cellule_bloc_source
      ADD CONSTRAINT cellule_bloc_source_bloc_fkey
        FOREIGN KEY (resource_id, content_version, target_type, target_id, bloc_key)
        REFERENCES cellule_bloc(resource_id, content_version, target_type, target_id, bloc_key)
        ON DELETE CASCADE;
  END IF;
END
$m053_fk$;

-- (1e) the deferred provenance trigger matches on the (target_type, target_id) pair.
CREATE OR REPLACE FUNCTION assert_cellule_bloc_has_source() RETURNS trigger
LANGUAGE plpgsql AS $m053_source$
DECLARE cle record;
BEGIN
 IF TG_OP = 'DELETE' THEN
   cle := OLD;
 ELSE
   cle := NEW;
 END IF;
 IF EXISTS (SELECT 1 FROM cellule_bloc f WHERE
   f.resource_id=cle.resource_id AND f.content_version=cle.content_version
   AND f.target_type=cle.target_type AND f.target_id=cle.target_id AND f.bloc_key=cle.bloc_key)
   AND NOT EXISTS (SELECT 1 FROM cellule_bloc_source s WHERE
     s.resource_id=cle.resource_id AND s.content_version=cle.content_version
     AND s.target_type=cle.target_type AND s.target_id=cle.target_id AND s.bloc_key=cle.bloc_key) THEN
   RAISE EXCEPTION 'cellule bloc lacks a source-vintage association';
 END IF;
 RETURN NULL;
END $m053_source$;

COMMIT;
