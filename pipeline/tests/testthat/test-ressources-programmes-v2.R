# Ressources programmes en Forme commune (#1364 PR1, ADR-0053/ADR-0054) :
# les intermédiaires larges des deux blocs (`construire_agregats_membres_programmes`
# et `construire_agregats_subventions`, couche 1b) et les définitions par
# ressource (ressources_membres_programmes.R / ressources_subventions.R), sans base
# et sans graphe (le câblage est PR2). Décisions owner/orchestrateur
# 2026-12-13 (commentaire #1364) : Q-P1=B (ressource propre
# `convention_valant_ort`, clés ACV/PVD, commune seulement), Q-P3=A
# (€0 mesuré sans convention attribuable), matrice d'ancrage v1
# (commune ← ACV/PVD/ORT, EPCI ← CRTE/TI/ORT, ailleurs not_available),
# une seule année de référence dérivée (max − 1), clés domaine verbatim
# de la donnée, dérivations couverture/rider `source` aux niveaux
# remplis, subventions `repool` grain `subventions_conventions`.
# Les nombres à la main sont ceux déjà épinglés par
# test-programmes-adhesions.R et test-subventions.R
# (45000 pour 22001 en 2025, domaines
# Agriculture/Développement économique, île sans EPCI comptant au
# département/région seuls) : les assertions migrent sans affaiblissement.

# --- Fixtures locales (préfixe v2pgm : aucun nom partagé avec les autres
# fichiers de test, qui définissent leurs propres fixtures). --------------

# La base EPCI, les tables normalisées, les vintages et l'export SCDL
# du fixture vivent dans helper-programmes-v2.R (partagés avec le
# palier 2, #1364 PR2) — une seule définition du fixture.


# --- Les deux agrégats couche 1b bout-en-bout (#1424 S7 P4) -----------------

test_that("construire_agregats_membres_programmes : univers, ancrages et ort_signee (réutilisation des builders v1)", {
  agg <- construire_agregats_membres_programmes(
    donnees_programmes_v2pgm(), base_epci_programmes_v2pgm(),
    vintages_programmes_v2pgm())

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
  # Partition S7 P4 : aucune colonne de subventions dans cet agrégat.
  expect_false(any(c("annee_reference", "montant_annuel") %in% names(agg)))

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
})

test_that("construire_agregats_subventions : année de référence, montants et domaines (réutilisation des builders v1)", {
  agg <- construire_agregats_subventions(
    conventions_programmes_v2pgm(), base_epci_programmes_v2pgm(),
    vintages_programmes_v2pgm())

  # Même univers non-zonage que les adhésions (les deux blocs partagent
  # l'univers de la base, construit une fois par la pièce partagée).
  expect_equal(nrow(agg), 13L)
  expect_setequal(agg$code[agg$type == "commune"],
                  base_epci_programmes_v2pgm()$CODGEO)
  expect_setequal(agg$code[agg$type == "epci"], c("200000001", "200000002"))
  expect_setequal(agg$code[agg$type == "departement"], c("22", "29"))
  expect_identical(unique(agg$code[agg$type == "region"]), "53")
  expect_false(any(grepl("^vintage_", names(agg))))
  # Partition S7 P4 : aucune colonne d'adhésion dans cet agrégat.
  expect_false(any(c("mem_acv", "mem_pvd", "mem_crte", "mem_ti", "mem_ort",
                     "ort_signee") %in% names(agg)))

  ligne <- function(code, type) agg[agg$code == code & agg$type == type, ]
  x <- ligne("200000001", "epci")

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

test_that("construire_agregats_membres_programmes : P-D4 épinglé — signée sans actualisation", {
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

  agg <- construire_agregats_membres_programmes(
    donnees, base, vintages_programmes_v2pgm())
  l5 <- agg[agg$code == "22005" & agg$type == "commune", ]
  expect_equal(l5$mem_acv, 1); expect_equal(l5$ort_signee, 1)
  expect_equal(l5$mem_ort, 0)
  l6 <- agg[agg$code == "22006" & agg$type == "commune", ]
  expect_equal(l6$ort_signee, 1); expect_equal(l6$mem_ort, 0)
  expect_equal(agg$mem_ort[agg$code == "200000001" & agg$type == "epci"], 1)
})

test_that("construire_agregats_membres_programmes : commune sans EPCI signée datée — ORT commune, aucun slot EPCI fantôme (B1 revue)", {
  # L'île 29155 (EPCI NA dans la base du fixture) reçoit une convention
  # signée DATÉE : v1 émet la ligne commune ORT et un groupe epci NA
  # fantôme ; la couture de pivot abandonne la ligne fantôme (jamais le
  # builder v1) — la commune garde son ORT, aucun EPCI n'est créé.
  donnees <- donnees_programmes_v2pgm()
  donnees$ort <- dplyr::bind_rows(donnees$ort, tibble::tibble(
    code_commune = "29155", statut = "Signée", actualisation = "2026-02-15"))

  agg <- construire_agregats_membres_programmes(
    donnees, base_epci_programmes_v2pgm(), vintages_programmes_v2pgm())
  ile <- agg[agg$code == "29155" & agg$type == "commune", ]
  expect_equal(ile$mem_ort, 1)
  expect_equal(ile$ort_signee, 1)
  expect_false(anyNA(agg$code))
  expect_setequal(agg$code[agg$type == "epci"], c("200000001", "200000002"))
  expect_equal(agg$mem_ort[agg$code == "200000001" & agg$type == "epci"], 1)
  expect_equal(agg$mem_ort[agg$code == "200000002" & agg$type == "epci"], 0)
})

test_that("construire_agregats_subventions : année de référence absente des conventions — refus bruyant (revue S1)", {
  # Une seule année (2025) dans les conventions : l'année dérivée (2024)
  # est partielle par construction et absente — jamais un exercice de
  # zéros mesurés publié par subventions_annuelles. Même refus pour une
  # table de conventions vide (année NA).
  une_annee <- normaliser_subventions_scdl(tibble::tribble(
    ~dateconvention, ~montant, ~dossier_commune_insee, ~programme_libl,
    "2025-03-10", "30000", "22001", "Développement économique",
    "2025-04-10", "15000", "22001", "Agriculture"))
  expect_error(
    construire_agregats_subventions(
      une_annee, base_epci_programmes_v2pgm(),
      vintages_programmes_v2pgm()),
    "annee_reference")

  vide <- conventions_programmes_v2pgm()[0, ]
  expect_error(
    construire_agregats_subventions(
      vide, base_epci_programmes_v2pgm(), vintages_programmes_v2pgm()),
    "annee_reference")

  # Les deux ressources de subventions refusent au même endroit : la
  # composition builder→ressource ne publie jamais l'année fantôme.
  jeu <- list(ordre_cibles = c("22001", "200000001"),
              types_cibles = c("commune", "epci"),
              reference_version = "test-v1")
  expect_error(
    ressource_subventions_annuelles(
      construire_agregats_subventions(
        une_annee, base_epci_programmes_v2pgm(),
        vintages_programmes_v2pgm()),
      jeu, vintages_programmes_v2pgm()),
    "annee_reference")
  expect_error(
    ressource_subventions_par_domaine(
      construire_agregats_subventions(
        une_annee, base_epci_programmes_v2pgm(),
        vintages_programmes_v2pgm()),
      jeu, vintages_programmes_v2pgm()),
    "annee_reference")

  # Partition S7 P4 (discriminant) : l'agrégat des adhésions ne consomme
  # pas les conventions — il se construit sur les mêmes donnees/base alors
  # même que l'exercice SCDL à une seule année refuse ci-dessus. Un bundle
  # restauré échouerait cette assertion (refus d'année avant pivot).
  expect_true(is.data.frame(construire_agregats_membres_programmes(
    donnees_programmes_v2pgm(), base_epci_programmes_v2pgm(),
    vintages_programmes_v2pgm())))
})

test_that("construire_agregats_subventions : programme_libl NA ou nom réservé en année de référence — refus bruyant (revue S2/S1)", {
  # Un libellé NA dans les conventions normalisées ferait perdre son
  # montant au total communal (la ventilation le perd, les totaux EPCI+
  # le gardent) : refus, jamais une somme silencieusement amputée.
  conventions_na <- tibble::tibble(
    commune = c("22001", "22001", "22001"),
    annee = c(2025L, 2025L, 2026L),
    programme_libl = c(NA_character_, "Agriculture", "Agriculture"),
    montant = c(9999, 100, 1))
  expect_error(
    construire_agregats_subventions(
      conventions_na, base_epci_programmes_v2pgm(),
      vintages_programmes_v2pgm()),
    "domaines")

  # Un domaine verbatim nommé comme une colonne réservée des agregats
  # (« nom », « montant_annuel », « mem_acv », « ort_signee ») ne peut pas
  # devenir une colonne : refus nommant le libellé, jamais une colonne
  # écrasée ou un domaine perdu. La liste réservée est l'UNION partagée
  # des deux blocs (membres_programmes.R) : « mem_acv » / « ort_signee »
  # sont refusés ici aussi, bien qu'absents de cet agrégat, parce que la
  # couche 2 les écarterait des domaines (setdiff des réserves) — un
  # domaine ainsi nommé serait silencieusement perdu sans ce refus.
  for (libelle in c("nom", "montant_annuel", "code", "mem_acv", "ort_signee")) {
    conventions_reserve <- tibble::tibble(
      commune = c("22001", "22001"),
      annee = c(2025L, 2026L),
      programme_libl = c(libelle, "Agriculture"),
      montant = c(100, 1))
    expect_error(
      construire_agregats_subventions(
        conventions_reserve, base_epci_programmes_v2pgm(),
        vintages_programmes_v2pgm()),
      "domaines", info = libelle)
  }
})

# --- Les builders de ressources sur agregats construits À LA MAIN ----------
# La couture (a) de la note §7.1 : les nombres des faits v1 portés dans un
# agregats écrit à la main (22001 ACV rider, 45000 en 2025 ventile
# Agriculture 15000 + Développement économique 30000, totaux EPCI/
# département/région, île 29155) — les builders tranchent cet intermédiaire
# sans le recalculer. Le jeu manuel ajoute une commune absente des
# agregats (99999) et les trois zonages (dont le bv 22001, même code nu que
# la commune — l'identité est le couple (type, code), #1399).

agregats_programmes_main_v2pgm <- function() {
  data.frame(
    code = c("22001", "22002", "22003", "22004", "29001", "29002", "29003",
             "29155", "200000001", "200000002", "22", "29", "53"),
    type = c(rep("commune", 8L), rep("epci", 2L),
             rep("departement", 2L), "region"),
    departement = c(rep("22", 4L), rep("29", 4L), NA, NA, "22", "29", NA),
    epci = c(rep("200000001", 4L), rep("200000002", 3L), NA,
             NA, NA, NA, NA, NA),
    mem_acv = c(1, 0, 0, 0, 0, 1, 0, 0, NA, NA, NA, NA, NA),
    mem_pvd = c(0, 1, 0, 0, 1, 0, 0, 0, NA, NA, NA, NA, NA),
    mem_crte = c(rep(NA_real_, 8L), 1, 1, NA, NA, NA),
    mem_ti = c(rep(NA_real_, 8L), 1, 1, NA, NA, NA),
    mem_ort = c(0, 0, 1, 1, 0, 0, 0, 0, 1, 0, NA, NA, NA),
    ort_signee = c(1, 0, 1, 1, 0, 1, 0, 0, NA, NA, NA, NA, NA),
    annee_reference = 2025L,
    montant_annuel = c(45000, 5000, 0, 0, 0, 37000, 0, 20000,
                       50000, 37000, 50000, 57000, 107000),
    Agriculture = c(15000, 0, 0, 0, 0, 30000, 0, 0, rep(NA_real_, 5L)),
    Culture = c(0, 0, 0, 0, 0, 7000, 0, 0, rep(NA_real_, 5L)),
    "Développement économique" =
      c(30000, 0, 0, 0, 0, 0, 0, 0, rep(NA_real_, 5L)),
    Emploi = c(0, 0, 0, 0, 0, 0, 0, 20000, rep(NA_real_, 5L)),
    Tourisme = c(0, 5000, 0, 0, 0, 0, 0, 0, rep(NA_real_, 5L)),
    stringsAsFactors = FALSE, check.names = FALSE
  )
}


# Les deux sous-tables du fixture main, découpées par bloc (#1424 S7 P4) :
# mêmes lignes, colonnes du SEUL agrégat de leur bloc — les builders de
# ressources sont testés sur la table de leur bloc, jamais sur la table
# large de l'ancien bundle.
agregats_membres_programmes_main_v2pgm <- function() {
  agg <- agregats_programmes_main_v2pgm()
  agg[, c("code", "type", "departement", "epci",
          unname(COLONNES_MEM_PROGRAMMES), "ort_signee"), drop = FALSE]
}

agregats_subventions_main_v2pgm <- function() {
  agg <- agregats_programmes_main_v2pgm()
  domaines <- setdiff(names(agg), COLONNES_RESERVEES_AGREGATS_PROGRAMMES)
  agg[, c("code", "type", "departement", "epci", "annee_reference",
          "montant_annuel", domaines), drop = FALSE]
}

# Le routage ressource -> fixture se DÉRIVE du registre des ressources et
# refuse bruyamment tout agrégat inconnu : jamais de route par défaut vers
# le mauvais bloc (leçon revue #1441 S3).
agregats_pour_ressource_v2pgm <- function(id) {
  registre <- registre_ressources()
  rang <- match(id, vapply(registre, `[[`, character(1), "id"))
  if (is.na(rang)) {
    stop("agregats_pour_ressource_v2pgm — ressource inconnue du registre : ",
         id, call. = FALSE)
  }
  agregat <- registre[[rang]]$agregat
  if (identical(agregat, "agregats_membres_programmes")) {
    return(agregats_membres_programmes_main_v2pgm())
  }
  if (identical(agregat, "agregats_subventions")) {
    return(agregats_subventions_main_v2pgm())
  }
  stop("agregats_pour_ressource_v2pgm — agrégat inconnu pour la ressource ",
       id, " : ", agregat, " (routage de test à étendre, jamais un défaut).",
       call. = FALSE)
}

# Même routage pour les vintages : la table du SEUL bloc de la ressource,
# découpée du fixture complet par les sources déclarées de son agrégat.
vintages_pour_ressource_v2pgm <- function(id) {
  registre <- registre_ressources()
  rang <- match(id, vapply(registre, `[[`, character(1), "id"))
  if (is.na(rang)) {
    stop("vintages_pour_ressource_v2pgm — ressource inconnue du registre : ",
         id, call. = FALSE)
  }
  agregats <- Filter(function(a) !is.null(a$nom), registre_agregats())
  rang_agregat <- match(registre[[rang]]$agregat,
                        vapply(agregats, `[[`, character(1), "nom"))
  if (is.na(rang_agregat)) {
    stop("vintages_pour_ressource_v2pgm — agrégat non déclaré pour la ",
         "ressource ", id, " : ", registre[[rang]]$agregat, call. = FALSE)
  }
  sources_bloc <- agregats[[rang_agregat]]$sources
  vint <- vintages_programmes_v2pgm()
  vint[vint$id %in% sources_bloc, , drop = FALSE]
}

jeu_programmes_v2pgm <- local({
  agg <- agregats_programmes_main_v2pgm()
  list(
    ordre_cibles = c(agg$code, "99999", "042", "29301", "22001"),
    types_cibles = c(agg$type, "commune", "aav", "uu", "bv"),
    reference_version = "test-v1"
  )
})

cellule_programmes_v2pgm <- function(res, cible, type = NULL, axes = list()) {
  sel <- res$cellules$cible == cible
  if (!is.null(type)) sel <- sel & res$cellules$type == type
  for (nm in names(axes)) sel <- sel & res$cellules[[nm]] == axes[[nm]]
  bloc <- res$cellules[sel, , drop = FALSE]
  expect_equal(nrow(bloc), 1L)
  bloc
}

ronde_programmes_v2pgm <- function(res, jeu) {
  recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                               jeu$ordre_cibles,
                               repertoire = tempfile("formes-programmes-"),
                               types_cibles = jeu$types_cibles)
  expect_identical(lire_forme_commune(recu$chemin, jeu$ordre_cibles,
                                      jeu$types_cibles),
                   recu$forme)
  recu
}

# Le jeu de sources résolu d'une cellule, depuis le descripteur du builder.
sources_cellule_programmes_v2pgm <- function(res, cible, type = NULL,
                                             axes = list()) {
  cell <- cellule_programmes_v2pgm(res, cible, type, axes)
  idx <- res$descripteur$source_sets[[cell$jeu[1L]]]
  res$descripteur$sources$source_id[idx]
}

builders_programmes_v2pgm <- list(
  couverture_programmes = ressource_couverture_programmes,
  convention_valant_ort = ressource_convention_valant_ort,
  subventions_annuelles = ressource_subventions_annuelles,
  subventions_par_domaine = ressource_subventions_par_domaine
)

test_that("les 4 ressources programmes déclarées (#1364) ont leur définition", {
  # Expédiées depuis PR2 (#1364, sur le registre #1424 S3) : le pin exact
  # (ordre compris) contre le registre, et les builders réels du fichier
  # contre le même pin littéral — un id dupliqué ou un builder
  # renommé/retiré échoue ici (revue #1431 N3, restauré en PR2).
  attendus <- c("couverture_programmes", "convention_valant_ort",
                "subventions_annuelles", "subventions_par_domaine")
  expect_identical(ids_ressources_registre("membres_programmes"),
                   attendus[1:2])
  expect_identical(ids_ressources_registre("subventions"), attendus[3:4])
  expect_identical(names(builders_programmes_v2pgm), attendus)
  for (id in attendus) {
    fn <- paste0("ressource_", id)
    expect_true(exists(fn, envir = environment(), inherits = TRUE) &&
                  is.function(get(fn, envir = environment(), inherits = TRUE)),
                info = id)
  }
})

test_that("couverture_programmes : ancrages 0/1 mesurés, hors ancrage not_available sans nombres", {
  res <- ressource_couverture_programmes(
    agregats_membres_programmes_main_v2pgm(), jeu_programmes_v2pgm,
    vintages_pour_ressource_v2pgm("couverture_programmes"))

  expect_identical(res$descripteur$resource_id, "couverture_programmes")
  expect_identical(res$descripteur$unit, "adhésion")
  expect_false(res$descripteur$composable)
  # #1500 : des adhésions (0/1 par programme et commune) s'additionnent.
  expect_identical(res$descripteur$combinaison, "somme")
  expect_identical(
    res$descripteur$axes,
    list(list(name = "programme",
              keys = c("ACV", "PVD", "CRTE", "Territoires d'industrie", "ORT"))))
  expect_named(res$cellules,
               c("cible", "type", "programme", "valeur", "statut", "jeu"))

  acv <- cellule_programmes_v2pgm(res, "22001", "commune",
                                  list(programme = "ACV"))
  expect_equal(acv$valeur, 1); expect_equal(acv$statut, "measured")
  # Labellisée devant l'ORT : couverture ORT = 0 (Q-P1=B — le fait signé
  # vit dans convention_valant_ort, jamais dans le badge ORT).
  ort22001 <- cellule_programmes_v2pgm(res, "22001", "commune",
                                       list(programme = "ORT"))
  expect_equal(ort22001$valeur, 0); expect_equal(ort22001$statut, "measured")
  # Ancré mais non couvert : 0 mesuré, jamais une absence.
  expect_equal(cellule_programmes_v2pgm(
    res, "22003", "commune", list(programme = "ACV"))$valeur, 0)
  expect_equal(cellule_programmes_v2pgm(
    res, "22003", "commune", list(programme = "ORT"))$valeur, 1)
  # Non ancré : not_available, valeur absente (jamais un 0 inventé).
  crte_c <- cellule_programmes_v2pgm(res, "22001", "commune",
                                     list(programme = "CRTE"))
  expect_equal(crte_c$statut, "not_available")
  expect_true(is.na(crte_c$valeur))
  x_acv <- cellule_programmes_v2pgm(res, "200000001", "epci",
                                    list(programme = "ACV"))
  expect_equal(x_acv$statut, "not_available")
  expect_true(is.na(x_acv$valeur))
  expect_equal(cellule_programmes_v2pgm(
    res, "200000001", "epci", list(programme = "CRTE"))$valeur, 1)
  expect_equal(cellule_programmes_v2pgm(
    res, "200000002", "epci", list(programme = "ORT"))$valeur, 0)
  # Département/région/zonages/absente : dense not_available sur les 5 clés.
  for (cible_type in list(c("22", "departement"), c("53", "region"),
                          c("042", "aav"), c("29301", "uu"),
                          c("22001", "bv"), c("99999", "commune"))) {
    bloc <- res$cellules[res$cellules$cible == cible_type[1] &
                           res$cellules$type == cible_type[2], ]
    expect_equal(nrow(bloc), 5L, info = paste(cible_type, collapse = "/"))
    expect_true(all(bloc$statut == "not_available"))
    expect_true(all(is.na(bloc$valeur)))
  }

  # Jeux par clé : chaque programme porte SA source, mesuré ou vide.
  expect_identical(sources_cellule_programmes_v2pgm(
    res, "22001", "commune", list(programme = "ACV")), "acv")
  expect_identical(sources_cellule_programmes_v2pgm(
    res, "22002", "commune", list(programme = "PVD")), "pvd")
  expect_identical(sources_cellule_programmes_v2pgm(
    res, "200000001", "epci", list(programme = "CRTE")), "crte")
  expect_identical(sources_cellule_programmes_v2pgm(
    res, "200000001", "epci",
    list(programme = "Territoires d'industrie")), "territoires_industrie")
  expect_identical(sources_cellule_programmes_v2pgm(
    res, "22003", "commune", list(programme = "ORT")), "ort")
  expect_identical(sources_cellule_programmes_v2pgm(
    res, "22", "departement", list(programme = "ACV")), "acv")
  expect_identical(sources_cellule_programmes_v2pgm(
    res, "99999", "commune", list(programme = "CRTE")), "crte")

  recu <- ronde_programmes_v2pgm(res, jeu_programmes_v2pgm)
  expect_equal(recu$lignes, 5L)
  expect_equal(recu$elements, 5L * length(jeu_programmes_v2pgm$ordre_cibles))
})

test_that("convention_valant_ort : le rider par clé de label, commune seulement (Q-P1=B)", {
  res <- ressource_convention_valant_ort(
    agregats_membres_programmes_main_v2pgm(), jeu_programmes_v2pgm,
    vintages_pour_ressource_v2pgm("convention_valant_ort"))

  expect_identical(res$descripteur$resource_id, "convention_valant_ort")
  expect_identical(res$descripteur$unit, "adhésion")
  expect_false(res$descripteur$composable)
  # #1500 : des adhésions (0/1 par label) s'additionnent.
  expect_identical(res$descripteur$combinaison, "somme")
  expect_identical(res$descripteur$axes,
                   list(list(name = "programme", keys = c("ACV", "PVD"))))

  # 22001 : ACV signée → rider ACV mesuré 1, rider PVD 0 (pas de label PVD).
  expect_equal(cellule_programmes_v2pgm(
    res, "22001", "commune", list(programme = "ACV"))$valeur, 1)
  expect_equal(cellule_programmes_v2pgm(
    res, "22001", "commune", list(programme = "PVD"))$valeur, 0)
  expect_equal(cellule_programmes_v2pgm(
    res, "29002", "commune", list(programme = "ACV"))$valeur, 1)
  # 22002 PVD « Terminée » : aucun rider (ort_signee = 0).
  expect_equal(cellule_programmes_v2pgm(
    res, "22002", "commune", list(programme = "PVD"))$valeur, 0)
  # 22003 signée NON labellisée : les deux riders à 0 — le fait signé vit
  # dans couverture ORT, jamais sur une clé sans label.
  expect_equal(cellule_programmes_v2pgm(
    res, "22003", "commune", list(programme = "ACV"))$valeur, 0)
  # Hors commune : not_available sans nombres, jamais 0.
  x <- cellule_programmes_v2pgm(res, "200000001", "epci",
                                list(programme = "ACV"))
  expect_equal(x$statut, "not_available"); expect_true(is.na(x$valeur))
  bv <- cellule_programmes_v2pgm(res, "22001", "bv", list(programme = "PVD"))
  expect_equal(bv$statut, "not_available"); expect_true(is.na(bv$valeur))
  absent <- cellule_programmes_v2pgm(res, "99999", "commune",
                                     list(programme = "ACV"))
  expect_equal(absent$statut, "not_available")

  # Jeux : {label, ort} par clé, fidèles aussi sur les cellules vides.
  expect_identical(sources_cellule_programmes_v2pgm(
    res, "22001", "commune", list(programme = "ACV")), c("acv", "ort"))
  expect_identical(sources_cellule_programmes_v2pgm(
    res, "22002", "commune", list(programme = "PVD")), c("pvd", "ort"))
  expect_identical(sources_cellule_programmes_v2pgm(
    res, "200000001", "epci", list(programme = "ACV")), c("acv", "ort"))

  recu <- ronde_programmes_v2pgm(res, jeu_programmes_v2pgm)
  expect_equal(recu$lignes, 2L)
})

test_that("subventions_annuelles : totaux 2025, 0 mesuré sans convention (Q-P3=A)", {
  res <- ressource_subventions_annuelles(
    agregats_subventions_main_v2pgm(), jeu_programmes_v2pgm,
    vintages_pour_ressource_v2pgm("subventions_annuelles"))

  expect_identical(res$descripteur$unit, "€")
  expect_false(res$descripteur$composable)
  # #1500 : des montants en euros s'additionnent exactement.
  expect_identical(res$descripteur$combinaison, "somme")
  expect_identical(res$descripteur$axes,
                   list(list(name = "annee", keys = "2025")))
  expect_named(res$cellules,
               c("cible", "type", "annee", "valeur", "statut", "jeu"))
  expect_true(all(res$cellules$jeu == 1L))

  expect_equal(cellule_programmes_v2pgm(res, "22001", "commune")$valeur, 45000)
  # Aucune convention attribuable : 0 mesuré (l'export exhaustif fait foi ;
  # les exclusions P-D2 sont dites dans l'en-tête du builder).
  z <- cellule_programmes_v2pgm(res, "22003", "commune")
  expect_equal(z$valeur, 0); expect_equal(z$statut, "measured")
  # L'île compte au département/région, son EPCI inexistant n'a pas de slot.
  expect_equal(cellule_programmes_v2pgm(res, "29155", "commune")$valeur, 20000)
  expect_equal(cellule_programmes_v2pgm(res, "29", "departement")$valeur, 57000)
  expect_equal(cellule_programmes_v2pgm(res, "53", "region")$valeur, 107000)
  expect_equal(cellule_programmes_v2pgm(res, "200000001", "epci")$valeur, 50000)
  # Absente des agregats / zonage : not_available, jamais 0.
  for (cible_type in list(c("99999", "commune"), c("22001", "bv"),
                          c("042", "aav"))) {
    cell <- cellule_programmes_v2pgm(res, cible_type[1], cible_type[2])
    expect_equal(cell$statut, "not_available", info = cible_type[1])
    expect_true(is.na(cell$valeur))
  }
  expect_identical(sources_cellule_programmes_v2pgm(res, "22001", "commune"),
                   "subventions_scdl")
  expect_identical(sources_cellule_programmes_v2pgm(res, "99999", "commune"),
                   "subventions_scdl")

  recu <- ronde_programmes_v2pgm(res, jeu_programmes_v2pgm)
  expect_equal(recu$lignes, 1L)
})

test_that("subventions_par_domaine : ventilation complète en commune, jamais 0 au-dessus (P-D6)", {
  res <- ressource_subventions_par_domaine(
    agregats_subventions_main_v2pgm(), jeu_programmes_v2pgm,
    vintages_pour_ressource_v2pgm("subventions_par_domaine"))

  expect_identical(res$descripteur$unit, "€")
  expect_false(res$descripteur$composable)
  # #1500 : des montants en euros s'additionnent exactement.
  expect_identical(res$descripteur$combinaison, "somme")
  expect_identical(
    res$descripteur$axes,
    list(list(name = "domaine",
              keys = c("Agriculture", "Culture", "Développement économique",
                       "Emploi", "Tourisme")),
         list(name = "annee", keys = "2025")))
  expect_named(res$cellules,
               c("cible", "type", "domaine", "annee", "valeur", "statut", "jeu"))

  expect_equal(cellule_programmes_v2pgm(
    res, "22001", "commune",
    list(domaine = "Agriculture", annee = "2025"))$valeur, 15000)
  expect_equal(cellule_programmes_v2pgm(
    res, "22001", "commune",
    list(domaine = "Développement économique", annee = "2025"))$valeur, 30000)
  # Domaine absent d'une commune couverte : 0 mesuré (ventilation complète).
  absent <- cellule_programmes_v2pgm(
    res, "22001", "commune", list(domaine = "Culture", annee = "2025"))
  expect_equal(absent$valeur, 0); expect_equal(absent$statut, "measured")
  expect_equal(cellule_programmes_v2pgm(
    res, "29003", "commune", list(domaine = "Tourisme", annee = "2025"))$valeur, 0)
  # Au-dessus de la commune : not_available — JAMAIS 0 (la ventilation
  # supra-communale n'est pas publiée, P-D6).
  for (cible_type in list(c("200000001", "epci"), c("22", "departement"),
                          c("53", "region"), c("22001", "bv"),
                          c("99999", "commune"))) {
    bloc <- res$cellules[res$cellules$cible == cible_type[1] &
                           res$cellules$type == cible_type[2], ]
    expect_true(all(bloc$statut == "not_available"), info = cible_type[1])
    expect_true(all(is.na(bloc$valeur)), info = cible_type[1])
  }

  # Σdomaines = annuel sur les cellules mesurées des communes.
  annuelles <- ressource_subventions_annuelles(
    agregats_subventions_main_v2pgm(), jeu_programmes_v2pgm,
    vintages_pour_ressource_v2pgm("subventions_annuelles"))
  communes <- jeu_programmes_v2pgm$ordre_cibles[
    jeu_programmes_v2pgm$types_cibles == "commune" &
      jeu_programmes_v2pgm$ordre_cibles != "99999"]
  for (code in communes) {
    somme <- sum(res$cellules$valeur[res$cellules$cible == code &
                                       res$cellules$type == "commune" &
                                       res$cellules$statut == "measured"])
    total <- annuelles$cellules$valeur[annuelles$cellules$cible == code &
                                         annuelles$cellules$type == "commune"]
    expect_equal(somme, total, info = code)
  }

  recu <- ronde_programmes_v2pgm(res, jeu_programmes_v2pgm)
  expect_equal(recu$lignes, 5L)
})

test_that("les descripteurs ne portent que des faits (champs exacts, ORT daté au vintage)", {
  for (id in names(builders_programmes_v2pgm)) {
    res <- builders_programmes_v2pgm[[id]](
      agregats_pour_ressource_v2pgm(id), jeu_programmes_v2pgm,
      vintages_pour_ressource_v2pgm(id))
    attendus <- c("resource_id", "unit", "composable", "axes",
                  "valid_combinations", "target_set", "sources",
                  "source_sets", "reference_version", "derivation",
                  if (!isTRUE(res$descripteur$composable)) "combinaison")
    expect_true(setequal(names(res$descripteur), attendus), info = id)
    expect_false(any(grepl("label|theme|direction",
                           names(res$descripteur))), info = id)
    expect_identical(res$descripteur$resource_id, id, info = id)
    expect_identical(res$descripteur$target_set, "tous_territoires", info = id)
    expect_identical(res$descripteur$reference_version,
                     jeu_programmes_v2pgm$reference_version, info = id)
    expect_null(res$descripteur$valid_combinations, info = id)
    expect_named(res$descripteur$sources,
                 c("source_id", "vintage_id", "observation_date",
                   "publication_date", "license", "attribution", "url"), info = id)
  }
  # L'ORT : vintage dérivé du contenu (2026-04), dates absentes — la table
  # des vintages le dit, jamais une date de page inventée.
  res <- ressource_couverture_programmes(
    agregats_membres_programmes_main_v2pgm(), jeu_programmes_v2pgm,
    vintages_pour_ressource_v2pgm("couverture_programmes"))
  ort <- res$descripteur$sources[res$descripteur$sources$source_id == "ort", ]
  expect_identical(ort$vintage_id, "2026-04")
  expect_true(is.na(ort$observation_date))
  expect_true(is.na(ort$publication_date))
  expect_identical(ort$license, "lov2")
  acv <- res$descripteur$sources[res$descripteur$sources$source_id == "acv", ]
  expect_identical(as.character(acv$observation_date), "2025-01-01")
  expect_identical(as.character(acv$publication_date), "2025-09-24")
  # La SCDL : le millésime hebdomadaire déclaré.
  res_a <- ressource_subventions_annuelles(
    agregats_subventions_main_v2pgm(), jeu_programmes_v2pgm,
    vintages_pour_ressource_v2pgm("subventions_annuelles"))
  expect_identical(res_a$descripteur$sources$vintage_id, "2026-08-05")
})

test_that("derivation : source aux niveaux remplis, repool subventions_conventions (ADR-0054)", {
  agg <- agregats_programmes_main_v2pgm()
  jeu <- jeu_programmes_v2pgm
  attendu <- list(
    couverture_programmes = list(commune = list(mode = "source"),
                                 epci = list(mode = "source")),
    convention_valant_ort = list(commune = list(mode = "source")),
    subventions_annuelles = list(
      commune = list(mode = "repool", grain = "subventions_conventions"),
      epci = list(mode = "repool", grain = "subventions_conventions"),
      departement = list(mode = "repool", grain = "subventions_conventions"),
      region = list(mode = "repool", grain = "subventions_conventions")),
    subventions_par_domaine = list(
      commune = list(mode = "repool", grain = "subventions_conventions"))
  )
  for (id in names(builders_programmes_v2pgm)) {
    res <- builders_programmes_v2pgm[[id]](
      agregats_pour_ressource_v2pgm(id), jeu, vintages_pour_ressource_v2pgm(id))
    expect_identical(res$descripteur$derivation, attendu[[id]], info = id)
    # La complétude de l'écrivain (loi A) passe : aucun niveau rempli sans
    # déclaration, aucun niveau déclaré hors remplissage/jeu.
    canon <- ronde_programmes_v2pgm(res, jeu)$forme
    expect_identical(canon$descripteur$derivation, attendu[[id]], info = id)
  }

  # Jeu commune-seule : seules les communes sont déclarées (jamais
  # l'univers des types, jamais un niveau hérité).
  lignes <- agg$code %in% c("22001", "22002")
  jeu_communes <- list(ordre_cibles = agg$code[lignes],
                       types_cibles = agg$type[lignes],
                       reference_version = "test-v1")
  attendu_commune <- list(
    couverture_programmes = list(commune = list(mode = "source")),
    convention_valant_ort = list(commune = list(mode = "source")),
    subventions_annuelles = list(
      commune = list(mode = "repool", grain = "subventions_conventions")),
    subventions_par_domaine = list(
      commune = list(mode = "repool", grain = "subventions_conventions")))
  for (id in names(builders_programmes_v2pgm)) {
    res <- builders_programmes_v2pgm[[id]](
      agregats_pour_ressource_v2pgm(id)[lignes, ], jeu_communes,
      vintages_pour_ressource_v2pgm(id))
    expect_identical(res$descripteur$derivation, attendu_commune[[id]],
                     info = id)
    ronde_programmes_v2pgm(res, jeu_communes)
  }
})

test_that("derivation vide : jeu zonage-seul, aucun niveau rempli — carte vide acceptée (loi A, revue S6)", {
  # Les helpers partagés (ressources_commun.R) : le sélecteur de niveaux
  # remplis suit le prédicat de la loi A (!= not_available, les autres
  # statuts comptent comme remplis) ; les cartes source/repool rendent
  # une carte vide sur aucun niveau, jamais un refus.
  expect_identical(niveaux_remplis(c("commune", "epci"),
                                   c("suppressed", "not_available")),
                   "commune")
  expect_identical(niveaux_remplis(c("commune", "epci"),
                                   c("not_available", "not_available")),
                   character(0))
  expect_identical(derivation_source(character(0)),
                   stats::setNames(list(), character(0)))
  expect_identical(derivation_repool(character(0), "grain_test"),
                   stats::setNames(list(), character(0)))

  jeu_zones <- list(ordre_cibles = c("042", "22001"),
                    types_cibles = c("aav", "bv"),
                    reference_version = "test-v1")
  # Agregats zonage-seuls par bloc (lignes NA partout, année présente côté
  # subventions) : chaque builder, nourri de la table de SON bloc, ne
  # remplit aucun niveau du jeu.
  for (id in names(builders_programmes_v2pgm)) {
    agg_bloc <- agregats_pour_ressource_v2pgm(id)
    agg_zones <- agg_bloc[0, ]
    for (paire in list(c("042", "aav"), c("22001", "bv"))) {
      ligne <- agg_bloc[1L, ]
      ligne[] <- NA
      ligne$code <- paire[1]; ligne$type <- paire[2]
      if ("annee_reference" %in% names(ligne)) ligne$annee_reference <- 2025L
      agg_zones <- rbind(agg_zones, ligne)
    }
    res <- builders_programmes_v2pgm[[id]](
      agg_zones, jeu_zones, vintages_pour_ressource_v2pgm(id))
    expect_true(all(res$cellules$statut == "not_available"), info = id)
    expect_identical(res$descripteur$derivation,
                     stats::setNames(list(), character(0)), info = id)
    ronde_programmes_v2pgm(res, jeu_zones)
  }
})

test_that("bout-en-bout : les 4 builders sur les agregats de leur bloc (scission S7 P4)", {
  # Chaque ressource est nourrie de l'agrégat ET des vintages de SON bloc
  # (routage dérivé du registre) : un builder lisant la colonne de l'autre
  # bloc échouerait ici sur colonne manquante.
  agg_membres <- construire_agregats_membres_programmes(
    donnees_programmes_v2pgm(), base_epci_programmes_v2pgm(),
    vintages_programmes_v2pgm())
  agg_subventions <- construire_agregats_subventions(
    conventions_programmes_v2pgm(), base_epci_programmes_v2pgm(),
    vintages_programmes_v2pgm())
  jeu <- list(
    ordre_cibles = c(agg_membres$code, "99999", "22001"),
    types_cibles = c(agg_membres$type, "commune", "bv"),
    reference_version = "test-v1")
  vint <- vintages_programmes_v2pgm()
  vint_membres <- vintages_pour_ressource_v2pgm("couverture_programmes")
  vint_subventions <- vintages_pour_ressource_v2pgm("subventions_annuelles")

  # Comptes de slots du fixture : 15 cibles (13 agregats + absente +
  # zonage), les mesurés suivant exactement la matrice d'ancrage.
  res_couv <- ressource_couverture_programmes(agg_membres, jeu, vint_membres)
  expect_equal(sum(res_couv$cellules$statut == "measured"), 30L)
  expect_equal(sum(res_couv$cellules$statut == "not_available"), 45L)
  expect_equal(cellule_programmes_v2pgm(
    res_couv, "22001", "commune", list(programme = "ORT"))$valeur, 0)
  expect_equal(cellule_programmes_v2pgm(
    res_couv, "200000001", "epci", list(programme = "ORT"))$valeur, 1)
  ronde_programmes_v2pgm(res_couv, jeu)

  res_rider <- ressource_convention_valant_ort(agg_membres, jeu, vint_membres)
  expect_equal(sum(res_rider$cellules$statut == "measured"), 16L)
  expect_equal(cellule_programmes_v2pgm(
    res_rider, "22001", "commune", list(programme = "ACV"))$valeur, 1)
  ronde_programmes_v2pgm(res_rider, jeu)

  res_ann <- ressource_subventions_annuelles(agg_subventions, jeu, vint_subventions)
  expect_equal(sum(res_ann$cellules$statut == "measured"), 13L)
  expect_equal(cellule_programmes_v2pgm(
    res_ann, "29155", "commune")$valeur, 20000)
  expect_equal(cellule_programmes_v2pgm(
    res_ann, "29", "departement")$valeur, 57000)
  ronde_programmes_v2pgm(res_ann, jeu)

  res_dom <- ressource_subventions_par_domaine(agg_subventions, jeu, vint_subventions)
  expect_identical(res_dom$descripteur$axes[[1]]$keys,
                   c("Agriculture", "Culture", "Développement économique",
                     "Emploi", "Tourisme"))
  expect_equal(sum(res_dom$cellules$statut == "measured"), 40L)
  expect_equal(sum(res_dom$cellules$statut == "not_available"), 35L)
  expect_equal(cellule_programmes_v2pgm(
    res_dom, "22001", "commune",
    list(domaine = "Agriculture", annee = "2025"))$valeur, 15000)
  x_dom <- cellule_programmes_v2pgm(
    res_dom, "200000001", "epci", list(domaine = "Agriculture", annee = "2025"))
  expect_equal(x_dom$statut, "not_available")
  expect_true(is.na(x_dom$valeur))
  ronde_programmes_v2pgm(res_dom, jeu)
})

test_that("cellules publiées : rider 22005 signé sans date, ORT de l'île sans EPCI, €0 mesuré au-dessus de la commune (revue S2)", {
  vint <- vintages_programmes_v2pgm()

  # P-D4 publié : la labellisée signée SANS actualisation (22005 ACV) —
  # rider mesuré 1 (le drapeau des membres suit l'ensemble signé, sans
  # filtre de date) et couverture ORT mesurée 0 (jamais de double badge).
  donnees <- donnees_programmes_v2pgm()
  donnees$acv <- dplyr::bind_rows(donnees$acv, tibble::tibble(
    code_commune = "22005", nom_commune = "Commune H", id_acv = "ACV003"))
  donnees$ort <- dplyr::bind_rows(donnees$ort, tibble::tibble(
    code_commune = "22005", statut = "Signée",
    actualisation = NA_character_))
  base <- dplyr::bind_rows(base_epci_programmes_v2pgm(), tibble::tibble(
    CODGEO = "22005", LIBGEO = "Commune H", EPCI = "200000001",
    LIBEPCI = "EPCI X", DEP = "22", REG = "53"))
  agg <- construire_agregats_membres_programmes(
    donnees, base, vint)
  jeu <- list(ordre_cibles = agg$code, types_cibles = agg$type,
              reference_version = "test-v1")
  rider <- ressource_convention_valant_ort(agg, jeu, vint)
  cell <- cellule_programmes_v2pgm(rider, "22005", "commune",
                                   list(programme = "ACV"))
  expect_equal(cell$valeur, 1); expect_equal(cell$statut, "measured")
  couvs <- ressource_couverture_programmes(agg, jeu, vint)
  cell_o <- cellule_programmes_v2pgm(couvs, "22005", "commune",
                                     list(programme = "ORT"))
  expect_equal(cell_o$valeur, 0); expect_equal(cell_o$statut, "measured")

  # B1 publié : l'île 29155 signée datée — couverture ORT mesurée 1 en
  # commune, et les deux EPCI inchangés (aucun slot EPCI pour l'île).
  donnees_ile <- donnees_programmes_v2pgm()
  donnees_ile$ort <- dplyr::bind_rows(donnees_ile$ort, tibble::tibble(
    code_commune = "29155", statut = "Signée", actualisation = "2026-02-15"))
  agg_ile <- construire_agregats_membres_programmes(
    donnees_ile, base_epci_programmes_v2pgm(), vint)
  jeu_ile <- list(ordre_cibles = agg_ile$code, types_cibles = agg_ile$type,
                  reference_version = "test-v1")
  couvs_ile <- ressource_couverture_programmes(agg_ile, jeu_ile, vint)
  cell_ile <- cellule_programmes_v2pgm(couvs_ile, "29155", "commune",
                                       list(programme = "ORT"))
  expect_equal(cell_ile$valeur, 1); expect_equal(cell_ile$statut, "measured")
  expect_equal(cellule_programmes_v2pgm(
    couvs_ile, "200000002", "epci", list(programme = "ORT"))$valeur, 0)

  # Q-P3 publié au-dessus de la commune : sans aucune convention 2025 sur
  # le département 29 (29002 et l'île retirées), l'EPCI Y et le
  # département 29 portent un 0 MESURÉ en cellules (pas seulement en
  # agregats) ; la région garde le total du 22.
  brutes <- conventions_brutes_v2pgm()
  brutes <- brutes[!(brutes$dossier_commune_insee %in% c("29002", "29155") &
                       grepl("^2025", brutes$dateconvention)), ]
  agg_sans29 <- construire_agregats_subventions(
    normaliser_subventions_scdl(brutes),
    base_epci_programmes_v2pgm(), vint)
  expect_equal(agg_sans29$montant_annuel[
    agg_sans29$code == "200000002" & agg_sans29$type == "epci"], 0)
  expect_equal(agg_sans29$montant_annuel[
    agg_sans29$code == "29002" & agg_sans29$type == "commune"], 0)
  jeu_sans29 <- list(ordre_cibles = agg_sans29$code,
                     types_cibles = agg_sans29$type,
                     reference_version = "test-v1")
  ann <- ressource_subventions_annuelles(agg_sans29, jeu_sans29, vint)
  for (cible_type in list(c("200000002", "epci"), c("29", "departement"),
                          c("29001", "commune"))) {
    cell0 <- cellule_programmes_v2pgm(ann, cible_type[1], cible_type[2])
    expect_equal(cell0$valeur, 0, info = cible_type[1])
    expect_equal(cell0$statut, "measured", info = cible_type[1])
  }
  expect_equal(cellule_programmes_v2pgm(ann, "53", "region")$valeur, 50000)
  ronde_programmes_v2pgm(ann, jeu_sans29)
})

test_that("refus bruyants : colonnes manquantes, couples doublés ou hors jeu", {
  agg_membres <- agregats_membres_programmes_main_v2pgm()
  agg_subventions <- agregats_subventions_main_v2pgm()
  jeu <- jeu_programmes_v2pgm
  vint_membres <- vintages_pour_ressource_v2pgm("couverture_programmes")
  vint_subventions <- vintages_pour_ressource_v2pgm("subventions_annuelles")

  sans_mem_acv <- agg_membres[, names(agg_membres) != "mem_acv"]
  expect_error(ressource_couverture_programmes(sans_mem_acv, jeu, vint_membres),
               "mem_acv")
  sans_montant <- agg_subventions[, names(agg_subventions) != "montant_annuel"]
  expect_error(ressource_subventions_annuelles(sans_montant, jeu, vint_subventions),
               "montant_annuel")
  sans_signee <- agg_membres[, names(agg_membres) != "ort_signee"]
  expect_error(ressource_convention_valant_ort(sans_signee, jeu, vint_membres),
               "ort_signee")
  sans_annee <- agg_subventions[, names(agg_subventions) != "annee_reference"]
  expect_error(ressource_subventions_annuelles(sans_annee, jeu, vint_subventions),
               "annee_reference")
  domaines <- c("Agriculture", "Culture", "Développement économique",
                "Emploi", "Tourisme")
  sans_domaines <- agg_subventions[, !(names(agg_subventions) %in% domaines)]
  expect_error(ressource_subventions_par_domaine(sans_domaines, jeu, vint_subventions),
               "subventions_par_domaine")

  agg_doublet <- rbind(agg_membres,
                       agg_membres[agg_membres$code == "22001", ])
  expect_error(ressource_couverture_programmes(agg_doublet, jeu, vint_membres),
               "22001")
  ligne_extra <- agg_subventions[1L, ]
  ligne_extra$code <- "99998"
  agg_extra <- rbind(agg_subventions, ligne_extra)
  expect_error(ressource_subventions_annuelles(agg_extra, jeu, vint_subventions),
               "99998")

  jeu_sans_types <- jeu
  jeu_sans_types$types_cibles <- NULL
  expect_error(ressource_couverture_programmes(agg_membres, jeu_sans_types, vint_membres),
               "types_cibles")
})

test_that("refus par bloc : entrées hors contrat et branches année des builders (revue S6, scission S7 P4)", {
  donnees <- donnees_programmes_v2pgm()
  conventions <- conventions_programmes_v2pgm()
  base <- base_epci_programmes_v2pgm()
  vint <- vintages_programmes_v2pgm()
  construire_membres <- function(donnees = donnees_programmes_v2pgm(),
                                 base_epci = base_epci_programmes_v2pgm()) {
    construire_agregats_membres_programmes(donnees, base_epci, vint)
  }
  construire_subventions <- function(conventions = conventions_programmes_v2pgm(),
                                     base_epci = base_epci_programmes_v2pgm()) {
    construire_agregats_subventions(conventions, base_epci, vint)
  }

  # Bloc adhésions : élément absent des donnees / colonne ORT absente.
  sans_ort <- donnees; sans_ort$ort <- NULL
  expect_error(construire_membres(donnees = sans_ort), "absent")
  ort_sans_statut <- donnees
  ort_sans_statut$ort$statut <- NULL
  expect_error(construire_membres(donnees = ort_sans_statut), "statut")
  # Bloc subventions : colonne de conventions absente.
  expect_error(construire_subventions(
    conventions = conventions[, names(conventions) != "montant"]), "montant")
  # Les DEUX blocs : colonne de base absente, CODGEO en double, DEP NA —
  # la validation de la base est la pièce partagée des deux agrégats, elle
  # refuse dans chacun (préfixe du builder appelant, même détail).
  for (construire in list(construire_membres, construire_subventions)) {
    expect_error(construire(base_epci = base[, names(base) != "DEP"]), "DEP")
    expect_error(construire(base_epci = dplyr::bind_rows(base, base[1, ])),
                 "CODGEO unique")
    base_dep_na <- base; base_dep_na$DEP[1] <- NA
    expect_error(construire(base_epci = base_dep_na), "CODGEO unique")
  }
  # Bloc adhésions : adhésion hors univers (CRTE d'un EPCI absent de la
  # base) et commune ORT inconnue du référentiel (refus v1 propagé).
  crte_hors <- donnees
  crte_hors$crte <- dplyr::bind_rows(crte_hors$crte, tibble::tibble(
    id_crte = "crte-hors", lib_crte = "CRTE hors base", type_grp_crte = "mono",
    nature_juridique = "CC", siren_epci = "200000099"))
  expect_error(construire_membres(donnees = crte_hors), "200000099")
  ort_inconnue <- donnees
  ort_inconnue$ort <- dplyr::bind_rows(ort_inconnue$ort, tibble::tibble(
    code_commune = "99999", statut = "Signée", actualisation = "2026-02-15"))
  expect_error(construire_membres(donnees = ort_inconnue), "99999")
  # Bloc subventions : domaine inutilisable comme clé (deux-points).
  conventions_colon <- conventions
  conventions_colon$programme_libl[1] <- "Domaine: interdit"
  expect_error(construire_subventions(conventions = conventions_colon),
               "inutilisable")

  # Branches année des builders de ressources : plusieurs années ou
  # aucune dans les agregats — refus nommant la ressource, jamais un axe
  # deviné (la colonne absente est épinglée au test précédent). Sur la
  # table du bloc subventions seul.
  agg <- agregats_subventions_main_v2pgm()
  jeu <- jeu_programmes_v2pgm
  vint_subventions <- vintages_pour_ressource_v2pgm("subventions_annuelles")
  agg_multi <- agg
  agg_multi$annee_reference <- c(rep(2025L, nrow(agg) - 1L), 2024L)
  expect_error(ressource_subventions_annuelles(agg_multi, jeu, vint_subventions),
               "annee_reference unique")
  expect_error(ressource_subventions_par_domaine(agg_multi, jeu, vint_subventions),
               "annee_reference unique")
  agg_na <- agg
  agg_na$annee_reference <- NA_integer_
  expect_error(ressource_subventions_annuelles(agg_na, jeu, vint_subventions),
               "annee_reference unique")
  expect_error(ressource_subventions_par_domaine(agg_na, jeu, vint_subventions),
               "annee_reference unique")
})

test_that("scission S7 P4 : chaque builder refuse la table de l'autre bloc, et le routage de test refuse bruyamment l'inconnu", {
  jeu <- jeu_programmes_v2pgm
  # Alimentation croisée : la table des subventions n'a aucune colonne
  # mem_* (et inversement) — le refus nomme la colonne manquante, jamais
  # un défaut silencieux vers l'autre bloc.
  expect_error(
    ressource_couverture_programmes(
      agregats_subventions_main_v2pgm(), jeu,
      vintages_pour_ressource_v2pgm("subventions_annuelles")),
    "mem_acv")
  expect_error(
    ressource_subventions_annuelles(
      agregats_membres_programmes_main_v2pgm(), jeu,
      vintages_pour_ressource_v2pgm("couverture_programmes")),
    "montant_annuel")
  # Routage dérivé du registre : un id inconnu arrête bruyamment (jamais
  # une route par défaut) — les deux helpers partagent la discipline.
  expect_error(agregats_pour_ressource_v2pgm("ressource_inconnue"), "inconnue")
  expect_error(vintages_pour_ressource_v2pgm("ressource_inconnue"), "inconnue")
})
