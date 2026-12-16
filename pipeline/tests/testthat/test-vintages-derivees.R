# Vintages dérivées — fail closed et format (issue #1114) -----------------------
# La table publiée ne doit JAMAIS porter le littéral d'un manifeste pour une
# source à base dérivée : sans attestation (lockfile ou sidecar valide) on échoue
# bruyamment en mode run, et toute base dérivée publie `version = YYYY-MM`.
# Hors run (appel direct d'un builder de thème, fixtures), le vintage déclaré
# reste — ADR-0048 : aucun run n'atteste d'acquisition, on n'en invente pas.

manifest_telechargement_fixture <- function(vintage = "2026-08") {
  tibble::tibble(
    id = "korrigo_fixture", source = "Korrigo (fixture)",
    url = "https://example.invalid/korrigo", fichier = "korrigo_fixture.csv",
    vintage = vintage, date_reference = "2026-08-25",
    date_publication = "2026-08-25", licence = "lov2",
    vintage_basis = "telechargement"
  )
}

test_that("une source dérivée sans lock ni sidecar échoue en mode run (erreur nommée)", {
  cache <- tempfile("cache-sans-attestation-")
  dir.create(cache, recursive = TRUE)
  on.exit(unlink(cache, recursive = TRUE))
  lock_vide <- tempfile("lock-vide-")
  m <- manifest_telechargement_fixture()

  err <- expect_error(
    vintages_depuis_manifest(m, cache = cache, lock = lock_vide,
                             exiger_attestation = TRUE),
    class = "erreur_vintage_non_attestee"
  )
  expect_match(conditionMessage(err), "korrigo_fixture", fixed = TRUE)
})

test_that("hors run, une source dérivée sans attestation garde son vintage déclaré (ADR-0048)", {
  cache <- tempfile("cache-hors-run-")
  dir.create(cache, recursive = TRUE)
  on.exit(unlink(cache, recursive = TRUE))
  m <- manifest_telechargement_fixture()

  v <- vintages_depuis_manifest(m, cache = cache, lock = tempfile("lock-vide-"))
  expect_equal(v$version, "2026-08")
})

test_that("une source declaree garde son vintage déclaré même en fail-closed", {
  cache <- tempfile("cache-declaree-")
  dir.create(cache, recursive = TRUE)
  on.exit(unlink(cache, recursive = TRUE))
  m <- manifest_telechargement_fixture(vintage = "2023")
  m$vintage_basis <- "declaree"

  v <- vintages_depuis_manifest(m, cache = cache, lock = tempfile("lock-vide-"),
                                exiger_attestation = TRUE)
  expect_equal(v$version, "2023")
})

test_that("un sidecar valide atteste la source : le vintage dérivé est publié en YYYY-MM", {
  cache <- tempfile("cache-atteste-")
  dir.create(cache, recursive = TRUE)
  on.exit(unlink(cache, recursive = TRUE))
  m <- manifest_telechargement_fixture()

  cible <- file.path(cache, m$fichier[[1L]])
  writeBin(charToRaw("octets du run\n"), cible)
  Sys.setFileTime(cible, as.POSIXct("2026-11-18T12:00:00", tz = "UTC"))
  ecrire_digest_cache(list(
    source_id = m$id[[1L]], url = m$url[[1L]], sha256 = "abc",
    bytes = file.size(cible), fichier = m$fichier[[1L]],
    mtime = as.numeric(file.mtime(cible)), acquired_at = "2026-11-18",
    vintage_basis = "telechargement", vintage = "2026-11",
    date_reference = NA_character_
  ), cache)

  v <- vintages_depuis_manifest(m, cache = cache, lock = tempfile("lock-vide-"),
                                exiger_attestation = TRUE)
  expect_equal(v$version, "2026-11")
  expect_equal(v$date_publication, "2026-11-18")
  expect_true(is.na(v$date_reference))
  expect_true(grepl("^\\d{4}-\\d{2}$", v$version))
})

test_that("toute source à base dérivée attestée porte au moins une horloge (#1118)", {
  # Les trois bases dérivées, avec les deux profils de déclaration : une source
  # dont la fraîcheur vit dans le contenu (contenu_date / contenu_timestamp,
  # ex. ORT) garde publication NA mais porte une référence ; une base roulante
  # (telechargement, ex. DPE) n'a pas de référence et DOIT garder l'acquisition
  # comme publication. Aucune ligne attestée ne peut sortir SANS horloge —
  # c'est ce que refuse `verifier_horloges_vintage` (compute.R) côté payload.
  cache <- tempfile("cache-horloges-")
  dir.create(cache, recursive = TRUE)
  dir.create(dossier_digests_cache(cache), recursive = TRUE, showWarnings = FALSE)
  on.exit(unlink(cache, recursive = TRUE))
  m <- tibble::tribble(
    ~id, ~source, ~url, ~fichier, ~vintage, ~date_reference, ~date_publication,
    ~licence, ~vintage_basis,
    "ort_fixture", "ORT (fixture)", "https://example.invalid/ort", "ort.csv",
    NA_character_, NA_character_, NA_character_, "lov2", "contenu_date",
    "osm_fixture", "OSM (fixture)", "https://example.invalid/osm", "osm.pbf",
    NA_character_, NA_character_, NA_character_, "lov2", "contenu_timestamp",
    "dpe_fixture", "DPE (fixture)", "https://example.invalid/dpe", "dpe.csv",
    NA_character_, NA_character_, NA_character_, "lov2", "telechargement",
    "korrigo_fixture", "Korrigo (fixture)", "https://example.invalid/korrigo",
    "korrigo.csv", NA_character_, NA_character_, "2026-01-01", "lov2",
    "telechargement"
  )
  # référence attestée : NON NA pour les bases à contenu (l'horloge est le
  # contenu), NA pour les bases roulantes (l'horloge est l'acquisition).
  reference_attestee <- c(
    ort_fixture = "2026-10-15", osm_fixture = "2026-10-16",
    dpe_fixture = NA_character_, korrigo_fixture = "2026-10-17"
  )
  for (i in seq_len(nrow(m))) {
    cible <- file.path(cache, m$fichier[i])
    writeBin(charToRaw("octets du run\n"), cible)
    Sys.setFileTime(cible, as.POSIXct("2026-11-18T12:00:00", tz = "UTC"))
    ecrire_digest_cache(list(
      source_id = m$id[i], url = m$url[i], sha256 = paste0("sha-", m$id[i]),
      bytes = file.size(cible), fichier = m$fichier[i],
      mtime = as.numeric(file.mtime(cible)), acquired_at = "2026-11-18",
      vintage_basis = m$vintage_basis[i], vintage = "2026-11",
      date_reference = reference_attestee[[m$id[i]]]
    ), cache)
  }

  v <- vintages_depuis_manifest(m, cache = cache, lock = tempfile("lock-vide-"),
                                exiger_attestation = TRUE)
  for (i in seq_len(nrow(v))) {
    expect_true(
      !is.na(v$date_reference[i]) || !is.na(v$date_publication[i]),
      info = paste("aucune horloge pour", v$id[i])
    )
  }
  # les deux profils restent distincts : ORT garde sa référence et NA en
  # publication ; la base roulante DPE garde l'acquisition et NA en référence.
  expect_equal(v$date_reference[v$id == "ort_fixture"], "2026-10-15")
  expect_true(is.na(v$date_publication[v$id == "ort_fixture"]))
  expect_equal(v$date_publication[v$id == "dpe_fixture"], "2026-11-18")
  expect_true(is.na(v$date_reference[v$id == "dpe_fixture"]))
})

test_that("verifier_vintages_attestees : une table dont le vintage dérivé n'est pas YYYY-MM échoue", {
  cache <- tempfile("cache-format-")
  dir.create(cache, recursive = TRUE)
  on.exit(unlink(cache, recursive = TRUE))
  m <- manifest_telechargement_fixture()

  # une attestation VALIDE, mais qui porte un jour au lieu d'un mois — le garde
  # de format doit rejeter la table publiée
  cible <- file.path(cache, m$fichier[[1L]])
  writeBin(charToRaw("octets\n"), cible)
  Sys.setFileTime(cible, as.POSIXct("2026-08-25T12:00:00", tz = "UTC"))
  ecrire_digest_cache(list(
    source_id = m$id[[1L]], url = m$url[[1L]], sha256 = "abc",
    bytes = file.size(cible), fichier = m$fichier[[1L]],
    mtime = as.numeric(file.mtime(cible)), acquired_at = "2026-08-25",
    vintage_basis = "telechargement", vintage = "2026-08-25",
    date_reference = NA_character_
  ), cache)
  lock_vide <- tempfile("lock-vide-")

  v <- vintages_depuis_manifest(m, cache = cache, lock = lock_vide)
  expect_equal(v$version, "2026-08-25")  # ce que le bug publierait

  err <- expect_error(
    verifier_vintages_attestees(v, m, cache = cache, lock = lock_vide),
    class = "erreur_format_vintage"
  )
  expect_match(conditionMessage(err), "korrigo_fixture", fixed = TRUE)
})

# Le mini-graphe : la même chaîne que grappe_couche1 (sources -> fichiers ->
# vintages) exécutée DEUX fois sur un store jetable, avec des octets qui
# changent entre les deux. Les vraies fonctions de résolution/projection sont
# appelées ; seul le câblage est reproduit à échelle fixture.

test_that("le cache atteint la projection d'une source dérivée (base telechargement)", {
  # Issue #1114 : thread `cache` jusqu'au builder — sans lui, une source
  # `telechargement` publierait le littéral du manifeste au lieu du sidecar.
  # #1128 : on utilise une fixture synthétique plutôt que SIRENE, devenue une
  # source `declaree` (le millésime de sa coupe mensuelle est sa vintage).
  cache <- tempfile("cache-derivee-")
  dir.create(cache, recursive = TRUE)
  on.exit(unlink(cache, recursive = TRUE))
  m <- manifest_telechargement_fixture()
  f <- m$fichier[[1L]]
  cible <- file.path(cache, f)
  writeBin(charToRaw("flux-fixture\n"), cible)
  Sys.setFileTime(cible, as.POSIXct("2026-11-18T12:00:00", tz = "UTC"))
  ecrire_digest_cache(list(
    source_id = m$id[[1L]], url = m$url[[1L]],
    sha256 = "abc", bytes = file.size(cible), fichier = f,
    mtime = as.numeric(file.mtime(cible)), acquired_at = "2026-11-18",
    vintage_basis = "telechargement", vintage = "2026-11",
    date_reference = "2026-11-18"
  ), cache)

  v <- vintages_depuis_manifest(m, cache = cache, lock = tempfile("lock-vide-"))
  expect_equal(v$version, "2026-11")
  expect_equal(v$date_publication, "2026-11-18")
})

test_that("absences délibérées de vintages.json (ADR-0048 §3bis) — aucun ajout silencieux", {
  # Ces ids sont dans source-digests.json mais PAS dans la table des vintages :
  # lectures réseau géométrie, lignes techniques OCS-GE (une source éditoriale
  # les remplace), classifications dont la vintage vit dans source_records.
  tables <- list(
    vintages_depuis_manifest(sources_pour(registre_agregats()[["population"]]$sources)), vintages_depuis_manifest(sources_pour(registre_agregats()[["logement_stock"]]$sources)), vintages_depuis_manifest(sources_pour(registre_agregats()[["prix_dvf"]]$sources)), vintages_dpe(), vintages_depuis_manifest(sources_pour(registre_agregats()[["eco_activites"]]$sources), cache = "data/raw"), vintages_depuis_manifest(sources_pour(registre_agregats()[["structure_etablissements"]]$sources), cache = "data/raw"), vintages_depuis_manifest(sources_pour(registre_agregats()[["effectifs_salaries"]]$sources), cache = "data/raw"), vintages_depuis_manifest(sources_pour(registre_agregats()[["chomage"]]$sources), cache = "data/raw"),
    vintages_surface_routiere(cache = tempfile("cache-vintages-mobilite-vide-")), vintages_depuis_manifest(sources_pour(registre_agregats()[["artificialisation"]]$sources)), vintages_depuis_manifest(sources_pour(registre_agregats()[["enaf"]]$sources)), vintages_depuis_manifest(sources_pour(registre_agregats()[["membres_programmes"]]$sources), cache = "data/raw"), vintages_depuis_manifest(sources_pour(registre_agregats()[["subventions"]]$sources), cache = "data/raw")
  )
  ids <- unique(unlist(lapply(tables, function(t) t$id), use.names = FALSE))

  absents <- c(
    "geometrie_communes", "geometrie_epcis", "geometrie_departements",
    "classe_densite_communale", "classe_littorale_communale"
  )
  expect_false(any(absents %in% ids))
  # Issue #1424 S2 : les états OCS-GE courants portent les ids canoniques,
  # présents via la table artificialisation (ex-Milieux, scindée en #1424
  # S7 P5 ; ils restent absents de la table Mobilité, remplacés par la
  # source éditoriale) ; les ex-`ocsge_reseaux_*` n'existent plus dans
  # aucune table.
  expect_true(all(IDS_OCSGE_ARTIFICIALISATION_COURANTS %in% ids))
  expect_false(any("ocsge_reseaux_22_2025" %in% ids))
  expect_false(any(grepl("^ocsge_reseaux_[0-9]{2}_[0-9]{4}$", ids)))
  # les QUATRE lignes techniques sont remplacées par UNE source éditoriale
  expect_true("ocsge_reseaux_routiers" %in% ids)
})
