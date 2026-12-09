# Lectures réseau et provenance (issue #1103, revue) -----------------------------
# Toute lecture réseau est couverte par un digest déclaré ou explicitement
# autorisée. Les couches WFS du fond de carte entrent dans la couverture et le
# gel ; les acquisitions AEDAR sont un périmètre séparé, autorisé avec raison.

test_that("toute lecture réseau est couverte ou autorisée", {
  racine <- normalizePath(testthat::test_path("..", ".."))
  sites <- auditer_appels_reseau(racine)
  expect_true(nrow(sites) > 0L)
  expect_equal(nrow(sites[!sites$autorise, , drop = FALSE]), 0L)
  expect_false(any(sites$autorise & !nzchar(sites$raison)))
  # Les trois couches WFS sont couvertes, pas seulement autorisées.
  geom <- sites[grepl("geometrie\\.R", sites$fichier) & sites$source != "", ]
  expect_true(nrow(geom) > 0L)
  expect_true(all(geom$couvert))
})

test_that("toute ressource AEDAR est content-pinnée par son registre", {
  # Aucune ressource ne peut être téléchargée sans empreinte déclarée : c'est
  # le gel propre à AEDAR, hors du lockfile des sept thèmes.
  src <- AEDAR_SOURCE_RESOURCES
  expect_true(is.data.frame(src) && nrow(src) > 0L)
  expect_false(anyNA(src$sha1))
  expect_true(all(grepl("^[0-9a-fA-F]{40}$", src$sha1)))
  expect_equal(length(unique(src$sha1)), nrow(src))
  meta <- AEDAR_TYPEQU_METADATA_RESOURCES
  expect_true(is.data.frame(meta) && nrow(meta) > 0L)
  expect_false(anyNA(meta$sha256))
  expect_true(all(grepl("^[0-9a-fA-F]{64}$", meta$sha256)))

  # Les deux fonctions d'acquisition VÉRIFIENT effectivement ces empreintes.
  racine <- normalizePath(testthat::test_path("..", ".."))
  code <- paste(readLines(file.path(racine, "R", "aedar_aggregates.R"), warn = FALSE),
                collapse = "\n")
  expect_true(grepl("verify_aedar_source_hash\\([^\\n]*resources\\$sha1", code))
  expect_true(grepl("verify_aedar_typequ_metadata_hash\\([^\\n]*resources\\$sha256", code))
  # La raison de l'allowlist nomme explicitement le content-pinning.
  sites <- auditer_appels_reseau(racine)
  aedar <- sites[grepl("aedar_aggregates\\.R", sites$fichier), ]
  expect_true(nrow(aedar) > 0L)
  expect_true(all(grepl("content-pinned", aedar$raison)))
})

test_that("la publication AEDAR garde le répertoire de release explicite", {
  # Le script de publication AEDAR est supprimé avec la publication v1 (#1354) :
  # le garde de release n'a plus de site à vérifier ici.
  skip("publish-aedar-aggregates.R est supprimé avec la publication v1 (#1354)")
})

test_that("l'audit réseau échoue sur une lecture non déclarée (preuve)", {
  d <- tempfile("audit-reseau-")
  dir.create(file.path(d, "R"), recursive = TRUE)
  writeLines(c("foo <- function() {", "  httr2::req_perform(httr2::request('https://x'))", "}"),
             file.path(d, "R", "new-read.R"))
  sites <- auditer_appels_reseau(d)
  expect_true(any(grepl("new-read\\.R", sites$fichier)))
  expect_error(verifier_structure_reseau(d), "undeclared network read")
})

test_that("a file whose only network call is httr2::request is audited", {
  d <- tempfile("audit-request-only-")
  dir.create(file.path(d, "R"), recursive = TRUE)
  on.exit(unlink(d, recursive = TRUE), add = TRUE)
  writeLines("f <- function() httr2::request('https://example.test')",
             file.path(d, "R", "request-only.R"))
  sites <- auditer_appels_reseau(d)
  expect_identical(nrow(sites), 1L)
  expect_false(sites$autorise[[1L]])
  expect_error(verifier_structure_reseau(d), "undeclared network read")
})

