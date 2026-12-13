# Verrou Mobilité e2e : plus de payload v1, plus d'argument cache ---------------
# Décision owner du 2026-12-13 (option A, #1363) : la dernière partie du
# verrou construisait le payload v1 Mobilité
# (`reference_territoires_canonique_du_cache(cache)` ->
# `construire_payload_mobilite(...)`) et assertait dessus (clé B316 dans
# `payload$indicateurs`, rangs-en-contexte, parts voitures du payload).
# Depuis #1399 la référence canonique porte des lignes bv/uu dont les codes
# égalent des codes commune (272 codes) et le validateur v1, qui clef par
# code seul, refuse « la table de référence a des territoires en double ».
# Aucune cible ne construit ni ne publie le payload v1 depuis ; #1363 le
# retire. Le verrou garde donc TOUTES ses assertions analytiques (réseau
# cyclable par commune, ratio B316, raccordement lu en épingle, offres,
# voitures/réseaux par territoire) et ne construit plus ni référence ni
# payload — son argument `cache` (la sentinelle « cache » du registre,
# #1430, qui ne servait qu'à lire la référence) disparaît avec lui.
# Voir aussi l'assertion structurelle sur la commande du graphe dans
# test-targets-graphe-cinq-themes.R et la commande épinglée de
# test-verrous-registre.R.
#
# Le verrou complet tourne sur des MOCKS : les micro-gardes `verifier_egale` /
# `verifier_vrai` (et le sous-verrou ravitaillement) sont neutralisés, les
# lecteurs/constructeurs retournent des tables vides de la bonne forme, et les
# seams v1 (`reference_territoires_canonique_du_cache`,
# `construire_payload_mobilite`) sont piégés : le moindre appel fait échouer
# le test.

test_that("verifier_mobilite_e2e_reel ne construit ni référence ni payload v1 et n'a plus d'argument cache", {
  verifieur <- getFromNamespace("verifier_mobilite_e2e_reel", "lusk")
  expect_identical(names(formals(verifieur)),
                   c("donnees", "base_epci", "raccordement"))
  corps <- paste(deparse(body(verifieur)), collapse = "\n")
  expect_false(grepl("construire_payload_mobilite", corps, fixed = TRUE))
  expect_false(grepl("reference_territoires_canonique_du_cache", corps,
                     fixed = TRUE))
  expect_false(grepl("payload$indicateurs", corps, fixed = TRUE))

  # le registre suit : aucun argument cache, aucune sentinelle « cache »
  registre <- registre_verrous()
  entree <- registre[[match(
    "mobilite_e2e",
    vapply(registre, function(e) e$slug, character(1)))]]
  expect_false("cache" %in% names(entree$args))
  expect_false("cache" %in% unname(unlist(entree$args)))
})

test_that("verifier_mobilite_e2e_reel tourne sur mocks sans cache et sans appeler les seams v1", {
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

  capture <- new.env(parent = emptyenv())
  capture$seam_v1_appele <- FALSE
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
      capture$seam_v1_appele <- TRUE
      "reference-piegee"
    },
    construire_payload_mobilite = function(...) {
      capture$seam_v1_appele <- TRUE
      list(indicateurs = table_vide())
    },
    .package = "lusk"
  )

  resultat <- verifier_mobilite_e2e_reel(
    donnees_fix, base_epci = "base-epci-mockee",
    raccordement = "raccordement-mocke"
  )
  expect_true(isTRUE(resultat))
  expect_false(capture$seam_v1_appele)

  # un argument cache résiduel est refusé bruyamment, jamais consommé en silence
  expect_error(
    verifier_mobilite_e2e_reel(
      donnees_fix, base_epci = "base-epci-mockee",
      raccordement = "raccordement-mocke", cache = "cache-mocke"
    ),
    "unused argument"
  )
})
