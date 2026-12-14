# decliner_niveaux ------------------------------------------------
# La déclinaison communale → territoriale des COMPTES du thème Économie
# (#1360 PR3) : `decliner_aux_niveaux` est l'unique mécanique d'agrégation
# par niveau de la couche 1b v2 — la table communale (avec une colonne
# `commune`) est jointe à son EPCI / département (la base partagée
# lire_epci), puis déclinée aux QUATRE niveaux : la commune telle quelle,
# son EPCI (les communes membres, JAMAIS les sans-EPCI — les îles vivent
# commune / département / région), son département, la région. `mesures`
# nomme les colonnes SOMMÉES (`sum`, NA inclus : un membre manquant rend
# l'agrégat manquant, jamais une somme partielle — décision Q-E3).
# Les quatre `construire_agregats_*` (agregats_*.R, #1424 S7 P3) l'appliquent à
# chaque jeu de mesures ; `finaliser_agregats_territoires`
# (completer_communes_agregats.R) joint ensuite chaque bloc, séparément, sur le
# squelette canonique — plus de jointure bloc à bloc sur `code`. Les taux
# publiés sont des ratios de Composantes, jamais recalculés ici.
#
# #1360 PR3 : les versions « valeur » (`agreger_effectifs_territoires`,
# `agreger_chomage_territoires`, `agreger_eco_territoires` — taux calculés
# puis comptes jetés) et toute la machinerie d'Histoire LQ multi-niveaux
# (histoires_lq_niveau, construire_histoires_economie_payload,
# replier_top5_en_lecture) sont SUPPRIMÉES avec le payload v1 : les LQ et
# le top-5 sont une loi de lecture côté app (décision Q-E4), pas des faits
# du producteur.

# decliner_aux_niveaux ---------------------------------------------------------
# La mécanique partagée des comptes v2 : la table communale (avec une
# colonne `commune`) est jointe à son EPCI / département (la base partagée
# lire_epci), puis déclinée aux QUATRE niveaux — la commune telle quelle, son
# EPCI (les communes membres, JAMAIS les sans-EPCI), son département, la
# région. `mesures` nomme les colonnes SOMMÉES par niveau d'agrégat
# (effectifs + drapeau K, chômeurs + actifs, verts + établissements, postes
# A17 + total mappé). Une cellule NA reste NA dans la somme (un niveau dont
# une partie est inconnue est inconnu — jamais un total partiel inventé).
decliner_aux_niveaux <- function(table, base_epci, mesures) {
  ctx <- table %>%
    dplyr::left_join(base_epci[c("CODGEO", "EPCI", "DEP")],
                     by = c("commune" = "CODGEO"))

  dplyr::bind_rows(
    # commune : la valeur communale telle quelle
    ctx %>%
      dplyr::select(dplyr::all_of(c("commune", mesures))) %>%
      dplyr::rename(code = commune),
    # EPCI : la somme des communes membres — les sans-EPCI (les îles) n'y
    # entrent jamais (fix « Sans objet »)
    ctx %>%
      dplyr::filter(!is.na(EPCI)) %>%
      dplyr::group_by(code = EPCI) %>%
      dplyr::summarise(dplyr::across(dplyr::all_of(mesures), sum),
                       .groups = "drop"),
    # département : la somme des communes du département
    ctx %>%
      dplyr::group_by(code = DEP) %>%
      dplyr::summarise(dplyr::across(dplyr::all_of(mesures), sum),
                       .groups = "drop"),
    # région : la somme de toutes les communes
    ctx %>%
      dplyr::summarise(code = "53",
                       dplyr::across(dplyr::all_of(mesures), sum),
                       .groups = "drop")
  )
}

