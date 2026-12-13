# Verrou Mobilité e2e : le cache est une ENTRÉE explicite, jamais dérivée (#1381, #1430) --
# Depuis #1381, les extraits vivent À CÔTÉ du cache brut (`<racine>/extracted/`,
# jamais `<cache>/extracted/`) : `dossier_extrait_cache(cache)` =
# `file.path(dirname(cache), "extracted")`. Le verrou dérivait le cache de
# `base_epci` (`dirname(dirname(base_epci))`, la forme d'avant #1381) et passait
# `<racine>` comme cache au seam — la base INSEE épinglée cherchée dans
# `./extracted/`, introuvable. Aucune dérivation depuis un chemin de fichier ne
# peut réparer ça (`dossier_extrait_cache` est plusieurs-à-un en
# `basename(cache)` : tout nom de cache configuré, `LUSK_CACHE`, doit marcher).
# Le cache arrive donc en ARGUMENT depuis le graphe (sentinelle « cache » du
# registre, `CACHE_RUN`) — voir aussi l'assertion structurelle sur la commande
# du graphe dans test-targets-graphe-cinq-themes.R.
#
# Le verrou complet tourne sur des MOCKS : les micro-gardes `verifier_egale` /
# `verifier_vrai` (et le sous-verrou ravitaillement) sont neutralisés, les
# lecteurs/constructeurs retournent des tables vides de la bonne forme, et le
# seam `reference_territoires_canonique_du_cache` capture son argument `cache`.
# Le cache passé ici porte un nom SANS rapport avec « raw » : c'est exactement
# le cas qu'une déduction par nom de dossier raterait.

test_that("verifier_mobilite_e2e_reel transmet son argument cache verbatim au seam (#1430)", {
  racine <- tempfile("verif-mobilite-cache-")
  dir.create(file.path(racine, "extracted"), recursive = TRUE)
  on.exit(unlink(racine, recursive = TRUE))
  cache_personnalise <- file.path(racine, "mon-cache")
  base_epci_extrait <- file.path(racine, "extracted", "EPCI_au_01-01-2025.xlsx")

  table_vide <- function(...) data.frame(..., stringsAsFactors = FALSE)
  donnees_fix <- list(
    stations_service = table_vide(commune = character(0), fuel = numeric(0)),
    korrigo = table_vide(), bornes_recharges = table_vide(),
    stationnement_velo = table_vide()
  )
  base_fix <- table_vide(EPCI = character(0), DEP = character(0))
  analytiques_fix <- list(
    voitures_communes = table_vide(), reseaux_communes = table_vide(),
    # une ligne suffit : le verrou agrège `value ~ code` (aggregate refuse
    # les tables vides) — les valeurs sont sans objet, les gardes sont mockées
    voitures_territoires = table_vide(
      code = "53", detail = "sans_voiture", value = 0.1),
    reseaux_territoires = table_vide(
      code = character(0), detail = character(0), value = numeric(0)),
    offre_tc_communes = table_vide(
      part_proche = numeric(0), n_adresses = integer(0)),
    bornes_communes = table_vide(), stationnement_velo_communes = table_vide(),
    offre_cyclable_communes = table_vide(total_longueur = numeric(0)),
    offre_territoires = table_vide(
      code = character(0), key = character(0), detail = character(0),
      value = numeric(0))
  )
  indicateurs_fix <- table_vide(
    key = character(0), territoire = character(0), detail = character(0),
    rang_epci = integer(0), rang_reg = integer(0), rang_dep = integer(0))

  capture <- new.env(parent = emptyenv())
  capture$cache <- NULL
  capture$reference_payload <- NULL
  local_mocked_bindings(
    verifier_egale = function(obtenu, attendu, verrou, ...) invisible(TRUE),
    verifier_vrai = function(condition, verrou = "", detail = "") invisible(TRUE),
    verifier_ravitaillement_mobilite = function(...) invisible(TRUE),
    lire_epci = function(chemin) base_fix,
    construire_analytiques_mobilite = function(donnees, base, sortie = NULL) {
      analytiques_fix
    },
    lire_artefact_raccordement_national = function(chemin_enveloppe = NULL) list(),
    reference_territoires_canonique_du_cache = function(cache) {
      capture$cache <- cache
      "reference-mockee"
    },
    vintages_mobilite = function() list(),
    construire_payload_mobilite = function(analytiques, base, vintages,
                                           reference = NULL) {
      capture$reference_payload <- reference
      list(indicateurs = indicateurs_fix)
    },
    .package = "lusk"
  )

  resultat <- verifier_mobilite_e2e_reel(
    donnees_fix, base_epci = base_epci_extrait,
    raccordement = "raccordement-mocke", cache = cache_personnalise
  )
  expect_true(isTRUE(resultat))
  # le seam reçoit EXACTEMENT le cache du graphe — jamais un chemin dérivé de
  # `base_epci` (dont le dossier parent est `extracted/`, pas le cache)
  expect_identical(capture$cache, cache_personnalise)
  expect_identical(capture$reference_payload, "reference-mockee")

  # sans valeur par défaut : un appel non câblé échoue bruyamment plutôt que
  # de retomber en silence sur un cache deviné
  expect_error(
    verifier_mobilite_e2e_reel(
      donnees_fix, base_epci = base_epci_extrait,
      raccordement = "raccordement-mocke"
    ),
    "cache"
  )
})
