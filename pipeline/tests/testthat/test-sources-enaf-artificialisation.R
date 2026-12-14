# test-sources-enaf-artificialisation ---------------------------------------------------------
# Les fragments de sources ENAF/artificialisation (ex-manifeste du thème Milieux, éclaté par famille en S7 P0) (issue #171, étendu par #234, amendé par #243) :
# la source CONSOENAF — le jeu Cerema « Consommation d'espaces naturels,
# agricoles et forestiers du 1er janvier 2011 au 1er janvier 2025 » (data.gouv.fr,
# Licence Ouverte 2.0, mises à jour annuelles, COG 2025) — plus la base des EPCI
# partagée (le référentiel commune -> EPCI -> département -> région que la
# table des territoires consomme ; le même id/URL que Population/Habitat — le
# cache idempotent évite le re-téléchargement), la série historique du
# recensement (la source partagée de la population, #174) et les HUIT archives
# d'état OCS-GE « surfaces artificialisées » (issue #234, amendement #243 —
# ADR-0017 : le DIFF sort, l'ÉTAT millésimé entre) — deux millésimes par
# département breton (22 : 2021/2025 · 29 : 2021/2024 · 35 : 2020/2023 · 56 :
# 2022/2024), Licence Ouverte 2.0, chacune avec SA référence (le millésime) et
# SA publication (les dates vérifiées dans l'API Géoplateforme, 2026-08-09).
# La discipline des fragments (issue #13) : une ligne par source, chaque source
# garde SON vintage, SA référence et SA publication — aucun alignement de date.

test_that("Sources ENAF/artificialisation (registre) : les QUATORZE sources, les 11 colonnes standard", {
  m <- sources_pour(registre_agregats()[["milieux"]]$sources)

  expect_s3_class(m, "tbl_df")
  expect_equal(nrow(m), 14L)
  expect_equal(nrow(m), length(unique(m$id)))
  expect_setequal(m$id, c("epci", "consoenaf", "serie_historique",
                          "ocsge_artificialisation_22_2021",
                          "ocsge_artificialisation_22_2025",
                          "ocsge_artificialisation_29_2021",
                          "ocsge_artificialisation_29_2024",
                          "ocsge_artificialisation_35_2020",
                          "ocsge_artificialisation_35_2023",
                          "ocsge_artificialisation_56_2022",
                          "ocsge_artificialisation_56_2024",
                          "ocsge_patch_correctif_22",
                          "ocsge_patch_correctif_29",
                          "ocsge_patch_correctif_56"))

  expect_true(all(c("id", "source", "url", "fichier", "vintage",
                    "date_reference", "date_publication", "licence",
                    "note", "mode", "type") %in% names(m)))

  # les quatorze sources sont des fichiers téléchargeables en cron (des jeux
  # officiels ouverts — jamais un portage à la main), Licence Ouverte 2.0
  expect_true(all(m$type == "fichier"))
  expect_true(all(m$mode == "cron"))
  expect_true(all(m$licence == "lov2"))
  # chaque source garde SON vintage : aucune colonne d'alignement de date
  expect_false(any(grepl("align", tolower(names(m)))))
})

test_that("Sources ENAF/artificialisation (registre) : la source CONSOENAF épinglée — la ressource CSV conso_com.csv du jeu data.gouv", {
  conso <- sources_pour(registre_agregats()[["milieux"]]$sources)[sources_pour(registre_agregats()[["milieux"]]$sources)$id == "consoenaf", ]

  # LA ressource : le CSV conso_com.csv du jeu data.gouv (id
  # b258feec-f8ff-4e0a-93b3-baf1fe46ef66, mise en ligne du 24/07/2026) — jamais
  # le classeur, jamais les gpkg géométriques (conso_com_*.gpkg)
  expect_equal(conso$fichier, "conso-com.csv")
  expect_true(grepl("static.data.gouv.fr/resources/", conso$url))
  expect_true(grepl("20260724-142909/conso-com.csv", conso$url))
  expect_equal(conso$vintage, "2025")
  expect_equal(conso$date_reference, "2025-01-01")   # la fenêtre 2011-2025 (au 1er janvier 2025)
  expect_equal(conso$date_publication, "2026-07-24") # la mise en ligne après le recalcul

  # la source EPCI partagée garde SA forme (la référence, la publication NA)
  epci <- sources_pour(registre_agregats()[["milieux"]]$sources)[sources_pour(registre_agregats()[["milieux"]]$sources)$id == "epci", ]
  expect_equal(epci$fichier, "epci_au_01-01-2025.zip")
  expect_equal(epci$vintage, "2025")
  expect_equal(epci$date_reference, "2025-01-01")
  expect_true(is.na(epci$date_publication))
})

test_that("Sources ENAF/artificialisation (registre) : la note CONSOENAF documente licence, vintage annuel, recalcul 24/07/2026 et l'anomalie m²/ha", {
  note <- sources_pour(registre_agregats()[["milieux"]]$sources)$note[sources_pour(registre_agregats()[["milieux"]]$sources)$id == "consoenaf"]

  expect_true(grepl("Licence Ouverte", note))
  expect_true(grepl("annuel", note, ignore.case = TRUE))
  # le recalcul des ratios annoncé par le jeu (la description data.gouv du
  # 24/07/2026) — capturé dans la note, jamais silencieusement ignoré
  expect_true(grepl("24/07/2026", note))
  expect_true(grepl("recalcul", note))
  # l'anomalie d'unité : le dictionnaire dit hectares, le fichier distribue
  # des m² (vérifié via artcom1125, docs/research/zan-rennes.md)
  expect_true(grepl("m²", note))
  expect_true(grepl("hectare", note))
})

test_that("Sources ENAF/artificialisation (registre) : la série historique du recensement est la source partagée de la population", {
  serie <- sources_pour(registre_agregats()[["milieux"]]$sources)[sources_pour(registre_agregats()[["milieux"]]$sources)$id == "serie_historique", ]

  # le MÊME id/URL/fichier que la population (population_serie.R) — le cache
  # idempotent évite le re-téléchargement ; la règle de source d'ADR-0014
  pop <- sources_pour(registre_agregats()[["population"]]$sources)[sources_pour(registre_agregats()[["population"]]$sources)$id == "serie_historique", ]
  expect_equal(serie$url, pop$url)
  expect_equal(serie$fichier, "DS_RP_SERIE_HISTORIQUE_2023_CSV_FR.zip")
  expect_equal(serie$vintage, "2023")
  expect_equal(serie$date_reference, "2023-01-01")
  expect_equal(serie$date_publication, "2026-06-30")

  # la note documente la règle de source (jamais les populations embarquées de
  # CONSOENAF) et la règle des deux horloges (la fenêtre dérivée, jamais codée
  # en dur)
  expect_true(grepl("série historique", serie$note, ignore.case = TRUE))
  expect_true(grepl("jamais des champs embarqués", serie$note,
                    ignore.case = TRUE))
})

test_that("Sources ENAF/artificialisation (registre) : les HUIT archives d'état — deux millésimes par département, le produit millésimé « surfaces artificialisées », Licence Ouverte 2.0", {
  ids <- c(
    paste0("ocsge_artificialisation_22_", c(2021, 2025)),
    paste0("ocsge_artificialisation_29_", c(2021, 2024)),
    paste0("ocsge_artificialisation_35_", c(2020, 2023)),
    paste0("ocsge_artificialisation_56_", c(2022, 2024))
  )
  for (id in ids) {
    ligne <- sources_pour(registre_agregats()[["milieux"]]$sources)[sources_pour(registre_agregats()[["milieux"]]$sources)$id == id, ]
    expect_equal(nrow(ligne), 1L, info = id)
    expect_true(grepl("OCS GE", ligne$source), info = id)
    expect_true(grepl("millésime", ligne$source), info = id)
    expect_true(grepl("data.geopf.fr/telechargement/download/OCSGE-ARTIFICIALISATION/",
                      ligne$url), info = id)
    expect_equal(ligne$licence, "lov2", info = id)
    expect_equal(ligne$mode, "cron", info = id)
    expect_equal(ligne$type, "fichier", info = id)
    expect_true(grepl("[.]7z$", ligne$fichier), info = id)
    expect_false(is.na(ligne$date_reference), info = id)
    expect_false(is.na(ligne$date_publication), info = id)
  }

  # le produit millésimé « surfaces artificialisées » épinglé — le motif
  # OCS-GE_2-0_ARTIFICIALISATION_GPKG_LAMB93_D0XX_{YYYY}-01-01, jamais le
  # différentiel (le DIFF est sorti du manifeste par l'amendement #243)
  spec <- tibble::tribble(
    ~dep, ~millesime, ~date_publication,
    "22", "2021", "2025-09-12",
    "22", "2025", "2026-07-03",
    "29", "2021", "2025-03-07",
    "29", "2024", "2026-06-12",
    "35", "2020", "2026-03-03",
    "35", "2023", "2026-03-04",
    "56", "2022", "2025-03-07",
    "56", "2024", "2026-06-10"
  )
  for (i in seq_len(nrow(spec))) {
    dep <- spec$dep[i]
    mill <- spec$millesime[i]
    id <- paste0("ocsge_artificialisation_", dep, "_", mill)
    ligne <- sources_pour(registre_agregats()[["milieux"]]$sources)[sources_pour(registre_agregats()[["milieux"]]$sources)$id == id, ]
    motif <- paste0("OCS-GE_2-0_ARTIFICIALISATION_GPKG_LAMB93_D0", dep, "_",
                    mill, "-01-01[.]7z$")
    expect_true(grepl(motif, ligne$fichier), info = id)
    # le vintage : le millésime lui-même (l'ÉTAT porte son année, jamais la fin
    # d'une fenêtre différentielle) ; la référence = le 1er janvier du millésime
    expect_equal(ligne$vintage, mill, info = id)
    expect_equal(ligne$date_reference, paste0(mill, "-01-01"), info = id)
    expect_equal(ligne$date_publication, spec$date_publication[i], info = id)
  }

  # le DIFF a quitté le manifeste : plus aucune source différentielle
  expect_false(any(grepl("DIFF", sources_pour(registre_agregats()[["milieux"]]$sources)$fichier)))
})

test_that("Sources ENAF/artificialisation (registre) : la note OCS-GE documente le produit millésimé, l'attribut Artif, la surface en m² (EPSG:2154) et la livraison .7z", {
  note <- sources_pour(registre_agregats()[["milieux"]]$sources)$note[
    sources_pour(registre_agregats()[["milieux"]]$sources)$id == "ocsge_artificialisation_22_2021"]
  expect_true(grepl("Licence Ouverte", note))
  expect_true(grepl("millésim", note, ignore.case = TRUE))
  expect_true(grepl("artif", note))
  expect_true(grepl("surface", note))
  # la mesure de l'État lue, jamais re-dérivée (les couches brutes ne sont pas
  # superposées) + l'EPSG:2154 et l'étape d'extraction documentée
  expect_true(grepl("jamais re-dérivée", note))
  expect_true(grepl("2154", note))
  expect_true(grepl("7z", note))
  expect_true(grepl("extraire_gpkg_ocsge", note))
})

test_that("Sources ENAF/artificialisation (registre) : les TROIS patchs correctifs M2 (22/29/56) — le millésime corrigé, la publication du M3, jamais un téléchargement ad-hoc", {
  ids <- c("ocsge_patch_correctif_22", "ocsge_patch_correctif_29",
           "ocsge_patch_correctif_56")
  for (id in ids) {
    ligne <- sources_pour(registre_agregats()[["milieux"]]$sources)[sources_pour(registre_agregats()[["milieux"]]$sources)$id == id, ]
    expect_equal(nrow(ligne), 1L, info = id)
    expect_true(grepl("PATCHCORRECTIF", ligne$fichier), info = id)
    expect_true(grepl("data.geopf.fr/telechargement/download/OCSGE/",
                      ligne$url), info = id)
    expect_equal(ligne$licence, "lov2", info = id)
    expect_equal(ligne$mode, "cron", info = id)
    expect_equal(ligne$type, "fichier", info = id)
    expect_false(is.na(ligne$date_reference), info = id)
    expect_false(is.na(ligne$date_publication), info = id)
    # le vintage = le millésime CORRIGÉ (le millésime initial du département) ;
    # la référence = le 1er janvier du millésime corrigé
    expect_equal(ligne$date_reference, paste0(ligne$vintage, "-01-01"),
                 info = id)
  }

  # le contrat épingle les TROIS fichiers Géoplateforme du patch — le motif
  # OCS-GE_2-0_PATCHCORRECTIF_GPKG_LAMB93_D0{XX}_{YYYY}-01-01.7z
  spec <- tibble::tribble(
    ~dep, ~millesime, ~date_publication,
    "22", "2021", "2026-07-03",
    "29", "2021", "2026-06-12",
    "56", "2022", "2026-06-10"
  )
  for (i in seq_len(nrow(spec))) {
    dep <- spec$dep[i]
    id <- paste0("ocsge_patch_correctif_", dep)
    ligne <- sources_pour(registre_agregats()[["milieux"]]$sources)[sources_pour(registre_agregats()[["milieux"]]$sources)$id == id, ]
    motif <- paste0("OCS-GE_2-0_PATCHCORRECTIF_GPKG_LAMB93_D0", dep, "_",
                    spec$millesime[i], "-01-01[.]7z$")
    expect_true(grepl(motif, ligne$fichier), info = id)
    expect_equal(ligne$vintage, spec$millesime[i], info = id)
    expect_equal(ligne$date_publication, spec$date_publication[i], info = id)
  }

  # la note documente l'approximation (la bascule au niveau matrice) et le 35
  # sans patch
  note <- sources_pour(registre_agregats()[["milieux"]]$sources)$note[
    sources_pour(registre_agregats()[["milieux"]]$sources)$id == "ocsge_patch_correctif_22"]
  expect_true(grepl("inversent", note))
  expect_true(grepl("approximation", note))
  expect_true(grepl("35 n'a pas de patch", note))
})

test_that("verifier_contrat_enaf_artificialisation : le manifeste réel passe son contrat", {
  expect_true(verifier_contrat_enaf_artificialisation(sources_pour(registre_agregats()[["milieux"]]$sources)))
})

test_that("verifier_contrat_enaf_artificialisation : un manifeste corrompu échoue bruyamment", {
  manquer <- function(manif, motif) {
    expect_error(verifier_contrat_enaf_artificialisation(manif), motif)
  }

  # une source manquante (le contrat exige les QUATORZE)
  manquer(sources_pour(registre_agregats()[["milieux"]]$sources)[sources_pour(registre_agregats()[["milieux"]]$sources)$id != "consoenaf", ], "QUATORZE")

  # un id dupliqué
  duplique <- dplyr::bind_rows(sources_pour(registre_agregats()[["milieux"]]$sources), sources_pour(registre_agregats()[["milieux"]]$sources)[1, ])
  manquer(duplique, "dupliqu")

  # une licence hors contrat (les sources sont Licence Ouverte 2.0)
  defectueux <- sources_pour(registre_agregats()[["milieux"]]$sources)
  defectueux$licence[defectueux$id == "consoenaf"] <- "odbl"
  manquer(defectueux, "lov2")
  defectueux <- sources_pour(registre_agregats()[["milieux"]]$sources)
  defectueux$licence[defectueux$id == "ocsge_artificialisation_22_2021"] <- "odbl"
  manquer(defectueux, "lov2")

  # une source qui n'est pas un fichier téléchargeable
  defectueux <- sources_pour(registre_agregats()[["milieux"]]$sources)
  defectueux$mode[defectueux$id == "consoenaf"] <- "manuel"
  manquer(defectueux, "cron")

  # le fichier CONSOENAF épinglé ne peut PAS être remplacé (le CSV est LA base)
  defectueux <- sources_pour(registre_agregats()[["milieux"]]$sources)
  defectueux$fichier[defectueux$id == "consoenaf"] <- "conso-com-metro.gpkg"
  manquer(defectueux, "conso-com.csv")

  # le fichier OCS-GE épinglé ne peut PAS dériver : un millésime changé dans le
  # nom est un signal de fichier déplacé, pas un détail
  defectueux <- sources_pour(registre_agregats()[["milieux"]]$sources)
  defectueux$fichier[defectueux$id == "ocsge_artificialisation_22_2021"] <-
    "OCS-GE_2-0_ARTIFICIALISATION_GPKG_LAMB93_D022_2020-01-01.7z"
  manquer(defectueux, "2021-01-01")

  # un différentiel ressorti du chapeau est hors contrat (le DIFF est sorti du
  # manifeste par l'amendement #243 — un fichier _DIFF- est un signal)
  defectueux <- sources_pour(registre_agregats()[["milieux"]]$sources)
  defectueux$fichier[defectueux$id == "ocsge_artificialisation_22_2021"] <-
    "OCS-GE-ARTIFICIALISATION_2-0_DIFF-2021-2025_GPKG_LAMB93_D022_2026-07-03.7z"
  manquer(defectueux, "ARTIFICIALISATION_GPKG_LAMB93_D022_2021-01-01")

  # une date de publication antérieure à la référence (CONSOENAF ET OCS-GE —
  # la vérification est généralisée à toute source datée)
  defectueux <- sources_pour(registre_agregats()[["milieux"]]$sources)
  defectueux$date_publication[defectueux$id == "consoenaf"] <- "2024-01-01"
  manquer(defectueux, "publication")
  defectueux <- sources_pour(registre_agregats()[["milieux"]]$sources)
  defectueux$date_publication[defectueux$id == "ocsge_artificialisation_29_2021"] <-
    "2020-01-01"
  manquer(defectueux, "publication")
})
