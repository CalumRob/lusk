# verification_donnees_reelles -------------------------------------------------
# Les verrous « données réelles » du pipeline (issue #329, US 13 — ticket
# #342) : les assertions de contrat sur les VRAIS fichiers du cache
# (pipeline/data/raw, gitignoré) que la suite testthat portait sous des skips
# opt-in par variable d'environnement (helper-donnees-reelles.R, supprimé).
# Chaque bloc devient UNE fonction de vérification appelée par UN target LEAF
# du graphe (verif_<slug>, piloté par ses entrées : les fichiers bruts en
# targets format = "file" à hash de contenu, les lecteurs suivis par
# imports) — la vérification rejoue quand la donnée ou le lecteur change,
# saute sinon, SANS variable d'environnement à retenir.
#
# La discipline est celle des blocs convertis (test-passage-cog.R,
# test-qualite-amenagements-reelles.R, test-subventions.R,
# test-consoenaf.R/test-population-bracket.R, test-eco-activites.R/test-chomage.R,
# test-analytics-mobilite-e2e.R, test-programmes-e2e.R) : les verrous de FORMAT
# sont déplacés tels quels,
# jamais affaiblis — une dérive de la donnée réelle ou du lecteur fait
# ÉCHOUER la fonction (stop()), le target passe en erreur (error =
# "continue" laisse le rapport de run s'écrire — l'alerte est le câblage
# cron #343), jamais un silence.
#
# TOUTES les entrées arrivent en ARGUMENTS — les chemins sont résolus par le
# GRAPHE depuis le registre plat des verrous (registre_verrous(), #1424 S5 ;
# grappe_verrous, _targets.R) : les cibles fichier_<id> par source, le brut
# `donnees`, fichier_epci_extrait, raccordement_mobilite, le parquet publié
# et le cache littéral. Une fonction ne hard-code JAMAIS un nom de fichier du
# cache. Deux formes (voir le registre) :
#   - sur les tables NORMALISÉES (les blocs SIRENE/Flores/RP chômage, les
#     bruts ENAF/artificialisation, le e2e Mobilité) : `donnees` — la valeur du BRUT du
#     graphe déclarée par l'entrée (ex. brut_sirene, déjà calculée par le
#     graphe) — JAMAIS re-dérivée (pas de re-normalisation, pas d'écriture,
#     pas de course avec le target brut du graphe) ;
#   - sur les FICHIERS BRUTS directement (la table de passage COG, le
#     snapshot Geovelo, le CSV CONSOENAF, la série historique, les exports
#     SCDL/ANCT) : le chemin arrive en argument (la cible fichier_<id> à hash
#     de contenu — la précision du skip par source), ou sa cible
#     d'extraction `fichier_<id>_extrait` pour les archives (#1450 PR2) —
#     jamais un zip dézipé par le vérifieur ;
#   - le référentiel partagé extrait (la base des EPCI) arrive en argument
#     `base_epci` (fichier_epci_extrait — lu par lire_epci, jamais un chemin
#     en dur).
#
# Les fonctions sont appelées PAR SYMBOLE par les commandes du graphe (le nom
# du registre inséré par as.name(), _targets.R) : le suivi d'imports de
# targets (hash du corps + dépendances transitives) couvre TOUTES les
# fonctions métier qu'elles appellent — un changement de corps d'un lecteur
# ou d'un normaliseur invalide le verrou même sans changement de fichier.
#
# NB : les verrous « byte-identical » / déterminisme des runs de bout en bout
# (un second run produit les mêmes octets) ne sont PAS re-verrouillés ici —
# la propriété est hors de la portée d'un target (un target est un run unique).
#
# POLITIQUE DES VERROUS DE VALEUR (issue #380) : les verrous de VALEUR des
# couches dérivées de sources VIVANTES (les modes t/c de l'extrait OSM
# `latest`, les flux vivants GTFS/IRVE) sont RELATIFS À L'ÉPOQUE DU CACHE —
# un extrait re-téléchargé bouge les derniers chiffres : ils sont verrouillés
# à leur précision naturelle (densités et parts au 4ᵉ décimale, longueurs au
# 3ᵉ, comptes exacts). Les verrous de FORMAT (comptes du snapshot FIGÉ,
# colonnes, estampilles, règles d'agrégation) restent FORTS — la dérive
# d'époque ne touche que les couches vivantes, jamais le snapshot.

# erreur_verrou_casse ----------------------------------------------------------
# Condition NOMMÉE d'une VALEUR de verrou « données réelles » cassée. C'est le
# SEUL signal que `verifier_avec_attribution()` est autorisé à attribuer
# (dérive de données / régression de code). Toute autre erreur — artefact amont
# absent, lecture Parquet impossible, échec réseau — est une défaillance
# d'exécution : elle doit propager son message d'origine, sans attribution
# (#1118 — le run3 avait étiqueté un Parquet Mobilité manquant « régression de
# code : entrées identiques, sortie modifiée »).
erreur_verrou_casse <- function(message) {
  structure(
    list(message = message, call = NULL),
    class = c("verrou_casse", "error", "condition")
  )
}

# verifier_egale / verifier_vrai ----------------------------------------------
# Les deux micro-gardes des verrous : un échec s'arrête bruyamment en nommant
# le verrou et le fait constaté (jamais un message muet). `obtenu` vs
# `attendu` en égalité (all.equal — les comptes réels sont des entiers ou des
# doubles, jamais une identité au poil près) ; les tolérances sont passées
# explicitement là où la donnée réelle l'exige (les arrondis des comptes
# réels, jamais un flottant comparé sans marge).
verifier_egale <- function(obtenu, attendu, verrou, ...) {
  if (!isTRUE(all.equal(obtenu, attendu, ...))) {
    stop(erreur_verrou_casse(paste0(
      "Verrou « données réelles » cassé — ", verrou, " : attendu « ",
      paste(attendu, collapse = ", "), " », obtenu « ",
      paste(obtenu, collapse = ", "), " »."
    )))
  }
  invisible(TRUE)
}

verifier_vrai <- function(condition, verrou, detail = "") {
  if (!isTRUE(condition)) {
    stop(erreur_verrou_casse(paste0(
      "Verrou « données réelles » cassé — ", verrou, ".",
      if (nzchar(detail)) paste0(" ", detail) else ""
    )))
  }
  invisible(TRUE)
}

# ILES_SANS_EPCI --------------------------------------------------------------
# Les trois îles bretonnes SANS EPCI (le fix #131 : la référence n'a plus
# l'EPCI fantôme « Sans objet » — la base INSEE les code « ZZZZZZZZZ ») :
# leurs rangs-en-contexte portent rang_epci = NA, jamais un rang inventé.
# La constante des verrous rangs (l'ancien fixture du test converti).
ILES_SANS_EPCI <- c("22016", "29083", "29155")

# verifier_passage_cog_reel ----------------------------------------------------
# Verrou du bloc converti de test-passage-cog.R : la table de passage INSEE
# RÉELLE (le classeur extrait de cog_passage, passé en argument)
# — les fusions bretonnes 2022→2025 vérifiées sur le fichier réel (Le Cambout
# + Coëtlogon → Plumieux, Pléven → Val-d'Arguenon, Saint-Launeuc →
# Merdrignac, Fleurigné → La Chapelle-Fleurigné), l'identité passe, et
# passage_cog sur de vrais codes Geovelo (COG 2022) ne produit AUCUNE NA —
# des codes 2025 bretons. Le zip n'est jamais dézipé ici : le vérifieur lit
# le membre extrait par la cible du graphe (#1450 PR2).
verifier_passage_cog_reel <- function(chemin_cog_extrait) {
  chemin_cog_extrait <- chemin_extrait(chemin_cog_extrait,
                                       "table_passage_annuelle_2025.xlsx")
  verifier_vrai(file.exists(chemin_cog_extrait),
                "passage COG",
                paste("la source COG extraite est absente :",
                      chemin_cog_extrait))

  brut <- lire_table_passage(chemin_cog_extrait)
  bretagne <- brut[grepl("^(22|29|35|56)", brut$CODGEO_2025), ]
  mappe <- construire_passage_cog(bretagne)

  lire <- function(code) mappe$code_2025[mappe$code_2022 == code]
  verifier_egale(lire("22027"), "22241", "passage COG — Le Cambout → Plumieux")
  verifier_egale(lire("22043"), "22241", "passage COG — Coëtlogon → Plumieux")
  verifier_egale(lire("22200"), "22237", "passage COG — Pléven → Val-d'Arguenon")
  verifier_egale(lire("22309"), "22147", "passage COG — Saint-Launeuc → Merdrignac")
  verifier_egale(lire("35112"), "35062",
                 "passage COG — Fleurigné → La Chapelle-Fleurigné")
  verifier_egale(lire("22241"), "22241", "passage COG — l'identité Plumieux")

  codes_geovelo <- c("22027", "22043", "22241", "22200", "22309", "35112")
  projetes <- passage_cog(codes_geovelo, mappe)
  verifier_vrai(!anyNA(projetes),
                "passage COG", "des codes Geovelo projetés en NA")
  verifier_vrai(all(grepl("^(22|29|35|56)", projetes)),
                "passage COG", "un code projeté hors Bretagne")

  invisible(TRUE)
}

# verifier_agregat_mobilite_reel -------------------------------------------------
# La forme territoriale commune aux verrous par sujet de la mobilité (issue
# #1363 PR3, design §4.1) : les agrégats couche 1 v2 portent exactement les
# 1 268 territoires admin du squelette canonique (1 202 communes, 61 EPCI,
# 4 départements, 1 région — les zonages sont remplis not_available par la
# réindexation dense des builders, jamais une ligne d'agrégat). `sujet`
# préfixe les messages du verrou.
# ligne_de ---------------------------------------------------------------------
# Recherche unique d'une ligne territoire dans un agrégat mobilité (code +
# type) : un helper partagé par les verrous par sujet (#1363 PR3), jamais une
# closure de lecture recopiée par lock. Avec `colonne`, rend la valeur scalaire
# de cette colonne pour la ligne trouvée.
ligne_de <- function(donnees, code, type, sujet, colonne = NULL) {
  lignes <- donnees[donnees$code == code & donnees$type == type, , drop = FALSE]
  verifier_egale(nrow(lignes), 1L,
                 paste0(sujet, " — la ligne ", code, " (", type, ")"))
  if (is.null(colonne)) return(lignes)
  lignes[[colonne]][[1L]]
}

verifier_agregat_mobilite_reel <- function(agregats, colonnes, sujet,
                                           population = FALSE) {
  verifier_vrai(is.data.frame(agregats), sujet,
                "les agrégats mobilité ne sont pas une table")
  verifier_egale(nrow(agregats), 1268L,
                 paste0(sujet, " — les territoires des agregats"))
  verifier_egale(anyDuplicated(agregats$code), 0L,
                 paste0(sujet, " — aucun doublon de code"))
  verifier_egale(sum(agregats$type == "commune"), 1202L,
                 paste0(sujet, " — les communes"))
  verifier_egale(sum(agregats$type == "epci"), 61L,
                 paste0(sujet, " — les EPCI"))
  verifier_egale(sum(agregats$type == "departement"), 4L,
                 paste0(sujet, " — les départements"))
  verifier_egale(sum(agregats$type == "region"), 1L,
                 paste0(sujet, " — la région"))
  manquantes <- setdiff(colonnes, names(agregats))
  verifier_vrai(length(manquantes) == 0L, sujet,
                paste0("colonne(s) absente(s) des agregats : ",
                       paste(manquantes, collapse = ", ")))
  if (isTRUE(population)) {
    verifier_vrai(all(is.finite(agregats$population) & agregats$population > 0),
                  sujet, "une population canonique absente ou non positive")
  }
  invisible(TRUE)
}

# verifier_raccordement_reel ----------------------------------------------------
# Verrou du RACCORDEMENT (issue #1363 PR3, design §4.2) : la moitié artefact
# de l'ancien verrou `mobilite_raccordement` vit désormais sur l'AGRÉGAT
# `agregats_raccordement` (les 73 points de courbe par territoire, tranchés
# par le builder depuis le lecteur canonique de l'épingle nationale). La
# moitié parquet publié (couverture des trois clés v1, estampilles du payload)
# est SUPPRIMÉE avec son sujet (#1363 PR5) : ses comptes de couverture sont
# ré-assertés comme comptes de lignes de l'agrégat (1 268 territoires × 73).
# Les valeurs dorées du modèle sortant GTFS (ANCRE_DOREE_*) sont déplacées
# VERBATIM, tolérances conservées : un calcul qui déraille est refusé ICI.
#
# VALEURS DORÉES DU MODÈLE PUBLIÉ (arrêt-à-arrêt GTFS, grille de 73 points).
# Dérivées de l'artefact épinglé puis figées ici comme littéraux : couverture
# et ancres indépendantes. Elles sont re-vérifiées hors données réelles par
# test-raccordement-national.R et test-verrou-raccordement.R, donc un
# changement de l'artefact épinglé ne peut pas les faire glisser en silence.
# Une seule valeur par fait, à une seule tolérance documentée : t90 vit dans
# ANCRE_DOREE_90 (tolérance 1e-6, suffisante pour 56014 piné à 7 décimales), et
# ANCRE_DOREE_COURBE ne retient que les points HORS t90 (tolérance 1e-9).
# Aucun Combourg dupliqué entre les deux jeux.
ANCRE_DOREE_MEDIANE_90 <- 0.03604382829328254
ANCRE_DOREE_90 <- c(
  "22001" = 0,                   # zéro structurel : aucun arrêt modèle
  "29083" = 0,                   # zéro structurel : l'île de Sein
  "56014" = 0.1321844,           # routée, au voisinage de la médiane des routées
  "35085" = 0.3153225081681583,  # Combourg
  "22093" = 0.3476113029335792,  # Lamballe-Armor
  "35238" = 0.4377219608218312   # Rennes : le maximum de l'échantillon publié
)
ANCRE_DOREE_COURBE <- list(
  "35085" = c(`30` = 0.08970913529137, `60` = 0.20498496826957,
              `180` = 0.66187361750117, `360` = 0.84866250938577),
  "35238" = c(`30` = 0.206793704358, `60` = 0.325023120164,
              `180` = 0.776491649200, `360` = 0.848911830276),
  "22001" = c(`30` = 0, `60` = 0, `180` = 0, `360` = 0)
)

verifier_raccordement_reel <- function(donnees) {
  grille <- grille_raccordement_national()
  colonnes <- paste0("share_", grille)
  verifier_agregat_mobilite_reel(donnees, colonnes, "raccordement")

  # la GRILLE : 73 points, la grille déclarée de la recette.
  verifier_egale(as.integer(sub("^t", "", grille)),
                 RECETTE_RACCORDEMENT_NATIONAL$grille_publication_min,
                 "raccordement — la grille publiée")
  verifier_egale(length(grille), 73L, "raccordement — les 73 points de courbe")

  # la COUVERTURE de l'agrégat : 1 268 territoires × 73 = 92 564 cellules
  # de courbe, toutes finies et bornées (les zéros structurels sont des
  # courbes mesurées 0).
  valeurs <- as.matrix(donnees[, colonnes, drop = FALSE])
  verifier_egale(length(valeurs), 1268L * 73L,
                 "raccordement — les cellules de courbe de l'agrégat")
  verifier_vrai(all(is.finite(valeurs)),
                "raccordement", "une cellule de courbe absente de l'agrégat")
  verifier_vrai(all(valeurs >= 0 & valeurs <= 1),
                "raccordement", "une part de courbe hors [0, 1]")
  monotones <- apply(valeurs, 1L, function(x) all(diff(x) >= -1e-12))
  verifier_vrai(all(monotones),
                "raccordement", "une courbe de territoire non monotone")

  # la COUVERTURE communale : 1 202 communes évaluées, 664 origines
  # éligibles routées, 538 zéros structurels complets.
  communes <- donnees[donnees$type == "commune", , drop = FALSE]
  n_assessees <- RECETTE_RACCORDEMENT_NATIONAL$assessed_commune_count
  n_eligibles <- RECETTE_RACCORDEMENT_NATIONAL$eligible_origin_count
  verifier_egale(nrow(communes), n_assessees,
                 "raccordement — les 1202 communes évaluées")
  verifier_vrai(all(!is.na(communes$zero_structurel)),
                "raccordement", "un zéro structurel communal manquant")
  verifier_egale(sum(!communes$zero_structurel), n_eligibles,
                 "raccordement — les 664 origines éligibles routées")
  verifier_egale(sum(communes$zero_structurel),
                 n_assessees - n_eligibles,
                 "raccordement — les zéros structurels complets")
  verifier_vrai(all(is.na(donnees$zero_structurel[donnees$type != "commune"])),
                "raccordement", "un zéro structurel hors commune")
  verifier_vrai(all(communes$share_t0090[communes$zero_structurel] == 0),
                "raccordement", "un zéro structurel avec une part @90 non nulle")

  part_de <- function(code, minute) {
    lignes <- donnees[donnees$code == code & donnees$type == "commune",
                      , drop = FALSE]
    verifier_egale(nrow(lignes), 1L,
                   paste0("raccordement — la commune ", code))
    lignes[[paste0("share_t", sprintf("%04d", as.integer(minute)))]][[1L]]
  }
  for (code in names(ANCRE_DOREE_90)) {
    verifier_egale(part_de(code, 90L), ANCRE_DOREE_90[[code]],
                   paste0("raccordement — ancre GTFS @90 (", code, ")"),
                   tolerance = 1e-6)
  }
  # la médiane porte sur TOUTES les communes évaluées, zéros structurels inclus
  verifier_egale(median(communes$share_t0090), ANCRE_DOREE_MEDIANE_90,
                 "raccordement — ancre GTFS : médiane @90",
                 tolerance = 1e-9)
  for (code in names(ANCRE_DOREE_COURBE)) {
    for (minute in names(ANCRE_DOREE_COURBE[[code]])) {
      verifier_egale(part_de(code, as.integer(minute)),
                     ANCRE_DOREE_COURBE[[code]][[minute]],
                     paste0("raccordement — ancre de courbe GTFS (", code,
                            " t", minute, ")"),
                     tolerance = 1e-9)
    }
  }

  invisible(TRUE)
}

# verifier_amenagements_cyclables_reel -----------------------------------------
# Verrou du bloc converti de test-qualite-amenagements-reelles.R : le snapshot
# Geovelo RÉEL (le parquet, résolu par le manifeste et passé en argument)
# passe le lecteur (412 681 lignes — le compte réel verrouillé de la research
# note §4), la porte de qualité, et le normaliseur breton (27 797 lignes,
# EPSG:4326, aucun code 2022 breton survivant non mappé par les fusions
# vérifiées). La table de passage COG arrive extraite (#1450 PR2).
verifier_amenagements_cyclables_reel <- function(parquet, chemin_cog_extrait) {
  verifier_vrai(file.exists(parquet),
                "Aménagements cyclables",
                paste("le snapshot Geovelo est absent :", parquet))

  # la table de passage COG 2022→2025 EXTRAITE (cible
  # `fichier_cog_passage_extrait`, #1450 PR2), filtrée Bretagne — la même
  # construction que l'orchestrateur du mode `b`
  chemin_cog_extrait <- chemin_extrait(chemin_cog_extrait,
                                       "table_passage_annuelle_2025.xlsx")
  verifier_vrai(file.exists(chemin_cog_extrait),
                "Aménagements cyclables",
                paste("la table de passage COG extraite est absente :",
                      chemin_cog_extrait))
  brut_cog <- lire_table_passage(chemin_cog_extrait)
  bretagne_cog <- brut_cog[grepl("^(22|29|35|56)", brut_cog$CODGEO_2025), ]
  mappe <- construire_passage_cog(bretagne_cog)

  frais <- lire_amenagements_cyclables(parquet)
  verifier_vrai(inherits(frais, "sf"),
                "Aménagements cyclables", "le lecteur ne rend pas un objet sf")
  verifier_egale(nrow(frais), 412681L,
                 "Aménagements cyclables — le compte réel de la France entière")

  # la porte de qualité passe sur le fichier réel (elle s'arrête elle-même
  # bruyamment sinon)
  verifier_qualite_amenagements(frais)

  table <- normaliser_amenagements_cyclables(frais, mappe)
  verifier_egale(nrow(table), 27797L,
                 "Aménagements cyclables — la tranche bretonne réelle")
  verifier_vrai(all(grepl("^(22|29|35|56)", table$code_com_d)),
                "Aménagements cyclables", "une commune non bretonne après filtre")
  verifier_egale(sf::st_crs(table)$input, "EPSG:4326",
                 "Aménagements cyclables — le CRS")
  verifier_vrai(!any(table$code_com_d %in% c("22027", "22043", "22309", "35112")),
                "Aménagements cyclables",
                "un code 2022 breton survit non mappé dans la table normalisée")

  invisible(TRUE)
}

# verifier_consoenaf_reel ------------------------------------------------------
# Verrou du bloc converti de test-consoenaf.R (ex-test-theme-milieux-reshape.R) : le CSV CONSOENAF
# RÉEL (résolu par le manifeste et passé en argument) — les 172 colonnes du
# dictionnaire, l'anomalie d'unité m²/ha vérifiée sur Rennes (1 233 202 m² ÷
# 50 311 729 m² = 2,45 %, docs/research/zan-rennes.md), et le reshape réel
# (conversion + filtre Bretagne).
verifier_consoenaf_reel <- function(fichier) {
  verifier_vrai(file.exists(fichier),
                "CONSOENAF", paste("le CSV CONSOENAF est absent :", fichier))

  brut <- lire_consoenaf(fichier)
  verifier_egale(ncol(brut), 172L, "CONSOENAF — les colonnes du dictionnaire")

  rennes <- brut[brut$idcom == "35238", ]
  verifier_egale(nrow(rennes), 1L, "CONSOENAF — la ligne Rennes")
  m2 <- as.double(rennes$naf11art25)
  verifier_egale(m2, 1233202,
                 "CONSOENAF — naf11art25 de Rennes en m²")
  part <- as.double(rennes$artcom1125)
  verifier_egale(part, m2 / as.double(rennes$surfcom2025) * 100,
                 "CONSOENAF — la cohérence interne d'artcom1125 de Rennes",
                 tolerance = 1e-2)

  norm <- normaliser_consoenaf(brut)
  verifier_vrai(all(norm$departement %in% DEPT_BRETAGNE),
                "CONSOENAF", "une commune hors Bretagne après le reshape")
  verifier_egale(norm$naf11art25[norm$code == "35238"], 1233202 / 10000,
                 "CONSOENAF — la conversion m² -> ha de Rennes")

  invisible(TRUE)
}

# verifier_serie_historique_reel -----------------------------------------------
# Verrou du bloc converti de test-population-bracket.R (ex-test-theme-milieux-histoire.R, premier) : la
# VRAIE série historique du recensement — la fenêtre dérive des deux
# millésimes les plus récents de la donnée (2017 et 2023, jamais codée en
# dur — un nouveau recensement INSEE la fait glisser), et les populations
# réelles ne sont JAMAIS négatives aux deux bornes (le 0 réel des villages
# détruits de la Meuse est un dénombrement exact, jamais une corruption).
# La série arrive EXTRAITE par la cible `fichier_serie_historique_extrait`
# du graphe (#1450 PR2 — jamais un zip dézipé ici, jamais une extraction
# périmée : la cible écrase toujours le membre).
verifier_serie_historique_reel <- function(chemin_serie_extrait) {
  chemin_serie_extrait <- chemin_extrait(chemin_serie_extrait,
                                         NOM_FICHIER_SERIE_HISTORIQUE)
  verifier_vrai(file.exists(chemin_serie_extrait),
                "série historique",
                paste("la série historique extraite est absente :",
                      chemin_serie_extrait))

  serie <- lire_serie_historique_pop(chemin_serie_extrait)
  verifier_egale(unique(serie$millesime_debut), 2017,
                 "série historique — le millésime de début de la fenêtre")
  verifier_egale(unique(serie$millesime_fin), 2023,
                 "série historique — le millésime de fin de la fenêtre")
  verifier_vrai(all(serie$pop_debut >= 0),
                "série historique", "une population de début négative")
  verifier_vrai(all(serie$pop_fin >= 0),
                "série historique", "une population de fin négative")

  invisible(TRUE)
}

# squelette_depuis_brut_enaf_artificialisation -----------------------------------
# Le squelette reconstruit par les verrous ex-milieux (issue #1424 S7 P5) :
# comme l'ancien verifier_milieux_agregats_reel, il se reconstruit depuis
# les communes du BRUT reçu (l'identité portée par le brut), l'épingle de
# population étant la population de fin du bracket appariée par code
# (coalescée à 0 hors série) — de même forme que le squelette canonique du
# graphe. La pluralité départementale n'est pas le sujet du verrou
# (couverture, fenêtre, positivité — ci-dessous) ; les sommes sont celles
# des agrégateurs, inchangées.
squelette_depuis_brut_enaf_artificialisation <- function(donnees, bracket) {
  base <- dplyr::transmute(
    donnees, CODGEO = as.character(code), LIBGEO = nom,
    EPCI = as.character(epci), LIBEPCI = nom_epci,
    DEP = as.character(departement))
  squelette_territoires_canonique(
    base,
    population = tibble::tibble(
      code_commune = as.character(donnees$code),
      population = dplyr::coalesce(
        as.numeric(bracket$pop_fin[
          match(as.character(donnees$code), as.character(bracket$code))]), 0)))
}

# verifier_forme_agregats_enaf_artificialisation ---------------------------------
# La forme territoriale commune aux deux verrous issus de l'ancien
# verifier_milieux_agregats_reel (issue #1424 S7 P5, Q4 : les verrous se
# scindent par sujet — distribution des assertions de l'ancien verrou) :
#   - la forme des agrégats (aucun code en double, les quatre niveaux,
#     chaque commune du brut retrouvée, les îles 29083/29084 de la base
#     présentes — la jointure Cerema ne doit jamais les perdre, preuve
#     #1362) et la fenêtre de population dérivée de la série réelle
#     (2017-2023) -> CHAQUE verrou, via ce helper, sur SON agrégat ;
#   - les checks de consommation (annuels présents et non vides,
#     naf21art25 présent, jamais négatifs — les anciennes gardes de valeur
#     v1, devenues verrou, jamais un Statut) -> `enaf`, verbatim ;
#   - la positivité stricte des états OCS-GE communaux (Q-M6, quand les
#     archives sont au cache) -> `artificialisation` ;
#   - le brut non vide -> chaque verrou, sur SON brut (les messages
#     changent de sujet — « ENAF — agregats » / « artificialisation —
#     agregats » — les seuils sont inchangés).
# `sujet` préfixe les messages du verrou.
verifier_forme_agregats_enaf_artificialisation <- function(agregats,
                                                           codes_communes,
                                                           sujet) {
  verifier_vrai(anyDuplicated(agregats$code) == 0L,
                sujet,
                "un code de territoire en double dans les agregats")
  verifier_egale(sort(unique(agregats$type)),
                 c("commune", "departement", "epci", "region"),
                 paste0(sujet, ", les quatre niveaux de territoire"))
  verifier_vrai(all(codes_communes %in% agregats$code),
                sujet,
                "une commune du brut absente des agregats")
  verifier_vrai(all(c("29083", "29084") %in% agregats$code),
                sujet,
                "une île de la base (29083/29084) absente des agregats")
  verifier_egale(unique(agregats$millesime_debut), 2017,
                 paste0(sujet, ", le millésime de début de la fenêtre"))
  verifier_egale(unique(agregats$millesime_fin), 2023,
                 paste0(sujet, ", le millésime de fin de la fenêtre"))

  invisible(TRUE)
}

# verifier_enaf_reel -------------------------------------------------------------
# Verrou ENAF (issue #1424 S7 P5 — le tiers consommation de l'ancien
# verifier_milieux_agregats_reel, #1362 PR3) : le run complet consommation
# sur les vraies données lu sur les AGREGATS enaf (sortie de
# construire_agregats_enaf — l'intermédiaire couche 1b que les builders v2
# composent) : la forme territoriale (helper ci-dessus), et les
# consommations jamais négatives (annuels + total naf21art25 — un NA reste
# légitime : commune hors couverture ou inconnue dans la source, jamais un
# négatif). Reçoit `donnees` — le BRUT consommation `brut_enaf` déjà
# calculé par le graphe — et `bracket` — le brut `brut_population_bracket`
# (les millésimes de la fenêtre et l'épingle du squelette reconstruit) :
# jamais de re-dérivation, la vérification suit la fraîcheur des bruts.
verifier_enaf_reel <- function(donnees, bracket) {
  verifier_vrai(!is.null(donnees) && nrow(donnees) > 0,
                "ENAF — agregats",
                "le brut consommation est vide — la donnée réelle est absente")

  squelette <- squelette_depuis_brut_enaf_artificialisation(donnees, bracket)
  agregats <- construire_agregats_enaf(donnees, bracket, squelette)
  verifier_forme_agregats_enaf_artificialisation(
    agregats, donnees$code, "ENAF — agregats")

  # les consommations ne sont jamais négatives (annuels + total publié) —
  # les colonnes vérifiées sont assertées PRÉSENTES et non vides AVANT les
  # all() : sans cela, un agregat sans colonnes annuelles passerait par
  # vacuité (all(logical(0))).
  annuelles <- conso_annuelles_fenetre(names(agregats), 0L, Inf)
  verifier_vrai(length(annuelles) > 0L,
                "ENAF — agregats",
                "aucune colonne annuelle naf* dans les agregats")
  verifier_vrai("naf21art25" %in% names(agregats),
                "ENAF — agregats",
                "la colonne naf21art25 est absente des agregats")
  valeurs <- as.numeric(as.matrix(agregats[, annuelles, drop = FALSE]))
  verifier_vrai(length(valeurs) > 0L,
                "ENAF — agregats",
                "aucune valeur de consommation annuelle dans les agregats")
  verifier_vrai(all(is.na(valeurs) | valeurs >= 0),
                "ENAF — agregats",
                "une consommation annuelle négative dans les agregats")
  verifier_vrai(all(is.na(agregats$naf21art25) |
                      agregats$naf21art25 >= 0),
                "ENAF — agregats",
                "un total de consommation (naf21art25) négatif")

  invisible(TRUE)
}

# verifier_artificialisation_reel -------------------------------------------------
# Verrou artificialisation (issue #1424 S7 P5 — le tiers états de l'ancien
# verifier_milieux_agregats_reel, #1362 PR3) : le run complet
# artificialisation sur les vraies données lu sur les AGREGATS
# artificialisation (sortie de construire_agregats_artificialisation) : la
# forme territoriale (helper ci-dessus), et quand les archives OCS-GE sont
# dans le cache, les états sont là (le brut des états les porte — quand
# les archives sont absentes, l'agrégat n'en porte aucun et la garde ne
# vérifie rien, le chemin rétro-compatible) : toute commune porte ses DEUX
# états strictement positifs (Q-M6). Reçoit `donnees` — le BRUT des états
# `brut_artificialisation` — et `bracket` — le brut `brut_population_bracket`
# (les populations de l'agrégat et l'épingle du squelette reconstruit) :
# jamais de re-dérivation, la vérification suit la fraîcheur des bruts.
verifier_artificialisation_reel <- function(donnees, bracket) {
  verifier_vrai(!is.null(donnees) && nrow(donnees) > 0,
                "artificialisation — agregats",
                "le brut des états est vide — la donnée réelle est absente")

  squelette <- squelette_depuis_brut_enaf_artificialisation(donnees, bracket)
  agregats <- construire_agregats_artificialisation(donnees, bracket, squelette)
  verifier_forme_agregats_enaf_artificialisation(
    agregats, donnees$code, "artificialisation — agregats")

  if ("artif_m2" %in% names(agregats)) {
    verifier_etats_ocsge_positifs(agregats)
  }

  invisible(TRUE)
}

# verifier_bloc_agregats_reel ----------------------------------------------------
# La forme territoriale commune aux quatre verrous par bloc issus de
# l'ancien bundle économie (issue #1424 S7 P3, Q4 : les verrous se scindent
# par sujet). Distribution des assertions de l'ancien
# verifier_economie_e2e_reel (supprimé avec le bundle) :
#   - comptes de lignes des tables normalisées : sirene_snapshot ->
#     structure, flores_a38 + flores_a88 -> effectifs (brut_effectifs_salaries parse les
#     deux, décision owner #1360), rp_chomage -> chômage (déjà asseré par
#     son verrou de table, 1202 × 3) ;
#   - la forme des agrégats (1 268 territoires, ventilation par type,
#     colonnes du bloc présentes, comptes finis et ≥ 0) -> CHAQUE verrou,
#     via ce helper, sur SON agrégat ;
#   - le tripwire d'exclusions A17 -> structure ;
#   - population_active > 0 et taux recomposé dans [0, 1] -> chômage ;
#   - n_etablissements > 0 et part éco recomposée dans [0, 1] -> eco ;
#   - le refus d'égalité des codes entre blocs disparaît AVEC la jointure
#     entre blocs (elle n'existe plus) ; chaque agrégat prouve ses codes
#     contre le squelette partagé dans finaliser_agregats_territoires.
# `sujet` préfixe les messages du verrou (ex. « chômage »).
verifier_bloc_agregats_reel <- function(agregats, colonnes, sujet) {
  verifier_egale(nrow(agregats), 1268L,
                 paste0(sujet, " — les territoires des agregats"))
  verifier_egale(anyDuplicated(agregats$code), 0L,
                 paste0(sujet, " — aucun doublon de code"))
  verifier_egale(sum(agregats$type == "commune"), 1202L,
                 paste0(sujet, " — les communes"))
  verifier_egale(sum(agregats$type == "epci"), 61L,
                 paste0(sujet, " — les EPCI"))
  verifier_egale(sum(agregats$type == "departement"), 4L,
                 paste0(sujet, " — les départements"))
  verifier_egale(sum(agregats$type == "region"), 1L,
                 paste0(sujet, " — la région"))

  verifier_vrai(all(colonnes %in% names(agregats)),
                sujet, "une composante du bloc absente des agregats")
  comptes <- agregats[, colonnes, drop = FALSE]
  verifier_vrai(all(vapply(comptes, function(colonne) all(is.finite(colonne)),
                           logical(1))),
                sujet, "un compte non fini dans les agregats réels")
  verifier_vrai(all(unlist(comptes, use.names = FALSE) >= 0),
                sujet, "un compte négatif dans les agregats réels")

  invisible(TRUE)
}

# verifier_chomage_reel --------------------------------------------------------
# Verrou du bloc chômage (ex-economie_chomage + bloc chômage de l'ancien
# economie_e2e, #1424 S7 P3) : la table rp_chomage réelle du brut
# `brut_chomage` (1202 communes × 3 mesures, aucun doublon, le concept
# censitaire), le taux construit (une ligne par commune, dans [0, 1],
# aucune suppression, la cohérence structurelle 1T2 = 1 + 2 au dernier
# arrondi près — INSEE publie les deux côtés indépendamment), puis le bloc
# agrégats chômage construit sur la base réelle (forme territoriale par
# verifier_bloc_agregats_reel, population active partout > 0, taux
# recomposé dans [0, 1]).
verifier_chomage_reel <- function(donnees, base_epci) {
  rp <- donnees

  verifier_egale(length(unique(rp$commune)), 1202L,
                 "chômage — les 1202 communes")
  verifier_egale(nrow(rp), 1202L * 3L,
                 "chômage — une ligne par commune × mesure")
  verifier_egale(anyDuplicated(rp[c("commune", "measure")]), 0L,
                 "chômage — aucun doublon (commune × mesure)")
  verifier_egale(sort(unique(rp$measure)),
                 c("actifs_occupes", "chomeurs", "population_active"),
                 "chômage — les trois mesures du contrat")
  verifier_vrai(all(rp$concept == CONCEPT_RP_CHOMAGE),
                "chômage", "le concept censitaire n'est pas porté partout")
  verifier_vrai(all(rp$source == "rp_chomage"),
                "chômage", "la provenance de la source n'est pas portée")
  verifier_vrai(all(rp$vintage == "2023"),
                "chômage", "le millésime n'est pas porté")

  res <- construire_chomage(rp)
  d <- res$table
  verifier_egale(nrow(d), 1202L, "chômage — une ligne par commune")
  verifier_egale(anyDuplicated(d$commune), 0L, "chômage — aucun doublon")
  verifier_vrai(all(d$taux_chomage >= 0 & d$taux_chomage <= 1),
                "chômage", "un taux hors [0, 1]")
  verifier_egale(sum(is.na(d$taux_chomage)), 0L,
                 "chômage — chaque commune a son taux")
  verifier_egale(nrow(res$suppression), 0L,
                 "chômage — aucune commune supprimée")
  verifier_egale(d$population_active, d$actifs_occupes + d$chomeurs,
                 "chômage — la cohérence 1T2 = 1 + 2", tolerance = 1e-4)

  # Bloc agrégats (ex-economie_e2e restreint au chômage) : le squelette
  # canonique est construit depuis la base lue (épingle réelle du paquet),
  # comme la cible `squelette_canonique` du graphe.
  base_epci_lue <- lire_epci(base_epci)
  agregats <- construire_agregats_chomage(
    rp, base_epci_lue,
    squelette = squelette_territoires_canonique(base_epci_lue))
  verifier_bloc_agregats_reel(agregats, c("chomeurs", "population_active"),
                              "chômage")
  verifier_vrai(all(agregats$population_active > 0),
                "chômage", "une population active nulle dans les agregats réels")
  taux_chomage <- agregats$chomeurs / agregats$population_active
  verifier_vrai(all(taux_chomage >= 0 & taux_chomage <= 1),
                "chômage", "un taux de chômage recomposé hors [0, 1]")

  invisible(TRUE)
}

# verifier_eco_activites_reel --------------------------------------------------
# Verrou du bloc éco-activités (ex-economie_eco_activites + bloc éco de
# l'ancien economie_e2e, #1424 S7 P3) : la part des éco-activités sur les
# 1202 communes réelles du brut partagé `brut_sirene` — 0 suppression (le
# minimum observé : 10 établissements actifs), des parts dans [0, 1], et la
# distribution verrouillée à la construction (moyenne ~0,32 — un déplacement
# de plusieurs points signalerait une liste EGSS ou un snapshot changé) ;
# puis le bloc agrégats éco construit sur la base réelle (forme territoriale
# par verifier_bloc_agregats_reel, nombre d'établissements partout > 0, part
# éco recomposée dans [0, 1]).
verifier_eco_activites_reel <- function(donnees, base_epci) {
  res <- construire_eco_activites(donnees, artefact_egss())
  d <- res$table

  verifier_egale(nrow(d), 1202L, "éco-activités — les 1202 communes")
  verifier_egale(nrow(res$suppression), 0L,
                 "éco-activités — aucune commune supprimée")
  verifier_egale(anyDuplicated(d$commune), 0L, "éco-activités — aucun doublon")
  verifier_vrai(all(d$part_economie_verte >= 0 & d$part_economie_verte <= 1),
                "éco-activités", "une part hors [0, 1]")
  verifier_vrai(mean(d$part_economie_verte) < 0.35 &&
                  mean(d$part_economie_verte) > 0.29,
                "éco-activités", "la part moyenne réelle a bougé")
  verifier_vrai(min(d$part_economie_verte) > 0.05 &&
                  max(d$part_economie_verte) < 0.75,
                "éco-activités", "l'étendue réelle des parts a bougé")
  verifier_egale(sort(unique(substr(d$commune, 1, 2))),
                 c("22", "29", "35", "56"),
                 "éco-activités — les quatre départements bretons")

  # Bloc agrégats (ex-economie_e2e restreint à l'éco).
  base_epci_lue <- lire_epci(base_epci)
  agregats <- construire_agregats_eco_activites(
    donnees, base_epci_lue,
    squelette = squelette_territoires_canonique(base_epci_lue))
  verifier_bloc_agregats_reel(agregats, c("n_eco", "n_etablissements"),
                              "éco-activités")
  verifier_vrai(all(agregats$n_etablissements > 0),
                "éco-activités", "un nombre d'établissements nul dans les agregats réels")
  part_eco <- agregats$n_eco / agregats$n_etablissements
  verifier_vrai(all(part_eco >= 0 & part_eco <= 1),
                "éco-activités", "une part éco recomposée hors [0, 1]")

  invisible(TRUE)
}

# verifier_effectifs_salaries_reel ---------------------------------------------
# Verrou du bloc effectifs (nouveau au scindement #1424 S7 P3 : le bloc
# effectifs de l'ancien economie_e2e, qui n'avait pas de verrou propre) :
# les comptes verrouillés des deux tables Flores du brut `brut_effectifs_salaries`
# (a38 parsée sans consommateur v2 — décision owner #1360, elle reste dans
# le brut ; a88 lue par l'agrégat), puis le bloc agrégats effectifs construit
# sur la base réelle (forme territoriale par verifier_bloc_agregats_reel).
# Les formes elles-mêmes sont prouvées par le round-trip tier-2 et les tests
# de graphe (le verrou ne reçoit que le brut du bloc et le chemin de la base
# EPCI, jamais la référence v2).
verifier_effectifs_salaries_reel <- function(donnees, base_epci) {
  verifier_egale(nrow(donnees$flores_a38), 872652L,
                 "effectifs — la table normalisée flores_a38")
  verifier_egale(nrow(donnees$flores_a88), 209148L,
                 "effectifs — la table normalisée flores_a88")

  # Issue #1424 S4 : le squelette canonique est construit depuis la base
  # lue (épingle réelle du paquet — le verrou ne tourne que sur données
  # réelles), comme la cible `squelette_canonique` du graphe.
  base_epci_lue <- lire_epci(base_epci)
  agregats <- construire_agregats_effectifs_salaries(
    donnees, base_epci_lue,
    squelette = squelette_territoires_canonique(base_epci_lue))
  verifier_bloc_agregats_reel(
    agregats, c("effectifs_salaries", "effectifs_salaries_k_contamine"),
    "effectifs")

  invisible(TRUE)
}

# verifier_structure_etablissements_reel ---------------------------------------
# Verrou du bloc structure (nouveau au scindement #1424 S7 P3 : le bloc
# structure de l'ancien economie_e2e, qui n'avait pas de verrou propre) :
# le compte verrouillé du snapshot SIRENE réel (brut partagé `brut_sirene`),
# le bloc agrégats structure construit sur la base réelle (forme territoriale
# par verifier_bloc_agregats_reel), et le tripwire d'exclusions A17 sur le
# snapshot réel (règle de l'ancien verifier_e2e, revue PR3 S2) : le mapper
# est rejoué sur la vraie table (même implémentation que la couche 1b,
# jamais recopiée) et tout code APET exclu au-delà de l'inconnue déclarée
# « 00.00Z » échoue en le nommant — une coupe SIRENE introduisant des
# sous-classes absentes de la correspondance épinglée ne doit jamais
# disparaître en silence des comptes structure. « 00.00Z », si elle est
# présente, ne porte qu'UN établissement (constat 2026-08-21) ; absente
# (coupe 2026-10), le meilleur cas est l'ensemble vide.
verifier_structure_etablissements_reel <- function(donnees, base_epci) {
  verifier_egale(nrow(donnees), 182247L,
                 "structure — la table normalisée sirene_snapshot")

  base_epci_lue <- lire_epci(base_epci)
  agregats <- construire_agregats_structure_etablissements(
    donnees, base_epci_lue,
    squelette = squelette_territoires_canonique(base_epci_lue))
  verifier_bloc_agregats_reel(
    agregats,
    c(paste0("etab_", names(VOCABULAIRE_NA17_OFFICIEL)), "etab_total_mappe"),
    "structure")

  exclusions <- mapper_activites_a17(
    agreger_sirene_par_activite(donnees))$exclusions
  codes_exclus <- sort(unique(exclusions$activity_code))
  inconnus <- setdiff(codes_exclus, "00.00Z")
  verifier_vrai(length(inconnus) == 0L, "structure — exclusions A17",
                paste0("code(s) APET hors correspondance NAF rév. 2 → A17 ",
                       "épinglée : ", paste(inconnus, collapse = ", "),
                       " — coupe SIRENE ou artefact à réviser, jamais ",
                       "une chute silencieuse hors de la structure"))
  if ("00.00Z" %in% codes_exclus) {
    verifier_egale(sum(exclusions$n[exclusions$activity_code == "00.00Z"]), 1L,
                   "structure — l'inconnue 00.00Z ne porte qu'un seul établissement")
  }
  verifier_vrai(all(grepl("naf2_na17_2008", exclusions$motif)),
                "structure — exclusions A17",
                "un motif d'exclusion hors artefact épinglé naf2_na17_2008")

  invisible(TRUE)
}

# verifier_voitures_menage_reel ------------------------------------------------
# Verrou `voitures_menage` (issue #1363 PR3, design §4.1 #2-#4) : les comptes
# voitures/ménage par territoire de l'agrégat PR1 (`agregats_voitures_menage`)
# — 1 268 territoires, 3 parts réelles (sans_voiture / une_voiture /
# deux_plus), l'identité des comptes M-D14 (sum des trois = total, parts dans
# [0, 1] et sommant à 1), et les ancres régionales / Rennes / île de Sein.
verifier_voitures_menage_reel <- function(donnees) {
  sujet <- "voitures_menage"
  colonnes <- c("menages_sans_voiture", "menages_une_voiture",
                "menages_deux_plus")
  verifier_agregat_mobilite_reel(donnees, c("menages_total", colonnes), sujet)

  valeurs <- as.matrix(donnees[, colonnes, drop = FALSE])
  total <- donnees$menages_total
  presents <- stats::complete.cases(donnees[, c("menages_total", colonnes),
                                            drop = FALSE])
  # les 3 parts × 1 268 territoires = 3 804 lignes (2)
  verifier_egale(sum(presents) * length(colonnes), 3804L,
                 "voitures_menage — les voitures par territoire (3 parts)")
  verifier_vrai(all(is.na(valeurs) | valeurs >= 0), sujet,
                "un compte de ménages négatif")
  verifier_vrai(all(is.na(total) | total >= 0), sujet,
                "un total de ménages négatif")
  # (4) l'identité des comptes M-D14 : les trois parties somment au total.
  # Tolérance RELATIVE 1e-6 : les comptes INSEE pondérés sont publiés à
  # 5 décimales, chaque commune porte donc jusqu'à ~1e-5 d'arrondi entre ses
  # trois comptes et son total, qui s'accumule dans les sommes. Mesuré le
  # 2026-12-15 sur les vrais agregats_voitures_menage : max |Σ − total| =
  # 2.9e-4, max écart RELATIF 2.35e-7 (commune 22129, 42.57 ménages) ;
  # 356 lignes dépassent 1e-9, aucune ne dépasse 1e-6.
  verifier_vrai(
    all(abs(rowSums(valeurs[presents, , drop = FALSE]) - total[presents]) <=
          1e-6 * pmax(total[presents], 1)),
    sujet, "les trois comptes voitures ne somment pas au total des ménages")
  parts <- valeurs / total
  verifier_vrai(all(is.na(parts) | (parts >= 0 & parts <= 1)), sujet,
                "une part voitures/ménage hors [0, 1]")
  verifier_vrai(
    all(abs(rowSums(parts[presents, , drop = FALSE]) - 1) < 1e-6),
    sujet, "les trois parts voitures ne somment pas à 1")

  region <- ligne_de(donnees, "53", "region", sujet)
  verifier_egale(round(region$menages_sans_voiture[[1L]] /
                         region$menages_total[[1L]], 6), 0.118268,
                 "voitures_menage — la région sans voiture")
  verifier_egale(round(region$menages_une_voiture[[1L]] /
                         region$menages_total[[1L]], 6), 0.479502,
                 "voitures_menage — la région à 1 voiture")
  verifier_egale(round(region$menages_deux_plus[[1L]] /
                         region$menages_total[[1L]], 6), 0.402230,
                 "voitures_menage — la région à 2+ voitures")
  rennes <- ligne_de(donnees, "35238", "commune", sujet)
  verifier_egale(round(rennes$menages_sans_voiture[[1L]] /
                         rennes$menages_total[[1L]], 6), 0.319333,
                 "voitures_menage — Rennes sans voiture")
  sein <- ligne_de(donnees, "29083", "commune", sujet)
  verifier_egale(round(sein$menages_sans_voiture[[1L]] /
                         sein$menages_total[[1L]], 6), 0.603082,
                 "voitures_menage — l'île de Sein sans voiture")

  invisible(TRUE)
}

# verifier_reseaux_reel ---------------------------------------------------------
# Verrou `reseaux` (issue #1363 PR3, design §4.1 #5-#6, #17) : les longueurs
# t/b/c de l'agrégat PR1 (`agregats_reseaux`) — 1 268 territoires × 3 modes,
# longueurs ≥ 0, population canonique RP 2023 > 0 (Q-M9), taux / 1 000
# recomposés, ancres régionales (3 décimales, époque OSM pour t/c ; b fort
# car Géovélo épinglé) et l'île de Sein sans réseau cyclable.
verifier_reseaux_reel <- function(donnees) {
  sujet <- "reseaux"
  colonnes <- c("longueur_t", "longueur_b", "longueur_c")
  verifier_agregat_mobilite_reel(donnees, c(colonnes, "population"), sujet,
                                 population = TRUE)
  communes <- donnees[donnees$type == "commune", , drop = FALSE]
  verifier_egale(nrow(communes), 1202L, "reseaux — les réseaux par commune")

  longueurs <- as.matrix(donnees[, colonnes, drop = FALSE])
  # (5) 3 modes × 1 268 territoires = 3 804 longueurs (miroir de voitures)
  verifier_egale(nrow(donnees) * length(colonnes), 3804L,
                 "reseaux — les longueurs par territoire (3 modes)")
  verifier_vrai(all(!is.na(longueurs) & longueurs >= 0), sujet,
                "une longueur de réseau absente ou négative")
  # (17) les taux / 1 000 recomposent depuis les longueurs et la population
  taux <- longueurs / donnees$population * 1000
  verifier_vrai(all(is.na(taux) | (is.finite(taux) & taux >= 0)), sujet,
                "un taux de réseau / 1 000 hab. hors du domaine")

  region <- ligne_de(donnees, "53", "region", sujet)
  # (6) modes t/c relatifs à l'époque OSM (issue #380), b fort (Géovélo épinglé)
  verifier_egale(round(region$longueur_c[[1L]], 3), 93739.119,
                 "reseaux — les routes de la région")
  verifier_egale(round(region$longueur_t[[1L]], 3), 46851.523,
                 "reseaux — les trottoirs de la région")
  verifier_egale(round(region$longueur_b[[1L]], 3), 4913.233,
                 "reseaux — le réseau cyclable de la région (mode b)")
  sein <- ligne_de(donnees, "29083", "commune", sujet)
  verifier_egale(sein$longueur_b[[1L]], 0,
                 "reseaux — l'île de Sein sans réseau cyclable")

  invisible(TRUE)
}

# verifier_surface_routiere_reel -------------------------------------------------
# Verrou `surface_routiere` (issue #1363 PR3, design §4.1 #17) : aucune
# assertion de valeur n'existait en v1 ; la lock apporte les invariants et les
# comptes sur `agregats_surface_routiere` — 1 268 territoires, aire > 0,
# surface ≥ 0, part recomposée dans [0, 1] (les ancres seront établies par le
# receipt §8.3, jamais inventées ici).
verifier_surface_routiere_reel <- function(donnees) {
  sujet <- "surface_routiere"
  verifier_agregat_mobilite_reel(
    donnees, c("surface_routiere_m2", "aire_m2"), sujet)
  verifier_vrai(all(is.finite(donnees$aire_m2) & donnees$aire_m2 > 0), sujet,
                "une aire communale absente ou non positive")
  verifier_vrai(all(is.finite(donnees$surface_routiere_m2) &
                      donnees$surface_routiere_m2 >= 0), sujet,
                "une surface routière absente ou négative")
  part <- donnees$surface_routiere_m2 / donnees$aire_m2
  verifier_vrai(all(is.finite(part) & part >= 0 & part <= 1), sujet,
                "une part de surface routière hors [0, 1]")
  invisible(TRUE)
}

# verifier_offre_tc_reel ---------------------------------------------------------
# Verrou `offre_tc` (issue #1363 PR3, design §4.1 #7 et #10) : le compte des
# arrêts GTFS korrigo sur le brut (époque-relative, 29 982), puis l'agrégat
# PR1 (`agregats_offre_tc`) — 1 200 communes avec adresses du spine (les deux
# îles 29083/29084 restent couvertes sans adresse, not_available), n_adresses
# > 0, part dans [0, 1], 1 266 territoires mesurés aux quatre niveaux.
verifier_offre_tc_reel <- function(donnees, brut_offre_tc) {
  sujet <- "offre_tc"
  verifier_egale(nrow(brut_offre_tc$korrigo), 29982L,
                 "offre_tc — les arrêts GTFS korrigo")
  verifier_agregat_mobilite_reel(donnees, c("n_adresses", "n_proches"), sujet)
  communes <- donnees[donnees$type == "commune", , drop = FALSE]
  verifier_egale(sum(!is.na(communes$n_adresses)), 1200L,
                 "offre_tc — les 1 200 communes de l'offre TC par adresse")
  verifier_vrai(all(is.na(donnees$n_adresses) | donnees$n_adresses > 0),
                sujet, "un dénominateur d'adresses résidentielles non positif")
  verifier_vrai(all(is.na(communes$n_proches) == is.na(communes$n_adresses)),
                sujet, "une part d'offre TC manquante par commune")
  verifier_egale(sum(!is.na(donnees$n_adresses)), 1266L,
                 "offre_tc — l'offre TC aux quatre niveaux")
  parts <- donnees$n_proches / donnees$n_adresses
  verifier_vrai(all(is.na(parts) |
                      (is.finite(parts) & parts >= 0 & parts <= 1)), sujet,
                "une part d'offre TC hors [0, 1]")
  iles <- donnees[donnees$type == "commune" &
                    donnees$code %in% c("29083", "29084"), , drop = FALSE]
  verifier_egale(nrow(iles), 2L,
                 "offre_tc — les deux îles sans adresse dans le spine")
  verifier_vrai(all(is.na(iles$n_adresses)), sujet,
                "une île sans adresse dans le spine porte un dénominateur")

  invisible(TRUE)
}

# verifier_offre_cyclable_reel ---------------------------------------------------
# Verrou `offre_cyclable` (issue #1363 PR3, design §4.1 #7, #15, #16 et #17) :
# les longueurs protégé / partagé / total de l'agrégat PR1
# (`agregats_offre_cyclable`) — 1 202 communes dont 437 à total zéro, identité
# protégé + partagé = total, longueurs ≥ 0, population canonique RP 2023 > 0
# et taux / 1 000 recomposés, ancres régionales / Rennes / Plumieux / Sein /
# Molène.
verifier_offre_cyclable_reel <- function(donnees) {
  sujet <- "offre_cyclable"
  colonnes <- c("protege_longueur", "partage_longueur", "total_longueur")
  verifier_agregat_mobilite_reel(donnees, c(colonnes, "population"), sujet,
                                 population = TRUE)
  communes <- donnees[donnees$type == "commune", , drop = FALSE]
  verifier_egale(nrow(communes), 1202L,
                 "offre_cyclable — l'offre cyclable par commune")
  verifier_egale(sum(communes$total_longueur == 0), 437L,
                 "offre_cyclable — les communes sans aménagement")

  valeurs <- as.matrix(donnees[, colonnes, drop = FALSE])
  verifier_vrai(all(!is.na(valeurs) & valeurs >= 0), sujet,
                "une longueur cyclable absente ou négative")
  somme <- donnees$protege_longueur + donnees$partage_longueur
  verifier_vrai(all(abs(somme - donnees$total_longueur) < 1e-9),
                sujet, "les longueurs protégé + partagé ne recomposent pas le total")
  # (17) les taux / 1 000 recomposent depuis les longueurs et la population
  for (colonne in c("protege_longueur", "partage_longueur")) {
    taux <- donnees[[colonne]] / donnees$population * 1000
    verifier_vrai(all(is.na(taux) | (is.finite(taux) & taux >= 0)), sujet,
                  "un taux cyclable / 1 000 hab. hors du domaine")
  }

  region <- ligne_de(donnees, "53", "region", sujet)
  verifier_egale(round(region$protege_longueur[[1L]], 3), 3290.494,
                 "offre_cyclable — le protégé de la région")
  verifier_egale(round(region$partage_longueur[[1L]], 3), 1622.739,
                 "offre_cyclable — le partagé de la région")
  verifier_egale(round(region$total_longueur[[1L]], 3), 4913.233,
                 "offre_cyclable — le total cyclable de la région")
  verifier_egale(round(ligne_de(donnees, "35238", "commune", sujet,
                               "total_longueur"), 3), 263.108,
                 "offre_cyclable — le total cyclable de Rennes")
  verifier_egale(ligne_de(donnees, "22241", "commune", sujet,
                          "total_longueur"), 0,
                 "offre_cyclable — Plumieux sans aménagement (le zéro porté)")
  verifier_egale(ligne_de(donnees, "29083", "commune", sujet,
                          "total_longueur"), 0,
                 "offre_cyclable — l'île de Sein sans aménagement")
  verifier_egale(round(ligne_de(donnees, "29084", "commune", sujet,
                               "partage_longueur"), 3), 7.239,
                 "offre_cyclable — le partagé de l'île de Molène")

  invisible(TRUE)
}

# Issue #1363 Q-M9 (orchestrateur, 2026-12-15) — ancres RECALCULÉES sur
# données réelles (receipt §8.3) : places_velo région 63 319 / population
# canonique RP 2023 `serie_historique` 3 449 370 × 1000 = 18.3567 ; Rennes
# 16 587 / 230 890 × 1000 = 71.8394. Les places sont inchangées ; seul le
# dénominateur a bougé depuis les anciennes ancres v1 (18.4989 / 72.8043 =
# places / population du hub 2025 3 422 845 × 1000).
ANCRE_DOREE_STATIONNEMENT_VELO_REGION <- 18.3567
ANCRE_DOREE_STATIONNEMENT_VELO_RENNES <- 71.8394

# verifier_stationnement_reel ----------------------------------------------------
# Verrou `stationnement` (issue #1363 PR3, design §4.1 #7, #14 et #17) : les
# 4 808 lignes du hub stationnement vélo (brut PR1), l'uniformité du millésime
# 2025 par commune (M-D21), puis l'agrégat PR1 (`agregats_stationnement`) —
# places vélo / voiture ≥ 0, population canonique RP 2023 > 0 (Q-M9), taux
# / 1 000 recomposés, ancres régionale et rennaise (marquées Q-M9 ci-dessus).
verifier_stationnement_reel <- function(donnees, brut_stationnement) {
  sujet <- "stationnement"
  verifier_egale(nrow(brut_stationnement), 4808L,
                 "stationnement — le hub stationnement vélo")
  verifier_agregat_mobilite_reel(
    donnees, c("places_velo", "places_voiture", "population", "annee"),
    sujet, population = TRUE)
  communes <- donnees[donnees$type == "commune", , drop = FALSE]
  verifier_egale(nrow(communes), 1202L, "stationnement — les 1202 communes")
  # (M-D21) le dernier millésime du hub est 2025 pour chaque commune
  verifier_vrai(all(!is.na(communes$annee) & communes$annee == "2025"), sujet,
                "un millésime du hub stationnement vélo n'est pas 2025 en commune")
  verifier_vrai(all(is.na(donnees$annee[donnees$type != "commune"])), sujet,
                "un millésime du hub porté hors commune")

  verifier_vrai(all(is.finite(donnees$places_velo) & donnees$places_velo >= 0),
                sujet, "un compte de places vélos non fini ou négatif")
  verifier_vrai(all(is.finite(donnees$places_voiture) &
                      donnees$places_voiture >= 0), sujet,
                "un compte estimé de places voiture non fini ou négatif")
  # (17) les taux / 1 000 recomposent depuis les places et la population
  for (colonne in c("places_velo", "places_voiture")) {
    taux <- donnees[[colonne]] / donnees$population * 1000
    verifier_vrai(all(is.finite(taux) & taux >= 0), sujet,
                  "un taux de stationnement / 1 000 hab. hors du domaine")
  }

  region <- ligne_de(donnees, "53", "region", sujet)
  verifier_egale(round(region$places_velo[[1L]] /
                         region$population[[1L]] * 1000, 4),
                 ANCRE_DOREE_STATIONNEMENT_VELO_REGION,
                 "stationnement — le stationnement vélo de la région")
  rennes <- ligne_de(donnees, "35238", "commune", sujet)
  verifier_egale(round(rennes$places_velo[[1L]] /
                         rennes$population[[1L]] * 1000, 4),
                 ANCRE_DOREE_STATIONNEMENT_VELO_RENNES,
                 "stationnement — le stationnement vélo de Rennes")

  invisible(TRUE)
}

# verifier_ravitaillement_mobilite ----------------------------------------------
# Le verrou des densités de ravitaillement (issue #953), isolé pour être testé
# sur son SEAM DE VÉRIFICATION avec des entrées synthétiques mélangées (#1363
# PR3 : retargeté sur les COLONNES DE L'AGRÉGAT `agregats_ravitaillement` —
# stations_service, nb_bornes, population canonique RP 2023 — les assertions
# de règle survivent, plus de table d'offre v1) :
#   - le compte régional B316 est la somme des parties communales ; une
#     observation BPE absente propage l'indisponibilité ;
#   - une commune couverte dont la BPE observe zéro station publie un zéro
#     (compte ET taux recomposé), jamais un NA ;
#   - le compte régional des bornes est la somme des parties et son taux se
#     recompose ; la paire EV/fuel exige ses deux comptes et un dénominateur
#     > 0 (le ratio est porté par la ressource, la lock asserte la présence
#     des comptes où il est publiable et l'absence de station là où il ne
#     l'est pas ; la confrontation au ratio et au taux PUBLIÉS vit dans
#     `verifier_formes_ravitaillement_publiees`).
verifier_ravitaillement_mobilite <- function(agregats) {
  colonnes <- c("code", "type", "stations_service", "nb_bornes",
                "population")
  if (!is.data.frame(agregats) || !all(colonnes %in% names(agregats))) {
    stop("Verrou à données réelles cassé - Ravitaillement : la table agrégée ",
         "doit porter code, type, stations_service, nb_bornes et population.",
         call. = FALSE)
  }
  communes <- agregats[agregats$type == "commune", , drop = FALSE]
  region <- agregats[agregats$type == "region" & agregats$code == "53",
                     , drop = FALSE]
  verifier_egale(nrow(region), 1L, "Ravitaillement — la ligne région")
  verifier_vrai(all(is.finite(communes$population) & communes$population > 0),
                "Ravitaillement", "une population communale absente ou non positive")

  if (!anyNA(communes$stations_service)) {
    verifier_egale(region$stations_service, sum(communes$stations_service),
                   "Ravitaillement — les stations-service de la région")
    verifier_egale(
      round(region$stations_service / region$population * 1000, 6),
      round(sum(communes$stations_service) /
              sum(communes$population) * 1000, 6),
      "Ravitaillement — les stations-service / 1 000 hab. de la région")
  } else {
    # une observation absente propage l'indisponibilité — jamais un compte
    # régional amputé en silence, jamais un zéro inventé
    verifier_vrai(is.na(region$stations_service),
                  "Ravitaillement",
                  "un compte régional de stations-service malgré une BPE incomplète")
  }
  verifier_egale(region$nb_bornes, sum(communes$nb_bornes),
                 "Ravitaillement — les bornes de recharge de la région")
  verifier_egale(
    round(region$nb_bornes / region$population * 1000, 6),
    round(sum(communes$nb_bornes) / sum(communes$population) * 1000, 6),
    "Ravitaillement — les bornes / 1 000 hab. de la région")

  # une observation BPE à zéro est un FAIT : le compte et son taux recomposé
  # sont à zéro, jamais convertis en indisponibilité
  zeros <- communes[!is.na(communes$stations_service) &
                      communes$stations_service == 0, , drop = FALSE]
  if (nrow(zeros) > 0L) {
    verifier_vrai(all(!is.na(zeros$stations_service) &
                        zeros$stations_service == 0),
                  "Ravitaillement",
                  "une commune couverte avec zéro station n'a pas son compte zéro")
    taux_zero <- zeros$stations_service / zeros$population * 1000
    verifier_vrai(all(is.finite(taux_zero) & taux_zero == 0),
                  "Ravitaillement",
                  "une commune couverte avec zéro station n'a pas son taux zéro")
  }

  # la paire de ravitaillement : là où un ratio EV/fuel est publiable
  # (stations_service > 0), les deux comptes sont finis et le dénominateur est
  # positif ; là où stations_service est nul ou absent, le ratio n'est pas
  # publiable — Sein en est le cas réel. La comparaison au ratio PUBLIÉ
  # (numérateur/dénominateur de la forme) vit dans
  # `verifier_formes_ravitaillement_publiees` — des quantités stockées
  # indépendamment, jamais une identité arithmétique recalculée ici.
  avec_ratio <- agregats[!is.na(agregats$stations_service) &
                           agregats$stations_service > 0, , drop = FALSE]
  if (nrow(avec_ratio) > 0L) {
    verifier_vrai(all(is.finite(avec_ratio$nb_bornes) &
                        is.finite(avec_ratio$stations_service)),
                  "Ravitaillement",
                  "une preuve comptable manque pour un ratio EV/fuel publié")
    verifier_vrai(all(avec_ratio$stations_service > 0), "Ravitaillement",
                  "un ratio EV/fuel publié sans station-service")
  }
  invisible(TRUE)
}

# verifier_formes_ravitaillement_publiees ---------------------------------------
# Comparaison des FORMES PUBLIÉES aux faits de l'agrégat `agregats_ravitaillement`
# (revue #1480 delta, item 3) : les deux quantités stockées indépendamment sont
# lues par le lecteur unique `lire_forme_commune` depuis les cibles `forme_*`,
# jamais recalculées localement en identité tautologique.
#   (a) bornes_ev_par_station_service : statut `measured` ssi stations_service
#       > 0 et les deux comptes finis, `not_available` sinon ; numérateur et
#       dénominateur publiés égaux à nb_bornes / stations_service (tolérance
#       relative 1e-9) ;
#   (b) stations_service_1000 : statut `not_available` exactement là où le
#       poison B316 rend stations_service NA (ou compte/population non fini),
#       `measured` sinon avec numérateur = stations_service et dénominateur =
#       population canonique RP 2023 (tolérance relative 1e-9) ;
#   (c) les slots zonage (toute cible hors des types admin de l'agrégat) des
#       deux formes restent `not_available`.
# L'alignement est par clé (type, code) via la référence publiée — jamais
# positionnel.
verifier_formes_ravitaillement_publiees <- function(
    donnees, reference, chemin_bornes_ev_par_station_service,
    chemin_stations_service_1000, sujet = "ravitaillement") {
  jeu <- lire_reference_v2_jeu(reference)
  forme_ratio <- lire_forme_commune(
    chemin_bornes_ev_par_station_service, jeu$ordre_cibles,
    jeu$types_cibles)
  verifier_egale(forme_ratio$descripteur$resource_id,
                 "bornes_ev_par_station_service",
                 "ravitaillement — la ressource bornes_ev_par_station_service")
  forme_taux <- lire_forme_commune(
    chemin_stations_service_1000, jeu$ordre_cibles, jeu$types_cibles)
  verifier_egale(forme_taux$descripteur$resource_id,
                 "stations_service_1000",
                 "ravitaillement — la ressource stations_service_1000")

  proche <- function(obtenu, attendu) {
    all(abs(obtenu - attendu) <= 1e-9 * pmax(abs(attendu), 1))
  }

  cles_forme <- cle_territoire(jeu$types_cibles, jeu$ordre_cibles)
  cles_agg <- cle_territoire(donnees$type, donnees$code)
  pos <- match(cles_agg, cles_forme)
  verifier_vrai(!anyNA(pos), sujet,
                "un territoire de l'agrégat est absent de la référence")
  types_admin <- unique(as.character(donnees$type))
  cols_admin <- which(jeu$types_cibles %in% types_admin)
  verifier_egale(sort(cles_forme[cols_admin]), sort(cles_agg),
                 "ravitaillement — les territoires admin des formes")
  cols_zonage <- which(!jeu$types_cibles %in% types_admin)

  st_ratio <- as.character(forme_ratio$statuts[1L, ])
  num_ratio <- as.numeric(forme_ratio$numerateurs[1L, ])
  den_ratio <- as.numeric(forme_ratio$denominators[1L, ])
  st_taux <- as.character(forme_taux$statuts[1L, ])
  num_taux <- as.numeric(forme_taux$numerateurs[1L, ])
  den_taux <- as.numeric(forme_taux$denominators[1L, ])

  stations <- donnees$stations_service
  bornes <- donnees$nb_bornes
  population <- donnees$population

  # (a) bornes_ev_par_station_service
  eligible_ratio <- !is.na(stations) & is.finite(stations) & stations > 0 &
    is.finite(bornes)
  attendu_ratio <- ifelse(eligible_ratio, "measured", "not_available")
  verifier_vrai(all(st_ratio[pos] == attendu_ratio), sujet,
                paste0("le statut publié de bornes_ev_par_station_service ",
                       "ne suit pas stations_service > 0"))
  if (any(eligible_ratio)) {
    verifier_vrai(
      proche(num_ratio[pos][eligible_ratio], bornes[eligible_ratio]), sujet,
      paste0("le numérateur publié de bornes_ev_par_station_service ",
             "ne recompose pas nb_bornes"))
    verifier_vrai(
      proche(den_ratio[pos][eligible_ratio], stations[eligible_ratio]), sujet,
      paste0("le dénominateur publié de bornes_ev_par_station_service ",
             "ne recompose pas stations_service"))
  }

  # (b) stations_service_1000
  eligible_taux <- is.finite(stations) & is.finite(population) &
    population > 0
  attendu_taux <- ifelse(eligible_taux, "measured", "not_available")
  verifier_vrai(all(st_taux[pos] == attendu_taux), sujet,
                paste0("le statut publié de stations_service_1000 ",
                       "ne suit pas le poison B316"))
  if (any(eligible_taux)) {
    verifier_vrai(
      proche(num_taux[pos][eligible_taux], stations[eligible_taux]), sujet,
      paste0("le numérateur publié de stations_service_1000 ",
             "ne suit pas stations_service"))
    verifier_vrai(
      proche(den_taux[pos][eligible_taux], population[eligible_taux]), sujet,
      paste0("le dénominateur publié de stations_service_1000 ",
             "ne suit pas la population canonique RP 2023"))
  }

  # (c) slots zonage : not_available sans nombres (le lecteur a déjà exigé
  # l'absence de composantes hors measured)
  if (length(cols_zonage) > 0L) {
    verifier_vrai(
      all(st_ratio[cols_zonage] == "not_available") &&
        all(st_taux[cols_zonage] == "not_available"),
      sujet, "un slot zonage des formes de ravitaillement n'est pas not_available")
  }
  invisible(TRUE)
}

# verifier_ravitaillement_reel ---------------------------------------------------
# Verrou `ravitaillement` (issue #1363 PR3, design §4.1 #1, #7, #11, #12, #13) :
# la forme normalisée BPE B316 du brut partagé (`brut_stations_service`,
# 1 202 communes couvertes, 349 avec B316, 567 équipements), les points IRVE du
# brut `brut_bornes` (7 805) et les 692 communes avec au moins une borne, puis
# l'agrégat PR1 (`agregats_ravitaillement`) — comptes et population canonique
# RP 2023, ancres époque-relative des bornes (1 736 région, 580 Ille-et-Vilaine),
# le ratio EV/fuel aux quatre niveaux, l'île de Sein (zéro station, ratio
# indisponible), la règle complète du helper `verifier_ravitaillement_mobilite`,
# puis la comparaison aux FORMES PUBLIÉES (`forme_bornes_ev_par_station_service`
# et `forme_stations_service_1000`, lues par `lire_forme_commune` via la
# référence `forme_reference_territoires`) — revue #1480 delta item 3.
verifier_ravitaillement_reel <- function(
    donnees, brut_bornes, brut_stations_service, reference,
    forme_bornes_ev_par_station_service, forme_stations_service_1000) {
  sujet <- "ravitaillement"
  stations <- brut_stations_service
  verifier_egale(names(stations), c("commune", "fuel"),
                 "ravitaillement — la forme normalisée de BPE B316")
  verifier_egale(nrow(stations), 1202L,
                 "ravitaillement — les communes couvertes par BPE")
  verifier_egale(sum(stations$fuel > 0), 349L,
                 "ravitaillement — les communes avec B316")
  verifier_egale(dplyr::n_distinct(stations$commune), 1202L,
                 "ravitaillement — les communes BPE distinctes")
  verifier_egale(sum(stations$fuel), 567L,
                 "ravitaillement — le total des équipements B316")
  verifier_vrai(all(!is.na(stations$commune) & !is.na(stations$fuel) &
                      stations$fuel >= 0),
                "ravitaillement", "une valeur B316 normalisée invalide")

  # les points de charge IRVE (source vivante : époque du cache) et les
  # communes qui en portent au moins une
  verifier_egale(nrow(brut_bornes), 7805L,
                 "ravitaillement — les points de charge")
  verifier_agregat_mobilite_reel(
    donnees, c("nb_bornes", "stations_service", "population"), sujet,
    population = TRUE)
  communes <- donnees[donnees$type == "commune", , drop = FALSE]
  verifier_egale(sum(!is.na(communes$nb_bornes) & communes$nb_bornes > 0),
                 692L, "ravitaillement — les bornes par commune")
  verifier_vrai(all(is.finite(donnees$nb_bornes) & donnees$nb_bornes >= 0),
                sujet, "un compte de bornes non fini ou négatif")
  verifier_vrai(all(is.na(donnees$stations_service) |
                      (is.finite(donnees$stations_service) &
                         donnees$stations_service >= 0)), sujet,
                "un compte de stations-service non fini ou négatif")

  # (9) le ratio EV/fuel aux quatre niveaux : stations_service > 0 y est vrai
  # pour les quatre codes témoins ; Sein, dénominateur nul, ne l'est pas.
  avec_ratio <- donnees[!is.na(donnees$stations_service) &
                          donnees$stations_service > 0, , drop = FALSE]
  verifier_vrai(all(c("35238", "242900314", "35", "53") %in%
                      avec_ratio$code),
                sujet, "le ratio B316 n'atteint pas tous les niveaux")

  # (11) ancres des bornes, époque-relative (source vivante)
  verifier_egale(ligne_de(donnees, "53", "region", sujet, "nb_bornes"), 1736L,
                 "ravitaillement — les bornes de la région")
  verifier_egale(ligne_de(donnees, "35", "departement", sujet, "nb_bornes"),
                 580L, "ravitaillement — les bornes de l'Ille-et-Vilaine")

  # (13) l'île de Sein est COUVERTE par la BPE avec un zéro OBSERVÉ : son
  # compte de stations reste 0 ; seul le ratio EV/fuel, au dénominateur nul,
  # est indisponible.
  sein <- ligne_de(donnees, "29083", "commune", sujet)
  verifier_egale(sein$stations_service[[1L]], 0,
                 "ravitaillement — l'île de Sein couverte avec zéro station")
  verifier_vrai(!(is.finite(sein$stations_service[[1L]]) &&
                    sein$stations_service[[1L]] > 0), "ravitaillement",
                "un ratio EV/fuel publié sans station-service")

  # (12) la règle de ravitaillement (compte régional = Σ communes, taux
  # recomposé, zéro observé publié, preuves comptables du ratio)
  verifier_ravitaillement_mobilite(donnees)

  # (12 bis) les FORMES PUBLIÉES confrontées aux faits de l'agrégat (quantités
  # stockées indépendamment — statuts, numérateurs, dénominateurs)
  verifier_formes_ravitaillement_publiees(
    donnees, reference, forme_bornes_ev_par_station_service,
    forme_stations_service_1000, sujet)

  invisible(TRUE)
}

# verifier_subventions_reel -----------------------------------------------------
# Verrou du bloc converti de test-subventions.R : l'export SCDL réel
# s'ingère et agrège sans dérive de format — la forme du contrat, l'ancre
# TOUJOURS valide (le marqueur « Non disponible » n'y figure jamais), des
# montants non négatifs, l'année complète la plus récente porte des
# conventions, et les agrégats sont estampillés du vintage hebdomadaire.
# Depuis #1424 S7 P4, `donnees` est le brut SCDL `brut_subventions` (les
# conventions normalisées — la lecture et la normalisation de l'export réel
# sont exercées par la cible brut, dont ce verrou dépend) et `base_epci`
# le chemin du référentiel partagé extrait. Le verrou a en outre gagné les
# assertions de subventions de l'ancien verrou programmes supprimé
# (montant d'agrégat jamais NA, ligne de région présente, total régional
# > 0) — son assertion d'estampille SCDL y était déjà (même source, même
# vintage hebdomadaire), elle n'est pas doublée.
verifier_subventions_reel <- function(donnees, base_epci) {
  conventions <- donnees

  verifier_egale(names(conventions),
                 c("commune", "annee", "programme_libl", "montant"),
                 "subventions — la forme du contrat")
  verifier_vrai(all(grepl("^[0-9]{5}$", conventions$commune)),
                "subventions", "un code commune hors format INSEE")
  verifier_vrai(all(conventions$montant >= 0),
                "subventions", "un montant négatif")

  annee_ref <- annee_reference_subventions(conventions$annee)
  verifier_vrai(annee_ref %in% conventions$annee,
                "subventions", "l'année de référence sans convention")

  base <- lire_epci(base_epci)
  analytiques <- construire_analytiques_subventions(
    conventions, base, vintages_subventions())
  ref <- vintages_subventions()
  verifier_vrai(all(analytiques$vintage_source == ref$source),
                "subventions", "une estampille de source hors contrat")
  verifier_vrai(all(analytiques$montant >= 0),
                "subventions", "un montant d'agrégat négatif")
  # Assertions héritées de l'ancien verrou programmes (#1424 S7 P4) : le
  # montant d'agrégat jamais NA (plus fort que ≥ 0 ci-dessus, qui le
  # couvrait implicitement), la ligne de région présente et son total
  # strictement positif.
  verifier_vrai(all(!is.na(analytiques$montant)),
                "subventions", "un montant de subventions NA")
  verifier_vrai(any(analytiques$type == "region"),
                "subventions", "aucune ligne de région dans les subventions")
  verifier_vrai(sum(analytiques$montant[analytiques$type == "region"]) > 0,
                "subventions", "le total régional des subventions est nul")

  invisible(TRUE)
}

# verifier_membres_programmes_reel ----------------------------------------------
# Verrou des blocs convertis de test-programmes-e2e.R : les inputs FERMÉS du
# contrat (les listes lauréates, qui ne grandissent pas — ACV 11 communes
# NOMINATIVEMENT, PVD 135, CRTE 40 contrats, Territoires d'industrie 10) et
# les règles de dérivation (le drapeau « convention valant ORT » ⟺ la commune
# est présente AU STATUT « Signée » dans le fichier ORT, les lignes ORT des
# seules communes signées NON labellisées, jamais de double badge, une ligne
# par (territoire × sigle), les estampilles vintage de SA source) — la RÈGLE,
# jamais un compte figé pour la partie dérivée. Les agrégats de subventions
# du payload partagé sont vérifiés par verifier_subventions_reel — la
# section de subventions de l'ancien verrou programmes y a déménagé en
# #1424 S7 P4. Depuis cette scission, `donnees` est le brut ANCT
# `brut_membres_programmes` (les cinq tables lues par les lecteurs dans le
# brut — leur lecture du réel est exercée par la cible brut, dont ce verrou
# dépend) et `base_epci` le chemin du référentiel partagé extrait ; les
# vintages sont le sous-ensemble ANCT du nouvel agrégat.
verifier_membres_programmes_reel <- function(donnees, base_epci) {
  base <- lire_epci(base_epci)
  vintages <- vintages_depuis_manifest(
    sources_pour(registre_agregats()[["membres_programmes"]]$sources),
    cache = "data/raw")
  membres <- construire_membres_programmes(donnees, base, vintages)

  # le contrat de forme ET la validation forte du payload (elle s'arrête
  # elle-même bruyamment sur toute dérive)
  verifier_egale(names(membres),
                 c("territoire", "type", "sigle", "convention_valant_ort",
                   "vintage_source", "vintage_version",
                   "vintage_date_reference", "vintage_date_publication"),
                 "membres programmes — la forme de la table des adhésions")
  verifier_membres_programmes(membres, base, vintages)

  # les inputs FERMÉS : ACV 11 villes lauréates, NOMINATIVEMENT
  acv <- membres[membres$sigle == "ACV", ]
  verifier_egale(nrow(acv), 11L, "membres programmes — les villes ACV")
  # ACV : le drapeau suit la RÈGLE (TRUE ⟺ présente AU STATUT « Signée » dans
  # le fichier ORT réel), jamais un compte — Lannion (22113) porte une
  # convention « Terminée » dans le cache restauré : le drapeau est FALSE par
  # la règle, la ville reste ACV (l'input FERMÉ, verrouillé nominativement —
  # #380, politique des verrous de valeur).
  ort_source <- donnees$ort
  signees_ort <- unique(ort_source$code_commune[ort_source$statut == "Signée"])
  verifier_egale(acv$convention_valant_ort, acv$territoire %in% signees_ort,
                 "membres programmes - le drapeau ACV suit la règle « Signée »")
  verifier_egale(sort(acv$territoire),
                 sort(c("22113", "22278", "29151", "29232", "35115", "35236",
                        "35288", "35360", "56121", "56178", "56260")),
                 "membres programmes — les 11 villes ACV lauréates")

  # PVD : 135 communes — le drapeau suit la RÈGLE (TRUE ⟺ présente AU STATUT
  # « Signée » dans le fichier ORT réel), jamais un compte
  pvd <- membres[membres$sigle == "PVD", ]
  verifier_egale(nrow(pvd), 135L, "membres programmes — les communes PVD")
  verifier_egale(pvd$convention_valant_ort, pvd$territoire %in% signees_ort,
                 "membres programmes — le drapeau PVD suit la règle « Signée »")

  # les règles de badge : JAMAIS de double badge (aucune commune labellisée
  # ne porte de ligne ORT), les lignes ORT = les communes signées NON
  # labellisées, le drapeau n'existe que sur les labels
  ort <- membres[membres$sigle == "ORT", ]
  labellisees <- c(acv$territoire, pvd$territoire)
  verifier_vrai(!any(ort$territoire[ort$type == "commune"] %in% labellisees),
                "membres programmes", "un double badge (une commune labellisée avec une ligne ORT)")
  ort_communes_attendues <- setdiff(signees_ort, labellisees)
  verifier_egale(sort(ort$territoire[ort$type == "commune"]),
                 sort(ort_communes_attendues),
                 "membres programmes — les lignes ORT des communes signées non labellisées")
  verifier_vrai(all(membres$convention_valant_ort[membres$sigle == "ORT"] == FALSE),
                "membres programmes", "le drapeau ORT sur une ligne ORT")

  # CRTE : les 40 contrats bretons (l'input FERMÉ) — les lignes EPCI sont les
  # paires (contrat × EPCI signataire) du fichier de suivi, une ligne par
  # EPCI, aucun doublon
  crte <- membres[membres$sigle == "CRTE", ]
  crte_source <- donnees$crte
  verifier_egale(length(unique(crte_source$id_crte)), 40L,
                 "membres programmes — les contrats CRTE")
  epcis_crte_attendus <- unique(crte_source$siren_epci[
    crte_source$nature_juridique != "COM"])
  verifier_egale(sort(crte$territoire), sort(epcis_crte_attendus),
                 "membres programmes — les EPCIs signataires CRTE")
  verifier_egale(anyDuplicated(crte[c("territoire", "sigle")]), 0L,
                 "membres programmes — aucun doublon CRTE")

  # Territoires d'industrie : les 10 territoires (l'input FERMÉ)
  ti <- membres[membres$sigle == "Territoires d'industrie", ]
  ti_source <- donnees$territoires_industrie
  verifier_egale(length(unique(ti_source$id_ti)), 10L,
                 "membres programmes — les territoires d'industrie")
  verifier_egale(sort(ti$territoire), sort(unique(ti_source$siren_epci)),
                 "membres programmes — les EPCIs des territoires d'industrie")

  # les estampilles vintage : les mises à jour ANCT sur les labels/contrats,
  # l'actualisation PAR LIGNE sur l'ORT (jamais la métadonnée de page)
  verifier_vrai(all(acv$vintage_source ==
                      vintages$source[vintages$id == "acv"]),
                "membres programmes", "l'estampille ACV hors contrat")
  # #1113 : la version du JEU ORT est dérivée de l'actualisation maximale des
  # lignes lues (base `contenu_date`) — l'estampille de chaque ligne ORT doit
  # l'égaler, sans aucune date de publication inventée. Rien n'est figé ici :
  # la valeur attendue vient des données du run, pas d'un littéral de contrat.
  version_ort_attendue <- format(max(as.Date(ort_source$actualisation)), "%Y-%m")
  verifier_vrai(all(ort$vintage_version == version_ort_attendue),
                "membres programmes", "le vintage ORT ne vient pas de l'actualisation maximale")
  verifier_vrai(all(is.na(ort$vintage_date_publication)),
                "membres programmes", "une date de publication sur une ligne ORT")
  verifier_vrai(all(!is.na(ort$vintage_date_reference) &
                      grepl("^[0-9]{4}-[0-9]{2}-[0-9]{2}$",
                            ort$vintage_date_reference)),
                "membres programmes", "une actualisation ORT hors format ISO")

  # une ligne par (territoire × sigle) — l'ingestion ne duplique rien
  verifier_egale(anyDuplicated(membres[c("territoire", "sigle")]), 0L,
                 "membres programmes — aucune ligne en double")

  invisible(TRUE)
}

# verifier_aedar_reel -----------------------------------------------------------
# Verrou `aedar` (#1363 PR4, design §4.2, Q-A6 ; #1522) : l'invariant AEDAR
# admin sur les données réelles, SANS reconstruire l'agrégat (les faits bruts
# validés arrivent en `donnees` = brut_aedar_agregats — les pins SHA-256 et
# sha1 ont été vérifiés à sa lecture) :
#   - axe TYPEQU 235 du registre 2025 dense (235 lignes par territoire,
#     libellés conformes) et couverture EXACTE des territoires admin de la
#     référence publiée (lue dans `reference`, jamais une liste recopiée) ;
#   - `n_addresses` constant par territoire, `coverage_status` cohérent
#     (`covered` ssi > 0), `n_observed` fini dans [0, n_addresses] ;
#   - territoire couvert => toutes les 312 mesures finies ; non couvert =>
#     toutes NA ;
#   - les cinq FORMES publiées (`aedar_part`, `aedar_moyenne`,
#     `aedar_distribution`, `aedar_volume`, `aedar_diversite`) relues par
#     `lire_forme_commune` sont comparées cellule par cellule aux faits bruts,
#     indépendamment recomposés ici : parts = part × n_addresses /
#     n_addresses, moyennes = moyenne × n_addresses / n_addresses,
#     distribution = valeur source, volume = n_addresses × somme des 235
#     moyennes, diversité = n_addresses × somme des 235 parts (sous la loi de
#     disponibilité : 235 complets, couverts, n_addresses > 0 commun,
#     n_observed valide, valeurs finies >= 0 et <= 1 pour un partage) ; les
#     statuts et les quantités stockées séparément sont confrontés (tolérance
#     relative 1e-9) ;
#   - les slots zonage (types hors admin) restent `not_available` sans nombres.
verifier_aedar_nombres <- function(publie, attendu, sujet, detail,
                                   tol = 1e-9) {
  if (!is.matrix(publie) || !identical(dim(publie), dim(attendu))) {
    stop(erreur_verrou_casse(paste0(
      "Verrou « données réelles » cassé — ", sujet, " : ", detail,
      " (dimensions divergentes).")))
  }
  na_pub <- is.na(publie)
  na_att <- is.na(attendu)
  if (!identical(na_pub, na_att)) {
    stop(erreur_verrou_casse(paste0(
      "Verrou « données réelles » cassé — ", sujet, " : ", detail,
      " (motif NA divergent).")))
  }
  ok <- !na_att
  if (any(ok)) {
    p <- as.numeric(publie[ok])
    a <- as.numeric(attendu[ok])
    if (any(!is.finite(p)) || any(abs(p - a) > tol * pmax(abs(a), 1))) {
      stop(erreur_verrou_casse(paste0(
        "Verrou « données réelles » cassé — ", sujet, " : ", detail,
        " (valeur divergente).")))
    }
  }
  invisible(TRUE)
}

verifier_aedar_statuts <- function(publie, attendu, sujet, detail) {
  if (!is.matrix(publie) || !identical(dim(publie), dim(attendu)) ||
      !identical(as.character(publie), as.character(attendu))) {
    stop(erreur_verrou_casse(paste0(
      "Verrou « données réelles » cassé — ", sujet, " : ", detail,
      " (statut divergent).")))
  }
  invisible(TRUE)
}

verifier_aedar_reel <- function(donnees, reference, forme_aedar_part,
                                forme_aedar_moyenne, forme_aedar_distribution,
                                forme_aedar_volume, forme_aedar_diversite) {
  sujet <- "aedar"
  if (!is.list(donnees) || is.data.frame(donnees) ||
      !setequal(names(donnees), AEDAR_AGGREGATE_LEVELS)) {
    stop(erreur_verrou_casse(paste0(
      "Verrou « données réelles » cassé — ", sujet,
      " : brut_aedar_agregats ne porte pas les quatre niveaux AEDAR.")))
  }
  registre <- read_aedar_typequ_registry()
  typequ_axis <- as.character(registre$TYPEQU)
  horizons <- aedar_horizons()
  modes <- aedar_modes()
  modes_ensemble <- aedar_modes_ensemble()
  statistiques <- aedar_statistiques()
  jeu <- lire_reference_v2_jeu(reference)

  # --- 1. Invariants des faits bruts (les octets sont ceux des pins) --------
  for (level in AEDAR_AGGREGATE_LEVELS) {
    x <- donnees[[level]]
    requis <- c("territory_id", "territory_type", "TYPEQU", "LIB_TYPEQU",
                "n_addresses", "n_observed", "coverage_status",
                AEDAR_AGGREGATE_MEASURES)
    if (!is.data.frame(x) || !all(requis %in% names(x))) {
      stop(erreur_verrou_casse(paste0(
        "Verrou « données réelles » cassé — ", sujet,
        " : niveau ", level, " incomplet.")))
    }
    ids <- as.character(x$territory_id)
    if (any(as.character(x$territory_type) != level)) {
      stop(erreur_verrou_casse(paste0(
        "Verrou « données réelles » cassé — ", sujet,
        " : territory_type incohérent au niveau ", level, ".")))
    }
    attendus <- jeu$ordre_cibles[jeu$types_cibles == level]
    if (!setequal(unique(ids), attendus)) {
      stop(erreur_verrou_casse(paste0(
        "Verrou « données réelles » cassé — ", sujet,
        " : territoires du niveau ", level,
        " différents de la référence publiée.")))
    }
    cle <- paste(ids, as.character(x$TYPEQU), sep = "\r")
    groupes <- split(as.character(x$TYPEQU), ids)
    if (anyDuplicated(cle) > 0L || any(lengths(groupes) != AEDAR_TYPEQU_REGISTRY_COUNT) ||
        !all(vapply(groupes, function(g) setequal(g, typequ_axis),
                    logical(1)))) {
      stop(erreur_verrou_casse(paste0(
        "Verrou « données réelles » cassé — ", sujet,
        " : axe TYPEQU ", AEDAR_TYPEQU_REGISTRY_COUNT, " non dense au niveau ",
        level, ".")))
    }
    labels <- registre$LIB_TYPEQU[match(x$TYPEQU, registre$TYPEQU)]
    if (anyNA(labels) ||
        !all(compare_aedar_typequ_labels_for_validation(
          x$LIB_TYPEQU, labels, x$TYPEQU))) {
      stop(erreur_verrou_casse(paste0(
        "Verrou « données réelles » cassé — ", sujet,
        " : libellés TYPEQU différents du registre 2025 au niveau ", level,
        ".")))
    }
    adr_unicite <- tapply(as.numeric(x$n_addresses), ids,
                          function(v) length(unique(v)))
    if (any(adr_unicite != 1L)) {
      stop(erreur_verrou_casse(paste0(
        "Verrou « données réelles » cassé — ", sujet,
        " : n_addresses incohérent entre TYPEQU au niveau ", level, ".")))
    }
    couverture_x <- as.character(x$coverage_status)
    if (!all(couverture_x %in% AEDAR_COVERAGE_STATUSES)) {
      stop(erreur_verrou_casse(paste0(
        "Verrou « données réelles » cassé — ", sujet,
        " : coverage_status invalide : ",
        paste(unique(couverture_x[!couverture_x %in%
                    AEDAR_COVERAGE_STATUSES]), collapse = ", "),
        " au niveau ", level, ".")))
    }
    if (!all((as.numeric(x$n_addresses) > 0) == (couverture_x == "covered")) ||
        !all((as.numeric(x$n_addresses) == 0) == (couverture_x != "covered"))) {
      stop(erreur_verrou_casse(paste0(
        "Verrou « données réelles » cassé — ", sujet,
        " : couverture incohérente avec n_addresses au niveau ", level, ".")))
    }
    if (any(!is.finite(x$n_addresses)) || any(!is.finite(x$n_observed)) ||
        any(x$n_addresses < 0) || any(x$n_observed < 0) ||
        any(x$n_observed > x$n_addresses)) {
      stop(erreur_verrou_casse(paste0(
        "Verrou « données réelles » cassé — ", sujet,
        " : dénominateurs invalides au niveau ", level, ".")))
    }
    couvert <- couverture_x == "covered"
    for (mesure in AEDAR_AGGREGATE_MEASURES) {
      v <- as.numeric(x[[mesure]])
      if ((any(couvert) && any(!is.finite(v[couvert]))) ||
          (any(!couvert) && any(!is.na(v[!couvert])))) {
        stop(erreur_verrou_casse(paste0(
          "Verrou « données réelles » cassé — ", sujet,
          " : mesure ", mesure, " incohérente avec la couverture au niveau ",
          level, ".")))
      }
    }
  }

  # --- 2. Les cinq formes publiées relues par le lecteur unique ----------
  formes <- list(
    aedar_part = lire_forme_commune(forme_aedar_part, jeu$ordre_cibles,
                                    jeu$types_cibles),
    aedar_moyenne = lire_forme_commune(forme_aedar_moyenne,
                                       jeu$ordre_cibles, jeu$types_cibles),
    aedar_distribution = lire_forme_commune(forme_aedar_distribution,
                                            jeu$ordre_cibles,
                                            jeu$types_cibles),
    aedar_volume = lire_forme_commune(forme_aedar_volume, jeu$ordre_cibles,
                                      jeu$types_cibles),
    aedar_diversite = lire_forme_commune(forme_aedar_diversite,
                                         jeu$ordre_cibles,
                                         jeu$types_cibles))
  for (id in names(formes)) {
    verifier_egale(formes[[id]]$descripteur$resource_id, id,
                   paste0(sujet, " - la forme publiée ", id))
  }
  # Slots zonage : not_available sans nombres (loi A, aucun remplissage PR4).
  cols_zonage <- which(!jeu$types_cibles %in% AEDAR_AGGREGATE_LEVELS)
  if (length(cols_zonage)) {
    for (id in names(formes)) {
      f <- formes[[id]]
      verifier_vrai(all(as.character(f$statuts[, cols_zonage, drop = FALSE]) ==
                          "not_available"), sujet,
                    paste0("slot zonage rempli dans ", id))
      for (champ in c("valeurs", "numerateurs", "denominators")) {
        m <- f[[champ]]
        if (!is.null(m)) {
          verifier_vrai(all(is.na(m[, cols_zonage, drop = FALSE])), sujet,
                        paste0("nombre présent dans un slot zonage de ", id))
        }
      }
    }
  }

  # Index bruts par niveau : grille référence (cibles du niveau) × TYPEQU.
  grille <- list()
  for (level in AEDAR_AGGREGATE_LEVELS) {
    x <- donnees[[level]]
    ids <- as.character(x$territory_id)
    cols <- which(jeu$types_cibles == level)
    codes <- jeu$ordre_cibles[cols]
    cle <- paste(ids, as.character(x$TYPEQU), sep = "\r")
    pos <- match(paste(rep(codes, each = AEDAR_TYPEQU_REGISTRY_COUNT),
                       rep(typequ_axis, times = length(codes)), sep = "\r"),
                 cle)
    if (anyNA(pos)) {
      stop(erreur_verrou_casse(paste0(
        "Verrou « données réelles » cassé — ", sujet,
        " : grille référence incomplète au niveau ", level, ".")))
    }
    idx_prem <- match(codes, ids)
    adr <- as.numeric(x$n_addresses[idx_prem])
    couv <- as.character(x$coverage_status[idx_prem])
    obs <- matrix(as.numeric(x$n_observed[pos]),
                  nrow = length(codes), ncol = AEDAR_TYPEQU_REGISTRY_COUNT, byrow = TRUE)
    adr_mat <- matrix(adr, nrow = length(codes), ncol = AEDAR_TYPEQU_REGISTRY_COUNT)
    obs_ok <- rowSums(!is.finite(obs) | obs < 0 | obs > adr_mat) == 0L
    grille[[level]] <- list(
      x = x, pos = pos, cols = cols, adr = adr,
      covered = couv == "covered" & is.finite(adr) & adr > 0 & obs_ok)
  }
  matrice_brute <- function(info, colonne) {
    v <- as.numeric(info$x[[colonne]][info$pos])
    matrix(v, nrow = length(info$adr), ncol = AEDAR_TYPEQU_REGISTRY_COUNT, byrow = TRUE)
  }
  # Une part/moyenne publiée = valeur source × n_addresses / n_addresses ;
  # l'axe typequ ne porte plus `ensemble` (#1522).
  verifier_composable <- function(id, colonne_suffixe) {
    f <- formes[[id]]
    combos <- f$combos
    groupes_hm <- split(
      seq_len(nrow(combos)),
      paste(combos$horizon, combos$mode, sep = "\r"))
    for (level in AEDAR_AGGREGATE_LEVELS) {
      info <- grille[[level]]
      if (!length(info$cols)) next
      den_vec <- info$adr
      n_l <- length(den_vec)
      den_t <- matrix(den_vec, nrow = AEDAR_TYPEQU_REGISTRY_COUNT, ncol = n_l, byrow = TRUE)
      couv_t <- matrix(info$covered, nrow = AEDAR_TYPEQU_REGISTRY_COUNT, ncol = n_l, byrow = TRUE)
      for (h in horizons) {
        for (mode in modes) {
          colonne <- paste0("count_", h, "_", mode, "_", colonne_suffixe)
          brut_t <- t(matrice_brute(info, colonne))
          dispo <- couv_t & is.finite(brut_t)
          att_num <- brut_t * den_t
          att_num[!dispo] <- NA_real_
          att_den <- den_t
          att_den[!dispo] <- NA_real_
          att_stat <- matrix("not_available", nrow = AEDAR_TYPEQU_REGISTRY_COUNT, ncol = n_l)
          att_stat[dispo] <- "measured"
          rows <- groupes_hm[[paste(h, mode, sep = "\r")]]
          if (length(rows) != AEDAR_TYPEQU_REGISTRY_COUNT ||
              !identical(as.character(combos$typequ[rows]), typequ_axis)) {
            stop(erreur_verrou_casse(paste0(
              "Verrou « données réelles » cassé — ", sujet, " : ", id,
              " : axe typequ non dense (", mode, ", h", h,
              ") — plus d'ensemble attendu.")))
          }
          detail <- paste0(id, " ", level, " ", mode, " h", h)
          verifier_aedar_nombres(
            f$numerateurs[rows, info$cols, drop = FALSE], att_num, sujet,
            paste0(detail, " numérateurs"))
          verifier_aedar_nombres(
            f$denominators[rows, info$cols, drop = FALSE], att_den,
            sujet, paste0(detail, " dénominateurs"))
          verifier_aedar_statuts(
            f$statuts[rows, info$cols, drop = FALSE], att_stat, sujet,
            paste0(detail, " statuts"))
        }
      }
    }
    invisible(TRUE)
  }
  verifier_composable("aedar_part", "share")
  verifier_composable("aedar_moyenne", "mean")

  # Volume / diversité : une ligne par (horizon, mode de synthèse), lectures
  # d'ensemble recomposées depuis les faits bruts (n_addresses × somme des
  # 235 parts ou moyennes) sous la loi de disponibilité.
  verifier_resume <- function(id, famille) {
    f <- formes[[id]]
    combos <- f$combos
    groupes_hm <- split(
      seq_len(nrow(combos)),
      paste(combos$horizon, combos$mode, sep = "\r"))
    if (nrow(combos) != length(horizons) * length(modes_ensemble)) {
      stop(erreur_verrou_casse(paste0(
        "Verrou « données réelles » cassé — ", sujet, " : ", id,
        " : grille horizon × mode de synthèse inattendue.")))
    }
    for (level in AEDAR_AGGREGATE_LEVELS) {
      info <- grille[[level]]
      if (!length(info$cols)) next
      den_vec <- info$adr
      n_l <- length(den_vec)
      couv_t <- matrix(info$covered, nrow = AEDAR_TYPEQU_REGISTRY_COUNT, ncol = n_l, byrow = TRUE)
      for (h in horizons) {
        for (mode in modes_ensemble) {
          colonne <- paste0("count_", h, "_", mode, "_", famille)
          brut_t <- t(matrice_brute(info, colonne))
          rows <- groupes_hm[[paste(h, mode, sep = "\r")]]
          if (length(rows) != 1L) {
            stop(erreur_verrou_casse(paste0(
              "Verrou « données réelles » cassé — ", sujet, " : ", id,
              " : ligne de synthèse introuvable (", mode, ", h", h, ").")))
          }
          ok_val <- info$covered &
            colSums(!is.finite(brut_t) | brut_t < 0, na.rm = TRUE) == 0L
          if (identical(famille, "share")) {
            ok_val <- ok_val &
              colSums(brut_t > 1, na.rm = TRUE) == 0L
          }
          somme <- rep(NA_real_, n_l)
          if (any(ok_val)) {
            somme[ok_val] <- colSums(brut_t[, ok_val, drop = FALSE])
          }
          num <- rep(NA_real_, n_l)
          num[ok_val] <- den_vec[ok_val] * somme[ok_val]
          den <- rep(NA_real_, n_l)
          den[ok_val] <- den_vec[ok_val]
          stat <- matrix(ifelse(ok_val, "measured", "not_available"),
                         nrow = 1L, ncol = n_l)
          detail <- paste0(id, " ", level, " ", mode, " h", h)
          verifier_aedar_nombres(
            f$numerateurs[rows, info$cols, drop = FALSE],
            matrix(num, nrow = 1L), sujet,
            paste0(detail, " numérateurs"))
          verifier_aedar_nombres(
            f$denominators[rows, info$cols, drop = FALSE],
            matrix(den, nrow = 1L), sujet,
            paste0(detail, " dénominateurs"))
          verifier_aedar_statuts(
            f$statuts[rows, info$cols, drop = FALSE], stat, sujet,
            paste0(detail, " statuts"))
        }
      }
    }
    invisible(TRUE)
  }
  verifier_resume("aedar_volume", "mean")
  verifier_resume("aedar_diversite", "share")

  # Distribution : valeur source copiée, statut = fini (non couvert => NA).
  f <- formes$aedar_distribution
  combos <- f$combos
  groupes_hms <- split(
    seq_len(nrow(combos)),
    paste(combos$horizon, combos$mode, combos$statistique, sep = "\r"))
  for (level in AEDAR_AGGREGATE_LEVELS) {
    info <- grille[[level]]
    if (!length(info$cols)) next
    n_l <- length(info$adr)
    couv_t <- matrix(info$covered, nrow = AEDAR_TYPEQU_REGISTRY_COUNT, ncol = n_l, byrow = TRUE)
    for (h in horizons) {
      for (mode in modes) {
        for (stat in statistiques) {
          colonne <- paste0("count_", h, "_", mode, "_", stat)
          brut_t <- t(matrice_brute(info, colonne))
          dispo <- couv_t & is.finite(brut_t)
          att_val <- brut_t
          att_val[!dispo] <- NA_real_
          att_stat <- matrix("not_available", nrow = AEDAR_TYPEQU_REGISTRY_COUNT, ncol = n_l)
          att_stat[dispo] <- "measured"
          rows <- groupes_hms[[paste(h, mode, stat, sep = "\r")]]
          detail <- paste0("aedar_distribution ", level, " ", mode, " h", h,
                           " ", stat)
          verifier_aedar_nombres(
            f$valeurs[rows, info$cols, drop = FALSE], att_val, sujet,
            paste0(detail, " valeurs"))
          verifier_aedar_statuts(
            f$statuts[rows, info$cols, drop = FALSE], att_stat, sujet,
            paste0(detail, " statuts"))
        }
      }
    }
  }
  invisible(TRUE)
}
