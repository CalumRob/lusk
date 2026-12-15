# agregats_mobilite_territoires --------------------------------------------------
# Helpers partagés des agrégats couche 1 de la mobilité (#1363 PR1) : la somme
# par niveau de territoire du squelette canonique, avec la loi de couverture
# déclarée par l'agrégat :
#   - couverte (défaut) : les valeurs NA (commune absente de la source) ne
#     contribuent pas ; un groupe sans aucune valeur observée porte NA (jamais
#     un zéro inventé) ;
#   - poison : une valeur NA dans un membre rend le groupe NA (B316, M-D6).
# Les lignes COMMUNES du squelette fixent l'appartenance epci/département et
# l'univers : une commune absente de `donnees` porte NA sur ses colonnes ; les
# îles sans EPCI n'agrègent à aucun niveau EPCI ; la région est « 53 ».
# `sommer_niveaux_territoires` (agregats_enaf.R) n'est pas réutilisé ici : sa
# somme propage NA (sémantique tous-membres), alors que la mobilité a DEUX
# lois déclarées par agrégat — couvert (les NA ne contribuent pas) et poison
# B316 (un NA membre rend le groupe NA) — plus le filtre des îles hors EPCI et
# la jointure finale sur toute la table du squelette (pas seulement les
# communes présentes).
agreger_sur_squelette_mobilite <- function(donnees, squelette, colonnes,
                                           poison = character(0)) {
  manquer <- function(detail) {
    stop("Agrégat mobilité — ", detail, ".", call. = FALSE)
  }
  if (!is.data.frame(donnees) || !"code" %in% names(donnees)) {
    manquer("la table communale doit porter code")
  }
  manquantes <- setdiff(colonnes, names(donnees))
  if (length(manquantes)) {
    manquer(paste0("colonne(s) manquante(s) : ",
                   paste(manquantes, collapse = ", ")))
  }
  if (!is.data.frame(squelette) ||
      !all(c("code", "type", "epci", "departement") %in% names(squelette))) {
    manquer("le squelette doit porter code, type, epci et departement")
  }
  if (anyDuplicated(donnees$code)) manquer("code dupliqué dans la table communale")
  if (!all(poison %in% colonnes)) manquer("colonne poison hors des colonnes")

  ref <- squelette[squelette$type == "commune",
                   c("code", "epci", "departement"), drop = FALSE] %>%
    dplyr::mutate(code = as.character(code),
                  epci = as.character(epci),
                  departement = as.character(departement))
  donnees <- donnees %>%
    dplyr::mutate(code = as.character(code)) %>%
    dplyr::select(dplyr::all_of(c("code", colonnes)))
  ctx <- dplyr::left_join(ref, donnees, by = "code")

  resumer <- function(x, colonne) {
    if (colonne %in% poison) {
      if (anyNA(x)) NA_real_ else sum(x)
    } else if (all(is.na(x))) {
      NA_real_
    } else {
      sum(x, na.rm = TRUE)
    }
  }
  regrouper <- function(df, par = NULL) {
    if (!is.null(par)) {
      df <- df[!is.na(df[[par]]), , drop = FALSE]
      df <- dplyr::group_by(df, code = .data[[par]])
    }
    df %>% dplyr::summarise(
      dplyr::across(dplyr::all_of(colonnes),
                    ~ resumer(.x, dplyr::cur_column())),
      .groups = "drop")
  }
  mesures <- dplyr::bind_rows(
    ctx[c("code", colonnes)],
    regrouper(ctx, "epci"),
    regrouper(ctx, "departement"),
    regrouper(ctx) %>% dplyr::mutate(code = "53", .before = 1)
  ) %>%
    dplyr::select(dplyr::all_of(c("code", colonnes)))
  dplyr::left_join(squelette, mesures, by = "code")
}

# joindre_population_mobilite ---------------------------------------------------
# Les dénominateurs /1 000 de la mobilité v2 (Q-M9, décision owner 2026-12-14) :
# la population RP 2023 canonique, celle de la ressource `population` — lue
# depuis l'agrégat population partagé (`agregats_population`), jamais une
# seconde lecture du fichier RP. Le rattachement par code porte tous les
# niveaux du squelette (la table population est déjà sur le squelette).
joindre_population_mobilite <- function(table, population) {
  if (!is.data.frame(population) ||
      !all(c("code", "population") %in% names(population))) {
    stop("Agrégat mobilité — la table de population doit porter code et population.",
         call. = FALSE)
  }
  if (anyDuplicated(population$code)) {
    stop("Agrégat mobilité — code dupliqué dans la table de population.",
         call. = FALSE)
  }
  population <- population %>%
    dplyr::mutate(code = as.character(code)) %>%
    dplyr::select(code, population)
  sortie <- dplyr::left_join(table, population, by = "code")
  invalides <- is.na(sortie$population) | !is.finite(sortie$population) |
    sortie$population <= 0
  if (any(invalides)) {
    stop("Agrégat mobilité — population canonique absente ou non positive ",
         "pour : ", paste(utils::head(sortie$code[invalides], 10L),
                          collapse = ", "), ".", call. = FALSE)
  }
  sortie
}
