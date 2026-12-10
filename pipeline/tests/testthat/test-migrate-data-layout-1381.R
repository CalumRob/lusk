# migrate-data-layout-1381.ps1 exécuté de bout en bout contre une racine
# TEMPORAIRE via -RacineData (#1381 follow-up). Avec l'override, le script
# passe la même racine à set-data-acl.ps1 et EXERCE donc les étapes de verrou
# (retrait, moves, ré-application vérifiée, sonde BLOCKED) sur l'arbre jetable
# — jamais sur le vrai data/. Porté du harnais externe wave1/test-migration.ps1
# (19 cas) pendant le follow-up #1381. Windows uniquement.

lancer_migration <- function(racine, extra = character()) {
  script <- normalizePath(
    file.path(pkgload::pkg_path(), "..", "scripts",
              "migrate-data-layout-1381.ps1"),
    winslash = "/", mustWork = TRUE)
  sortie <- suppressWarnings(system2(
    "powershell",
    c("-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
      shQuote(script), "-RacineData", shQuote(racine), extra),
    stdout = TRUE, stderr = TRUE))
  statut <- attr(sortie, "status")
  if (is.null(statut)) statut <- 0L
  list(sortie = sortie, statut = statut)
}

retirer_verrou_temporaire <- function(racine) {
  script <- normalizePath(
    file.path(pkgload::pkg_path(), "..", "scripts", "set-data-acl.ps1"),
    winslash = "/", mustWork = TRUE)
  suppressWarnings(system2(
    "powershell",
    c("-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
      shQuote(script), "-RacineData", shQuote(racine), "-Remove"),
    stdout = FALSE, stderr = FALSE))
}

nouvelle_racine_migration <- function() {
  racine <- tempfile("mig-1381-")
  dir.create(file.path(racine, "raw"), recursive = TRUE)
  dir.create(file.path(racine, "processed"), recursive = TRUE)
  racine
}

test_that("la migration complète (moves + verrou + sonde BLOCKED) sur une racine temporaire, puis rejeu idempotent (#1381)", {
  skip_if_not(.Platform$OS.type == "windows", "Windows uniquement")
  skip_if_not(nzchar(Sys.which("powershell")), "powershell introuvable")

  racine <- nouvelle_racine_migration()
  on.exit({
    retirer_verrou_temporaire(racine)
    unlink(racine, recursive = TRUE)
  }, add = TRUE)

  raw <- file.path(racine, "raw")
  dir.create(file.path(raw, "extracted", "ocsge"), recursive = TRUE)
  dir.create(file.path(raw, ".digests"), recursive = TRUE)
  writeLines("AAA", file.path(raw, "extracted", "ocsge", "a.gpkg"))
  writeLines("H", file.path(raw, "extracted", ".cache-hidden"))
  writeLines("{}", file.path(raw, ".digests", "flux.json"))
  writeLines("{}", file.path(raw, "source-digests.json"))
  writeLines("keep", file.path(raw, "keep.txt"))

  resultat <- lancer_migration(racine)
  expect_identical(resultat$statut, 0L,
                   info = paste(resultat$sortie, collapse = "\n"))
  expect_true(any(grepl("PASS: BLOCKED", resultat$sortie, fixed = TRUE)))
  expect_true(any(grepl("Migration complete and verified", resultat$sortie,
                        fixed = TRUE)))
  expect_true(file.exists(file.path(racine, "extracted", "ocsge", "a.gpkg")))
  expect_true(file.exists(file.path(racine, "extracted", ".cache-hidden")))
  expect_false(dir.exists(file.path(raw, "extracted")))
  expect_true(file.exists(file.path(racine, ".digests-cache", "flux.json")))
  expect_true(file.exists(file.path(racine, ".digests-cache",
                                    "source-digests.json")))
  expect_false(dir.exists(file.path(raw, ".digests")))
  expect_true(file.exists(file.path(raw, "keep.txt")))
  expect_false(file.exists(file.path(raw, "__acl_probe_unlocked.txt")))
  # Sonde verrouillée laissée par l'étape 6 : suppression refusée sous verrou.
  sonde <- file.path(raw, "__acl_probe.txt")
  expect_true(file.exists(sonde))
  expect_false(suppressWarnings(file.remove(sonde)))

  # Rejeu : no-op idempotent (déverrouille, sonde, reverrouille, BLOCKED).
  rejeu <- lancer_migration(racine)
  expect_identical(rejeu$statut, 0L,
                   info = paste(rejeu$sortie, collapse = "\n"))
  expect_true(any(grepl("PASS: BLOCKED", rejeu$sortie, fixed = TRUE)))
  expect_true(file.exists(file.path(racine, "extracted", "ocsge", "a.gpkg")))
})

test_that("conflit de contenu : sortie 1, aucun écrasement, et le verrou EST ré-appliqué (#1381)", {
  skip_if_not(.Platform$OS.type == "windows", "Windows uniquement")
  skip_if_not(nzchar(Sys.which("powershell")), "powershell introuvable")

  racine <- nouvelle_racine_migration()
  on.exit({
    retirer_verrou_temporaire(racine)
    unlink(racine, recursive = TRUE)
  }, add = TRUE)

  raw <- file.path(racine, "raw")
  dir.create(file.path(raw, "extracted", "ocsge"), recursive = TRUE)
  dir.create(file.path(raw, "extracted", "sub"), recursive = TRUE)
  dir.create(file.path(racine, "extracted", "ocsge"), recursive = TRUE)
  writeLines("SRC", file.path(raw, "extracted", "ocsge", "a.gpkg"))
  writeLines("CCC", file.path(raw, "extracted", "sub", "c.gpkg"))
  writeLines("DST", file.path(racine, "extracted", "ocsge", "a.gpkg"))

  resultat <- lancer_migration(racine)
  expect_identical(resultat$statut, 1L,
                   info = paste(resultat$sortie, collapse = "\n"))
  expect_identical(readLines(file.path(racine, "extracted", "ocsge", "a.gpkg")),
                   "DST")
  expect_true(file.exists(file.path(racine, "extracted", "sub", "c.gpkg")))
  expect_true(file.exists(file.path(raw, "extracted", "ocsge", "a.gpkg")))
  expect_false(dir.exists(file.path(raw, "extracted", "sub")))
  # Même en échec, l'étape 5 a reverrouillé : la sonde BLOCKED l'atteste.
  expect_true(any(grepl("PASS: BLOCKED", resultat$sortie, fixed = TRUE)))
  sonde <- file.path(raw, "__acl_probe.txt")
  expect_true(file.exists(sonde))
  expect_false(suppressWarnings(file.remove(sonde)))
})

test_that("dry-run avec override : rien n'est touché, ni moves ni verrou (#1381)", {
  skip_if_not(.Platform$OS.type == "windows", "Windows uniquement")
  skip_if_not(nzchar(Sys.which("powershell")), "powershell introuvable")

  racine <- nouvelle_racine_migration()
  on.exit({
    retirer_verrou_temporaire(racine)
    unlink(racine, recursive = TRUE)
  }, add = TRUE)

  raw <- file.path(racine, "raw")
  dir.create(file.path(raw, "extracted"), recursive = TRUE)
  writeLines("X", file.path(raw, "extracted", "x.gpkg"))

  resultat <- lancer_migration(racine, extra = "-DryRun")
  expect_identical(resultat$statut, 0L,
                   info = paste(resultat$sortie, collapse = "\n"))
  expect_true(file.exists(file.path(raw, "extracted", "x.gpkg")))
  expect_false(dir.exists(file.path(racine, "extracted")))
  expect_false(file.exists(file.path(raw, "__acl_probe.txt")))
  expect_true(file.remove(file.path(raw, "extracted", "x.gpkg")))
})
