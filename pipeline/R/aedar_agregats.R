# aedar_agregats -----------------------------------------------------------------
# #1363 PR4 : la chaîne couche 1 de l'AEDAR v2 (admin seulement ; les zonages
# sont des cohortes, décision owner round 2) — le brut des quatre agrégats
# territoriaux épinglés par SHA-256, l'agrégat `agregats_aedar` sur le
# squelette canonique et la table des vintages du sujet. Les fonctions
# historiques du producteur AEDAR (validation, projections, presets) restent
# dans aedar_aggregates.R jusqu'à la retraite PR5.

# vintages_aedar -----------------------------------------------------------------
# La table des vintages du sujet AEDAR : les quatre agrégats territoriaux
# enregistrés dans MANIFEST_AEDAR, projetés depuis le registre des sources.
vintages_aedar <- function(cache = "data/raw") {
  vintages_depuis_manifest(
    sources_pour(as.character(MANIFEST_AEDAR$id)), cache = cache)
}

# construire_brut_aedar_agregats --------------------------------------------------
# Le brut v2 `brut_aedar_agregats` (#1363 PR4) : les QUATRE agrégats
# territoriaux AEDAR épinglés par SHA-256. Les chemins résolus et les pins
# arrivent en ARGUMENTS (faits du registre figés par le graphe,
# `faits_registre_brut()`, issue #1462) — le builder ne lit jamais
# `sources_pour()` ni un fragment MANIFEST. Chaque fichier est vérifié par
# `verifier_format_sha256()` + `verifier_empreinte_fichier()` (pin absent,
# mal formé, fichier absent ou octets divergents refusent bruyamment), puis
# lu et validé par `read_aedar_aggregate_inputs()` (pins sha1 producteur,
# `verify_hashes = TRUE` par défaut ; seam de test explicite) et
# `validate_aedar_aggregates()` (schéma/axe TYPEQU 235 dense, dénominateurs).
construire_brut_aedar_agregats <- function(
    cache = "data/raw",
    fichier_aedar_aggregate_commune,
    pin_aedar_aggregate_commune,
    fichier_aedar_aggregate_epci,
    pin_aedar_aggregate_epci,
    fichier_aedar_aggregate_departement,
    pin_aedar_aggregate_departement,
    fichier_aedar_aggregate_region,
    pin_aedar_aggregate_region,
    verify_hashes = TRUE) {
  paths <- c(
    commune = fichier_aedar_aggregate_commune,
    epci = fichier_aedar_aggregate_epci,
    departement = fichier_aedar_aggregate_departement,
    region = fichier_aedar_aggregate_region)
  pins <- c(
    commune = pin_aedar_aggregate_commune,
    epci = pin_aedar_aggregate_epci,
    departement = pin_aedar_aggregate_departement,
    region = pin_aedar_aggregate_region)
  for (level in AEDAR_AGGREGATE_LEVELS) {
    pin <- verifier_format_sha256(
      pins[[level]],
      champ = paste0("pin SHA-256 de la source aedar_aggregate_", level),
      contexte = "Agrégat territorial AEDAR")
    chemin <- paths[[level]]
    if (!is.character(chemin) || length(chemin) != 1L || is.na(chemin) ||
        !nzchar(chemin) || !file.exists(chemin)) {
      stop("Agrégat territorial AEDAR absent : ",
           if (length(chemin) == 1L && !is.na(chemin)) chemin else "<non renseigné>",
           ".", call. = FALSE)
    }
    if (!verifier_empreinte_fichier(chemin, pin)) {
      observe <- empreinte_fichier(chemin)
      stop("Agrégat territorial AEDAR — empreinte SHA-256 divergente pour ",
           basename(chemin), " (attendu ", pin,
           ", observé ", if (is.null(observe)) "<absent>" else observe, ").",
           call. = FALSE)
    }
  }
  inputs <- read_aedar_aggregate_inputs(paths, verify_hashes = verify_hashes)
  validate_aedar_aggregates(inputs)
}
