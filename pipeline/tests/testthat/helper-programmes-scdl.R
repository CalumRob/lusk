# helper-programmes-scdl --------------------------------------------------------
# Le 2026-11-23 la nomenclature SCDL a changé (issue #1151) : la déclaration
# épinglée porte les 43 domaines courants, alors que le Parquet producteur
# retenu (vintage 2026-08-05) reste une snapshot des 39 anciens domaines.
# Ces gardes de test ne fabriquent pas de faits : elles ramènent les détails
# de la snapshot au vocabulaire courant pour vérifier qu'aucun détail publié
# n'est inconnu de la déclaration. La parité inverse (43 déclarés ↔ source)
# est verrouillée par test-theme-programmes-domaines-scdl.R et par le garde
# d'exécution project_programme_period_details().

# Les quatre renommages adoptés : le nouveau domaine prend la place de son
# prédécesseur dans l'ordre éditorial de theme_programmes.json.
RENOMS_DOMAINES_SCDL <- c(
  "Accompagnement des investissements immobiliers des établissements privés" =
    "Accompagnement des investissements des établissements privés",
  "Contractualisation avec les territoires" = "Soutien au développement local",
  "Formations sanitaires et sociales" = "Formations sanitaires et sociales et santé",
  "Infrastructures de mobilités" = "Infrastructures de mobilités, matériels et gares"
)

# Les trois domaines retirés du jeu source, encore présents dans la snapshot.
DOMAINES_SCDL_RETIRES_SNAPSHOT <- c(
  "Formation qualifiante",
  "Projets individuels de formation et qualification",
  "Vie des stagiaires de la formation professionnelle"
)

detail_scdl_courant <- function(detail) {
  detail <- as.character(detail)
  map <- unname(RENOMS_DOMAINES_SCDL[detail])
  out <- detail
  remplaces <- !is.na(map)
  out[remplaces] <- map[remplaces]
  out
}

# Détails de la snapshot ramenés au vocabulaire courant, moins les domaines
# retirés. Ce qui reste DOIT être déclaré — sinon la snapshot a dérivé sans
# que la déclaration suive.
details_scdl_snapshot <- function(details) {
  courants <- detail_scdl_courant(details)
  setdiff(unique(courants), DOMAINES_SCDL_RETIRES_SNAPSHOT)
}

# Bounded canonical Programme inputs shared by the real observed-collection
# projectors and their consumers. No provenance, facts or descriptor is built by
# hand here: register_programme_observed_collections() owns all three.
programme_collection_fixture <- function(territory_ids = c("C_TEST", "C_ORT")) {
  if (length(territory_ids) < 2L || anyNA(territory_ids) ||
      anyDuplicated(territory_ids) || any(!nzchar(territory_ids)))
    stop("Programme collection fixture requires at least two unique territory ids")
  metadata <- lire_theme_metadata("programmes")
  vintages <- vintages_depuis_manifest(MANIFEST_PROGRAMMES_COMPLET)
  stamp <- function(id) vintages[vintages$id == id, , drop = FALSE]
  grant <- stamp("subventions_scdl")
  labels <- unlist(metadata$indicator_pages$subventions_par_domaine$list$categories)[1:2]
  grants <- data.frame(territoire = territory_ids[[1L]], type = "commune",
    annee = as.integer(metadata$indicator_pages$subventions_annuelles$comparison$dimension),
    programme_libl = labels, montant = c(100, 200), vintage_source = grant$source,
    vintage_version = grant$version, vintage_date_reference = grant$date_reference,
    vintage_date_publication = grant$date_publication)
  acv <- stamp("acv"); ort <- stamp("ort")
  # ORT has no declared manifest vintage (base contenu_date); this bounded
  # fixture carries the derived month on both the row and the vintage table.
  ort$version <- format(as.Date("2025-11-10"), "%Y-%m")
  vintages$version[vintages$id == "ort"] <- ort$version
  members <- data.frame(territoire = territory_ids[1:2], type = "commune",
    sigle = c("ACV", "ORT"), convention_valant_ort = c(TRUE, FALSE),
    vintage_source = c(acv$source, ort$source),
    vintage_version = c(acv$version, ort$version),
    vintage_date_reference = c(as.character(acv$date_reference), "2025-11-10"),
    vintage_date_publication = c(as.character(acv$date_publication), NA_character_))
  canonical <- list(programmes = list(membres = members, subventions = grants),
    vintages = vintages, territoires = data.frame(territoire = territory_ids,
      type = "commune", epci = "E_TEST", stringsAsFactors = FALSE))
  list(metadata = metadata, canonical = canonical)
}
