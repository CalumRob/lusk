# helper-fixture-logement ------------------------------------------------------
# Le jeu de données synthétique des trois sources logement/DVF/DPE (issue #17,
# étendu #18) : la même trame que le fixture Démographie (6 communes /
# 2 EPCIs / 2 départements / région) étendue aux trois sources, DANS LA FORME
# des tables processées que les trois bruts assemblent (les
# reshape/nettoyages #14/#15/#16 sont testés par leurs propres tests ; ici on
# consomme LEUR sortie) :
#   - communes   : la table du stock RP Logements (une ligne par commune,
#                  rp-logement-fixture.csv) — le brut `brut_logement_stock` ;
#   - transactions : la table des mutations DVF dédupliquées (une ligne par
#                  mutation, dvf-fixture.csv) — le brut `brut_prix_dvf` ;
#   - dpe        : la table DPE processée — le fixture brut (dpe-fixture.csv)
#                  passe par nettoyer_dpe() dans le helper, comme le fait le
#                  pipeline réel (construire_dpe_processe) : les cas de
#                  dédoublonnage et de pondération des immeubles arrivent au
#                  compute VRAIMENT résolus, pas préparés à la main — le brut
#                  `brut_dpe`.
# Le jeu couvre : un ex æquo de médiane prix/m² (A1/C), un cas n < 10 (D),
# un cas poolé-vs-année (B), un cas n < 30 (D), un immeuble pondéré poids > 1
# (IMM-B1 poids 20, IMM-B2 10 - 1), un dédoublonnage (M-C1 remplacé par M-C2) —
# et, depuis l'issue #18, les cas de ratios DPE des anciennes quatre
# lectures de l'état énergétique du parc (relus comme ratios de
# Composantes depuis #1361 PR3) : A1 (22001), B (29001), E (22003)
# performant, F (22004) passoire, D (22002) le cas n < 30 supprimé.

load_fixture_logement <- function() {
  communes <- readr::read_csv(
    testthat::test_path("fixtures", "rp-logement-fixture.csv"),
    col_types = readr::cols(
      code = readr::col_character(),
      departement = readr::col_character(),
      epci = readr::col_character()
    ),
    show_col_types = FALSE
  )
  transactions <- readr::read_csv(
    testthat::test_path("fixtures", "dvf-fixture.csv"),
    col_types = readr::cols(
      id_mutation = readr::col_character(),
      code_commune = readr::col_character(),
      date_mutation = readr::col_character(),
      annee = readr::col_character(),
      departement = readr::col_character()
    ),
    show_col_types = FALSE
  )
  dpe_brut <- readr::read_csv(
    testthat::test_path("fixtures", "dpe-fixture.csv"),
    col_types = readr::cols(
      .default = readr::col_character(),
      nombre_appartement = readr::col_double()
    ),
    show_col_types = FALSE
  )

  list(
    communes = communes,
    transactions = transactions,
    dpe = nettoyer_dpe(dpe_brut)
  )
}

# --- Le fixture des ressources v2 logement/DVF/DPE (issue #1424 S7 P2) -------
# Les trois sous-agrégats du fixture commité + le jeu de la référence mini
# publiée en fichier via le seam partagé `reference_v2_minimale_test`
# (helper-reference-canonique.R) + les trois tables de vintages (projections
# directes pour le stock et le prix, builder réel pour le DPE). Mémoïsé par
# session de test, comme l'ancien `habitat_v2_fixture`.
fixture_ressources_logement <- local({
  cache <- NULL
  function() {
    if (!is.null(cache)) return(cache)
    # S4 : squelette canonique du fixture (épingle = logements — le
    # squelette historique du thème, octet pour octet)
    fx <- load_fixture_logement()
    squelette <- squelette_canonique_depuis_communes_test(
      fx$communes, fx$communes$logements)
    agregats_stock <- construire_agregats_logement_stock(
      fx$communes, squelette)
    agregats_dpe <- construire_agregats_dpe(fx$dpe, squelette)
    agregats_prix <- construire_agregats_prix_dvf(
      fx$transactions, squelette)
    recu_ref <- reference_v2_minimale_test(
      agregats_stock, repertoire = tempfile("ref-logement-"))
    cache <<- list(
      agregats_stock = agregats_stock,
      agregats_dpe = agregats_dpe,
      agregats_prix = agregats_prix,
      jeu = lire_reference_v2_jeu(recu_ref$chemin),
      squelette = squelette,
      vintages_stock = vintages_depuis_manifest(sources_pour(
        registre_agregats()[["logement_stock"]]$sources)),
      vintages_dpe = vintages_dpe(),
      vintages_prix = vintages_depuis_manifest(sources_pour(
        registre_agregats()[["prix_dvf"]]$sources))
    )
    cache
  }
})

# L'agrégat (et les vintages) d'UNE ressource du fixture, par son id — le
# routage est DÉRIVÉ du registre des ressources (revue #1441 S3) : un id
# inconnu ou un agrégat inattendu refuse bruyamment, jamais un défaut
# silencieux vers le prix.
routage_ressource <- function(id) {
  registre <- registre_ressources()
  rang <- match(id, vapply(registre, `[[`, character(1), "id"))
  if (is.na(rang)) {
    stop("routage fixture — id inconnu du registre des ressources : ", id,
         call. = FALSE)
  }
  registre[[rang]]$agregat
}

agregats_pour_ressource <- function(fx, id) {
  switch(routage_ressource(id),
         agregats_logement_stock = fx$agregats_stock,
         agregats_dpe = fx$agregats_dpe,
         agregats_prix_dvf = fx$agregats_prix,
         stop("agregats_pour_ressource — agrégat inattendu pour ", id,
              call. = FALSE))
}

vintages_pour_ressource <- function(fx, id) {
  switch(routage_ressource(id),
         agregats_logement_stock = fx$vintages_stock,
         agregats_dpe = fx$vintages_dpe,
         agregats_prix_dvf = fx$vintages_prix,
         stop("vintages_pour_ressource — agrégat inattendu pour ", id,
              call. = FALSE))
}

# Les vintages d'UNE ressource hors fixture (agregats synthétiques des tests),
# dérivés de SON entrée du registre des agrégats : projection directe quand
# `vintages_builder` est NULL, builder réel DPE sinon.
vintages_pour_ressource_id <- function(id) {
  agregat <- routage_ressource(id)
  agregats <- registre_agregats()
  noms <- vapply(agregats, function(a) if (is.null(a$nom)) "" else a$nom,
                 character(1))
  entree <- agregats[[match(agregat, noms)]]
  if (is.null(entree$vintages_builder)) {
    vintages_depuis_manifest(sources_pour(entree$sources))
  } else if (identical(entree$vintages_builder, "vintages_dpe")) {
    vintages_dpe()
  } else {
    stop("vintages_pour_ressource_id — builder de vintages inattendu pour ",
         id, " : ", entree$vintages_builder, call. = FALSE)
  }
}

# Une cellule du long produit par un builder.
cellule_logement_v2 <- function(res, cible, axe = NULL, cle = NULL) {
  cellules <- res$cellules
  sel <- cellules$cible == cible
  if (!is.null(axe)) sel <- sel & cellules[[axe]] == cle
  bloc <- cellules[sel, , drop = FALSE]
  expect_equal(nrow(bloc), 1L)
  bloc
}

# L'aller-retour écrivain/lecteur : la forme canonique relue du fichier
# est identique à celle rendue par l'écrivain (même validation, un seul
# chemin — la forme fichier, jamais une seconde copie).
ronde_logement_v2 <- function(res, jeu) {
  recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                               jeu$ordre_cibles,
                               repertoire = tempfile("formes-logement-"),
                               types_cibles = jeu$types_cibles)
  expect_identical(lire_forme_commune(recu$chemin, jeu$ordre_cibles,
                                      jeu$types_cibles),
                   recu$forme)
  recu
}
