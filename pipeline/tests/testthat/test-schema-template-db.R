# Guarded contract for the run template (#1240): a cloned schema must equal a
# fresh api/schema.sql install in objects and grants, and carry no rows.

.guarded_template_contract <- function(con, schema) {
  normalize <- function(text) {
    text <- gsub(paste0('"', schema, '"\\.'), "", text)
    gsub(paste0("\\b", schema, "\\."), "", text)
  }
  tables <- DBI::dbGetQuery(con, paste(
    "SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace",
    "WHERE n.nspname=$1 AND c.relkind='r' ORDER BY c.relname"), params = list(schema))$relname
  columns <- DBI::dbGetQuery(con, paste(
    "SELECT table_name,ordinal_position,column_name,data_type,udt_name,",
    "is_nullable,column_default,is_identity,identity_generation,is_generated",
    "FROM information_schema.columns WHERE table_schema=$1",
    "ORDER BY table_name,ordinal_position"), params = list(schema))
  constraints <- DBI::dbGetQuery(con, paste(
    "SELECT t.relname AS table_name,c.contype,c.conname,pg_get_constraintdef(c.oid) AS definition,",
    "c.convalidated,c.condeferrable,c.condeferred",
    "FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid",
    "JOIN pg_namespace n ON n.oid=t.relnamespace",
    "WHERE n.nspname=$1 ORDER BY t.relname,c.conname"), params = list(schema))
  constraints$definition <- normalize(constraints$definition)
  indexes <- DBI::dbGetQuery(con, paste(
    "SELECT tablename,indexname,indexdef FROM pg_indexes WHERE schemaname=$1",
    "ORDER BY tablename,indexname"), params = list(schema))
  indexes$indexdef <- normalize(indexes$indexdef)
  triggers <- DBI::dbGetQuery(con, paste(
    "SELECT t.relname AS table_name,g.tgname,pg_get_triggerdef(g.oid) AS definition",
    "FROM pg_trigger g JOIN pg_class t ON t.oid=g.tgrelid",
    "JOIN pg_namespace n ON n.oid=t.relnamespace",
    "WHERE n.nspname=$1 AND NOT g.tgisinternal ORDER BY t.relname,g.tgname"),
    params = list(schema))
  triggers$definition <- normalize(triggers$definition)
  functions <- DBI::dbGetQuery(con, paste(
    "SELECT p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' AS identity,",
    "pg_get_functiondef(p.oid) AS definition FROM pg_proc p",
    "JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=$1 ORDER BY 1"),
    params = list(schema))
  functions$definition <- normalize(functions$definition)
  grants <- DBI::dbGetQuery(con, paste(
    "SELECT table_name,grantee,privilege_type,is_grantable",
    "FROM information_schema.role_table_grants WHERE table_schema=$1",
    "ORDER BY table_name,grantee,privilege_type"), params = list(schema))
  schema_grants <- DBI::dbGetQuery(con, paste(
    "SELECT CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,",
    "a.privilege_type,a.is_grantable FROM pg_namespace n, LATERAL aclexplode(n.nspacl) a",
    "WHERE n.nspname=$1 AND a.grantee<>n.nspowner ORDER BY 1,2,3"), params = list(schema))
  function_grants <- DBI::dbGetQuery(con, paste(
    "SELECT p.proname,pg_get_function_identity_arguments(p.oid) AS args,",
    "CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,",
    "a.privilege_type,a.is_grantable FROM pg_proc p",
    "JOIN pg_namespace n ON n.oid=p.pronamespace, LATERAL aclexplode(p.proacl) a",
    "WHERE n.nspname=$1 AND a.grantee<>p.proowner ORDER BY 1,2,3,4,5"), params = list(schema))
  sequence_grants <- DBI::dbGetQuery(con, paste(
    "SELECT c.relname,",
    "CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,",
    "a.privilege_type,a.is_grantable FROM pg_class c",
    "JOIN pg_namespace n ON n.oid=c.relnamespace, LATERAL aclexplode(c.relacl) a",
    "WHERE n.nspname=$1 AND c.relkind='S' AND a.grantee<>c.relowner",
    "ORDER BY 1,2,3,4"), params = list(schema))
  sequences <- DBI::dbGetQuery(con, paste(
    "SELECT sequencename,data_type,start_value,min_value,max_value,",
    "increment_by,cycle,cache_size FROM pg_sequences WHERE schemaname=$1",
    "ORDER BY sequencename"), params = list(schema))
  identity_sequences <- DBI::dbGetQuery(con, paste(
    "SELECT c.relname,a.attname,pg_get_serial_sequence(format('%I.%I',n.nspname,c.relname),",
    "a.attname) AS sequence FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid",
    "JOIN pg_namespace n ON n.oid=c.relnamespace",
    "WHERE n.nspname=$1 AND a.attidentity<>'' AND a.attnum>0",
    "ORDER BY c.relname,a.attname"), params = list(schema))
  identity_sequences$sequence <- normalize(identity_sequences$sequence)
  rows <- function(value) {
    if (!nrow(value)) return(character())
    sort(apply(value, 1L, function(row) paste(row, collapse = "|")))
  }
  list(tables = tables, columns = rows(columns), constraints = rows(constraints),
       indexes = rows(indexes), triggers = rows(triggers),
       functions = rows(functions), grants = rows(grants),
       schema_grants = rows(schema_grants), function_grants = rows(function_grants),
       sequence_grants = rows(sequence_grants), sequences = rows(sequences),
       identity_sequences = rows(identity_sequences))
}

.guarded_template_unsupported <- function(con, schema) {
  problems <- character()
  rels <- DBI::dbGetQuery(con, paste(
    "SELECT c.relname,c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace",
    "WHERE n.nspname=$1 AND c.relkind NOT IN ('r','i','S') ORDER BY 1"), params = list(schema))
  if (nrow(rels)) problems <- c(problems, paste0("relkind ", rels$relkind, ":", rels$relname))
  standalone <- DBI::dbGetQuery(con, paste(
    "SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace",
    "WHERE n.nspname=$1 AND c.relkind='S' AND NOT EXISTS (",
    "  SELECT 1 FROM pg_depend d JOIN pg_attribute a",
    "  ON a.attrelid=d.refobjid AND a.attnum=d.refobjsubid",
    "  WHERE d.classid='pg_class'::regclass AND d.objid=c.oid AND d.deptype='i')",
    "ORDER BY 1"), params = list(schema))
  if (nrow(standalone)) problems <- c(problems, paste0("standalone sequence:", standalone$relname))
  types <- DBI::dbGetQuery(con, paste(
    "SELECT t.typname FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace",
    "WHERE n.nspname=$1 AND (t.typtype IN ('d','e') OR (t.typtype='c' AND t.typrelid=0))",
    "ORDER BY 1"), params = list(schema))
  if (nrow(types)) problems <- c(problems, paste0("type:", types$typname))
  procs <- DBI::dbGetQuery(con, paste(
    "SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace",
    "WHERE n.nspname=$1 AND p.prokind<>'f' ORDER BY 1"), params = list(schema))
  if (nrow(procs)) problems <- c(problems, paste0("procedure/aggregate:", procs$proname))
  problems
}

.guarded_template_refs <- function(con, schema) {
  queries <- c(
    "SELECT pg_get_expr(d.adbin,d.adrelid) FROM pg_attrdef d JOIN pg_class c ON c.oid=d.adrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=$1",
    "SELECT pg_get_constraintdef(x.oid) FROM pg_constraint x JOIN pg_class c ON c.oid=x.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=$1",
    "SELECT pg_get_indexdef(i.indexrelid) FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=$1",
    "SELECT pg_get_triggerdef(g.oid) FROM pg_trigger g JOIN pg_class c ON c.oid=g.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=$1 AND NOT g.tgisinternal",
    "SELECT pg_get_functiondef(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=$1")
  hits <- character()
  for (query in queries) {
    values <- DBI::dbGetQuery(con, query, params = list(schema))[[1L]]
    hits <- c(hits, values[grepl("lusk_tpl_", values, fixed = TRUE)])
  }
  hits
}

.guarded_template_identity_schemas <- function(con, schema) {
  identity <- DBI::dbGetQuery(con, paste(
    "SELECT pg_get_serial_sequence(format('%I.%I',n.nspname,c.relname),a.attname) AS sequence",
    "FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid",
    "JOIN pg_namespace n ON n.oid=c.relnamespace",
    "WHERE n.nspname=$1 AND a.attidentity<>'' AND a.attnum>0"), params = list(schema))
  vapply(identity$sequence, function(sequence) strsplit(sequence, ".", fixed = TRUE)[[1L]][[1L]],
         character(1L), USE.NAMES = FALSE)
}

test_that("guarded: the run template clones the fresh schema.sql contract", {
  con <- .guarded_template_connect()
  fresh <- paste0("it_tpl_fresh_",
    paste(sample(c(letters, 0:9), 12, TRUE), collapse = ""))
  cloned <- paste0("it_tpl_clone_",
    paste(sample(c(letters, 0:9), 12, TRUE), collapse = ""))
  on.exit({
    for (schema in c(fresh, cloned))
      DBI::dbExecute(con, sprintf('DROP SCHEMA IF EXISTS "%s" CASCADE', schema))
    DBI::dbDisconnect(con)
  }, add = TRUE)
  DBI::dbExecute(con, sprintf('CREATE SCHEMA "%s"', fresh))
  DBI::dbExecute(con, sprintf('SET search_path TO "%s"', fresh))
  sql <- paste(readLines(testthat::test_path("..", "..", "..", "api", "schema.sql"),
                         warn = FALSE), collapse = "\n")
  for (statement in split_postgres_sql(sql)) DBI::dbExecute(con, statement)

  expect_identical(.guarded_template_unsupported(con, fresh), character())
  expect_identical(.guarded_template_refs(con, fresh), character())

  .guarded_clone_schema(con, cloned)

  # A clone that still points at the template (default, regclass, constraint,
  # index, trigger or function body) is not a clone.
  expect_identical(.guarded_template_refs(con, cloned), character())
  expect_identical(.guarded_template_unsupported(con, cloned), character())

  expected <- .guarded_template_contract(con, fresh)
  actual <- .guarded_template_contract(con, cloned)
  for (section in names(expected))
    expect_identical(actual[[section]], expected[[section]], info = section)

  # Identity sequences belong to their own schema, never to the template.
  expect_true(all(.guarded_template_identity_schemas(con, fresh) == fresh))
  expect_true(all(.guarded_template_identity_schemas(con, cloned) == cloned))

  for (table in expected$tables) {
    count <- DBI::dbGetQuery(con, sprintf('SELECT count(*) AS n FROM "%s"."%s"',
                                          cloned, table))$n[[1L]]
    expect_equal(as.numeric(count), 0, info = table)
  }
})

test_that("guarded: the stale template sweep never drops a concurrent fresh template", {
  con <- .guarded_template_connect()
  now <- as.integer(Sys.time())
  fresh <- paste0("lusk_tpl_", now, "_", paste(sample(c(letters, 0:9), 8, TRUE), collapse = ""))
  stale <- paste0("lusk_tpl_", now - 13L * 3600L, "_",
                  paste(sample(c(letters, 0:9), 8, TRUE), collapse = ""))
  on.exit({
    for (schema in c(fresh, stale))
      try(DBI::dbExecute(con, sprintf('DROP SCHEMA IF EXISTS "%s" CASCADE', schema)), silent = TRUE)
    DBI::dbDisconnect(con)
  }, add = TRUE)
  DBI::dbExecute(con, sprintf('CREATE SCHEMA "%s"', fresh))
  DBI::dbExecute(con, sprintf('CREATE SCHEMA "%s"', stale))
  dropped <- .guarded_template_sweep_stale(con)
  remaining <- DBI::dbGetQuery(con,
    "SELECT nspname FROM pg_namespace WHERE nspname IN ($1,$2) ORDER BY 1",
    params = list(fresh, stale))$nspname
  expect_identical(dropped, stale)
  expect_identical(remaining, fresh)
  expect_true(nzchar(.guarded_schema_template()))
})
