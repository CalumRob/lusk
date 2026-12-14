# etendre_points ----------------------------------------------------------------
# La pièce partagée point-par-territoire (issue #1424 S7 P2, ex `theme_habitat.R`) :
# UNE implémentation, deux consommateurs (les agrégats prix DVF et DPE) — elle
# vit dans son propre fichier pour ne pas appartenir à l'un plutôt qu'à l'autre.
# Le référentiel des communes vient du squelette canonique (ses lignes
# `commune` portent code/epci/departement) : chaque agrégat de points le passe
# ainsi filtré à `etendre_points`.
# L'astuce du point-par-territoire (spec #12) : chaque ligne point (transaction
# DVF, DPE) est étendue en UNE ligne par territoire auquel elle appartient —
# sa commune, son EPCI, son département et la région — via le référentiel des
# communes (celui du squelette). Une ligne dont la commune est inconnue du
# référentiel (hors Bretagne, ou commune non couverte) tombe — la garde du
# schéma, comme la jointure EPCI côté Démographie.
#
# Issue #1410 : le filtre « sans EPCI » ne vaut que pour la BRANCHE EPCI.
# Une commune connue sans EPCI (les trois îles bretonnes — la base INSEE les
# code « ZZZZZZZZZ », normalisé en NA par lire_epci) garde ses lignes
# commune / département / région et ne produit AUCUNE ligne EPCI — jamais
# d'EPCI fantôme, jamais de groupe NA. Filtrer sur `epci` avant le pivot
# (l'ancien geste) jetait ces points à TOUS les niveaux, commune comprise.
# La commune inconnue se reconnaît, elle, à son `departement` NA après la
# jointure (toute commune du référentiel breton porte un département) : ce
# filtre-là — et lui seul — fait tomber la ligne, garde du schéma conservée.
etendre_points <- function(points, communes, colonne_commune) {
  liens <- communes %>%
    dplyr::transmute(
      !!colonne_commune := as.character(code),
      epci = as.character(epci),
      departement = as.character(departement),
      region = "53"
    )
  joints <- points %>%
    dplyr::left_join(liens, by = colonne_commune) %>%
    dplyr::filter(!is.na(departement))

  # Les niveaux qui existent pour TOUTE commune connue : commune,
  # département, région — inconditionnels.
  sans_epci <- joints %>%
    dplyr::select(-epci) %>%
    tidyr::pivot_longer(
      cols = dplyr::all_of(c(colonne_commune, "departement", "region")),
      names_to = "niveau",
      values_to = "territoire"
    )

  # La branche EPCI, seulement sur les lignes qui portent un EPCI : une
  # commune sans EPCI y contribue simplement par zéro ligne.
  epci <- joints %>%
    dplyr::filter(!is.na(epci)) %>%
    dplyr::select(-dplyr::all_of(c(colonne_commune, "departement", "region"))) %>%
    tidyr::pivot_longer(
      cols = "epci",
      names_to = "niveau",
      values_to = "territoire"
    )

  dplyr::bind_rows(sans_epci, epci) %>%
    dplyr::select(-niveau)
}
