# sources_attributions ---------------------------------------------------------
# LA table approuvée des attributions et pages publiques par source v2 (#1514) :
# une seule implémentation, couvrant les ids du registre (`sources_registre()`),
# les quatre sources hors registre et les deux sources propres à la référence
# territoriale. Chaque source porte une attribution non vide et l'URL publique
# de sa page de jeu (`https://`, jamais l'URL de téléchargement du manifeste).
# Décision owner (2026-12-16) : une seule table, une seule implémentation —
# `sources_depuis_vintages()` et la référence v2 la lisent, jamais une seconde
# liste dans un producteur.
# Décision owner (2026-12-17) : la table vit dans le CSV unique
# `inst/extdata/sources_attributions.csv` — le pipeline R et les cartes Python
# (`pipeline/maps/production/inspection_plate.py`) lisent ce même fichier.

SOURCES_ATTRIBUTIONS_FICHIER <- "sources_attributions.csv"

# chemin_sources_attributions(chemin = NULL) ------------------------------------
# Résout le CSV partagé : chemin explicite, puis ressource du package (lue à
# l'appel, jamais au chargement), puis le chemin source du dépôt.
chemin_sources_attributions <- function(chemin = NULL) {
  if (!is.null(chemin)) return(chemin)
  chemin_paquet <- system.file("extdata", SOURCES_ATTRIBUTIONS_FICHIER,
                               package = "lusk")
  if (!nzchar(chemin_paquet) || !file.exists(chemin_paquet)) {
    chemin_paquet <- file.path("inst", "extdata", SOURCES_ATTRIBUTIONS_FICHIER)
  }
  chemin_paquet
}

# lire_sources_attributions(chemin = NULL) --------------------------------------
# Lecture unique du CSV partagé (UTF-8) : les chaînes sont conservées telles
# quelles, dans l'ordre du fichier.
lire_sources_attributions <- function(chemin = NULL) {
  chemin <- chemin_sources_attributions(chemin)
  if (!file.exists(chemin)) {
    stop("Table des attributions des sources introuvable : ", chemin, ".",
         call. = FALSE)
  }
  table <- readr::read_csv(
    chemin,
    col_types = readr::cols(.default = readr::col_character()),
    locale = readr::locale(encoding = "UTF-8"),
    trim_ws = FALSE,
    na = character(),
    show_col_types = FALSE,
    progress = FALSE
  )
  attendus <- c("source_id", "attribution", "url")
  manquants <- setdiff(attendus, names(table))
  if (length(manquants) > 0L) {
    stop("Table des attributions des sources invalide : colonne(s) absente(s) : ",
         paste(manquants, collapse = ", "), ".", call. = FALSE)
  }
  table[, attendus, drop = FALSE]
}

# sources_attributions(ids = NULL) -----------------------------------------------
# Rend la table entière (ids NULL) ou le sous-ensemble exact, dans l'ordre de
# `ids`. Un id absent est un refus bruyant : une source sans attribution
# approuvée ne se projette jamais dans un descripteur. Le contrat de la table
# elle-même (id unique, attribution non vide, URL https) est rejoué à l'appel.
sources_attributions <- function(ids = NULL) {
  table <- lire_sources_attributions()
  if (anyDuplicated(table$source_id)) {
    stop("sources_attributions : id(s) en double dans la table : ",
         paste(unique(table$source_id[duplicated(table$source_id)]),
               collapse = ", "), call. = FALSE)
  }
  if (anyNA(table$attribution) || any(!nzchar(table$attribution)) ||
      anyNA(table$url) || any(!grepl("^https://", table$url))) {
    stop("sources_attributions : attribution non vide et url https:// ",
         "requises pour chaque source", call. = FALSE)
  }
  if (is.null(ids)) return(table)
  ids <- as.character(ids)
  i <- match(ids, table$source_id)
  if (anyNA(i)) {
    stop("sources_attributions : source(s) sans attribution approuvée : ",
         paste(unique(ids[is.na(i)]), collapse = ", "), call. = FALSE)
  }
  table[i, , drop = FALSE]
}
