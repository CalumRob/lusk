# voitures_menage ----------------------------------------------------------------
# Le bloc voitures/ménage de la mobilité (issue #139 ; scindé par contenu en
# #1363 PR1) : le lecteur/pivot PUR des comptes RP LOG T12 (extraire_voitures,
# lire_voitures_communes), la demande communale v1 (calculer_voitures_communes,
# agreger_voitures_territoires — le chaînon v1 reste vivant jusqu'à #1363 PR6)
# et, ci-dessous, le brut et l'agrégat v2 de la ressource voitures_menage.

# extraire_voitures -------------------------------------------------------------
# Le pivot PUR de la demande : depuis la table longue du cube
# DS_RP_LOGEMENT_PRINC (lire_csv_long), les comptes voitures/ménage par
# commune — le code de table épinglé LOG T12 (sources_mobilite.R). Le filtre
# sélectionne les lignes « nombre de ménages » (RP_MEASURE = DWELLINGS) des
# résidences principales (OCS = DW_MAIN) au recensement 2023, avec les
# dimensions résiduelles au total (_T), croisées par la dimension CARS :
#   _T    -> menages_total (le nombre de ménages) ;
#   C0    -> menages_sans_voiture ;
#   C1    -> menages_une_voiture ;
#   C_GE2 -> menages_deux_plus.
# Depuis l'issue #368, la catégorie du MILIEU (C1 — un ménage avec une seule
# voiture) est publiée : les trois parts (0 / 1 / 2+) somment à 1 — la
# catégorie 1 était dans la source RP et manquait au payload (les seules
# parties sans_voiture / deux_plus ne sommaient pas à 1).
# Une colonne requise manquante (une vague qui change de structure) s'arrête
# ici, en nommant le champ fautif. Déterministe : trié par commune.
extraire_voitures <- function(long) {
  requises <- c("GEO", "GEO_OBJECT", "OCS", "L_STAY", "TDW", "CARS",
                "RP_MEASURE", "CARPARK", "NOR", "TSH", "BUILD_END",
                "NRG_SRC", "OBS_STATUS", "TIME_PERIOD", "OBS_VALUE")
  manquantes <- setdiff(requises, names(long))
  if (length(manquantes) > 0) {
    stop("Voitures/ménage corrompu — colonne(s) requise(s) du cube RP ",
         "manquante(s) : ", paste(manquantes, collapse = ", "), ".",
         call. = FALSE)
  }

  voitures <- long %>%
    dplyr::filter(
      GEO_OBJECT == "COM",
      TIME_PERIOD == 2023,
      OBS_STATUS == "A",
      RP_MEASURE == "DWELLINGS",
      OCS == "DW_MAIN",
      L_STAY == "_T", TDW == "_T", CARPARK == "_T", NOR == "_T",
      TSH == "_T", BUILD_END == "_T", NRG_SRC == "_T",
      CARS %in% c("_T", "C0", "C1", "C_GE2"),
      # la Bretagne : le préfixe départemental du code commune (le même filtre
      # que le snapshot porté — jamais une commune hors 22/29/35/56)
      substr(GEO, 1, 2) %in% DEPT_BRETAGNE
    ) %>%
    dplyr::select(GEO, CARS, OBS_VALUE) %>%
    tidyr::pivot_wider(id_cols = GEO, names_from = CARS,
                       values_from = OBS_VALUE) %>%
    dplyr::rename(commune = GEO, menages_total = `_T`,
                  menages_sans_voiture = C0, menages_une_voiture = C1,
                  menages_deux_plus = C_GE2)

  absentes <- setdiff(c("commune", "menages_total", "menages_sans_voiture",
                        "menages_une_voiture", "menages_deux_plus"),
                      names(voitures))
  if (length(absentes) > 0) {
    stop("Voitures/ménage corrompu — la dimension CARS du cube ne porte pas ",
         "les comptes attendus (C0 / C1 / C_GE2 / _T) : ",
         paste(absentes, collapse = ", "), ".", call. = FALSE)
  }
  voitures %>%
    dplyr::arrange(commune)
}

# lire_voitures_communes --------------------------------------------------------
# Le lecteur de la demande : lit le CSV long EXTRAIT de la cible
# `fichier_logements_extrait` (#1450 PR2 : aucun dézipage ici, le chemin
# extrait parvient en argument) et pivote la table longue du cube
# DS_RP_LOGEMENT_PRINC. Non testé dans la boucle (il lit le vrai fichier) ;
# le pivot (extraire_voitures) est testé sur la forme réelle.
lire_voitures_communes <- function(chemin_extrait) {
  long <- lire_csv_long(chemin_extrait)
  extraire_voitures(long)
}


# La demande : voitures par ménage --------------------------------------------
# Le code de table RP épinglé en recherche (2026-08-06, l'item 🔶 du contrat) :
# la table LOG T12 « Équipement automobile des ménages » du dossier complet
# INSEE, alimentée par le jeu MELODI DS_RP_LOGEMENT_PRINC (les exploitations
# principales du recensement) — la dimension CARS du cube :
#   C0    = ménage ne disposant d'aucune voiture ;
#   C1    = ménage disposant d'une seule voiture ;
#   C_GE1 = ménage disposant d'au moins une voiture ;
#   C_GE2 = ménage disposant de deux voitures ou plus ;
#   _T    = total (le nombre de ménages, RP_MEASURE = DWELLINGS).
# Les fichiers longs MELODI du dossier complet (DS_RP_MENAGES_COMP,
# DS_RP_POPULATION_PRINC) ne portent PAS les voitures — vérifié par un scan
# complet des deux fichiers le 2026-08-06 (RP_MEASURE ∈ {DWELLINGS,
# DWELLINGS_POPSIZE} pour le premier, {POP} pour le second). Depuis l'issue
# #368, les TROIS parties réelles (0 / 1 / 2+ voitures — C0 / C1 / C_GE2)
# sont publiées : elles SOMMENT à 1 (la catégorie du milieu C1 était dans la
# source et manquait au payload, qui ne publiait que sans_voiture / deux_plus).
# Les parts sont le miroir de la demande : le pendant quantitatif de l'offre
# d'accès du flagship. Le scalaire classé de la fiche est la part SANS voiture
# (high-is-good — ADR-0015, la désirabilité par clé déclarée dans
# DIRECTIONS_MOBILITE, mobilite.R).
CLES_VOITURES_MOBILITE <- c(sans_voiture = "part_sans_voiture",
                            une_voiture = "part_une_voiture",
                            deux_plus = "part_deux_plus")

# calculer_voitures_communes ---------------------------------------------------
# Les parts voitures/ménage COMMUNALES : part_sans_voiture = sans ÷ total,
# part_une_voiture = une ÷ total et part_deux_plus = deux-plus ÷ total, en
# fractions dans [0, 1] — jamais un taux pour 100 (le contrat des parts). Les
# trois parts somment à 1 par construction (C0 + C1 + C_GE2 = _T — la
# dimension CARS partitionne les ménages). Le nombre de ménages (le total) est
# porté comme POIDS : l'agrégation des niveaux est l'affaire
# d'agreger_voitures_territoires. La garde de forme s'arrête sur un input
# corrompu (une colonne manquante nomme le champ fautif) — jamais un succès
# partiel silencieux. Déterministe : trié par commune.
calculer_voitures_communes <- function(voitures) {
  requises <- c("commune", "menages_total", "menages_sans_voiture",
                "menages_une_voiture", "menages_deux_plus")
  manquantes <- setdiff(requises, names(voitures))
  if (length(manquantes) > 0) {
    stop("Voitures/ménage corrompu — colonne(s) requise(s) manquante(s) : ",
         paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }
  if (nrow(voitures) == 0) {
    stop("Voitures/ménage corrompu — aucune commune.", call. = FALSE)
  }
  voitures %>%
    dplyr::transmute(
      commune = commune,
      menages = menages_total,
      part_sans_voiture = menages_sans_voiture / menages_total,
      part_une_voiture = menages_une_voiture / menages_total,
      part_deux_plus = menages_deux_plus / menages_total
    ) %>%
    dplyr::arrange(commune)
}

# agreger_voitures_territoires -------------------------------------------------
# Les parts voitures/ménage aux QUATRE niveaux de territoire (commune / EPCI /
# département / région) en appliquant LA RÈGLE D'AGRÉGATION décidée
# (ADR-0012, CONTEXT.md « Taille ») : un agrégat est RECALCULÉ depuis les
# parties — Σ (part × ménages) ÷ Σ ménages, la moyenne pondérée par les
# ménages, JAMAIS la moyenne des parts communales. Les communes SANS EPCI (les
# îles — fix « Sans objet » #131) n'agrègent à AUCUN niveau EPCI. Une commune
# absente de la demande n'a pas de ligne ici. Sortie longue (code × key ×
# detail × value), triée par code puis détail — déterministe.
agreger_voitures_territoires <- function(voitures_communes, base_epci) {
  ctx <- voitures_communes %>%
    dplyr::left_join(base_epci[c("CODGEO", "EPCI", "DEP")],
                     by = c("commune" = "CODGEO"))

  agreger_part <- function(part) {
    dplyr::bind_rows(
      # commune : la part communale telle quelle
      ctx %>%
        dplyr::transmute(code = commune, value = .data[[part]]),
      # EPCI : la moyenne pondérée des communes membres — jamais les sans-EPCI
      ctx %>%
        dplyr::filter(!is.na(EPCI)) %>%
        dplyr::group_by(code = EPCI) %>%
        dplyr::summarise(value = sum(.data[[part]] * menages) / sum(menages),
                         .groups = "drop"),
      # département : la moyenne pondérée des communes du département
      ctx %>%
        dplyr::group_by(code = DEP) %>%
        dplyr::summarise(value = sum(.data[[part]] * menages) / sum(menages),
                         .groups = "drop"),
      # région : la moyenne pondérée de toutes les communes
      ctx %>%
        dplyr::summarise(code = "53",
                         value = sum(.data[[part]] * menages) / sum(menages),
                         .groups = "drop")
    ) %>%
      dplyr::select(code, value)
  }

  dplyr::bind_rows(lapply(names(CLES_VOITURES_MOBILITE), function(detail) {
    agreger_part(CLES_VOITURES_MOBILITE[[detail]]) %>%
      dplyr::mutate(key = "voitures_menage", detail = detail)
  })) %>%
    dplyr::select(code, key, detail, value) %>%
    dplyr::arrange(code, detail)
}

# construire_brut_voitures_menage ------------------------------------------------
# Le brut v2 de la demande (issue #1363 PR1) : le cube RP logements ÉTRAIT lu
# par la cible d'extraction `fichier_logements_extrait` (aucun dézippage ici) et
# pivoté par extraire_voitures — identique à l'ancien composant voitures de
# construire_donnees_mobilite.
construire_brut_voitures_menage <- function(
    cache = "data/raw",
    fichier_logements_extrait = file.path(
      dossier_extrait_cache(cache), "DS_RP_LOGEMENT_PRINC_2023_data.csv")) {
  lire_voitures_communes(
    chemin_extrait(fichier_logements_extrait,
                   "DS_RP_LOGEMENT_PRINC_2023_data.csv"))
}
