# sources_aedar -------------------------------------------------------------------
# Le fragment de source AEDAR de la mobilité (issue #1363 PR1 ; Q-A4, décision
# owner 2026-12-14) : le spine d'adresses résidentielles `aedar_adresses`, lu
# par le brut `brut_offre_tc` (et, en PR4, par les bruts AEDAR). C'est une
# source DÉRIVÉE ÉPINGLÉE PAR OCTETS (précédent des épingles du raccordement) :
# le fichier vit dans le cache brut sous son nom enregistré, et son empreinte
# SHA-256 est portée par la colonne `sha256` de CETTE ligne (l'unique home du
# pin), figée à la construction du graphe par `faits_registre_brut()`
# (faits_registre_brut.R) puis vérifiée à la lecture par
# `verifier_pin_aedar_octets()` (aedar_aggregates.R), qui refuse toute
# divergence ou absence de pin. La
# provenance du spine lui-même n'est pas documentée en amont : la ligne
# reprend la ligne de publication AEDAR (observation non connue, publication
# 2026-09-30, licence odbl — Q-A4), avec une note honnête sur l'origine
# inconnue. Le pin a été calculé sur le fichier réel du PC
# (aedar-address-origins-2026v1.parquet, 34 122 684 octets). Mode « manuel » :
# le spine est un pin, jamais un téléchargement de cron.
MANIFEST_AEDAR_ADRESSES <- tibble::tribble(
  ~id, ~source, ~url, ~fichier, ~vintage, ~date_reference,
  ~date_publication, ~licence, ~note, ~mode, ~type, ~sha256,
  "aedar_adresses",
  paste0(
    "INSEE / AEDAR — spine des adresses résidentielles bretonnes ",
    "(address_id, code_insee, lon, lat), 2026-v1"
  ),
  NA_character_,
  "aedar-address-origins-2026v1.parquet",
  "2026-v1", NA_character_, "2026-09-30",
  "odbl",
  paste0(
    "Le spine d'adresses résidentielles AEDAR (aedar-address-origins-2026v1.",
    "parquet) : l'univers complet des adresses (address_id, code_insee, lon, ",
    "lat) du calcul Offre TC (dénominateur n_adresses) et des bruts AEDAR. ",
    "Source dérivée épinglée par octets (Q-A4, décision owner 2026-12-14) : ",
    "l'origine exacte du fichier n'est PAS documentée en amont — la ligne ",
    "reprend la publication AEDAR (observation non connue, publication ",
    "2026-09-30, licence odbl). Pin SHA-256 porté par la colonne sha256 de ",
    "cette ligne (fichier réel du PC : 34 122 684 octets) et vérifié à chaque ",
    "lecture : toute divergence d'octets arrête la lecture. Mode manuel : ",
    "jamais un cron."
  ),
  "manuel", "fichier",
  "9f41d38f5ab3e33ef6da40a33d752ed82e0f31e2f19903c2882094025486f71a"
)

# verifier_contrat_mobilite_aedar_adresses ----------------------------------------
# Le contrat du fragment `aedar_adresses` : une ligne, le fichier enregistré du
# spine, vintage 2026-v1, licence odbl, mode manuel, dates cohérentes (la
# publication ne précède jamais une référence renseignée — la référence est NA
# car l'origine du spine est inconnue, Q-A4). Le pin SHA-256 est REQUIS et
# doit être une empreinte hexadécimale complète (64 caractères) — pas de NA ni
# de format libre : verifier_pin_aedar_octets() / verifier_format_sha256()
# (le pin reçu en argument, figé par le graphe) refusent tout pin absent ou
# invalide.
# MANIFEST_AEDAR -------------------------------------------------------------------
# #1363 PR4 : les QUATRE agrégats territoriaux AEDAR (commune, epci,
# departement, region), sources DÉRIVÉES ÉPINGLÉES PAR OCTETS (même contrat
# que le spine `aedar_adresses` : le pin SHA-256 vit dans la colonne `sha256`
# de la ligne, figé par `faits_registre_brut()` et vérifié à la lecture par
# `construire_brut_aedar_agregats()`). Les six fichiers d'adresses et la
# documentation ne sont pas enregistrés en PR4 : les zonages sont des cohortes
# (décision owner round 2) et aucun brut ne lit ces fichiers. URL, fichiers et
# pin sha1 historiques restent dans `AEDAR_SOURCE_RESOURCES` (scripts hors
# graphe) ; les pins sha256 ci-dessous ont été calculés sur les fichiers réels
# du PC (commune 33 863 399 o, epci 4 461 684 o, departement 583 378 o,
# region 271 815 o). Mode « manuel » : jamais un téléchargement de cron.
MANIFEST_AEDAR <- tibble::tribble(
  ~id, ~source, ~url, ~fichier, ~vintage, ~date_reference,
  ~date_publication, ~licence, ~note, ~mode, ~type, ~sha256,
  "aedar_aggregate_commune",
  "INSEE / AEDAR — agrégats territoriaux commune, 2026-v1",
  "https://static.data.gouv.fr/resources/acces-aux-equipements-depuis-les-adresses-residentielles-bretagne/20260930-152133/aggregates-commune-53-2026v1.parquet",
  "aggregates-commune-53-2026v1.parquet",
  "2026-v1", NA_character_, "2026-09-30",
  "odbl",
  paste0(
    "Agrégat territorial AEDAR 2026-v1 au niveau commune (aggregates-commune-",
    "53-2026v1.parquet, 33 863 399 octets) : 235 TYPEQU × territoire, 312 ",
    "mesures par coordonnée. Source dérivée épinglée par octets : le pin ",
    "SHA-256 de cette ligne est vérifié à chaque lecture par le brut ",
    "brut_aedar_agregats ; toute divergence d'octets arrête la lecture. Mode ",
    "manuel : jamais un cron."
  ),
  "manuel", "fichier",
  "66333a73f126861bd5ba58c25b133b39ae6db35c8d901c5c5de7574d4368ef57",
  "aedar_aggregate_epci",
  "INSEE / AEDAR — agrégats territoriaux epci, 2026-v1",
  "https://static.data.gouv.fr/resources/acces-aux-equipements-depuis-les-adresses-residentielles-bretagne/20260930-152216/aggregates-epci-53-2026v1.parquet",
  "aggregates-epci-53-2026v1.parquet",
  "2026-v1", NA_character_, "2026-09-30",
  "odbl",
  paste0(
    "Agrégat territorial AEDAR 2026-v1 au niveau EPCI (aggregates-epci-53-",
    "2026v1.parquet, 4 461 684 octets) : 235 TYPEQU × territoire, 312 ",
    "mesures par coordonnée. Source dérivée épinglée par octets : le pin ",
    "SHA-256 de cette ligne est vérifié à chaque lecture par le brut ",
    "brut_aedar_agregats ; toute divergence d'octets arrête la lecture. Mode ",
    "manuel : jamais un cron."
  ),
  "manuel", "fichier",
  "c06b9ff3087bfb07f92abad52453a976ccbc7315adeec23cc7599b5c372ecb33",
  "aedar_aggregate_departement",
  "INSEE / AEDAR — agrégats territoriaux departement, 2026-v1",
  "https://static.data.gouv.fr/resources/acces-aux-equipements-depuis-les-adresses-residentielles-bretagne/20260930-152158/aggregates-departement-53-2026v1.parquet",
  "aggregates-departement-53-2026v1.parquet",
  "2026-v1", NA_character_, "2026-09-30",
  "odbl",
  paste0(
    "Agrégat territorial AEDAR 2026-v1 au niveau département (aggregates-",
    "departement-53-2026v1.parquet, 583 378 octets) : 235 TYPEQU × territoire, ",
    "312 mesures par coordonnée. Source dérivée épinglée par octets : le pin ",
    "SHA-256 de cette ligne est vérifié à chaque lecture par le brut ",
    "brut_aedar_agregats ; toute divergence d'octets arrête la lecture. Mode ",
    "manuel : jamais un cron."
  ),
  "manuel", "fichier",
  "cafbbcf7295d5909230b4ddc12c3bf16ded8a952d42f116475bb0c13183ce557",
  "aedar_aggregate_region",
  "INSEE / AEDAR — agrégats territoriaux region, 2026-v1",
  "https://static.data.gouv.fr/resources/acces-aux-equipements-depuis-les-adresses-residentielles-bretagne/20260930-152247/aggregates-region-53-2026v1.parquet",
  "aggregates-region-53-2026v1.parquet",
  "2026-v1", NA_character_, "2026-09-30",
  "odbl",
  paste0(
    "Agrégat territorial AEDAR 2026-v1 au niveau région (aggregates-region-",
    "53-2026v1.parquet, 271 815 octets) : 235 TYPEQU × territoire, 312 ",
    "mesures par coordonnée. Source dérivée épinglée par octets : le pin ",
    "SHA-256 de cette ligne est vérifié à chaque lecture par le brut ",
    "brut_aedar_agregats ; toute divergence d'octets arrête la lecture. Mode ",
    "manuel : jamais un cron."
  ),
  "manuel", "fichier",
  "86a8c67d01ca0a6eba4969f1a1f515e9deb200f4f7cfbef2e9026f18de3dc090"
)

# verifier_contrat_mobilite_aedar_agregats ----------------------------------------
# Le contrat du fragment `MANIFEST_AEDAR` : exactement les quatre agrégats
# territoriaux dans l'ordre des niveaux AEDAR, fichiers et URLs de
# `AEDAR_SOURCE_RESOURCES`, vintage 2026-v1, licence odbl, mode manuel,
# type fichier, observation inconnue (NA) et publication 2026-09-30 — et un
# pin SHA-256 hexadécimal de 64 caractères sur CHAQUE ligne (le pin voyage en
# argument du brut, figé par le graphe).
verifier_contrat_mobilite_aedar_agregats <- function(fragment) {
  manquer <- function(champ, detail) {
    stop(sprintf("Contrat Mobilité aedar_aggregate violé — %s : %s.",
                 champ, detail), call. = FALSE)
  }
  niveaux <- c("commune", "epci", "departement", "region")
  ids <- paste0("aedar_aggregate_", niveaux)
  if (!inherits(fragment, "tbl_df") || nrow(fragment) != length(ids)) {
    manquer("forme", "quatre sources attendues")
  }
  if (!identical(as.character(fragment$id), ids)) {
    manquer("id", paste0("ids attendus : ", paste(ids, collapse = ", ")))
  }
  fichiers <- paste0("aggregates-", niveaux, "-53-2026v1.parquet")
  if (!identical(as.character(fragment$fichier), fichiers)) {
    manquer("fichier", paste0("fichiers attendus : ",
                              paste(fichiers, collapse = ", ")))
  }
  agregats <- AEDAR_SOURCE_RESOURCES[AEDAR_SOURCE_RESOURCES$kind == "aggregate",
                                     , drop = FALSE]
  urls <- agregats$url[match(ids, paste0("aedar_aggregate_", agregats$level))]
  if (!identical(as.character(fragment$url), urls)) {
    manquer("url", "URLs de AEDAR_SOURCE_RESOURCES attendues")
  }
  if (any(fragment$vintage != "2026-v1")) {
    manquer("vintage", "vintage attendu : 2026-v1")
  }
  if (any(fragment$licence != "odbl")) {
    manquer("licence", "licence attendue : odbl")
  }
  if (any(fragment$mode != "manuel") || any(fragment$type != "fichier")) {
    manquer("mode/type", "mode 'manuel' et type 'fichier'")
  }
  if (!all(is.na(fragment$date_reference)) ||
      any(fragment$date_publication != "2026-09-30")) {
    manquer("dates", "observation inconnue (NA) et publication 2026-09-30")
  }
  if (!"sha256" %in% names(fragment) || length(fragment$sha256) != length(ids) ||
      anyNA(fragment$sha256) || any(!grepl("^[0-9a-f]{64}$", fragment$sha256))) {
    manquer("sha256", paste0("une empreinte SHA-256 requise, hexadécimale ",
                             "de 64 caractères, sur chaque ligne"))
  }
  invisible(TRUE)
}

verifier_contrat_mobilite_aedar_adresses <- function(fragment) {
  manquer <- function(champ, detail) {
    stop(sprintf("Contrat Mobilité aedar_adresses violé — %s : %s.",
                 champ, detail), call. = FALSE)
  }
  if (!inherits(fragment, "tbl_df") || nrow(fragment) != 1L) {
    manquer("forme", "une source")
  }
  if (fragment$id != "aedar_adresses") {
    manquer("id", "id attendu : aedar_adresses")
  }
  if (fragment$fichier != AEDAR_ADDRESS_ORIGIN_FILE) {
    manquer("fichier", paste0("fichier attendu : ", AEDAR_ADDRESS_ORIGIN_FILE))
  }
  if (fragment$vintage != "2026-v1") {
    manquer("vintage", "vintage attendu : 2026-v1")
  }
  if (fragment$licence != "odbl") {
    manquer("licence", "licence attendue : odbl")
  }
  if (fragment$mode != "manuel" || fragment$type != "fichier") {
    manquer("mode/type", "mode 'manuel' et type 'fichier'")
  }
  if (!is.na(fragment$date_reference) ||
      fragment$date_publication != "2026-09-30") {
    manquer("dates", "observation inconnue (NA) et publication 2026-09-30")
  }
  if (!"sha256" %in% names(fragment) || length(fragment$sha256) != 1L ||
      is.na(fragment$sha256) || !nzchar(fragment$sha256) ||
      !grepl("^[0-9a-f]{64}$", fragment$sha256)) {
    manquer("sha256", paste0("une empreinte SHA-256 requise, hexadécimale ",
                             "de 64 caractères"))
  }
  invisible(TRUE)
}
