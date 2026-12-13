# Registre des sources — une ligne par fichier téléchargé (issue #1424, tranche S1)
# ----------------------------------------------------------------------------------
# sources_registre() assemble le registre à l'APPEL depuis les objets
# MANIFEST_* existants (aucune ligne retapée), puis le vérifie par
# verifier_contrat_sources(). Il n'y a volontairement AUCUN objet SOURCES au
# chargement du package (revue #1427) : l'assemblage ne doit dépendre d'aucun
# ordre alphabétique de chargement des fichiers — quand le layout S7 renommera
# les fragments en sources_*.R (sources_registre.R trierait alors AVANT
# sources_rp.R), le registre restera correct sans y toucher. Un bind_rows de
# 75 lignes déclarées est sans coût : pas de valeur cachée au niveau supérieur.
# Déduplication selon les décisions du 2026-12-13 :
#   - Q1 : les ids canoniques sont les ids publiés — epci, serie_historique,
#     logements, ocsge_artificialisation_* ; les doublons rp_logement_princ et
#     ocsge_reseaux_* sont retirés du registre (les manifestes de thème restent
#     inchangés en S1 : ce sont des vues historiques jusqu'à S2).
#   - Q2 : DS_RP_LOGEMENT_PRINC_2023_CSV_FR.zip garde la date_publication
#     2026-06-30 de la ligne Habitat (logements).
# Le registre fait 67 lignes (une par fichier) : les 75 lignes déclarées dans
# les neuf manifestes téléchargés (72 ids uniques), moins les 8 lignes
# surnuméraires des quatre ensembles de doublons (epci ×3, serie_historique ×2,
# le couple logements/rp_logement_princ, les quatre couples OCS-GE).
# Aucun changement de graphe en S1 : les formes publiées ne bougent pas.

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

# Les neuf manifestes que le graphe télécharge aujourd'hui (inventaire
# design-1424 §1.1), dans l'ordre de l'assemblage du registre.
manifestes_telecharges <- function() {
  list(
    MANIFEST_DEMOGRAPHIE = MANIFEST_DEMOGRAPHIE,
    MANIFEST_HABITAT = MANIFEST_HABITAT,
    MANIFEST_ECONOMIE = MANIFEST_ECONOMIE,
    MANIFEST_MILIEUX = MANIFEST_MILIEUX,
    MANIFEST_MOBILITE = MANIFEST_MOBILITE,
    MANIFEST_PROGRAMMES_COMPLET = MANIFEST_PROGRAMMES_COMPLET,
    MANIFEST_CLASSES_DENSITE = MANIFEST_CLASSES_DENSITE,
    MANIFEST_CLASSES_LITTORAL = MANIFEST_CLASSES_LITTORAL,
    MANIFEST_APPARTENANCES = MANIFEST_APPARTENANCES
  )
}

# Les couples de doublons retirés (Q1) : id retiré -> ligne canonique gardée,
# et les champs qui diffèrent entre les deux déclarations (design-1424 §1.2,
# vérifiés champ par champ). Tous les autres champs — url, fichier, vintage,
# date_reference, licence, mode, type compris — sont identiques.
doublons_retires <- list(
  rp_logement_princ = list(
    canonique = "logements",
    differences = c("id", "source", "date_publication", "note")
  ),
  ocsge_reseaux_22_2025 = list(
    canonique = "ocsge_artificialisation_22_2025",
    differences = c("id", "source", "note")
  ),
  ocsge_reseaux_29_2024 = list(
    canonique = "ocsge_artificialisation_29_2024",
    differences = c("id", "source", "note")
  ),
  ocsge_reseaux_35_2023 = list(
    canonique = "ocsge_artificialisation_35_2023",
    differences = c("id", "source", "note")
  ),
  ocsge_reseaux_56_2024 = list(
    canonique = "ocsge_artificialisation_56_2024",
    differences = c("id", "source", "note")
  )
)

champs_identiques_doublon <- c("url", "fichier", "vintage", "date_reference",
                               "licence", "mode", "type")

# Le registre assemblé pour ce fichier de tests (appel à sources_registre() —
# le package ne porte aucun objet registre au chargement).
registre <- sources_registre()

# --- le registre lui-même ------------------------------------------------------

test_that("sources_registre() : 67 lignes, id et fichier uniques, schéma union exact", {
  expect_s3_class(registre, "tbl_df")
  expect_equal(nrow(registre), 67L)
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
  expect_false(any(names(doublons_retires) %in% registre$id))
  # La liste des retirés est épinglée au littéral : son contenu réseaux vient
  # de IDS_OCSGE_RESEAUX (manifest_mobilite.R), sa décision de sources_registre.R.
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
    colonnes_differentes_registre(ligne_logements, ligne_par_id_registre(MANIFEST_HABITAT_RP, "logements")),
    character(0)
  )

  # La ligne gardée de la série historique est celle de Démographie (Q1,
  # design-1424 §2 : la note est le seul champ non publié qui diffère).
  expect_setequal(
    colonnes_differentes_registre(ligne_par_id_registre(registre, "serie_historique"),
                         ligne_par_id_registre(MANIFEST_DEMOGRAPHIE, "serie_historique")),
    character(0)
  )
})

test_that("sources_registre() : chaque ligne des neuf manifestes (75) est comptabilisée", {
  U <- dplyr::bind_rows(manifestes_telecharges())
  expect_equal(nrow(U), 75L)
  expect_equal(length(unique(U$fichier)), 67L)
  expect_equal(length(unique(U$id)), 72L)

  # Aucune ligne inventée : tout id du registre existe dans les manifestes.
  expect_setequal(setdiff(registre$id, U$id), character(0))

  ecarts_par_id <- list()
  for (i in seq_len(nrow(U))) {
    ligne <- U[i, , drop = FALSE]
    id <- ligne$id[[1]]
    if (id %in% names(doublons_retires)) {
      canonique <- doublons_retires[[id]]$canonique
      ligne_gardee <- ligne_par_id_registre(registre, canonique)
      info <- paste(id, "->", canonique)
      # même fichier téléchargé, champs d'identité identiques
      expect_equal(ligne$fichier[[1]], ligne_gardee$fichier[[1]], info = info)
      for (champ in champs_identiques_doublon) {
        expect_true(
          cellules_egales_registre(valeur_cellule_registre(ligne, champ), valeur_cellule_registre(ligne_gardee, champ)),
          info = paste(info, champ)
        )
      }
      # et SEULEMENT les écarts listés en §1.2
      expect_ensemble_info(
        colonnes_differentes_registre(ligne, ligne_gardee),
        doublons_retires[[id]]$differences,
        info = info
      )
    } else {
      ligne_gardee <- ligne_par_id_registre(registre, id)
      ecarts_par_id[[id]] <- c(ecarts_par_id[[id]],
                               list(colonnes_differentes_registre(ligne, ligne_gardee)))
    }
  }

  for (id in registre$id) {
    ecarts <- ecarts_par_id[[id]]
    info <- id
    if (id == "epci") {
      # trois déclarations, une seule ligne gardée, aucune différence
      # (l'artefact `pull` de la copie Habitat est testé à part, en espace brut)
      expect_true(length(ecarts) == 3L, info = info)
      for (e in ecarts) expect_ensemble_info(e, character(0), info = info)
    } else if (id == "serie_historique") {
      # deux déclarations : celle de Démographie (la gardée, première dans
      # l'ordre d'assemblage) est identique, celle de Milieux ne diffère
      # que par la note
      expect_true(length(ecarts) == 2L, info = info)
      expect_ensemble_info(ecarts[[1]], character(0), info = info)
      expect_ensemble_info(ecarts[[2]], "note", info = info)
    } else {
      expect_true(length(ecarts) == 1L, info = info)
      expect_ensemble_info(ecarts[[1]], character(0), info = info)
    }
  }
})

test_that("sources_registre() : chaque ligne de fragment MANIFEST_* est reprise à l'identique", {
  fragments <- list(
    MANIFEST_HABITAT_RP = MANIFEST_HABITAT_RP,
    MANIFEST_HABITAT_DVF = MANIFEST_HABITAT_DVF,
    MANIFEST_HABITAT_DPE = MANIFEST_HABITAT_DPE,
    MANIFEST_ECONOMIE_SIRENE = MANIFEST_ECONOMIE_SIRENE,
    MANIFEST_ECONOMIE_FLORES = MANIFEST_ECONOMIE_FLORES,
    MANIFEST_ECONOMIE_CHOMAGE = MANIFEST_ECONOMIE_CHOMAGE,
    MANIFEST_MILIEUX_CONSOENAF = MANIFEST_MILIEUX_CONSOENAF,
    MANIFEST_MILIEUX_SERIE_HISTORIQUE = MANIFEST_MILIEUX_SERIE_HISTORIQUE,
    MANIFEST_MILIEUX_OCSGE = MANIFEST_MILIEUX_OCSGE,
    MANIFEST_MILIEUX_PATCH = MANIFEST_MILIEUX_PATCH,
    MANIFEST_MOBILITE_RP_LOGEMENT = MANIFEST_MOBILITE_RP_LOGEMENT,
    MANIFEST_MOBILITE_OSM_RESEAUX = MANIFEST_MOBILITE_OSM_RESEAUX,
    MANIFEST_MOBILITE_OCSGE_RESEAUX = MANIFEST_MOBILITE_OCSGE_RESEAUX,
    MANIFEST_MOBILITE_AMENAGEMENTS_CYCLABLES = MANIFEST_MOBILITE_AMENAGEMENTS_CYCLABLES,
    MANIFEST_MOBILITE_COMMUNES_LIMITES = MANIFEST_MOBILITE_COMMUNES_LIMITES,
    MANIFEST_MOBILITE_KORRIGO = MANIFEST_MOBILITE_KORRIGO,
    MANIFEST_MOBILITE_BORNES = MANIFEST_MOBILITE_BORNES,
    MANIFEST_MOBILITE_STATIONNEMENT_VELO = MANIFEST_MOBILITE_STATIONNEMENT_VELO,
    MANIFEST_MOBILITE_BPE_B316 = MANIFEST_MOBILITE_BPE_B316,
    MANIFEST_MOBILITE_COG_PASSAGE = MANIFEST_MOBILITE_COG_PASSAGE,
    MANIFEST_MOBILITE_SNCF_VOYAGEURS = MANIFEST_MOBILITE_SNCF_VOYAGEURS,
    MANIFEST_MOBILITE_DILA_BDL = MANIFEST_MOBILITE_DILA_BDL,
    MANIFEST_PROGRAMMES_ACV = MANIFEST_PROGRAMMES_ACV,
    MANIFEST_PROGRAMMES_PVD = MANIFEST_PROGRAMMES_PVD,
    MANIFEST_PROGRAMMES_CRTE = MANIFEST_PROGRAMMES_CRTE,
    MANIFEST_PROGRAMMES_TI = MANIFEST_PROGRAMMES_TI,
    MANIFEST_PROGRAMMES_ORT = MANIFEST_PROGRAMMES_ORT,
    MANIFEST_SUBVENTIONS = MANIFEST_SUBVENTIONS,
    MANIFEST_CLASSES_DENSITE = MANIFEST_CLASSES_DENSITE,
    MANIFEST_CLASSES_LITTORAL = MANIFEST_CLASSES_LITTORAL,
    MANIFEST_APPARTENANCES = MANIFEST_APPARTENANCES
  )

  for (nom in names(fragments)) {
    fragment <- fragments[[nom]]
    for (i in seq_len(nrow(fragment))) {
      ligne <- fragment[i, , drop = FALSE]
      id <- ligne$id[[1]]
      info <- paste(nom, id)
      if (id %in% names(doublons_retires)) {
        canonique <- doublons_retires[[id]]$canonique
        ligne_gardee <- ligne_par_id_registre(registre, canonique)
        expect_equal(ligne$fichier[[1]], ligne_gardee$fichier[[1]], info = info)
        expect_ensemble_info(
          colonnes_differentes_registre(ligne, ligne_gardee),
          doublons_retires[[id]]$differences,
          info = info
        )
      } else {
        attendu <- if (nom == "MANIFEST_MILIEUX_SERIE_HISTORIQUE") "note" else character(0)
        expect_ensemble_info(
          colonnes_differentes_registre(ligne, ligne_par_id_registre(registre, id)),
          attendu,
          info = info
        )
      }
    }
  }
})

test_that("sources_registre() : l'artefact pull de la copie epci Habitat est le seul écart brut", {
  epci_demo <- ligne_par_id_registre(MANIFEST_DEMOGRAPHIE, "epci")
  epci_habitat <- ligne_par_id_registre(MANIFEST_HABITAT, "epci")
  epci_milieux <- ligne_par_id_registre(MANIFEST_MILIEUX, "epci")

  # En espace brut (design-1424 §1.2) : la copie Habitat porte une colonne
  # `pull` présente mais NULL (artefact du bind_rows avec le fragment DPE) —
  # c'est le SEUL écart avec les copies Démographie/Milieux, qui n'ont pas la
  # colonne. Dans le schéma union du registre, les trois copies sont
  # indiscernables : l'élément pull de la ligne gardée est NULL.
  expect_true("pull" %in% names(MANIFEST_HABITAT))
  expect_null(epci_habitat$pull[[1]])
  expect_false("pull" %in% names(MANIFEST_DEMOGRAPHIE))
  expect_identical(names(MANIFEST_MILIEUX), names(MANIFEST_DEMOGRAPHIE))
  expect_setequal(colonnes_differentes_registre(epci_demo, epci_habitat), character(0))
  expect_setequal(colonnes_differentes_registre(epci_demo, epci_milieux), character(0))
  expect_null(ligne_par_id_registre(registre, "epci")$pull[[1]])
})

test_that("sources_registre() : les extras du schéma union sont repris des fragments", {
  # pull DPE : les fonctions de pull arrivent intactes dans le registre
  dpe_registre <- ligne_par_id_registre(registre, "dpe_22")
  expect_identical(dpe_registre$pull[[1]], MANIFEST_HABITAT_DPE$pull[[1]])
  expect_true(is.function(dpe_registre$pull[[1]]))

  # extras SIRENE (lus par reshape_economie_sirene.R) et Flores
  sirene <- ligne_par_id_registre(registre, "sirene_snapshot")
  expect_setequal(
    colonnes_differentes_registre(sirene, ligne_par_id_registre(MANIFEST_ECONOMIE_SIRENE, "sirene_snapshot")),
    character(0)
  )
  flores <- ligne_par_id_registre(registre, "flores_a88")
  expect_setequal(
    colonnes_differentes_registre(flores, ligne_par_id_registre(MANIFEST_ECONOMIE_FLORES, "flores_a88")),
    character(0)
  )

  # sha256 épinglés des classes et des appartenances, vintage_basis Mobilité
  expect_identical(ligne_par_id_registre(registre, "classe_densite_communale")$sha256,
                   MANIFEST_CLASSES_DENSITE$sha256)
  expect_false(anyNA(registre$sha256[registre$id %in% MANIFEST_APPARTENANCES$id]))
  expect_equal(ligne_par_id_registre(registre, "osm_reseaux")$vintage_basis,
               ligne_par_id_registre(MANIFEST_MOBILITE_OSM_RESEAUX, "osm_reseaux")$vintage_basis)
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
  # avant sources_rp.R) reste sûr sans retouche. Un bind_rows de 75 lignes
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
