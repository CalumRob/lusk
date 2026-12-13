# Verrou Mobilité e2e : le cache dérivé de `base_epci` après #1381 ----------------
# Depuis #1381, les extraits vivent À CÔTÉ du cache brut (`<racine>/extracted/`,
# jamais `<cache>/extracted/`) : `dossier_extrait_cache(cache)` =
# `file.path(dirname(cache), "extracted")`. Le verrou `verifier_mobilite_e2e_reel`
# recevait le cache par `dirname(dirname(base_epci))` — la forme d'avant #1381,
# quand l'xlsx extrait vivait sous `<cache>/extracted/`. Depuis le déplacement,
# il passait `<racine>` (`data`) comme cache et le seam cherchait la base INSEE
# épinglée dans `./extracted/EPCI_au_01-01-2025.xlsx` — introuvable.
# La dérivation passe désormais par UN helper (`cache_depuis_fichier_cache`),
# qui résout `<racine>/raw` aussi bien depuis le zip du cache que depuis
# l'xlsx extrait (l'argument réel du verrou : la cible `fichier_epci_extrait`).

test_that("cache_depuis_fichier_cache résout <racine>/raw depuis le zip et l'extrait", {
  racine <- tempfile("cache-layout-")
  raw <- file.path(racine, "raw")
  extrait <- file.path(racine, "extracted")
  dir.create(raw, recursive = TRUE)
  dir.create(extrait, recursive = TRUE)
  on.exit(unlink(racine, recursive = TRUE))
  zip_epci <- file.path(raw, "epci_au_01-01-2025.zip")
  base_epci <- file.path(extrait, "EPCI_au_01-01-2025.xlsx")
  writeLines("zip épinglé", zip_epci)
  writeLines("base extraite", base_epci)

  chemin_egal <- function(a, b) {
    expect_identical(
      normalizePath(a, winslash = "/", mustWork = FALSE),
      normalizePath(b, winslash = "/", mustWork = FALSE)
    )
  }
  # un fichier DU cache : son répertoire EST le cache
  chemin_egal(cache_depuis_fichier_cache(zip_epci), raw)
  # le fichier EXTRAIT (l'argument réel du verrou) : le cache est son voisin brut
  chemin_egal(cache_depuis_fichier_cache(base_epci), raw)
  # aller-retour du seam : depuis le cache résolu, `dossier_extrait_cache`
  # retrouve le dossier qui porte la base épinglée
  chemin_egal(
    dossier_extrait_cache(cache_depuis_fichier_cache(base_epci)), extrait
  )
  expect_true(file.exists(file.path(
    dossier_extrait_cache(cache_depuis_fichier_cache(base_epci)),
    "EPCI_au_01-01-2025.xlsx"
  )))
})

test_that("verifier_mobilite_e2e_reel dérive le cache via l'helper unique (#1381)", {
  corps <- paste(
    deparse(body(verifier_mobilite_e2e_reel), width.cutoff = 500L),
    collapse = " "
  )
  corps <- gsub("\\s+", " ", corps)
  expect_true(grepl(
    "reference_territoires_canonique_du_cache(cache_depuis_fichier_cache(base_epci))",
    corps, fixed = TRUE
  ))
  expect_false(grepl("dirname(dirname(base_epci))", corps, fixed = TRUE))
})

test_that("les lecteurs de zip du cache dérivent le cache via le même helper", {
  corps_ouvrages <- c(
    paste(deparse(body(construire_mappe_cog_bretagne),
                  width.cutoff = 500L), collapse = " "),
    paste(deparse(body(lire_voitures_communes),
                  width.cutoff = 500L), collapse = " ")
  )
  for (corps in corps_ouvrages) {
    expect_true(grepl(
      "dossier_extrait_cache(cache_depuis_fichier_cache(",
      gsub("\\s+", " ", corps), fixed = TRUE
    ))
  }
})
