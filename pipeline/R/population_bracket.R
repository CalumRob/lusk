# population_bracket ------------------------------------------------------------
# La population du bracket (#174, issue #1424 S7 P5 — ex-theme_milieux.R
# scindé par contenu) : le lecteur de la SÉRIE HISTORIQUE du recensement
# (la source partagée avec la population — la règle de source d'ADR-0014 :
# la population vient TOUJOURS de là, jamais des champs embarqués de
# CONSOENAF) et le brut `brut_population_bracket` (une ligne par commune :
# pop_debut / pop_fin aux deux millésimes RP les plus récents de la série).
# Ce brut est l'entrée PARTAGÉE des deux agrégats ex-milieux : il donne les
# dénominateurs de `artif_par_habitant` (agregats_artificialisation.R) et les
# millésimes de la fenêtre de `conso_fenetre` (agregats_enaf.R) — UNE cible,
# jamais deux lectures de la série. Le fragment de source vit dans
# sources_rp.R (MANIFEST_SERIE_HISTORIQUE).

# NOM_FICHIER_SERIE_HISTORIQUE -------------------------------------------------
# Le nom du CSV long de la série historique du recensement DANS le dossier
# extrait du cache (le nom que le zip INSEE fixe). Le builder du thème le lit
# après l'extraction idempotente du zip (la même règle que la base des EPCI) ;
# les tests déposent leur fixture sous ce nom.
NOM_FICHIER_SERIE_HISTORIQUE <- "DS_RP_SERIE_HISTORIQUE_2023_data.csv"

# lire_serie_historique_pop ----------------------------------------------------
# Le lecteur de la population du bracket (#174) : lit le CSV long de la
# SÉRIE HISTORIQUE du recensement (la source partagée — la même que le thème
# Démographie ; la règle de source d'ADR-0014 : la population vient TOUJOURS
# de là, jamais des champs embarqués de CONSOENAF), ne garde que les lignes
# communes (GEO_OBJECT == "COM") de la mesure résidente (RP_MEASURE == "POP")
# au statut valide (OBS_STATUS == "A" — les doublons K/W tombent), puis
# dérive la FENÊTRE du bracket : les DEUX millésimes RP les plus récents
# présents dans la donnée (aujourd'hui 2017 et 2023). La règle des deux
# horloges (ADR-0014) : la fenêtre n'est JAMAIS codée en dur — elle glisse
# automatiquement quand l'INSEE publie un nouveau recensement dans la série.
# Retourne une ligne par commune : code, pop_debut, pop_fin, millesime_debut,
# millesime_fin (la population de la borne de départ et de la borne de fin).
lire_serie_historique_pop <- function(chemin) {
  if (!file.exists(chemin)) {
    stop("La série historique du recensement est absente du cache extrait (",
         chemin, ") — la source partagée de la population de l'Histoire ",
         "Milieux.", call. = FALSE)
  }
  pop <- lire_csv_long(chemin) %>%
    dplyr::filter(GEO_OBJECT == "COM", RP_MEASURE == "POP",
                  OBS_STATUS == "A") %>%
    dplyr::select(GEO, TIME_PERIOD, OBS_VALUE)

  millesimes <- sort(unique(pop$TIME_PERIOD))
  if (length(millesimes) < 2) {
    stop("La série historique du recensement ne porte pas deux millésimes de ",
         "population — l'Histoire Milieux ne peut pas dériver sa fenêtre.",
         call. = FALSE)
  }
  fenetre <- tail(millesimes, 2)  # les DEUX plus récents, jamais codés en dur

  pop %>%
    dplyr::filter(TIME_PERIOD %in% fenetre) %>%
    dplyr::mutate(
      borne = dplyr::if_else(TIME_PERIOD == fenetre[2], "fin", "debut")
    ) %>%
    tidyr::pivot_wider(id_cols = GEO, names_from = borne,
                       values_from = OBS_VALUE) %>%
    dplyr::rename(code = GEO, pop_debut = debut, pop_fin = fin) %>%
    dplyr::mutate(millesime_debut = fenetre[1], millesime_fin = fenetre[2])
}

# construire_brut_population_bracket --------------------------------------------
# Le brut du bracket : extrait le zip de la série historique du cache
# (idempotent — le même seam que l'ancien assembleur du bundle), lit la
# population du bracket (lire_serie_historique_pop ci-dessus), persiste la
# table sous data/processed/milieux/ et la retourne — une ligne par commune
# de la série : code, pop_debut, pop_fin, millesime_debut, millesime_fin.
# AUCUNE jointure sur la base des EPCI ici : les communes de la série hors
# base tombent aux jointures À GAUCHE des agrégats (artificialisation joint
# le bracket sur ses communes ; enaf n'en lit que les millésimes par code),
# exactement comme l'ancien left_join de l'assembleur sur la base.
construire_brut_population_bracket <- function(cache = "data/raw",
                                               sortie = "data/processed/milieux/population_bracket.rds") {
  extrait <- dossier_extrait_cache(cache)
  if (!dir.exists(extrait)) dir.create(extrait, recursive = TRUE)

  # la série historique du recensement est partagée entre les thèmes (le même
  # id/URL que Démographie) : le manifeste du thème la télécharge, on l'extrait
  # ici (idempotent) pour lire la population du bracket — la fenêtre dérive
  # des deux millésimes RP les plus récents de la donnée (la règle des deux
  # horloges, ADR-0014)
  zip_serie <- MANIFEST_SERIE_HISTORIQUE$fichier[[1L]]
  suppressWarnings(
    utils::unzip(file.path(cache, zip_serie), exdir = extrait, overwrite = FALSE)
  )
  bracket <- lire_serie_historique_pop(
    file.path(extrait, NOM_FICHIER_SERIE_HISTORIQUE))

  if (!dir.exists(dirname(sortie))) dir.create(dirname(sortie), recursive = TRUE)
  readr::write_rds(bracket, sortie)
  bracket
}
