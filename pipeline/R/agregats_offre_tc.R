# agregats_offre_tc -------------------------------------------------------------
# Agrégat couche 1 v2 de l'offre TC (issue #1363 PR1) : les deux comptes
# communaux du calcul à 500 m — nombre d'adresses résidentielles du spine et
# nombre de ces adresses à moins de 500 m d'un arrêt GTFS — sommés par
# territoire du squelette canonique. Une commune sans adresse dans le spine
# (les deux îles) reste NA et ne contribue à aucun niveau (couverture
# couverte : décision owner #1362, §1.4).
construire_agregats_offre_tc <- function(brut_offre_tc, squelette) {
  if (!is.list(brut_offre_tc) ||
      !all(c("korrigo", "adresses_residentielles") %in% names(brut_offre_tc))) {
    stop("construire_agregats_offre_tc — le brut doit porter korrigo et ",
         "adresses_residentielles.", call. = FALSE)
  }
  communes <- calculer_part_proches_arret_communes(
    brut_offre_tc$korrigo, brut_offre_tc$adresses_residentielles) %>%
    dplyr::transmute(code = as.character(commune), n_adresses, n_proches)
  agreger_sur_squelette_mobilite(communes, squelette,
                                 c("n_adresses", "n_proches"))
}

# vintages_offre_tc -------------------------------------------------------------
# La table des vintages de l'offre TC (issue #1363 PR1) : les deux sources du
# brut — `korrigo` (arrêts GTFS) et le spine d'adresses `aedar_adresses` — sont
# projetées depuis le registre des sources (la ligne spine est l'épingle
# déclarée du spine, Q-A4 : origine inconnue, dates de la publication AEDAR).
vintages_offre_tc <- function(cache = "data/raw") {
  vintages_depuis_manifest(
    sources_pour(c(MANIFEST_KORRIGO$id, MANIFEST_AEDAR_ADRESSES$id)),
    cache = cache)
}
