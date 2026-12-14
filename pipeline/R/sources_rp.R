# sources_rp --------------------------------------------------------------------
# Les fragments de source du dossier complet du recensement (issue #1424 S7) :
# la série historique (ex-manifest_milieux.R, éclaté par famille de source),
# les ménages et la population par âge et sexe — déclarées une seule fois
# pour le registre des sources (sources_registre.R). Le RP logements
# (sources_rp_logement.R) et le RP chômage (sources_rp_chomage.R) sont
# d'autres produits du recensement, déclarés dans leurs fragments propres.
#
# MANIFEST_SERIE_HISTORIQUE --------------------------------------------
# Le fragment série historique du recensement : l'id/URL/fichier de la source
# partagée de la population — DÉCLARÉ UNE SEULE FOIS, ici (issue #1424 S2 :
# population_serie.R référence ce fragment au lieu de retaper la ligne ; la
# note ci-dessous, plus complète, est la note canonique du registre — les
# champs publiés id/source/vintage/dates/licence sont identiques à l'ancienne
# copie Démographie). Milieux la consomme pour l'Histoire « Se
# densifier, s'étaler, ou s'en aller » (#174) : la règle de source d'ADR-0014
# (la population vient TOUJOURS de la série historique, jamais des champs
# embarqués de CONSOENAF — une seule population vraie par fiche) et la règle
# des DEUX HORLOGES (la fenêtre de l'Histoire dérive des deux millésimes RP les
# plus récents de la série — aujourd'hui 2017 et 2023 — jamais codée en dur ;
# elle glisse quand l'INSEE publie un nouveau recensement).
MANIFEST_SERIE_HISTORIQUE <- tibble::tribble(
  ~id, ~source, ~url, ~fichier, ~vintage, ~date_reference,
  ~date_publication, ~licence, ~note, ~mode, ~type,
  "serie_historique",
  "INSEE — Série historique du recensement",
  "https://api.insee.fr/melodi/file/DS_RP_SERIE_HISTORIQUE/DS_RP_SERIE_HISTORIQUE_2023_CSV_FR",
  "DS_RP_SERIE_HISTORIQUE_2023_CSV_FR.zip", "2023", "2023-01-01", "2026-06-30", "lov2",
  paste0(
    "La population du recensement 1968-2023 (POP), mesurée par l'INSEE — la ",
    "source partagée de la population (un seul id/URL pour tous les ",
    "consommateurs, le cache idempotent évite le re-téléchargement). L'Histoire ",
    "du thème (#174) ",
    "la consomme pour la règle de source d'ADR-0014 : la population vient ",
    "TOUJOURS de la série historique, jamais des champs embarqués de ",
    "CONSOENAF (une seule population vraie par fiche) — et pour la règle des ",
    "deux horloges : la fenêtre de l'Histoire dérive des deux millésimes RP ",
    "les plus récents de la série (aujourd'hui 2017 et 2023), jamais codée en ",
    "dur — elle glisse quand l'INSEE publie un nouveau recensement, les ",
    "annuels CONSOENAF se re-somment sur la fenêtre dérivée."
  ),
  "cron", "fichier"
)

# MANIFEST_MENAGES ----------------------------------------------------------------------
# Le fragment ménages du dossier complet : nombre de ménages (DWELLINGS) et
# population des ménages (DWELLINGS_POPSIZE) — ex-ligne inline de
# MANIFEST_DEMOGRAPHIE (l'ancien module de la population), déclarée ici depuis S7.
MANIFEST_MENAGES <- tibble::tribble(
  ~id, ~source, ~url, ~fichier, ~vintage, ~date_reference, ~date_publication, ~licence, ~note, ~mode, ~type,
  "menages",
  "INSEE — Ménages (dossier complet)",
  "https://api.insee.fr/melodi/file/DS_RP_MENAGES_COMP/DS_RP_MENAGES_COMP_2023_CSV_FR",
  "DS_RP_MENAGES_COMP_2023_CSV_FR.zip", "2023", "2023-01-01", "2026-06-30", "lov2",
  "Nombre de ménages (DWELLINGS) et population des ménages (DWELLINGS_POPSIZE)",
  "cron", "fichier"
)

# MANIFEST_AGE_DETAIL -----------------------------------------------------------------
# Le fragment population par sexe et âge (PRINC) du dossier complet : 7
# tranches exhaustives, par sexe (F / M) — ex-ligne inline de
# MANIFEST_DEMOGRAPHIE (l'ancien module de la population), déclarée ici depuis S7.
MANIFEST_AGE_DETAIL <- tibble::tribble(
  ~id, ~source, ~url, ~fichier, ~vintage, ~date_reference, ~date_publication, ~licence, ~note, ~mode, ~type,
  "age_detail",
  "INSEE — Population par sexe et âge (PRINC)",
  "https://api.insee.fr/melodi/file/DS_RP_POPULATION_PRINC/DS_RP_POPULATION_PRINC_2023_CSV_FR",
  "DS_RP_POPULATION_PRINC_2023_CSV_FR.zip", "2023", "2023-01-01", "2026-06-30", "lov2",
  "Structure par âge : 7 tranches exhaustives, par sexe (F / M)",
  "cron", "fichier"
)
