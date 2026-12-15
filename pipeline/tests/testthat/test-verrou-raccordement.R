# test-verrou-raccordement --------------------------------------------------------
# Le VERROU « données réelles » du raccordement (issue #1363 PR3, design §4.2) :
# la moitié artefact de l'ancien verrou vit désormais sur l'AGRÉGAT
# `agregats_raccordement`, tranché depuis l'artefact national ÉPINGLÉ
# (enveloppe, matrice OD et population sous extdata). La moitié payload publié
# (Parquet Mobilité conservé) est supprimée avec son sujet.
#
# Le test n'a plus besoin du Parquet Mobilité : il construit l'agrégat par le
# VRAI builder `construire_agregats_raccordement` sur la sortie du VRAI lecteur
# canonique `construire_brut_raccordement` (les trois épingles du paquet) et un
# squelette synthétique de 1 268 territoires dont les codes sont ceux des
# courbes de l'artefact (1 202 communes, 61 EPCI, 4 départements, 1 région).
# Le verrou rejoue alors la couverture, la grille, la monotonie et les ancres
# dorées ANCRE_DOREE_* déplacées verbatim.

squelette_raccordement_epingle <- function(brut) {
  calcul <- brut$calculation
  communes <- sort(unique(as.character(calcul$commune_curves$code)))
  agregees <- calcul$aggregate_curves
  codes_de <- function(level) {
    sort(unique(as.character(agregees$group_code[
      as.character(agregees$level) == level])))
  }
  epcis <- codes_de("epci")
  departements <- codes_de("department")
  regions <- codes_de("region")
  dplyr::bind_rows(
    tibble::tibble(code = communes, type = "commune",
                   epci = NA_character_,
                   departement = substr(communes, 1L, 2L)),
    tibble::tibble(code = epcis, type = "epci",
                   epci = NA_character_, departement = NA_character_),
    tibble::tibble(code = departements, type = "departement",
                   epci = NA_character_, departement = departements),
    tibble::tibble(code = regions, type = "region",
                   epci = NA_character_, departement = NA_character_))
}

test_that("verrou raccordement : l'agrégat sur l'artefact épinglé passe couverture, domaines, grille et ancres", {
  brut <- construire_brut_raccordement()
  squelette <- squelette_raccordement_epingle(brut)
  expect_identical(nrow(squelette), 1268L)
  agregats <- construire_agregats_raccordement(brut, squelette)
  expect_invisible(verifier_raccordement_reel(agregats))

  # un compte de couverture cassé est refusé bruyamment (un zéro structurel
  # requalifié en origine routée)
  casse <- agregats
  casse$zero_structurel[which(casse$zero_structurel %in% TRUE)[1L]] <- FALSE
  expect_error(verifier_raccordement_reel(casse), "origines éligibles")
})
