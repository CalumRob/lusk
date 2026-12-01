-- Clone one PostgreSQL schema from another, for guarded tests.
--
-- Why not CREATE DATABASE ... TEMPLATE: the guarded target is the shared,
-- persistent lusk_it_contract database owned by lusk_it_contract_pub, and the
-- per-run isolation contract is a random disposable schema, not a database.
-- CREATE DATABASE would need CREATEDB, would turn the leftover check into a
-- leftover-database check, and could not share one template with every test
-- module of a run.
--
-- The function lives in pg_temp: it is session-local, so nothing is left
-- behind in the test database. Both guarded layers (Python psycopg and R
-- RPostgres) define it on their connection and then call
--     SELECT pg_temp.lusk_clone_schema('<template>', '<destination>');
-- Python sends both in one multi-statement execute; RPostgres sends the two
-- statements separately because it does not guarantee multi-statement
-- dbExecute.
CREATE OR REPLACE FUNCTION pg_temp.lusk_clone_schema(src text, dst text)
RETURNS void LANGUAGE plpgsql AS $lusk_clone$
DECLARE
  r record;
  grantee text;
BEGIN
  PERFORM set_config('search_path', quote_ident(dst), false);
  EXECUTE format('CREATE SCHEMA %I', dst);

  -- Tables: LIKE copies NOT NULL always, plus defaults, identity, generated
  -- columns and comments. Indexes and constraints are recreated explicitly
  -- below so their reviewed names survive the clone.
  FOR r IN
    SELECT c.relname
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = src AND c.relkind = 'r'
    ORDER BY c.relname
  LOOP
    EXECUTE format(
      'CREATE TABLE %I.%I (LIKE %I.%I INCLUDING DEFAULTS INCLUDING IDENTITY INCLUDING GENERATED INCLUDING COMMENTS)',
      dst, r.relname, src, r.relname);
  END LOOP;

  -- CHECK / PRIMARY KEY / UNIQUE / EXCLUSION constraints, with their names.
  FOR r IN
    SELECT t.relname, c.conname, pg_get_constraintdef(c.oid) AS def
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = src AND c.contype IN ('c', 'p', 'u', 'x')
    ORDER BY c.contype DESC, c.conname
  LOOP
    EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I %s', dst, r.relname, r.conname,
                   replace(replace(r.def, format('"%I".', src), format('%I.', dst)),
                           format('%I.', src), format('%I.', dst)));
  END LOOP;

  -- Indexes that do not back a constraint, with their reviewed names.
  FOR r IN
    SELECT c.relname, pg_get_indexdef(i.indexrelid) AS def
    FROM pg_index i
    JOIN pg_class c ON c.oid = i.indexrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = src
      AND NOT EXISTS (SELECT 1 FROM pg_constraint x WHERE x.conindid = i.indexrelid)
    ORDER BY c.relname
  LOOP
    EXECUTE replace(replace(r.def, format('"%I".', src), format('%I.', dst)),
                    format('%I.', src), format('%I.', dst));
  END LOOP;

  -- Foreign keys after every table exists.
  FOR r IN
    SELECT t.relname, c.conname, pg_get_constraintdef(c.oid) AS def
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = src AND c.contype = 'f'
    ORDER BY c.conname
  LOOP
    EXECUTE format('ALTER TABLE %I.%I ADD CONSTRAINT %I %s', dst, r.relname, r.conname,
                   replace(replace(r.def, format('"%I".', src), format('%I.', dst)),
                           format('%I.', src), format('%I.', dst)));
  END LOOP;

  -- Functions before triggers; the body is unqualified and resolves through
  -- the destination search_path, exactly like a fresh schema.sql install.
  FOR r IN
    SELECT p.oid
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = src
    ORDER BY p.proname, p.oid
  LOOP
    EXECUTE replace(replace(pg_get_functiondef(r.oid),
                            format('"%I".', src), format('%I.', dst)),
                    format('%I.', src), format('%I.', dst));
  END LOOP;

  -- Triggers, with their names and timing/condition text.
  FOR r IN
    SELECT pg_get_triggerdef(g.oid) AS def
    FROM pg_trigger g
    JOIN pg_class t ON t.oid = g.tgrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = src AND NOT g.tgisinternal
    ORDER BY t.relname, g.tgname
  LOOP
    EXECUTE replace(replace(r.def, format('"%I".', src), format('%I.', dst)),
                    format('%I.', src), format('%I.', dst));
  END LOOP;

  -- Table grants already recorded on the template, excluding the owner (the
  -- destination tables share the same owner and PostgreSQL records that
  -- automatically). PUBLIC is spelled explicitly; regrole would render oid 0
  -- as '-'.
  FOR r IN
    SELECT c.relname, a.grantee, a.privilege_type, a.is_grantable
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace,
    LATERAL aclexplode(c.relacl) a
    WHERE n.nspname = src
      AND c.relkind IN ('r', 'v')
      AND a.grantee <> c.relowner
    ORDER BY c.relname, a.grantee, a.privilege_type
  LOOP
    grantee := CASE
      WHEN r.grantee = 0 THEN 'PUBLIC'
      ELSE quote_ident(pg_get_userbyid(r.grantee))
    END;
    EXECUTE format('GRANT %s ON TABLE %I.%I TO %s%s',
                   r.privilege_type, dst, r.relname, grantee,
                   CASE WHEN r.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END);
  END LOOP;
END
$lusk_clone$;
