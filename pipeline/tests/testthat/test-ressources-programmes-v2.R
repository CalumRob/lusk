# Ressources programmes en Forme commune (#1364 PR1, ADR-0053/ADR-0054) :
# l'intermédiaire large `construire_agregats_programmes` (couche 1b) et les
# définitions par ressource (pipeline/R/ressources_programmes.R), sans base
# et sans graphe (le câblage est PR2). Décisions owner/orchestrateur
# 2026-12-13 (commentaire #1364) : Q-P1=B (ressource propre
# `convention_valant_ort`, clés ACV/PVD, commune seulement), Q-P3=A
# (€0 mesuré sans convention attribuable), matrice d'ancrage v1
# (commune ← ACV/PVD/ORT, EPCI ← CRTE/TI/ORT, ailleurs not_available),
# une seule année de référence dérivée (max − 1), clés domaine verbatim
# de la donnée, dérivations couverture/rider `source` aux niveaux
# remplis, subventions `repool` grain `subventions_conventions`.
# Les nombres à la main sont ceux déjà épinglés par
# test-theme-programmes.R, test-theme-programmes-faits.R et
# test-subventions.R (45000 pour 22001 en 2025, domaines
# Agriculture/Développement économique, île sans EPCI comptant au
# département/région seuls) : les assertions migrent sans affaiblissement.

# --- Fixtures locales (préfixe v2pgm : aucun nom partagé avec les autres
# fichiers de test, qui définissent leurs propres fixtures). --------------

# La base EPCI du fixture : 8 communes (dont l'île 29155 sans EPCI), 2 EPCI,
# 2 départements — la forme de lire_epci (CODGEO/LIBGEO/EPCI/LIBEPCI/DEP/REG).
base_epci_programmes_v2pgm <- function() {
  tibble::tribble(
    ~CODGEO, ~LIBGEO, ~EPCI, ~LIBEPCI, ~DEP, ~REG,
    "22001", "Commune A1", "200000001", "EPCI X", "22", "53",
    "22002", "Commune D", "200000001", "EPCI X", "22", "53",
    "22003", "Commune E", "200000001", "EPCI X", "22", "53",
    "22004", "Commune G", "200000001", "EPCI X", "22", "53",
    "29001", "Commune B", "200000002", "EPCI Y", "29", "53",
    "29002", "Commune C", "200000002", "EPCI Y", "29", "53",
    "29003", "Commune F", "200000002", "EPCI Y", "29", "53",
    "29155", "Île sans EPCI", NA_character_, NA_character_, "29", "53"
  )
}

# Les tables normalisées du fixture (la forme de
# construire_donnees_programmes) : les cas à la main de
# test-theme-programmes.R — 22001/29002 ACV signées ORT (rider), 22002
# « Terminée » et 29001 « Non signée » (aucun rider), 22003/22004 signées
# non labellisées (ORT commune + EPCI X), la ligne CRTE « COM » (22001,
# jamais un badge).
donnees_programmes_v2pgm <- function() {
  list(
    acv = tibble::tribble(
      ~code_commune, ~nom_commune, ~id_acv,
      "22001", "Commune A1", "ACV001",
      "29002", "Commune C", "ACV002"
    ),
    pvd = tibble::tribble(
      ~code_commune, ~nom_commune, ~id_pvd,
      "22002", "Commune D", "pvd-53-22-1",
      "29001", "Commune B", "pvd-53-29-1"
    ),
    crte = tibble::tribble(
      ~id_crte, ~lib_crte, ~type_grp_crte, ~nature_juridique, ~siren_epci,
      "crte-53-22-1", "CRTE EPCI X", "mono", "CC", "200000001",
      "crte-53-29-1", "CRTE EPCI Y", "mono", "CA", "200000002",
      "crte-53-29-2", "CRTE pluri des deux", "pluri", "CC", "200000001",
      "crte-53-29-2", "CRTE pluri des deux", "pluri", "CA", "200000002",
      "crte-53-29-3", "CRTE à communes seules", "pluri", "COM", "22001"
    ),
    territoires_industrie = tibble::tribble(
      ~id_ti, ~lib_ti, ~siren_epci, ~nom_epci,
      "ti-5301", "Territoire Industriel A", "200000001", "EPCI X",
      "ti-5302", "Territoire Industriel B", "200000002", "EPCI Y"
    ),
    ort = tibble::tribble(
      ~code_commune, ~statut, ~actualisation,
      "22001", "Signée", "2026-02-01",
      "22002", "Terminée", "2026-01-15",
      "29001", "Non signée", "2026-03-01",
      "29002", "Signée", "2026-02-10",
      "22003", "Signée", "2026-02-20",
      "29003", "Terminée", "2025-12-01",
      "22004", "Signée", "2026-04-01"
    )
  )
}

# Les vintages du fixture : les six sources du thème, chacune avec SON
# vintage (l'ORT : mois maximal d'actualisation du fixture, 2026-04, dates
# NA par contrat ; la SCDL : millésime hebdomadaire déclaré).
vintages_programmes_v2pgm <- function() {
  tibble::tribble(
    ~id, ~source, ~version, ~licence, ~date_reference, ~date_publication,
    "acv", "ANCT — ACV", "2025", "lov2", "2025-01-01", "2025-09-24",
    "pvd", "ANCT — PVD", "2025", "lov2", "2025-01-01", "2026-04-27",
    "crte", "ANCT — CRTE", "2025", "lov2", "2025-07-17", "2025-09-24",
    "territoires_industrie", "CDC/ANCT — TI", "2022", "lov2",
    "2022-12-31", "2025-09-30",
    "ort", "DGALN/ANCT — ORT", "2026-04", "lov2", NA, NA,
    "subventions_scdl", "Région Bretagne — SCDL", "2026-08-05", "lov2",
    "2026-08-05", "2026-08-05"
  )
}

# L'export SCDL BRUT du fixture (la forme du lecteur) : l'année de référence
# dérivée est 2025 (2024 complète mais pas la plus récente, 2026 partielle),
# 22001 totalise 45000 (Agriculture 15000 + Développement économique
# 30000 — les nombres des faits v1), l'île 29155 porte 20000 (Emploi),
# et les exclusions du normaliseur sont présentes (« Non disponible »,
# code invalide, montant vide).
conventions_brutes_v2pgm <- function() {
  tibble::tribble(
    ~dateconvention, ~montant, ~dossier_commune_insee, ~programme_libl,
    "2025-03-10", "30000", "22001", "Développement économique",
    "2025-04-10", "15000", "22001", "Agriculture",
    "2025-01-15", "5000", "22002", "Tourisme",
    "2025-04-02", "30000", "29002", "Agriculture",
    "2025-04-03", "7000", "29002", "Culture",
    "2025-05-12", "20000", "29155", "Emploi",
    "2024-03-10", "8000", "22001", "Développement économique",
    "2026-02-10", "6000", "22001", "Développement économique",
    "2025-02-10", "999999", "Non disponible", "Développement économique",
    "2025-02-11", "111", "abc", "Emploi",
    "2025-02-12", "", "22001", "Culture"
  )
}

conventions_programmes_v2pgm <- function() {
  normaliser_subventions_scdl(conventions_brutes_v2pgm())
}

# --- construire_agregats_programmes : la couche 1b bout-en-bout -----------

test_that("construire_agregats_programmes : univers, ancrages et montants (réutilisation des builders v1)", {
  agg <- construire_agregats_programmes(
    donnees_programmes_v2pgm(), conventions_programmes_v2pgm(),
    base_epci_programmes_v2pgm(), vintages_programmes_v2pgm())

  # Une ligne par territoire non-zonage de la base : 8 communes + 2 EPCI +
  # 2 départements + la région, identité (code, type) complète.
  expect_equal(nrow(agg), 13L)
  expect_setequal(agg$code[agg$type == "commune"],
                  base_epci_programmes_v2pgm()$CODGEO)
  expect_setequal(agg$code[agg$type == "epci"], c("200000001", "200000002"))
  expect_setequal(agg$code[agg$type == "departement"], c("22", "29"))
  expect_identical(unique(agg$code[agg$type == "region"]), "53")
  # Les estampilles v1 ne traversent pas la couture couche 1b.
  expect_false(any(grepl("^vintage_", names(agg))))

  ligne <- function(code, type) agg[agg$code == code & agg$type == type, ]

  # Ancrages : 1/0 aux types ancrés, NA ailleurs — la matrice vit dans les
  # colonnes, jamais re-dérivée par les builders de ressources.
  expect_equal(ligne("22001", "commune")$mem_acv, 1)
  expect_equal(ligne("22001", "commune")$mem_pvd, 0)
  expect_equal(ligne("22001", "commune")$mem_ort, 0)
  expect_true(is.na(ligne("22001", "commune")$mem_crte))
  expect_true(is.na(ligne("22001", "commune")$mem_ti))
  expect_equal(ligne("22002", "commune")$mem_pvd, 1)
  expect_equal(ligne("22003", "commune")$mem_ort, 1)
  expect_equal(ligne("29003", "commune")$mem_ort, 0)
  # La ligne CRTE « COM » (22001 commune signataire) ne badge rien : CRTE
  # reste NA en commune (P-D7 — jamais un 0 qui dirait « l'EPCI n'a pas
  # signé » pour cette commune).
  expect_true(is.na(ligne("22001", "commune")$mem_crte))
  x <- ligne("200000001", "epci")
  expect_equal(x$mem_crte, 1); expect_equal(x$mem_ti, 1); expect_equal(x$mem_ort, 1)
  expect_true(is.na(x$mem_acv)); expect_true(is.na(x$mem_pvd))
  y <- ligne("200000002", "epci")
  expect_equal(y$mem_crte, 1); expect_equal(y$mem_ti, 1); expect_equal(y$mem_ort, 0)
  expect_true(all(is.na(ligne("22", "departement")[
    c("mem_acv", "mem_pvd", "mem_crte", "mem_ti", "mem_ort")])))
  expect_true(all(is.na(ligne("53", "region")[
    c("mem_acv", "mem_pvd", "mem_crte", "mem_ti", "mem_ort")])))

  # ort_signee : l'ensemble signé AVANT le filtre des labellisées (le
  # numérateur du rider) — 22001/29002 (labellisées signées), 22003/22004
  # (non labellisées signées) à 1, les autres communes à 0, NA ailleurs.
  signee <- agg$code[agg$type == "commune" & agg$ort_signee == 1]
  expect_setequal(signee, c("22001", "29002", "22003", "22004"))
  expect_true(all(is.na(agg$ort_signee[agg$type != "commune"])))

  # L'année de référence dérivée (max − 1 = 2025), une seule valeur.
  expect_identical(unique(agg$annee_reference), 2025L)

  # Les montants de l'année de référence : totaux v1 portés (22001 45000,
  # EPCI X 50000 = 45000 + 5000, région 107000), l'île comptant au
  # département 29 et à la région, jamais à un EPCI.
  expect_equal(ligne("22001", "commune")$montant_annuel, 45000)
  expect_equal(ligne("22002", "commune")$montant_annuel, 5000)
  expect_equal(ligne("29002", "commune")$montant_annuel, 37000)
  expect_equal(ligne("29155", "commune")$montant_annuel, 20000)
  expect_equal(ligne("200000001", "epci")$montant_annuel, 50000)
  expect_equal(ligne("200000002", "epci")$montant_annuel, 37000)
  expect_equal(ligne("22", "departement")$montant_annuel, 50000)
  expect_equal(ligne("29", "departement")$montant_annuel, 57000)
  expect_equal(ligne("53", "region")$montant_annuel, 107000)

  # Q-P3=A : un territoire présent sans convention attribuable en 2025
  # porte un 0 FINI dans l'intermédiaire (mesuré côté ressource), jamais
  # un NA — commune 22003, et l'EPCI sans montant serait idem.
  expect_equal(ligne("22003", "commune")$montant_annuel, 0)
  expect_equal(ligne("29001", "commune")$montant_annuel, 0)

  # Les colonnes domaine : les libellés verbatim émis en 2025, triés ;
  # montants communaux portés, 0 mesuré pour un domaine absent d'une
  # commune couverte, NA (jamais 0) au-dessus de la commune.
  domaines <- c("Agriculture", "Culture", "Développement économique",
                "Emploi", "Tourisme")
  expect_true(all(domaines %in% names(agg)))
  a1 <- ligne("22001", "commune")
  expect_equal(a1[["Agriculture"]], 15000)
  expect_equal(a1[["Développement économique"]], 30000)
  expect_equal(a1[["Culture"]], 0)
  expect_true(is.na(x[["Agriculture"]]))
  expect_true(is.na(x[["Tourisme"]]))
  expect_true(is.na(ligne("53", "region")[["Emploi"]]))

  # Σdomaines = annuel, par commune couverte (l'identité v1 portée par
  # l'intermédiaire — assertion sur agregats, jamais du code builder).
  communes <- agg[agg$type == "commune", ]
  expect_equal(rowSums(communes[, domaines, drop = FALSE]),
               communes$montant_annuel)
})

test_that("construire_agregats_programmes : P-D4 épinglé — signée sans actualisation", {
  # Une labellisée signée SANS date (22005 ACV) et une non-labellisée
  # signée sans date (22006) ajoutées au fixture : le drapeau rider de la
  # labellisée suit l'ensemble signé (mem_acv=1, ort_signee=1) ; la
  # non-labellisée garde ort_signee=1 (ensemble signé avant filtre) mais
  # mem_ort=0 (les membres l'écartent faute de fraîcheur par ligne) —
  # la divergence est VISIBLE dans l'intermédiaire, jamais héritée en
  # silence. L'EPCI X garde son ORT par 22003/22004.
  donnees <- donnees_programmes_v2pgm()
  donnees$acv <- dplyr::bind_rows(donnees$acv, tibble::tibble(
    code_commune = "22005", nom_commune = "Commune H", id_acv = "ACV003"))
  donnees$ort <- dplyr::bind_rows(donnees$ort, tibble::tribble(
    ~code_commune, ~statut, ~actualisation,
    "22005", "Signée", NA_character_,
    "22006", "Signée", NA_character_))
  base <- dplyr::bind_rows(base_epci_programmes_v2pgm(), tibble::tribble(
    ~CODGEO, ~LIBGEO, ~EPCI, ~LIBEPCI, ~DEP, ~REG,
    "22005", "Commune H", "200000001", "EPCI X", "22", "53",
    "22006", "Commune I", "200000001", "EPCI X", "22", "53"))

  agg <- construire_agregats_programmes(
    donnees, conventions_programmes_v2pgm(), base,
    vintages_programmes_v2pgm())
  l5 <- agg[agg$code == "22005" & agg$type == "commune", ]
  expect_equal(l5$mem_acv, 1); expect_equal(l5$ort_signee, 1)
  expect_equal(l5$mem_ort, 0)
  l6 <- agg[agg$code == "22006" & agg$type == "commune", ]
  expect_equal(l6$ort_signee, 1); expect_equal(l6$mem_ort, 0)
  expect_equal(agg$mem_ort[agg$code == "200000001" & agg$type == "epci"], 1)
})
