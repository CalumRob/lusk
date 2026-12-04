# #1294 B: une empreinte canonique du résumé AEDAR, indépendante de la session R.

.base_summary_facts <- function() {
  data.frame(
    territory_type = "commune", territory_id = "22001",
    measure = c("walk5Diversity", "walk5Volume"),
    value = c(1.5, NA_real_),
    status = c("available", "unavailable"),
    n_typequ = c(235L, NA_integer_),
    n_addresses = c(10L, NA_integer_),
    n_observed = c(27777L, NA_integer_),
    coverage_status = c("covered", NA_character_),
    source_id = "aedar_bretagne", vintage = "2026-v1",
    source_url = "https://example.invalid/aedar",
    licence = "ODbL",
    attribution = "données AEDAR — licence ODbL",
    reference_date = NA_character_, publication_date = "2026-09-30",
    stringsAsFactors = FALSE)
}

test_that("même jeton quel que soit l'ordre des lignes et des colonnes", {
  df <- .base_summary_facts()
  inverse <- df[rev(seq_len(nrow(df))), rev(names(df)), drop = FALSE]
  expect_identical(empreinte_resume_canonique(df), empreinte_resume_canonique(inverse))
})

test_that("même jeton qu'il y ait une marque d'encodage UTF-8 ou non", {
  df <- .base_summary_facts()
  natif <- df
  natif$attribution <- enc2native(natif$attribution)
  natif$licence <- enc2native(natif$licence)
  utf8 <- df
  utf8$attribution <- enc2utf8(utf8$attribution)
  utf8$licence <- enc2utf8(utf8$licence)
  expect_identical(empreinte_resume_canonique(natif), empreinte_resume_canonique(utf8))
  expect_identical(empreinte_resume_canonique(df), empreinte_resume_canonique(utf8))
})

test_that("le jeton change si UNE valeur change", {
  df <- .base_summary_facts()
  reference <- empreinte_resume_canonique(df)
  modif_valeur <- df; modif_valeur$value[[1L]] <- 1.5000000000000002
  modif_statut <- df; modif_statut$status[[1L]] <- "unavailable"
  modif_na <- df; modif_na$value[[2L]] <- 0
  modif_prov <- df; modif_prov$attribution[[1L]] <- "autre"
  expect_false(identical(reference, empreinte_resume_canonique(modif_valeur)))
  expect_false(identical(reference, empreinte_resume_canonique(modif_statut)))
  expect_false(identical(reference, empreinte_resume_canonique(modif_na)))
  expect_false(identical(reference, empreinte_resume_canonique(modif_prov)))
})

test_that("jeton sha256 64 hex stable (deux appels identiques)", {
  df <- .base_summary_facts()
  tok <- empreinte_resume_canonique(df)
  expect_match(tok, "^[0-9a-f]{64}$")
  expect_identical(tok, empreinte_resume_canonique(df))
})
test_that("un facteur donne le même jeton qu'un caractère", {
  df <- .base_summary_facts()
  facteurs <- df
  # Niveaux dans un ordre qui n'est PAS l'ordre alphabétique : sans coercition
  # explicite des clés, `order()` trierait par niveau de facteur.
  facteurs$territory_type <- factor(facteurs$territory_type,
    levels = c("commune", "departement"))
  facteurs$territory_id <- factor(facteurs$territory_id, levels = c("22001", "29001"))
  facteurs$measure <- factor(facteurs$measure,
    levels = c("walk5Volume", "walk5Diversity"))
  expect_identical(empreinte_resume_canonique(df),
                   empreinte_resume_canonique(facteurs))
})
