# ressources_programmes ---------------------------------------------------------
# Les définitions de ressources v2 du producteur Programmes & subventions
# (#1364 PR1, ADR-0053/ADR-0054) : la couche 2 du modèle en deux couches,
# sur le modèle de ressources_habitat.R / ressources_milieux.R. La couche 1
# (sources → intermédiaire territorial large) reste dans
# theme_programmes.R (`construire_agregats_programmes` = le futur target
# `agregats_programmes`, câblé au graphe en PR2) ; cette couche tranche cet
# intermédiaire en Cellules de Forme commune — ni recalcul, ni seconde copie
# d'un fait, ni comparaison (aucun rang n'existe dans le thème, jamais). Une
# définition par ressource, nommée par son resource_id, appelée par symbole
# depuis le graphe (PR2) ; l'écriture est l'écrivain unique
# `ecrire_forme_commune()` (forme_commune.R), jamais réimplémentée ici. Le
# descripteur ne porte que des faits (unité, axes et clés, jeux de sources
# fidèles, vintages, dérivation) : ni libellé, ni direction, ni thème.
#
# Contrat d'entrée, uniforme pour les quatre builders (même forme que
# l'habitat, la démographie, l'économie et les milieux) :
#   agregats      : sortie de construire_agregats_programmes(donnees,
#                   conventions, base_epci, vintages) — une ligne par
#                   territoire non-zonage (code, type, departement, epci,
#                   mem_acv/mem_pvd/mem_crte/mem_ti/mem_ort ∈ {0,1,NA} avec
#                   NA = type non ancré, ort_signee, annee_reference,
#                   montant_annuel, une colonne € par domaine verbatim) ;
#                   réindexée ici sur l'ordre du jeu via lignes_par_cibles,
#                   jamais supposée dans cet ordre.
#   jeu_reference : list(ordre_cibles, types_cibles, reference_version) lu
#                   dans le fichier de référence publié par
#                   lire_reference_v2_jeu() (PR2) ; c'est lui, et lui seul,
#                   qui fixe l'alignement — et les niveaux réellement
#                   remplis dont la déclaration de dérivation a besoin.
#   vintages      : la table des vintages du thème (target
#                   vintages_table_programmes au graphe) — la provenance du
#                   descripteur s'y projette via le helper partagé
#                   (ressources_commun.R), jamais depuis le JSON d'app.
# Sortie : list(cellules, descripteur) — `cellules` est la table LONGUE de
# l'écrivain (cible, axes, valeur, statut, jeu), dense sur tout le jeu : une
# cible absente des agregats porte des Cellules not_available sans nombres,
# jamais supprimée ni fabriquée à 0.
#
# Décisions (#1364, commentaire owner/orchestrateur 2026-12-13 — elles
# priment sur la note de design là où elles diffèrent) : 4 ressources valeur
# sur `tous_territoires` : `couverture_programmes[ORT]` garde le sens v1 (convention
# signée en commune non labellisée) et le rider « convention valant ORT »
# est sa propre ressource `convention_valant_ort` (clés ACV/PVD, commune
# seulement) ; matrice d'ancrage v1 (commune ← ACV/PVD/ORT, EPCI ← CRTE/
# Territoires d'industrie/ORT, ailleurs not_available) lue dans les colonnes
# mem_* des agregats, JAMAIS re-dérivée d'une table type × programme ici ;
# une seule année de référence dérivée (colonne annee_reference des
# agregats, max − 1 en couche 1b) pour les deux ressources de subventions ;
# clés domaine verbatim de programme_libl (les noms de colonnes des
# agregats hors réserves) ; Q-P3=A — un territoire présent sans convention
# attribuable porte un 0 FINI dans les agregats (mesuré ici par le mapping
# partagé statut_valeur), jamais un not_available : « 0 » signifie « aucune
# convention attribuable dans l'export SCDL », pas « la Région n'a rien
# accordé » — les conventions exclues (marqueur « Non disponible », ancres
# invalides, montants/dates illisibles, communes hors de la base bretonne,
# P-D2) sont invisibles dans tout total et l'absence de ligne zonage reste
# not_available (cible absente des agregats). Aucun seuil n'existe dans le
# thème : les quatre builders passent par le mapping PARTAGÉ statut_valeur
# (ressources_commun.R) — aucun helper de statut local.
#
# Dérivation auditée (ADR-0054, décisions #1364) : `couverture_programmes`
# et `convention_valant_ort` sont `source` aux niveaux REMPLIS (la liste /
# le suivi publie l'adhésion ou la convention pour ce territoire ; le
# rider est la jointure des deux sources qui publient chacune leur moitié
# — caveat P-D1 : l'ORT en EPCI est une jointure producteur des conventions
# signées non labellisées via la base EPCI, déclarée `source` au niveau
# epci avec les clés CRTE/TI publiées par la source à ce niveau). Les subventions
# sont `repool` grain `subventions_conventions` à tout niveau rempli : le
# producteur somme des lignes de conventions plus fines que le territoire,
# commune comprise. La déclaration ne couvre que les niveaux réellement
# remplis par CE builder (loi A) : la ventilation par domaine ne remplit
# que la commune (P-D6, jamais un 0 au-dessus), le rider que la commune,
# couverture que commune/epci — les zonages restent not_available sans
# déclaration.

# Les quatre ressources du thème, dans l'ordre des décisions (#1364) — le
# registre que le graphe (PR2) boucle pour générer les cibles finales
# forme_<resource_id>.
RESSOURCES_PROGRAMMES <- c("couverture_programmes", "convention_valant_ort",
                           "subventions_annuelles", "subventions_par_domaine")

# Le grain de lignes des deux ressources de subventions : la source publie
# des LIGNES de conventions (commune × domaine × année), pas des totaux par
# territoire — les montants sont recalculés depuis ce grain à TOUS les
# niveaux remplis, commune comprise (ADR-0054, précédent SIRENE/DVF). Une
# seule constante pour les deux builders — ils ne peuvent pas diverger.
GRAIN_SUBVENTIONS_CONVENTIONS <- "subventions_conventions"

# Les helpers génériques des builders (jeu de référence, réindexation
# dense, colonnes requises, projection des vintages, statut de valeur sans
# seuil, assembleur de descripteur, dérivation repool, jeux distincts,
# index des sources) vivent dans ressources_commun.R : une seule
# implémentation, partagée avec les autres producteurs — aucun wrapper ici.
# Les sigles, leurs colonnes mem_* et leurs sources vivent dans
# theme_programmes.R (la couche 1b qui les pivote) : une seule liste.

# --- Étage commun des builders ------------------------------------------------

# L'année de référence lue dans les agregats : exactement une valeur finie
# (la loi max − 1 vit en couche 1b) — jamais recalculée ni codée en dur
# ici. Une colonne absente est nommée par colonnes_requises ; une valeur
# absente/multiple est un refus nommant la ressource.
annee_reference_programmes <- function(agregats, resource_id) {
  colonnes_requises(agregats, "annee_reference", resource_id)
  annees <- unique(as.integer(agregats$annee_reference))
  annees <- annees[!is.na(annees)]
  if (length(annees) != 1L) {
    fail_ressource_v2(
      "« ", resource_id, " » : annee_reference unique finie attendue dans ",
      "les agregats, trouvé : ",
      if (length(annees)) paste(annees, collapse = ", ") else "<aucune>")
  }
  as.character(annees)
}

# Les colonnes domaine des agregats, dans l'ordre des colonnes : les clés
# verbatim de programme_libl lues dans l'intermédiaire (la nomenclature se
# lit dans la donnée, jamais une liste recopiée ici). Aucune colonne
# domaine = refus nommant la ressource, jamais un axe vide inventé.
colonnes_domaines_programmes <- function(agregats, resource_id) {
  # Les colonnes des agregats qui ne sont PAS des domaines : tout le reste
  # est une clé domaine verbatim (le nom de colonne EST programme_libl).
  # La liste réservée est l'UNIQUE constante de la couche 1b
  # (COLONNES_RESERVEES_AGREGATS_PROGRAMMES, theme_programmes.R) — lue à
  # l'appel, jamais recopiée : un domaine nommé comme une colonne
  # réservée est refusé en couche 1b, jamais silencieusement perdu ici.
  domaines <- setdiff(names(agregats),
                      COLONNES_RESERVEES_AGREGATS_PROGRAMMES)
  if (!length(domaines) || anyNA(domaines) || any(!nzchar(domaines))) {
    fail_ressource_v2(
      "« ", resource_id, " » : aucune colonne domaine dans les agregats — ",
      "l'axe domaine se lit dans les colonnes présentes (programme_libl ",
      "verbatim), jamais codé en dur")
  }
  domaines
}

# Les niveaux que CE builder remplit réellement (≥1 cellule mesurée), dans
# l'ordre canonique des types — la déclaration de dérivation ne couvre
# qu'eux (loi A : un niveau du jeu sans fait mesuré est publié
# not_available sans déclaration, jamais hérité de l'univers des types).
niveaux_remplis_programmes <- function(types_cibles, statuts) {
  remplis <- unique(types_cibles[statuts == "measured"])
  REFERENCE_V2_TYPES[REFERENCE_V2_TYPES %in% remplis]
}

# La carte `source` des niveaux remplis (couverture, rider) : la source
# publie le chiffre pour ce territoire. Aucun niveau rempli = carte vide
# (l'écrivain admet la déclaration vide quand rien n'est rempli).
derivation_source_programmes <- function(niveaux) {
  if (!length(niveaux)) {
    return(stats::setNames(list(), character(0)))
  }
  stats::setNames(
    lapply(niveaux, function(niveau) list(mode = "source")), niveaux)
}

derivation_subventions_programmes <- function(niveaux) {
  if (!length(niveaux)) {
    return(stats::setNames(list(), character(0)))
  }
  derivation_repool(niveaux, GRAIN_SUBVENTIONS_CONVENTIONS)
}

# Le long d'un bloc valeur : cible/type du jeu, les axes du bloc (scalaires
# nommés), valeur/statut du mapping partagé et jeu de sources par cellule —
# déjà alignés sur les lignes réindexées du jeu.
bloc_valeur_programmes <- function(jeu_reference, st, jeu, axes = list()) {
  bloc <- data.frame(cible = jeu_reference$ordre_cibles,
                     type = jeu_reference$types_cibles,
                     stringsAsFactors = FALSE)
  for (nom in names(axes)) bloc[[nom]] <- axes[[nom]]
  bloc$valeur <- st$valeur
  bloc$statut <- st$statut
  bloc$jeu <- jeu
  bloc
}

# --- Les ressources -------------------------------------------------------------

# couverture_programmes : l'adhésion 0/1 par (territoire × sigle) aux
# types ancrés — le NA des colonnes mem_* fait le not_available, le 0/1
# fini fait le mesuré (statut_valeur partagé). Jeux par CLÉ : chaque
# programme porte SA source, y compris sur les cellules vides (le jeu
# fidèle de l'axe, précédent habitat DPE/DVF par cible).
ressource_couverture_programmes <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, unname(COLONNES_MEM_PROGRAMMES),
                    "couverture_programmes")
  ordre <- jeu_reference$ordre_cibles
  n <- length(ordre)
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  sources <- sources_depuis_vintages(unname(SOURCES_SIGLES_PROGRAMMES),
                                     vintages)
  ensembles <- lapply(SIGLES_PROGRAMMES, function(sigle) {
    rep(list(index_sources(SOURCES_SIGLES_PROGRAMMES[[sigle]], sources)), n)
  })
  jeux <- jeux_distincts(unlist(ensembles, recursive = FALSE))
  blocs <- Map(
    function(i, sigle, colonne) {
      bloc_valeur_programmes(
        jeu_reference, statut_valeur(lignes[[colonne]]),
        jeux$jeu[((i - 1L) * n) + seq_len(n)],
        axes = list(programme = sigle))
    },
    seq_along(SIGLES_PROGRAMMES), SIGLES_PROGRAMMES,
    unname(COLONNES_MEM_PROGRAMMES))
  cellules <- do.call(rbind, blocs)
  list(
    cellules = cellules,
    descripteur = descripteur_ressource(
      "couverture_programmes", "adhésion", FALSE,
      list(list(name = "programme", keys = SIGLES_PROGRAMMES)),
      jeu_reference, sources, jeux$source_sets,
      derivation_source_programmes(niveaux_remplis_programmes(
        rep(jeu_reference$types_cibles, times = length(blocs)),
        cellules$statut)))
  )
}

# convention_valant_ort : le rider par clé de label (Q-P1=B) — la valeur
# est le produit des deux faits de l'intermédiaire : mem_<label> (la
# commune porte CE label) × ort_signee (une convention signée existe pour
# la commune, ensemble d'avant le filtre des labellisées) — égal au
# drapeau convention_valant_ort des membres sur la ligne du label. Le NA
# se propage : hors commune, mem_<label> et ort_signee sont NA, le produit
# est NA et statut_valeur publie not_available. Jeux {label, ort} par clé,
# fidèles aussi sur les cellules vides.
ressource_convention_valant_ort <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  cles <- c("ACV", "PVD")
  colonnes_requises(agregats,
                    c(unname(COLONNES_MEM_PROGRAMMES[cles]), "ort_signee"),
                    "convention_valant_ort")
  ordre <- jeu_reference$ordre_cibles
  n <- length(ordre)
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  sources <- sources_depuis_vintages(
    c(unname(SOURCES_SIGLES_PROGRAMMES[cles]), "ort"), vintages)
  ensembles <- lapply(cles, function(cle) {
    rep(list(index_sources(
      c(SOURCES_SIGLES_PROGRAMMES[[cle]], "ort"), sources)), n)
  })
  jeux <- jeux_distincts(unlist(ensembles, recursive = FALSE))
  blocs <- Map(
    function(i, cle, colonne) {
      valeur <- as.numeric(lignes[[colonne]]) * as.numeric(lignes$ort_signee)
      bloc_valeur_programmes(
        jeu_reference, statut_valeur(valeur),
        jeux$jeu[((i - 1L) * n) + seq_len(n)],
        axes = list(programme = cle))
    },
    seq_along(cles), cles, unname(COLONNES_MEM_PROGRAMMES[cles]))
  cellules <- do.call(rbind, blocs)
  list(
    cellules = cellules,
    descripteur = descripteur_ressource(
      "convention_valant_ort", "adhésion", FALSE,
      list(list(name = "programme", keys = cles)),
      jeu_reference, sources, jeux$source_sets,
      derivation_source_programmes(niveaux_remplis_programmes(
        rep(jeu_reference$types_cibles, times = length(blocs)),
        cellules$statut)))
  )
}

# subventions_annuelles : le total € de l'année de référence dérivée
# (colonne annee_reference des agregats) à chaque niveau rempli — les
# 0 sans convention attribuable sont des faits (Q-P3, voir l'en-tête).
ressource_subventions_annuelles <- function(agregats, jeu_reference, vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  colonnes_requises(agregats, "montant_annuel", "subventions_annuelles")
  annee <- annee_reference_programmes(agregats, "subventions_annuelles")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  st <- statut_valeur(lignes$montant_annuel)
  list(
    cellules = bloc_valeur_programmes(
      jeu_reference, st, rep(1L, length(ordre)),
      axes = list(annee = annee)),
    descripteur = descripteur_ressource(
      "subventions_annuelles", "€", FALSE,
      list(list(name = "annee", keys = annee)),
      jeu_reference,
      sources_depuis_vintages("subventions_scdl", vintages), list(1L),
      derivation_subventions_programmes(niveaux_remplis_programmes(
        jeu_reference$types_cibles, st$statut)))
  )
}

# subventions_par_domaine : la ventilation communale COMPLÈTE par domaine
# (chaque clé présente dans les agregats, commune présente à 0 quand le
# domaine est absent) — au-dessus de la commune les colonnes domaine sont
# NA dans l'intermédiaire et restent not_available, jamais 0 (P-D6).
ressource_subventions_par_domaine <- function(agregats, jeu_reference,
                                              vintages) {
  jeu_reference <- valider_jeu_reference(jeu_reference)
  domaines <- colonnes_domaines_programmes(agregats,
                                           "subventions_par_domaine")
  annee <- annee_reference_programmes(agregats, "subventions_par_domaine")
  ordre <- jeu_reference$ordre_cibles
  lignes <- lignes_par_cibles(agregats, jeu_reference)
  blocs <- Map(
    function(domaine) {
      bloc_valeur_programmes(
        jeu_reference, statut_valeur(lignes[[domaine]]),
        rep(1L, length(ordre)),
        axes = list(domaine = domaine, annee = annee))
    },
    domaines)
  cellules <- do.call(rbind, blocs)
  list(
    cellules = cellules,
    descripteur = descripteur_ressource(
      "subventions_par_domaine", "€", FALSE,
      list(list(name = "domaine", keys = domaines),
           list(name = "annee", keys = annee)),
      jeu_reference,
      sources_depuis_vintages("subventions_scdl", vintages), list(1L),
      derivation_subventions_programmes(niveaux_remplis_programmes(
        rep(jeu_reference$types_cibles, times = length(blocs)),
        cellules$statut)))
  )
}
