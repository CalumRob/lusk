# mini_zip --------------------------------------------------------------------
# Un zip minimal valide (une entrée stockée, vide) — pour fabriquer un
# « bon téléchargement » dans les tests sans réseau. Structure vérifiée :
# utils::unzip(list = TRUE) l'accepte.
mini_zip <- function(nom = "a.txt") {
  nm <- charToRaw(nom)
  n <- length(nm)
  lh <- c(
    as.raw(c(0x50, 0x4b, 0x03, 0x04, 20, 0, 0, 0, 0, 0, 0, 0, 0x21, 0)),
    as.raw(c(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)),
    as.raw(c(n, 0, 0, 0)),
    nm
  )
  cd <- c(
    as.raw(c(0x50, 0x4b, 0x01, 0x02, 20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0x21, 0)),
    as.raw(c(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)),
    as.raw(c(n, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)),
    nm
  )
  eocd <- as.raw(c(0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 1, 0, 1, 0))
  cd_size <- length(cd)
  cd_off <- length(lh)
  eocd <- c(
    eocd,
    as.raw(c(
      cd_size %% 256, (cd_size %/% 256) %% 256,
      (cd_size %/% 65536) %% 256, cd_size %/% 16777216,
      cd_off %% 256, (cd_off %/% 256) %% 256,
      (cd_off %/% 65536) %% 256, cd_off %/% 16777216,
      0, 0
    ))
  )
  c(lh, cd, eocd)
}

# manifeste factice : URL qui échouerait si elle était touchée
manifeste_factice <- function(fichier = "fichier-test.zip") {
  tibble::tibble(
    id = "test", source = "test", url = "https://example.invalid/x",
    fichier = fichier, vintage = "2023", date_reference = "2023-01-01",
    date_publication = "2026-06-30", licence = "lov2", note = "test",
    type = "fichier", vintage_basis = "declaree"
  )
}

# manifeste mixte : trois sources
# (issue #8)
# enregistrée « à traiter à la main ».
manifeste_mixte <- function() {
  tibble::tibble(
    id = c("a", "b", "c"),
    source = c("test", "test", "test"),
    url = c("https://example.invalid/a", "https://example.invalid/b",
            "https://example.invalid/c"),
    fichier = c("a.zip", "b.zip", "c.zip"),
    vintage = c("2023", "2023", "2023"),
    date_reference = c("2023-01-01", "2023-01-01", "2023-01-01"),
    date_publication = c("2026-06-30", "2026-06-30", "2026-06-30"),
    licence = c("lov2", "lov2", "lov2"),
    note = c("test", "test", "test"),
    vintage_basis = c("declaree", "declaree", "declaree")
  )
}

test_that("le manifeste liste les sources démographiques avec leurs métadonnées", {
  expect_s3_class(sources_pour(registre_agregats()[["population"]]$sources), "tbl_df")
  expect_true(all(c("id", "source", "url", "fichier", "vintage",
                    "date_reference", "date_publication", "licence", "note",
                    "type") %in%
                    names(sources_pour(registre_agregats()[["population"]]$sources))))
  expect_true(all(!duplicated(sources_pour(registre_agregats()[["population"]]$sources)$id)))
  expect_true(all(startsWith(sources_pour(registre_agregats()[["population"]]$sources)$url, "https://")))
  expect_true(all(sources_pour(registre_agregats()[["population"]]$sources)$licence == "lov2"))
  expect_true(all(!is.na(sources_pour(registre_agregats()[["population"]]$sources)$note)))

  # 4 sources : série historique (pop/superficie/soldes), ménages,
  # détail par âge (PRINC), base des EPCI.
  expect_equal(nrow(sources_pour(registre_agregats()[["population"]]$sources)), 4)
  expect_setequal(
    sources_pour(registre_agregats()[["population"]]$sources)$vintage,
    c(serie_historique = "2023", menages = "2023", age_detail = "2023",
      epci = "2025")
  )

  # mode de récupération (issue #8) : les 4 sources INSEE sont téléchargées —
  # téléchargement direct sans clé (vérifié en direct le 2026-08-03).
  # type de récupération (issue #13) : les 4 sources sont des « fichier » —
  # URL -> fichier, intégrité vérifiée (le type « api » arrive avec le pull
  # DPE, thème Habitat).
  expect_true(all(sources_pour(registre_agregats()[["population"]]$sources)$type == "fichier"))
})

test_that("verifier_fichier : un zip valide passe, un fichier corrompu non", {
  cache <- tempfile("cache-")
  dir.create(cache)
  on.exit(unlink(cache, recursive = TRUE))

  # zip valide (mini_zip) -> vrai
  bon <- file.path(cache, "bon.zip")
  writeBin(mini_zip(), bon)
  expect_true(verifier_fichier(bon))

  # fichier inexistant -> faux
  expect_false(verifier_fichier(file.path(cache, "absent.zip")))

  # fichier vide -> faux
  vide <- file.path(cache, "vide.zip")
  file.create(vide)
  expect_false(verifier_fichier(vide))

  # texte déguisé en zip (téléchargement partiel/corrompu) -> faux
  corrompu <- file.path(cache, "corrompu.zip")
  writeLines("pas un zip", corrompu)
  expect_false(verifier_fichier(corrompu))
})

test_that("download_sources est idempotent : un fichier intact est laissé intact", {
  cache <- tempfile("cache-")
  dir.create(cache)
  on.exit(unlink(cache, recursive = TRUE))

  # un zip valide déjà présent : l'URL factice ne doit jamais être touchée
  cible <- file.path(cache, "fichier-test.zip")
  writeBin(mini_zip(), cible)

  expect_no_error(download_sources(manifeste_factice(), cache))
  # intact : toujours un zip valide, même contenu
  expect_true(verifier_fichier(cible))
})

test_that("download_sources : un fichier corrompu existant arrête le run sous le verrou ACL (#1381)", {
  cache <- tempfile("cache-")
  dir.create(cache)
  on.exit(unlink(cache, recursive = TRUE))

  # un fichier corrompu déjà présent (texte déguisé en zip)
  cible <- file.path(cache, "fichier-test.zip")
  writeLines("deja telecharge mais corrompu", cible)

  # Décision #1381 : plus de unlink silencieux — le remplacement d'un fichier
  # existant du cache s'arrête bruyamment et nomme la procédure de déverrouillage.
  appelle <- 0
  local_mocked_bindings(
    telecharger_fichier = function(url, cible, ...) {
      appelle <<- appelle + 1
      writeBin(mini_zip(), cible)
    },
    .package = "lusk"
  )

  expect_error(
    download_sources(manifeste_factice(), cache),
    "set-data-acl.ps1 -Remove", fixed = TRUE
  )
  expect_equal(appelle, 0)  # aucun téléchargement tenté
  expect_identical(readLines(cible), "deja telecharge mais corrompu")  # intact
})

test_that("download_sources vérifie l'empreinte épinglée des sources", {
  cache <- tempfile("cache-")
  dir.create(cache)
  on.exit(unlink(cache, recursive = TRUE))

  contenu <- charToRaw("contenu autoritaire\n")
  chemin_reference <- tempfile("reference-")
  writeBin(contenu, chemin_reference)
  on.exit(unlink(chemin_reference), add = TRUE)
  con <- file(chemin_reference, "rb")
  empreinte <- paste(openssl::sha256(con))
  close(con)

  cible <- file.path(cache, "source.txt")
  writeLines("substitut", cible)
  manifeste <- tibble::tibble(
    id = "source_epinglee",
    source = "Source test",
    url = "https://example.invalid/source.txt",
    fichier = "source.txt",
    type = "fichier",
    sha256 = empreinte,
    vintage_basis = "declaree"
  )
  telecharge <- 0
  local_mocked_bindings(
    telecharger_fichier = function(url, cible, ...) {
      telecharge <<- telecharge + 1
      writeBin(contenu, cible)
    },
    .package = "lusk"
  )

  # Décision #1381 : une empreinte épinglée divergente sur un fichier EXISTANT
  # ne déclenche plus unlink + re-téléchargement silencieux — arrêt bruyant
  # nommant le déverrouillage ; les octets en place restent intacts.
  avant <- readBin(cible, "raw", n = file.size(cible))
  expect_error(
    download_sources(manifeste, cache),
    "set-data-acl.ps1 -Remove", fixed = TRUE
  )
  expect_equal(telecharge, 0)
  expect_identical(readBin(cible, "raw", n = file.size(cible)), avant)
})

test_that("download_sources : un échec réseau est retenté, puis échoue fort", {
  cache <- tempfile("cache-")
  dir.create(cache)
  on.exit(unlink(cache, recursive = TRUE))

  essais <- 0
  local_mocked_bindings(
    telecharger_fichier = function(url, cible, ...) {
      essais <<- essais + 1
      stop("panne réseau")
    },
    .package = "lusk"
  )

  expect_error(
    download_sources(manifeste_factice(), cache),
    "Téléchargement invalide après 2 essais"
  )
  expect_equal(essais, 2)          # retenté exactement une fois
  expect_false(file.exists(file.path(cache, "fichier-test.zip")))  # nettoyé
})

test_that("download_sources : un téléchargement qui échoue dans le staging ne laisse rien à la cible (#1381, revue)", {
  cache <- tempfile("cache-")
  dir.create(cache)
  on.exit(unlink(cache, recursive = TRUE))

  essais <- 0
  stagings_vus <- character(0)
  local_mocked_bindings(
    telecharger_fichier = function(url, cible, staging = dirname(cible),
                                    refuser_si_existe = FALSE) {
      essais <<- essais + 1
      stagings_vus <<- c(stagings_vus, staging)
      # La vraie couture : écriture atomique dans le staging DONNÉ par
      # l'appelant — l'échec en cours d'écriture nettoie le temporaire et la
      # cible n'est jamais créée (garantie d'origine, restaurée en revue).
      ecrire_atomique(
        function(temporaire) {
          writeLines("encore corrompu", temporaire)
          stop("panne en cours d'écriture")
        },
        cible, staging = staging, refuser_si_existe = refuser_si_existe
      )
    },
    .package = "lusk"
  )

  expect_error(
    download_sources(manifeste_factice(), cache),
    "Téléchargement invalide après 2 essais"
  )
  expect_equal(essais, 2)
  expect_false(file.exists(file.path(cache, "fichier-test.zip")))  # rien à la cible
  expect_length(stagings_vus, 2L)
  expect_false(any(dir.exists(stagings_vus)))  # staging retiré (vide) à chaque essai
})

test_that("download_sources câble staging + refus jusqu'à tirer_source (#1381, revue)", {
  cache <- tempfile("cache-cablage-")
  dir.create(cache)
  on.exit(unlink(cache, recursive = TRUE))

  vu <- new.env(parent = emptyenv())
  local_mocked_bindings(
    tirer_source = function(type, manifest, i, cible, staging = dirname(cible),
                             refuser_si_existe = FALSE) {
      vu$type <- type
      vu$staging <- staging
      vu$refuser <- refuser_si_existe
      vu$i <- i
      writeBin(mini_zip(), cible)
      invisible(NULL)
    },
    .package = "lusk"
  )

  statuts <- download_sources(manifeste_factice(), cache)

  expect_equal(statuts$status, "frais")
  expect_identical(vu$type, "fichier")
  expect_identical(
    normalizePath(vu$staging, winslash = "/", mustWork = FALSE),
    normalizePath(dossier_staging_cache(cache), winslash = "/", mustWork = FALSE)
  )
  expect_true(vu$refuser)
})

test_that("tirer_api refuse AVANT le pull quand la cible existe (#1381, revue)", {
  racine <- tempfile("api-refus-")
  dir.create(racine)
  on.exit(unlink(racine, recursive = TRUE))
  cible <- file.path(racine, "dpe_22.rds")
  writeLines("existant", cible)

  etat <- new.env(parent = emptyenv())
  etat$appele <- FALSE
  expect_error(
    tirer_api(
      function() {
        etat$appele <- TRUE
        tibble::tibble(x = 1)
      },
      cible, refuser_si_existe = TRUE
    ),
    "set-data-acl.ps1 -Remove", fixed = TRUE
  )
  expect_false(etat$appele)  # aucun pull coûteux pour un refus certain
  expect_identical(readLines(cible), "existant")

  # Sans refus explicite : le pull tourne et la cible est remplacée.
  invisible(tirer_api(function() tibble::tibble(x = 2), cible))
  expect_equal(readRDS(cible)$x, 2)
})


test_that("download_sources télécharge toutes les sources déclarées", {
  cache <- tempfile("cache-")
  dir.create(cache)
  on.exit(unlink(cache, recursive = TRUE))

  local_mocked_bindings(
    telecharger_fichier = function(url, cible, ...) writeBin(mini_zip(), cible),
    .package = "lusk"
  )

  statuts <- download_sources(manifeste_mixte(), cache)

  expect_true(file.exists(file.path(cache, "a.zip")))
  expect_true(file.exists(file.path(cache, "b.zip")))
  expect_true(file.exists(file.path(cache, "c.zip")))
  expect_equal(statuts$id, c("a", "b", "c"))
  expect_equal(statuts$status, c("frais", "frais", "frais"))
})
