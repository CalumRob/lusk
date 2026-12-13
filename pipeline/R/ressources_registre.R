# ressources_registre -----------------------------------------------------------
# Le registre des ressources des producteurs v2 (issue #1424 S3) : UNE entrée
# par ressource expédiée (21 = habitat 7, démographie 7, économie 4, milieux
# 3), assemblé À L'APPEL par registre_ressources() — même discipline que
# sources_registre() (S1) : aucun objet registre au chargement du paquet,
# l'ordre alphabétique de chargement ne compte jamais. Remplace les
# ex-vecteurs RESSOURCES_HABITAT / _DEMOGRAPHIE / _ECONOMIE / _MILIEUX (et
# _PROGRAMMES, non expédié) : le graphe boucle ce registre pour générer les
# cibles forme_<id> (grappe_formes, _targets.R) et les tests bouclent
# ids_ressources_registre(slug).
#
# Une entrée = faits de câblage seulement (données plates, aucune fonction) :
#   id       : le resource_id publié (exact-cover épinglé par les tests) ;
#   builder  : le SYMBOLE du builder couche 2, `ressource_<id>` — le graphe
#              l'insère par as.name() (discipline by-symbol, _targets.R) ;
#   agregat  : la cible agrégat couche 1 que le builder tranche
#              (agregats_<slug>, déclarée par registre_agregats()) ;
#   vintages : la cible table des vintages du même producteur
#              (vintages_table_<slug>), projetée dans le descripteur.
#
# registre_agregats() déclare les quatre agrégats couche 1 : slug, cible
# (nom), brut d'entrée, agrégateur appelé par symbole, table des vintages et
# entrées supplémentaires tracées (économie seule, Q-E6 — symboles nommés
# passés en arguments nommés de l'agrégateur ; les cibles relais elles-mêmes
# restent déclarées une fois par entrees_agregats_economie() dans
# _targets.R).
#
# AGREGAT_PAR_SLUG est le MAP TEMPORAIRE slug -> agrégat (S3) : tant que
# THEMES_RUN/LUSK_THEMES existent (ils meurent en S6), la sélection d'un run
# restreint filtre les grappes de formes par slug et les tests retrouvent
# les ids d'un thème. Les entrées du registre, elles, ne portent aucun slug
# — rien d'autre n'a besoin de le connaître.
#
# Programmes (PR2 de #1364, juste après S3) : les entrées de registres sont
# additives — quatre entrées de la même forme dans registre_ressources(),
# un agrégat dans registre_agregats(), une ligne dans AGREGAT_PAR_SLUG,
# aucune entrée existante ne bouge. Le câblage doit encore, dans
# l'assemblage de _targets.R : étendre le filtre de sélection (programmes
# n'est pas un slug THEMES_RUN — porte `selection_complete`, comme ses
# verrous et sa publication aujourd'hui), ajouter la branche de relais
# programmes au dispatch économie, et re-loger `brut_programmes` /
# `vintages_table_programmes` hors de programmes_publication() (sa chaîne
# est supprimée en PR2 avec `publie_programmes`, design-1364 §6.3 — sans
# ce re-logement, `agregats_programmes` référencerait des cibles absentes
# sur run restreint).

# AGREGAT_PAR_SLUG ---------------------------------------------------------------
# Le map temporaire slug -> cible agrégat (voir l'en-tête) : sa seule raison
# d'être est le filtrage LUSK_THEMES tant que THEMES_RUN survit. S6 le
# supprime avec ce filtrage.
AGREGAT_PAR_SLUG <- c(
  habitat = "agregats_habitat",
  demographie = "agregats_demographie",
  economie = "agregats_economie",
  milieux = "agregats_milieux"
)

# registre_agregats ---------------------------------------------------------------
# Les quatre agrégats couche 1 du graphe, assemblés à l'appel : un par
# producteur expédié, nommés par leur slug (le nom du thème tant que
# THEMES_RUN survit). Chaque entrée porte le brut qu'il consomme, le symbole
# de son agrégateur (appelé par symbole au graphe — le suivi d'imports hashe
# son corps), sa table des vintages et ses entrées supplémentaires tracées
# (liste nommée de symboles de cibles, vide sauf économie Q-E6).
registre_agregats <- function() {
  agregats <- list(
    habitat = list(
      slug = "habitat", nom = "agregats_habitat", brut = "brut_habitat",
      agregateur = "construire_territoires_habitat",
      vintages = "vintages_table_habitat", entrees = list()),
    demographie = list(
      slug = "demographie", nom = "agregats_demographie",
      brut = "brut_demographie", agregateur = "build_territoires",
      vintages = "vintages_table_demographie", entrees = list()),
    economie = list(
      slug = "economie", nom = "agregats_economie", brut = "brut_economie",
      agregateur = "construire_agregats_economie",
      vintages = "vintages_table_economie",
      entrees = list(base_epci = as.name("base_epci_economie"),
                     artefact = as.name("artefact_egss_economie"),
                     correspondance = as.name("correspondance_naf_a17_economie"))),
    milieux = list(
      slug = "milieux", nom = "agregats_milieux", brut = "brut_milieux",
      agregateur = "construire_territoires_milieux",
      vintages = "vintages_table_milieux", entrees = list())
  )
  # Le contrat rejoue à chaque appel (même discipline que sources_registre) :
  # un agrégat fautif arrête bruyamment, jamais un run.
  for (entree in agregats) {
    if (!identical(names(entree),
                   c("slug", "nom", "brut", "agregateur", "vintages",
                     "entrees")) ||
        !identical(AGREGAT_PAR_SLUG[[entree$slug]], entree$nom) ||
        !identical(entree$brut, paste0("brut_", entree$slug)) ||
        !identical(entree$vintages, paste0("vintages_table_", entree$slug)) ||
        (length(entree$entrees) > 0L &&
         (is.null(names(entree$entrees)) ||
          anyDuplicated(names(entree$entrees)) ||
          !all(vapply(entree$entrees, is.symbol, logical(1)))))) {
      stop("Contrat du registre des agrégats violé — entrée fautive : ",
           entree$slug, call. = FALSE)
    }
  }
  agregats
}

# verifier_contrat_registre_ressources -------------------------------------------
# Le contrat du registre : au moins une entrée, champs exacts, ids uniques,
# builder = `ressource_<id>`, agrégat déclaré et vintages = ceux de cet
# agrégat. Toute violation arrête bruyamment en nommant la valeur fautive.
verifier_contrat_registre_ressources <- function(registre, agregats) {
  manquer <- function(detail) {
    stop("Contrat du registre des ressources violé — ", detail, call. = FALSE)
  }
  if (!is.list(registre) || !length(registre)) {
    manquer("le registre doit être une liste non vide d'entrées")
  }
  noms_agregats <- vapply(agregats, function(a) a$nom, character(1))
  vintages_agregats <- vapply(agregats, function(a) a$vintages, character(1))
  for (entree in registre) {
    if (!identical(names(entree), c("id", "builder", "agregat", "vintages")) ||
        !all(vapply(entree, function(x) is.character(x) && length(x) == 1L &&
                      nzchar(x), logical(1)))) {
      manquer("entrée malformée (id, builder, agregat, vintages attendus)")
    }
    if (!identical(entree$builder, paste0("ressource_", entree$id))) {
      manquer(paste0("builder ", entree$builder, " ≠ ressource_", entree$id))
    }
    rang <- match(entree$agregat, noms_agregats)
    if (is.na(rang)) {
      manquer(paste0("agrégat ", entree$agregat, " non déclaré"))
    }
    if (!identical(entree$vintages, vintages_agregats[[rang]])) {
      manquer(paste0("vintages ", entree$vintages,
                     " ≠ ceux de l'agrégat ", entree$agregat))
    }
  }
  ids <- vapply(registre, function(e) e$id, character(1))
  if (anyDuplicated(ids)) {
    manquer(paste0("id dupliqué : ",
                   paste(unique(ids[duplicated(ids)]), collapse = ", ")))
  }
  TRUE
}

# registre_ressources -------------------------------------------------------------
# Les 21 entrées expédiées, assemblées à l'appel dans l'ordre des inventaires
# des producteurs (#1361 habitat, #1359 démographie, #1360 économie,
# #1362 milieux — l'ordre des ex-vecteurs RESSOURCES_*). Le contrat rejoue à
# chaque appel contre registre_agregats().
registre_ressources <- function() {
  declare <- function(id, agregat, vintages) {
    list(id = id, builder = paste0("ressource_", id), agregat = agregat,
         vintages = vintages)
  }
  par_producteur <- function(ids, agregat, vintages) {
    lapply(ids, function(id) declare(id, agregat, vintages))
  }
  registre <- c(
    par_producteur(
      c("mix_logements", "statut", "age_du_bati", "type", "part_passoires",
        "distribution_dpe", "prix_m2"),
      "agregats_habitat", "vintages_table_habitat"),
    par_producteur(
      c("densite", "structure_age", "evolution_population", "taille_menages",
        "taux_solde_naturel", "taux_solde_migratoire", "population"),
      "agregats_demographie", "vintages_table_demographie"),
    par_producteur(
      c("effectifs_salaries", "chomage", "eco_activites",
        "structure_etablissements"),
      "agregats_economie", "vintages_table_economie"),
    par_producteur(
      c("artif_par_habitant", "conso_enaf_annuel", "part_surface_consoenaf"),
      "agregats_milieux", "vintages_table_milieux")
  )
  verifier_contrat_registre_ressources(registre, registre_agregats())
  registre
}

# ids_ressources_registre ---------------------------------------------------------
# Les ids du registre, dans l'ordre de déclaration : tous (slug = NULL) ou
# ceux d'un producteur (slug = son thème — le map temporaire
# AGREGAT_PAR_SLUG). Remplace les ex-vecteurs RESSOURCES_<THÈME> pour les
# tests et le câblage tant que THEMES_RUN survit.
ids_ressources_registre <- function(slug = NULL) {
  registre <- registre_ressources()
  ids <- vapply(registre, function(e) e$id, character(1))
  if (is.null(slug)) return(ids)
  if (length(slug) != 1L) {
    stop("ids_ressources_registre — slug doit être un seul thème, pas ",
         length(slug), " valeurs.", call. = FALSE)
  }
  rang <- match(slug, names(AGREGAT_PAR_SLUG))
  if (is.na(rang)) {
    stop("ids_ressources_registre — slug inconnu : ", slug, call. = FALSE)
  }
  agregat <- AGREGAT_PAR_SLUG[[rang]]
  ids[vapply(registre, function(e) identical(e$agregat, agregat), logical(1))]
}
