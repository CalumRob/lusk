# _targets.R --------------------------------------------------------------------
# Le graphe targets du pipeline (#329) - generalise aux CINQ themes (#341) :
# une grappe par theme, construite depuis SON descripteur (issue #13), plus les
# entrees PARTAGEES du run (classifications, reference territoriale, verrous de
# donnees reelles). Depuis #1354 la publication v1 (payloads, metadonnees,
# vintages fusionnes, rapports de run, geometrie) est retiree : le graphe ne
# produit plus que des faits, leurs verrous et leurs entrees.
#
#   - la regeneration reste chirurgicale : un changement de compute ne rejoue
#     pas la couche construire lourde (Q1) - et la frontiere du skip suit la
#     frontiere des DESCRIPTEURS : les etapes de donnees d'un theme ne
#     dependent jamais de celles d'un autre (test-targets-graphe-cinq-themes) ;
#   - un changement de corps d'un builder invalide tout l'aval meme sans
#     changement d'entrees - le piege de la fraicheur (#325) est gere
#     nativement par le hash des fonctions importees (Q2) ;
#   - la fraicheur des entrees est PAR CONTENU (trust_timestamps = FALSE) -
#     une modification masquee d'un fichier source est detectee (Q3).
#
# run_pipeline() est supprime avec la publication (#1354) : le graphe est
# l'unique entree producteur.

library(targets)
# Le workflow de dev : le paquet est chargé par pkgload::load_all ICI (dans
# _targets.R) — le suivi d'imports de targets (hash deparse(body) + dépendances
# transitives) hashe les VRAIS corps de fonctions, y compris non exportés
# (le spike 07-loadall-imports.R l'a vérifié).
pkgload::load_all(".", quiet = TRUE)

tar_option_set(
  imports = "lusk",          # suivi de code par fonction (US 3)
  trust_timestamps = FALSE,  # fraîcheur par contenu pour les targets de fichiers (US 5)
  error = "continue"         # un échec aval n'arrête pas le rapport de run (US 7)
)

# La configuration du run (ADR-0004) : le mode (full = local, cron = runner)
# et les chemins sont lus dans l'environnement — le cron les câblera
# explicitement (étape 5 du port), les tests pointent des répertoires
# temporaires. Défauts : full, cache du dépôt, home public du payload.
MODE_RUN <- Sys.getenv("LUSK_MODE", unset = "full")
CACHE_RUN <- Sys.getenv("LUSK_CACHE", unset = "data/raw")
SORTIE_RUN <- Sys.getenv("LUSK_SORTIE", unset = "../public/data")

# THEMES_RUN : les CINQ descripteurs — LA donnée du graphe. LUSK_THEMES
# restreint le run à un sous-ensemble (le cron slow-clock de Mobilité, les
# tests byte-identical un thème à la fois) ; vide = les cinq. Issue #1424 S2 :
# les téléchargements ne sont plus par thème — `grappe_sources` (ci-dessous,
# assemblée en bas de script) génère UNE cible `source_<id>` et UNE cible de
# fichier `fichier_<id>` par source du registre, pour exactement les ids que
# les grappes sélectionnées consomment (plus le référentiel partagé, toujours
# câblé) ; les commandes résolvent leur ligne par `sources_pour(<id>)` — une
# source ajoutée au registre invalide sa seule cible et son aval direct.
THEMES_RUN <- list(
  demographie = theme_demographie(),
  habitat = theme_habitat(),
  economie = theme_economie(),
  mobilite = theme_mobilite(),
  milieux = theme_milieux()
)
selection <- Sys.getenv("LUSK_THEMES", unset = "")
selection_complete <- !nzchar(selection)
if (nzchar(selection)) {
  selection <- strsplit(selection, ",")[[1L]]
  inconnus <- setdiff(selection, names(THEMES_RUN))
  if (length(inconnus) > 0) {
    stop("LUSK_THEMES : thème(s) inconnu(s) : ",
         paste(inconnus, collapse = ", "), ".", call. = FALSE)
  }
  THEMES_RUN <- THEMES_RUN[selection]
}

# Les symboles PAR SOURCE (issue #1424 S2). Le nom d'une cible est
# `source_<id>` / `fichier_<id>` — les deux ids à trait d'union du registre
# (`bornes-recharges`, `stationnement-velo`) y deviennent `bornes_recharges`
# / `stationnement_velo` : un trait d'union ne peut pas vivre dans un symbole
# R nu (il se lirait comme une soustraction dans les commandes). Les ids
# sources eux-mêmes restent inchangés partout où ils sont des DONNÉES
# (registre, commandes `sources_pour(...)`, digests).
suffixe_source_cible <- function(id) {
  gsub("-", "_", as.character(id), fixed = TRUE)
}
symbole_source_telechargee <- function(id) {
  as.name(paste0("source_", suffixe_source_cible(id)))
}
symbole_fichier <- function(id) {
  as.name(paste0("fichier_", suffixe_source_cible(id)))
}

# grappe_sources ------------------------------------------------------------------
# UNE boucle sur le registre (issue #1424 S2, design §3.2) : par id,
# `source_<id>` télécharge la ligne unique (`download_sources` sur le
# sous-ensemble à une ligne, le mode cron/full d'ADR-0004 est transmis tel
# quel — `download_sources` saute les sources « manuel » en cron, comme
# avant) et `fichier_<id>` (format = "file", fraîcheur PAR CONTENU) rend le
# chemin du fichier du cache, ordonné après son téléchargement. Le
# sous-ensemble est résolu à l'EXÉCUTION par `sources_pour(<id>)` (appel par
# symbole, hashé par targets) — `sources_pour(ids)` à la construction valide
# l'exact-cover bruyamment (un id retiré ou inconnu arrête la construction
# du graphe, jamais un run). Remplace les ex-`sources_<thème>` /
# `fichiers_<thème>`, les téléchargements des blocs Programmes et les
# téléchargements bespoke des classifications/appartenances partagées.
grappe_sources <- function(ids, mode = MODE_RUN, cache = CACHE_RUN) {
  registre <- sources_pour(ids)
  cibles <- list()
  for (id in registre$id) {
    source_sym <- symbole_source_telechargee(id)
    cibles <- c(cibles, list(
      tar_target_raw(
        as.character(source_sym),
        bquote(download_sources(sources_pour(.(id)), cache = .(cache),
                                mode = .(mode)))
      ),
      tar_target_raw(
        as.character(symbole_fichier(id)),
        bquote({
          .(source_sym)
          file.path(.(cache), sources_pour(.(id))$fichier[[1L]])
        }),
        format = "file"
      )
    ))
  }
  cibles
}

# Le canon des noms publics EPCI — une épingle suivie PAR CONTENU, partagée par
# tous les thèmes. Chaque target de compute/publication qui rend la référence
# des territoires en dépend explicitement ; une mise à jour du snapshot rejoue
# les publications sans rendre le graphe dépendant d'un appel réseau.
fichier_epci_geo_api_cible <- tar_target_raw(
  "fichier_epci_geo_api",
  bquote(system.file("extdata", .(EPCI_GEO_API_FICHIER), package = "lusk")),
  format = "file"
)
fichier_epci_geo_api_sym <- as.name("fichier_epci_geo_api")

# La grille INSEE de densité communale est une entrée PARTAGÉE du référentiel
# territorial, indépendante des thèmes. Une cible dédiée la télécharge et la
# lit une seule fois ; chaque publication dépend ensuite de cette table afin
# qu'un run limité à un thème ne puisse publier une référence sans classe.
# Issue #1424 S2 : le téléchargement et le fichier suivi vivent dans la
# grappe par source (`source_classe_densite_communale` /
# `fichier_classe_densite_communale`, assemblée en bas de script) — cette
# cible ne fait que LIRE le fichier tracé.
fichier_classe_densite_sym <- symbole_fichier("classe_densite_communale")
classes_densite_cible <- tar_target_raw(
  "classes_densite",
  bquote({
    .(fichier_classe_densite_sym)
    lire_classes_densite(.(fichier_classe_densite_sym))
  })
)
classes_densite_sym <- as.name("classes_densite")

# #1041 : la liste littorale DREAL est la SECONDE entrée partagée du référentiel
# territorial, indépendante des thèmes. Mêmes garanties que la grille de densité :
# téléchargée et lue une seule fois, chaque publication de référence en dépend.
fichier_classe_littorale_sym <- symbole_fichier("classe_littorale_communale")
classes_littoral_cible <- tar_target_raw(
  "classes_littoral",
  bquote({
    .(fichier_classe_littorale_sym)
    lire_classes_littoral(.(fichier_classe_littorale_sym))
  })
)
classes_littoral_sym <- as.name("classes_littoral")

# #1397 PR1 : les quatre appartenances géographiques INSEE (AAV2020, UU2020,
# BV2022, ZE2020) sont la TROISIÈME entrée partagée du référentiel
# territorial. Mêmes garanties que densité/littoral : téléchargées une fois
# (manifeste dérivé du descripteur unique), lues une fois, et la référence
# canonique en dépend par symbole — un zip épinglé absent est une erreur
# nommée de `lire_appartenances()`, jamais une référence amputée.
# Même mécanique (S2) : les quatre zips épinglés sont téléchargés et suivis
# par `source_<id>` / `fichier_<id>` — les lectures ordonnent sur leurs
# fichiers par contenu, une par département de zonage jamais touché ne
# rejoue pas les autres.
fichiers_appartenances_syms <- lapply(MANIFEST_APPARTENANCES$id, symbole_fichier)
appartenances_cible <- tar_target_raw(
  "appartenances_geographiques",
  as.call(c(list(as.name("{")), fichiers_appartenances_syms,
            list(bquote(lire_appartenances(.(CACHE_RUN))))))
)
appartenances_sym <- as.name("appartenances_geographiques")

# #1399 PR1 : les feuilles zonage (AAV2020/UU2020/BV2022) des mêmes zips
# épinglés — les libellés des lignes zonage de la référence. Lues une fois,
# elles entrent dans la dimension par le même symbole que les compositions.
zones_appartenances_cible <- tar_target_raw(
  "zones_appartenances",
  as.call(c(list(as.name("{")), fichiers_appartenances_syms,
            list(bquote(lire_zones_appartenances(.(CACHE_RUN))))))
)
zones_appartenances_sym <- as.name("zones_appartenances")

# #1056 (option B) : la référence des territoires est une DIMENSION construite
# UNE fois depuis la base INSEE épinglée (1 202 communes, îles incluses), les
# deux classifications et le canon des noms publics — indépendamment des faits
# du thème. Chaque publication de payload reçoit CETTE projection, jamais le
# miroir de ses propres lignes : la référence est byte-identique d'un thème à
# l'autre, même quand Milieux n'a que 1 200 communes de faits.
reference_canonique_cible <- tar_target_raw(
  "reference_canonique",
  bquote({
    fichier_epci_extrait
    fichier_epci_geo_api
    classes_densite
    classes_littoral
    appartenances_geographiques
    zones_appartenances
    reference_territoires_canonique(
      lire_epci(fichier_epci_extrait),
      classes_densite = classes_densite,
      classes_littoral = classes_littoral,
      appartenances_geographiques = appartenances_geographiques,
      zones_appartenances = zones_appartenances,
      noms_epci_geo_api = lire_noms_epci_geo_api(fichier_epci_geo_api)
    )
  })
)
reference_canonique_sym <- as.name("reference_canonique")

# #1358 PR2 : la Référence territoriale vivante en Forme commune v2, produite
# depuis la référence canonique ci-dessus (aucun recalcul : l'adaptateur et
# l'écrivain de reference_v2.R emballent cette sortie). Le symbole
# `reference_canonique` seul dans le corps est la dépendance ; l'écrivain est
# appelé par symbole, jamais via un descripteur (discipline by-symbol du
# graphe). La publication en base n'est PAS une cible : `publish-reference`
# reste une commande explicite de l'owner (scripts/publication_v2.R), pour
# que `tar_make()` n'écrive jamais en base.
forme_reference_cible <- tar_target_raw(
  "forme_reference_territoires",
  bquote({
    reference_canonique
    ecrire_reference_v2(reference_v2_depuis_canonique(reference_canonique))$chemin
  }),
  format = "file"
)

# attributs_nuls -----------------------------------------------------------------
# Le corps d'une fonction chargée par parse() porte des attributs de source
# (srcref, srcfile, wholeSrcref — en surface ET sur les éléments imbriqués)
# qui diffèrent entre deux chargements du même fichier : les comparer ferait
# échouer identical() sur deux générations d'un même corps. On les retire
# RÉCURSIVEMENT pour comparer l'arbre de parse nu.
attributs_nuls <- function(x) {
  if (is.call(x) || is.pairlist(x)) {
    attributes(x) <- NULL
    # Issue #341 : le parser R stocke la srcref d'une fonction anonyme comme
    # QUATRIÈME ÉLÉMENT de l'appel `function` (jamais un attribut) — elle
    # porte un srcfile (un environnement) qui diffère entre deux chargements
    # du même fichier : comparer deux générations d'un corps qui contient une
    # fonction anonyme (construire_donnees_mobilite) échouerait. On la retire
    # AVANT la boucle (l'arbre rétrécit, mais seq_along est recalculé après —
    # pas de dépassement) ; deparse l'ignore, l'arbre de parse nu est intact.
    if (is.call(x) && length(x) == 4L &&
        identical(x[[1L]], as.name("function")) &&
        inherits(x[[4L]], "srcref")) {
      x[[4L]] <- NULL
    }
    for (i in seq_along(x)) {
      # Issue #351 : un enfant NULL (les formals vides d'une fonction anonyme
      # `function() ...` — le seam `metadata` de #311, mais toute fonction
      # anonyme du paquet passe par là) ne doit PAS être affecté : en R,
      # `x[[i]] <- NULL` RETIRE l'élément de l'appel, l'arbre rétrécit et le
      # seq_along(x) précalculé dépasse (subscript out of bounds). On garde le
      # nœud tel quel — l'arbre de parse nu est préservé (un enfant NULL reste
      # NULL, deparse produit la même forme).
      # Issue #341 : une FENTE VIDE (x[i, ] — l'index manquant d'un subscript
      # à virgule, des corps comme construire_donnees_programmes) est
      # l'argument manquant R_MissingArg : y récurser forcerait la promesse et
      # lèverait « argument manquant ». On la garde telle quelle — elle fait
      # partie de l'arbre de parse, les deux générations la portent.
      if (identical(x[[i]], quote(expr = ))) next
      enfant <- attributs_nuls(x[[i]])
      if (is.null(enfant)) next
      x[[i]] <- enfant
    }
  }
  x
}

# meme_fonction_paquet ----------------------------------------------------------
# Deux chargements du même paquet (le pkgload::load_all de _targets.R alors
# que le paquet est déjà chargé — le contexte testthat, où tar_make est appelé
# depuis un environnement dont la chaîne parentale atteint l'ANCIENNE
# génération du namespace) produisent deux générations : les fonctions sont
# les mêmes (formals + arbre de parse) mais ni identical() ni une comparaison
# de corps brute ne les reconnaissent (srcref). Le test : même package (le
# nom du namespace de l'environnement), mêmes formals, même arbre de parse.
meme_fonction_paquet <- function(a, b, paquet) {
  is.function(a) && is.function(b) &&
    environmentName(environment(a)) == paquet &&
    environmentName(environment(b)) == paquet &&
    identical(formals(a), formals(b)) &&
    identical(attributs_nuls(body(a)), attributs_nuls(body(b)))
}

# symbole_ns --------------------------------------------------------------------
# La pièce du thème comme SYMBOLE du namespace du paquet. Les commandes du
# graphe appellent les fonctions PAR SYMBOLE (construire_donnees_brut(cache = …),
# jamais theme_demographie()$construire_donnees) : le suivi d'imports hashe le
# corps de la fonction référencée. Une référence via `$` échapperait au graphe
# d'appels de codetools (le corps n'apparaîtrait dans aucune commande) et, pire,
# référencer le descripteur entier comme hub invaliderait TOUTES les commandes
# au premier changement d'une pièce — cassant Q1. On retrouve le nom du
# namespace dont l'objet EST la pièce (les descripteurs pointent les fonctions
# du paquet — meme_fonction_paquet les reconnaît à travers les générations).
symbole_ns <- function(piece, paquet = "lusk") {
  ns <- asNamespace(paquet)
  noms <- ls(ns, all.names = TRUE)
  noms <- noms[vapply(noms, function(nom) {
    candidat <- get(nom, envir = ns, inherits = FALSE)
    identical(candidat, piece) || meme_fonction_paquet(candidat, piece, paquet)
  }, logical(1))]
  if (length(noms) != 1L) {
    stop("Pièce du thème introuvable ou ambiguë dans le namespace ", paquet,
         " : ", paste(noms, collapse = ", "), call. = FALSE)
  }
  as.name(noms[[1L]])
}

# grappe_theme ------------------------------------------------------------------
# La grappe d'UN thème - construite depuis SON descripteur : download (mode
# full/cron préservé, idempotent) -> fichiers du cache brut (fraîcheur par
# contenu) -> construire -> vintages -> [raccordement].
# Depuis #1354 aucune publication n'est câblée ici (payloads, métadonnées,
# rapports) : le graphe ne produit plus que des faits et leurs verrous.
# #1362 PR3 : la branche payload classique est retirée — plus AUCUN thème
# du graphe n'a de target payload_<thème> ici : les thèmes `publier`
# (Mobilité, issue #97) produisent leur payload par leur seam propre
# (sans écriture depuis #1354), les thèmes `forme_commune_v2` (Habitat
# #1361, Démographie #1359, Économie #1360, Milieux #1362) publient des
# formes communes v2 (grappe_formes_communes). Le dispatch restant est
# celui de la SIGNATURE de `vintages` (issue #19) : le cache atteint le
# builder qui le déclare (vintages_habitat lit la date de pull des DPE sur
# le mtime du cache) - dispatch sur formals(), jamais sur les noms.
grappe_theme <- function(theme = THEMES_RUN[[1L]], mode = MODE_RUN,
                         cache = CACHE_RUN) {
  nom <- theme$theme
  construire <- symbole_ns(theme$construire_donnees)
  vintages_fn <- symbole_ns(theme$vintages)

  # Issue #1424 S2 : plus de téléchargement par thème dans cette grappe — les
  # `source_<id>` / `fichier_<id>` vivent dans `grappe_sources` (assemblée
  # pour exactement les ids des thèmes sélectionnés). Le brut et la table
  # des vintages dépendent des `fichier_<id>` de LEUR sous-ensemble : la
  # fraîcheur est par source, un octet modifié n'invalide plus que ses
  # consommateurs directs.
  ids_sources <- as.character(theme$manifest$id)
  fichiers <- lapply(ids_sources, symbole_fichier)
  brut <- as.name(paste0("brut_", nom))
  vintages <- as.name(paste0("vintages_table_", nom))

  # construire : le builder du thème, appelé par son SYMBOLE — un changement
  # de corps invalide tout l'aval même sans changement d'entrées (Q2).
  commande_brut <- as.call(c(
    list(as.name("{")), fichiers,
    list(bquote(.(construire)(cache = .(cache))))
  ))

  # vintages : le builder du thème prend le cache seulement s'il le déclare -
  # le dispatch sur la signature, à l'identique de run_pipeline (Démographie
  # n'en prend pas, Habitat lit les dates de pull DPE sur le cache).
  appel_vintages <- if ("cache" %in% names(formals(theme$vintages))) {
    bquote(.(vintages_fn)(cache = .(cache)))
  } else {
    bquote(.(vintages_fn)())
  }
  # Issue #1114 : la table des vintages court APRÈS la résolution des octets de
  # SES sources. Les `fichier_<id>` ordonnent les téléchargements (les
  # sidecars `data/.digests-cache/*.json` sont des entrées NON suivies) et
  # portent la fraîcheur PAR CONTENU — la table rejoue quand leurs octets
  # changent. Le garde, nourri du sous-ensemble du REGISTRE
  # (`sources_pour(ids)`), échoue fort si une base dérivée n'a ni lock ni
  # sidecar valide : jamais un littéral de manifeste publié pour une source
  # roulante.
  commande_vintages <- as.call(c(
    list(as.name("{")), fichiers,
    list(
      bquote(table_vintages <- .(appel_vintages)),
      bquote(verifier_vintages_attestees(
        table_vintages, sources_pour(.(ids_sources)), cache = .(cache))),
      as.name("table_vintages")
    )
  ))

  grappe <- list(
    tar_target_raw(as.character(brut), commande_brut),
    tar_target_raw(as.character(vintages), commande_vintages)
  )

  # LE RACCORDEMENT NATIONAL (#728) : les pins versionnés du package (enveloppe,
  # matrice OD dirigée et population) sont suivis par contenu. Le target valide
  # le corpus versionné et renvoie son chemin; aucun feed, préparation ou
  # routage n'est reconstruit à l'exécution. La cible aval calcule les courbes
  # depuis les seuls octets épinglés.
  #
  # LE CRON SAUTE LA CHAÎNE (le même mode que les sources « manuel »,
  # ADR-0004) : en mode cron la cible porte cue mode = "never" — jamais
  # évaluée, jamais payée par l'horloge légère ; sa valeur (et celle de tout
  # l'aval qui en dépend) reste celle du dernier run manuel. Le corpus épinglé
  # est BYTE-VÉRIFIÉ par lire_artefact_raccordement_national (empreintes de
  # l'enveloppe et de la matrice) : une épingle altérée est refusée par ce
  # contrat, jamais republiée en silence depuis une autre matrice.
  if (!is.null(theme$raccordement)) {
    pin_enveloppe <- as.name(paste0("pin_raccordement_national_enveloppe_", nom))
    pin_matrice <- as.name(paste0("pin_raccordement_national_matrice_", nom))
    pin_population <- as.name(paste0("pin_population_", nom))
    cible_raccordement <- as.name(paste0("raccordement_", nom))
    # Revue #1428 P-1 : cette cible ne dépend QUE de ses trois épingles — elle
    # calcule depuis les seuls octets épinglés du package et ne lit aucun
    # fichier du cache. La fraîcheur des sources du thème est portée par
    # `brut_<nom>` / `vintages_table_<nom>`, pas ici.
    corps_raccordement <- bquote({
          .(pin_enveloppe)
          .(pin_matrice)
          .(pin_population)
          artefact <- lire_artefact_raccordement_national(
            chemin_enveloppe = .(pin_enveloppe), chemin_matrice = .(pin_matrice))
          stopifnot(nrow(artefact$calculation$commune_curves) ==
                      length(RECETTE_RACCORDEMENT_NATIONAL$grille_publication_min) *
                      nrow(artefact$membership))
          .(pin_enveloppe)
        })
    grappe <- c(grappe, list(
      tar_target_raw(
        as.character(pin_enveloppe),
        bquote(system.file("extdata", RACCORDEMENT_NATIONAL_ENVELOPPE_FICHIER,
                           package = "lusk")),
        format = "file"
      ),
      tar_target_raw(
        as.character(pin_matrice),
        bquote(system.file("extdata", RACCORDEMENT_NATIONAL_MATRICE_FICHIER,
                           package = "lusk")),
        format = "file"
      ),
      tar_target_raw(
        as.character(pin_population),
        bquote(system.file("extdata", POPULATION_RACCORDEMENT_FICHIER,
                           package = "lusk")),
        format = "file"
      ),
      tar_target_raw(
        as.character(cible_raccordement),
        corps_raccordement,
        format = "file",
        cue = if (identical(mode, "cron")) {
          tar_cue(mode = "never")
        } else {
          tar_cue()
        }
      )
    ))
  }

  grappe
}

# grappe_formes_communes ---------------------------------------------------------
# #1361 PR2 (ADR-0053), généralisée #1359 PR2 : les formes communes v2 d'un
# thème producteur, en deux couches comme le producteur (#1356 Q8 révisé) :
#   - `agregats_<slug>` : l'intermédiaire territorial PARTAGÉ, calculé UNE
#     fois par symbole depuis `brut_<slug>` — un changement de corps de
#     l'agrégateur invalide lui seul, jamais les téléchargements amont ;
#   - une cible de fichier `forme_<resource_id>` par ressource du registre
#     du thème (`ids_ressources_registre("habitat")`, `ids_ressources_registre("demographie")`) : la
#     commande nomme ses trois entrées comme symboles (`agregats_<slug>`,
#     `forme_reference_territoires`, `vintages_table_<slug>`), lit le jeu
#     d'alignement dans le FICHIER de référence publié
#     (`lire_reference_v2_jeu`), appelle le builder de la ressource PAR
#     SYMBOLE (`ressource_<id>`, inséré par bquote comme l'appel payload de
#     grappe_theme — le suivi d'imports hashe son corps), puis l'écrivain
#     unique `ecrire_forme_commune()` (data/formes_communes/<id>/). La
#     publication en base n'est PAS une cible : `publish` reste une commande
#     explicite de l'owner, pour que `tar_make()` n'écrive jamais en base
#     (même discipline que `forme_reference_territoires` ci-dessus).
# Habitat (#1361), Démographie (#1359) et Milieux (#1362 PR2) ont exactement
# cette forme — seuls le slug (préfixes des cibles), le SYMBOLE de
# l'agrégateur couche 1 (`construire_territoires_habitat` /
# `build_territoires` / `construire_territoires_milieux`, tous un argument :
# le brut du thème) et le registre des ressources varient. Une seule grappe
# paramétrée par ces trois faits : aucun second mécanisme.
# Économie (#1360 PR2, Q-E6) : son agrégateur couche 1b a besoin, outre le
# brut, de la base EPCI et des artefacts épinglés EGSS / NAF→A17 — des
# entrées SUPPLÉMENTAIRES NOMMÉES (`entrees_agregateur`, liste nommée de
# SYMBOLES de cibles, jamais d'expressions ni de chemins : un symbole nommé
# est passé comme argument nommé de l'agrégateur ET porte la dépendance au
# graphe). Le paramètre est générique — demain l'appartenance à un zonage
# (#1399) s'y branche de la même façon, sans mécanisme propre à l'EPCI.
# Défaut `list()` : la commande `agregats_<slug>` est alors BYTE-IDENTIQUE
# à celle d'habitat/démographie avant généralisation (épinglé par les
# tests de graphe #1360 PR2). Les cibles relais que nomment les symboles
# supplémentaires sont créées par le site de câblage du thème
# (`entrees_agregats_economie` ci-dessous pour l'économie).
# Les targets payload v1 d'habitat, de démographie, d'économie et de
# milieux n'existent plus : leurs descripteurs déclarent le trait
# `forme_commune_v2` (#1361 PR3, #1359 PR3, #1360 PR3 — pour l'économie,
# trait et suppression du seam `publier` sont atomiques, cf.
# theme_economie()). La branche payload classique de grappe_theme est
# supprimée (#1362 PR3, milieux dernier thème classique) : le trait est
# DÉCLARATIF depuis — asserté par les tests de forme exacte, non lu par
# le dispatch de production.
# Pour milieux (sans entrée supplémentaire) : l'agrégateur ne lit que
# `brut_milieux`, dont les entrées du manifeste (archives OCS-GE/patchs,
# base EPCI) sont déjà suivies par les `fichier_<id>` de Milieux (deux lectures
# géométriques hors manifeste préexistantes ne le sont pas, cf. design
# #1362 §2.3). Aucune cible de publication en base.
# Chaque grappe n'est câblée que quand son slug est dans le run
# (`"<slug>" %in% names(THEMES_RUN)`, assemblage en bas de script) : un run
# restreint aux autres thèmes ne traîne ni l'intermédiaire ni les formes.
grappe_formes_communes <- function(slug, agregateur, ressources,
                                   entrees_agregateur = list()) {
  if (!is.list(entrees_agregateur)) {
    stop("grappe_formes_communes — entrees_agregateur doit être une liste ",
         "nommée de symboles de cibles (nom = paramètre de l'agrégateur).",
         call. = FALSE)
  }
  if (length(entrees_agregateur)) {
    noms_entrees <- names(entrees_agregateur)
    if (is.null(noms_entrees) || any(!nzchar(noms_entrees)) ||
        anyDuplicated(noms_entrees) ||
        !all(vapply(entrees_agregateur, is.symbol, logical(1)))) {
      stop("grappe_formes_communes — entrees_agregateur : chaque entrée ",
           "doit être un SYMBOLE nommé (nom unique non vide = paramètre de ",
           "l'agrégateur) ; une expression ou une chaîne échapperait au ",
           "suivi de dépendances de targets.", call. = FALSE)
    }
  }
  agregats <- as.name(paste0("agregats_", slug))
  brut <- as.name(paste0("brut_", slug))
  forme_reference <- as.name("forme_reference_territoires")
  vintages <- as.name(paste0("vintages_table_", slug))

  commande_agregats <- if (!length(entrees_agregateur)) {
    bquote({ .(brut); .(agregateur)(.(brut)) })
  } else {
    appel_agregateur <- as.call(c(list(agregateur, brut),
                                  entrees_agregateur))
    as.call(c(list(as.name("{"), brut), entrees_agregateur,
              list(appel_agregateur)))
  }
  cibles <- list(
    tar_target_raw(
      as.character(agregats),
      commande_agregats
    )
  )
  for (id in ressources) {
    builder <- as.name(paste0("ressource_", id))
    cibles <- c(cibles, list(
      tar_target_raw(
        paste0("forme_", id),
        bquote({
          .(agregats)
          .(forme_reference)
          .(vintages)
          jeu <- lire_reference_v2_jeu(.(forme_reference))
          r <- .(builder)(.(agregats), jeu, .(vintages))
          ecrire_forme_commune(r$cellules, r$descripteur,
                               jeu$ordre_cibles,
                               jeu$types_cibles)$chemin
        }),
        format = "file"
      )
    ))
  }
  cibles
}

# entrees_agregats_economie ------------------------------------------------------
# Les entrées tracées de `construire_agregats_economie` (#1360 PR2,
# obligations de câblage de la revue PR1 #1413) : chaque entrée que
# l'agrégateur consomme est une cible visiblement dépendue au graphe —
#   - `base_epci_economie` : la base EPCI lue par `lire_epci` dans SA
#     commande depuis le fichier extrait partagé (`fichier_epci_extrait`,
#     cible de fichiers déjà câblée pour la référence canonique) — jamais
#     un chemin lu dans l'agrégateur (Q-E6) ;
#   - les artefacts épinglés EGSS / NAF→A17 : leurs CSV inst/extdata sont
#     des cibles format = "file" (`fichier_egss_economie`,
#     `fichier_naf_a17_economie` — le précédent fichier_epci_geo_api et les
#     épingles raccordement de grappe_theme : fraîcheur PAR CONTENU), et
#     les artefacts construits (`artefact_egss_economie`,
#     `correspondance_naf_a17_economie`) reçoivent CE chemin tracé en
#     argument. Les défauts `artefact_egss()` / `artefact_naf_a17()` de
#     l'agrégateur restent pour les appelants hors graphe (tests) : le
#     graphe les passe toujours explicitement, donc aucune lecture de
#     fichier épinglé ne se cache dans la commande agregats_economie.
entrees_agregats_economie <- function() {
  list(
    tar_target_raw(
      "base_epci_economie",
      bquote({ fichier_epci_extrait; lire_epci(fichier_epci_extrait) })
    ),
    tar_target_raw(
      "fichier_egss_economie",
      bquote(system.file("extdata", EGSS_ARTEFACT_FICHIER,
                         package = "lusk")),
      format = "file"
    ),
    tar_target_raw(
      "artefact_egss_economie",
      bquote(artefact_egss(fichier_egss_economie))
    ),
    tar_target_raw(
      "fichier_naf_a17_economie",
      bquote(system.file("extdata", NAF_A17_ARTEFACT_FICHIER,
                         package = "lusk")),
      format = "file"
    ),
    tar_target_raw(
      "correspondance_naf_a17_economie",
      bquote(artefact_naf_a17(fichier_naf_a17_economie))
    )
  )
}

# Les verrous « données réelles » (issue #329 US 13/14 — ticket #342) ----------
# Les blocs « données réelles » de la suite testthat (les verrous de FORMAT
# sur les vrais fichiers du cache, gitignorés) deviennent des targets PILOTÉS
# PAR LEURS ENTRÉES ; LUSK_RUN_REAL est supprimé (variable, helper de skip,
# câblage cron). Chaque verrou = UN target LEAF `verif_<slug>` :
#   - RIEN en aval : l'identité byte-identique du payload est préservée
#     (un verrou n'écrit rien) ;
#   - il rejoue quand (a) SES fichiers bruts changent (les cibles
#     format = "file" à hash de contenu, trust_timestamps = FALSE — le
#     download d'un fichier corrompu ou d'une source modifiée change le hash)
#     ou (b) le corps d'un lecteur/normaliseur change (les vérificateurs sont
#     appelés PAR SYMBOLE via symbole_ns — le suivi d'imports hashe leur corps
#     ET leurs dépendances transitives : toute la chaîne métier est couverte,
#     sans liste déclarée à maintenir) ;
#   - il SAUTE sinon — la vérification réelle n'est plus un flag opt-in à
#     retenir, elle suit la frontière des entrées du graphe ;
#   - un verrou cassé fait ÉCHOUER son target (stop()) — avec error =
#     "continue", le rapport de run s'écrit quand même et le run reste rouge
#     (l'alerte est le câblage cron #343) : une dérive de la donnée réelle est
#     BRUYANTE, jamais un silence.
# La précision du skip suit la forme du verrou (la REGISTRE ci-dessous) :
#   - sur les fichiers bruts directs (table de passage COG, snapshot Geovelo,
#     CSV CONSOENAF, série historique, exports SCDL/ANCT) : le verrou ne
#     dépend QUE de SES sources (`fichier_<id>`, la cible de fichiers PAR
#     SOURCE de la grappe par source, ordonnée après son téléchargement) —
#     jamais de tout le thème ;
#   - sur les tables normalisées (les blocs analytiques Économie, le run
#     complet Milieux, le e2e Mobilité) : le verrou reçoit le BRUT du thème
#     (brut_<theme> — déjà calculé par le graphe, jamais re-dérivé : pas de
#     course d'écriture avec les builders) et suit sa fraîcheur (toutes les
#     sources du thème + ses lecteurs).
#
# Le sweep PRÉ-RELEASE (US 14) : une invalidation EXPLICITE, jamais un flag
# par défaut — revérifier TOUTE la donnée réelle :
#   targets::tar_invalidate(starts_with("verif_"))
#   targets::tar_make()
# (les cibles de fichiers fichier_* et les bruts restent frais — seuls les
# verrous rejouent, sur les fichiers déjà à jour du cache.)

# VERIFICATIONS_RUN -------------------------------------------------------------
# La REGISTRE des verrous : par thème du graphe, la liste des (slug,
# verificateur, entrées). Chaque entrée décrit comment le verrou reçoit SES
# entrées (voir les verifier_*_reel) :
#   - `sur_brut = TRUE` : le verrou reçoit les tables NORMALISÉES du thème
#     (donnees = brut_<theme>, déjà calculé par le graphe) — jamais de
#     re-dérivation ni d'écriture : il suit la fraîcheur du brut du thème
#     (toutes ses sources et ses lecteurs, via les `fichier_<id>` du thème + imports) ;
#   - `args` : la liste nommée des CHEMINS que le verrou lit — nom = le
#     paramètre de la fonction, valeur = l'id de la source du manifeste du
#     grappe par source (cible `fichier_<id>`, à hash de contenu — la
#     précision du skip par source), le sentinelle "epci" (le référentiel
#     partagé extrait, fichier_epci_extrait), "published" (l'artefact de
#     faits du thème conservé selon le contrat publish), ou "cache" (le
#     répertoire cache du graphe, CACHE_RUN, transmis littéralement au
#     verrou qui consomme un seam lisant le cache — jamais dérivé d'un
#     chemin de fichier, #1430). La cible de fichiers
#     passée en ARGUMENT est la dépendance : le manifeste résout les sources ;
#     les autres chemins dérivent du descripteur et du contrat de publication.
VERIFICATIONS_RUN <- list(
  mobilite = list(
    list(slug = "mobilite_passage_cog",
         verifier = verifier_passage_cog_reel,
         args = list(zip = "cog_passage")),
    list(slug = "mobilite_amenagements",
         verifier = verifier_amenagements_cyclables_reel,
         args = list(parquet = "amenagements_cyclables",
                     zip_cog = "cog_passage")),
    list(slug = "mobilite_raccordement",
         verifier = verifier_raccordement_reel,
         # la sentinelle "raccordement" : l'artefact calculé par la cible
         # raccordement_mobilite (le trait du descripteur) — la vérification
         # suit SA fraîcheur, jamais un re-routage ; la cible published porte
         # le JSON effectivement publié, sans refaire tourner le pipeline
         args = list(artefact = "raccordement", payload = "published")),
    list(slug = "mobilite_e2e",
         verifier = verifier_mobilite_e2e_reel,
         sur_brut = TRUE,
         # la sentinelle "cache" : le répertoire cache du graphe (CACHE_RUN),
         # transmis littéralement — le seam de référence lit ses épingles
         # dedans ; jamais dérivé de `base_epci` (#1430, layout #1381)
         args = list(base_epci = "epci",
                     raccordement = "raccordement",
                     cache = "cache"))
  ),
  milieux = list(
    list(slug = "milieux_consoenaf",
         verifier = verifier_consoenaf_reel,
         args = list(fichier = "consoenaf")),
    list(slug = "milieux_serie_historique",
         verifier = verifier_serie_historique_reel,
         args = list(zip = "serie_historique")),
    # #1362 PR3 : milieux_histoires est retravaillé en milieux_agregats —
    # plus d'Histoire à verrouiller (compute_histoires_milieux supprimé) ;
    # le verrou lit les agregats (couverture, fenêtre, positivité des
    # états, non-négativité des consommations). Les deux verrous sources
    # ci-dessus gardent leurs sujets couche 1a inchangés.
    list(slug = "milieux_agregats",
         verifier = verifier_milieux_agregats_reel,
         sur_brut = TRUE)
  ),
  # #1360 PR3 : sept verrous économie à l'origine ; quatre sont retirés
  # avec leur sujet supprimé — dortoir (Q-E5), LQ SIRENE, LQ-Flores et
  # rangs (Q-E4, l'app les calcule depuis structure_etablissements).
  # economie_chomage et economie_eco_activites restent inchangés (leurs
  # builders couche 1b survivent) ; economie_e2e est retravaillé sur les
  # agregats v2 (plus de payload à compter).
  economie = list(
    list(slug = "economie_chomage",
         verifier = verifier_chomage_economie_reel,
         sur_brut = TRUE),
    list(slug = "economie_eco_activites",
         verifier = verifier_eco_activites_economie_reel,
         sur_brut = TRUE),
    list(slug = "economie_e2e",
         verifier = verifier_economie_e2e_reel,
         sur_brut = TRUE,
         args = list(base_epci = "epci"))
  )
)

# VERIFICATIONS_PROGRAMMES -------------------------------------------------------
# Les verrous des sources du thème Programmes (hors DAG des CINQ thèmes : les
# parquets canoniques sont publiés par la chaîne programmes_publication,
# #343 — le bloc des verrous, lui, ne fait que TÉLÉCHARGER et VÉRIFIER). Câblés
# sur le run COMPLET SEULEMENT (LUSK_THEMES vide — le cron) : le graphe
# télécharge alors les six sources du manifeste complet (grappe par source) et
# les verrous les vérifient ; un run restreint ne force rien de tout cela.
# `args` suit la même convention que VERIFICATIONS_RUN (nom du paramètre -> id
# du manifeste ou "epci").
VERIFICATIONS_PROGRAMMES <- list(
  list(slug = "subventions",
       verifier = verifier_subventions_reel,
       args = list(scdl = "subventions_scdl",
                   base_epci = "epci")),
  list(slug = "programmes",
       verifier = verifier_programmes_reel,
       args = list(acv = "acv",
                   pvd = "pvd",
                   crte = "crte",
                   ti = "territoires_industrie",
                   ort = "ort",
                   scdl = "subventions_scdl",
                   base_epci = "epci"))
)

# Issue #1424 S2 : la cible de fichiers d'UNE source n'est plus fabriquée par
# verrou (`fichier_<thème>_<id>`, ordonnée après `sources_<thème>`) — c'est
# la cible `fichier_<id>` de la grappe par source, partagée entre tous ses
# consommateurs. Les verrous ci-dessous la nomment directement comme
# argument (le symbole EST la dépendance).

# verifications_theme -----------------------------------------------------------
# Les cibles de vérification d'UN thème du graphe (la REGISTRE) : le verrou
# reçoit SES entrées en ARGUMENTS - les cibles de fichiers PAR SOURCE de la
# grappe par source (`fichier_<id>`, issue #1424 S2 — plus de cible fabriquée
# par verrou), ou le brut du thème (`sur_brut`), ou le référentiel partagé
# (la sentinelle "epci"), ou le Parquet de faits COMMIS (la sentinelle
# "published", lue sans dépendre d'un écrivain depuis #1354). Passer la cible
# en argument EST la dépendance.
verifications_theme <- function(theme, cache = CACHE_RUN, sortie = SORTIE_RUN) {
  spec <- VERIFICATIONS_RUN[[theme$theme]]
  if (is.null(spec)) return(list())
  cibles <- list()
  for (v in spec) {
    fn_sym <- symbole_ns(v$verifier)
    appels <- list()
    if (isTRUE(v$sur_brut)) {
      appels[["donnees"]] <- as.name(paste0("brut_", theme$theme))
    }
    for (param in names(v$args)) {
      id <- v$args[[param]]
      if (identical(id, "epci")) {
        appels[[param]] <- as.name("fichier_epci_extrait")
      } else if (identical(id, "raccordement")) {
        # la sentinelle du raccordement : la cible du trait rend le CHEMIN de
        # l'épingle versionnée (format = "file", #728) — le verrou reçoit ce
        # fichier et le résout avec chemin_enveloppe_raccordement, jamais en
        # le traitant comme un répertoire (#1070). La vérification suit SA
        # fraîcheur.
        appels[[param]] <- as.name(paste0("raccordement_", theme$theme))
      } else if (identical(id, "published")) {
        # La cible de publication n'existe plus (#1354) : le verrou lit le
        # Parquet Mobilite COMMIS et fige, sans dependre d'un ecrivain.
        appels[[param]] <- file.path(sortie, paste0("indicateurs_", theme$theme, ".parquet"))
      } else if (identical(id, "cache")) {
        # la sentinelle du cache : le répertoire cache DU GRAPHE, transmis
        # littéralement (même mécanique que "published" ci-dessus) — le
        # verrou qui consomme un seam lisant le cache reçoit CE chemin pour
        # tout LUSK_CACHE, jamais un nom deviné ni dérivé d'un fichier (#1430).
        appels[[param]] <- cache
      } else {
        appels[[param]] <- symbole_fichier(id)
      }
    }
    # Issue #1103 : le verrou est enveloppé — une dérive de données est
    # RAPPORTÉE (non fatale), une entrée identique avec sortie modifiée est une
    # RÉGRESSION DE CODE (fatale). Les ids d'entrée viennent de la REGISTRE.
    ids_sources <- sources_verification(v, theme$manifest)
    commande <- as.call(list(
      as.name("verifier_avec_attribution"),
      fn_sym,
      as.call(c(list(as.name("list")), appels)),
      ids_sources,
      cache,
      sortie
    ))
    cibles <- c(cibles, list(
      tar_target_raw(paste0("verif_", v$slug), commande)
    ))
  }
  cibles
}

# verifications_programmes -------------------------------------------------------
# Les cibles de vérification du thème Programmes (hors DAG) : les verrous LEAF
# reçoivent leurs chemins en arguments — les cibles `fichier_<id>` de la
# grappe par source (issue #1424 S2 : plus de téléchargement bespoke
# `sources_programmes` ni de fichiers `fichier_programmes_<id>`), la même
# mécanique que verifications_theme, sans grappe.
verifications_programmes <- function(cache = CACHE_RUN,
                                     sortie = SORTIE_RUN) {
  cibles <- list()
  for (v in VERIFICATIONS_PROGRAMMES) {
    fn_sym <- symbole_ns(v$verifier)
    appels <- list()
    for (param in names(v$args)) {
      id <- v$args[[param]]
      if (identical(id, "epci")) {
        appels[[param]] <- as.name("fichier_epci_extrait")
      } else {
        appels[[param]] <- symbole_fichier(id)
      }
    }
    ids_sources <- sources_verification(v, MANIFEST_PROGRAMMES_COMPLET)
    commande <- as.call(list(
      as.name("verifier_avec_attribution"),
      fn_sym,
      as.call(c(list(as.name("list")), appels)),
      ids_sources,
      cache,
      sortie
    ))
    cibles <- c(cibles, list(
      tar_target_raw(paste0("verif_", v$slug), commande)
    ))
  }
  cibles
}

# programmes_publication -------------------------------------------------------
# La publication du payload PARTAGÉ programmes (ADR-0013) dans le graphe : le
# thème Programmes n'est pas un thème de THEMES_RUN (les CINQ thèmes du
# payload par-thème — la porte byte-identical) mais le run COMPLET (le cron,
# #343) publie SES parquets par table : programmes_membres.parquet +
# programmes_subventions.parquet (ecrire_parquets_programmes, le contrat
# « 404 = table absente » ; la projection JSON programmes.json est retirée
# depuis #893). Le
# téléchargement est celui de la grappe par source (les `fichier_<id>` des
# six sources du manifeste complet, fraîcheur PAR CONTENU — une source
# modifiée invalide le brut et la publication, sans jamais toucher au
# payload des cinq thèmes) ; la chaîne ajoute :
#   - brut_programmes : construire_donnees_programmes, appelé PAR SYMBOLE
#     (le suivi d'imports hashe son corps et ses dépendances transitives) ;
#   - vintages_table_programmes : vintages_programmes (la projection
#     générique depuis le manifeste complet, SCDL comprise) — la table que la
#     fusion PARTAGÉE des vintages upsert, au même rang que le cron séquentiel
#     (issue #178) ;
#   - publie_programmes : le seam publier_programmes appelé PAR SYMBOLE avec
#     la MÊME forme d'appel que publie_theme (brut, cache, vintages, sortie —
#     l'identité byte-identique avec run_pipeline(theme = theme_programmes())).
#     La dépendance sur fichier_epci_extrait ordonne l'extraction du
#     référentiel partagé que le seam lit PAR CHEMIN
#     (data/extracted/EPCI_au_01-01-2025.xlsx, à côté du cache) ; sortie_analytiques garde SON
#     défaut (dirname(cache)/processed/programmes — le même rangement que
#     run_pipeline).
# Câblée sur le run COMPLET SEULEMENT (LUSK_THEMES vide — le cron), le même
# trait que les verrous VERIFICATIONS_PROGRAMMES : un run restreint ne force
# rien de tout cela. La chaîne est LEAF : rien des CINQ thèmes n'en dépend —
# la publication programmes ne peut pas invalider le payload des cinq thèmes.
programmes_publication <- function(cache = CACHE_RUN, sortie = SORTIE_RUN) {
  theme <- theme_programmes()
  construire <- symbole_ns(theme$construire_donnees)
  vintages_fn <- symbole_ns(theme$vintages)
  publier_fn <- symbole_ns(theme$publier)
  # Issue #1424 S2 : seuls les TÉLÉCHARGEMENTS changent ici — les six sources
  # du manifeste complet vivent dans la grappe par source (`fichier_<id>`) ;
  # la chaîne bespoke (brut, vintages, seam) garde sa forme d'appel.
  ids_sources <- as.character(MANIFEST_PROGRAMMES_COMPLET$id)
  fichiers <- lapply(ids_sources, symbole_fichier)
  list(
    tar_target_raw(
      "brut_programmes",
      as.call(c(
        list(as.name("{")), fichiers,
        list(bquote(.(construire)(cache = .(cache))))
      ))
    ),
    # Issue #1114 : la table Programmes court APRÈS ses propres téléchargements
    # et rejoue au changement d'octets (les `fichier_<id>`, fraîcheur par
    # contenu). Le cache est threadé jusqu'au builder pour lire les sidecars,
    # le garde — nourri du sous-ensemble du registre — échoue fort sur une
    # base dérivée non attestée.
    tar_target_raw("vintages_table_programmes", as.call(c(
      list(as.name("{")), fichiers,
      list(
        bquote(table_vintages <- .(vintages_fn)(cache = .(cache))),
        bquote(verifier_vintages_attestees(
          table_vintages, sources_pour(.(ids_sources)), cache = .(cache))),
        as.name("table_vintages")
      )
    ))),
    tar_target_raw(
      "publie_programmes",
      bquote({
        fichier_epci_extrait
        .(publier_fn)(brut_programmes, cache = .(cache),
                      vintages = vintages_table_programmes,
                      sortie = .(sortie))
      })
    )
  )
}

# construire_fichier_epci_extrait ------------------------------------------------
# Le référentiel partagé des EPCI EXTRAIT (data/extracted/, à côté du cache) :
# la base transversale que les normalisateurs lisent dans le cache (déclarée
# sous son zip par les manifestes Démographie/Habitat/Milieux — JAMAIS une
# source Économie/Mobilité/Programmes). Le target de fichiers la suit PAR
# CONTENU (une nouvelle édition du zip change l'xlsx -> les verrous qui la
# lisent rejouent) et garantit l'extraction CONTENT-idempotente : overwrite =
# TRUE — une nouvelle édition du zip REMPLACE l'xlsx extrait (le hash du
# target change, les verrous rejouent), un zip inchangé ré-extraie des
# fichiers byte-identiques (même hash, les verrous sautent). L'ORDRE : le
# target est ordonné après le téléchargement de `source_epci` (pas de course
# entre l'extraction et le download du run) — la source est toujours
# assemblée (référence canonique toujours publiée), sur tout run (S2).
construire_fichier_epci_extrait <- function(cache = CACHE_RUN) {
  # Issue #1424 S2 : la dépendance est simplement `source_epci` (la grappe par
  # source assemble toujours la source `epci` — la référence canonique, TOUJOURS
  # publiée, en a besoin) ; le zip se résout dans le REGISTRE
  # (`sources_pour("epci")`), jamais via un manifeste de thème propriétaire.
  # La recherche du thème déclarant `epci` et le repli « cache tel quel » des
  # runs restreints sans lui disparaissent : le téléchargement idempotent de
  # `source_epci` garantit le zip.
  tar_target_raw(
    "fichier_epci_extrait",
    bquote({
      .(symbole_source_telechargee("epci"))
      extrait <- dossier_extrait_cache(.(cache))
      cible <- file.path(extrait, "EPCI_au_01-01-2025.xlsx")
      zip_epci <- file.path(.(cache), sources_pour("epci")$fichier[[1L]])
      if (!dir.exists(extrait)) dir.create(extrait, recursive = TRUE)
      if (!file.exists(zip_epci)) {
        stop("Le référentiel partagé des EPCI est absent du cache (", zip_epci,
             ") — la référence canonique et les verrous en ont besoin.",
             call. = FALSE)
      }
      suppressWarnings(utils::unzip(zip_epci, exdir = extrait, overwrite = TRUE))
      if (!file.exists(cible)) {
        stop("La base EPCI extraite est absente du cache (", cible,
             ") — la référence canonique en a besoin.", call. = FALSE)
      }
      cible
    }),
    format = "file")
}

# Le graphe ---------------------------------------------------------------------
# Les grappes des thèmes du run. La publication v1 (payloads, métadonnées,
# vintages fusionnés, rapports de run, géométrie) est retirée avec #1354 : le
# graphe ne produit plus que des faits et leurs verrous.
grappes <- unlist(lapply(THEMES_RUN, grappe_theme), recursive = FALSE)

# Issue #1424 S2 : la grappe PAR SOURCE du run — exactement les ids que les
# grappes sélectionnées consomment, plus le référentiel partagé TOUJOURS
# câblé (la référence canonique lit les deux classifications, les quatre
# appartenances et la base EPCI sur tout run) et, sur le run COMPLET, les
# six sources Programmes. Un run restreint ne télécharge donc RIEN hors de
# ce dont ses thèmes (et la référence) ont besoin.
ids_grappes_selectionnees <- unique(unlist(
  lapply(THEMES_RUN, function(t) as.character(t$manifest$id)),
  use.names = FALSE))
ids_referentiel_partage <- c(
  "epci", MANIFEST_CLASSES_DENSITE$id, MANIFEST_CLASSES_LITTORAL$id,
  MANIFEST_APPARTENANCES$id)
ids_programmes_selectionnes <- if (selection_complete) {
  MANIFEST_PROGRAMMES_COMPLET$id
} else {
  character(0)
}
grappes_sources <- grappe_sources(c(
  ids_grappes_selectionnees, ids_referentiel_partage,
  ids_programmes_selectionnes))

# #1361 PR2 : les formes communes habitat, à côté des grappes des thèmes —
# seulement quand habitat est dans le run. Agrégateur couche 1 :
# `construire_territoires_habitat(brut_habitat)`.
grappes_habitat_formes <- if ("habitat" %in% names(THEMES_RUN)) {
  grappe_formes_communes("habitat",
                         as.name("construire_territoires_habitat"),
                         ids_ressources_registre("habitat"))
} else {
  list()
}

# #1359 PR2 : les formes communes démographie, même grappe partagée —
# seulement quand démographie est dans le run. Agrégateur couche 1 :
# `build_territoires(brut_demographie)` — la sortie couche 1 existante de
# theme_demographie.R, appelée par symbole, aucun nouveau calcul. Le
# Le payload v1 démographie n'existe plus : le trait `forme_commune_v2`
# le retire de grappe_theme (#1359 PR3).
grappes_demographie_formes <- if ("demographie" %in% names(THEMES_RUN)) {
  grappe_formes_communes("demographie",
                         as.name("build_territoires"),
                         ids_ressources_registre("demographie"))
} else {
  list()
}

# #1360 PR2 : les formes communes économie, même grappe partagée —
# seulement quand économie est dans le run. Agrégateur couche 1b :
# `construire_agregats_economie(brut_economie, base_epci = …,
# artefact = …, correspondance = …)` — les entrées supplémentaires
# nommées (Q-E6) sont les cibles tracées de `entrees_agregats_economie`
# ci-dessus (base EPCI lue depuis le fichier extrait partagé, artefacts
# épinglés construits depuis leurs fichiers inst/extdata suivis par
# contenu). #1360 PR3 : le descripteur déclare `forme_commune_v2` et le
# seam `publier` est retiré — payload_economie est absent (la branche
# payload classique est supprimée en #1362 PR3 ; le trait, déclaratif,
# n'est plus lu par le dispatch de production) ; aucune cible de
# publication en base.
grappes_economie_formes <- if ("economie" %in% names(THEMES_RUN)) {
  c(entrees_agregats_economie(),
    grappe_formes_communes(
      "economie",
      as.name("construire_agregats_economie"),
      ids_ressources_registre("economie"),
      entrees_agregateur = list(
        base_epci = as.name("base_epci_economie"),
        artefact = as.name("artefact_egss_economie"),
        correspondance = as.name("correspondance_naf_a17_economie"))))
} else {
  list()
}

# #1362 PR2 : les formes communes milieux, même grappe partagée —
# seulement quand milieux est dans le run. Agrégateur couche 1 :
# `construire_territoires_milieux(brut_milieux)` — la sortie couche 1
# existante de theme_milieux.R, appelée par symbole sur le seul brut,
# aucun nouveau calcul, aucune entrée supplémentaire tracée : les
# lectures de cache impliquées vivent en amont, dans
# `construire_donnees_milieux` (la construction de `brut_milieux`).
# Les entrées du manifeste (archives OCS-GE et leurs patchs
# correctifs M2 — dont le refus bruyant d'une archive patch attendue
# absente —, base EPCI, série historique, CONSOENAF) sont suivies par
# les `fichier_<id>` de Milieux ; deux lectures hors manifeste préexistantes
# (communes_limites.geojson, table_passage_annuelle_2025.zip) ne sont PAS
# suivies par targets (design #1362 §2.3, inchangées). #1362 PR3 : le
# descripteur déclare le trait `forme_commune_v2` (DÉCLARATIF, asserté
# par les tests — la branche payload classique est supprimée, plus aucun
# dispatch ne le lit) — payload_milieux est absent ; aucune cible de
# publication en base.
grappes_milieux_formes <- if ("milieux" %in% names(THEMES_RUN)) {
  grappe_formes_communes("milieux",
                         as.name("construire_territoires_milieux"),
                         ids_ressources_registre("milieux"))
} else {
  list()
}

# `paste0("verif_", character(0))` recyclerait le préfixe en une cible
# « verif_ » inexistante (#1109) : un thème sans verrou n'a AUCUNE dépendance
# de ce type. Le même helper sert au thème Programmes du run complet.
deps_verifs <- function(specs) {
  slugs <- if (is.null(specs)) {
    character(0)
  } else {
    vapply(specs, function(v) v$slug, character(1))
  }
  if (!length(slugs)) character(0) else paste0("verif_", slugs[nzchar(slugs)])
}


# Les verrous « données réelles » du run : par thème du graphe, plus (sur le
# run COMPLET — LUSK_THEMES vide, le cron) les verrous du thème Programmes.
# Le référentiel partagé extrait (fichier_epci_extrait) est câblé UNE fois.
# Depuis #1056 la référence canonique le lit TOUJOURS (besoin_epci = TRUE ci-
# dessous) ; un verrou « données réelles » (la sentinelle "epci" de SES args —
# la REGISTRE) ou la chaîne du raccordement d'un thème (le trait `raccordement`,
# issue #486 : ses niveaux agrégés lisent l'EPCI_au_01-01-2025.xlsx extrait)
# le demandaient déjà.
verifications <- list()
# #1056 : la référence canonique (toujours publiée) lit la base EPCI extraite —
# le target est donc câblé pour TOUT run, pas seulement quand un verrou ou le
# raccordement le demandait.
besoin_epci <- TRUE
for (t in THEMES_RUN) {
  verifications <- c(verifications, verifications_theme(t))
  spec <- VERIFICATIONS_RUN[[t$theme]]
  if (!is.null(spec) &&
      any(vapply(spec, function(v) "epci" %in% unlist(v$args), logical(1)))) {
    besoin_epci <- TRUE
  }
  if (!is.null(t$raccordement)) besoin_epci <- TRUE
}
publication_programmes <- list()
if (selection_complete) {
  verifications <- c(verifications, verifications_programmes())
  # les parquets programmes : le calcul du thème Programmes (ADR-0013) reste
  # dans le graphe ; l'écriture de publication est retirée (#1354). LEAF :
  # rien des CINQ thèmes n'en dépend.
  publication_programmes <- programmes_publication()
  if (any(vapply(VERIFICATIONS_PROGRAMMES,
                 function(v) "epci" %in% unlist(v$args), logical(1)))) {
    besoin_epci <- TRUE
  }
}
if (besoin_epci) {
  verifications <- c(verifications, list(construire_fichier_epci_extrait()))
}


list(
  fichier_epci_geo_api_cible,
  grappes_sources,
  classes_densite_cible,
  classes_littoral_cible,
  appartenances_cible,
  zones_appartenances_cible,
  reference_canonique_cible,
  forme_reference_cible,
  grappes,
  grappes_habitat_formes,
  grappes_demographie_formes,
  grappes_economie_formes,
  grappes_milieux_formes,
  verifications,
  publication_programmes
)
