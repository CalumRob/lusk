# theme_economie ---------------------------------------------------------------
# Le module du thème Économie/Emploi (issue #96, gate A) : le descripteur
# theme_economie() que la machinerie partagée consomme sans jamais nommer le
# thème — la même forme que theme_habitat() / theme_demographie() après
# leurs PR3 (#1361/#1359).
#
# #1360 PR3 : le descripteur ne porte plus que les pièces du graphe et de la
# couche intermédiaire — le manifeste des sources (SIRENE régional, Flores
# A38/A88, RP Chômage), le builder de vintages, la construction des données
# (les builders de sources assemblés en une liste nommée) et la construction
# des agregats (`construire_agregats_economie`, la couche 1b v2 lue par les
# quatre builders de ressources_economie.R), plus le trait
# `forme_commune_v2 = TRUE` DÉCLARATIF (la branche payload classique de
# `grappe_theme` est supprimée en #1362 PR3 — plus aucun dispatch ne le
# lit ; il reste asserté par les tests de forme exacte). Le seam de
# publication `publier` (issue #97) et toute la
# chaîne v1 (indicateurs, rangs, directions, validations, aperçu, Histoire
# top-5, payload) sont supprimés dans le MÊME commit que l'ajout du trait :
# sans lui, `grappe_theme` créerait un target `payload_economie` appelant
# `compute_payload` — un descripteur qui ne colle plus au chemin classique.
# La source rp_emploi quitte le thème avec la chaîne dortoir (décision
# owner Q-E5) : son seul consommateur producteur était ce ratio parké.
# Ce qui ne vit pas ici : aucun alignement de dates entre sources, aucune
# comparaison (les LQ et rangs sont une loi de lecture côté app, Q-E4).

# MANIFEST_ECONOMIE ------------------------------------------------------------
# Le manifeste du thème : les fragments concaténés (la convention des
# fragments par source, issue #13) — une ligne par source, jamais de doublon de
# cache. Chaque source garde son vintage : SIRENE 2026-10 (référence
# 2026-09-30, publication 2026-11-18), Flores A38/A88 2024 (référence
# 2024-12-31, rechargement géographie 2026 publié 2026-08-27), RP Chômage
# 2023 (référence 2023-01-01, publication 2026-07-15). #1360 PR3 : le
# fragment RP Emploi (rp_emploi) a quitté le thème avec la chaîne dortoir
# (décision owner Q-E5) — son seul consommateur producteur. Le référentiel
# partagé « epci » n'est PAS une source Économie : la base des EPCI bretonne
# est la ressource transversale que les normalisateurs lisent dans le cache
# partagé (déclarée par les manifestes Démographie/Habitat) — jamais
# re-déclarée ici.
MANIFEST_ECONOMIE <- dplyr::bind_rows(
  MANIFEST_ECONOMIE_SIRENE,
  MANIFEST_ECONOMIE_FLORES,
  MANIFEST_ECONOMIE_CHOMAGE
)

# construire_donnees_economie --------------------------------------------------
# L'acte « trouver la donnée » du thème : les builders de sources — chacun
# décompresse son cache, normalise, persiste SA table sous
# data/processed/economie/ (idempotent, comme les builders des sources) — et
# assemble les tables normalisées en UNE liste nommée (la forme que la couche
# 1b `construire_agregats_economie` consomme). Les builders gardent leurs
# signatures et leurs sorties ; l'assembleur ne ré-implémente RIEN. Le
# référentiel EPCI partagé est lu par les builders dans le cache (lire_epci),
# comme dans la phase source-table (test-run-economie-contracts.R) — pas une
# source du thème. #1360 PR3 : rp_emploi ne fait plus partie de la liste
# (décision Q-E5 — la couche 1b ne le lisait déjà pas).
construire_donnees_economie <- function(cache = "data/raw") {
  flores <- construire_donnees_brut_flores(cache = cache)

  list(
    sirene_snapshot = construire_sirene_normalise(cache = cache),
    flores_a38 = flores$flores_a38$table,
    flores_a88 = flores$flores_a88$table,
    rp_chomage = construire_donnees_brut_chomage(cache = cache)$table
  )
}

# vintages_economie ------------------------------------------------------------
# Le builder de vintages du thème : la projection générique depuis le manifeste
# (vintages_depuis_manifest, vintage.R) — chaque source garde SA référence et
# SA publication, AUCUN alignement.
vintages_economie <- function(cache = "data/raw") {
  # Issue #1114 : le cache atteint la projection — sirene_snapshot est une base
  # `telechargement`, sa vintage vient du sidecar du run, jamais du littéral.
  vintages_depuis_manifest(MANIFEST_ECONOMIE, cache = cache)
}

# completer_communes_agregats_economie ------------------------------------------
# La complétion aux communes de la base EPCI fournie (couche 1b, Q-E3/D2) :
# une ligne par commune de la base, dans l'ordre de la base. Le remplissage
# nommé (colonne -> valeur) ne vaut que pour les communes ABSENTES de la
# table — une commune présente garde ses comptes tels quels, y compris un
# NA : un NA présent empoisonne ses agrégats au decliner (jamais de somme
# partielle, jamais transformé en 0 — revue #1413, should-fix spec : le
# remplissage par is.na() précédent convertissait silencieusement un NA
# présent en 0). Une commune de source hors de la base fournie est un
# refus nommant le code (les reshapes joignent déjà la base : un tel code
# est une rupture de contrat, jamais un agrégat fantôme). Helper de
# niveau module (testé directement) plutôt que closure locale.
completer_communes_agregats_economie <- function(table, base_epci,
                                                 remplissage = list()) {
  communes_base <- unique(as.character(base_epci$CODGEO))
  codes_table <- unique(as.character(table$commune))
  hors_base <- setdiff(codes_table, communes_base)
  if (length(hors_base)) {
    stop("Agregats économie — commune(s) hors de la base EPCI fournie : ",
         paste(hors_base, collapse = ", "),
         " (les tables de sources joignent déjà la base ; un code hors ",
         "base est une rupture de contrat, jamais un agrégat fantôme).",
         call. = FALSE)
  }
  presentes <- communes_base %in% codes_table
  complete <- dplyr::left_join(
    tibble::tibble(commune = communes_base), table, by = "commune")
  for (colonne in names(remplissage)) {
    complete[[colonne]][!presentes] <- remplissage[[colonne]]
  }
  complete
}

# construire_agregats_economie ---------------------------------------------------
# La couche 1b du producteur v2 (#1360 PR1, ADR-0053) : les COMPTES BRUTS par
# territoire dont les builders de ressources_economie.R ont besoin — là où
# les anciens `agreger_*_territoires` v1 (supprimés en PR3) calculaient
# chaque taux puis jetaient les comptes (`select(code, value)`), cet
# intermédiaire ne garde QUE les
# comptes : aucun taux, aucune part, aucun rang (les ratios naissent des
# Composantes, côté app). Fonction PURE : `donnees` est la liste de
# construire_donnees_economie et `base_epci` la base des EPCI fournie en
# ARGUMENT (la forme de lire_epci : CODGEO/LIBGEO/EPCI/LIBEPCI/DEP) — jamais lue par chemin
# dans la fonction (Q-E6 : un fichier lu par chemin serait invisible à
# l'invalidation du graphe). Les artefacts
# épinglés EGSS / NAF→A17 sont injectables par paramètre (défaut : les
# artefacts réels, même posture que mapper_activites_a17) ; le graphe
# targets (PR2) les passe toujours EXPLICITEMENT depuis ses cibles tracées
# (`entrees_agregats_economie` dans _targets.R : fichiers inst/extdata en
# cibles format = "file", artefacts construits sur ces chemins) — les
# défauts ne servent qu'aux appelants hors graphe (tests), jamais au run.
#
# Construction — UNE réutilisation, aucune seconde agrégation : les trois
# builders communaux existants (éco, chômage, effectifs via
# agreger_effectifs_travail — JAMAIS l'ancien chaînon analytique : le
# builder LQ-Flores, supprimé en PR3, s'arrêtait sur la totalité du run dès
# qu'une cellule K existe, le chemin effectifs la propage commune par
# commune — découplage D5 ; flores_a38 n'est pas requis ici, et rp_emploi a
# quitté la liste des données en PR3), le mapping A17 existant pour la
# structure, puis decliner_aux_niveaux appliqué à chaque jeu de mesures
# (il somme déjà au niveau, NA inclus) et les quatre blocs joints sur `code`.
#
# Complétion des communes (Q-E3/D2) : chaque table communale est complétée
# aux communes de la base EPCI fournie avant déclinaison. Une commune
# absente d'une source à COMPTES INCONNUS (Flores, RP chômage) entre avec
# des comptes NA : ses agrégats deviennent NA — jamais une somme partielle
# sur les seuls membres présents (une somme partielle ne serait plus la
# somme déclarée). Une commune absente du snapshot SIRENE entre à 0 : le
# snapshot ne porte que des cellules observées, l'absence y EST un zéro
# d'établissements (pas un inconnu), donc les sommes restent complètes.
# Le remplissage ne vaut que pour les communes ABSENTES de chaque table :
# une ligne présente garde ses comptes, y compris un NA, qui empoisonne
# alors ses agrégats (completer_communes_agregats_economie, testé
# directement). Une commune de source hors de la base fournie est un refus nommant le
# code (les reshapes joignent déjà la base : un tel code est une rupture
# de contrat, jamais un agrégat fantôme).
#
# Le drapeau K (`effectifs_salaries_k_contamine`) suit les comptes : toute
# cellule Flores en portée (mesure effectifs_salaries, secteurs ≠ _T) au
# statut K lève le drapeau de sa commune ; le decliner le SOMME comme une
# mesure, donc un niveau contenant un membre K le porte — c'est lui qui
# donne le Statut `suppressed` (Q-E2) là où une absence donne
# `not_available` (ressources_economie.R). `chomage` ne porte que les
# comptes `2` / `1T2` publiés du RP — jamais `actifs_occupes`, jamais la
# somme recalculée (D7). Les deux dénominateurs « total d'établissements »
# restent des faits distincts (D6) : `n_etablissements` (éco, non-mappés
# inclus) et `etab_total_mappe` (structure, Σ des 17 postes) — jamais
# aliasés. L'identité (code/type/epci/departement) vient du squelette
# PARTAGÉ squelette_territoires (compute.R, poids n_etablissements) —
# jamais re-dérivée ici (revue #1413 S1). Sortie : une ligne par territoire
# (communes de la base, leurs EPCI, leurs départements, « 53 »), colonnes
# code/type/epci/departement + les comptes, triée par bloc de type puis code.
construire_agregats_economie <- function(donnees, base_epci,
                                         artefact = artefact_egss(),
                                         correspondance = artefact_naf_a17()) {
  manquantes <- setdiff(c("sirene_snapshot", "flores_a88", "rp_chomage"),
                        names(donnees))
  if (length(manquantes)) {
    stop("Agregats économie — élément(s) absent(s) des donnees : ",
         paste(manquantes, collapse = ", "),
         " (flores_a38 n'est pas requis : les ressources v2 ",
         "ne lisent pas la LQ-Flores, supprimée en PR3).", call. = FALSE)
  }
  colonnes_base <- setdiff(c("CODGEO", "LIBGEO", "EPCI", "LIBEPCI", "DEP"),
                           names(base_epci))
  if (length(colonnes_base)) {
    stop("Agregats économie — colonne(s) absente(s) de la base EPCI fournie : ",
         paste(colonnes_base, collapse = ", "), ".", call. = FALSE)
  }
  if (anyNA(base_epci$CODGEO) || anyNA(base_epci$DEP) ||
      anyDuplicated(base_epci$CODGEO)) {
    stop(paste0("Agregats économie — la base EPCI fournie doit porter un ",
                "CODGEO unique non manquant par commune et un DEP non ",
                "manquant."),
         call. = FALSE)
  }

  # Éco (T3) : seuls les comptes survivent — la part communale et la
  # partition 100 %/partiel restent dans la table green v1.
  eco_communes <- construire_eco_activites_economie(
    donnees$sirene_snapshot, artefact)$table
  eco <- completer_communes_agregats_economie(
    eco_communes[c("commune", "n_eco", "n_etablissements")], base_epci,
    remplissage = list(n_eco = 0, n_etablissements = 0))

  # Chômage (T5) : chômeurs et population active PUBLIÉE (1T2) — la colonne
  # actifs_occupes du pivot RP ne traverse jamais (D7).
  chomage_communes <- construire_chomage_economie(donnees$rp_chomage)$table
  chomage <- completer_communes_agregats_economie(
    chomage_communes[c("commune", "chomeurs", "population_active")], base_epci)

  # Effectifs au lieu de travail (Flores A88) : la somme des divisions
  # (mesure effectifs_salaries, ≠ _T), NA préservé sur cellule K — plus le
  # drapeau K par commune, derivé des mêmes lignes en portée (statut
  # d'observation requis : sans lui, un K serait invisible).
  flores <- donnees$flores_a88
  if (!"statut_observation" %in% names(flores)) {
    stop("Agregats économie — colonne statut_observation absente de ",
         "flores_a88 : sans elle, une cellule K (non diffusée) serait ",
         "indistinguable d'une absence de commune.", call. = FALSE)
  }
  travail <- agreger_effectifs_travail(flores)
  contamines <- lignes_effectifs_salaries_flores(flores) %>%
    dplyr::group_by(.data$commune) %>%
    dplyr::summarise(
      effectifs_salaries_k_contamine = as.numeric(
        any(.data$statut_observation %in% "K")),
      .groups = "drop")
  effectifs_communes <- dplyr::left_join(
    dplyr::transmute(travail, commune,
                     effectifs_salaries = .data$workplace),
    contamines, by = "commune")
  effectifs <- completer_communes_agregats_economie(
    effectifs_communes, base_epci,
    remplissage = list(effectifs_salaries_k_contamine = 0))

  # Structure A17 : l'agrégation par activité puis le mapping officiel
  # existants, pivotés commune × poste (un poste absent = 0 — le snapshot
  # ne porte que des cellules observées), les 17 clés toujours présentes
  # (un poste sans aucun établissement breton reste une colonne à 0), le
  # total mappé en colonne propre (D6 : distinct de n_etablissements).
  cles_a17 <- names(VOCABULAIRE_NA17_OFFICIEL)
  colonnes_etab <- paste0("etab_", cles_a17)
  mappe <- mapper_activites_a17(
    agreger_sirene_par_activite(donnees$sirene_snapshot),
    correspondance)$mappe
  if (nrow(mappe)) {
    large <- tidyr::pivot_wider(
      mappe, id_cols = "commune", names_from = "activity_code",
      values_from = "n", values_fill = 0)
  } else {
    large <- tibble::tibble(commune = character())
  }
  for (cle in cles_a17) {
    if (!cle %in% names(large)) {
      large[[cle]] <- if (nrow(large)) 0 else numeric(0)
    }
  }
  names(large)[match(cles_a17, names(large))] <- colonnes_etab
  large$etab_total_mappe <- rowSums(large[, colonnes_etab, drop = FALSE])
  remplissage_structure <- stats::setNames(
    as.list(rep(0, length(colonnes_etab) + 1L)),
    c(colonnes_etab, "etab_total_mappe"))
  structure <- completer_communes_agregats_economie(
    large[c("commune", colonnes_etab, "etab_total_mappe")], base_epci,
    remplissage = remplissage_structure)

  # Une déclinaison par jeu de mesures (l'UNIQUE mécanique d'agrégation,
  # decliner_aux_niveaux), puis la jointure des comptes sur `code`. Les
  # quatre blocs portent les mêmes
  # codes par construction (mêmes communes complétées) : un écart serait
  # une incohérence interne — refus bruyant, jamais un NA de jointure
  # silencieux.
  blocs <- list(
    decliner_aux_niveaux(effectifs, base_epci,
                         c("effectifs_salaries",
                           "effectifs_salaries_k_contamine")),
    decliner_aux_niveaux(chomage, base_epci,
                         c("chomeurs", "population_active")),
    decliner_aux_niveaux(eco, base_epci, c("n_eco", "n_etablissements")),
    decliner_aux_niveaux(structure, base_epci,
                         c(colonnes_etab, "etab_total_mappe"))
  )
  for (bloc in blocs) {
    codes <- as.character(bloc$code)
    if (anyNA(codes) || anyDuplicated(codes)) {
      stop(paste0("Agregats économie — code(s) manquant(s) ou en double ",
                  "dans un bloc décliné par niveau : une déclinaison ne ",
                  "peut pas porter le même territoire deux fois."),
           call. = FALSE)
    }
  }
  codes_ref <- as.character(blocs[[1]]$code)
  for (bloc in blocs[-1]) {
    if (!setequal(as.character(bloc$code), codes_ref)) {
      stop(paste0("Agregats économie — les blocs de comptes ne portent ",
                  "pas les mêmes territoires (communes complétées ",
                  "incohérentes entre sources)."),
           call. = FALSE)
    }
  }
  agregats <- Reduce(function(a, b) dplyr::full_join(a, b, by = "code"), blocs)
  agregats$code <- as.character(agregats$code)

  # Identité du territoire : le squelette PARTAGÉ (compute.R) — la même
  # fonction que celle des agregats habitat/démographie (revue #1413 S1 :
  # plus de seconde dérivation code/type/epci/departement ici). Le poids de la
  # pluralité départementale est `n_etablissements` — le poids historique
  # du thème (le `n_c` SIRENE du squelette v1), lu dans la table éco
  # complétée (un NA de compte présent y est ramené à 0 POUR LE POIDS
  # seul, règle de nommage du squelette ; les comptes publiés des blocs
  # gardent leur NA). Sémantique partagée épinglée par les tests : lignes
  # EPCI epci = NA + departement de pluralité pondérée, lignes département
  # departement = code, région sans epci ni departement.
  communes_squelette <- base_epci %>%
    dplyr::transmute(
      code = as.character(.data$CODGEO), nom = .data$LIBGEO,
      departement = as.character(.data$DEP),
      epci = as.character(.data$EPCI), nom_epci = .data$LIBEPCI) %>%
    dplyr::left_join(
      dplyr::transmute(
        eco, code = .data$commune,
        n_etablissements = dplyr::coalesce(.data$n_etablissements, 0)),
      by = "code")
  squelette <- squelette_territoires(communes_squelette,
                                     poids = "n_etablissements")
  codes_squelette <- as.character(squelette$code)
  if (anyNA(codes_squelette) || anyDuplicated(codes_squelette)) {
    stop(paste0("Agregats économie — code(s) manquant(s) ou en double dans ",
                "le squelette partagé des territoires."),
         call. = FALSE)
  }
  if (!setequal(codes_squelette, agregats$code)) {
    stop(paste0(
      "Agregats économie — les territoires du squelette partagé et ceux ",
      "des comptes déclinés divergent (squelette sans comptes : ",
      paste(setdiff(codes_squelette, agregats$code), collapse = ", "),
      " ; comptes sans squelette : ",
      paste(setdiff(agregats$code, codes_squelette), collapse = ", "), ")."),
      call. = FALSE)
  }
  agregats <- dplyr::left_join(
    squelette[c("code", "type", "epci", "departement")], agregats,
    by = "code")

  agregats <- dplyr::select(
    agregats, "code", "type", "epci", "departement",
    "effectifs_salaries", "effectifs_salaries_k_contamine",
    "chomeurs", "population_active", "n_eco", "n_etablissements",
    dplyr::all_of(colonnes_etab), "etab_total_mappe")
  agregats <- agregats[order(match(agregats$type, REFERENCE_V2_TYPES),
                             agregats$code), , drop = FALSE]
  rownames(agregats) <- NULL
  agregats
}

# theme_economie ---------------------------------------------------------------
# Le descripteur du thème Économie/Emploi : la même forme post-PR3 que
# theme_habitat() / theme_demographie() — les pièces du graphe
# (theme/manifest/vintages/construire_donnees), l'intermédiaire couche 1b
# (`construire_territoires` = construire_agregats_economie, la fonction que
# grappe_formes_communes appelle par symbole dans _targets.R) et le trait
# `forme_commune_v2 = TRUE`. Le trait et la suppression du champ `publier`
# (le seam de publication #97) sont ATOMIQUES : sans le trait,
# `grappe_theme` créerait un target `payload_economie` appelant
# `compute_payload(brut_economie, theme = theme_economie(), …)` — un
# descripteur qui ne colle plus au chemin classique (#1362 PR3 :
# compute_payload et la branche payload de grappe_theme sont depuis
# supprimés). Avec le trait, aucun
# target payload n'existe pour ce thème, comme habitat et démographie ;
# la publication des quatre ressources reste la commande explicite
# `publish <id>` de l'owner (jamais une cible du graphe).
theme_economie <- function() {
  list(
    theme = "economie",
    manifest = MANIFEST_ECONOMIE,
    vintages = vintages_economie,
    construire_donnees = construire_donnees_economie,
    construire_territoires = construire_agregats_economie,
    forme_commune_v2 = TRUE
  )
}

