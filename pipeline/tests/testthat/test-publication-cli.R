# DB-free proofs of the CLI entry functions and of the rollout gaps (#1142).

test_that("adopt and apply take the same service options with the same defaults", {
  adopt <- formals(commande_publication_adopt)
  apply <- formals(commande_publication_apply)
  communes <- c("root", "lock", "registre", "con", "receipts_dir", "commit_sha",
    "attestation", "out")
  expect_true(all(communes %in% names(adopt)))
  expect_true(all(communes %in% names(apply)))
  for (nom in communes)
    expect_identical(deparse(adopt[[nom]]), deparse(apply[[nom]]), info = nom)
  # The lock/registre defaults are NULL: the shared lire_lock() / session seam decide.
  expect_null(adopt$lock); expect_null(adopt$registre); expect_null(adopt$con)
  expect_null(adopt$attestation); expect_null(apply$attestation)
  # listing uses the same lock / registre / con options too.
  listing <- formals(commande_publication_listing)
  for (nom in c("lock", "registre", "con"))
    expect_identical(deparse(listing[[nom]]), deparse(adopt[[nom]]), info = nom)
})

test_that("the dispatcher routes arguments to the entry functions and refuses unknown commands", {
  expect_error(executer_commande_publication(character()), "Usage: Rscript")
  expect_error(executer_commande_publication("bogus"), "Usage: Rscript")
  vu <- NULL
  local_mocked_bindings(adopter_ressources = function(sortie, dry_run, ...) {
    vu <<- list(sortie = sortie, dry_run = dry_run, ...)
    list(adopted = character(), comparaisons = data.frame(ressource = "a", forme = "scalar",
      version = "v", identique = TRUE, motif = NA_character_, parties = "",
      stringsAsFactors = FALSE), receipts = list())
  })
  sortie <- capture.output(executer_commande_publication(
    c("adopt", "/chemin/sortie", "--dry-run", "--attestation", "/att.json"),
    root = "/r", lock = "/l", registre = list(x = 1), con = "con", commit_sha = "sha"))
  expect_identical(vu$sortie, "/chemin/sortie")
  expect_true(vu$dry_run)
  expect_identical(vu$root, "/r"); expect_identical(vu$lock, "/l")
  expect_identical(vu$registre, list(x = 1)); expect_identical(vu$con, "con")
  expect_identical(vu$commit_sha, "sha")
  expect_identical(vu$attestation, "/att.json")
  expect_true(any(grepl("adoption=match", sortie)))
  expect_error(executer_commande_publication(c("adopt")), "Usage")
  expect_error(executer_commande_publication(c("adopt", "s", "--oups")), "Usage")
  expect_error(executer_commande_publication(c("adopt", "s", "--dry-run", "x")), "Usage")
})

test_that("apply forwards only an explicit attestation argument", {
  vu <- NULL
  local_mocked_bindings(apply_publication = function(ids, ...) {
    vu <<- list(ids = ids, ...)
    list(receipts = list())
  })
  capture.output(commande_publication_apply(c("apply", "raccordement_tc",
    "--attestation", "/att.json")))
  expect_identical(vu$ids, "raccordement_tc")
  expect_identical(vu$attestation, "/att.json")
  expect_error(commande_publication_apply(c("apply", "raccordement_tc",
    "--attestation")), "Missing file")
})

test_that("apply forwards the store decisions --to-cellules and --to-legacy (#1241)", {
  vu <- list()
  local_mocked_bindings(apply_publication = function(ids, ...) {
    vu[[length(vu) + 1L]] <<- list(ids = ids, ...)
    list(receipts = list())
  })
  capture.output(commande_publication_apply(c("apply", "densite",
    "--to-cellules", "densite", "--to-cellules", "offre_tc")))
  expect_identical(vu[[1L]]$to_cellules, c("densite", "offre_tc"))
  expect_length(vu[[1L]]$to_legacy, 0L)

  # The return is a separate, repeatable flag; the orchestration (not the CLI)
  # owns the typed refusal when both name the same resource.
  capture.output(commande_publication_apply(c("apply", "densite", "offre_tc",
    "--to-legacy", "densite", "--to-legacy", "offre_tc")))
  expect_identical(vu[[2L]]$ids, c("densite", "offre_tc"))
  expect_identical(vu[[2L]]$to_legacy, c("densite", "offre_tc"))
  expect_length(vu[[2L]]$to_cellules, 0L)
  expect_error(commande_publication_apply(c("apply", "densite", "--to-legacy")),
    "Missing id after --to-legacy")
})

test_that("listing reads the registry read-only through the shared seam and plan can consume it", {
  statements <- character()
  local_mocked_bindings(
    # The transaction boundary is recorded so the captured sequence proves the
    # ordering itself: the store probe runs OUTSIDE the read transaction, and
    # READ ONLY is the first statement INSIDE it.
    dbWithTransaction = function(conn, code, ...) {
      statements <<- c(statements, "BEGIN")
      valeur <- force(code)
      statements <<- c(statements, "COMMIT")
      valeur
    },
    dbExecute = function(conn, statement, ...) { statements <<- c(statements, statement); 0L },
    dbGetQuery = function(conn, statement, params = NULL, ...) {
      statements <<- c(statements, statement)
      if (grepl("information_schema.columns", statement, fixed = TRUE))
        return(data.frame(installed = 1L))
      data.frame(ressource = c("a", "b"), forme = c("scalar", "scalar"),
                 version = c("va", "vb"), storage = c("legacy", "legacy"),
                 retired = c(FALSE, TRUE), stringsAsFactors = FALSE)
    }, .package = "DBI")
  con <- structure(list(), class = "mock")
  dossier <- tempfile("listing-cli-"); dir.create(dossier)
  on.exit(unlink(dossier, recursive = TRUE), add = TRUE)
  fichier <- file.path(dossier, "live.json")
  sortie <- capture.output(
    commande_publication_listing(c("listing", "--output", fichier), con = con))
  # The EXACT statement sequence of one listing: the two store probes alone (in
  # autocommit, outside the transaction), then the read transaction opening on
  # READ ONLY before any query inside it, the one registry read, and nothing else.
  # A probe inside the transaction before SET TRANSACTION would make the whole
  # transaction read-write in PostgreSQL, so this ordering is the contract.
  expect_identical(length(statements), 6L)
  expect_match(statements[[1L]], "^\\s*SELECT 1 FROM information_schema\\.columns")
  expect_match(statements[[2L]], "^\\s*SELECT 1 FROM information_schema\\.columns")
  expect_identical(statements[3:4], c("BEGIN", "SET TRANSACTION READ ONLY"))
  expect_match(statements[[5L]], "^SELECT resource_id AS ressource")
  expect_identical(statements[[6L]], "COMMIT")
  expect_false(any(grepl("^(INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|TRUNCATE)", statements)))
  expect_match(sortie[[1L]], "^listing=.* resources=2$")
  listing <- lire_listing_live_fichier(fichier)
  expect_identical(listing$ressource, c("a", "b"))
  expect_identical(listing$version, c("va", "vb"))
  expect_identical(version_live_ressource("b", listing), "vb")

  # ...and the shared transaction entry point is the only way a serving transaction
  # is opened: listing has no raw dbWithTransaction of its own.
  corps_listing <- paste(deparse(lister_registre_publication), collapse = "\n")
  expect_false(grepl("dbWithTransaction", corps_listing, fixed = TRUE))
  expect_true(grepl("with_publication_transaction\\(.*lecture_seule = TRUE", corps_listing))
  # The read-only declaration is the FIRST statement of the transaction, and a normal
  # (writing) transaction does not carry it.
  statements <- character()
  with_publication_transaction(con, lecture_seule = TRUE, DBI::dbExecute(con, "SELECT 1"))
  expect_identical(statements,
                   c("BEGIN", "SET TRANSACTION READ ONLY", "SELECT 1", "COMMIT"))
  statements <- character()
  with_publication_transaction(con, DBI::dbExecute(con, "SELECT 1"))
  expect_identical(statements, c("BEGIN", "SELECT 1", "COMMIT"))

  # The seam is the ONLY connection owner: it must be what listing goes through.
  expect_true(grepl("avec_session_service_publication\\(",
    paste(deparse(lister_registre_publication), collapse = "\n")))
  # An empty registry prints a listing the plan reader treats as "not adopted".
  local_mocked_bindings(dbGetQuery = function(conn, statement, params = NULL, ...) {
    if (grepl("information_schema.columns", statement, fixed = TRUE))
      return(data.frame(installed = 1L))
    data.frame(ressource = character(), forme = character(), version = character(),
               storage = character(), retired = logical())
  }, .package = "DBI")
  vide <- capture.output(
    commande_publication_listing(c("listing", "--output", fichier), con = con))
  expect_null(lire_listing_live_fichier(fichier))
})

test_that("plan stays offline: it never opens a connection and reads a listing FILE", {
  corps <- paste(deparse(commande_publication_plan), collapse = "\n")
  expect_false(grepl("dbConnect|DBI::|RPostgres|avec_session", corps))
  expect_identical(formals(commande_publication_plan)$live,
                   quote(Sys.getenv("LUSK_LIVE_LISTING", unset = "")))
})

test_that("a sortie without AEDAR files or manifest refuses the aedar resource with a typed reason", {
  builds <- function(...) data.frame(ressource = c(...), forme = rep("scalar", length(c(...))),
                                     version = "v", stringsAsFactors = FALSE)
  sans <- refus_aedar_adoption(builds("a"), list(a = list()))
  expect_identical(sans$motif, "aedar_canonique_absent")
  expect_false(sans$identique)
  expect_identical(sans$ressource, "aedar")
  expect_match(sans$parties, "aedar_canonique_absent", fixed = TRUE)

  avec <- data.frame(ressource = c("a", "aedar"), forme = c("scalar", "aedar"),
                     version = "v", stringsAsFactors = FALSE)
  sans_manifeste <- refus_aedar_adoption(avec, list(a = list(),
    aedar = list(contenu = list(comparison = NULL))))
  expect_identical(sans_manifeste$motif, "aedar_manifeste_absent")
  expect_match(sans_manifeste$parties, NOM_MANIFESTE_COMPARAISON_AEDAR, fixed = TRUE)

  expect_null(refus_aedar_adoption(avec, list(a = list(),
    aedar = list(contenu = list(comparison = list(groups = data.frame()))))))
})

test_that("adopter_ressources refuses a sortie lacking AEDAR before any connection or write", {
  for (cas in c("fichiers", "manifeste")) {
    builds <- if (cas == "fichiers")
      data.frame(ressource = "a", forme = "scalar", version = "v", stringsAsFactors = FALSE) else
      data.frame(ressource = c("a", "aedar"), forme = c("scalar", "aedar"), version = "v",
                 stringsAsFactors = FALSE)
    artefacts <- list(a = list(), aedar = list(contenu = list(comparison = NULL)))
    connecte <- FALSE
    local_mocked_bindings(
      splitter_sortie = function(...) builds,
      charger_artefacts_construits = function(...) artefacts,
      avec_session_service_publication = function(...) { connecte <<- TRUE; NULL },
      adopter_artefacts = function(...) { connecte <<- TRUE; NULL })
    err <- tryCatch(adopter_ressources("/sortie"), error = identity)
    expect_s3_class(err, "erreur_adoption")
    expect_identical(err$refus, if (cas == "fichiers") "aedar_canonique_absent" else
                                 "aedar_manifeste_absent", info = cas)
    expect_false(err$comparaisons$identique, info = cas)
    expect_false(connecte, info = cas)
  }
})

test_that("a real sortie directory without AEDAR canonical files locates nothing", {
  sortie <- tempfile("sortie-sans-aedar-"); dir.create(sortie)
  on.exit(unlink(sortie, recursive = TRUE), add = TRUE)
  withr::local_envvar(LUSK_AEDAR_CANONICAL_DIR = file.path(sortie, "nulle-part"))
  expect_null(localiser_aedar_sortie(sortie))
  expect_null(lire_projection_aedar_sortie(sortie))
})

# -- Operator flow: a clean listing FILE, and a plan that cannot be a false green
# -- on an empty or incomplete artefact store (#1205). ------------------------

test_that("listing --output writes exactly the JSON, whatever printed on stdout", {
  # renv prints its startup notice ("- The project is out-of-sync ...") on stdout
  # BEFORE any of our code runs, so every byte we write there is untrustworthy.
  # Reproduce the pollution while the registry is read and prove the file is clean.
  local_mocked_bindings(
    dbWithTransaction = function(conn, code, ...) force(code),
    dbExecute = function(conn, statement, ...) 0L,
    dbGetQuery = function(conn, statement, params = NULL, ...) {
      if (grepl("information_schema.columns", statement, fixed = TRUE))
        return(data.frame(installed = 1L))
      cat("- The project is out-of-sync -- use renv::status() for details.\n")
      data.frame(ressource = c("a", "b"), forme = "scalar",
                 version = c("va", "vb"), storage = c("legacy", "legacy"),
                 retired = c(FALSE, TRUE), stringsAsFactors = FALSE)
    }, .package = "DBI")
  con <- structure(list(), class = "mock")
  dossier <- tempfile("listing-"); dir.create(dossier)
  on.exit(unlink(dossier, recursive = TRUE), add = TRUE)
  fichier <- file.path(dossier, "live.json")

  sortie <- capture.output(
    commande_publication_listing(c("listing", "--output", fichier), con = con))

  # The notice WAS printed on stdout while the command ran...
  expect_true(any(grepl("^- The project is out-of-sync", sortie)))
  # ...yet no listing byte went there: the file is the only output of the JSON.
  expect_false(any(grepl("[", sortie, fixed = TRUE)))
  expect_match(sortie[[length(sortie)]], "^listing=.* resources=2$")
  octets <- readBin(fichier, "raw", n = file.size(fichier))
  expect_gt(length(octets), 0L)
  expect_false(identical(octets[seq_len(3L)], as.raw(c(0xef, 0xbb, 0xbf))))
  expect_identical(rawToChar(octets[1L]), "[")
  attendu <- paste0(texte_listing_publication(data.frame(
    ressource = c("a", "b"), version = c("va", "vb"), stringsAsFactors = FALSE)), "\n")
  expect_identical(rawToChar(octets), attendu)
  listing <- lire_listing_live_fichier(fichier)
  expect_identical(listing$ressource, c("a", "b"))
  expect_identical(listing$version, c("va", "vb"))
})

test_that("listing without --output refuses instead of writing an unclean stdout stream", {
  expect_error(commande_publication_listing("listing"), "--output")
  expect_error(executer_commande_publication("listing"), "--output")
})

test_that("the listing file is written atomically inside its own directory", {
  dossier <- tempfile("listing-atomique-"); dir.create(dossier)
  on.exit(unlink(dossier, recursive = TRUE), add = TRUE)
  cible <- file.path(dossier, "live.json")
  writeLines("stale", cible)

  ecrire_listing_live(data.frame(ressource = "a", version = "va",
                                 stringsAsFactors = FALSE), cible)

  expect_identical(lire_listing_live_fichier(cible)$version, "va")
  expect_setequal(setdiff(list.files(dossier, all.files = TRUE), c(".", "..")),
                  "live.json")
  # ONE atomic-write implementation (#1103): the temporary file is created in the
  # target's directory and renamed, never written in place.
  code <- paste(readLines(testthat::test_path("..", "..", "R", "publication_cli.R"),
                          warn = FALSE), collapse = "\n")
  expect_true(grepl("ecrire_atomique\\(", code))
})

test_that("plan refuses an empty artefact store instead of a false green", {
  root <- tempfile("plan-magasin-vide-"); dir.create(root)
  on.exit(unlink(root, recursive = TRUE), add = TRUE)
  expect_length(construites_depuis_magasin(root)$ressource, 0L)

  err <- tryCatch(refus_magasin_plan(construites_depuis_magasin(root)),
                  error = identity)
  expect_s3_class(err, "erreur_plan_publication")
  expect_identical(err$refus, "magasin_vide")

  # Operator path: the CLI refuses before reading any listing or registry.
  err <- tryCatch(commande_publication_plan(c("plan"), root = root, live = "",
    registre = list()), error = identity)
  expect_s3_class(err, "erreur_plan_publication")
  expect_identical(err$refus, "magasin_vide")
})

test_that("plan refuses a store missing a resource the sortie expects", {
  builds <- data.frame(ressource = "densite", forme = "scalar", version = "v1",
                       stringsAsFactors = FALSE)
  attendues <- data.frame(ressource = c("densite", "offre_tc"), forme = "scalar",
                          stringsAsFactors = FALSE)

  err <- tryCatch(refus_magasin_plan(builds, attendues), error = identity)
  expect_s3_class(err, "erreur_plan_publication")
  expect_identical(err$refus, "magasin_incomplet")
  expect_identical(err$inventaire$ressource, "offre_tc")
  expect_match(conditionMessage(err), "offre_tc", fixed = TRUE)

  # A store holding MORE than the sortie declares is not a false green: only a
  # MISSING expected resource refuses.
  expect_null(refus_magasin_plan(builds, attendues[1L, , drop = FALSE]))
})

test_that("the operator command exits non-zero on an empty artefact store", {
  root <- tempfile("plan-magasin-vide-"); dir.create(root)
  on.exit(unlink(root, recursive = TRUE), add = TRUE)
  withr::local_envvar(LUSK_ARTEFACTS = root, LUSK_SOURCES_LOCK = NA,
                      LUSK_LIVE_LISTING = NA)
  script <- testthat::test_path("..", "..", "scripts", "publication.R")

  sortie <- suppressWarnings(system2("Rscript", c(shQuote(script), "plan"),
                                     stdout = TRUE, stderr = TRUE))

  # The #1205 false green: this printed `changed=` / `blocked=no` and exited 0,
  # having planned zero resources. It now refuses, typed, before any lock read.
  expect_identical(attr(sortie, "status"), 1L)
  expect_true(any(grepl("magasin_vide", sortie, fixed = TRUE)))
  expect_false(any(grepl("^changed=", sortie)))
})

test_that("plan's expected inventory is the splitter's closed inventory", {
  sortie <- artefacts_fixture_sortie_scalaire()
  on.exit(unlink(sortie, recursive = TRUE), add = TRUE)
  digests <- lire_digests_source(file.path(sortie, NOM_DIGESTS))
  root <- tempfile("plan-sortie-")
  on.exit(unlink(root, recursive = TRUE), add = TRUE)
  builds <- splitter_sortie(sortie, root = root, digests = digests)

  attendues <- inventaire_attendu_sortie(sortie)

  expect_identical(attendues, attr(builds, "inventaire_attendu"))
  expect_identical(attendues$ressource, "densite")
})

test_that("the plan command compares the store against the sortie's inventory", {
  sortie <- artefacts_fixture_sortie_scalaire()
  on.exit(unlink(sortie, recursive = TRUE), add = TRUE)
  digests <- lire_digests_source(file.path(sortie, NOM_DIGESTS))
  root <- tempfile("plan-magasin-partiel-")
  on.exit(unlink(root, recursive = TRUE), add = TRUE)
  splitter_sortie(tempfile("sortie-"), root = root,
    projections = list(scalar = list(offre_tc =
      artefacts_fixture_scalar_projections()$offre_tc)),
    reference = artefacts_fixture_reference(), digests = artefacts_fixture_digests("bpe_offer"))

  # The store covers offre_tc but the sortie declares densite: fewer than the
  # sortie's expected inventory, so plan cannot plan every resource.
  err <- tryCatch(commande_publication_plan(c("plan", sortie), root = root, live = "",
    registre = digests), error = identity)
  expect_s3_class(err, "erreur_plan_publication")
  expect_identical(err$refus, "magasin_incomplet")
  expect_identical(err$inventaire$ressource, "densite")

  # The same sortie split into the store plans every resource: no over-refusal.
  complet <- tempfile("plan-magasin-complet-")
  on.exit(unlink(complet, recursive = TRUE), add = TRUE)
  splitter_sortie(sortie, root = complet, digests = digests)
  plan <- NULL
  capture.output(plan <- commande_publication_plan(c("plan", sortie), root = complet,
    live = "", registre = digests))
  expect_identical(as.character(plan$ressources$ressource), "densite")
})
