# Lockfile de sources et résolveur unique (issue #1103) -------------------------
# Contrats testés sans réseau ni données réelles :
#   - des octets verrouillés publient un vintage DÉTERMINISTE (sans horloge) ;
#   - une source absente du lockfile est résolue mais signalée « sans référence »;
#   - une dérive d'octets est ADOPTÉE (cron), jamais une erreur de pin ;
#   - le vintage vient de la base déclarée (date_maj, timestamp PBF, achat) ;
#   - le digest du run est écrit une fois et réutilisé.

octets_fixture <- function(texte) charToRaw(texte)

empreinte_fixture <- function(contenu) {
  f <- tempfile("empreinte-")
  writeBin(contenu, f)
  on.exit(unlink(f), add = TRUE)
  con <- file(f, "rb")
  on.exit(close(con), add = TRUE)
  paste(openssl::sha256(con))
}

lock_fixture <- function(enregistrements = list()) {
  p <- tempfile("sources-lock-")
  ecrire_lock(enregistrements, p)
  p
}

pb_varint <- function(x) {
  r <- as.numeric(x)
  out <- raw(0)
  while (r >= 128) {
    out <- c(out, as.raw(r %% 128 + 128))
    r <- floor(r / 128)
  }
  c(out, as.raw(r))
}
pb_entier <- function(champ, valeur) c(pb_varint(champ * 8), pb_varint(valeur))
pb_octets <- function(champ, valeur) c(pb_varint(champ * 8 + 2), pb_varint(length(valeur)), valeur)
pb_be32 <- function(x) as.raw(c(
  (x %/% 2^24) %% 256, (x %/% 2^16) %% 256, (x %/% 2^8) %% 256, x %% 256
))

pbf_fixture <- function(timestamp = 1794864156, compresse = TRUE) {
  header <- pb_entier(32L, timestamp)
  contenu_blob <- if (compresse) memCompress(header, type = "gzip") else header
  blob <- c(
    pb_entier(2L, length(header)),
    if (compresse) pb_octets(3L, contenu_blob) else pb_octets(1L, contenu_blob)
  )
  blob_header <- c(pb_octets(1L, charToRaw("OSMHeader")), pb_entier(3L, length(blob)))
  c(pb_be32(length(blob_header)), blob_header, blob)
}

test_that("des octets verrouillés publient un vintage identique à deux horloges", {
  contenu <- octets_fixture("octets épinglés\n")
  h <- empreinte_fixture(contenu)
  verrouille <- list(list(
    source_id = "osm_reseaux", url = "https://example.invalid/osm",
    sha256 = h, bytes = length(contenu), acquired_at = "2026-11-18",
    vintage_basis = "contenu_timestamp", vintage = "2026-11",
    date_reference = "2026-11-16"
  ))
  lock <- lock_fixture(verrouille)
  resoudre <- function(jour) {
    cache <- tempfile("cache-lock-")
    r <- resoudre_source(
      id = "osm_reseaux", url = "https://example.invalid/osm",
      fichier = "extrait.pbf", cache = cache, lock = lock,
      horloge = as.Date(jour), vintage_basis = "contenu_timestamp",
      tirer = function(url, cible) writeBin(contenu, cible)
    )
    unlink(cache, recursive = TRUE)
    r
  }
  a <- resoudre("2026-11-18")
  b <- resoudre("2027-03-09")
  expect_true(a$verrouille)
  expect_identical(a$vintage, b$vintage)
  expect_identical(a$date_reference, b$date_reference)
  expect_identical(a$acquired_at, b$acquired_at)
  expect_identical(a$vintage, "2026-11")
  expect_identical(a$date_reference, "2026-11-16")
})

test_that("une source absente du lockfile est résolue et signalée sans référence", {
  cache <- tempfile("cache-sans-ref-")
  r <- resoudre_source(
    id = "source_nouvelle", url = "https://example.invalid/nouvelle",
    fichier = "nouvelle.csv", cache = cache, lock = lock_fixture(),
    horloge = as.Date("2026-11-18"), vintage_basis = "telechargement",
    reference_declaree = "2026-11-18",
    # #1108 : un CSV de cache doit être structurellement valide (newline final)
    tirer = function(url, cible) writeBin(octets_fixture("flux roulant\n"), cible)
  )
  expect_true(r$sans_reference)
  expect_false(r$verrouille)
  expect_identical(r$vintage, "2026-11")
  expect_identical(r$date_reference, "2026-11-18")
  expect_identical(r$digest$source_id, "source_nouvelle")
  unlink(cache, recursive = TRUE)
})

test_that("une dérive d'octets est adoptée sans erreur de pin", {
  cache <- tempfile("cache-derive-")
  h_old <- empreinte_fixture(octets_fixture("vieux octets"))
  lock <- lock_fixture(list(list(
    source_id = "flux", url = "https://example.invalid/flux", sha256 = h_old,
    bytes = 12, acquired_at = "2026-01-01", vintage_basis = "telechargement",
    vintage = "2026-01", date_reference = "2026-01-01"
  )))
  r <- resoudre_source(
    id = "flux", url = "https://example.invalid/flux", fichier = "flux.bin",
    cache = cache, lock = lock, horloge = as.Date("2026-11-18"),
    vintage_basis = "telechargement",
    tirer = function(url, cible) writeBin(octets_fixture("nouveaux octets du flux"), cible)
  )
  expect_false(r$verrouille)
  expect_false(r$sans_reference)
  expect_identical(r$vintage, "2026-11")
  expect_identical(r$acquired_at, "2026-11-18")
  unlink(cache, recursive = TRUE)
})

test_that("un fichier réutilisé porte sa date de modification", {
  cache <- tempfile("cache-mtime-")
  dir.create(cache, recursive = TRUE)
  cible <- file.path(cache, "deja-la.csv")
  writeBin(octets_fixture("déjà téléchargé\n"), cible)
  Sys.setFileTime(cible, as.POSIXct("2026-10-02T12:00:00", tz = "UTC"))
  r <- resoudre_source(
    id = "mtime", url = "https://example.invalid/x", fichier = "deja-la.csv",
    cache = cache, lock = lock_fixture(), vintage_basis = "telechargement",
    reference_declaree = "2026-10-02",
    tirer = function(url, cible) stop("aucun téléchargement attendu")
  )
  expect_identical(r$acquired_at, "2026-10-02")
  expect_identical(r$date_reference, "2026-10-02")
  unlink(cache, recursive = TRUE)
})

test_that("le vintage des bornes vient de la date maximale du contenu", {
  cache <- tempfile("cache-bornes-")
  csv <- charToRaw(paste0(
    "id_station_itinerance;date_maj\n",
    "STIF-1;2026-07-12\nSTIF-2;2026-11-16\nSTIF-3;2026-09-30\n"
  ))
  r <- resoudre_source(
    id = "bornes-recharges", url = "https://example.invalid/bornes",
    fichier = "bornes.csv", cache = cache, lock = lock_fixture(),
    horloge = as.Date("2026-11-18"), vintage_basis = "contenu_date",
    tirer = function(url, cible) writeBin(csv, cible)
  )
  expect_identical(r$vintage_basis, "contenu_date")
  expect_identical(r$date_reference, "2026-11-16")
  expect_identical(r$vintage, "2026-11")
  unlink(cache, recursive = TRUE)
})

test_that("le vintage ORT vient de l'actualisation maximale des lignes lues (#1113)", {
  fixture <- testthat::test_path("fixtures", "programmes-ort-vintage-fixture.xlsx")
  # Le lecteur garde la date PAR LIGNE (2026-10-02 / 2026-11-05) et l'extracteur
  # ne retourne que la plus récente — sans réimplémenter le parsing du XLSX.
  expect_equal(lire_ort(fixture)$actualisation, c("2026-10-02", "2026-11-05"))
  expect_identical(deriver_actualisation_ort(fixture), as.Date("2026-11-05"))
  cache <- tempfile("cache-ort-")
  dir.create(cache, recursive = TRUE)
  dir.create(dossier_digests_cache(cache), recursive = TRUE, showWarnings = FALSE)
  fichier <- "programmes-ort-vintage-fixture.xlsx"
  file.copy(fixture, file.path(cache, fichier))

  # Le chemIN RÉEL : le résolveur dérive le vintage via le registre des
  # extracteurs, qui réutilise lire_ort() (jamais une réimplémentation du XLSX).
  r <- resoudre_source(
    id = "ort", url = "https://example.invalid/ort",
    fichier = fichier, cache = cache, lock = lock_fixture(),
    horloge = as.Date("2026-11-18"), vintage_basis = "contenu_date",
    tirer = function(url, cible) stop("aucun téléchargement attendu")
  )
  expect_identical(r$vintage_basis, "contenu_date")
  expect_identical(r$date_reference, "2026-11-05")
  expect_identical(r$vintage, "2026-11")

  # Le digest du run est réutilisé par la table publiée : la version est la
  # dérivée, la référence est la date d'actualisation maximale, et la publication
  # reste NA (ORT n'a pas de date de publication inventée).
  manifest <- sources_pour(registre_agregats()[["membres_programmes"]]$sources)[sources_pour(registre_agregats()[["membres_programmes"]]$sources)$id == "ort", ]
  manifest$fichier <- fichier
  v <- vintages_depuis_manifest(manifest, cache = cache, lock = lock_fixture())
  expect_identical(v$version, "2026-11")
  expect_identical(v$date_reference, "2026-11-05")
  expect_true(is.na(v$date_publication))
  unlink(cache, recursive = TRUE)
})

test_that("une source contenu_date sans extracteur est une erreur de contrat (#1113)", {
  expect_error(
    deriver_vintage(
      tempfile("ort-sans-extracteur-"), as.Date("2026-11-18"),
      vintage_basis = "contenu_date", id = "source_sans_extracteur"
    ),
    "Aucun extracteur de date de contenu"
  )
})

test_that("le vintage OSM vient du HeaderBlock PBF compressé (champ 32)", {
  octets <- pbf_fixture(1794864156, compresse = TRUE)
  r <- resoudre_source(
    id = "osm_reseaux", url = "https://example.invalid/osm",
    fichier = "extrait.pbf", cache = tempfile("cache-pbf-"), lock = lock_fixture(),
    horloge = as.Date("2026-11-18"), vintage_basis = "contenu_timestamp",
    tirer = function(url, cible) writeBin(octets, cible)
  )
  expect_identical(r$vintage_basis, "contenu_timestamp")
  expect_identical(r$date_reference, "2026-11-16")
})

test_that("le HeaderBlock PBF non compressé (champ raw) est aussi lu", {
  octets <- pbf_fixture(1794864156, compresse = FALSE)
  r <- resoudre_source(
    id = "osm_brut", url = "https://example.invalid/osm",
    fichier = "extrait.pbf", cache = tempfile("cache-pbf-brut-"), lock = lock_fixture(),
    horloge = as.Date("2026-11-18"), vintage_basis = "contenu_timestamp",
    tirer = function(url, cible) writeBin(octets, cible)
  )
  expect_identical(r$date_reference, "2026-11-16")
})

test_that("un OSM sans timestamp lisible retombe sur la date de téléchargement", {
  r <- resoudre_source(
    id = "osm_sans_timestamp", url = "https://example.invalid/osm",
    fichier = "extrait.pbf", cache = tempfile("cache-pbf-vide-"), lock = lock_fixture(),
    horloge = as.Date("2026-11-18"), vintage_basis = "contenu_timestamp",
    reference_declaree = "2026-11-18",
    tirer = function(url, cible) writeBin(charToRaw("pas de header"), cible)
  )
  expect_identical(r$vintage_basis, "telechargement")
  expect_identical(r$date_reference, "2026-11-18")
})

test_that("une source declaree garde son vintage de contrat", {
  # #1360 PR3 : l'id fixture était « rp_emploi » (source quittée du thème) —
  # un id synthétique neutre exerce la même règle declaree.
  r <- resoudre_source(
    id = "source_declaree_fixture", url = "https://example.invalid/rp",
    fichier = "rp.bin", cache = tempfile("cache-declaree-"), lock = lock_fixture(),
    horloge = as.Date("2027-01-01"), vintage_basis = "declaree",
    vintage_declare = "2023", reference_declaree = "2023-01-01",
    tirer = function(url, cible) writeBin(octets_fixture("rp"), cible)
  )
  expect_identical(r$vintage, "2023")
  expect_identical(r$date_reference, "2023-01-01")
  expect_identical(r$vintage_basis, "declaree")
})

test_that("une source declaree garde une date déclarée NA, sans date inventée (ADR-0048)", {
  # Déclaré NA explicite : la date reste NA, jamais le jour d'acquisition.
  d_na <- deriver_vintage(
    tempfile("declaree-na-"), as.Date("2026-11-18"),
    vintage_basis = "declaree", vintage_declare = "2026-v1",
    reference_declaree = NA_character_
  )
  expect_identical(d_na$vintage, "2026-v1")
  expect_true(is.na(d_na$date_reference))
  expect_identical(d_na$vintage_basis, "declaree")
  # Date déclarée : conservée telle quelle.
  d_date <- deriver_vintage(
    tempfile("declaree-date-"), as.Date("2026-11-18"),
    vintage_basis = "declaree", vintage_declare = "2026-v1",
    reference_declaree = "2026-09-30"
  )
  expect_identical(d_date$date_reference, "2026-09-30")
  # Déclaration absente (NULL ou zéro-longueur) : repli sur l'horloge.
  expect_identical(
    deriver_vintage(
      tempfile("declaree-abs-"), as.Date("2026-11-18"),
      vintage_basis = "declaree", reference_declaree = NULL
    )$date_reference,
    "2026-11-18"
  )
  expect_identical(
    deriver_vintage(
      tempfile("declaree-zero-"), as.Date("2026-11-18"),
      vintage_basis = "declaree", reference_declaree = character(0)
    )$date_reference,
    "2026-11-18"
  )
  # Chemin réel du résolveur : le digest porte NA, pas le jour d'acquisition.
  r <- resoudre_source(
    id = "source_declaree_sans_date", url = "https://example.invalid/na",
    fichier = "na.bin", cache = tempfile("cache-declaree-na-"),
    lock = lock_fixture(), horloge = as.Date("2026-11-18"),
    vintage_basis = "declaree", vintage_declare = "2026-v1",
    reference_declaree = NA_character_,
    tirer = function(url, cible) writeBin(octets_fixture("octets"), cible)
  )
  expect_true(is.na(r$date_reference))
  expect_true(is.na(r$digest$date_reference))
})

test_that("le digest est écrit une seule fois dans le sidecar du cache", {
  cache <- tempfile("cache-digest-")
  contenu <- octets_fixture("contenu haché une fois\n")
  r <- resoudre_source(
    id = "hachage", url = "https://example.invalid/x", fichier = "x.bin",
    cache = cache, lock = lock_fixture(), horloge = as.Date("2026-11-18"),
    vintage_basis = "telechargement",
    tirer = function(url, cible) writeBin(contenu, cible)
  )
  sidecar <- lire_digest_cache("hachage", cache)
  expect_equal(sidecar, r$digest)
  expect_identical(sidecar$sha256, empreinte_fixture(contenu))
  unlink(cache, recursive = TRUE)
})

test_that("le lockfile commité est intègre et couvre tout le run verrouillé", {
  # #1128 : depuis le relock complet (#1105), le lockfile ne contient plus
  # « exactement trois » empreintes mais TOUTES les sources digérées du run.
  # Le contrat porte désormais sur l'intégrité de chaque entrée et sur la
  # conservation des trois empreintes fondatrices (#1105 les laisse telles
  # quelles), jamais sur un nombre figé de trois ni sur une date d'acquisition
  # uniforme : les sources ont été acquises à des jours différents du run.
  l <- lire_lock()
  expect_gte(length(l), 60L)
  expect_true(all(c("osm_reseaux", "korrigo", "bornes-recharges") %in% names(l)))

  # les trois enregistrements fondateurs gardent leur empreinte d'origine
  expect_equal(l$osm_reseaux$sha256,
               "fb8e00775d77f39f4c68ad5ac4b20d5589383734308ba5579d286c9f3e010704")
  expect_equal(l$osm_reseaux$bytes, 330755575)
  expect_equal(l$osm_reseaux$date_reference, "2026-11-16")
  expect_equal(l$osm_reseaux$vintage_basis, "contenu_timestamp")
  expect_equal(l$`bornes-recharges`$sha256,
               "733a0e8caadc28c29ddaab548d3d6b1d60d4a332d6de7530048a34e5b6629dc0")
  expect_equal(l$`bornes-recharges`$date_reference, "2026-11-11")
  expect_equal(l$`bornes-recharges`$vintage_basis, "contenu_date")
  expect_equal(l$korrigo$sha256,
               "321ded4dba4292b64ca35f1b73f9d820938b189ebc6e07165f79ca58aace2be0")
  expect_equal(l$korrigo$date_reference, "2026-11-18")
  expect_equal(l$korrigo$acquired_at, "2026-11-18")

  # intégrité de CHAQUE entrée verrouillée : identifiant, empreinte, octets,
  # horloge d'acquisition et base de vintage déclarée — aucune entrée ne peut
  # être un littéral ou un enregistrement tronqué.
  for (id in names(l)) {
    e <- l[[id]]
    expect_identical(as.character(e$source_id), id, info = id)
    expect_true(grepl("^[0-9a-f]{64}$", as.character(e$sha256)), info = id)
    expect_true(is.numeric(e$bytes) && e$bytes > 0, info = id)
    expect_true(grepl("^[0-9]{4}-[0-9]{2}-[0-9]{2}$", as.character(e$acquired_at)),
                info = id)
    expect_true(e$vintage_basis %in% BASIS_VINTAGE, info = id)
    expect_true(is.character(e$vintage) && nzchar(e$vintage), info = id)
    # une base dérivée atteste un mois YYYY-MM ; une base declaree garde son
    # millésime déclaré (qui peut être une année ou une étiquette éditoriale).
    if (e$vintage_basis %in% BASIS_VINTAGE_DERIVES) {
      expect_true(grepl("^[0-9]{4}-[0-9]{2}$", as.character(e$vintage)), info = id)
    }
  }
})

test_that("un sidecar n'est pas cru quand le fichier du cache a changé", {
  cache <- tempfile("cache-invalidation-")
  dir.create(cache, recursive = TRUE)
  cible <- file.path(cache, "flux.bin")
  writeBin(octets_fixture("anciens octets\n"), cible)
  Sys.setFileTime(cible, as.POSIXct("2026-01-01T12:00:00", tz = "UTC"))
  r1 <- resoudre_source(
    id = "invalidation", url = "https://example.invalid/flux",
    fichier = "flux.bin", cache = cache, lock = lock_fixture(),
    horloge = as.Date("2026-01-01"), vintage_basis = "telechargement",
    reference_declaree = "2026-01-01",
    tirer = function(url, cible) stop("aucun téléchargement attendu")
  )
  expect_identical(lire_digest_cache("invalidation", cache, "flux.bin")$sha256,
                   r1$sha256)

  # Le fichier est remplacé (contenu ET mtime différents) sans passer par le
  # résolveur : son ancien digest ne doit plus être cru.
  writeBin(octets_fixture("nouveaux octets完全不同\n"), cible)
  Sys.setFileTime(cible, as.POSIXct("2027-02-03T12:00:00", tz = "UTC"))
  expect_null(lire_digest_cache("invalidation", cache, "flux.bin"))

  r2 <- resoudre_source(
    id = "invalidation", url = "https://example.invalid/flux",
    fichier = "flux.bin", cache = cache, lock = lock_fixture(),
    horloge = as.Date("2027-02-03"), vintage_basis = "telechargement",
    reference_declaree = "2027-02-03",
    tirer = function(url, cible) stop("aucun téléchargement attendu")
  )
  expect_false(identical(r2$sha256, r1$sha256))
  expect_identical(r2$acquired_at, "2027-02-03")
  expect_identical(lire_digest_cache("invalidation", cache, "flux.bin")$sha256,
                   r2$sha256)
})

test_that("vintages_depuis_manifest ignore un sidecar devenu périmé", {
  cache <- tempfile("cache-vintage-invalidation-")
  dir.create(cache, recursive = TRUE)
  cible <- file.path(cache, "flux.bin")
  writeBin(octets_fixture("v1\n"), cible)
  Sys.setFileTime(cible, as.POSIXct("2026-01-01T12:00:00", tz = "UTC"))
  resoudre_source(
    id = "korrigo", url = "https://example.invalid/korrigo",
    fichier = "flux.bin", cache = cache, lock = lock_fixture(),
    horloge = as.Date("2026-01-01"), vintage_basis = "telechargement",
    reference_declaree = "2026-01-01",
    tirer = function(url, cible) stop("aucun téléchargement attendu")
  )
  writeBin(octets_fixture("v2 beaucoup plus long\n"), cible)
  Sys.setFileTime(cible, as.POSIXct("2027-02-03T12:00:00", tz = "UTC"))
  m <- MANIFEST_KORRIGO
  m$fichier <- "flux.bin"
  v <- vintages_depuis_manifest(m, cache = cache, lock = tempfile("lock-vide-"))
  # Pas de digest fiable : le vintage déclaré reste publié (jamais un faux).
  expect_equal(v$version, m$vintage)
})

test_that("relock_sources réécrit les enregistrements depuis un run, atomiquement", {
  run_dir <- tempfile("run-relock-")
  dir.create(run_dir)
  digests <- list(
    osm_reseaux = list(
      source_id = "osm_reseaux", url = "https://example.invalid/osm",
      sha256 = paste(rep("c", 64), collapse = ""), bytes = 42,
      acquired_at = "2027-01-06", vintage_basis = "contenu_timestamp",
      vintage = "2027-01", date_reference = "2027-01-05"
    )
  )
  ecrire_digests_source(digests, file.path(run_dir, NOM_DIGESTS))
  lock <- tempfile("lock-relock-")
  ecrire_lock(lire_lock(), lock)
  avant <- lire_lock(lock)

  relock_sources(run_dir, "osm_reseaux", lock)
  apres <- lire_lock(lock)
  expect_identical(apres$osm_reseaux$sha256, digests$osm_reseaux$sha256)
  expect_identical(apres$osm_reseaux$acquired_at, "2027-01-06")
  expect_identical(apres$osm_reseaux$vintage, "2027-01")
  # les autres enregistrements sont inchangés
  expect_identical(apres$korrigo$sha256, avant$korrigo$sha256)
})

test_that("une écriture atomique du lockfile qui échoue laisse l'ancien fichier", {
  p <- tempfile("lock-atomique-")
  ecrire_lock(list(list(source_id = "a", sha256 = "old")), p)
  avant <- readLines(p, warn = FALSE)
  err <- tryCatch(
    ecrire_atomique(function(temporaire) stop("panne"), p),
    error = function(e) e
  )
  expect_s3_class(err, "error")
  expect_identical(readLines(p, warn = FALSE), avant)
})

test_that("resoudre_source refuse bruyamment de remplacer un fichier corrompu existant (#1381)", {
  cache <- tempfile("cache-verrou-")
  dir.create(cache)
  on.exit(unlink(cache, recursive = TRUE))
  cible <- file.path(cache, "fichier.zip")
  writeLines("corrompu", cible)
  avant <- readBin(cible, "raw", n = file.size(cible))

  appels <- 0
  expect_error(
    resoudre_source(
      id = "flux", url = "https://example.invalid/flux", fichier = "fichier.zip",
      cache = cache, lock = lock_fixture(), horloge = as.Date("2026-11-18"),
      vintage_basis = "telechargement",
      tirer = function(url, cible) {
        appels <<- appels + 1
        writeBin(octets_fixture("octets frais"), cible)
      }
    ),
    "set-data-acl.ps1 -Remove", fixed = TRUE
  )
  expect_equal(appels, 0)  # tirer jamais appelé : aucun unlink silencieux
  expect_identical(readBin(cible, "raw", n = file.size(cible)), avant)
})

test_that("les sidecars de digests vivent à côté du cache, jamais dedans (#1381)", {
  racine <- tempfile("digests-hors-cache-")
  cache <- file.path(racine, "raw")
  dir.create(cache, recursive = TRUE)
  on.exit(unlink(racine, recursive = TRUE))

  chemin_egal <- function(a, b) {
    expect_identical(
      normalizePath(a, winslash = "/", mustWork = FALSE),
      normalizePath(b, winslash = "/", mustWork = FALSE)
    )
  }
  chemin_egal(dossier_digests_cache(cache), file.path(racine, ".digests-cache"))
  chemin_egal(
    chemin_digest_cache("flux", cache),
    file.path(racine, ".digests-cache", "flux.json")
  )
  chemin_egal(
    chemin_digests_cache(cache),
    file.path(racine, ".digests-cache", NOM_DIGESTS)
  )
  chemin_egal(dossier_extrait_cache(cache), file.path(racine, "extracted"))

  digest <- list(
    source_id = "flux", url = "https://example.invalid/flux",
    sha256 = "abc123", fichier = "flux.bin"
  )
  ecrire_digest_cache(digest, cache)
  expect_true(file.exists(file.path(racine, ".digests-cache", "flux.json")))
  expect_false(file.exists(file.path(cache, ".digests", "flux.json")))
  lu <- lire_digest_cache("flux", cache)
  expect_identical(lu$source_id, "flux")
})
