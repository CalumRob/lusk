# verrous_registre ---------------------------------------------------------------
# Le registre PLAT des verrous « données réelles » (issue #1424 S5) : UNE
# entrée par verrou, assemblée À L'APPEL par registre_verrous() — même
# discipline que sources_registre() (S1) et registre_ressources() (S3) :
# aucun objet registre au chargement du paquet, l'ordre alphabétique de
# chargement ne compte jamais. Remplace l'imbrication par thème
# VERIFICATIONS_RUN de _targets.R : aucune clé de thème nulle part — la
# sélection d'un run ciblé (par noms de cibles, depuis #1424 S6) se
# dérive des dépendances déclarées (grappe_verrous, _targets.R), jamais
# d'une étiquette de thème.
#
# Une entrée = faits de câblage seulement (données plates, aucune fonction) :
#   slug      : le verrou `verif_<slug>` du graphe (inchangé) ;
#   verifier  : le SYMBOLE du vérifieur `verifier_*_reel` — le graphe
#               l'insère par as.name() (discipline by-symbol, _targets.R) ;
#   donnees   : la cible dont la valeur est passée en `donnees=` (l'ex-
#               `sur_brut` : le brut déjà calculé par le graphe), ou NULL ;
#   args      : la liste nommée des autres arguments du vérifieur — valeur =
#               un id de source du registre (la cible `fichier_<id>`), le
#               NOM EXPLICITE d'une cible du graphe (jamais les anciennes
#               sentinelles "epci"/"raccordement", refusées par le contrat :
#               "epci" résoudrait vers le zip `fichier_epci`), la sentinelle
#               "published" (le parquet commis nommé par `published`) ;
#   sources   : les ids de source EXPLICITES de l'attribution d'échec
#               (#1103, lock_attribution.R) — lus tels quels, jamais dérivés
#               d'un manifeste de thème ; les sentinelles d'arguments en sont
#               exclues (elles n'y entrent que si le verrou les lit comme
#               sources réelles via son brut : epci chez enaf/artificialisation) ;
#   deps      : les cibles du graphe dont le verrou dépend — TOUTES doivent
#               exister dans le graphe du run pour que `verif_<slug>` y soit
#               câblé (sélection dérivée des dépendances, S5) ;
#   published : le nom du parquet publié lu par la sentinelle "published"
#               (file.path(sortie, published)), NULL sinon.
#
# Les verrous gardent slugs, vérifieurs, arguments, ordre des sources
# d'attribution et commandes byte-identiques à l'ex-VERIFICATIONS_RUN
# (avant S5) — épinglé par test-verrous-registre.R sur le graphe complet —
# sauf les verrous mobilité remplacés/scindés par sujet en #1363 PR3
# (`mobilite_e2e` supprimé, `mobilite_passage_cog` -> `passage_cog`,
# `mobilite_amenagements` -> `amenagements_cyclables`, `mobilite_raccordement`
# -> `raccordement` sur l'agrégat, sept verrous par sujet), les
# verrous économie scindés par sujet en #1424 S7 P3 (Q4) : `economie_e2e`
# est supprimé, ses assertions d'agrégats se distribuent sur les verrous
# par bloc (voir verification_donnees_reelles.R), et le verrou programmes
# scindé en #1424 S7 P4 : `programmes` est supprimé, ses adhésions vivent
# dans `membres_programmes` (sur le brut ANCT), ses assertions de
# subventions dans `subventions` (sur le brut SCDL, augmenté) ; les
# verrous milieux renommés au contenu et `milieux_agregats` scindé en
# #1424 S7 P5 : `enaf` (checks conso sur brut_consoenaf) et
# `artificialisation` (états positifs sur brut_etats_ocsge), chacun avec
# le brut du bracket en argument tracé.

# verifier_contrat_registre_verrous ---------------------------------------------
# Le contrat du registre : au moins une entrée, champs exacts (aucune clé de
# thème), slugs uniques, vérifieur existant du namespace dont les formels sont
# exactement `donnees` (si présent) + les noms de `args` (revue #1436 N-1 —
# un nom fautif refusait déjà bruyamment à la construction via l'ancien
# résolveur de symboles, supprimé en S6),
# arguments classés sans ambiguïté (id de source XOR cible déclarée XOR
# sentinelle published), et SYMÉTRIE complète des dépendances et de
# l'attribution (revue #1436 S-1) : toute cible consommée (donnees, argument
# cible, fichier_<id> d'un argument source) figure dans deps, tout argument
# source figure dans sources, et toute dep est consommée — jamais dormante.
# Sources toutes du registre des sources ; parquet publié présent si et
# seulement si la sentinelle "published" est utilisée. Toute violation arrête
# bruyamment en nommant la valeur fautive.
verifier_contrat_registre_verrous <- function(registre,
                                              sources = sources_registre()) {
  manquer <- function(detail) {
    stop("Contrat du registre des verrous violé — ", detail, call. = FALSE)
  }
  if (!is.list(registre) || !length(registre)) {
    manquer("le registre doit être une liste non vide d'entrées")
  }
  verifier_contrat_sources(sources)
  ids_sources <- sources$id
  chaine_nommee <- function(nom, slug) {
    manquer(paste0("verrou ", slug, " : champ `", nom,
                   "` doit être une seule chaîne non vide"))
  }
  slugs <- character(0)
  for (entree in registre) {
    if (!is.list(entree) ||
        !identical(names(entree),
                   c("slug", "verifier", "donnees", "args", "sources",
                     "deps", "published"))) {
      manquer(paste0("entrée malformée (slug, verifier, donnees, args, ",
                     "sources, deps, published attendus)"))
    }
    slug <- entree$slug
    if (!is.character(slug) || length(slug) != 1L || is.na(slug) ||
        !nzchar(slug)) {
      chaine_nommee("slug", "?")
    }
    slugs <- c(slugs, slug)
    if (!is.character(entree$verifier) || length(entree$verifier) != 1L ||
        is.na(entree$verifier) || !nzchar(entree$verifier)) {
      chaine_nommee("verifier", slug)
    }
    # existence (revue #1436 N-1) : le nom est inséré par as.name() dans la
    # commande du graphe, jamais résolu avant le run — un nom fautif doit
    # refuser ICI, à l'assemblage, comme le faisait l'ancien résolveur.
    verifieur <- tryCatch(
      getFromNamespace(entree$verifier, "lusk"),
      error = function(e) NULL
    )
    if (!is.function(verifieur)) {
      manquer(paste0("verrou ", slug, " : vérifieur inexistant dans le ",
                     "namespace lusk : ", entree$verifier))
    }
    if (!is.null(entree$donnees) &&
        (!is.character(entree$donnees) || length(entree$donnees) != 1L ||
         is.na(entree$donnees) || !nzchar(entree$donnees))) {
      chaine_nommee("donnees", slug)
    }
    if (!is.character(entree$sources) || anyNA(entree$sources) ||
        any(entree$sources == "") || anyDuplicated(entree$sources)) {
      manquer(paste0("verrou ", slug,
                     " : sources doit être un vecteur d'ids uniques"))
    }
    inconnues <- setdiff(entree$sources, ids_sources)
    if (length(inconnues)) {
      manquer(paste0("verrou ", slug, " : source(s) hors registre : ",
                     paste(inconnues, collapse = ", ")))
    }
    if (!is.character(entree$deps) || !length(entree$deps) ||
        anyNA(entree$deps) || any(entree$deps == "") ||
        anyDuplicated(entree$deps)) {
      manquer(paste0("verrou ", slug,
                     " : deps doit être un vecteur non vide de cibles uniques"))
    }
    if (!is.null(entree$donnees) && !(entree$donnees %in% entree$deps)) {
      manquer(paste0("verrou ", slug, " : donnees ", entree$donnees,
                     " hors deps"))
    }
    if (!is.list(entree$args) ||
        (length(entree$args) > 0L &&
         (is.null(names(entree$args)) || any(!nzchar(names(entree$args))) ||
          anyDuplicated(names(entree$args))))) {
      manquer(paste0("verrou ", slug,
                     " : args doit être une liste nommée (noms uniques)"))
    }
    # les arguments déclarés sont exactement les formels du vérifieur
    # (revue #1436 N-1) : donnees en tête quand il est présent, puis les
    # noms de args dans l'ordre — un paramètre renommé refuse à l'assemblage.
    formels <- names(formals(verifieur))
    if (is.null(formels)) formels <- character(0)
    attendus <- c(if (!is.null(entree$donnees)) "donnees",
                  names(entree$args))
    if (is.null(attendus)) attendus <- character(0)
    if (!identical(formels, attendus)) {
      manquer(paste0("verrou ", slug, " : arguments déclarés (",
                     paste(attendus, collapse = ", "),
                     ") ≠ formels du vérifieur ", entree$verifier, " (",
                     paste(formels, collapse = ", "), ")"))
    }
    deps_utilisees <- entree$donnees
    for (valeur in entree$args) {
      if (!is.character(valeur) || length(valeur) != 1L || is.na(valeur) ||
          !nzchar(valeur)) {
        chaine_nommee("args", slug)
      }
      if (valeur %in% c("epci", "raccordement")) {
        manquer(paste0("verrou ", slug, " : sentinelle d'argument « ", valeur,
                       " » refusée — déclarer la cible par son nom ",
                       "(fichier_epci_extrait, raccordement_mobilite)"))
      }
      classes <- c(valeur %in% ids_sources, valeur %in% entree$deps,
                   identical(valeur, "published"))
      if (sum(classes) != 1L) {
        manquer(paste0("verrou ", slug, " : argument « ", valeur,
                       " » ni source du registre, ni cible déclarée, ",
                       "ni sentinelle published"))
      }
      if (isTRUE(classes[[1L]])) {
        # symétrie (revue #1436 S-1) : la cible fichier_<id> consommée par cet
        # argument doit être déclarée dans deps (sinon la sélection dérivée
        # câblerait un verrou référençant une cible absente) et l'id doit
        # figurer dans sources (l'ancienne dérivation y mettait toujours
        # tout argument source non sentinelle). Conversion id -> suffixe :
        # suffixe_source_cible(), définition unique partagée avec le graphe.
        cible_fichier <- paste0("fichier_", suffixe_source_cible(valeur))
        if (!(cible_fichier %in% entree$deps)) {
          manquer(paste0("verrou ", slug, " : l'argument source ", valeur,
                         " exige la cible ", cible_fichier, " dans deps"))
        }
        if (!(valeur %in% entree$sources)) {
          manquer(paste0("verrou ", slug, " : l'argument source ", valeur,
                         " absent de sources (attribution)"))
        }
        deps_utilisees <- c(deps_utilisees, cible_fichier)
      } else if (isTRUE(classes[[2L]])) {
        deps_utilisees <- c(deps_utilisees, valeur)
      }
    }
    dormantes <- setdiff(entree$deps, deps_utilisees)
    if (length(dormantes)) {
      manquer(paste0("verrou ", slug, " : dépendance(s) non consommée(s) : ",
                     paste(dormantes, collapse = ", ")))
    }
    if (!is.null(entree$published) &&
        (!is.character(entree$published) || length(entree$published) != 1L ||
         is.na(entree$published) || !nzchar(entree$published))) {
      chaine_nommee("published", slug)
    }
    a_published <- any(vapply(entree$args, function(v) identical(v, "published"),
                              logical(1)))
    if (a_published && is.null(entree$published)) {
      manquer(paste0("verrou ", slug,
                     " : argument published sans nom de parquet publié"))
    }
    if (!a_published && !is.null(entree$published)) {
      manquer(paste0("verrou ", slug,
                     " : published déclaré sans argument published"))
    }
  }
  if (anyDuplicated(slugs)) {
    manquer(paste0("slug dupliqué : ",
                   paste(unique(slugs[duplicated(slugs)]), collapse = ", ")))
  }
  TRUE
}

# registre_verrous ------------------------------------------------------------------
# Les entrées, assemblées à l'appel dans l'ordre de l'ex-VERIFICATIONS_RUN
# (13 depuis #1424 S7 P3, inchangé en nombre en S7 P4 : economie_e2e scindé
# en quatre verrous de bloc, programmes scindé en membres/subventions ;
# 14 depuis #1424 S7 P5 : milieux_agregats scindé en enaf/artificialisation)
# (mobilité, ex-milieux, économie, ex-programmes). Le contrat rejoue à chaque appel
# contre sources_registre().
registre_verrous <- function() {
  declare <- function(slug, verifier, donnees = NULL, args = list(),
                      sources, deps, published = NULL) {
    list(slug = slug, verifier = verifier, donnees = donnees, args = args,
         sources = sources, deps = deps, published = published)
  }
  registre <- list(
    # #1363 PR3 (design §4, un verrou par sujet) : les quatre verrous
    # mobilité historiques (`mobilite_passage_cog`, `mobilite_amenagements`,
    # `mobilite_raccordement`, `mobilite_e2e`) sont remplacés — les deux
    # premiers gardent leur sujet sous un slug de contenu (`passage_cog`,
    # `amenagements_cyclables`), le troisième est SCINDÉ (`raccordement` sur
    # `agregats_raccordement`, la moitié parquet publié supprimée avec son
    # sujet), le quatrième est SUPPRIMÉ et ses assertions distribuées dans les
    # sept verrous par sujet (voitures_menage, reseaux, surface_routiere,
    # offre_tc, offre_cyclable, stationnement, ravitaillement) — table
    # d'assertion complète dans le corps de PR3. Chaque verrou lit l'agrégat
    # PR1 de son sujet (et les bruts nécessaires aux comptes bruts), sources
    # resserrées au sujet.
    declare(
      slug = "passage_cog",
      verifier = "verifier_passage_cog_reel",
      # #1450 PR2 : le vérifieur lit le classeur EXTRAIT (cible d'extraction
      # `fichier_cog_passage_extrait`), jamais le zip `fichier_cog_passage`.
      args = list(chemin_cog_extrait = "fichier_cog_passage_extrait"),
      sources = c("cog_passage"),
      deps = c("fichier_cog_passage_extrait")
    ),
    declare(
      slug = "amenagements_cyclables",
      verifier = "verifier_amenagements_cyclables_reel",
      args = list(parquet = "amenagements_cyclables",
                  chemin_cog_extrait = "fichier_cog_passage_extrait"),
      sources = c("amenagements_cyclables", "cog_passage"),
      deps = c("fichier_amenagements_cyclables",
               "fichier_cog_passage_extrait")
    ),
    declare(
      slug = "raccordement",
      verifier = "verifier_raccordement_reel",
      donnees = "agregats_raccordement",
      sources = c("sncf_voyageurs", "dila_bdl"),
      deps = c("agregats_raccordement")
    ),
    declare(
      slug = "voitures_menage",
      verifier = "verifier_voitures_menage_reel",
      donnees = "agregats_voitures_menage",
      sources = c("logements"),
      deps = c("agregats_voitures_menage")
    ),
    declare(
      slug = "reseaux",
      verifier = "verifier_reseaux_reel",
      donnees = "agregats_reseaux",
      sources = c("osm_reseaux", "amenagements_cyclables", "communes_limites",
                  "cog_passage", "serie_historique"),
      deps = c("agregats_reseaux")
    ),
    declare(
      slug = "surface_routiere",
      verifier = "verifier_surface_routiere_reel",
      donnees = "agregats_surface_routiere",
      sources = c("communes_limites",
                  IDS_OCSGE_ARTIFICIALISATION_COURANTS),
      deps = c("agregats_surface_routiere")
    ),
    declare(
      slug = "offre_tc",
      verifier = "verifier_offre_tc_reel",
      donnees = "agregats_offre_tc",
      args = list(brut_offre_tc = "brut_offre_tc"),
      sources = c("korrigo", "aedar_adresses"),
      deps = c("agregats_offre_tc", "brut_offre_tc")
    ),
    declare(
      slug = "offre_cyclable",
      verifier = "verifier_offre_cyclable_reel",
      donnees = "agregats_offre_cyclable",
      sources = c("amenagements_cyclables", "cog_passage",
                  "serie_historique"),
      deps = c("agregats_offre_cyclable")
    ),
    declare(
      slug = "stationnement",
      verifier = "verifier_stationnement_reel",
      donnees = "agregats_stationnement",
      args = list(brut_stationnement = "brut_stationnement"),
      sources = c("stationnement-velo", "osm_reseaux", "communes_limites",
                  "serie_historique"),
      deps = c("agregats_stationnement", "brut_stationnement")
    ),
    declare(
      slug = "ravitaillement",
      verifier = "verifier_ravitaillement_reel",
      donnees = "agregats_ravitaillement",
      # Revue #1480 delta item 3 : le verrou lit aussi les FORMES publiées
      # `bornes_ev_par_station_service` et `stations_service_1000` (cibles
      # `forme_*` de la grappe de formes) et la référence des cibles pour les
      # lire par `lire_forme_commune` — quantités stockées indépendamment,
      # comparées aux faits de l'agrégat.
      args = list(brut_bornes = "brut_bornes",
                  brut_stations_service = "brut_stations_service",
                  reference = "forme_reference_territoires",
                  forme_bornes_ev_par_station_service =
                    "forme_bornes_ev_par_station_service",
                  forme_stations_service_1000 =
                    "forme_stations_service_1000"),
      sources = c("bornes-recharges", "bpe_b316", "serie_historique"),
      deps = c("agregats_ravitaillement", "brut_bornes",
               "brut_stations_service", "forme_reference_territoires",
               "forme_bornes_ev_par_station_service",
               "forme_stations_service_1000")
    ),
    # #1424 S7 P5 : les ex-verrous milieux_* sont renommés au contenu
    # (`milieux_consoenaf` -> `consoenaf`, `milieux_serie_historique` ->
    # `serie_historique` — slugs historiques gardés absents par les tests,
    # jamais réutilisés) et `milieux_agregats` (#1362 PR3) est SCINDÉ par
    # sujet : `enaf` (la forme territoriale + les checks de consommation
    # sur brut_consoenaf) et `artificialisation` (la forme + les états
    # positifs sur brut_etats_ocsge), chacun recevant le brut du bracket
    # comme argument tracé (l'agrégat se reconstruit comme au graphe).
    declare(
      slug = "consoenaf",
      verifier = "verifier_consoenaf_reel",
      args = list(fichier = "consoenaf"),
      sources = c("consoenaf"),
      deps = c("fichier_consoenaf")
    ),
    declare(
      slug = "serie_historique",
      verifier = "verifier_serie_historique_reel",
      # #1450 PR2 : la série EXTRAITE (cible `fichier_serie_historique_extrait`),
      # jamais le zip dézipé par le vérifieur.
      args = list(chemin_serie_extrait = "fichier_serie_historique_extrait"),
      sources = c("serie_historique"),
      deps = c("fichier_serie_historique_extrait")
    ),
    declare(
      slug = "enaf",
      verifier = "verifier_enaf_reel",
      donnees = "brut_enaf",
      args = list(bracket = "brut_population_bracket"),
      sources = c("epci", "consoenaf", "serie_historique"),
      deps = c("brut_enaf", "brut_population_bracket")
    ),
    declare(
      slug = "artificialisation",
      verifier = "verifier_artificialisation_reel",
      donnees = "brut_artificialisation",
      args = list(bracket = "brut_population_bracket"),
      sources = c(
        "epci", "serie_historique",
        "ocsge_artificialisation_22_2021", "ocsge_artificialisation_22_2025",
        "ocsge_artificialisation_29_2021", "ocsge_artificialisation_29_2024",
        "ocsge_artificialisation_35_2020", "ocsge_artificialisation_35_2023",
        "ocsge_artificialisation_56_2022", "ocsge_artificialisation_56_2024",
        "ocsge_patch_correctif_22", "ocsge_patch_correctif_29",
        "ocsge_patch_correctif_56"
      ),
      deps = c("brut_artificialisation", "brut_population_bracket")
    ),
    # #1424 S7 P3 (Q4 : un verrou par sujet) : economie_chomage ->
    # chomage (brut_chomage seul), economie_eco_activites -> eco_activites
    # (brut_sirene partagé avec structure), economie_e2e SUPPRIMÉ — ses
    # assertions se distribuent : tripwire A17 + compte SIRENE -> structure,
    # comptes Flores a38/a88 -> effectifs, forme d'agrégats + ratios ->
    # chaque verrou de bloc recevant base_epci comme l'ancien e2e. Les
    # sources d'attribution se resserrent au sujet de chaque verrou.
    # (Les quatre verrous économie retirés en #1360 avec leur sujet supprimé
    # — dortoir, LQ SIRENE, LQ-Flores, rangs — ne réapparaissent pas.)
    declare(
      slug = "chomage",
      verifier = "verifier_chomage_reel",
      donnees = "brut_chomage",
      args = list(base_epci = "fichier_epci_extrait"),
      sources = c("rp_chomage"),
      deps = c("brut_chomage", "fichier_epci_extrait")
    ),
    declare(
      slug = "eco_activites",
      verifier = "verifier_eco_activites_reel",
      donnees = "brut_sirene",
      args = list(base_epci = "fichier_epci_extrait"),
      sources = c("sirene_snapshot"),
      deps = c("brut_sirene", "fichier_epci_extrait")
    ),
    declare(
      slug = "effectifs_salaries",
      verifier = "verifier_effectifs_salaries_reel",
      donnees = "brut_effectifs_salaries",
      args = list(base_epci = "fichier_epci_extrait"),
      sources = c("flores_a38", "flores_a88"),
      deps = c("brut_effectifs_salaries", "fichier_epci_extrait")
    ),
    declare(
      slug = "structure_etablissements",
      verifier = "verifier_structure_etablissements_reel",
      donnees = "brut_sirene",
      args = list(base_epci = "fichier_epci_extrait"),
      sources = c("sirene_snapshot"),
      deps = c("brut_sirene", "fichier_epci_extrait")
    ),
    # #1424 S7 P4 (Q4 : un verrou par sujet) : l'ancien verrou programmes
    # (#1364 PR2) est scindé — `programmes` SUPPRIMÉ (slug historique gardé
    # absent par les tests). Ses assertions d'adhésions vivent dans
    # membres_programmes, sur le brut ANCT `brut_membres_programmes` (les
    # cinq lecteurs ont déjà lu les fichiers dans le brut ; la base EPCI
    # suit comme chez les blocs économie) ; ses assertions de subventions
    # (montant non NA, ligne de région, total régional > 0) rejoignent le
    # verrou subventions, désormais sur le brut SCDL `brut_subventions`
    # (les conventions déjà normalisées par le brut) — sujet déjà unique,
    # pointer seulement. Leurs bruts n'existent que sur le run complet —
    # la sélection dérivée des dépendances les y gate donc déjà.
    declare(
      slug = "subventions",
      verifier = "verifier_subventions_reel",
      donnees = "brut_subventions",
      args = list(base_epci = "fichier_epci_extrait"),
      sources = c("subventions_scdl"),
      deps = c("brut_subventions", "fichier_epci_extrait")
    ),
    declare(
      slug = "membres_programmes",
      verifier = "verifier_membres_programmes_reel",
      donnees = "brut_membres_programmes",
      args = list(base_epci = "fichier_epci_extrait"),
      sources = c("acv", "pvd", "crte", "territoires_industrie", "ort"),
      deps = c("brut_membres_programmes", "fichier_epci_extrait")
    ),
    # #1363 PR4 : le verrou `aedar` (Q-A6) sur le brut épinglé par SHA-256
    # `brut_aedar_agregats` et les cinq formes publiées relues via la
    # référence des cibles — quantités stockées indépendamment comparées aux
    # faits bruts. Sources = les quatre agrégats territoriaux AEDAR.
    declare(
      slug = "aedar",
      verifier = "verifier_aedar_reel",
      donnees = "brut_aedar_agregats",
      args = list(
        reference = "forme_reference_territoires",
        forme_aedar_part = "forme_aedar_part",
        forme_aedar_moyenne = "forme_aedar_moyenne",
        forme_aedar_distribution = "forme_aedar_distribution",
        forme_aedar_volume = "forme_aedar_volume",
        forme_aedar_diversite = "forme_aedar_diversite"),
      sources = as.character(MANIFEST_AEDAR$id),
      deps = c("brut_aedar_agregats", "forme_reference_territoires",
               "forme_aedar_part", "forme_aedar_moyenne",
               "forme_aedar_distribution", "forme_aedar_volume",
               "forme_aedar_diversite")
    )
  )
  verifier_contrat_registre_verrous(registre)
  registre
}
