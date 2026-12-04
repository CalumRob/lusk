BEGIN;

-- ADR-0050 / #1300: a preset pooled aggregate (density class, littoral, and
-- any future group) is a TERRITORY OF GROUP, stored as Blocs of that group
-- territory and read by the same territory Bloc reader as an EPCI or a région.
--
-- The Bloc layout's `target_type` was a closed set of the four administrative
-- levels plus the `reference` pseudo-target. A group territory is not one of
-- them: its target type is the resource's declared comparison context (for
-- AEDAR, `density_class` / `littoral`), so keeping the closed set would force a
-- schema change for every future preset. The column stays constrained to a
-- non-blank type, which is the invariant the store actually needs: the store
-- never interprets the value, the version's descriptor and the reader do.
--
-- Replay-safe. Like every migration in this directory, this file OWNS its
-- transaction: apply it with psql --set ON_ERROR_STOP=on and WITHOUT
-- --single-transaction.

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

COMMIT;
