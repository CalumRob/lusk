# Digests de run : UNE empreinte par source (issue #1103, revue) ----------------

enregistrement <- function(id, sha) {
  list(source_id = id, url = "https://example.invalid/x", sha256 = sha,
       bytes = 10, acquired_at = "2026-11-18", vintage_basis = "telechargement",
       vintage = "2026-11", date_reference = "2026-11-18")
}

test_that("l'agrégat du cache garde une seule empreinte par source_id", {
  # #1381 : les sidecars vivent à côté du cache — parent unique par test pour
  # isoler l'agrégat (le dossier voisin est partagé dans le worker).
  racine <- tempfile("aggregate-")
  cache <- file.path(racine, "raw")
  dir.create(cache, recursive = TRUE)
  on.exit(unlink(racine, recursive = TRUE))
  ecrire_digests_cache_aggregate(list(a = enregistrement("a", "old"),
                                      b = enregistrement("b", "b1")), cache)
  ecrire_digests_cache_aggregate(list(a = enregistrement("a", "new")), cache)

  agg <- lire_digests_cache_aggregate(cache)
  expect_setequal(names(agg), c("a", "b"))
  expect_identical(agg$a$sha256, "new")  # last wins
  expect_identical(agg$b$sha256, "b1")
})

test_that("les trois pins raccordement lus sont publiés par le writer commun", {
  attendus <- raccordement_national_pin_sha256()
  # la fonction (revue #1439 : plus d'objet construit au chargement) rend les
  # trois empreintes épinglées de leurs fichiers de raccordement, nommées.
  expect_identical(attendus, c(
    raccordement_national_envelope = RACCORDEMENT_NATIONAL_ENVELOPPE_SHA256,
    raccordement_national_matrix = MATRICE_RACCORDEMENT_NATIONAL_SHA256,
    population_raccordement = POPULATION_RACCORDEMENT_SHA256))
  local_mocked_bindings(empreinte_fichier_raccordement = function(chemin) {
    nom <- if (identical(basename(chemin), RACCORDEMENT_NATIONAL_ENVELOPPE_FICHIER))
      "raccordement_national_envelope" else if
      (identical(basename(chemin), RACCORDEMENT_NATIONAL_MATRICE_FICHIER))
      "raccordement_national_matrix" else "population_raccordement"
    attendus[[nom]]
  })
  records <- digests_raccordement_lus()
  expect_named(records, RACCORDEMENT_NATIONAL_PIN_IDS)
  expect_identical(unname(vapply(records, `[[`, character(1), "sha256")),
    unname(attendus[RACCORDEMENT_NATIONAL_PIN_IDS]))
  expect_true(all(vapply(records, function(x) identical(x$vintage_basis, "declaree"),
    logical(1))))
})

test_that("une source retirée de tous les manifestes est filtrée du cache agrégé", {
  # L'agrégat à côté du cache survit aux runs : une source retirée
  # ne doit pas rester dans source-digests.json (le garde la refuserait avec
  # `sans_reference`, #1103 revue 2).
  # Issue #1424 S6 : les sous-ensembles du registre des agrégats (les six
  # producteurs — jamais des descripteurs).
  manifestes <- lapply(registre_agregats(),
                       function(a) sources_pour(a$sources))
  ids <- ids_digests_publication(manifestes = manifestes)
  expect_true("serie_historique" %in% ids)
  expect_true("osm_reseaux" %in% ids)
  expect_true(all(paste0("geometrie_", names(NIVEAUX_GEOMETRIE)) %in% ids))

  agg <- list(
    serie_historique = enregistrement("serie_historique", "a"),
    source_retiree = enregistrement("source_retiree", "b"),
    geometrie_communes = enregistrement("geometrie_communes", "c")
  )
  filtre <- filtrer_digests_ids(agg, ids)
  expect_setequal(names(filtre), c("serie_historique", "geometrie_communes"))
})

test_that("aucune commande du graphe ne contient de splice bquote non résolu (#1112)", {
  # `bquote(f(list(..(x))))` sans `splice = TRUE` laisse le nom `..` dans la
  # commande : le target échoue alors avec `could not find function ".."`.
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_MODE = "full",
                      LUSK_SORTIE = tempfile("sortie-splice-"),
                      LUSK_CACHE = tempfile("cache-splice-"))
  manifeste <- manifeste_graphe()
  expect_false(any(grepl("..(", manifeste$command, fixed = TRUE)))
})

test_that("les ids attendus couvrent TOUS les manifestes téléchargés par le graphe (#1109)", {
  # Les trois familles oubliées par l'ancienne couverture par thèmes :
  # les blocs ex-programmes, les classifications/appartenances de la
  # référence et les lectures WFS de géométrie. On les dérive des
  # manifestes réels — les sous-ensembles du registre des agrégats (S6),
  # dont les deux blocs ex-programmes (#1424 S7 P4, déjà dans la boucle).
  manifestes <- c(
    lapply(registre_agregats(), function(a) sources_pour(a$sources)),
    list(MANIFEST_CLASSES_DENSITE, MANIFEST_CLASSES_LITTORAL,
         MANIFEST_APPARTENANCES)
  )
  ids <- ids_digests_publication(manifestes = manifestes)
  for (m in manifestes) expect_true(all(m$id %in% ids))
  expect_true(all(paste0("geometrie_", names(NIVEAUX_GEOMETRIE)) %in% ids))
  # Aucune liste maintenue à la main : un id du manifeste est attendu.
  expect_setequal(
    intersect(ids, unlist(lapply(manifestes, function(m) m$id))),
    unique(unlist(lapply(manifestes, function(m) m$id)))
  )
})

test_that("le fichier publié couvre chaque source réellement lue du run (#1109)", {
  racine <- tempfile("couverture-")
  cache <- file.path(racine, "raw")
  sortie <- tempfile("sortie-couverture-")
  dir.create(cache, recursive = TRUE); dir.create(sortie)
  on.exit(unlink(racine, recursive = TRUE), add = TRUE)
  on.exit(unlink(sortie, recursive = TRUE), add = TRUE)

  # Statuts des quatre téléchargements du graphe : thèmes, Programmes,
  # classifications. Le digest de chaque source lue est porté par le statut.
  ids_programmes <- c(registre_agregats()$membres_programmes$sources,
                      registre_agregats()$subventions$sources)
  ids_classes <- c(MANIFEST_CLASSES_DENSITE$id, MANIFEST_CLASSES_LITTORAL$id)
  ids <- c("serie_historique", ids_programmes, ids_classes)
  statut <- function(id) {
    s <- tibble::tibble(id = id, mode = "cron", status = "frais")
    attr(s, "digests") <- stats::setNames(list(enregistrement(id, paste0("sha-", id))), id)
    s
  }
  statuts <- lapply(ids, statut)
  # Les géométries sont écrites par `publier_geometrie` dans le fichier de sortie.
  ecrire_digests_source(stats::setNames(
    lapply(names(LECTURES_RESEAU), function(id) enregistrement(id, paste0("sha-", id))),
    names(LECTURES_RESEAU)
  ), file.path(sortie, NOM_DIGESTS))
  # Un digest périmé d'une source retirée ne doit pas être republié.
  ecrire_digests_cache_aggregate(list(source_retiree = enregistrement("source_retiree", "x")), cache)

  publies <- publier_digests_run(statuts, cache = cache, sortie = sortie)
  expect_setequal(names(publies), c(ids, names(LECTURES_RESEAU),
    names(lectures_raccordement())))
  expect_true(all(vapply(publies[names(LECTURES_RESEAU)], function(d)
    identical(d$vintage_basis, "telechargement"), logical(1))))
  expect_true(all(vapply(publies[names(lectures_raccordement())], function(d)
    identical(d$vintage_basis, "declaree"), logical(1))))
  fichier <- lire_digests_source(file.path(sortie, NOM_DIGESTS))
  expect_setequal(names(fichier), c(ids, names(LECTURES_RESEAU),
    names(lectures_raccordement())))
})

test_that("les classifications et Programmes sont hachés puis publiés (#1109)", {
  racine <- tempfile("manifestes-")
  cache <- file.path(racine, "raw")
  sortie <- tempfile("sortie-manifestes-")
  dir.create(cache, recursive = TRUE); dir.create(sortie)
  on.exit(unlink(racine, recursive = TRUE), add = TRUE)
  on.exit(unlink(sortie, recursive = TRUE), add = TRUE)

  manifestes <- list(MANIFEST_CLASSES_DENSITE, MANIFEST_CLASSES_LITTORAL,
                     sources_pour(c(registre_agregats()[["membres_programmes"]]$sources,
                                    registre_agregats()[["subventions"]]$sources)))
  manifest <- dplyr::bind_rows(lapply(manifestes, function(m) {
    m$sha256 <- NA_character_  # les octets synthétiques ne sont pas ceux du manifeste
    m
  }))
  ids <- manifest$id
  local_mocked_bindings(
    telecharger_fichier = function(url, cible, ...) writeLines("octets synthetiques", cible)
  )
  statuts <- download_sources(manifest, cache = cache, mode = "full",
                              horloge = as.Date("2026-11-22"))
  digests <- attr(statuts, "digests")
  expect_setequal(names(digests), ids)
  expect_true(all(vapply(digests, function(d) nzchar(d$vintage_basis), logical(1))))

  ecrire_digests_source(stats::setNames(
    lapply(names(LECTURES_RESEAU), function(id) enregistrement(id, paste0("sha-", id))),
    names(LECTURES_RESEAU)
  ), file.path(sortie, NOM_DIGESTS))
  publies <- publier_digests_run(list(statuts), cache = cache, sortie = sortie)
  expect_setequal(names(publies), c(ids, names(LECTURES_RESEAU),
    names(lectures_raccordement())))
})

test_that("une source lue sans empreinte publiée fait échouer digests_run (#1109)", {
  racine <- tempfile("manquant-")
  cache <- file.path(racine, "raw")
  sortie <- tempfile("sortie-manquant-")
  dir.create(cache, recursive = TRUE); dir.create(sortie)
  on.exit(unlink(racine, recursive = TRUE), add = TRUE)
  on.exit(unlink(sortie, recursive = TRUE), add = TRUE)
  s <- tibble::tibble(id = c("acv", "classe_densite_communale"),
                      mode = "cron", status = "frais")
  # `acv` est lue mais son digest n'a pas été enregistré : le contrat échoue.
  attr(s, "digests") <- list(classe_densite_communale = enregistrement("classe_densite_communale", "c"))
  erreur <- tryCatch(publier_digests_run(list(s), cache = cache, sortie = sortie),
                     error = function(e) e)
  expect_s3_class(erreur, "error")
  expect_match(conditionMessage(erreur), "acv", fixed = TRUE)
})

test_that("le fichier de run déduplique aussi les ids", {
  p <- tempfile("digests-dedupe-")
  ecrire_digests_source(list(
    x = enregistrement("x", "v1"),
    y = enregistrement("y", "y1"),
    x2 = enregistrement("x", "v2")
  ), p)
  d <- lire_digests_source(p)
  expect_setequal(names(d), c("x", "y"))
  expect_identical(d$x$sha256, "v2")
})

test_that("les ids retirés (#1424 S2) tombent du sidecar agrégé et de la couverture", {
  racine <- tempfile("retires-")
  cache <- file.path(racine, "raw")
  dir.create(cache, recursive = TRUE)
  on.exit(unlink(racine, recursive = TRUE))

  # Un sidecar hérité d'avant S2 porte les doublons retirés : la réécriture
  # de l'agrégat les fait tomber (jamais gardés, jamais republiés).
  ecrire_digests_source(stats::setNames(list(
    enregistrement("rp_logement_princ", "a"),
    enregistrement("ocsge_reseaux_22_2025", "b"),
    enregistrement("logements", "c")
  ), c("rp_logement_princ", "ocsge_reseaux_22_2025", "logements")),
    chemin_digests_cache(cache))
  ecrire_digests_cache_aggregate(
    list(logements = enregistrement("logements", "c2")), cache)

  agg <- lire_digests_cache_aggregate(cache)
  expect_setequal(names(agg), "logements")
  expect_identical(agg$logements$sha256, "c2")

  # La couverture dérivée des manifestes ne les attend plus.
  manifestes <- lapply(registre_agregats(),
                       function(a) sources_pour(a$sources))
  ids <- ids_digests_publication(manifestes = manifestes)
  expect_false(any(IDS_SOURCES_RETIRES %in% ids))
  expect_true("logements" %in% ids)
  expect_true(all(IDS_OCSGE_ARTIFICIALISATION_COURANTS %in% ids))
})
