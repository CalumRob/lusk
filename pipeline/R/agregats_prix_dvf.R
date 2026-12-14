# agregats_prix_dvf -------------------------------------------------------------
# Le bloc DVF de l'ancien bundle habitat (issue #1424 S7 P2) : les transactions
# étendues à tous leurs territoires (`etendre_points`, fichier partagé), puis
# médianes poolées/annuelles brutes par territoire, jointes sur le squelette
# canonique. La cible `agregats_prix_dvf` (entrée `prix_dvf` de
# registre_agregats(), ressources_registre.R) via construire_agregats_prix_dvf.
# Les définitions de ressources v2 vivent dans ressources_prix_dvf.R.

# agreger_dvf_par_territoire --------------------------------------------------
# Le prix/m² par mutation (une ligne = une mutation après dédupe, #15), étendu
# à tous ses territoires, puis :
#   - la médiane POOLÉE (toutes années de la fenêtre confondues — le headline
#     classé) et son n (le nombre de mutations) ;
#   - une médiane par année de la fenêtre (la série d'évolution) et son n ;
#   - aucune suppression ici (#1361 PR3) : les médianes sont BRUTES, avec
#     leurs comptes — le masquage sous le seuil (n < 10) vit dans le Statut
#     de Cellule du builder prix (ressources_prix_dvf.R), jamais dans
#     l'agrégat ;
#   - un territoire sans transaction reçoit n = 0 (une absence est une
#     observation de zéro — jamais NA inventé), donc des valeurs NA.
agreger_dvf_par_territoire <- function(transactions, communes) {
  tx <- transactions %>%
    dplyr::mutate(prix_m2 = valeur_fonciere / surface_reelle_bati) %>%
    # le département vient du référentiel EPCI (évite la collision de noms dans
    # la jointure) — la colonne du reshape est dérivée du code commune
    dplyr::select(-departement)

  longs <- etendre_points(tx, communes, "code_commune")

  ns_annees <- longs %>%
    dplyr::count(territoire, annee)
  ns_pool <- longs %>%
    dplyr::count(territoire)
  med_annees <- longs %>%
    dplyr::group_by(territoire, annee) %>%
    dplyr::summarise(median = stats::median(prix_m2), .groups = "drop")
  med_pool <- longs %>%
    dplyr::group_by(territoire) %>%
    dplyr::summarise(median = stats::median(prix_m2), .groups = "drop")

  codes <- sort(unique(c(ns_pool$territoire, communes$code,
                         communes$epci, communes$departement, "53")))

  # le bloc poolé : la ligne « detail = NA »
  pool <- tibble::tibble(territoire = codes) %>%
    dplyr::left_join(ns_pool, by = "territoire") %>%
    dplyr::left_join(med_pool, by = "territoire") %>%
    dplyr::transmute(
      code = territoire,
      # un territoire sans transaction reçoit n = 0 (une absence est une
      # observation de zéro, jamais NA) — la médiane est alors absente
      prix_m2_n = dplyr::coalesce(n, 0L),
      prix_m2_median = median
    )

  # le bloc par année : une paire de colonnes par année de la fenêtre
  annees <- lapply(ANNEE_DVF, function(a) {
    tibble::tibble(territoire = codes) %>%
      dplyr::left_join(ns_annees[ns_annees$annee == a, ], by = "territoire") %>%
      dplyr::left_join(med_annees[med_annees$annee == a, ], by = "territoire") %>%
      dplyr::transmute(
        code = territoire,
        !!paste0("prix_m2_", a, "_n") := dplyr::coalesce(n, 0L),
        !!paste0("prix_m2_", a, "_median") := median
      )
  })

  # la jointure en chaîne des blocs par année sur le bloc poolé (pas de purrr)
  bloc <- pool
  for (a in annees) bloc <- dplyr::left_join(bloc, a, by = "code")
  bloc
}

# construire_agregats_prix_dvf ---------------------------------------------------
# Une ligne par territoire du squelette canonique fourni + les colonnes prix
# DVF (médiane poolée + par année, comptes) jointes par code. Issue #1424 S7 P2 :
# le référentiel des communes de l'extension vient des lignes `commune` du
# squelette canonique (code/epci/departement) — l'ancien bundle le prenait dans
# la table RP des communes, dont le squelette canonique est la projection
# canonique (mêmes codes, mêmes epci/departement depuis la base EPCI).
construire_agregats_prix_dvf <- function(transactions, squelette) {
  communes <- squelette[squelette$type == "commune", , drop = FALSE]
  dplyr::left_join(
    squelette,
    agreger_dvf_par_territoire(transactions, communes),
    by = "code"
  )
}
