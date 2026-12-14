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

# verifier_raccordement_reel ----------------------------------------------------
# Verrou du RACCORDEMENT : l'enveloppe VERSIONNÉE publiée (le chemin de
# l'épingle rendu par la cible raccordement_mobilite, passé en argument) est
# relue et vérifiée SANS JAMAIS re-router — le corpus GTFS national épinglé
# est la seule matière. Depuis #728 le raccordement publié est le modèle
# sortant « arrêt à arrêt » (source raccordement_gtfs_national), pas l'ancien
# artefact mairie-à-mairie : le verrou consacre le MÊME lecteur canonique que
# la publication (lire_artefact_raccordement_national, mobilite.R) —
# jamais l'ancien lire_raccordement, dont le répertoire analytique n'est plus
# produit par le graphe depuis #728 (#1070). Ce que le verrou asserte sur les
# sorties PUBLIÉES :
#   - la COUVERTURE : 1 202 communes évaluées, 664 origines éligibles routées,
#     538 zéros structurels complets, une courbe de 73 points par commune ;
#   - LES DOMAINES de valeur : parts dans [0, 1], courbes monotones sur la
#     grille déclarée, zéros structurels portant leur motif source ;
#   - LES ESTAMPILLES : les octets de l'épingle sont vérifiés par le lecteur
#     canonique (une enveloppe altérée échoue AVANT toute assertion) ; le
#     Parquet Mobilité publié porte les trois clés avec la source versionnée
#     et ses dates ;
#   - LES ANCRES du modèle sortant GTFS (qui REMPLACENT les ancres
#     mairie-à-mairie retirées) : plusieurs communes couvrant l'étendue des
#     parts @90, la médiane et des points de courbe — un calcul qui déraille
#     est refusé ICI.
#
# VALEURS DORÉES DU MODÈLE PUBLIÉ (arrêt-à-arrêt GTFS, grille de 73 points).
# Dérivées de l'artefact épinglé puis figées ici comme littéraux : couverture
# aux quatre niveaux pour les trois clés, et ancres indépendantes. Elles sont
# re-vérifiées hors données réelles par test-raccordement-national.R, donc
# un changement de l'artefact épinglé ne peut pas les faire glisser en silence.
COUVERTURE_DOREE_RACCORDEMENT <- list(
  raccordement_tc = c(communes = 1202L, epcis = 61L,
                      departements = 4L, region = 1L),
  raccordement_courbe = c(communes = 87746L, epcis = 4453L,
                          departements = 292L, region = 73L),
  raccordement_reference = c(communes = 0L, epcis = 0L,
                             departements = 0L, region = 73L)
)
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

verifier_raccordement_reel <- function(artefact, payload) {
  # le lecteur normalise lui-même répertoire/fichier à la frontière (#1070)
  enveloppe <- lire_artefact_raccordement_national(
    chemin_enveloppe = artefact)
  calcul <- enveloppe$calculation

  # la COUVERTURE du calcul canonique : toute commune évaluée, les origines
  # éligibles routées et les zéros structurels complets (jamais un NA ni un
  # choix silencieux — c'est le contrat du lecteur épinglé).
  n_assessees <- RECETTE_RACCORDEMENT_NATIONAL$assessed_commune_count
  n_eligibles <- RECETTE_RACCORDEMENT_NATIONAL$eligible_origin_count
  verifier_egale(nrow(calcul$commune_scalars), n_assessees,
                  "raccordement — les 1202 communes évaluées")
  verifier_egale(sum(calcul$commune_scalars$origin_search_completed), n_eligibles,
                  "raccordement — les 664 origines éligibles routées")
  verifier_egale(sum(!calcul$commune_scalars$origin_search_completed),
                 n_assessees - n_eligibles,
                 "raccordement — les zéros structurels complets")
  verifier_vrai(all(calcul$commune_scalars$curve_status %in%
                      c("routed_complete", "structural_model_zero_complete")),
                 "raccordement", "un statut de courbe inattendu")
  zeros <- calcul$commune_scalars[
    !calcul$commune_scalars$origin_search_completed, , drop = FALSE]
  verifier_vrai(all(zeros$structural_zero_reason %in% c(
                      "no_modeled_endpoint_stops",
                      "endpoint_stops_but_no_permitted_first_boarding")),
                 "raccordement", "un zéro structurel sans motif source")

  # la GRILLE PUBLIÉE : 73 points, la grille déclarée de la recette, et des
  # parts bornées et monotones pour chaque commune évaluée.
  grille <- RECETTE_RACCORDEMENT_NATIONAL$grille_publication_min
  verifier_egale(as.integer(sub("^t", "", grille_raccordement_national())), grille,
                  "raccordement — la grille publiée")
  verifier_egale(nrow(calcul$commune_curves), n_assessees * length(grille),
                  "raccordement — une courbe de 73 points par commune")
  verifier_vrai(all(is.finite(calcul$commune_curves$share) &
                      calcul$commune_curves$share >= 0 &
                      calcul$commune_curves$share <= 1),
                 "raccordement", "une part de courbe hors [0, 1]")
  par_commune <- split(calcul$commune_curves$share, calcul$commune_curves$code)
  verifier_vrai(all(vapply(par_commune, function(x) all(diff(x) >= -1e-12),
                           logical(1))),
                 "raccordement", "une courbe communale non monotone")

  # NOUVEAUX VERROUS DU MODÈLE SORTANT GTFS (#728) — ils REMPLACENT les ancres
  # mairie-à-mairie retirées (Rennes/Lamballe/médiane du run #485), qui ne
  # décrivent plus le modèle publié. Plusieurs communes couvrant l'étendue des
  # parts @90 (zéro structurel, bas, médiane des routées, haut, maximum) PLUS la
  # médiane sur toutes les communes évaluées, pinées comme littéraux. Les points
  # MULTIPLES de courbe détectent une cassure ailleurs qu'à t90 — un seul point
  # ne suffirait pas à prouver que la courbe est intacte.
  part_de <- function(code, minute) {
    calcul$commune_curves$share[
      calcul$commune_curves$code == code &
        calcul$commune_curves$minute == minute]
  }
  for (code in names(ANCRE_DOREE_90)) {
    verifier_egale(part_de(code, 90L), ANCRE_DOREE_90[[code]],
                   paste0("raccordement — ancre GTFS @90 (", code, ")"),
                   tolerance = 1e-6)
  }
  # la médiane porte sur TOUTES les communes évaluées, zéros structurels inclus
  verifier_egale(median(calcul$commune_scalars$share_90), ANCRE_DOREE_MEDIANE_90,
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

  # Le calcul ci-dessus n'est pas encore la preuve de publication : le verrou
  # lit aussi le Parquet Mobilité conservé (#619), passé par une cible format
  # = "file". Les projections numériques JSON ont été retirées.
  verifier_vrai(file.exists(payload),
                 "raccordement — payload publié",
                 paste("le Parquet Mobilité est absent :", payload))
  publie <- nanoparquet::read_parquet(payload)
  verifier_vrai(is.data.frame(publie) && all(c("theme", "key", "type", "detail",
                                               "vintage_source", "vintage_version",
                                               "vintage_date_reference",
                                               "vintage_date_publication") %in% names(publie)),
                  "raccordement — payload publié",
                  "le Parquet ne porte pas les colonnes de faits et d'estampille")
  cles <- c("raccordement_tc", "raccordement_courbe", "raccordement_reference")
  raccordement <- publie[publie$theme == "mobilite" & publie$key %in% cles,
                         , drop = FALSE]
  verifier_egale(sort(unique(raccordement$key)), sort(cles),
                  "raccordement — les trois clés publiées")

  # VALEURS DORÉES DU MODÈLE PUBLIÉ (arrêt-à-arrêt GTFS, grille de 73 points) :
  # dérivées de l'artefact épinglé puis figées ici à quatre niveaux pour les
  # trois clés (commune / epci / departement / region). Une couverture qui
  # bouge — territoires manqués ou lignes dupliquées — échoue bruyamment.
  couverture <- function(cle) {
    lignes <- raccordement[raccordement$key == cle, , drop = FALSE]
    c(communes = sum(lignes$type == "commune"),
      epcis = sum(lignes$type == "epci"),
      departements = sum(lignes$type == "departement"),
      region = sum(lignes$type == "region"))
  }
  for (cle in names(COUVERTURE_DOREE_RACCORDEMENT)) {
    verifier_egale(unname(couverture(cle)),
                   unname(COUVERTURE_DOREE_RACCORDEMENT[[cle]]),
                   paste0("raccordement — couverture dorée (", cle, ")"))
  }

  # les estampilles viennent du vintage DÉCLARÉ du raccordement national —
  # jamais de la matrice temps mairie historique (le payload 2026 dit
  # raccordement_gtfs_national, comme le calcul ci-dessus).
  vintages <- vintages_mobilite()
  # L'ID canonique est ÉPINGLÉ ici, pas lu depuis ce que le publisher a écrit :
  # le contrat doit porter les identifiants attendus du modèle publié, sinon la
  # jointure d'estampilles pourrait passer avec n'importe quelle source.
  ids_canoniques <- "raccordement_gtfs_national"
  ids_du_contrat <- unique(as.character(indicateurs_mobilite()$source_reference[
    indicateurs_mobilite()$key %in% cles]))
  verifier_egale(sort(ids_du_contrat), sort(ids_canoniques),
                  "raccordement — les ids de vintage canoniques du contrat")
  verifier_vrai(all(ids_canoniques %in% as.character(vintages$id)),
                 "raccordement", "l'id de vintage canonique est absent du thème")
  vintage <- vintages[as.character(vintages$id) == ids_canoniques,
                      , drop = FALSE]
  verifier_egale(nrow(vintage), 1L,
                  "raccordement — le vintage national est déclaré")
  for (cle in cles) {
    lignes <- raccordement[raccordement$key == cle, , drop = FALSE]
    verifier_vrai(
      all(!is.na(lignes$vintage_source) &
          lignes$vintage_source == vintage$source[[1L]] &
          lignes$vintage_version == vintage$version[[1L]] &
          lignes$vintage_date_reference == vintage$date_reference[[1L]] &
          lignes$vintage_date_publication == vintage$date_publication[[1L]]),
      paste0("raccordement — estampilles du payload publié (", cle, ")"),
      "source, version et dates du vintage national absentes ou divergentes"
    )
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

# verifier_ravitaillement_mobilite ----------------------------------------------
# Le verrou des densités de ravitaillement (issue #953), isolé pour être testé
# sur son SEAM DE VÉRIFICATION avec des entrées synthétiques mélangées : les
# comptes et les ratios sont ALIGNÉS PAR CLÉ DE TERRITOIRE (jamais par
# recyclage positionnel d'un vecteur de codes) et la preuve comptable manquante
# est une erreur nommée, jamais un NA silencieux.
#   - le compte régional B316 est la somme des parties communales du
#     référentiel ; une observation BPE absente propage l'indisponibilité ;
#   - une commune couverte dont la BPE observe zéro station publie un zéro
#     (compte ET taux), jamais un NA ;
#   - un ratio EV/fuel publié exige ses deux comptes et un dénominateur > 0,
#     et recompose exactement le compte de bornes du territoire.
verifier_ravitaillement_mobilite <- function(offre, donnees, base, analytiques) {
  valeurs_scalaires <- function(code, key) {
    lignes <- offre[offre$key == key & is.na(offre$detail),
                    c("code", "value"), drop = FALSE]
    lignes$value[match(as.character(code), as.character(lignes$code))]
  }

  ref_communes <- sort(unique(as.character(base$CODGEO)))
  bpe <- donnees$stations_service
  if (!all(c("commune", "fuel") %in% names(bpe))) {
    stop("Verrou à données réelles cassé - Mobilité e2e : la table BPE ",
         "normalisée doit porter commune et fuel.", call. = FALSE)
  }
  bpe <- bpe[as.character(bpe$commune) %in% ref_communes,
             c("commune", "fuel"), drop = FALSE]
  obs <- tibble::tibble(commune = ref_communes) %>%
    dplyr::left_join(bpe, by = "commune")
  population <- analytiques$stationnement_velo_communes$population

  if (!anyNA(obs$fuel)) {
    verifier_egale(valeurs_scalaires("53", "stations_service"),
                   sum(obs$fuel),
                   "Mobilité e2e — les stations-service de la région")
    verifier_egale(
      round(valeurs_scalaires("53", "stations_service_1000"), 6),
      round(sum(obs$fuel) / sum(population) * 1000, 6),
      "Mobilité e2e — les stations-service / 1 000 hab. de la région")
  } else {
    # une observation absente propage l'indisponibilité — jamais un compte
    # régional amputé en silence, jamais un zéro inventé
    verifier_vrai(is.na(valeurs_scalaires("53", "stations_service")),
                  "Mobilité e2e",
                  "un compte régional de stations-service malgré une BPE incomplète")
    verifier_vrai(is.na(valeurs_scalaires("53", "stations_service_1000")),
                  "Mobilité e2e",
                  "un taux régional de stations-service malgré une BPE incomplète")
  }
  verifier_egale(
    round(valeurs_scalaires("53", "bornes_recharge_1000"), 6),
    round(valeurs_scalaires("53", "bornes_recharge") /
            sum(population) * 1000, 6),
    "Mobilité e2e — les bornes / 1 000 hab. de la région")

  # une observation BPE à zéro est un FAIT : le compte et son taux sont publiés
  # à zéro, jamais convertis en indisponibilité
  zeros <- as.character(obs$commune[!is.na(obs$fuel) & obs$fuel == 0])
  if (length(zeros) > 0L) {
    comptes <- valeurs_scalaires(zeros, "stations_service")
    taux <- valeurs_scalaires(zeros, "stations_service_1000")
    verifier_vrai(length(comptes) == length(zeros) &&
                    all(!is.na(comptes) & comptes == 0),
                  "Mobilité e2e",
                  "une commune couverte avec zéro station n'a pas son compte zéro")
    verifier_vrai(length(taux) == length(zeros) &&
                    all(!is.na(taux) & taux == 0),
                  "Mobilité e2e",
                  "une commune couverte avec zéro station n'a pas son taux zéro")
  }

  # la paire de ravitaillement : jointure PAR CODE (jamais une égalité
  # vectorielle recyclée), la preuve comptable manquante est explicite
  cles <- c("bornes_recharge", "stations_service",
            "bornes_ev_par_station_service")
  preuves <- offre[offre$key %in% cles & is.na(offre$detail) &
                     !is.na(offre$code), c("code", "key", "value"), drop = FALSE]
  preuves <- preuves[!duplicated(preuves[c("code", "key")]), , drop = FALSE]
  large <- tidyr::pivot_wider(preuves, names_from = "key", values_from = "value")
  for (colonne in cles) {
    if (!colonne %in% names(large)) large[[colonne]] <- NA_real_
  }
  avec_ratio <- large[!is.na(large$bornes_ev_par_station_service), , drop = FALSE]
  if (nrow(avec_ratio) > 0L) {
    verifier_vrai(all(!is.na(avec_ratio$bornes_recharge) &
                        !is.na(avec_ratio$stations_service)),
                  "Mobilité e2e",
                  "une preuve comptable manque pour un ratio EV/fuel publié")
    verifier_vrai(all(avec_ratio$stations_service > 0),
                  "Mobilité e2e",
                  "un ratio EV/fuel publié sans station-service")
    verifier_vrai(
      all(abs(avec_ratio$bornes_recharge -
                avec_ratio$bornes_ev_par_station_service *
                  avec_ratio$stations_service) < 1e-8),
      "Mobilité e2e",
      "le ratio EV/fuel ne recompose pas ses deux comptes")
  }
  invisible(TRUE)
}

# verifier_mobilite_e2e_reel ----------------------------------------------------
# Verrou des blocs convertis de test-analytics-mobilite-e2e.R : le chaînon
# retenu (#1048) sur les sources réelles — l'étage demande/réseaux, le
# sous-bloc « L'offre de mobilité alternative » (issue #140), la figure
# « L'offre cyclable » (issue #231) et le raccordement. Le snapshot porté,
# la couche bâtiments et les Stories ont été retirés. Les verrous de VALEUR
# d'Offre TC sont re-dérivés au republish (slice 4). `donnees` est le BRUT du
# thème (construire_donnees_mobilite — le spine d'adresses et les sources du
# sous-bloc normalisées y sont) ; `base_epci` est le chemin du référentiel
# extrait ; les artefacts analytiques sont écrits dans un répertoire
# TEMPORAIRE (jamais la sortie analytique du run — pas de course avec
# publie_mobilite) ; `raccordement` est le chemin de l'épingle versionnée
# rendu par la cible du graphe, jamais un re-routage lancé par le verrou.
#
# Ce que le verrou garde (2026-12-13, décision owner) : les assertions
# ANALYTIQUES sur les artefacts du chaînon — forme et totaux B316 de la
# table normalisée, parts voitures et longueurs de réseaux par territoire,
# offre (TC, bornes, stationnement, densité de cyclable) et ses ratios aux
# quatre niveaux, ravitaillement, géométrie cyclable et couche communale.
# Ce qui est parti : la dernière partie, qui construisait le payload v1
# Mobilité (`reference_territoires_canonique_du_cache(cache)` ->
# `construire_payload_mobilite(...)`) et assertait sur `payload$indicateurs`
# (clé B316 du payload, parts voitures du payload, rangs-en-contexte).
# Depuis #1399 la référence canonique porte des lignes bv/uu dont les codes
# égalent des codes commune, et le validateur v1 — qui clef par code seul —
# les refuse en double ; aucune cible ne construit ni ne publie le payload
# v1, et #1363 le retire. L'argument `cache` ne servait qu'à lire cette
# référence : il disparaît avec elle (et la sentinelle « cache » du
# registre avec lui — plus aucun verrou ne l'utilise).
verifier_mobilite_e2e_reel <- function(donnees, base_epci, raccordement) {
  # BPE25 is an equipment-row source, normalized to one aggregate count per
  # commune.  Keep this at the real-data seam: a successful run must prove that
  # the B316 source was actually carried into the normalized theme input.
  stations <- donnees$stations_service
  verifier_egale(names(stations), c("commune", "fuel"),
                 "Mobilité e2e — la forme normalisée de BPE B316")
  verifier_egale(nrow(stations), 1202L,
                 "Mobilité e2e — les communes couvertes par BPE")
  verifier_egale(sum(stations$fuel > 0), 349L,
                 "Mobilité e2e — les communes avec B316")
  verifier_egale(dplyr::n_distinct(stations$commune), 1202L,
                 "Mobilité e2e — les communes BPE distinctes")
  verifier_egale(sum(stations$fuel), 567L,
                 "Mobilité e2e — le total des équipements B316")
  verifier_vrai(all(!is.na(stations$commune) & !is.na(stations$fuel) &
                      stations$fuel >= 0),
                "Mobilité e2e", "une valeur B316 normalisée invalide")

  base <- lire_epci(base_epci)
  sortie_analytiques <- tempfile("verif-mobilite-")
  dir.create(sortie_analytiques)
  analytiques <- construire_analytiques_mobilite(donnees, base,
                                                 sortie = sortie_analytiques)
  # Le verrou lit LA MÊME épingle canonique que la publication (mobilite.R
  # : analytiques$raccordement <- lire_artefact_raccordement_national()) ; le
  # lecteur normalise le chemin rendu par la cible à la frontière (#1070),
  # jamais l'ancien artefact mairie ni son répertoire analytique disparu.
  analytiques$raccordement <- lire_artefact_raccordement_national(
    chemin_enveloppe = raccordement)

  # l'étage demande/réseaux (issue #139) : les parts voitures/ménage et les
  # longueurs/densités des réseaux aux comptes verrouillés. Depuis l'issue
  # #368, la demande publie les TROIS parties réelles (0 / 1 / 2+ — la
  # catégorie du milieu C1 est dans le cube RP et manquait au payload) : les
  # parts somment à 1 par territoire.
  vt <- analytiques$voitures_territoires
  verifier_egale(nrow(analytiques$voitures_communes), 1202L,
                 "Mobilité e2e — les voitures par commune")
  verifier_egale(nrow(vt), 3804L, "Mobilité e2e — les voitures par territoire (3 parts)")
  verifier_egale(sort(unique(vt$detail)),
                 c("deux_plus", "sans_voiture", "une_voiture"),
                 "Mobilité e2e — les trois parts voitures (0 / 1 / 2+, #368)")
  lire_vt <- function(code, detail) vt$value[vt$code == code & vt$detail == detail]
  verifier_egale(round(lire_vt("53", "sans_voiture"), 6), 0.118268,
                 "Mobilité e2e — la région sans voiture")
  verifier_egale(round(lire_vt("53", "une_voiture"), 6), 0.479502,
                 "Mobilité e2e — la région à 1 voiture")
  verifier_egale(round(lire_vt("53", "deux_plus"), 6), 0.402230,
                 "Mobilité e2e — la région à 2+ voitures")
  verifier_egale(round(lire_vt("35238", "sans_voiture"), 6), 0.319333,
                 "Mobilité e2e — Rennes sans voiture")
  verifier_egale(round(lire_vt("29083", "sans_voiture"), 6), 0.603082,
                 "Mobilité e2e — l'île de Sein sans voiture")
  verifier_vrai(all(!is.na(vt$value) & vt$value >= 0 & vt$value <= 1),
                "Mobilité e2e", "une part voitures/ménage hors [0, 1]")
  # les trois parts somment à 1 sur chaque territoire (la dimension CARS du
  # cube partitionne les ménages — tolérance 1e-6, l'arrondi flottant du cube)
  parts_par_code <- stats::aggregate(value ~ code, vt, sum)
  verifier_vrai(all(abs(parts_par_code$value - 1) < 1e-6),
                "Mobilité e2e", "les trois parts voitures ne somment pas à 1")

  rt <- analytiques$reseaux_territoires
  verifier_egale(nrow(analytiques$reseaux_communes), 1202L,
                 "Mobilité e2e — les réseaux par commune")
   verifier_egale(nrow(rt), 3804L, "Mobilité e2e — les réseaux par territoire")
  lire_rt <- function(code, detail) rt$value[rt$code == code & rt$detail == detail]
    # Verrous de VALEUR des couches dérivées de l'extrait OSM `latest` (les
    # modes t/c) : relatifs à l'ÉPOQUE du cache (issue #380) et au contrat
    # canonique des réseaux vraisemblablement accessibles (ADR-0029) —
    # re-baselinés à la précision naturelle (longueurs au 3ᵉ — le 6ᵉ chahute
    # entre extraits re-téléchargés) ; les modes b (Geovelo épinglé) restent
    # FORTS
    # Issue #1105 : re-dérivés UNE FOIS le 2026-11-22 sur le cache reconstruit
    # après la perte du disque (extrait OSM du 2026-11-16, communes_limites du
    # 2026-11-18). Sans valeur forensique : les octets des anciennes valeurs
    # sont perdus, aucune empreinte ne permet d'attribuer l'écart. Les dérives
    # suivantes sont attribuées par sources.lock.json (ADR-0048).
   verifier_egale(round(lire_rt("53", "c_longueur"), 3), 93739.119,
                  "Mobilité e2e — les routes de la région")
   verifier_egale(round(lire_rt("53", "t_longueur"), 3), 46851.523,
                  "Mobilité e2e — les trottoirs de la région")
  verifier_egale(round(lire_rt("53", "b_longueur"), 3), 4913.233,
                 "Mobilité e2e — le réseau cyclable de la région (mode b)")
  verifier_egale(lire_rt("29083", "b_longueur"), 0,
                 "Mobilité e2e — l'île de Sein sans réseau cyclable")
   verifier_vrai(all(!is.na(rt$value) & rt$value >= 0),
                 "Mobilité e2e", "une longueur de réseau négative")

  # le sous-bloc « L'offre de mobilité alternative » (issue #140) : les
  # sources normalisées du BRUT et les artefacts du chaînon aux comptes
  # verrouillés. Korrigo (GTFS) et bornes (IRVE) sont des sources VIVANTES
  # (flux vivants) : leurs comptes sont relatifs à l'époque du cache (issue
  # #380) — re-baselinés une fois le 2026-11-22 (#1105) sur le cache
  # reconstruit après la perte du disque : 29 982 arrêts (Korrigo du
  # 2026-11-18), 7 805 points / 1 736 stations / 692 communes (bornes, date_maj
  # 2026-11-11). Sans valeur forensique ; les dérives suivantes sont attribuées
  # par sources.lock.json (ADR-0048).
  verifier_egale(nrow(donnees$korrigo), 29982L,
                 "Mobilité e2e — les arrêts GTFS korrigo")
  verifier_egale(nrow(donnees$bornes_recharges), 7805L,
                 "Mobilité e2e — les points de charge")
  verifier_egale(nrow(donnees$stationnement_velo), 4808L,
                 "Mobilité e2e — le hub stationnement vélo")
  verifier_egale(nrow(analytiques$offre_tc_communes), 1200L,
                 "Mobilité e2e — l'offre TC par commune")
  verifier_egale(nrow(analytiques$bornes_communes), 692L,
                 "Mobilité e2e — les bornes par commune")
  verifier_egale(nrow(analytiques$stationnement_velo_communes), 1202L,
                 "Mobilité e2e — le stationnement vélo par commune")
  verifier_egale(nrow(analytiques$offre_cyclable_communes), 1202L,
                 "Mobilité e2e — l'offre cyclable par commune")
  # 10 142 lignes avant #369 + trois familles complètes ajoutées par #369
  # (1 268 territoires chacune) = 13 946 lignes, + les trois densités de
  # ravitaillement de #953 (une ligne par territoire et par clé).
  n_territoires_offre <- length(unique(analytiques$offre_territoires$code))
  verifier_egale(nrow(analytiques$offre_territoires),
                 13946L + 3L * n_territoires_offre,
                 "Mobilité e2e — l'offre par territoire")

  offre <- analytiques$offre_territoires
  # Alignement PAR CLÉ : un vecteur de codes ne se compare jamais positionnellement
  # à offre$code (le recyclage produirait des sous-ensembles faux et de
  # longueurs décalées). `match` lit le fait du code demandé.
  lire_offre <- function(code, key, detail = NA) {
    lignes <- offre[offre$key == key &
                      (if (is.na(detail)) is.na(offre$detail)
                       else offre$detail %in% detail),
                    c("code", "value"), drop = FALSE]
    lignes$value[match(as.character(code), as.character(lignes$code))]
  }
  ratio <- offre[offre$key == "bornes_ev_par_station_service", ]
  n_epci <- length(unique(base$EPCI[!is.na(base$EPCI)]))
  n_dep <- length(unique(base$DEP[!is.na(base$DEP)]))
  verifier_egale(nrow(ratio), nrow(base) + n_epci + n_dep + 1L,
                 "Mobilité e2e — le ratio B316 aux quatre niveaux")
  verifier_vrai(all(c("35238", "242900314", "35", "53") %in% ratio$code),
                "Mobilité e2e", "le ratio B316 n'atteint pas tous les niveaux")
  verifier_vrai(is.na(lire_offre("29083", "bornes_ev_par_station_service")),
                "Mobilité e2e",
                "un ratio EV/fuel publié sans station-service (dénominateur nul)")

  # Offre TC (#1048) — verrous STRUCTURELS. Le dénominateur est le nombre
  # d'adresses résidentielles du spine AEDAR. Les verrous de VALEUR exacts
  # (Rennes 0,9957 · région 0,5731 · Brest 0,9412 · Finistère 0,6761) reviennent
  # en slice 4, quand `data/raw` permet de les re-dériver sur le nouveau
  # dénominateur : ne pas les réécrire à la main ici.
  tc_communes <- analytiques$offre_tc_communes
  verifier_egale(nrow(tc_communes), 1200L,
                 "Mobilité e2e — les 1 200 communes de l'offre TC par adresse")
  verifier_egale(sum(!is.na(tc_communes$part_proche)), 1200L,
                 "Mobilité e2e — aucune part d'offre TC manquante par commune")
  verifier_vrai(all(tc_communes$n_adresses > 0L), "Mobilité e2e",
                "un dénominateur d'adresses résidentielles non positif")
  tc_valeurs <- offre$value[offre$key == "offre_tc"]
  # Issue #1105 : les communes portées sont celles du spine d'adresses (1 200 ;
  # Île-de-Sein 29083 et Île-Molène 29084 n'ont aucune adresse résidentielle),
  # pas toute la base (1 202) — le compte suit la table communale verrouillée
  # ci-dessus, jamais nrow(base). Jamais atteint avant #1105 : le verrou des
  # routes s'arrêtait avant.
  verifier_egale(length(tc_valeurs), nrow(tc_communes) + n_epci + n_dep + 1L,
                 "Mobilité e2e — l'offre TC aux quatre niveaux")
  verifier_vrai(all(!is.na(tc_valeurs)), "Mobilité e2e",
                "une part d'offre TC absente du payload")
  verifier_vrai(all(tc_valeurs >= 0 & tc_valeurs <= 1), "Mobilité e2e",
                "une part d'offre TC hors [0, 1]")

  # Les bornes (IRVE) sont une source VIVANTE (issue #380) : verrous de
  # VALEUR relatifs à l'époque du cache (comptes exacts, re-baselinés)
  verifier_egale(lire_offre("53", "bornes_recharge"), 1736L,
                 "Mobilité e2e — les bornes de la région")
  verifier_egale(lire_offre("35", "bornes_recharge"), 580L,
                 "Mobilité e2e — les bornes de l'Ille-et-Vilaine")
  # les densités de ravitaillement (issue #953) : la règle est portée par son
  # seam de vérification (testé sur des entrées synthétiques mélangées) — le
  # compte B316 somme les parties, les taux se recalculent, une observation
  # absente propage l'indisponibilité, un zéro observé reste un fait. Aucun
  # chiffre d'époque n'est recopié : le verrou porte la RÈGLE.
  verifier_ravitaillement_mobilite(offre, donnees, base, analytiques)
  # l'île de Sein est COUVERTE par la BPE avec un zéro OBSERVÉ : son compte de
  # stations reste 0 ; seul le ratio EV/fuel, au dénominateur nul, est
  # indisponible.
  verifier_egale(lire_offre("29083", "stations_service"), 0,
                 "Mobilité e2e — l'île de Sein couverte avec zéro station")
  verifier_vrai(is.na(lire_offre("29083", "bornes_ev_par_station_service")),
                "Mobilité e2e",
                "un ratio EV/fuel publié sans station-service")
  verifier_egale(round(lire_offre("53", "places_stationnement_velo_1000"), 4),
                 18.4989, "Mobilité e2e — le stationnement vélo de la région")
  verifier_egale(round(lire_offre("35238", "places_stationnement_velo_1000"), 4),
                 72.8043, "Mobilité e2e — le stationnement vélo de Rennes")
  verifier_vrai(all(!is.na(offre$value[offre$key == "offre_tc"]) &
                      offre$value[offre$key == "offre_tc"] >= 0 &
                      offre$value[offre$key == "offre_tc"] <= 1),
                "Mobilité e2e", "une part d'offre TC hors [0, 1]")

  # la figure « L'offre cyclable » (issue #231) : la longueur en GÉOMÉTRIE
  # UNIQUE (protégé + partagé = total) et les km/1 000 hab recomposés
  lire_cyclable <- function(code, detail) {
    lire_offre(code, "offre_cyclable", detail)
  }
  verifier_egale(round(lire_cyclable("53", "protege_longueur"), 3), 3290.494,
                 "Mobilité e2e — le protégé de la région")
  verifier_egale(round(lire_cyclable("53", "partage_longueur"), 3), 1622.739,
                 "Mobilité e2e — le partagé de la région")
  verifier_egale(round(lire_cyclable("53", "total_longueur"), 3), 4913.233,
                 "Mobilité e2e — le total cyclable de la région")
  verifier_egale(round(lire_cyclable("35238", "total_longueur"), 3), 263.108,
                 "Mobilité e2e — le total cyclable de Rennes")
  verifier_egale(lire_cyclable("22241", "total_longueur"), 0,
                 "Mobilité e2e — Plumieux sans aménagement (le zéro porté)")
  verifier_egale(lire_cyclable("29083", "total_longueur"), 0,
                 "Mobilité e2e — l'île de Sein sans aménagement")
  verifier_egale(round(lire_cyclable("29084", "partage_longueur"), 3), 7.239,
                 "Mobilité e2e — le partagé de l'île de Molène")
  v_cyclable <- offre$value[offre$key == "offre_cyclable"]
  verifier_vrai(all(!is.na(v_cyclable) & v_cyclable >= 0),
                "Mobilité e2e", "une longueur cyclable négative")

  # la couche communale de l'offre cyclable : UNE ligne par commune de
  # l'univers population, 437 communes à zéro (un fait, jamais une ligne
  # manquante)
  cyclable_communes <- analytiques$offre_cyclable_communes
  verifier_egale(nrow(cyclable_communes), 1202L,
                 "Mobilité e2e — l'offre cyclable par commune")
  verifier_egale(sum(cyclable_communes$total_longueur == 0), 437L,
                 "Mobilité e2e — les communes sans aménagement")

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
