# ressources_subventions --------------------------------------------------------
# Les définitions de ressources v2 des subventions (#1364 PR1, ADR-0053/
# ADR-0054 ; fichier scindé par agrégat en #1424 S7 P4) : la couche 2 du modèle
# en deux couches. La couche 1 (export SCDL -> intermédiaire territorial des
# montants) est `construire_agregats_subventions` (agregats_subventions.R) ;
# cette couche tranche cet intermédiaire en Cellules de Forme commune — ni
# recalcul, ni seconde copie d'un fait, ni comparaison (aucun rang n'existe
# ici, jamais). Une définition par ressource, nommée par son resource_id,
# appelée par symbole depuis le graphe ; l'écriture est l'écrivain unique
# `ecrire_forme_commune()` (forme_commune.R), jamais réimplémentée ici. Le
# descripteur ne porte que des faits (unité, axes et clés, jeux de sources
# fidèles, vintages, dérivation) : ni libellé, ni direction, ni thème.
#
# Contrat d'entrée, uniforme pour les deux builders :
#   agregats      : sortie de construire_agregats_subventions(conventions,
#                   base_epci, vintages) — une ligne par territoire non-zonage
#                   (code, type, departement, epci, annee_reference,
#                   montant_annuel, une colonne € par domaine verbatim) ;
#                   réindexée ici sur l'ordre du jeu via lignes_par_cibles,
#                   jamais supposée dans cet ordre.
#   jeu_reference : list(ordre_cibles, types_cibles, reference_version) lu dans
#                   le fichier de référence publié par lire_reference_v2_jeu()
#                   ; c'est lui, et lui seul, qui fixe l'alignement — et les
#                   niveaux réellement remplis dont la déclaration de
#                   dérivation a besoin.
#   vintages      : la table des vintages des subventions (target
#                   vintages_table_subventions au graphe) — la provenance du
#                   descripteur s'y projette via le helper partagé
#                   (ressources_commun.R), jamais depuis le JSON d'app.
# Sortie : list(cellules, descripteur) — `cellules` est la table LONGUE de
# l'écrivain (cible, axes, valeur, statut, jeu), dense sur tout le jeu : une
# cible absente des agregats porte des Cellules not_available sans nombres,
# jamais supprimée ni fabriquée à 0.
#
# Décisions (#1364, commentaire owner/orchestrateur 2026-12-13) : 2 ressources
# valeur sur `tous_territoires` ; une seule année de référence dérivée
# (colonne annee_reference des agregats, max − 1 en couche 1b) pour les deux ;
# clés domaine verbatim de programme_libl (les noms de colonnes des agregats
# hors réserves) ; Q-P3=A — un territoire présent sans convention attribuable
# porte un 0 FINI dans les agregats (mesuré ici par le mapping partagé
# statut_valeur), jamais un not_available : « 0 » signifie « aucune convention
# attribuable dans l'export SCDL », pas « la Région n'a rien accordé » — les
# conventions exclues (marqueur « Non disponible », ancres invalides,
# montants/dates illisibles, communes hors de la base bretonne, P-D2) sont
# invisibles dans tout total et l'absence de ligne zonage reste not_available
# (cible absente des agregats). Aucun seuil n'existe ici : les deux builders
# passent par le mapping PARTAGÉ statut_valeur (ressources_commun.R) — aucun
# helper de statut local.
#
# Dérivation auditée (ADR-0054, décisions #1364) : les subventions sont
# `repool` grain `subventions_conventions` à tout niveau rempli : le
# producteur somme des lignes de conventions plus fines que le territoire,
# commune comprise. La déclaration ne couvre que les niveaux réellement
# remplis par CE builder (loi A) : la ventilation par domaine ne remplit que
# la commune (P-D6, jamais un 0 au-dessus) — les zonages restent
# not_available sans déclaration.
#
# Ressources expédiées depuis PR2 (#1364) : les entrées du registre des
# ressources (ressources_registre.R, agregats_subventions) les câblent au
# graphe — voir _targets.R, grappe_formes.
#
# Les helpers génériques des builders vivent dans ressources_commun.R : une
# seule implémentation, partagée avec les autres producteurs — aucun wrapper
# ici. `bloc_valeur_programmes` (l'assemblage du long d'un bloc valeur) vit
# dans ressources_membres_programmes.R, consommé ici à l'appel : une seule
# implémentation pour les quatre ressources ex-programmes.
#
# Le grain de lignes des deux ressources de subventions : la source publie
# des LIGNES de conventions (commune × domaine × année), pas des totaux par
# territoire — les montants sont recalculés depuis ce grain à TOUS les
# niveaux remplis, commune comprise (ADR-0054, précédent SIRENE/DVF). Une
# seule constante pour les deux builders — ils ne peuvent pas diverger.
GRAIN_SUBVENTIONS_CONVENTIONS <- "subventions_conventions"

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
  # (COLONNES_RESERVEES_AGREGATS_PROGRAMMES, membres_programmes.R) — lue à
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

# Les niveaux remplis et les cartes de dérivation sont les helpers
# PARTAGÉS niveaux_remplis / derivation_source / derivation_repool
# (ressources_commun.R) : ce producteur déclare les niveaux REMPLIS
# (≥1 cellule != not_available, loi A), jamais les seuls couverts par
# les agregats.

# --- Les ressources -------------------------------------------------------------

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
      derivation_repool(niveaux_remplis(
        jeu_reference$types_cibles, st$statut),
        GRAIN_SUBVENTIONS_CONVENTIONS))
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
      derivation_repool(niveaux_remplis(
        rep(jeu_reference$types_cibles, times = length(blocs)),
        cellules$statut), GRAIN_SUBVENTIONS_CONVENTIONS))
  )
}
