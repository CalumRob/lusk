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
