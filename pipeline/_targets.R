# _targets.R --------------------------------------------------------------------
# Le graphe targets du pipeline (#329) : generalise aux cinq producteurs
# (#341), pilote par les REGISTRES (sources_registre, registre_agregats,
# registre_ressources, registre_verrous — issue #1424, dernier etage S6),
# plus les entrees PARTAGEES du run (classifications, reference territoriale,
# verrous de donnees reelles). Depuis #1354 la publication v1 (payloads,
# metadonnees, vintages fusionnes, rapports de run, geometrie) est retiree :
# le graphe ne produit plus que des faits, leurs verrous et leurs entrees.
# Il n'y a AUCUNE selection par l'environnement : le graphe definit toujours
# toutes les cibles ; l'appelant nomme ce qu'il construit (`tar_make()` =
# tout, `tar_make(names = ...)` = la cloture demandee). C'est la selection
# par nom de cible qui remplace l'ancienne variable de run par theme
# (retiree en S6, voir ADR-0004 amendement #1424).
#
#   - la regeneration reste chirurgicale : un changement de compute ne rejoue
#     pas la couche construire lourde (Q1) - et la frontiere du skip suit la
#     frontiere des AGREGATS du registre : les etapes de donnees d'un
#     producteur ne dependent jamais de celles d'un autre
#     (test-targets-graphe-complet) ;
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

# Issue #1424 S2/S6 : AUCUNE sélection par l'environnement — le graphe
# définit toujours toutes les cibles (les téléchargements ne sont plus par
# thème depuis S2 : `grappe_sources`, assemblée en bas de script, génère UNE
# cible `source_<id>` et UNE cible de fichier `fichier_<id>` par source du
# registre consommée par un agrégat ou le référentiel partagé ; les commandes
# des sources et des vintages résolvent leur ligne par `sources_pour(<id>)` —
# une source ajoutée au registre invalide sa seule cible et son aval direct).
# Issue #1462 : les commandes de BRUT ne résolvent plus rien à l'exécution —
# `grappe_couche1` fige leurs faits du registre en littéraux
# (`faits_registre_brut()`) pour qu'une ligne ajoutée ailleurs ne les
# invalide jamais. L'appelant restreint le build par les noms
# (`tar_make(names = …)`) ; le cron nomme sa liste en code (graphe_cron.R,
# `cibles_cron()`).

# Les symboles PAR SOURCE (issue #1424 S2). Le nom d'une cible est
# `source_<id>` / `fichier_<id>` ; la conversion id -> suffixe de cible vit
# dans le paquet (`suffixe_source_cible`, sources_registre.R — définition
# unique partagée avec le contrat des verrous, revue #1436 N-3). Les ids
# sources eux-mêmes restent inchangés partout où ils sont des DONNÉES
# (registre, commandes `sources_pour(...)`, digests).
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
# rejoue pas les autres. Depuis #1450 PR2, les lecteurs reçoivent les membres
# EXTRAITS par les cibles `fichier_<id>_extrait` (écrivain unique par zip,
# empreinte épinglée vérifiée à l'extraction) — jamais un zip dézipé ici.
fichiers_appartenances_syms <- lapply(
  MANIFEST_APPARTENANCES$id, symbole_extraction)
chemins_appartenances <- as.call(c(
  list(as.name("list")),
  stats::setNames(fichiers_appartenances_syms, MANIFEST_APPARTENANCES$id)))
appartenances_cible <- tar_target_raw(
  "appartenances_geographiques",
  as.call(c(list(as.name("{")), fichiers_appartenances_syms,
            list(as.call(list(as.name("lire_appartenances"),
                              chemins_appartenances)))))
)
appartenances_sym <- as.name("appartenances_geographiques")

# #1399 PR1 : les feuilles zonage (AAV2020/UU2020/BV2022) des mêmes zips
# épinglés — les libellés des lignes zonage de la référence. Lues une fois,
# elles entrent dans la dimension par le même symbole que les compositions.
zones_appartenances_cible <- tar_target_raw(
  "zones_appartenances",
  as.call(c(list(as.name("{")), fichiers_appartenances_syms,
            list(as.call(list(as.name("lire_zones_appartenances"),
                              chemins_appartenances)))))
)
zones_appartenances_sym <- as.name("zones_appartenances")

# Issue #1424 S4 (intermédiaires partagés, construits UNE fois) : la base
# EPCI lue par `lire_epci` depuis le fichier extrait partagé suit le
# CONTENU de `fichier_epci_extrait` (lui-même ordonné après le zip
# `fichier_epci` — la fraîcheur par contenu traverse la chaîne, revue
# #1433 S-1/S-2 : UNE cible `base_epci` remplace les relais par
# producteur `base_epci_economie` et `base_epci_programmes`, et la
# lecture inline de la référence ci-dessous). Le squelette CANONIQUE
# (l'univers de la référence, pluralité départementale par la
# population épinglée — Q5 option A, sonde S0 : 0 différence sur les
# 61 EPCI réels) est construit une fois depuis cette base, noms publics
# Geo API appliqués ; il alimente la référence canonique ET les quatre
# agrégats à squelette (registre_agregats, entrées `squelette`). La
# couverture de chaque producteur reste la sienne : ses mesures sont
# jointes à gauche sur ces lignes canoniques.
base_epci_cible <- tar_target_raw(
  "base_epci",
  bquote({ fichier_epci_extrait; lire_epci(fichier_epci_extrait) })
)

squelette_canonique_cible <- tar_target_raw(
  "squelette_canonique",
  bquote({
    base_epci
    fichier_epci_geo_api
    squelette_territoires_canonique(
      base_epci,
      noms_epci_geo_api = lire_noms_epci_geo_api(fichier_epci_geo_api)
    )
  })
)

# #1056 (option B) : la référence des territoires est une DIMENSION construite
# UNE fois depuis la base INSEE épinglée (1 202 communes, îles incluses), les
# deux classifications et le canon des noms publics — indépendamment des faits
# du thème. Chaque publication de payload reçoit CETTE projection, jamais le
# miroir de ses propres lignes : la référence est byte-identique d'un thème à
# l'autre, même quand Milieux n'a que 1 200 communes de faits.
# Issue #1424 S4 : elle consomme le squelette canonique partagé ci-dessus
# (préconstruit une fois, noms Geo API déjà appliqués) au lieu de le
# recalculer — même valeur, une seule construction.
reference_canonique_cible <- tar_target_raw(
  "reference_canonique",
  bquote({
    base_epci
    squelette_canonique
    classes_densite
    classes_littoral
    appartenances_geographiques
    zones_appartenances
    reference_territoires_canonique(
      base_epci,
      classes_densite = classes_densite,
      classes_littoral = classes_littoral,
      appartenances_geographiques = appartenances_geographiques,
      zones_appartenances = zones_appartenances,
      squelette = squelette_canonique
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

# grappe_couche1 ------------------------------------------------------------------
# La grappe couche 1 d'UN agrégat - construite depuis SON entrée de
# registre_agregats() (issue #1424 S6 : les descripteurs sont morts, leurs
# pièces vivent dans le registre) : fichiers du cache brut (fraîcheur par
# contenu) -> construire -> vintages -> [raccordement].
# Depuis #1354 aucune publication n'est câblée ici (payloads, métadonnées,
# rapports) : le graphe ne produit plus que des faits et leurs verrous.
# #1362 PR3 : la branche payload classique est retirée — plus AUCUN
# producteur du graphe n'a de target payload ici : Mobilité produit son
# payload par son seam propre (sans écriture depuis #1354, fonction non
# enregistrée jusqu'à #1363), les producteurs expédiés publient des formes
# communes v2 (grappe_formes, #1424 S3). Le dispatch restant est celui de la
# SIGNATURE du builder de vintages (issue #19) : le cache atteint le builder
# qui le déclare (vintages_dpe lit la date de pull des DPE sur le mtime
# du cache) — dispatch sur formals(), jamais sur les noms. Les builders sont
# appelés PAR SYMBOLE (le nom du registre inséré par as.name() — le suivi
# d'imports hashe leur corps) : plus aucune résolution inverse d'objet.
grappe_couche1 <- function(entree, mode = MODE_RUN, cache = CACHE_RUN) {
  if (!is.list(entree) || is.null(entree$slug) || is.null(entree$brut) ||
      is.null(entree$vintages) || is.null(entree$brut_builder) ||
      !("vintages_builder" %in% names(entree)) ||
      !("extractions_brut" %in% names(entree)) || is.null(entree$sources) ||
      is.null(entree$raccordement) || !is.character(entree$sources)) {
    stop("grappe_couche1 — entree doit être une entrée de ",
         "registre_agregats() (slug, brut, vintages, sources, ",
         "extractions_brut, ",
         "brut_builder, vintages_builder, raccordement).", call. = FALSE)
  }
  nom <- entree$slug
  construire <- as.name(entree$brut_builder)
  vintages_fn <- if (!is.null(entree$vintages_builder)) {
    as.name(entree$vintages_builder)
  }

  # Issue #1424 S2 : plus de téléchargement par agrégat dans cette grappe —
  # les `source_<id>` / `fichier_<id>` vivent dans `grappe_sources`
  # (assemblée pour exactement les ids déclarés par les agrégats). Le brut
  # et la table des vintages dépendent des `fichier_<id>` de LEUR
  # sous-ensemble : la fraîcheur est par source, un octet modifié
  # n'invalide plus que ses consommateurs directs.
  # Revue #1444 KEY 3 + #1424 S7 P6 D4/D5 + #1450 PR1 : les deux
  # sous-ensembles se séparent — `sources` (les ids projetés par les
  # vintages ET les deps de sa commande) contre `sources_brut` effectif
  # (les fichiers que le brut LIT directement : explicite ou NULL =
  # `sources`, le défaut ; contraté au registre des sources dans
  # verifier_contrat_registre_agregats). Les divergences courent dans les
  # deux sens : projeté jamais lu (la série de l'artificialisation,
  # sncf/dila de la mobilité) et lu jamais projeté par ses propres
  # vintages (communes_limites/cog de l'artificialisation). Les sources
  # lues via une cible d'extraction (`extractions_brut`, #1450 PR1) ne
  # sont PAS des `sources_brut` : le brut dépend du symbole de la cible
  # d'extraction (l'écrivain unique — `fichier_epci_extrait` pour la base
  # EPCI) et le reçoit en argument nommé de même nom ; la fraîcheur du
  # zip traverse la cible, jamais un dézipage local du brut.
  ids_sources <- entree$sources
  ids_brut <- if (!is.null(entree$sources_brut)) {
    entree$sources_brut
  } else {
    entree$sources
  }
  fichiers <- lapply(ids_sources, symbole_fichier)
  fichiers_brut <- lapply(ids_brut, symbole_fichier)
  symboles_extraction <- if (is.null(entree$extractions_brut)) {
    list()
  } else {
    unname(entree$extractions_brut)
  }
  brut <- as.name(entree$brut)
  vintages <- as.name(entree$vintages)

  # construire : le builder du thème, appelé par son SYMBOLE — un changement
  # de corps invalide tout l'aval même sans changement d'entrées (Q2). Les
  # cibles d'extraction déclarées lui sont passées en arguments nommés
  # (nom = nom de la cible, valeur = son symbole) — le contrat du registre
  # garantit que le builder déclare ces formals.
  # Issue #1462 : les FAITS DU REGISTRE dont le brut a besoin (chemins résolus
  # des sources directes `fichier_<id>`, pin `pin_<id>`, manifeste OCS-GE
  # courant `manifest_ocsge_courant`) sont résolus ICI, à la construction, et
  # insérés en LITTÉRAUX dans la commande — le builder ne lit jamais
  # `sources_pour()` / le registre à l'exécution, donc `targets` n'invalide un
  # brut que sur une ligne qu'IL déclare (ou sur son propre corps), jamais sur
  # une ligne ajoutée ou modifiée ailleurs. Dispatch sur formals() : seuls les
  # faits qu'un builder déclare lui sont passés ; un formel de fait sans valeur
  # refuse à la construction (jamais une commande au chemin manquant).
  fn_brut <- getFromNamespace(entree$brut_builder, "lusk")
  formels_brut <- names(formals(fn_brut))
  arguments_brut <- list(cache = cache)
  for (symbole_extraction in symboles_extraction) {
    arguments_brut[[as.character(symbole_extraction)]] <- symbole_extraction
  }
  faits_brut <- faits_registre_brut(entree, cache = cache)
  formels_faits <- grep("^(fichier_|pin_)|^manifest_ocsge_courant$",
                        formels_brut, value = TRUE)
  sans_valeur <- setdiff(formels_faits, c(as.character(symboles_extraction),
                                          names(faits_brut)))
  if (length(sans_valeur)) {
    stop("grappe_couche1 — le builder ", entree$brut_builder, " déclare le(s) ",
         "formel(s) ", paste(sans_valeur, collapse = ", "), " sans fait de ",
         "registre ni cible d'extraction correspondante (issue #1462).",
         call. = FALSE)
  }
  for (nom_fait in intersect(formels_brut, names(faits_brut))) {
    arguments_brut[[nom_fait]] <- faits_brut[[nom_fait]]
  }
  # #1363 PR1 (§2.5) : le trait raccordement fournit le chemin de l'épingle au
  # brut qui le déclare en argument (construire_brut_raccordement). L'ancien
  # construire_donnees_mobilite (seam v1, slug mobilite) ne déclare pas cet
  # argument : le dispatch se fait sur formals(), jamais sur le slug.
  trait_brut <- NULL
  if (isTRUE(entree$raccordement)) {
    if ("raccordement_raccordement" %in% formels_brut) {
      trait_brut <- as.name(paste0("raccordement_", nom))
      arguments_brut[["raccordement_raccordement"]] <- trait_brut
    }
  }
  appel_brut <- as.call(c(list(construire), arguments_brut))
  dependances_brut <- c(
    fichiers_brut, symboles_extraction,
    if (!is.null(trait_brut)) list(trait_brut) else list())
  commande_brut <- as.call(c(
    list(as.name("{")), dependances_brut,
    list(appel_brut)
  ))

  # vintages : deux formes (issue #1424 S7 P0 — les ex-wrappers
  # `vintages_<thème>()` qui ne faisaient que projeter leur manifeste sont
  # supprimés). `vintages_builder = NULL` = projection directe du
  # sous-ensemble du registre (`vintages_depuis_manifest(sources_pour(ids),
  # cache = …)`) ; non-NULL = calcul réel conservé sous son nom courant
  # (vintages_dpe : le repli DPE sur le cache ; vintages_mobilite : la
  # source composite OCS-GE réseaux + les épingles), appelé par symbole —
  # le cache atteint le builder qui le déclare (dispatch sur la signature).
  # Le builder est résolu par son NOM du registre, à la construction
  # seulement (jamais dans la commande).
  appel_vintages <- if (is.null(entree$vintages_builder)) {
    bquote(vintages_depuis_manifest(sources_pour(.(ids_sources)),
                                     cache = .(cache)))
  } else {
    builder_vintages <- getFromNamespace(entree$vintages_builder, "lusk")
    if ("cache" %in% names(formals(builder_vintages))) {
      bquote(.(vintages_fn)(cache = .(cache)))
    } else {
      bquote(.(vintages_fn)())
    }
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
  if (isTRUE(entree$raccordement)) {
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

# grappe_formes ------------------------------------------------------------------
# #1361 PR2 (ADR-0053), généralisée #1359/#1360/#1362, pilotée par les
# registres depuis #1424 S3 : les formes communes v2 d'UN agrégat, en deux
# couches comme le producteur (#1356 Q8 révisé) :
#   - `agregats_<slug>` : l'intermédiaire territorial PARTAGÉ, calculé UNE
#     fois par symbole depuis `brut_<slug>` — un changement de corps de
#     l'agrégateur invalide lui seul, jamais les téléchargements amont ;
#   - une cible de fichier `forme_<resource_id>` par entrée du registre sur
#     cet agrégat : la commande nomme ses trois entrées comme symboles
#     (`agregats_<slug>`, `forme_reference_territoires`,
#     `vintages_table_<slug>`), lit le jeu d'alignement dans le FICHIER de
#     référence publié (`lire_reference_v2_jeu`), appelle le builder de la
#     ressource PAR SYMBOLE (le symbole du registre, `ressource_<id>`,
#     inséré par as.name() — le suivi d'imports hashe son corps), puis
#     l'écrivain unique `ecrire_forme_commune()` (data/formes_communes/<id>/).
#     La publication en base n'est PAS une cible : `publish` reste une
#     commande explicite de l'owner, pour que `tar_make()` n'écrive jamais
#     en base (même discipline que `forme_reference_territoires`).
# L'entrée d'agrégat (registre_agregats()) porte les faits qui varient par
# producteur — brut, symbole de l'agrégateur, table des vintages, entrées
# supplémentaires tracées NOMMÉES (blocs SIRENE Q-E6 : symboles de cibles,
# jamais d'expressions ni de chemins — un symbole nommé est passé comme
# argument nommé de l'agrégateur ET porte la dépendance au graphe ; les
# cibles relais elles-mêmes viennent de `relais`, déclarées une fois par
# l'appelant — `entrees_agregats_eco_activites()` /
# `entrees_agregats_structure_etablissements()` ; depuis #1424 S7 P4 les
# conventions SCDL sont le brut même de l'agrégat des subventions, plus un
# relais). Chaque
# entrée de ressource doit déclarer CET agrégat et SA table des vintages :
# refus bruyant sinon, jamais une forme câblée sur le mauvais
# intermédiaire. Défaut `entrees = list()` dans le registre : la commande
# `agregats_<slug>` est alors byte-identique à celle des producteurs sans
# entrée supplémentaire (épinglé par les tests de graphe). Les targets
# payload v1 d'habitat, de démographie, d'économie et de milieux
# n'existent plus (branche payload classique supprimée depuis #1362 PR3 ;
# les descripteurs et leur trait déclaratif sont morts en #1424 S6) : les
# formes communes v2 sont le seul chemin de faits. Pour les deux agrégats
# ex-milieux (#1424 S7 P5) : l'agrégateur lit son brut propre
# (`brut_enaf` / `brut_artificialisation`, fraîcheur par les `fichier_<id>`
# de grappe_couche1 — depuis #1424 S7 P6, communes_limites/cog_passage y
# sont déclarés dans `sources_brut` de l'artificialisation) plus
# l'entrée tracée `bracket` (`brut_population_bracket`, le relais partagé
# entrees_agregats_enaf_artificialisation ci-dessous : les millésimes de la
# fenêtre ENAF et les populations de l'artificialisation — une seule
# lecture de la série historique, jamais cachée dans un brut) et le
# squelette canonique partagé. Aucune cible de publication en base.
grappe_formes <- function(entree_agregat, ressources, relais = list()) {
  entrees_agregateur <- entree_agregat$entrees
  if (!is.list(entree_agregat) || is.null(entree_agregat$nom) ||
      is.null(entree_agregat$brut) || is.null(entree_agregat$agregateur) ||
      is.null(entree_agregat$vintages) || !is.list(entrees_agregateur)) {
    stop("grappe_formes — entree_agregat doit être une entrée de ",
         "registre_agregats() (nom, brut, agregateur, vintages, entrees).",
         call. = FALSE)
  }
  if (length(entrees_agregateur)) {
    noms_entrees <- names(entrees_agregateur)
    if (is.null(noms_entrees) || any(!nzchar(noms_entrees)) ||
        anyDuplicated(noms_entrees) ||
        !all(vapply(entrees_agregateur, is.symbol, logical(1)))) {
      stop("grappe_formes — entrees_agregateur : chaque entrée ",
           "doit être un SYMBOLE nommé (nom unique non vide = paramètre de ",
           "l'agrégateur) ; une expression ou une chaîne échapperait au ",
           "suivi de dépendances de targets.", call. = FALSE)
    }
  }
  agregats <- as.name(entree_agregat$nom)
  brut <- as.name(entree_agregat$brut)
  agregateur <- as.name(entree_agregat$agregateur)
  forme_reference <- as.name("forme_reference_territoires")

  commande_agregats <- if (!length(entrees_agregateur)) {
    bquote({ .(brut); .(agregateur)(.(brut)) })
  } else {
    appel_agregateur <- as.call(c(list(agregateur, brut),
                                  entrees_agregateur))
    as.call(c(list(as.name("{"), brut), entrees_agregateur,
              list(appel_agregateur)))
  }
  cibles <- c(relais, list(
    tar_target_raw(
      as.character(agregats),
      commande_agregats
    )
  ))
  for (entree in ressources) {
    if (!identical(entree$agregat, entree_agregat$nom) ||
        !identical(entree$vintages, entree_agregat$vintages)) {
      stop("grappe_formes — ressource ", entree$id, " déclarée sur ",
           entree$agregat, " / ", entree$vintages, ", grappe sur ",
           entree_agregat$nom, " / ", entree_agregat$vintages, ".",
           call. = FALSE)
    }
    builder <- as.name(entree$builder)
    vintages <- as.name(entree$vintages)
    cibles <- c(cibles, list(
      tar_target_raw(
        paste0("forme_", entree$id),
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

# entrees_agregats_eco_activites / entrees_agregats_structure_etablissements ----
# Les entrées tracées des deux agrégats SIRENE (#1360 PR2, obligations de
# câblage de la revue PR1 #1413 ; scindées par agrégat en #1424 S7 P3) :
# chaque entrée que l'agrégateur consomme est une cible visiblement
# dépendue au graphe —
#   - la base EPCI et le squelette canonique sont les cibles PARTAGÉES
#     `base_epci` / `squelette_canonique` (issue #1424 S4, déclarées une
#     fois ci-dessus — l'ex-relais `base_epci_economie` est supprimé) ;
#   - l'artefact épinglé EGSS (bloc éco) / la correspondance NAF→A17 (bloc
#     structure) : leurs CSV inst/extdata sont des cibles format = "file"
#     (`fichier_egss`, `fichier_naf_a17` — le précédent
#     fichier_epci_geo_api et les épingles raccordement de grappe_couche1 :
#     fraîcheur PAR CONTENU), et les artefacts construits (`egss_epingle`,
#     `naf_a17_epingle`) reçoivent CE chemin tracé en argument. Les défauts
#     `artefact_egss()` / `artefact_naf_a17()` des agrégateurs restent pour
#     les appelants hors graphe (tests) : le graphe les passe toujours
#     explicitement, donc aucune lecture de fichier épinglé ne se cache
#     dans les commandes agregats_eco_activites /
#     agregats_structure_etablissements. Chaque relais n'est câblé que sur
#     SON agrégat (relais_par_agregat, assemblage ci-dessous).
entrees_agregats_eco_activites <- function() {
  list(
    tar_target_raw(
      "fichier_egss",
      bquote(system.file("extdata", EGSS_ARTEFACT_FICHIER,
                         package = "lusk")),
      format = "file"
    ),
    tar_target_raw(
      "egss_epingle",
      bquote(artefact_egss(fichier_egss))
    )
  )
}

entrees_agregats_structure_etablissements <- function() {
  list(
    tar_target_raw(
      "fichier_naf_a17",
      bquote(system.file("extdata", NAF_A17_ARTEFACT_FICHIER,
                         package = "lusk")),
      format = "file"
    ),
    tar_target_raw(
      "naf_a17_epingle",
      bquote(artefact_naf_a17(fichier_naf_a17))
    )
  )
}

# Issue #1424 S7 P5 : le brut du bracket, relais PARTAGÉ des deux agrégats
# ex-milieux (enaf + artificialisation déclarent la même entrée tracée
# `bracket` dans registre_agregats()). UNE seule cible `brut_population_
# bracket` : grappe_formes la génère donc deux fois, à l'identique (même
# fonction ci-dessous) — la première occurrence est gardée à l'assemblage
# (déduplication ci-dessous, même discipline que brut_sirene). Sa seule
# dépendance fichier est la cible d'extraction `fichier_serie_historique_
# extrait` (la série du recensement, fraîcheur par contenu via le zip ;
# #1450 PR2) ; le builder lit le membre extrait SEUL (aucune base EPCI — les
# communes hors base tombent aux jointures des agrégats).
entrees_agregats_enaf_artificialisation <- function(cache = CACHE_RUN) {
  list(
    tar_target_raw(
      "brut_population_bracket",
      bquote({
        .(symbole_extraction("serie_historique"))
        construire_brut_population_bracket(
          cache = .(cache),
          fichier_serie_historique_extrait = fichier_serie_historique_extrait)
      })
    )
  )
}

# #1363 PR1 : les relais PARTAGÉS de la scission mobilité (design §2.1) —
# `brut_communes_limites`, `brut_parkings_osm` et `brut_stations_service` ne
# sont le brut primaire d'aucun agrégat ; chaque relais suit le contenu de
# SON fichier source (fichier_<id>) par le `fichier_<id>` du graphe et appelle
# son builder par contenu. Déclarés une fois, dédupliqués à l'assemblage
# (même discipline que le bracket ex-milieux). Issue #1462 : le chemin résolu
# de la source est figé ici, en littéral (faits_registre_brut), comme pour
# les bruts de grappe_couche1 — le builder n'atteint plus sources_registre().
entrees_agregats_mobilite <- function(cache = CACHE_RUN) {
  fichier_communes_limites <- symbole_fichier(MANIFEST_COMMUNES_LIMITES$id)
  fichier_osm_reseaux <- symbole_fichier(MANIFEST_OSM_RESEAUX$id)
  fichier_bpe_b316 <- symbole_fichier(MANIFEST_BPE_B316$id)
  entree_relais <- function(id) {
    list(sources = id, sources_brut = id, extractions_brut = NULL)
  }
  faits_communes_limites <- faits_registre_brut(
    entree_relais(MANIFEST_COMMUNES_LIMITES$id), cache = cache)
  faits_osm_reseaux <- faits_registre_brut(
    entree_relais(MANIFEST_OSM_RESEAUX$id), cache = cache)
  faits_bpe_b316 <- faits_registre_brut(
    entree_relais(MANIFEST_BPE_B316$id), cache = cache)
  list(
    tar_target_raw(
      "brut_communes_limites",
      bquote({
        .(fichier_communes_limites)
        construire_brut_communes_limites(
          cache = .(cache),
          fichier_communes_limites =
            .(faits_communes_limites$fichier_communes_limites))
      })
    ),
    tar_target_raw(
      "brut_parkings_osm",
      bquote({
        .(fichier_osm_reseaux)
        construire_brut_parkings_osm(
          cache = .(cache),
          fichier_osm_reseaux = .(faits_osm_reseaux$fichier_osm_reseaux))
      })
    ),
    tar_target_raw(
      "brut_stations_service",
      bquote({
        .(fichier_bpe_b316)
        construire_brut_stations_service(
          cache = .(cache),
          fichier_bpe_b316 = .(faits_bpe_b316$fichier_bpe_b316))
      })
    )
  )
}

# Issue #1424 S7 P4 : l'ancien relais `conventions_subventions_programmes`
# (la seule entrée tracée propre au bundle programmes, #1364 PR2 Q-P6) est
# devenu le brut nommé de l'agrégat des subventions (`brut_subventions`,
# commande de grappe_couche1 sur `construire_brut_subventions`, ordonnée
# après `fichier_subventions_scdl` par contenu — même lecture, même seam).
# Les deux agrégats ex-programmes ne reçoivent plus que la base EPCI
# PARTAGÉE `base_epci` (issue #1424 S4, déclarée une fois ci-dessus,
# ordonnée après l'extraction `fichier_epci_extrait` qui suit le zip par
# contenu — l'ex-relais `base_epci_programmes` et son symbole `fichier_epci`
# redondant (revue #1433 S-1) sont supprimés : la transitivité suffit) et
# leur table des vintages propre (registre_agregats()).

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
#     appelés PAR SYMBOLE — le nom du registre plat inséré par as.name(), le
#     suivi d'imports hashe leur corps
#     ET leurs dépendances transitives : toute la chaîne métier est couverte,
#     sans liste déclarée à maintenir) ;
#   - il SAUTE sinon — la vérification réelle n'est plus un flag opt-in à
#     retenir, elle suit la frontière des entrées du graphe ;
#   - un verrou cassé fait ÉCHOUER son target (stop()) — avec error =
#     "continue", le rapport de run s'écrit quand même et le run reste rouge
#     (l'alerte est le câblage cron #343) : une dérive de la donnée réelle est
#     BRUYANTE, jamais un silence.
# La précision du skip suit la forme du verrou (le registre plat ci-dessous) :
#   - sur les fichiers bruts directs (table de passage COG, snapshot Geovelo,
#     CSV CONSOENAF, série historique, exports SCDL/ANCT) : le verrou ne
#     dépend QUE de SES sources (`fichier_<id>`, la cible de fichiers PAR
#     SOURCE de la grappe par source, ordonnée après son téléchargement) —
#     jamais de tout le thème ;
#   - sur les tables normalisées (les blocs analytiques Économie, les
#     bruts ex-milieux, le e2e Mobilité) : le verrou reçoit le brut déclaré
#     (`donnees = brut_<slug>` — déjà calculé par le graphe, jamais re-dérivé :
#     pas de course d'écriture avec les builders) et suit sa fraîcheur (toutes
#     les sources du brut + ses lecteurs).
#
# Le sweep PRÉ-RELEASE (US 14) : une invalidation EXPLICITE, jamais un flag
# par défaut — revérifier TOUTE la donnée réelle :
#   targets::tar_invalidate(starts_with("verif_"))
#   targets::tar_make()
# (les cibles de fichiers fichier_* et les bruts restent frais — seuls les
# verrous rejouent, sur les fichiers déjà à jour du cache.)

# grappe_verrous ------------------------------------------------------------------
# Les cibles de vérification du registre plat (registre_verrous(), issue
# #1424 S5) : le verrou reçoit SES entrées en ARGUMENTS — les cibles de
# fichiers PAR SOURCE de la grappe par source (`fichier_<id>`, issue #1424 S2),
# ou le brut déjà calculé par le graphe (`donnees`, l'ex-`sur_brut` nommé par
# le registre), ou une cible nommée explicitement (`fichier_epci_extrait`,
# `raccordement_mobilite`), ou un littéral (le parquet publié de la sentinelle
# "published"). Passer la cible en argument EST la dépendance ; le
# vérifieur est appelé PAR SYMBOLE (le nom du registre inséré par as.name() —
# le suivi d'imports hashe son corps et ses dépendances transitives).
# Issue #1103 : le verrou est enveloppé — une dérive de données est RAPPORTÉE
# (non fatale), une entrée identique avec sortie modifiée est une RÉGRESSION
# DE CODE (fatale) ; les ids d'entrée sont ceux EXPLICITES du registre
# (`sources =`, jamais dérivés d'un manifeste de thème).
# La sélection est dérivée des DÉPENDANCES DÉCLARÉES (#1424 S5) : un verrou
# n'existe dans le graphe que si TOUTES ses `deps` figurent parmi
# `cibles_existantes` (les cibles du graphe hors verrous, assemblées ci-dessous)
# — jamais d'une étiquette de thème. Le graphe étant toujours complet (S6),
# les 14 verrous y sont ; un build ciblé ne les tire que s'ils sont nommés —
# par exemple `verif_serie_historique` ne lit que
# `fichier_serie_historique` (source partagée Population/ex-milieux), sa clôture
# est exactement ce fichier et son téléchargement. `cibles_existantes` est
# REQUIS (revue #1436 N-5) : l'oublier câblerait zéro verrou en silence.
grappe_verrous <- function(registre = registre_verrous(),
                           cibles_existantes,
                           cache = CACHE_RUN, sortie = SORTIE_RUN) {
  cibles <- list()
  for (v in registre) {
    if (!all(v$deps %in% cibles_existantes)) next
    appels <- list()
    if (!is.null(v$donnees)) {
      appels[["donnees"]] <- as.name(v$donnees)
    }
    for (param in names(v$args)) {
      id <- v$args[[param]]
      if (identical(id, "published")) {
        # le parquet publié nommé par le registre, lu sans dépendre d'un
        # écrivain (#1354) : un littéral file.path(sortie, …), jamais une cible.
        appels[[param]] <- file.path(sortie, v$published)
      } else if (id %in% v$deps) {
        # une cible nommée explicitement par le registre (le contrat garantit
        # que ce n'est pas aussi un id de source) : le symbole EST la dépendance.
        appels[[param]] <- as.name(id)
      } else {
        appels[[param]] <- symbole_fichier(id)
      }
    }
    commande <- as.call(list(
      as.name("verifier_avec_attribution"),
      as.name(v$verifier),
      as.call(c(list(as.name("list")), appels)),
      v$sources,
      cache,
      sortie
    ))
    cibles <- c(cibles, list(
      tar_target_raw(paste0("verif_", v$slug), commande)
    ))
  }
  cibles
}

# noms_cibles_grappe --------------------------------------------------------------
# Les noms des cibles d'une grappe déjà construite — la matière de
# `cibles_existantes` pour la sélection dérivée des dépendances de
# grappe_verrous (assemblée en bas de script, avant les verrous).
noms_cibles_grappe <- function(cibles) {
  vapply(cibles, function(t) t$name, character(1))
}

# construire_cible_extraction ----------------------------------------------------
# La cible d'extraction d'UNE source archive (#1450 PR2, généralisant l'ancien
# `construire_fichier_epci_extrait` réservé au référentiel EPCI — `fichier_
# epci_extrait` en devient une instance, câblée dans les cibles partagées
# ci-dessous sous le même nom) : `format = "file"`, dépend de `fichier_<id>`
# (fraîcheur PAR CONTENU du zip), extrait EXACTEMENT les membres déclarés
# (membres_extraction(), extraction.R) par l'extracteur unique
# `extraire_archive()` (overwrite = TRUE — une réémission du zip sous le même
# nom REMPLACE le membre extrait ; revue #1447 KEY 3), et retourne le chemin
# extrait (scalaire si un seul membre déclaré, vecteur nommé sinon). Les
# archives OCS-GE (membres character(0)) passent par le second extracteur
# documenté `extraire_gpkg_ocsge()` (branche .7z manuelle, branche zip
# déléguée au générique). Les zips épinglés des appartenances passent leur
# SHA-256 à l'extracteur. L'extraction vit dans data/extracted/ (à côté du
# cache protégé), ou data/extracted/ocsge/ pour l'OCS-GE — jamais data/raw.
construire_cible_extraction <- function(id, cache = CACHE_RUN) {
  membres <- membres_extraction()[[id]]
  if (is.null(membres)) {
    stop("construire_cible_extraction — source sans membres déclarés : ", id,
         " (membres_extraction() ne la déclare pas).", call. = FALSE)
  }
  archive <- file.path(cache, sources_pour(id)$fichier[[1L]])
  if (length(membres) == 0L) {
    commande <- bquote({
      .(symbole_fichier(id))
      extraire_gpkg_ocsge(.(archive),
                          file.path(dossier_extrait_cache(.(cache)), "ocsge"))
    })
  } else {
    sha256 <- if (id %in% MANIFEST_APPARTENANCES$id) {
      descripteur_appartenance(id)$sha256
    } else {
      NULL
    }
    appel <- if (is.null(sha256)) {
      bquote(extraire_archive(.(archive), dossier_extrait_cache(.(cache)),
                              membres = .(membres)))
    } else {
      bquote(extraire_archive(.(archive), dossier_extrait_cache(.(cache)),
                              membres = .(membres), sha256 = .(sha256)))
    }
    commande <- bquote({
      .(symbole_fichier(id))
      res <- .(appel)
      if (length(res) == 1L) unname(res) else res
    })
  }
  tar_target_raw(
    as.character(symbole_extraction(id)), commande, format = "file")
}

# grappe_extractions -----------------------------------------------------------------
# Les cibles d'extraction du graphe : UNE par source archive déclarée
# (membres_extraction()), `epci` exclue — elle est câblée une fois dans les
# cibles partagées ci-dessous (instance du même générateur, nom historique
# `fichier_epci_extrait`). La déclaration est lue UNE fois ici ;
# `verifier_contrat_registre_agregats()` refuse toute `extractions_brut` non
# déclarée, et la garde d'assemblage ci-dessous refuse toute cible déclarée
# au registre des agrégats absente du graphe.
grappe_extractions <- function(cache = CACHE_RUN) {
  ids <- setdiff(names(membres_extraction()), "epci")
  if (anyDuplicated(ids) || anyDuplicated(names(membres_extraction()))) {
    stop("grappe_extractions — membres_extraction() déclare un id en ",
         "double.", call. = FALSE)
  }
  lapply(ids, function(id) construire_cible_extraction(id, cache = cache))
}

# Le graphe ---------------------------------------------------------------------
# Les grappes couche 1 des agrégats du registre (issue #1424 S6 : UNE boucle
# sur registre_agregats() — brut, vintages et, pour Mobilité seule, la chaîne
# de raccordement). La publication v1 (payloads, métadonnées, vintages
# fusionnés, rapports de run, géométrie) est retirée avec #1354 : le graphe
# ne produit plus que des faits et leurs verrous.
grappes_couche1 <- unlist(lapply(registre_agregats(), grappe_couche1),
                          recursive = FALSE)
# Issue #1424 S7 P3 : `brut_sirene` et `vintages_table_sirene` sont déclarés
# par DEUX entrées jumelles du registre (eco_activites +
# structure_etablissements — mêmes sources, même builder, exigé par le
# contrat du registre des agrégats) : grappe_couche1 les génère donc deux
# fois, à l'identique. On ne garde que la première occurrence de chaque
# cible partagée — les commandes dédupliquées sont byte-identiques par la
# construction du contrat, jamais un choix silencieux entre variantes.
grappes_couche1 <- grappes_couche1[
  !duplicated(vapply(grappes_couche1, function(t) t$name, character(1)))]

# Issue #1424 S2/S6 : la grappe PAR SOURCE du graphe — exactement les ids que
# les agrégats déclarent, plus le référentiel partagé TOUJOURS câblé (la
# référence canonique lit les deux classifications, les quatre
# appartenances et la base EPCI). Le graphe définit tout ; un build ciblé
# (`tar_make(names = …)`) ne télécharge que la clôture de ses cibles nommées.
# La source UNIQUE des noms partagés (noms_referentiel_partage,
# sources_registre.R — revue #1437 S-1) : les ids du référentiel utilisés ici
# ET les noms des cibles partagées (garde ci-dessous sur cibles_partagees)
# sont lus de la même constante que cibles_cron() (graphe_cron.R).
referentiel_partage <- noms_referentiel_partage()
# Les sources atteintes via une extraction (#1450 PR1) entrent dans
# l'union comme les lues directes : leur `fichier_<id>` doit exister pour
# que la cible d'extraction qui les consomme soit câblée.
ids_agregats <- unique(unlist(
  lapply(registre_agregats(), function(a) c(a$sources, a$sources_brut,
                                            names(a$extractions_brut))),
  use.names = FALSE))
grappes_sources <- grappe_sources(c(ids_agregats,
                                    referentiel_partage$ids_sources))

# #1424 S3 + #1364 PR2 + S6 : les formes communes des producteurs expédiés,
# UNE grappe générique pilotée par les registres (registre_agregats() ×
# registre_ressources()) — plus aucun bloc par producteur, plus aucun filtre
# de sélection : chaque agrégat à formes du registre est câblé (Mobilité,
# sans agrégat, est sautée) et une forme ciblée (tar_make(names =
# "forme_<id>")) ne tire que son agrégat, la référence et les sources de son
# producteur (ensemble exact épinglé par test-targets-graphe-complet et
# test-targets-graphe-programmes). Les relais d'un agrégat (blocs SIRENE Q-E6 ;
# le brut du bracket partagé des deux agrégats ex-milieux depuis #1424 S7 P5)
# se déclarent une fois, par le NOM de sa cible d'agrégat — donnée du
# registre, jamais un dispatch par slug. (Depuis #1424 S7 P4, les
# conventions SCDL sont le brut de l'agrégat des subventions : plus de
# relais programmes.)
relais_par_agregat <- list(
  agregats_eco_activites = entrees_agregats_eco_activites,
  agregats_structure_etablissements = entrees_agregats_structure_etablissements,
  agregats_artificialisation = entrees_agregats_enaf_artificialisation,
  agregats_enaf = entrees_agregats_enaf_artificialisation,
  agregats_reseaux = entrees_agregats_mobilite,
  agregats_surface_routiere = entrees_agregats_mobilite,
  agregats_stationnement = entrees_agregats_mobilite,
  agregats_ravitaillement = entrees_agregats_mobilite
)
agregats_a_formes <- Filter(
  function(entree) !is.null(entree$agregateur),
  registre_agregats())
grappes_formes <- unlist(lapply(agregats_a_formes, function(entree) {
  ressources_agregat <- Filter(
    function(r) identical(r$agregat, entree$nom),
    registre_ressources())
  batir_relais <- relais_par_agregat[[entree$nom]]
  relais <- if (is.null(batir_relais)) list() else batir_relais()
  grappe_formes(entree, ressources_agregat, relais = relais)
}), recursive = FALSE)
if (is.null(grappes_formes)) grappes_formes <- list()
# Issue #1424 S7 P5 : `brut_population_bracket` est déclaré par les DEUX
# agrégats ex-milieux (relais identique, même fonction
# entrees_agregats_enaf_artificialisation) : grappe_formes le génère donc
# deux fois, à l'identique. On ne garde que la première occurrence — les
# commandes dédupliquées sont byte-identiques par construction (même
# fonction, même cache), jamais un choix silencieux entre variantes
# (même discipline que la déduplication de grappe_couche1 ci-dessus).
grappes_formes <- grappes_formes[
  !duplicated(vapply(grappes_formes, function(t) t$name, character(1)))]

# Les verrous « données réelles » du registre plat (issue #1424 S5/S6) : les
# verrous ex-programmes (#1364 PR2, scindés par sujet en #1424 S7 P4) vivent
# dans le même registre — le même grappe_couche1 que les autres agrégats
# construit brut_membres_programmes / brut_subventions et leurs tables des
# vintages depuis leurs sous-ensembles du registre (les cinq sources ANCT et
# la source SCDL, fraîcheur par contenu via les `fichier_<id>`), et plus
# aucune cible publie_programmes ne câble le seam. La sélection des
# verrous se dérive de leurs dépendances déclarées contre les cibles déjà
# construites hors verrous (grappe_verrous) : le graphe étant complet, tous
# les verrous existent ; un build ciblé ne les tire que s'ils sont nommés.
# #1056 : la référence canonique (toujours publiée) lit la base EPCI extraite —
# le target fichier_epci_extrait est donc câblé pour TOUT run, pas seulement
# quand un verrou ou le raccordement le demande ; il fait partie des cibles
# existantes contre lesquelles la sélection des verrous se dérive.
cible_fichier_epci_extrait <- construire_cible_extraction("epci")
# #1450 PR2 : les cibles d'extraction des autres sources archives (une par
# source déclarée, générées UNE fois depuis membres_extraction()). La garde
# d'assemblage refuse toute cible déclarée dans `extractions_brut` du
# registre des agrégats absente du graphe assemblé (le contrat du registre
# ne voit pas le graphe — revue #1451, nit PR1) : une dérive de nommage
# refuse ICI, à la construction, jamais un brut câblé sur un symbole absent.
grappes_extractions <- grappe_extractions()
noms_cibles_extraction <- c(
  as.character(symbole_extraction("epci")),
  vapply(grappes_extractions, function(t) t$name, character(1)))
if (anyDuplicated(noms_cibles_extraction)) {
  stop("grappe des cibles d'extraction — cible en double : ",
       paste(unique(noms_cibles_extraction[
         duplicated(noms_cibles_extraction)]), collapse = ", "), ".",
       call. = FALSE)
}
cibles_extraction_declarees <- unique(unlist(lapply(
  registre_agregats(), function(a) {
    if (is.null(a$extractions_brut)) character(0)
    else vapply(a$extractions_brut, as.character, character(1))
  }), use.names = FALSE))
cibles_extraction_manquantes <- setdiff(
  cibles_extraction_declarees, noms_cibles_extraction)
if (length(cibles_extraction_manquantes)) {
  stop("grappe des cibles d'extraction — cible(s) déclarée(s) au registre ",
       "absente(s) du graphe : ",
       paste(cibles_extraction_manquantes, collapse = ", "), ".",
       call. = FALSE)
}
# Les cibles partagées du graphe, assemblées UNE fois (revue #1437 S-1) : la
# garde vérifie que leurs noms égalent la constante partagée
# (noms_referentiel_partage) lue aussi par cibles_cron() — une dérive de
# nommage refuse ICI, à la construction du graphe, jamais un verrou tombé en
# silence dans le run léger.
cibles_partagees <- list(
  fichier_epci_geo_api_cible, base_epci_cible, squelette_canonique_cible,
  classes_densite_cible, classes_littoral_cible, appartenances_cible,
  zones_appartenances_cible, reference_canonique_cible,
  forme_reference_cible, cible_fichier_epci_extrait)
# La garde elle-même vit dans le paquet (`verifier_cibles_partagees`,
# sources_registre.R — issue #1424 S7, carry-over D-1 : testable contre une
# constante divergente) ; l'appelant passe la lecture déjà faite ci-dessus.
verifier_cibles_partagees(cibles_partagees, referentiel_partage$cibles)
cibles_sans_verrous <- c(
  cibles_partagees,
  grappes_sources, grappes_couche1, grappes_formes, grappes_extractions
)
verifications <- grappe_verrous(
  cibles_existantes = noms_cibles_grappe(cibles_sans_verrous))

# La liste finale REPREND `cibles_partagees` telle quelle (issue #1424 S7,
# carry-over D-3) : plus aucune seconde énumération à la main des cibles
# partagées — un oubli dans la liste finale est structurellement impossible,
# et la garde ci-dessus couvre exactement ce qui part au graphe.
# NB : `cible_fichier_epci_extrait` n'est plus ré-ajoutée aux verifications
# (elle est déjà dans `cibles_partagees` — l'ancien doublon disparaît avec
# la reprise).
list(
  cibles_partagees,
  grappes_sources,
  grappes_couche1,
  grappes_formes,
  grappes_extractions,
  verifications
)
