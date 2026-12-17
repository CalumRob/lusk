# test-subventions-domaines-scdl --------------------------------------------------
# La nomenclature des domaines SCDL est déclarée côté app-owned dans la table
# unique des libellés v2 (`app/src/contenu/libelles-v2.json`,
# `subventions_par_domaine.axes.domaine.cles` ; issue #1151). Le producteur fait
# autorité : depuis la relève du 2026-11-23 le jeu source émet 43 domaines. La
# liste attendue ci-dessous est transcrite de l'écart mesuré dans l'issue — (39
# déclarés − 11 émis/non déclarés) + 7 déclarés absents du source. Ce test
# verrouille la déclaration des 43 domaines dans le lecteur R unique des
# libellés v2, pas les faits du jeu source.

domaines_scdl_attendus <- function() {
  c(
    "Accompagnement de projets éducatifs des lycées et des initiatives des jeunes",
    "Accompagnement des dynamiques territoriales emploi formation",
    "Accompagnement des entreprises et de l'emploi",
    "Accompagnement des investissements des établissements privés",
    "Actions européennes et internationales",
    "Agriculture, filière bois et alimentation",
    "Apprentissage",
    "Biodiversité",
    "Cinéma, livre, radio et pratiques culturelles",
    "Soutien au développement local",
    "Création, développement et transmission d'entreprises",
    "Dynamiques territoriales",
    "Développement des secteurs clés de l'économie bretonne",
    "Eau",
    "Economie sociale et solidaire et innovation sociale",
    "Energie et ressources",
    "Enseignement supérieur et vie étudiante",
    "Equipements des lycées publics",
    "Fonctionnement des lycées publics",
    "Patrimoine bâti des lycées publics",
    "Fonds d'intervention régional",
    "Accès à la formation",
    "Aide aux apprenants",
    "Offre de formation",
    "Formations sanitaires et sociales et santé",
    "Information et promotion",
    "Infrastructures de mobilités, matériels et gares",
    "Ports",
    "Aéroports",
    "Canaux de Bretagne",
    "Innovation et économie de la connaissance",
    "Inventaire et valorisation du patrimoine",
    "Jeunesse, égalité des droits et vie associative",
    "Langues de Bretagne",
    "Orientation et information sur les métiers",
    "Participation au fonctionnement des établissements privés",
    "Pêche, aquaculture et développement maritime",
    "Recherche",
    "Spectacle vivant, arts plastiques et pratiques culturelles",
    "Sports",
    "Structuration de l'économie bretonne et économie circulaire",
    "Tourisme",
    "Usages numériques et cybersécurité"
  )
}

test_that("subventions_par_domaine déclare exactement les 43 domaines SCDL dans libelles-v2.json (#1151)", {
  libelles <- lire_libelles_v2()
  cles <- libelles$subventions_par_domaine$axes$domaine$cles

  attendus <- domaines_scdl_attendus()
  expect_length(attendus, 43L) # verrou de la transcription de l'issue
  expect_false(anyDuplicated(attendus) > 0L)
  expect_length(cles, 43L)
  expect_setequal(names(cles), attendus)
})
