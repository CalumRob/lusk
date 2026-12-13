# theme_habitat / manifeste / table des indicateurs / vintages -----------------
# Le descripteur du thème Habitat (issue #17) : la même forme de contrat que
# theme_demographie() — tout ce que la machinerie partagée doit savoir pour
# faire tourner Habitat sans jamais nommer le thème.

test_that("MANIFEST_HABITAT : les trois fragments + la base des EPCI partagée", {
  m <- MANIFEST_HABITAT

  # le manifeste du thème concatène les trois fragments (#14/#15/#16) et la
  # source « epci » partagée (le référentiel commune -> EPCI -> département)
  expect_setequal(m$id, c("epci", "logements", MANIFEST_HABITAT_DVF$id,
                          MANIFEST_HABITAT_DPE$id))
  # une ligne par source, jamais de doublon
  expect_equal(nrow(m), length(unique(m$id)))
  # la source epci réutilise l'id et l'URL du manifeste Démographie (le cache
  # idempotent évite le re-téléchargement)
  ligne_epci <- m[m$id == "epci", ]
  ref_epci <- MANIFEST_DEMOGRAPHIE[MANIFEST_DEMOGRAPHIE$id == "epci", ]
  expect_equal(ligne_epci$url, ref_epci$url)
  expect_equal(ligne_epci$fichier, ref_epci$fichier)
  # les types et modes des sources sont portés (fichier/api, cron/manuel)
  expect_true(all(m$type[m$id == "epci"] == "fichier"))
  expect_true(all(m$type[grepl("^dvf_", m$id)] == "fichier"))
  expect_true(all(m$type[grepl("^dpe_", m$id)] == "api"))
  expect_true(all(m$mode[grepl("^dvf_|^dpe_", m$id)] == "manuel"))
  expect_equal(m$mode[m$id == "logements"], "cron")
})

# #1361 PR3 : l'ancienne table INDICATEURS_HABITAT (clés, multiplicités,
# source de référence unique) est supprimée avec le payload v1. Ses faits
# vivent désormais dans le registre des ressources (ressources_registre.R) et les descripteurs
# v2 (sources par cellule, axes) — assertés dans
# test-ressources-habitat-v2.R ; les multiplicités y sont relues comme
# nombres de lignes par cible sur la grille dense.

test_that("theme_habitat : le descripteur v2 porte les pièces du graphe + le trait", {
  th <- theme_habitat()
  expect_named(th, c("theme", "manifest", "vintages", "construire_donnees",
                     "construire_territoires", "forme_commune_v2"))
  expect_equal(th$theme, "habitat")
  expect_identical(th$manifest, MANIFEST_HABITAT)
  expect_identical(th$vintages, vintages_habitat)
  expect_identical(th$construire_donnees, construire_donnees_habitat)
  expect_identical(th$construire_territoires, construire_territoires_habitat)
  # Le trait qui retire le target payload_habitat de grappe_theme (#1361 PR3).
  expect_true(isTRUE(th$forme_commune_v2))
  # Aucune pièce payload v1 ne subsiste dans le descripteur.
  expect_false(any(c("indicateurs", "apercu", "construire_indicateurs",
                     "construire_apercu", "scalaires", "directions",
                     "compute_histoires", "validations") %in% names(th)))
})

test_that("vintages_habitat : une ligne par source, dates de référence DVF", {
  v <- vintages_habitat()
  expect_equal(nrow(v), nrow(MANIFEST_HABITAT))
  expect_named(v, c("id", "source", "version", "licence",
                    "date_reference", "date_publication"))
  expect_true(all(v$licence == "lov2"))
  # le millésime de la fenêtre DVF porte ses deux dates (référence + livraison)
  expect_equal(v$date_reference[v$id == "dvf_2025_dep22"], "2025-12-31")
  expect_equal(v$date_publication[v$id == "dvf_2025_dep22"], "2026-05-18")
  expect_equal(v$version[v$id == "dvf_2021_dep56"], "2021")
  # RP : millésime annuel 2023
  expect_equal(v$date_reference[v$id == "logements"], "2023-01-01")
  expect_equal(v$date_publication[v$id == "logements"], "2026-06-30")
})

test_that("vintages_habitat : les DPE (base roulante) portent l'horloge du run sans pull (#408)", {
  v <- vintages_habitat()
  # base roulante : version = date du pull (écrite sur le cache au pull). Sans
  # pull (le cas des tests), l'horloge de publication est celle du RUN — la
  # règle des deux horloges (#408) interdit une ligne sans AUCUNE date ; la
  # référence reste NA, la sémantique roulante d'ADR-0009 intacte.
  for (id in MANIFEST_HABITAT_DPE$id) {
    # Issue #1114 : la version suit le format dérivé YYYY-MM ; l'horloge complète
    # reste dans date_publication (jamais un jour dans `version`).
    expect_equal(v$version[v$id == id], lire_lock()[[id]]$vintage, info = id)
    expect_equal(v$date_publication[v$id == id], lire_lock()[[id]]$acquired_at, info = id)
  }
})
