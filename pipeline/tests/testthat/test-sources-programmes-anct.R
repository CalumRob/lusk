# test-sources-programmes-anct ------------------------------------------------------
# Le manifeste du thème Programmes & financements (issue #175) : les CINQ
# sources officielles du payload `programmes` (ADR-0013) — les quatre jeux
# ANCT sur data.gouv.fr (ACV, PVD, CRTE, Territoires d'industrie) et le fichier
# DGALN/ANCT ORT, ressource XLSX UNIQUEMENT (la ressource CSV sert un
# sous-ensemble Lot-et-Garonne cassé). La discipline des fragments (issue #13) :
# une ligne par source, chaque source garde SON vintage, SA référence et SA
# publication — aucun alignement de date. La fraîcheur ORT est l'actualisation
# PAR LIGNE « Dernière actualisation » : la référence et la publication source
# sont NA (la métadonnée de page, mai 2025, est périmée d'environ 15 mois).
# Depuis #1113 sa base est `contenu_date` : la version du JEU est dérivée de
# l'actualisation maximale des lignes, le manifeste ne déclare aucun vintage.

test_that("Sources ANCT (registre) : les cinq sources du thème, les 11 colonnes standard", {
  m <- sources_pour(c("acv", "pvd", "crte", "territoires_industrie", "ort"))

  expect_s3_class(m, "tbl_df")
  expect_equal(nrow(m), 5L)
  expect_equal(nrow(m), length(unique(m$id)))
  expect_setequal(m$id,
                  c("acv", "pvd", "crte", "territoires_industrie", "ort"))

  expect_true(all(c("id", "source", "url", "fichier", "vintage",
                    "date_reference", "date_publication", "licence",
                    "note", "mode", "type") %in% names(m)))

  # les cinq sources sont des fichiers téléchargeables en cron (des jeux
  # officiels ouverts — jamais un portage à la main), Licence Ouverte 2.0
  expect_true(all(m$type == "fichier"))
  expect_true(all(m$mode == "cron"))
  expect_true(all(m$licence == "lov2"))

  # chaque source garde SON vintage : aucune colonne d'alignement de date
  expect_false(any(grepl("align", tolower(names(m)))))
})

test_that("Sources ANCT (registre) : les quatre jeux ANCT épinglés sur data.gouv.fr", {
  m <- sources_pour(c("acv", "pvd", "crte", "territoires_industrie", "ort"))

  acv <- m[m$id == "acv", ]
  expect_equal(acv$fichier, "liste-acv-com2025-20250704.csv")
  expect_true(grepl("data.gouv.fr", acv$url))
  expect_equal(acv$vintage, "2025")
  expect_equal(acv$date_reference, "2025-01-01")   # le cadre COG 2025
  expect_equal(acv$date_publication, "2025-09-24") # la mise en ligne du fichier

  pvd <- m[m$id == "pvd", ]
  expect_equal(pvd$fichier, "liste-pvd-com2025-20260427.csv")
  expect_true(grepl("data.gouv.fr", pvd$url))
  expect_equal(pvd$date_publication, "2026-04-27")

  crte <- m[m$id == "crte", ]
  # LE fichier du périmètre (les EPCI signataires), jamais la liste des contrats
  # ni la liste des communes couvertes — les signataires y sont au grain EPCI
  expect_equal(crte$fichier, "liste-crte-grpt2025-20250717.csv")
  expect_true(grepl("data.gouv.fr", crte$url))
  expect_equal(crte$vintage, "2025")
  expect_equal(crte$date_reference, "2025-07-17") # les données du 17/07/2025

  ti <- m[m$id == "territoires_industrie", ]
  expect_true(grepl("caissedesdepots.fr", ti$url))
  expect_equal(ti$vintage, "2022")                # les territoires arrêtés fin 2022
  expect_equal(ti$date_reference, "2022-12-31")
})

test_that("Sources ANCT (registre) : la source ORT — la ressource XLSX uniquement", {
  ort <- sources_pour(registre_agregats()[["membres_programmes"]]$sources)[sources_pour(registre_agregats()[["membres_programmes"]]$sources)$id == "ort", ]

  # LA ressource XLSX du jeu data.gouv (id ec3eb2fc-…) ; la ressource CSV sert
  # un sous-ensemble Lot-et-Garonne cassé — le contrat refuse tout autre
  # fichier de cache
  expect_true(grepl("xlsx", ort$fichier))
  expect_true(grepl("grist.numerique.gouv.fr", ort$url))
  # Décision #1113 : l'ORT ne déclare AUCUN vintage figé — sa base est
  # `contenu_date`, la version publiée est dérivée de l'actualisation maximale
  # des lignes lues par le résolveur (jamais un libellé figé et périmé).
  expect_true(is.na(ort$vintage))
  expect_equal(base_vintage("ort"), "contenu_date")
  # la fraîcheur est PAR LIGNE (la colonne « Dernière actualisation ») — la
  # référence et la publication source sont NA : la métadonnée de page
  # (mai 2025) est périmée d'environ 15 mois et ne doit JAMAIS être citée
  expect_true(is.na(ort$date_reference))
  expect_true(is.na(ort$date_publication))
})

test_that("verifier_contrat_programmes : le manifeste réel passe son contrat", {
  expect_true(verifier_contrat_programmes(sources_pour(c("acv", "pvd", "crte", "territoires_industrie", "ort"))))
})

test_that("Sources du run programmes (registre) : le run couvre les SIX sources du payload (issue #178)", {
  # le run couvre les six sources déclarées : les cinq ANCT/DGALN du ticket
  # #175 + la source SCDL des subventions du ticket #176 — le sous-ensemble
  # du registre que la machinerie partagée consomme (download_sources,
  # rapport de run, vintages), désormais réparti entre les deux blocs
  # scindés (#1424 S7 P4 : adhésions puis subventions, dans cet ordre).
  # verifier_contrat_programmes verrouille les cinq fragments ANCT ; le
  # fragment SCDL garde SA validation (verifier_contrat_subventions).
  complet <- sources_pour(c(registre_agregats()[["membres_programmes"]]$sources,
                            registre_agregats()[["subventions"]]$sources))

  expect_identical(complet$id, c("acv", "pvd", "crte", "territoires_industrie", "ort", "subventions_scdl"))
  expect_equal(nrow(complet), 6L)
  expect_equal(nrow(complet), length(unique(complet$id)))
  expect_true("subventions_scdl" %in% complet$id)
  # la source SCDL est un fichier cron hebdomadaire (l'export data.bretagne.bzh)
  scdl <- complet[complet$id == "subventions_scdl", ]
  expect_equal(scdl$fichier, MANIFEST_SUBVENTIONS$fichier)
  expect_equal(scdl$mode, "cron")
  # le fragment SCDL passe son propre contrat
  expect_true(verifier_contrat_subventions(MANIFEST_SUBVENTIONS))
})

test_that("verifier_contrat_programmes : un manifeste corrompu échoue bruyamment", {
  manquer <- function(manif, motif) {
    expect_error(verifier_contrat_programmes(manif), motif)
  }

  # une source manquante (le contrat exige les CINQ)
  manquer(sources_pour(c("acv", "pvd", "crte", "territoires_industrie", "ort"))[sources_pour(c("acv", "pvd", "crte", "territoires_industrie", "ort"))$id != "ort", ], "CINQ")

  # un id dupliqué
  duplique <- dplyr::bind_rows(sources_pour(c("acv", "pvd", "crte", "territoires_industrie", "ort")), sources_pour(c("acv", "pvd", "crte", "territoires_industrie", "ort"))[1, ])
  manquer(duplique, "dupliqu")

  # la source ORT ne peut PAS être remplacée par la ressource CSV cassée
  defectueux <- sources_pour(c("acv", "pvd", "crte", "territoires_industrie", "ort"))
  defectueux$fichier[defectueux$id == "ort"] <- "ort-subset-lot-garonne.csv"
  manquer(defectueux, "XLSX")

  # une licence hors contrat (toutes les sources sont Licence Ouverte)
  defectueux <- sources_pour(c("acv", "pvd", "crte", "territoires_industrie", "ort"))
  defectueux$licence[defectueux$id == "acv"] <- "odbl"
  manquer(defectueux, "lov2")

  # une source qui n'est pas un fichier téléchargeable
  defectueux <- sources_pour(c("acv", "pvd", "crte", "territoires_industrie", "ort"))
  defectueux$mode[defectueux$id == "pvd"] <- "manuel"
  manquer(defectueux, "cron")

  # une date de publication antérieure à la référence (ACV)
  defectueux <- sources_pour(c("acv", "pvd", "crte", "territoires_industrie", "ort"))
  defectueux$date_publication[defectueux$id == "acv"] <- "2024-01-01"
  manquer(defectueux, "publication")

  # la source ORT ne doit JAMAIS recevoir une date inventée (le contrat exige
  # que SA fraîcheur reste par ligne — référence et publication NA)
  defectueux <- sources_pour(c("acv", "pvd", "crte", "territoires_industrie", "ort"))
  defectueux$date_reference[defectueux$id == "ort"] <- "2025-05-14"
  manquer(defectueux, "PAR LIGNE")
})
