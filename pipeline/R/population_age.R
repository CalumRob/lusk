# population_age ------------------------------------------------------------------
# Le pivot population par âge/sexe du RP (D3, issue #1424 S7 P1) et le contrat
# FIXE de la structure par âge ci-dessous. L'assembleur vit dans
# agregats_population.R ; le builder `ressource_structure_age`
# (ressources_population.R) lit ces mêmes vecteurs.

# Le contrat FIXE de la structure par âge (issue #390) -------------------------
# LA source de vérité des tranches et des sexes : le pivot des sources
# (pivoter_age) et le builder v2 `ressource_structure_age` lisent ces mêmes
# vecteurs. Les tranches attendues sont DÉCLARÉES, jamais dérivées de ce
# que la donnée porte — c'est exactement ce qui permet d'attraper une
# tranche entièrement absente (ses deux sexes manquants), qu'une attente
# dérivée laisserait passer sans un mot, publiant une pyramide avec un
# étage en moins.

# Les codes AGE de la source PRINC, dans l'ordre du contrat.
AGE_CODES_STRUCTURE <- c("Y_LT15", "Y15T24", "Y25T39", "Y40T54", "Y55T64",
                         "Y65T79", "Y_GE80")

# Les racines de colonnes de la table des territoires, tranche par tranche.
COLS_STRUCTURE_AGE <- c("age_lt15", "age_15_24", "age_25_39", "age_40_54",
                        "age_55_64", "age_65_79", "age_80_plus")

# Les deux sexes du contrat — jamais « _T » (le total se lit en sommant F + M).
SEXES_STRUCTURE_AGE <- c("F", "M")

# Les 14 colonnes par sexe (age_<tranche>_<sexe>), F d'abord puis M.
COLS_STRUCTURE_AGE_SEXE <- paste0(
  rep(COLS_STRUCTURE_AGE, times = length(SEXES_STRUCTURE_AGE)),
  "_",
  rep(SEXES_STRUCTURE_AGE, each = length(COLS_STRUCTURE_AGE))
)

# pivoter_age -----------------------------------------------------------------
# Population par sexe et âge (PRINC) : les 7 tranches exhaustives, déclinées
# par sexe (F / M). Issue #390 : la pyramide réelle a besoin des parts par
# sexe, donc on RETIENT F et M et on dérive les totaux (F + M) en couche 1.
# #1359 PR3 : l'agrégat Y_LT20 (sexe total _T) n'est plus extrait — il ne
# servait qu'au scalaire de rang v1 de structure_age (age_lt20 /
# population), supprimé avec le payload ; la pyramide v2 lit les 14
# couples âge×sexe et le rang devient une lecture d'app (décision
# owner #1359 Q3 : pas de ressource part_moins_20_ans).
pivoter_age <- function(long) {
  bandes_sexe <- long %>%
    dplyr::filter(
      GEO_OBJECT == "COM",
      SEX %in% SEXES_STRUCTURE_AGE, TIME_PERIOD == 2023, OBS_STATUS == "A",
      AGE %in% AGE_CODES_STRUCTURE
    ) %>%
    dplyr::select(GEO, SEX, AGE, OBS_VALUE) %>%
    tidyr::pivot_wider(id_cols = GEO, names_from = c(AGE, SEX),
                       values_from = OBS_VALUE)

  # La garde de complétude de la SOURCE (issue #390) : le pivot ne fabrique une
  # colonne que pour les couples (AGE, SEX) réellement OBSERVÉS *quelque part*.
  # Si la source réelle perd une tranche ou un sexe (fichier tronqué, code AGE
  # renommé d'un millésime à l'autre, statut OBS_STATUS != "A" sur une tranche
  # entière), la colonne manque tout simplement — et sans cette garde,
  # `dplyr::rename` plus bas échouerait avec un message d'outil illisible, ou
  # pire, un `any_of` complaisant laisserait passer une pyramide amputée. On
  # exige donc les 14 couples ATTENDUS (le contrat, pas l'observé) et on nomme
  # précisément ce qui manque.
  attendues <- paste0(
    rep(AGE_CODES_STRUCTURE, times = length(SEXES_STRUCTURE_AGE)),
    "_",
    rep(SEXES_STRUCTURE_AGE, each = length(AGE_CODES_STRUCTURE))
  )
  manquantes <- setdiff(attendues, names(bandes_sexe))
  if (length(manquantes) > 0) {
    stop("Source PRINC incomplète : la structure par âge attend ",
         length(attendues), " couples âge×sexe (",
         length(AGE_CODES_STRUCTURE), " tranches × ",
         length(SEXES_STRUCTURE_AGE), " sexes) ; manquent : ",
         paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }

  # Garde de complétude PAR COMMUNE (révision revue, issue #390) : la garde
  # ci-dessus ne voit que les colonnes manquantes GLOBALEMENT. Or le pivot
  # produit une colonne dès qu'UNE commune porte le couple — une commune qui
  # perd UNE paire (fichier localement troué, code AGE mal décodé pour ELLE
  # seule, statut non « A » sur sa seule ligne) voit sa cellule devenir NA,
  # tandis que la colonne persiste grâce aux autres communes. La pyramide de
  # CETTE commune se publierait alors à un étage troué, sans un mot. On exige
  # donc que CHAQUE GEO porte les 14 couples, sans aucune cellule NA, et on
  # nomme la (les) commune(s) estropiée(s).
  incompletes <- bandes_sexe %>%
    dplyr::filter(dplyr::if_any(dplyr::all_of(attendues), is.na)) %>%
    dplyr::pull(GEO)
  if (length(incompletes) > 0) {
    stop("Source PRINC incomplète : la structure par âge a des couples âge×sexe ",
         "manquants (cellule NA) pour ", length(incompletes), " commune(s) : ",
         paste(incompletes, collapse = ", "), ".", call. = FALSE)
  }

  # Y_LT15_F -> age_lt15_F, ... : le renommage dérive des MÊMES vecteurs du
  # contrat que la garde ci-dessus (une seule source de vérité, jamais deux
  # listes de 14 noms à garder synchrones à la main).
  renommage <- stats::setNames(
    paste0(
      rep(AGE_CODES_STRUCTURE, times = length(SEXES_STRUCTURE_AGE)), "_",
      rep(SEXES_STRUCTURE_AGE, each = length(AGE_CODES_STRUCTURE))
    ),
    COLS_STRUCTURE_AGE_SEXE
  )

  age <- bandes_sexe %>%
    dplyr::rename(dplyr::all_of(renommage))

  # totaux par tranche (F + M) : la somme F+M de chaque tranche, portée
  # par la couche 1 comme les autres comptes (la ressource v2
  # structure_age lit les colonnes par sexe et somme elle-même).
  for (i in seq_along(COLS_STRUCTURE_AGE)) {
    age[[COLS_STRUCTURE_AGE[i]]] <-
      age[[paste0(COLS_STRUCTURE_AGE[i], "_F")]] +
      age[[paste0(COLS_STRUCTURE_AGE[i], "_M")]]
  }

  age
}
