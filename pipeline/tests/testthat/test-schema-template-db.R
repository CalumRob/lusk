# Guarded contract for the run template (#1240): a cloned schema must equal a
# fresh api/schema.sql install in objects and grants, and carry no rows.

.guarded_template_contract <- function(con, schema) {
  normalize <- function(text) {
    text <- gsub(paste0('"', schema, '"\\\\.'), "", text)
    gsub(paste0("\\\\b", schema, "\\\\."), "", text)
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
  rows <- function(value) {
    if (!nrow(value)) return(character())
    sort(apply(value, 1L, function(row) paste(row, collapse = "|")))
  }
  list(tables = tables, columns = rows(columns), constraints = rows(constraints),
       indexes = rows(indexes), triggers = rows(triggers),
       functions = rows(functions), grants = rows(grants))
}

test_that("guarded: the run template clones the fresh schema.sql contract", {
  con <- .guarded_template_connect()
  on.exit(DBI::dbDisconnect(con), add = TRUE)
  fresh <- paste0("it_tpl_fresh_",
    paste(sample(c(letters, 0:9), 12, TRUE), collapse = ""))
  cloned <- paste0("it_tpl_clone_",
    paste(sample(c(letters, 0:9), 12, TRUE), collapse = ""))
  on.exit({
    for (schema in c(fresh, cloned))
      DBI::dbExecute(con, sprintf('DROP SCHEMA IF EXISTS "%s" CASCADE', schema))
  }, add = TRUE)
  DBI::dbExecute(con, sprintf('CREATE SCHEMA "%s"', fresh))
  DBI::dbExecute(con, sprintf('SET search_path TO "%s"', fresh))
  sql <- paste(readLines(testthat::test_path("..", "..", "..", "api", "schema.sql"),
                         warn = FALSE), collapse = "\n")
  for (statement in split_postgres_sql(sql)) DBI::dbExecute(con, statement)

  .guarded_clone_schema(con, cloned)

  expected <- .guarded_template_contract(con, fresh)
  actual <- .guarded_template_contract(con, cloned)
  for (section in names(expected))
    expect_identical(actual[[section]], expected[[section]], info = section)

  for (table in expected$tables) {
    count <- DBI::dbGetQuery(con, sprintf('SELECT count(*) AS n FROM "%s"."%s"',
                                          cloned, table))$n[[1L]]
    expect_identical(count, 0L, info = table)
  }
})
