# test-extraction ------------------------------------------------------------------
# L'extracteur unique des archives (#1450 PR2, extraction.R) et la régression
# du membre périmé (revue #1447 KEY 3) : un zip réémis sous le MÊME nom de
# fichier ne doit jamais laisser le brut lire l'ancien membre extrait. Sur
# `main`, chaque brut dézipait avec `unzip(overwrite = FALSE)` — le test
# rejoue le corps de l'ancien brut tel quel (démonstration rouge : les
# valeurs restent celles de la première édition) puis le chemin du graphe
# actuel (cible d'extraction `extraire_archive()` + brut branché sur le
# chemin extrait — vert : les nouvelles valeurs sont lues, et un brut qui
# ignorerait l'argument pour re-dézipper en `overwrite = FALSE` échouerait).

# fabriquer_zip_serie -------------------------------------------------------------
# Un zip de fixture de la série historique sous le nom EXACT du cache
# (membre NOM_FICHIER_SERIE_HISTORIQUE), aux populations fournies (deux
# millésimes, une commune — la forme longue du fixture série).
fabriquer_zip_serie <- function(cache, pop_2017, pop_2023) {
  dossier <- tempfile("serie-zip-")
  dir.create(dossier)
  contenu <- c(
    "GEO_OBJECT;GEO;SEX;AGE;RP_MEASURE;FREQ;OBS_STATUS;TIME_PERIOD;OBS_VALUE",
    paste0("COM;22001;_T;_T;POP;A;A;2017;", pop_2017),
    paste0("COM;22001;_T;_T;POP;A;A;2023;", pop_2023)
  )
  writeLines(contenu, file.path(dossier, NOM_FICHIER_SERIE_HISTORIQUE))
  cible <- file.path(cache, "DS_RP_SERIE_HISTORIQUE_2023_CSV_FR.zip")
  if (file.exists(cible)) unlink(cible)
  old <- setwd(dossier)
  zip_ok <- utils::zip(cible, NOM_FICHIER_SERIE_HISTORIQUE, flags = "-q")
  setwd(old)
  unlink(dossier, recursive = TRUE)
  if (!identical(as.integer(zip_ok), 0L)) {
    stop("fixture zip série illisible à fabriquer.")
  }
  cible
}

test_that("extraire_archive : membres déclarés exactement, toujours écrasés, absents refusés", {
  racine <- tempfile("extraction-")
  dir.create(racine, recursive = TRUE)
  on.exit(unlink(racine, recursive = TRUE), add = TRUE)
  cache <- file.path(racine, "raw")
  extrait <- dossier_extrait_cache(cache)
  dir.create(cache, recursive = TRUE)

  # un zip à deux membres dont un seul est déclaré : seul le déclaré sort
  dossier <- tempfile("mril-")
  dir.create(dossier)
  writeLines("garde", file.path(dossier, "membre-garde.csv"))
  writeLines("lu", file.path(dossier, "membre-lu.csv"))
  zip <- file.path(cache, "test.zip")
  old <- setwd(dossier)
  utils::zip(zip, c("membre-garde.csv", "membre-lu.csv"), flags = "-q")
  setwd(old)
  unlink(dossier, recursive = TRUE)

  res <- extraire_archive(zip, extrait, membres = "membre-lu.csv")
  expect_identical(names(res), "membre-lu.csv")
  expect_identical(readLines(res[[1]]), "lu")
  expect_false(file.exists(file.path(extrait, "membre-garde.csv")))

  # un membre déclaré absent de l'archive : refus bruyant nommant le membre
  expect_error(
    extraire_archive(zip, extrait, membres = "membre-absent.csv"),
    "membre-absent.csv")

  # une archive absente : refus nommant le chemin
  expect_error(
    extraire_archive(file.path(cache, "absent.zip"), extrait,
                     membres = "membre-lu.csv"),
    "absent")

  # un .7z ne passe pas par l'extracteur générique (seam documenté ocsge.R)
  faux7z <- file.path(cache, "archive.7z")
  writeLines("pas un 7z", faux7z)
  expect_error(extraire_archive(faux7z, extrait, membres = "stops.txt"),
               "7z|7-Zip")

  # `membres` est requis (#1450 PR2 revue) : l'omettre refuse à l'appel —
  # aucun défaut silencieux n'extrait « tout » par accident ; seul le seam
  # OCS-GE zip passe explicitement `membres = NULL`.
  expect_error(extraire_archive(zip, extrait), "membres")

  # l'empreinte épinglée gouverne avant extraction
  con <- file(zip, "rb")
  empreinte <- paste(openssl::sha256(con))
  close(con)
  res2 <- extraire_archive(zip, extrait, membres = "membre-lu.csv",
                           sha256 = empreinte)
  expect_identical(readLines(res2[[1]]), "lu")
  expect_error(
    extraire_archive(zip, extrait, membres = "membre-lu.csv",
                     sha256 = paste(rep("0", 64), collapse = "")),
    "empreinte")
  # zip illisible (un texte sous un nom .zip) : refus nommé par le listeur
  pas_zip <- file.path(cache, "pas-un-zip.zip")
  writeLines("pas un zip", pas_zip)
  expect_error(lister_membres_zip(pas_zip), "illisible")
})

test_that("extraire_archive : un membre réémis sous le même nom de zip est toujours ré-extrait", {
  racine <- tempfile("extraction-fraicheur-")
  dir.create(racine, recursive = TRUE)
  on.exit(unlink(racine, recursive = TRUE), add = TRUE)
  cache <- file.path(racine, "raw")
  dir.create(cache, recursive = TRUE)
  extrait <- dossier_extrait_cache(cache)

  fabriquer_zip_serie(cache, 100, 120)
  zip <- file.path(cache, "DS_RP_SERIE_HISTORIQUE_2023_CSV_FR.zip")

  # --- le corps de l'ancien brut de `main`, rejoué tel quel (rouge) ----------
  # `construire_brut_population_bracket` de main dézipait lui-même avec
  # overwrite = FALSE dans le dossier partagé, puis lisait le membre extrait.
  # Cette réplique locale rejoue ce corps à l'identique sur le cache fixture :
  # c'est une DÉMONSTRATION du mécanisme (elle passe aussi sur HEAD, par
  # construction) — la sonde discriminante du nouveau contrat est le segment
  # vert ci-dessous, et le rejeu de la cible d'extraction est épinglé au
  # graphe (format = "file" + dépendances, test-targets-graphe-complet).
  ancien_brut_bracket <- function(cache) {
    extrait <- dossier_extrait_cache(cache)
    if (!dir.exists(extrait)) dir.create(extrait, recursive = TRUE)
    zip_serie <- MANIFEST_SERIE_HISTORIQUE$fichier[[1L]]
    suppressWarnings(
      utils::unzip(file.path(cache, zip_serie), exdir = extrait,
                   overwrite = FALSE)
    )
    lire_serie_historique_pop(
      file.path(extrait, NOM_FICHIER_SERIE_HISTORIQUE))
  }

  ancien <- ancien_brut_bracket(cache)
  expect_equal(ancien$pop_debut, 100)
  expect_equal(ancien$pop_fin, 120)

  # le zip change sous le MÊME nom de fichier (réémission corrigée)
  fabriquer_zip_serie(cache, 200, 240)

  # ROUGE (démonstration) : l'ancien corps relit le membre périmé 100/120
  # alors que le zip du cache porte 200/240 — le brut de main attestait le
  # zip réémis en publiant les anciennes valeurs.
  perime <- ancien_brut_bracket(cache)
  expect_equal(perime$pop_debut, 100)
  expect_equal(perime$pop_fin, 120)

  # --- le chemin du graphe actuel (vert) --------------------------------------
  # La cible d'extraction (extraire_archive, overwrite = TRUE) rejoue quand
  # le contenu de `fichier_serie_historique` change ; le brut reçoit son
  # chemin et lit les NOUVELLES valeurs.
  res <- extraire_archive(zip, extrait,
                          membres = NOM_FICHIER_SERIE_HISTORIQUE)
  brut <- construire_brut_population_bracket(
    cache = cache, sortie = tempfile(fileext = ".rds"),
    fichier_serie_historique_extrait = res)
  expect_equal(brut$pop_debut, 200)
  expect_equal(brut$pop_fin, 240)
})

test_that("membres_extraction : chaque archive lue par un brut est déclarée une fois, membres exacts", {
  declares <- membres_extraction()
  registre <- sources_registre()

  # jamais deux fois le même id déclaré
  expect_identical(anyDuplicated(names(declares)), 0L)

  # chaque id déclaré est une source archive du registre (zip ou .7z)
  archives <- registre$id[grepl("[.](zip|7z)$", registre$fichier,
                                 ignore.case = TRUE)]
  expect_true(all(names(declares) %in% archives))
  # et la seule archive sans cible d'extraction est sncf_voyageurs : zip
  # projeté par les vintages, lu par aucun lecteur (revue #1447 D4) — donc
  # aucun membre à déclarer.
  expect_setequal(setdiff(archives, names(declares)), "sncf_voyageurs")

  # chaque source lue via extractions_brut par un agrégat est déclarée
  lues <- unique(unlist(lapply(
    registre_agregats(), function(a) names(a$extractions_brut)),
    use.names = FALSE))
  expect_true(all(lues %in% names(declares)))

  # les membres déclarés des sources zip sont les noms exacts lus par les
  # builders (épinglés ici contre les fixtures du dépôt)
  expect_identical(declares$epci, "EPCI_au_01-01-2025.xlsx")
  expect_identical(declares$serie_historique, NOM_FICHIER_SERIE_HISTORIQUE)
  expect_identical(declares$logements,
                   "DS_RP_LOGEMENT_PRINC_2023_data.csv")
  expect_identical(declares$flores_a38,
                   c("DS_FLORES_A38_2024_data.csv",
                     "DS_FLORES_A38_2024_metadata.csv"))
  expect_identical(declares$cog_passage,
                   "table_passage_annuelle_2025.xlsx")
  expect_identical(declares$korrigo, "stops.txt")
  for (id in c("aav2020", "uu2020", "bv2022", "ze2020")) {
    expect_identical(declares[[id]], descripteur_appartenance(id)$membre,
                     info = id)
  }
  # OCS-GE : membre character(0) — le GPKG est cherché par stem par le
  # second extracteur documenté (extraire_gpkg_ocsge), pas un nom déclarable.
  expect_identical(declares$ocsge_artificialisation_22_2021, character(0))
  expect_identical(declares$ocsge_patch_correctif_56, character(0))

  # un membre inconnu dans le résultat d'une cible refuse bruyamment
  expect_error(chemin_extrait(c(a = "x", b = "y"), "c.csv"), "inconnu")
  # un vecteur NOMMÉ de longueur 1 dont le nom ne correspond pas refuse
  # aussi (#1450 PR2 revue) : un nom porté est un fait déclaré — seul le
  # scalaire non nommé (cible à un membre déballeée) passe pour tout membre.
  expect_error(chemin_extrait(c("autre.csv" = "x"), "membre.csv"), "inconnu")
  expect_identical(chemin_extrait("scalaire.csv", "membre.csv"),
                   "scalaire.csv")
  expect_identical(chemin_extrait(c("membre.csv" = "x"), "membre.csv"), "x")
  # #1450 PR2 round 2 (bug du cache réel) : un vecteur multi-membres relu du
  # store targets arrive SANS noms — la résolution se fait par la position
  # déclarée (rang dans membres_extraction()) confirmée par le basename.
  chemins_sans_noms <- file.path(
    "extrait",
    c("DS_FLORES_A38_2024_data.csv", "DS_FLORES_A38_2024_metadata.csv"))
  expect_identical(
    chemin_extrait(chemins_sans_noms, "DS_FLORES_A38_2024_metadata.csv"),
    chemins_sans_noms[[2]])
  expect_identical(
    chemin_extrait(chemins_sans_noms, "DS_FLORES_A38_2024_data.csv"),
    chemins_sans_noms[[1]])
  # confusion de source : le membre a88 demandé sur le vecteur a38 refuse
  # (le basename à la position déclarée ne correspond pas) — jamais le
  # mauvais fichier rendu en silence. Message du cas déclaré-mais-mal-
  # apparié (#1456-delta2 N7), distinct du cas non déclaré ci-dessous.
  expect_error(
    chemin_extrait(chemins_sans_noms, "DS_FLORES_A88_2024_metadata.csv"),
    "ne correspond pas aux chemins reçus")
  # membre porté par AUCUNE source déclarée : autre message (N7)
  expect_error(
    chemin_extrait(chemins_sans_noms, "membre-inexistant.csv"),
    "aucune source déclarée")
})

test_that("extraction multi-membres : le round-trip par le store targets perd les noms, le consommateur résout quand même (#1450 PR2 round 2)", {
  # Le bug du cache réel : la valeur d'une cible format = "file" multi-
  # membres revient du store SANS ses noms ; l'ancien lookup par nom
  # refusait (« Membre extrait inconnu … (disponibles : ) ») alors que les
  # appels directs en mémoire passaient. Ce mini-graphe targets en
  # répertoire temporaire rejoue la chaîne exacte du générateur réel
  # (zip → cible d'extraction → consommateur) à travers le store.
  racine <- tempfile("toy-store-")
  dir.create(racine, recursive = TRUE)
  on.exit(unlink(racine, recursive = TRUE), add = TRUE)
  cache <- file.path(racine, "raw")
  dir.create(cache, recursive = TRUE)

  dossier <- tempfile("flores-zip-")
  dir.create(dossier)
  writeLines(c("GEO;OBS_VALUE", "22001;5"),
             file.path(dossier, "DS_FLORES_A38_2024_data.csv"))
  writeLines(c("COD_VAR;COD_MOD;LIB_MOD", "ACTIVITY;CA;libelle"),
             file.path(dossier, "DS_FLORES_A38_2024_metadata.csv"))
  zip <- file.path(cache, "DS_FLORES_A38_2024_CSV_FR.zip")
  # with_dir : le répertoire est restauré même si zip échoue (#1456-delta2
  # N8 — withr est déjà la dépendance des tests, aucun ajout).
  withr::with_dir(
    dossier,
    utils::zip(zip, c("DS_FLORES_A38_2024_data.csv",
                      "DS_FLORES_A38_2024_metadata.csv"), flags = "-q"))
  unlink(dossier, recursive = TRUE)

  # PAS de load_all dans le mini-_targets.R : tar_make(callr_function = NULL)
  # évalue en session, où le paquet est déjà chargé par testthat — un
  # load_all ici rechargerait le namespace et casserait les mocks des
  # fichiers suivants (même discipline que helper-targets-structure.R).
  writeLines(c(
    "library(targets)",
    sprintf("cache <- '%s'", normalizePath(cache, winslash = "/")),
    sprintf("zip <- '%s'", normalizePath(zip, winslash = "/")),
    "list(",
    "  tar_target(fichier_flores_a38, zip, format = 'file'),",
    paste0("  tar_target(fichier_flores_a38_extrait, ",
           "{ fichier_flores_a38; res <- extraire_archive(zip, ",
           "dossier_extrait_cache(cache), ",
           "membres = membres_extraction()[['flores_a38']]); ",
           "if (length(res) == 1L) unname(res) else res }, ",
           "format = 'file'),"),
    paste0("  tar_target(consommateur, ",
           "{ fichier_flores_a38_extrait; ",
           "chemin_extrait(fichier_flores_a38_extrait, ",
           "'DS_FLORES_A38_2024_metadata.csv') })"),
    ")"
  ), file.path(racine, "_targets.R"))

  withr::local_dir(racine)
  targets::tar_make(callr_function = NULL)

  # la valeur relue du store a bien perdu ses noms (le fait du bug)…
  valeur <- targets::tar_read(fichier_flores_a38_extrait)
  expect_null(names(valeur))
  expect_length(valeur, 2L)
  # …et le consommateur a résolu le membre metadata par la règle unique
  expect_identical(
    targets::tar_read(consommateur),
    file.path(dossier_extrait_cache(cache),
              "DS_FLORES_A38_2024_metadata.csv"))
  expect_identical(
    readLines(targets::tar_read(consommateur))[[1]],
    "COD_VAR;COD_MOD;LIB_MOD")
})
