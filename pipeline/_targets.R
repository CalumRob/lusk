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
# tests byte-identical un thème à la fois) ; vide = les cinq. Les manifestes
# sont des variables du script : targets hashe leur VALEUR (siphash) — une
# source ajoutée/retirée d'un manifeste invalide le téléchargement de SON
# thème et tout son aval.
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
for (t in THEMES_RUN) assign(paste0("manifeste_", t$theme), t$manifest)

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
sources_classes_densite_cible <- tar_target_raw(
  "sources_classes_densite",
  bquote(download_sources(.(MANIFEST_CLASSES_DENSITE),
                          cache = .(CACHE_RUN), mode = .(MODE_RUN)))
)
fichier_classes_densite_cible <- tar_target_raw(
  "fichier_classes_densite",
  bquote({
    sources_classes_densite
    file.path(.(CACHE_RUN), CLASSES_DENSITE_FICHIER)
  }),
  format = "file"
)
classes_densite_cible <- tar_target_raw(
  "classes_densite",
  bquote({
    fichier_classes_densite
    lire_classes_densite(fichier_classes_densite)
  })
)
classes_densite_sym <- as.name("classes_densite")

# #1041 : la liste littorale DREAL est la SECONDE entrée partagée du référentiel
# territorial, indépendante des thèmes. Mêmes garanties que la grille de densité :
# téléchargée et lue une seule fois, chaque publication de référence en dépend.
sources_classes_littoral_cible <- tar_target_raw(
  "sources_classes_littoral",
  bquote(download_sources(.(MANIFEST_CLASSES_LITTORAL),
                          cache = .(CACHE_RUN), mode = .(MODE_RUN)))
)
fichier_classes_littoral_cible <- tar_target_raw(
  "fichier_classes_littoral",
  bquote({
    sources_classes_littoral
    file.path(.(CACHE_RUN), CLASSES_LITTORAL_FICHIER)
  }),
  format = "file"
)
classes_littoral_cible <- tar_target_raw(
  "classes_littoral",
  bquote({
    fichier_classes_littoral
    lire_classes_littoral(fichier_classes_littoral)
  })
)
classes_littoral_sym <- as.name("classes_littoral")

# #1397 PR1 : les quatre appartenances géographiques INSEE (AAV2020, UU2020,
# BV2022, ZE2020) sont la TROISIÈME entrée partagée du référentiel
# territorial. Mêmes garanties que densité/littoral : téléchargées une fois
# (manifeste dérivé du descripteur unique), lues une fois, et la référence
# canonique en dépend par symbole — un zip épinglé absent est une erreur
# nommée de `lire_appartenances()`, jamais une référence amputée.
sources_appartenances_cible <- tar_target_raw(
  "sources_appartenances",
  bquote(download_sources(.(MANIFEST_APPARTENANCES),
                          cache = .(CACHE_RUN), mode = .(MODE_RUN)))
)
appartenances_cible <- tar_target_raw(
  "appartenances_geographiques",
  bquote({
    sources_appartenances
    lire_appartenances(.(CACHE_RUN))
  })
)
appartenances_sym <- as.name("appartenances_geographiques")

# #1399 PR1 : les feuilles zonage (AAV2020/UU2020/BV2022) des mêmes zips
# épinglés — les libellés des lignes zonage de la référence. Lues une fois,
# elles entrent dans la dimension par le même symbole que les compositions.
zones_appartenances_cible <- tar_target_raw(
  "zones_appartenances",
  bquote({
    sources_appartenances
    lire_zones_appartenances(.(CACHE_RUN))
  })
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
# contenu) -> construire -> vintages -> [compute] -> [raccordement].
# Depuis #1354 aucune publication n'est câblée ici (payloads, métadonnées,
# rapports) : le graphe ne produit plus que des faits et leurs verrous.
# Les seams se dispatchent sur les TRAITS du descripteur, jamais sur les noms
# de thèmes :
#   - `publier` (issue #97) : un thème qui l'expose n'a PAS de target compute
#     ici : son seam produit le payload lui-même (sans écriture depuis #1354) ;
#   - `forme_commune_v2` (#1361 PR3) : un thème qui le déclare TRUE n'a pas
#     de target compute non plus — ses faits vivent dans les formes communes
#     v2 (forme_<resource>), le payload v1 est retiré ; défaut FALSE (champ
#     absent = payload classique, thèmes historiques inchangés) ;
#   - la SIGNATURE de `vintages` (issue #19) : le cache atteint le builder
#     qui le déclare (vintages_habitat lit la date de pull des DPE sur le
#     mtime du cache) - le même dispatch sur formals().
grappe_theme <- function(theme = THEMES_RUN[[1L]], mode = MODE_RUN,
                         cache = CACHE_RUN) {
  nom <- theme$theme
  fichier_epci_geo_api_sym <- as.name("fichier_epci_geo_api")
  classes_densite_sym <- as.name("classes_densite")
  classes_littoral_sym <- as.name("classes_littoral")
  reference_canonique_sym <- as.name("reference_canonique")  # #1056
  theme_c <- as.name(paste0("theme_", nom))   # le constructeur du descripteur
  theme_descripteur <- bquote(.(theme_c)())
  construire <- symbole_ns(theme$construire_donnees)
  vintages_fn <- symbole_ns(theme$vintages)
  manifeste <- as.name(paste0("manifeste_", nom))

  sources <- as.name(paste0("sources_", nom))
  fichiers <- as.name(paste0("fichiers_", nom))
  brut <- as.name(paste0("brut_", nom))
  vintages <- as.name(paste0("vintages_table_", nom))
  payload <- as.name(paste0("payload_", nom))

  # vintages : le builder du thème prend le cache seulement s'il le déclare -
  # le dispatch sur la signature, à l'identique de run_pipeline (Démographie
  # n'en prend pas, Habitat lit les dates de pull DPE sur le cache).
  appel_vintages <- if ("cache" %in% names(formals(theme$vintages))) {
    bquote(.(vintages_fn)(cache = .(cache)))
  } else {
    bquote(.(vintages_fn)())
  }
  # Issue #1114 : la table des vintages court APRÈS la résolution des octets de
  # SES sources. `sources_<thème>` ordonne le téléchargement (les sidecars
  # `data/.digests-cache/*.json` sont des entrées NON suivies) ; `fichiers_<thème>` porte
  # la fraîcheur PAR CONTENU et fait rejouer la table quand les octets changent.
  # Le garde échoue fort si une base dérivée n'a ni lock ni sidecar valide :
  # jamais un littéral de manifeste publié pour une source roulante.
  appel_vintages <- bquote({
    .(sources)
    .(fichiers)
    table_vintages <- .(appel_vintages)
    verifier_vintages_attestees(table_vintages, .(manifeste), cache = .(cache))
    table_vintages
  })

  grappe <- list(
    # download : idempotent (saute ce qui existe et est valide, retente et
    # s'arrête bruyamment sinon), le mode full/cron d'ADR-0004 est transmis
    # tel quel. Renvoie les statuts par source — le cœur du rapport de run.
    tar_target_raw(
      as.character(sources),
      bquote(download_sources(.(manifeste), cache = .(cache), mode = .(mode)))
    ),
    # les fichiers du cache brut comme cibles de fichiers : la fraîcheur des
    # entrées est par CONTENU (trust_timestamps = FALSE). Un re-téléchargement
    # (fichier corrompu) ou une source modifiée change le hash -> construire
    # et tout l'aval sont invalidés. La dépendance sur `sources` ordonne : le
    # hash n'est pris qu'après le téléchargement du run.
    tar_target_raw(
      as.character(fichiers),
      bquote({ .(sources); file.path(.(cache), .(manifeste)$fichier) }),
      format = "file"
    ),
    # construire : le builder du thème, appelé par son SYMBOLE — un
    # changement de corps invalide tout l'aval même sans changement d'entrées
    # (Q2) ; un changement de compute, lui, ne le touche pas (Q1).
    tar_target_raw(
      as.character(brut),
      bquote({ .(fichiers); .(construire)(cache = .(cache)) })
    ),
    tar_target_raw(as.character(vintages), appel_vintages)
  )

  # compute : le payload de la fiche. Un thème qui expose `publier` (issue
  # #97 - Mobilité, Programmes) n'a PAS de target compute : son seam
  # produit le payload lui-même (sans écriture depuis #1354) — dispatch PAR
  # TRAIT (is.function(theme$publier)), jamais un nom de thème. Même dispatch
  # pour le trait `forme_commune_v2` (#1361 PR3 — Habitat ; #1359 PR3 —
  # Démographie ; #1360 PR3 — Économie, le seam `publier` retiré dans le
  # même commit que le trait) : le thème v2 n'a
  # PAS de target payload, ses ressources sont publiées comme formes communes
  # (grappe_formes_communes) ; le trait absent vaut FALSE (isTRUE), donc les
  # thèmes historiques — et les descripteurs jouets des tests — gardent leur
  # payload. Le descripteur est reconstruit par son constructeur
  # (theme_<slug>(), la convention des modules de thème) - le corps du
  # constructeur référence TOUTES les pièces du thème : le hash transitif des
  # imports couvre chacune, sans liste déclarée à maintenir.
  if (!is.function(theme$publier) && !isTRUE(theme$forme_commune_v2)) {
    grappe <- c(grappe, list(
      tar_target_raw(
        as.character(payload),
        bquote({
          .(fichier_epci_geo_api_sym)
          .(classes_densite_sym)
          .(classes_littoral_sym)
          compute_payload(.(brut), theme = .(theme_descripteur),
                          vintages = .(vintages),
                          classes_densite = .(classes_densite_sym),
                          classes_littoral = .(classes_littoral_sym),
                          noms_epci_geo_api = lire_noms_epci_geo_api(
                            .(fichier_epci_geo_api_sym)),
                          # #1056 : la référence est la dimension canonique
                          # partagée, jamais le miroir des faits du thème.
                          reference = .(reference_canonique_sym))
        })
      )
    ))
  }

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
        bquote({
          .(pin_enveloppe)
          .(pin_matrice)
          .(pin_population)
          artefact <- lire_artefact_raccordement_national(
            chemin_enveloppe = .(pin_enveloppe), chemin_matrice = .(pin_matrice))
          stopifnot(nrow(artefact$calculation$commune_curves) ==
                      length(RECETTE_RACCORDEMENT_NATIONAL$grille_publication_min) *
                      nrow(artefact$membership))
          .(pin_enveloppe)
        }),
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
#     du thème (`RESSOURCES_HABITAT`, `RESSOURCES_DEMOGRAPHIE`) : la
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
# Les targets payload v1 d'habitat, de démographie et d'économie
# n'existent plus : leurs descripteurs déclarent le trait
# `forme_commune_v2` et `grappe_theme` les saute (#1361 PR3, #1359 PR3,
# #1360 PR3 — pour l'économie, trait et suppression du seam `publier` sont
# atomiques, cf. theme_economie()). Milieux garde son payload classique
# jusqu'à PR3 (#1362) : ses formes v2 sont câblées À CÔTÉ, sans entrée
# supplémentaire — l'agrégateur ne lit que `brut_milieux`, dont les
# entrées du manifeste (archives OCS-GE/patchs, base EPCI) sont déjà
# suivies par `fichiers_milieux`, exactement comme pour payload_milieux
# (deux lectures géométriques hors manifeste préexistantes ne le sont
# pas, cf. design #1362 §2.3). Aucune cible de publication en base.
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
#     dépend QUE de SES sources (fichier_<theme>_<id>, une cible de fichiers
#     PAR SOURCE du manifeste, ordonnée après le téléchargement du thème) —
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
#     (toutes ses sources et ses lecteurs, via fichiers_<theme> + imports) ;
#   - `args` : la liste nommée des CHEMINS que le verrou lit — nom = le
#     paramètre de la fonction, valeur = l'id de la source du manifeste du
#     thème (créé en cible fichier_<theme>_<id>, à hash de contenu — la
#     précision du skip par source), le sentinelle "epci" (le référentiel
#     partagé extrait, fichier_epci_extrait), ou "published" (l'artefact de
#     faits du thème conservé selon le contrat publish). La cible de fichiers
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
         args = list(base_epci = "epci",
                     raccordement = "raccordement"))
  ),
  milieux = list(
    list(slug = "milieux_consoenaf",
         verifier = verifier_consoenaf_reel,
         args = list(fichier = "consoenaf")),
    list(slug = "milieux_serie_historique",
         verifier = verifier_serie_historique_reel,
         args = list(zip = "serie_historique")),
    list(slug = "milieux_histoires",
         verifier = verifier_milieux_histoires_reel,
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
# télécharge alors les six sources du manifeste complet (sources_programmes) et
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

# fichier_source ----------------------------------------------------------------
# La cible de fichiers d'UNE source : le fichier brut comme target
# format = "file" (fraîcheur PAR CONTENU), ordonné après le téléchargement
# (sources_<thème>) et résolu depuis le manifeste (jamais un nom de fichier
# en dur — le manifeste est la seule source de vérité des fichiers du cache).
fichier_source <- function(theme_nom, id, manifeste, sources,
                           cache = CACHE_RUN) {
  tar_target_raw(
    paste0("fichier_", theme_nom, "_", id),
    bquote({
      .(sources)
      fichier <- .(manifeste)$fichier[.(manifeste)$id == .(id)]
      stopifnot(length(fichier) == 1L)
      file.path(.(cache), fichier)
    }),
    format = "file"
  )
}

# verifications_theme -----------------------------------------------------------
# Les cibles de vérification d'UN thème du graphe (la REGISTRE) : le verrou
# reçoit SES entrées en ARGUMENTS - les cibles de fichiers PAR SOURCE
# (fichier_<theme>_<id>, dédupliquées entre verrous du thème, ordonnées
# après le téléchargement), ou le brut du thème (`sur_brut`), ou le
# référentiel partagé (la sentinelle "epci"), ou le Parquet de faits COMMIS
# (la sentinelle "published", lue sans dépendre d'un écrivain depuis #1354).
# Passer la cible en argument EST la dépendance - le manifeste résout les
# sources.
verifications_theme <- function(theme, cache = CACHE_RUN, sortie = SORTIE_RUN) {
  spec <- VERIFICATIONS_RUN[[theme$theme]]
  if (is.null(spec)) return(list())
  cibles <- list()
  deja <- character(0)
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
      } else {
        if (!id %in% deja) {
          cibles <- c(cibles, list(fichier_source(
            theme$theme, id,
            as.name(paste0("manifeste_", theme$theme)),
            as.name(paste0("sources_", theme$theme)),
            cache = cache
          )))
          deja <- c(deja, id)
        }
        appels[[param]] <- as.name(paste0("fichier_", theme$theme, "_", id))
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
# Les cibles de vérification du thème Programmes (hors DAG) : le
# téléchargement des six sources (sources_programmes), les cibles de fichiers
# par source (dédupliquées entre verrous), puis les verrous LEAF qui reçoivent
# leurs chemins en arguments — la même mécanique que verifications_theme,
# sans grappe.
verifications_programmes <- function(cache = CACHE_RUN, mode = MODE_RUN,
                                     sortie = SORTIE_RUN) {
  cibles <- list(
    tar_target_raw(
      "sources_programmes",
      bquote(download_sources(manifeste_programmes, cache = .(cache),
                              mode = .(mode)))
    )
  )
  deja <- character(0)
  for (v in VERIFICATIONS_PROGRAMMES) {
    fn_sym <- symbole_ns(v$verifier)
    appels <- list()
    for (param in names(v$args)) {
      id <- v$args[[param]]
      if (identical(id, "epci")) {
        appels[[param]] <- as.name("fichier_epci_extrait")
      } else {
        if (!id %in% deja) {
          cibles <- c(cibles, list(fichier_source(
            "programmes", id,
            as.name("manifeste_programmes"), as.name("sources_programmes"),
            cache = cache
          )))
          deja <- c(deja, id)
        }
        appels[[param]] <- as.name(paste0("fichier_programmes_", id))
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
# téléchargement est celui du bloc des verrous (sources_programmes — la même
# source de vérité) ; la chaîne ajoute :
#   - fichiers_programmes : les SIX fichiers du manifeste complet en cible
#     format = "file" (fraîcheur PAR CONTENU, la même mécanique que
#     fichiers_<thème>) — une source modifiée invalide le brut et la
#     publication, sans jamais toucher au payload des cinq thèmes ;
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
  list(
    tar_target_raw(
      "fichiers_programmes",
      bquote({
        sources_programmes
        file.path(.(cache), manifeste_programmes$fichier)
      }),
      format = "file"
    ),
    tar_target_raw(
      "brut_programmes",
      bquote({
        fichiers_programmes
        .(construire)(cache = .(cache))
      })
    ),
    # Issue #1114 : la table Programmes court APRÈS ses propres téléchargements
    # (sources_programmes) et rejoue au changement d'octets (fichiers_programmes,
    # fraîcheur par contenu). Le cache est threadé jusqu'au builder pour lire les
    # sidecars, et le garde échoue fort sur une base dérivée non attestée.
    tar_target_raw("vintages_table_programmes", bquote({
      sources_programmes
      fichiers_programmes
      table_vintages <- .(vintages_fn)(cache = .(cache))
      verifier_vintages_attestees(table_vintages, MANIFEST_PROGRAMMES_COMPLET,
                                  cache = .(cache))
      table_vintages
    })),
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
# fichiers byte-identiques (même hash, les verrous sautent). L'ORDRE : quand
# un thème du run déclare la source `epci`, le target est ordonné après SON
# téléchargement (sources_<thème> — pas de course entre l'extraction et le
# download du run) ; sur un run restreint sans thème déclarant epci, il lit
# le cache tel quel (la base y est déjà — la condition préexistante des runs
# mono-thème, publier_<thème> la lit pareil).
construire_fichier_epci_extrait <- function(cache = CACHE_RUN) {
  proprietaire <- NULL
  for (t in THEMES_RUN) {
    if ("epci" %in% t$manifest$id) {
      proprietaire <- t$theme
      break
    }
  }
  entetes <- list()
  if (!is.null(proprietaire)) {
    entetes <- c(entetes, list(as.name(paste0("sources_", proprietaire))))
    manifeste_var <- as.name(paste0("manifeste_", proprietaire))
    zip_expr <- bquote(file.path(.(cache), .(manifeste_var)$fichier[
      .(manifeste_var)$id == "epci"]))
  } else {
    # #1056 : la référence canonique est désormais TOUJOURS publiée. Sur un run
    # restreint sans thème déclarant la source epci, l'xlsx extrait est déjà
    # dans le cache (condition préexistante des runs mono-thème) : on le lit
    # tel quel sans exiger le zip, exactement comme run_pipeline le fait.
    zip_expr <- bquote(NULL)
  }
  corps <- c(entetes, list(bquote({
    extrait <- dossier_extrait_cache(.(cache))
    cible <- file.path(extrait, "EPCI_au_01-01-2025.xlsx")
    zip_epci <- .(zip_expr)
    if (!is.null(zip_epci)) {
      if (!dir.exists(extrait)) dir.create(extrait, recursive = TRUE)
      if (!file.exists(zip_epci)) {
        stop("Le référentiel partagé des EPCI est absent du cache (", zip_epci,
             ") — la référence canonique et les verrous en ont besoin.",
             call. = FALSE)
      }
      suppressWarnings(utils::unzip(zip_epci, exdir = extrait, overwrite = TRUE))
    }
    if (!file.exists(cible)) {
      stop("La base EPCI extraite est absente du cache (", cible,
           ") — la référence canonique en a besoin.", call. = FALSE)
    }
    cible
  })))
  tar_target_raw("fichier_epci_extrait",
                 as.call(c(list(as.name("{")), corps)),
                 format = "file")
}

# Le graphe ---------------------------------------------------------------------
# Les grappes des thèmes du run. La publication v1 (payloads, métadonnées,
# vintages fusionnés, rapports de run, géométrie) est retirée avec #1354 : le
# graphe ne produit plus que des faits et leurs verrous.
grappes <- unlist(lapply(THEMES_RUN, grappe_theme), recursive = FALSE)

# #1361 PR2 : les formes communes habitat, à côté des grappes des thèmes —
# seulement quand habitat est dans le run. Agrégateur couche 1 :
# `construire_territoires_habitat(brut_habitat)`.
grappes_habitat_formes <- if ("habitat" %in% names(THEMES_RUN)) {
  grappe_formes_communes("habitat",
                         as.name("construire_territoires_habitat"),
                         RESSOURCES_HABITAT)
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
                         RESSOURCES_DEMOGRAPHIE)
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
# seam `publier` est retiré — payload_economie est absent PAR LE TRAIT ;
# aucune cible de publication en base.
grappes_economie_formes <- if ("economie" %in% names(THEMES_RUN)) {
  c(entrees_agregats_economie(),
    grappe_formes_communes(
      "economie",
      as.name("construire_agregats_economie"),
      RESSOURCES_ECONOMIE,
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
# `fichiers_milieux`, comme pour `payload_milieux` ; deux lectures
# hors manifeste préexistantes (communes_limites.geojson,
# table_passage_annuelle_2025.zip) ne sont PAS suivies par targets
# (design #1362 §2.3, hors périmètre de PR2, inchangées ici). Le
# descripteur ne déclare pas encore le trait `forme_commune_v2` :
# payload_milieux reste câblé jusqu'à PR3 ; aucune cible de
# publication en base.
grappes_milieux_formes <- if ("milieux" %in% names(THEMES_RUN)) {
  grappe_formes_communes("milieux",
                         as.name("construire_territoires_milieux"),
                         RESSOURCES_MILIEUX)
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
  # le manifeste COMPLET du thème Programmes (les six sources ANCT/DGALN +
  # SCDL) : la variable du script que les commandes du bloc résolvent (la
  # même convention que les manifeste_<thème> du graphe)
  assign("manifeste_programmes", MANIFEST_PROGRAMMES_COMPLET)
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
  sources_classes_densite_cible,
  fichier_classes_densite_cible,
  classes_densite_cible,
  sources_classes_littoral_cible,
  fichier_classes_littoral_cible,
  classes_littoral_cible,
  sources_appartenances_cible,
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
