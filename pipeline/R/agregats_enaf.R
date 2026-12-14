# agregats_enaf -----------------------------------------------------------------
# La couche 1b de la consommation d'ENAF (issue #1424 S7 P5 — ex-agreger_
# territoires_milieux scindé par contenu, design §2.4 M6 famille couverte) :
# la table territoriale des consommations CONSOENAF dont les builders
# `ressource_conso_enaf_annuel` / `ressource_part_surface_consoenaf`
# tranchent les Cellules — une ligne par territoire du squelette canonique
# fourni + les colonnes de consommation (annuels et totaux de période, déjà
# en hectares), la surface communale surfcom2025 (m², jamais convertie ici)
# et la consommation de la fenêtre du bracket (`conso_fenetre`).
# Fonction PURE : donnees (le brut `brut_enaf`, consoenaf.R), bracket
# (le brut `brut_population_bracket`, population_bracket.R) et squelette
# entrent en ARGUMENTS — jamais un chemin de cache lu ici. Le bracket n'est
# consommé que pour ses MILLESIMES (la fenêtre de `conso_fenetre`) : les
# populations ne traversent pas cet agrégat (elles vivent dans
# agregats_artificialisation.R, où `artif_par_habitant` les lit).
#
# LA COUVERTURE DE LA SOURCE (décision owner A, #1362 — une seule
# implémentation, ici, jamais par builder) : le `sum` d'ADR-0054 se lit
# « somme des communes membres COUVERTES par la source » pour les mesures
# de consommation Cerema (annuels, totaux de période, naf21art25,
# surfcom2025, conso_fenetre) :
#   - une commune HORS couverture (`consoenaf_couvert` FALSE — absente du
#     fichier) est EXCLUE de la somme : ni comptée 0, ni un poison. Le
#     total publié est la somme des communes couvertes, `measured` pour
#     ce qu'il couvre (aucun statut « partiel » — forme-commune.md) ;
#   - une commune COUVERTE à valeur NA (inconnue DANS la source) rend
#     toujours le total de son niveau NA (économie Q-E3 : aucune somme
#     partielle sur des valeurs manquantes de la source couverte).
# Un niveau sans AUCUNE commune couverte porte NA sur ces colonnes
# (la somme d'un ensemble vide couvert n'est pas 0). Colonne
# `consoenaf_couvert` absente (tables anciennes ou fabriquées à la main) :
# toutes les communes sont tenues pour couvertes — le comportement
# historique.
#
# LA FENÊTRE DU BRACKET : `conso_fenetre` re-somme les annuels totaux
# naf{AA}art{AA+1} dont l'année tombe dans [millesime_debut, millesime_fin)
# du bracket (les deux millésimes RP les plus récents de la série — jamais
# codés en dur), une valeur NA rendant le total NA (un total incomplet
# n'est jamais publié comme complet) ; une fenêtre sans annuel mesure ZERO
# consommation pour une commune couverte — jamais un 0 inventé pour une
# commune hors couverture, qui garde NA. C'est l'ancien calcul de
# l'assembleur du bundle, déplacé ici : sur les entrées du pipeline réel
# (le brut produit les annuels, le bracket les millésimes) les valeurs sont
# identiques à l'ancien — la dérivation est prouvée par fixture avant la
# suppression du bundle (test transitoire de la tranche P5, puis épinglée
# en permanent par test-agregats-enaf.R).
# Les deux MILLÉSIMES de la fenêtre sont des constantes du run : la table
# des territoires les porte (première valeur non manquante des communes
# jointes au bracket, comme l'ancien agreger), sans les sommer.

# sommer_niveaux_territoires -----------------------------------------------------
# La somme par niveau de territoire des colonnes nommées des lignes
# COMMUNES d'une table (code/departement/epci) : les lignes elles-mêmes,
# puis les groupes epci, departement, et la région « 53 » — l'ancien inner
# sommer_niveaux d'agreger_territoires_milieux, extrait verbatim. PARTAGÉE
# par les deux agrégats ex-milieux (#1424 S7 P5) : une seule implémentation
# de la somme par niveau, consommée par agregats_enaf.R (famille couverte)
# et agregats_artificialisation.R (populations + états, tous membres).
sommer_niveaux_territoires <- function(df, colonnes) {
  sommer <- function(df, colonnes, par = NULL) {
    if (!is.null(par)) df <- dplyr::group_by(df, .data[[par]])
    df %>%
      dplyr::summarise(dplyr::across(dplyr::all_of(colonnes), sum),
                       .groups = "drop")
  }
  dplyr::bind_rows(
    df[c("code", colonnes)],
    sommer(df, colonnes, "epci") %>% dplyr::rename(code = epci),
    sommer(df, colonnes, "departement") %>%
      dplyr::rename(code = departement),
    sommer(df, colonnes) %>% dplyr::mutate(code = "53")
  )
}

# constante_millesime_fenetre ----------------------------------------------------
# La constante du run d'un millésime de la fenêtre : la première valeur non
# manquante des communes (la même paire partout) — l'ancien calcul de
# agreger_territoires_milieux, une seule implémentation partagée par les
# deux agrégats ex-milieux.
constante_millesime_fenetre <- function(valeurs) {
  stats::na.omit(unique(valeurs))[1]
}

# ajouter_conso_fenetre ----------------------------------------------------------
# La consommation de la fenêtre du bracket sur les lignes COMMUNES du brut :
# les annuels totaux de la fenêtre re-sommés par ligne (NA propagé,
# na.rm = FALSE), ou 0 pour une commune couverte quand la fenêtre ne porte
# aucun annuel — jamais un 0 inventé pour une commune hors couverture
# (`consoenaf_couvert` FALSE garde NA, comme la jointure à gauche de
# l'ancien assembleur). Colonne `consoenaf_couvert` absente : toutes
# couvertes (le comportement historique de l'agrégation).
ajouter_conso_fenetre <- function(communes, millesime_debut, millesime_fin) {
  annuelles <- conso_annuelles_fenetre(
    conso_en_m2(names(communes)), millesime_debut, millesime_fin)
  if (length(annuelles) > 0) {
    communes$conso_fenetre <- rowSums(communes[annuelles], na.rm = FALSE)
  } else {
    couvert <- if ("consoenaf_couvert" %in% names(communes)) {
      communes$consoenaf_couvert %in% TRUE
    } else {
      rep(TRUE, nrow(communes))
    }
    communes$conso_fenetre <- ifelse(couvert, 0, NA_real_)
  }
  communes
}

# construire_agregats_enaf -------------------------------------------------------
# Une ligne par territoire du squelette canonique fourni + les mesures de
# consommation sommées sur les communes COUVERTES (voir l'en-tête).
# Fonction PURE : donnees (brut_consoenaf), bracket (brut_population_bracket,
# pour ses millésimes seulement) et squelette sont des arguments.
construire_agregats_enaf <- function(donnees, bracket, squelette) {
  manquer <- function(champ, detail) {
    stop("construire_agregats_enaf : ", champ, " — ", detail, ".",
         call. = FALSE)
  }
  absentes <- setdiff(c("code", "departement", "epci", "surfcom2025"),
                      names(donnees))
  if (length(absentes)) {
    manquer("donnees", paste0("colonne(s) absente(s) : ",
                              paste(absentes, collapse = ", ")))
  }
  absentes_bracket <- setdiff(c("code", "millesime_debut", "millesime_fin"),
                              names(bracket))
  if (length(absentes_bracket)) {
    manquer("bracket", paste0("colonne(s) absente(s) : ",
                              paste(absentes_bracket, collapse = ", ")))
  }
  if (!"code" %in% names(squelette)) {
    manquer("squelette", "colonne(s) absente(s) : code")
  }

  base <- donnees %>%
    dplyr::mutate(dplyr::across(c(departement, epci), as.character))
  colonnes_conso <- conso_en_m2(names(base))

  # les millésimes de la fenêtre : jointure À GAUCHE du bracket sur les
  # communes de la base (une commune absente de la série garde NA, comme
  # l'ancien assembleur) — les constantes du run en sortent inchangées.
  avec_millesimes <- dplyr::left_join(
    base["code"],
    bracket[c("code", "millesime_debut", "millesime_fin")],
    by = "code")
  millesime_debut <- constante_millesime_fenetre(avec_millesimes$millesime_debut)
  millesime_fin <- constante_millesime_fenetre(avec_millesimes$millesime_fin)
  # Refus nommé (revue #1444 S1) : un bracket sans aucun code commun avec
  # les communes du brut ne porte aucun millésime apparié — la fenêtre ne
  # peut pas être dérivée (l'ancien code prenait les constantes de la
  # série brute ; sur un bracket réel — France entière — le recouvrement
  # est total par construction, ce refus ne vise que les entrées disjointes).
  if (is.na(millesime_debut) || is.na(millesime_fin)) {
    manquer("bracket", paste0(
      "aucun millésime du bracket sur les communes du brut ",
      "(aucun code commun avec la série historique) — la fenêtre du ",
      "bracket ne peut pas être dérivée"))
  }

  # la consommation de la fenêtre, dérivée des annuels du brut sur les
  # millésimes du bracket (l'ancien calcul de l'assembleur, ici).
  base <- ajouter_conso_fenetre(base, millesime_debut, millesime_fin)

  colonnes_couvertes <- c(colonnes_conso, "surfcom2025", "conso_fenetre")
  couvert <- if ("consoenaf_couvert" %in% names(base)) {
    base$consoenaf_couvert %in% TRUE
  } else {
    rep(TRUE, nrow(base))
  }
  base_couverte <- base[couvert, , drop = FALSE]

  if (nrow(base_couverte) > 0L) {
    # un niveau sans commune couverte n'a pas de ligne ici -> NA joint —
    # jamais le 0 d'une somme vide
    mesures <- sommer_niveaux_territoires(base_couverte, colonnes_couvertes)
  } else {
    mesures <- data.frame(code = character(0), stringsAsFactors = FALSE)
    for (colonne in colonnes_couvertes) {
      mesures[[colonne]] <- rep(NA_real_, nrow(mesures))
    }
  }
  mesures <- mesures[c("code", colonnes_couvertes)]

  territoires <- dplyr::left_join(squelette, mesures, by = "code")
  territoires$millesime_debut <- millesime_debut
  territoires$millesime_fin <- millesime_fin

  territoires
}
