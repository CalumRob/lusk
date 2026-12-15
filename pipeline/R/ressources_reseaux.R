# ressources_reseaux -------------------------------------------------------------
# Les définitions de ressources v2 `reseaux` et `reseaux_par_habitant`
# (#1363 PR2, ADR-0053/ADR-0054) : la couche 2 tranche l'agrégat des longueurs
# t/b/c (`agregats_reseaux`, construire_agregats_reseaux) en Cellules de
# Forme commune — ni recalcul, ni seconde copie d'un fait, ni comparaison.
# Contrat d'entrée uniforme aux builders : agregats, jeu_reference, vintages ;
# sortie list(cellules, descripteur) ; écriture par l'écrivain unique
# ecrire_forme_commune().
#
# Décisions #1363 (Q-M8, Q-M9, M-D2) : `reseaux` est valeur km par mode
# (t / b / c), chaque mode portant SON jeu de sources fidèle — {osm_reseaux,
# communes_limites} pour t/c, {amenagements_cyclables, cog_passage,
# communes_limites} pour b (l'aire de garde du builder b joint limites).
# `reseaux_par_habitant` est composable km / 1 000 hab. : numérateur = la
# longueur, dénominateur = la population RP 2023 canonique de l'agrégat
# (`population`, Q-M9 — la source `serie_historique` est déclarée, jamais le
# hub `stationnement-velo`). Les taux sont des ratios de Composantes, jamais
# des rates pré-calculés ; statut_part partagé (dénominateur nul ou absent =>
# not_available sans nombres). Dérivation auditée : les longueurs sont
# recalculées depuis les segments de réseau (OSM/Géovélo), plus fins que le
# territoire — `repool` grain `reseaux_segments` à tous les niveaux calculés,
# commune comprise (Q-M8) ; les zonages restent not_available sans
# déclaration (loi A).

GRAIN_RESEAUX_SEGMENTS <- "reseaux_segments"

# Les jeux de sources par clé (mode) : la table `sources` est l'union des
# ids, `source_sets` les ensembles dédupliqués (jeux_distincts) et `jeu` les
# index alignés sur le produit clé-major × cible de l'ordre du jeu.
jeux_sources_par_cle <- function(ids_par_cle, n, vintages) {
  ids <- unique(unlist(ids_par_cle, use.names = FALSE))
  sources <- sources_depuis_vintages(ids, vintages)
  ensembles <- lapply(ids_par_cle, function(ids_cle) {
    rep(list(index_sources(ids_cle, sources)), n)
  })
  jeux <- jeux_distincts(unlist(ensembles, recursive = FALSE))
  list(sources = sources, jeux = jeux)
}

# Les jeux des modes de réseaux (t/c OSM + limites ; b Géovélo + COG +
# limites) et, pour le taux, la série historique RP 2023 (dénominateur Q-M9).
sources_modes_reseaux <- function(par_habitant) {
  tc <- c("osm_reseaux", "communes_limites")
  b <- c("amenagements_cyclables", "cog_passage", "communes_limites")
  if (par_habitant) {
    tc <- c(tc, "serie_historique")
    b <- c(b, "serie_historique")
  }
  list(t = tc, b = b, c = tc)
}

ressource_reseaux <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  cles <- c("t", "b", "c")
  colonnes <- paste0("longueur_", cles)
  colonnes_requises(agregats, colonnes, "reseaux")
  ordre <- jeu_reference$ordre_cibles
  n <- length(ordre)
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  ids_par_cle <- sources_modes_reseaux(par_habitant = FALSE)
  sources_jeux <- jeux_sources_par_cle(ids_par_cle[cles], n, vintages)
  blocs <- Map(function(i, cle, colonne) {
    bloc_valeur_programmes(
      jeu_reference, statut_valeur(lignes[[colonne]]),
      sources_jeux$jeux$jeu[((i - 1L) * n) + seq_len(n)],
      axes = list(mode = cle))
  }, seq_along(cles), cles, colonnes)
  list(
    cellules = do.call(rbind, blocs),
    descripteur = descripteur_ressource(
      "reseaux", "km", FALSE,
      list(list(name = "mode", keys = cles)), jeu_reference,
      sources_jeux$sources, sources_jeux$jeux$source_sets,
      derivation_repool(
        niveaux_calcules_agregats(agregats, jeu_reference),
        GRAIN_RESEAUX_SEGMENTS))
  )
}

ressource_reseaux_par_habitant <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  cles <- c("t", "b", "c")
  colonnes <- paste0("longueur_", cles)
  colonnes_requises(agregats, c(colonnes, "population"),
                    "reseaux_par_habitant")
  ordre <- jeu_reference$ordre_cibles
  n <- length(ordre)
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  ids_par_cle <- sources_modes_reseaux(par_habitant = TRUE)
  sources_jeux <- jeux_sources_par_cle(ids_par_cle[cles], n, vintages)
  blocs <- Map(function(i, cle, colonne) {
    bloc <- cellules_part(
      jeu_reference,
      statut_part(lignes[[colonne]], lignes$population),
      axe = "mode", cle = cle)
    bloc$jeu <- sources_jeux$jeux$jeu[((i - 1L) * n) + seq_len(n)]
    bloc
  }, seq_along(cles), cles, colonnes)
  list(
    cellules = do.call(rbind, blocs),
    descripteur = descripteur_ressource(
      "reseaux_par_habitant", "km / 1 000 hab.", TRUE,
      list(list(name = "mode", keys = cles)), jeu_reference,
      sources_jeux$sources, sources_jeux$jeux$source_sets,
      derivation_repool(
        niveaux_calcules_agregats(agregats, jeu_reference),
        GRAIN_RESEAUX_SEGMENTS))
  )
}
