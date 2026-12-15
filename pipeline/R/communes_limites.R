# communes_limites ----------------------------------------------------------------
# Le référentiel géométrique Admin Express COG (issue #139 ; lecteur déplacé de
# normaliser_mobilite.R par #1363 PR1) : lire_communes_limites et le brut
# partagé `brut_communes_limites` consommé par les agrégats réseaux, surface
# routière et stationnement.

# lire_communes_limites ----------------------------------------------------------
# Le lecteur du référentiel géométrique : les limites communales Admin Express
# COG (WFS data.geopf.fr, le GeoJSON du cache) filtrées à la Bretagne — les
# communes voisines qui débordent de la bbox tombent. La géométrie est
# réparée (st_make_valid) pour l'intersection. Retourne les polygones en
# WGS84 (le crs du GeoJSON) — la projection EPSG:2154 est l'affaire du
# builder de réseaux (la consigne : projeter AVANT toute mesure).
#
# Garde #1100 : le WFS peut répondre HTTP 200 avec une FeatureCollection
# PARFAITEMENT VALIDE mais SANS feature (bbox lat,lon) — un téléchargement
# réussi ne prouve donc rien. On refuse ici, avant toute publication : une
# collection vide (comptée AVANT le filtre) ou vide APRÈS le filtre Bretagne.
# La règle est la MÊME que pour le fond de carte (verifier_couverture_bretagne)
# ; l'erreur nomme la source, l'URL et les comptes, comme publier_geometrie.
# La couverture des 4 départements n'est PAS exigée ici : ce lecteur sert aussi
# les fixtures ciblés sur un seul département de test-territoire-ocsge.R, qui
# sont des cas légitimes — seule la non-vacuité est un fait du contrat.
lire_communes_limites <- function(chemin) {
  limites <- sf::st_read(chemin, quiet = TRUE)
  brut_n <- nrow(limites)
  url <- MANIFEST_COMMUNES_LIMITES$url[[1]]
  if (brut_n == 0L) {
    stop(
      "Collection de géométrie VIDE pour 'communes_limites' : 0 feature ",
      "reçue du WFS — URL : ", url, ". Collection rejetée.",
      call. = FALSE
    )
  }
  requises <- c("code_insee", "code_insee_du_departement")
  manquantes <- setdiff(requises, names(limites))
  if (length(manquantes) > 0) {
    stop("Limites communales corrompues — colonne(s) requise(s) manquante(s) : ",
         paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }
  bretagne <- limites %>%
    dplyr::filter(as.character(code_insee_du_departement) %in% DEPT_BRETAGNE) %>%
    dplyr::select(code_insee, code_insee_du_departement)
  verifier_couverture_bretagne(
    bretagne$code_insee_du_departement,
    source = "communes_limites", url = url, brut_n = brut_n,
    departements_attendus = NULL
  )
  bretagne %>% sf::st_make_valid()
}

# construire_brut_communes_limites -----------------------------------------------
# Le brut relais partagé `brut_communes_limites` (issue #1363 PR1) : lit le
# GeoJSON Admin Express filtré Bretagne par le lecteur unique
# lire_communes_limites ; la fraîcheur vient de la cible `fichier_communes_limites`
# (déclarée en amont par le graphe).
construire_brut_communes_limites <- function(cache = "data/raw",
                                             fichier_communes_limites) {
  lire_communes_limites(fichier_communes_limites)
}
