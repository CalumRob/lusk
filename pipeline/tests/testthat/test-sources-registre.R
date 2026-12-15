# Registre des sources — une ligne par fichier téléchargé (issue #1424, tranches S1+S2)
# ----------------------------------------------------------------------------------
# sources_registre() assemble le registre à l'APPEL depuis les fragments
# canoniques MANIFEST_* (aucune ligne retapée, depuis S2 aucune ligne déclarée
# deux fois), puis le vérifie par verifier_contrat_sources(). Il n'y a
# volontairement AUCUN objet SOURCES au chargement du package (revue #1427) :
# l'assemblage ne doit dépendre d'aucun ordre alphabétique de chargement des
# fichiers — quand le layout S7 renommera les fragments en sources_*.R
# (sources_registre.R trierait alors AVANT sources_rp.R), le registre restera
# correct sans y toucher. Un bind_rows de 67 lignes est sans coût : pas de
# valeur cachée au niveau supérieur.
# Déduplication selon les décisions du 2026-12-13 (S2 : les déclarations
# doublons ont disparu, les manifestes de thème sont des vues du registre) :
#   - Q1 : les ids canoniques sont les ids publiés — epci, serie_historique,
#     logements, ocsge_artificialisation_* ; les doublons rp_logement_princ et
#     ocsge_reseaux_* (IDS_SOURCES_RETIRES) ne sont déclarés nulle part.
#   - Q2 : DS_RP_LOGEMENT_PRINC_2023_CSV_FR.zip garde la date_publication
#     2026-06-30 de la ligne Habitat (logements).
# Le registre fait 67 lignes (une par fichier), déclarées une fois chacune
# dans les fragments liés par sources_registre(). Les neuf manifestes de thème
# et référentiels, eux, restent des vues : bind_rows des ensembles porte
# 77 lignes (les lignes partagées y figurent sous chaque agrégat qui les
# consomme — le snapshot SIRENE sous ses deux blocs depuis #1424 S7 P3,
# epci sous ses deux blocs ex-milieux depuis #1424 S7 P5),
# 67 ids et 67 fichiers uniques.
# Le graphe télécharge désormais par source depuis le registre (S2,
# test-targets-graphe-*) : les formes publiées ne bougent pas.

# --- utilitaires de comparaison ligne à ligne ---------------------------------
# Une cellule absente (colonne pas encore dans l'objet d'origine) vaut NA pour
# une colonne caractère, NULL pour la colonne liste `pull` — c'est exactement
# le remplissage que dplyr::bind_rows applique quand il fait l'union des
# schémas. Les fonctions de `pull` se comparent par identical() (mêmes objets).
valeur_cellule_registre <- function(ligne, colonne) {
  if (!colonne %in% names(ligne)) return(quote(.colonne_absente))
  ligne[[colonne]][[1]]
}

cellules_egales_registre <- function(a, b) {
  absent_a <- identical(a, quote(.colonne_absente))
  absent_b <- identical(b, quote(.colonne_absente))
  if (absent_a && absent_b) return(TRUE)
  if (absent_a) return(is.null(b) || (is.atomic(b) && length(b) == 1L && is.na(b)))
  if (absent_b) return(is.null(a) || (is.atomic(a) && length(a) == 1L && is.na(a)))
  identical(a, b)
}

colonnes_differentes_registre <- function(a, b) {
  cols <- union(names(a), names(b))
  cols[!vapply(cols, function(cl) {
    cellules_egales_registre(valeur_cellule_registre(a, cl), valeur_cellule_registre(b, cl))
  }, logical(1))]
}

ligne_par_id_registre <- function(df, id) df[df$id == id, , drop = FALSE][1, , drop = FALSE]

# expect_setequal de cette version de testthat n'a pas d'argument `info` —
# l'équivalent avec le contexte (fragment/id) dans le message d'échec.
expect_ensemble_info <- function(objet, attendu, info = "") {
  testthat::expect_true(
    setequal(as.character(objet), as.character(attendu)),
    info = info
  )
}

# Les sous-ensembles déclarés par les agrégats (issue #1424 S7 P0 : les
# manifestes-vues de thème sont supprimés — chaque agrégat déclare ses ids de
# fragments, lus dans le registre), dans l'ordre de l'assemblage du registre.
manifestes_telecharges <- function() {
  list(
    population = sources_pour(registre_agregats()[["population"]]$sources),
    logement_stock = sources_pour(registre_agregats()[["logement_stock"]]$sources),
    prix_dvf = sources_pour(registre_agregats()[["prix_dvf"]]$sources),
    dpe = sources_pour(registre_agregats()[["dpe"]]$sources),
    eco_activites = sources_pour(registre_agregats()[["eco_activites"]]$sources),
    structure_etablissements = sources_pour(registre_agregats()[["structure_etablissements"]]$sources),
    effectifs_salaries = sources_pour(registre_agregats()[["effectifs_salaries"]]$sources),
    chomage = sources_pour(registre_agregats()[["chomage"]]$sources),
    artificialisation = sources_pour(registre_agregats()[["artificialisation"]]$sources),
    enaf = sources_pour(registre_agregats()[["enaf"]]$sources),
    voitures_menage = sources_pour(registre_agregats()[["voitures_menage"]]$sources),
    reseaux = sources_pour(registre_agregats()[["reseaux"]]$sources),
    surface_routiere = sources_pour(registre_agregats()[["surface_routiere"]]$sources),
    offre_tc = sources_pour(registre_agregats()[["offre_tc"]]$sources),
    offre_cyclable = sources_pour(registre_agregats()[["offre_cyclable"]]$sources),
    stationnement = sources_pour(registre_agregats()[["stationnement"]]$sources),
    ravitaillement = sources_pour(registre_agregats()[["ravitaillement"]]$sources),
    raccordement = sources_pour(registre_agregats()[["raccordement"]]$sources),
    aedar = sources_pour(registre_agregats()[["aedar"]]$sources),
    membres_programmes = sources_pour(registre_agregats()[["membres_programmes"]]$sources),
    subventions = sources_pour(registre_agregats()[["subventions"]]$sources),
    MANIFEST_CLASSES_DENSITE = MANIFEST_CLASSES_DENSITE,
    MANIFEST_CLASSES_LITTORAL = MANIFEST_CLASSES_LITTORAL,
    MANIFEST_APPARTENANCES = MANIFEST_APPARTENANCES
  )
}

# Les doublons retirés (Q1, décision du 2026-12-13 ; retrait S2) : aucun
# manifeste ni fragment ne les déclare plus — l'ensemble figé
# IDS_SOURCES_RETIRES en est la trace, et les contrats ci-dessous épinglent
# leur absence partout (registre, manifestes, fragments).
# Le registre assemblé pour ce fichier de tests (appel à sources_registre() —
# le package ne porte aucun objet registre au chargement).
registre <- sources_registre()

# --- le registre lui-même ------------------------------------------------------

test_that("sources_registre() : 72 lignes, id et fichier uniques, schéma union exact", {
  expect_s3_class(registre, "tbl_df")
  expect_equal(nrow(registre), 72L)
  expect_equal(anyDuplicated(registre$id), 0L)
  expect_equal(anyDuplicated(registre$fichier), 0L)
  expect_false(anyNA(registre$id))
  expect_false(anyNA(registre$fichier))

  # Le schéma est l'union des colonnes des manifestes d'aujourd'hui : le noyau
  # commun, la colonne liste `pull` du DPE, les extras SIRENE et Flores, la
  # colonne `vintage_basis` des fragments Mobilité (osm/korrigo/bornes) et le
  # `sha256` épinglé des classes et des appartenances.
  expect_identical(
    names(registre),
    c("id", "source", "url", "fichier", "vintage", "date_reference",
      "date_publication", "licence", "note", "mode", "type", "pull",
      "naf_version", "date_extraction", "champ_commune", "champ_actif",
      "champ_naf", "champ_libelle", "champ_traitement", "regle_selection",
      "classification", "mesures", "tranches_effectifs", "geographie",
      "vintage_basis", "sha256")
  )
})

test_that("sources_registre() : les ids canoniques Q1 sont là, les doublons retirés absents", {
  expect_true(all(c("epci", "serie_historique", "logements",
                    paste0("ocsge_artificialisation_", c("22_2025", "29_2024",
                                                         "35_2023", "56_2024"))) %in%
                  registre$id))
  expect_false(any(IDS_SOURCES_RETIRES %in% registre$id))
  # La liste des retirés est épinglée au littéral : ensemble figé de la
  # décision Q1 (sources_registre.R), trace du retrait effectif en S2.
  expect_setequal(
    IDS_SOURCES_RETIRES,
    c("rp_logement_princ", "ocsge_reseaux_22_2025", "ocsge_reseaux_29_2024",
      "ocsge_reseaux_35_2023", "ocsge_reseaux_56_2024")
  )

  # Q2 : la ligne gardée du RP logements est celle de l'Habitat, avec sa date
  # de publication du dossier complet (2026-06-30), pas celle de Mobilité.
  ligne_logements <- ligne_par_id_registre(registre, "logements")
  expect_equal(ligne_logements$fichier, "DS_RP_LOGEMENT_PRINC_2023_CSV_FR.zip")
  expect_equal(ligne_logements$vintage, "2023")
  expect_equal(ligne_logements$date_reference, "2023-01-01")
  expect_equal(ligne_logements$date_publication, "2026-06-30")
  expect_setequal(
    colonnes_differentes_registre(ligne_logements, ligne_par_id_registre(MANIFEST_RP_LOGEMENT, "logements")),
    character(0)
  )

  # La ligne gardée de la série historique est le fragment canonique
  # MANIFEST_SERIE_HISTORIQUE, lié par Démographie (S2). Ses champs
  # PUBLIÉS sont épinglés au littéral sur la ligne du REGISTRE (revue #1428
  # S-3 : comparer registre et sous-ensemble démographie du registre serait
  # vacu — même ligne) : une dérive du fragment canonique échouerait ici.
  # Seule la `note` (non publiée) est celle du fragment Milieux ; les pins
  # littéraux de la même ligne vivent aussi dans test-vintage.R et
  # test-sources-enaf-artificialisation.R.
  ligne_serie <- ligne_par_id_registre(registre, "serie_historique")
  expect_equal(ligne_serie$source, "INSEE — Série historique du recensement")
  expect_equal(ligne_serie$licence, "lov2")
  expect_equal(ligne_serie$mode, "cron")
  expect_equal(ligne_serie$type, "fichier")
  expect_equal(ligne_serie$url,
               "https://api.insee.fr/melodi/file/DS_RP_SERIE_HISTORIQUE/DS_RP_SERIE_HISTORIQUE_2023_CSV_FR")
  expect_equal(ligne_serie$fichier, "DS_RP_SERIE_HISTORIQUE_2023_CSV_FR.zip")
  expect_equal(ligne_serie$vintage, "2023")
  expect_equal(ligne_serie$date_reference, "2023-01-01")
  expect_equal(ligne_serie$date_publication, "2026-06-30")
})

test_that("sources_registre() : les sous-ensembles des agrégats (91 lignes) recouvrent le registre (72)", {
  # Issue #1424 S7 P0 : les manifestes-vues de thème sont supprimés — le fait
  # prouvé ici est celui qui survit : les ids déclarés par les agrégats (lus
  # dans le registre) recouvrent exactement les 67 ids, chaque ligne partagée
  # (`epci`, `serie_historique`, `logements`, OCS-GE courants) comptée par
  # consommateur : 77 lignes au total (76 avant #1424 S7 P5, epci comptant
  # désormais pour ses deux blocs ex-milieux enaf et artificialisation ;
  # 75 avant #1424 S7 P3, le snapshot SIRENE comptant pour ses deux blocs
  # éco et structure), 67 ids et 67 fichiers uniques, aucun id retiré.
  U <- dplyr::bind_rows(manifestes_telecharges())
  expect_equal(nrow(U), 91L)
  expect_equal(length(unique(U$id)), 72L)
  expect_equal(length(unique(U$fichier)), 72L)
  expect_false(any(IDS_SOURCES_RETIRES %in% U$id))
  expect_setequal(registre$id, unique(U$id))
})

test_that("sources_registre() : chaque ligne de fragment MANIFEST_* est reprise à l'identique", {
  fragments <- list(
    # `menages` et `age_detail` (propres à Démographie), sièges dans
    # sources_rp.R depuis S7 P0.
    MANIFEST_MENAGES = MANIFEST_MENAGES,
    MANIFEST_AGE_DETAIL = MANIFEST_AGE_DETAIL,
    MANIFEST_EPCI = MANIFEST_EPCI,
    MANIFEST_RP_LOGEMENT = MANIFEST_RP_LOGEMENT,
    MANIFEST_DVF = MANIFEST_DVF,
    MANIFEST_DPE = MANIFEST_DPE,
    MANIFEST_SIRENE = MANIFEST_SIRENE,
    MANIFEST_FLORES = MANIFEST_FLORES,
    MANIFEST_RP_CHOMAGE = MANIFEST_RP_CHOMAGE,
    MANIFEST_CONSOENAF = MANIFEST_CONSOENAF,
    MANIFEST_SERIE_HISTORIQUE = MANIFEST_SERIE_HISTORIQUE,
    MANIFEST_OCSGE = MANIFEST_OCSGE,
    MANIFEST_OCSGE_PATCH = MANIFEST_OCSGE_PATCH,
    MANIFEST_OSM_RESEAUX = MANIFEST_OSM_RESEAUX,
    MANIFEST_AMENAGEMENTS_CYCLABLES = MANIFEST_AMENAGEMENTS_CYCLABLES,
    MANIFEST_COMMUNES_LIMITES = MANIFEST_COMMUNES_LIMITES,
    MANIFEST_KORRIGO = MANIFEST_KORRIGO,
    MANIFEST_BORNES = MANIFEST_BORNES,
    MANIFEST_STATIONNEMENT_VELO = MANIFEST_STATIONNEMENT_VELO,
    MANIFEST_BPE_B316 = MANIFEST_BPE_B316,
    MANIFEST_AEDAR_ADRESSES = MANIFEST_AEDAR_ADRESSES,
    MANIFEST_AEDAR = MANIFEST_AEDAR,
    MANIFEST_COG_PASSAGE = MANIFEST_COG_PASSAGE,
    MANIFEST_SNCF_VOYAGEURS = MANIFEST_SNCF_VOYAGEURS,
    MANIFEST_DILA_BDL = MANIFEST_DILA_BDL,
    MANIFEST_ACV = MANIFEST_ACV,
    MANIFEST_PVD = MANIFEST_PVD,
    MANIFEST_CRTE = MANIFEST_CRTE,
    MANIFEST_TI = MANIFEST_TI,
    MANIFEST_ORT = MANIFEST_ORT,
    MANIFEST_SUBVENTIONS = MANIFEST_SUBVENTIONS,
    MANIFEST_CLASSES_DENSITE = MANIFEST_CLASSES_DENSITE,
    MANIFEST_CLASSES_LITTORAL = MANIFEST_CLASSES_LITTORAL,
    MANIFEST_APPARTENANCES = MANIFEST_APPARTENANCES
  )

  # Chaque fragment encore déclaré est assemblé dans le registre À
  # L'IDENTIQUE (S2 : les fragments des doublons retirés —
  # MANIFEST_MOBILITE_RP_LOGEMENT, MANIFEST_MOBILITE_OCSGE_RESEAUX — ont
  # disparu avec leurs lignes ; MANIFEST_EPCI est le siège unique de `epci`,
  # MANIFEST_SERIE_HISTORIQUE celui de `serie_historique`) ; les ids
  # des fragments couvrent exactement le registre.
  ids_fragments <- unique(unlist(lapply(fragments, function(f) f$id)))
  expect_setequal(ids_fragments, registre$id)
  expect_false(any(IDS_SOURCES_RETIRES %in% ids_fragments))

  for (nom in names(fragments)) {
    fragment <- fragments[[nom]]
    for (i in seq_len(nrow(fragment))) {
      ligne <- fragment[i, , drop = FALSE]
      id <- ligne$id[[1]]
      expect_ensemble_info(
        colonnes_differentes_registre(ligne, ligne_par_id_registre(registre, id)),
        character(0),
        info = paste(nom, id)
      )
    }
  }
})

test_that("sources_registre() : la ligne epci gardée est celle du fragment unique (pull NULL)", {
  # Issue #1424 S7 P0 : il n'y a plus de copies par thème de la ligne `epci` —
  # un seul fragment (MANIFEST_EPCI), une seule ligne du registre, lue par les
  # agrégats consommateurs (population, logement_stock, les deux blocs
  # ex-milieux depuis #1424 S7 P5). L'élément `pull` de la ligne gardée est NULL
  # (la colonne liste du schéma union, remplie par le fragment DPE).
  epci_registre <- ligne_par_id_registre(registre, "epci")
  expect_setequal(
    colonnes_differentes_registre(epci_registre,
                                  ligne_par_id_registre(MANIFEST_EPCI, "epci")),
    character(0))
  expect_null(epci_registre$pull[[1]])
  for (slug in c("population", "logement_stock", "enaf",
                 "artificialisation")) {
    expect_true("epci" %in% registre_agregats()[[slug]]$sources, info = slug)
    expect_true(setequal(
      colonnes_differentes_registre(
        ligne_par_id_registre(
          sources_pour(registre_agregats()[[slug]]$sources), "epci"),
        epci_registre),
      character(0)), info = slug)
  }
})

test_that("sources_registre() : les extras du schéma union sont repris des fragments", {
  # pull DPE : les fonctions de pull arrivent intactes dans le registre
  dpe_registre <- ligne_par_id_registre(registre, "dpe_22")
  expect_identical(dpe_registre$pull[[1]], MANIFEST_DPE$pull[[1]])
  expect_true(is.function(dpe_registre$pull[[1]]))

  # extras SIRENE (lus par reshape_economie_sirene.R) et Flores
  sirene <- ligne_par_id_registre(registre, "sirene_snapshot")
  expect_setequal(
    colonnes_differentes_registre(sirene, ligne_par_id_registre(MANIFEST_SIRENE, "sirene_snapshot")),
    character(0)
  )
  flores <- ligne_par_id_registre(registre, "flores_a88")
  expect_setequal(
    colonnes_differentes_registre(flores, ligne_par_id_registre(MANIFEST_FLORES, "flores_a88")),
    character(0)
  )

  # sha256 épinglés des classes et des appartenances, vintage_basis Mobilité
  expect_identical(ligne_par_id_registre(registre, "classe_densite_communale")$sha256,
                   MANIFEST_CLASSES_DENSITE$sha256)
  expect_false(anyNA(registre$sha256[registre$id %in% MANIFEST_APPARTENANCES$id]))
  expect_equal(ligne_par_id_registre(registre, "osm_reseaux")$vintage_basis,
               ligne_par_id_registre(MANIFEST_OSM_RESEAUX, "osm_reseaux")$vintage_basis)
})

# --- verifier_contrat_sources ---------------------------------------------------

test_that("verifier_contrat_sources : le registre assemblé passe le contrat", {
  expect_true(verifier_contrat_sources(registre))
})

test_that("sources_registre() rejoue le contrat : un manifeste altéré fait refuser l'appel", {
  # Le contrat n'est pas qu'une fonction exposée : sources_registre() le joue
  # lui-même à chaque assemblage. Un manifeste d'entrée altéré — fichier
  # dupliqué sous un id distinct, que la déduplication par id ne rattrape pas —
  # doit faire refuser l'appel ; sans ce test, supprimer l'appel interne au
  # contrat laisserait toute la suite verte.
  casse <- MANIFEST_CLASSES_DENSITE
  casse$fichier <- "epci_au_01-01-2025.zip"
  local_mocked_bindings(MANIFEST_CLASSES_DENSITE = casse, .package = "lusk")
  expect_error(sources_registre(), "fichier dupliqué", fixed = TRUE)
})

test_that("verifier_contrat_sources : refus bruyants (id, fichier, colonnes, NA, vide, ordre)", {
  # id dupliqué — le message nomme le registre des sources (pas d'objet SOURCES)
  faux <- dplyr::bind_rows(registre, registre[1, , drop = FALSE])
  expect_error(verifier_contrat_sources(faux), "serie_historique", fixed = TRUE)
  expect_error(verifier_contrat_sources(faux), "registre des sources", fixed = TRUE)

  # fichier dupliqué sous deux ids distincts
  faux <- registre
  faux$fichier[[2]] <- faux$fichier[[1]]
  expect_error(verifier_contrat_sources(faux), "fichier")

  # colonne requise absente (le noyau comme les extras du schéma union)
  faux <- registre[, names(registre) != "fichier", drop = FALSE]
  expect_error(verifier_contrat_sources(faux), "fichier", fixed = TRUE)
  faux <- registre[, names(registre) != "pull", drop = FALSE]
  expect_error(verifier_contrat_sources(faux), "pull", fixed = TRUE)

  # colonne surnuméraire : le schéma est fermé
  faux <- registre
  faux$colonne_biduelle <- "x"
  expect_error(verifier_contrat_sources(faux), "colonne_biduelle", fixed = TRUE)

  # id manquant ou vide, fichier manquant ou vide
  faux <- registre
  faux$id[[1]] <- NA_character_
  expect_error(verifier_contrat_sources(faux), "id")
  faux <- registre
  faux$id[[1]] <- ""
  expect_error(verifier_contrat_sources(faux), "id")
  faux <- registre
  faux$fichier[[1]] <- NA_character_
  expect_error(verifier_contrat_sources(faux), "fichier")
  faux <- registre
  faux$fichier[[1]] <- ""
  expect_error(verifier_contrat_sources(faux), "fichier")

  # colonnes dans le désordre : le schéma exact inclut l'ordre
  faux <- registre[, rev(names(registre)), drop = FALSE]
  expect_error(verifier_contrat_sources(faux), "ordre")

  # registre vide : zéro ligne est un refus, pas un registre
  faux <- registre[0, , drop = FALSE]
  expect_error(verifier_contrat_sources(faux), "registre vide", fixed = TRUE)
})

# --- sources_pour ---------------------------------------------------------------

test_that("sources_pour : sous-ensemble exact du registre", {
  une <- sources_pour("logements")
  expect_equal(nrow(une), 1L)
  expect_equal(une$id, "logements")
  expect_identical(une$fichier, ligne_par_id_registre(registre, "logements")$fichier)

  deux <- sources_pour(c("serie_historique", "epci"))
  expect_equal(nrow(deux), 2L)
  expect_setequal(deux$id, c("epci", "serie_historique"))

  # ensemble vide : zéro ligne, couvert exactement
  expect_equal(nrow(sources_pour(character(0))), 0L)

  # sur une table explicite (le défaut sources_registre() n'est pas requis)
  mini <- registre[registre$id %in% c("epci", "logements"), , drop = FALSE]
  expect_equal(nrow(sources_pour("epci", sources = mini)), 1L)
})

test_that("sources_pour : un id inconnu arrête bruyamment en le nommant", {
  expect_error(sources_pour("source_inexistante"), "source_inexistante", fixed = TRUE)
  expect_error(sources_pour(c("epci", "source_inexistante")),
               "source_inexistante", fixed = TRUE)
  mini <- registre[registre$id == "epci", , drop = FALSE]
  expect_error(sources_pour("logements", sources = mini), "logements", fixed = TRUE)
})

test_that("sources_pour : une table fournie hors contrat est refusée", {
  # Le défaut sources_registre() est vérifié à l'assemblage ; une table
  # explicite ne l'est pas d'office — sources_pour() rejoue le même contrat
  # sur l'entrée plutôt que de rendre silencieusement des lignes dupliquées.
  faux <- dplyr::bind_rows(registre, registre[1, , drop = FALSE])
  expect_error(sources_pour("epci", sources = faux), "dupliqué")
})

# --- assemblage à l'appel, indépendant de l'ordre des fichiers --------------------

test_that("le registre s'assemble à l'appel, indépendamment de l'ordre des fichiers", {
  # Décision revue #1427 : AUCUN objet SOURCES au chargement du package.
  # sources_registre() est une fonction : l'assemblage (bind_rows des objets
  # MANIFEST_* déjà chargés) a lieu à l'appel, quand tous les fichiers du
  # package sont chargés. La correction ne dépend donc d'aucun ordre
  # alphabétique — le layout S7 (sources_*.R, où sources_registre.R trierait
  # avant sources_rp.R) reste sûr sans retouche. Un bind_rows de 77 lignes
  # déclarées est sans coût : pas de valeur cachée au niveau supérieur.
  expect_true(is.function(sources_registre))
  expect_false(exists("SOURCES", envir = asNamespace("lusk"), inherits = FALSE))

  # Le fichier du registre ne contient aucun assemblage au niveau supérieur
  # (pas de `SOURCES <- ...` au chargement qui dépendrait de l'ordre).
  lignes <- readLines(testthat::test_path("..", "..", "R", "sources_registre.R"))
  expect_true(file.exists(testthat::test_path("..", "..", "R", "sources_registre.R")))
  expect_false(any(grepl("^SOURCES\\s*(<-|=)", lignes)))

  # L'assemblage est pur et déterministe : deux appels rendent la même table.
  expect_identical(sources_registre(), sources_registre())
  expect_identical(sources_registre(), registre)
})
