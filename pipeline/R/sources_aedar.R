# sources_aedar -------------------------------------------------------------------
# Le fragment de source AEDAR de la mobilité (issue #1363 PR1 ; Q-A4, décision
# owner 2026-12-14) : le spine d'adresses résidentielles `aedar_adresses`, lu
# par le brut `brut_offre_tc` (et, en PR4, par les bruts AEDAR). C'est une
# source DÉRIVÉE ÉPINGLÉE PAR OCTETS (précédent des épingles du raccordement) :
# le fichier vit dans le cache brut sous son nom enregistré, et son empreinte
# SHA-256 est vérifiée à la lecture dès que la constante est fixée
# (`AEDAR_ADRESSES_SHA256`, aedar_aggregates.R). La provenance du spine
# lui-même n'est pas documentée en amont : la ligne reprend la ligne de
# publication AEDAR (observation non connue, publication 2026-09-30, licence
# odbl — Q-A4), avec une note honnête sur l'origine inconnue. Le pin SHA-256
# exact est calculé sur le fichier réel du PC au temps de la preuve PR4 (il
# n'est pas inventé ici). Mode « manuel » : le spine est un pin, jamais un
# téléchargement de cron.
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
    "2026-09-30, licence odbl). Le pin SHA-256 est calculé sur le fichier réel ",
    "du PC à la preuve PR4 (aucune valeur inventée) ; une fois fixé, toute ",
    "divergence d'octets arrête la lecture. Mode manuel : jamais un cron."
  ),
  "manuel", "fichier", NA_character_
)

# verifier_contrat_mobilite_aedar_adresses ----------------------------------------
# Le contrat du fragment `aedar_adresses` : une ligne, le fichier enregistré du
# spine, vintage 2026-v1, licence odbl, mode manuel, dates cohérentes (la
# publication ne précède jamais une référence renseignée — la référence est NA
# car l'origine du spine est inconnue, Q-A4). Le pin SHA-256, quand il est
# fixé, est une empreinte hexadécimale complète.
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
  if ("sha256" %in% names(fragment) &&
      !is.na(fragment$sha256) &&
      !grepl("^[0-9a-f]{64}$", fragment$sha256)) {
    manquer("sha256", "une empreinte SHA-256 hexadécimale de 64 caractères")
  }
  invisible(TRUE)
}
