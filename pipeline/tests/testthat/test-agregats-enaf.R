# Couverture de la source Cerema (#1362, décision owner A ; scindée par
# contenu en #1424 S7 P5) : le fichier Cerema ne couvre pas toutes les
# communes de la base des EPCI (Île-de-Sein 29083 et Île-Molène 29084 sur
# données réelles). Le brut consommation part de la base des EPCI (les
# 1 202), Cerema joint à gauche : une commune hors couverture garde sa
# ligne (identité), ses colonnes de consommation sont NA *parce que la
# source ne la couvre pas* — distinction portée par `consoenaf_couvert` ;
# ses états OCS-GE (brut des états) et sa population (bracket) sont mesurés
# comme les autres.
#
# Règle d'agrégation (décision owner A, une seule implémentation dans
# construire_agregats_enaf) : pour les mesures de consommation
# (annuels, totaux de période, naf21art25, surfcom2025, conso_fenetre),
# le total EPCI / département / région est la somme des communes
# COUVERTES — une commune hors couverture est exclue (jamais comptée 0,
# jamais un poison) ; une commune couverte à valeur NA (inconnue DANS la
# source) empoisonne toujours son niveau. Les états OCS-GE et les
# populations, couverts partout, somment toutes les communes membres
# (construire_agregats_artificialisation). Un agrégat qui exclut des
# communes non couvertes est `measured` pour ce qu'il couvre — pas de
# statut « partiel ».
# Depuis #1424 S7 P5, `conso_fenetre` n'est plus une colonne du brut : elle
# est DÉRIVÉE par l'agrégat enaf (les annuels de la fenêtre du bracket) —
# les tables à la main portent donc l'annuel naf17art18 dans la fenêtre
# 2017-2023 (400/800), et la fenêtre attendue est sa somme avec naf21art22.

# --- Fixture à la main : une commune hors couverture dans l'EPCI X ----------

communes_sans_couverture <- function() {
  complet <- tibble::tibble(
    code = c("22001", "22099", "29001"),
    nom = c("Commune A1", "Commune Ile", "Commune B"),
    departement = c("22", "22", "29"),
    epci = c("200000001", "200000001", "200000002"),
    nom_epci = c("EPCI X", "EPCI X", "EPCI Y"),
    consoenaf_couvert = c(TRUE, FALSE, TRUE),
    naf11art12 = c(10, NA_real_, 20),
    naf17art18 = c(400, NA_real_, 800),
    naf21art22 = c(30, NA_real_, 40),
    naf11art25 = c(1000, NA_real_, 2000),
    naf21art25 = c(100, NA_real_, 200),
    surfcom2025 = c(1000000, NA_real_, 2000000),
    pop_debut = c(1000, 100, 2000),
    pop_fin = c(1100, 120, 2100),
    millesime_debut = 2017L,
    millesime_fin = 2023L,
    artif_m2 = c(200, 50, 400),
    artif_m3 = c(300, 60, 500),
    millesime_ocsge_debut = 2021L,
    millesime_ocsge_fin = 2025L
  )
  # les trois bruts à la main, découpés par bloc (la fenêtre 2017-2023
  # somme naf17art18 + naf21art22 : 430 / NA / 840)
  list(
    brut_conso = complet[, c("code", "nom", "departement", "epci", "nom_epci",
                             "consoenaf_couvert", "naf11art12", "naf17art18",
                             "naf21art22", "naf11art25", "naf21art25",
                             "surfcom2025")],
    bracket = complet[, c("code", "pop_debut", "pop_fin",
                          "millesime_debut", "millesime_fin")],
    brut_etats = complet[, c("code", "nom", "departement", "epci", "nom_epci",
                             "artif_m2", "artif_m3",
                             "millesime_ocsge_debut", "millesime_ocsge_fin")]
  )
}

# Les deux agrégats des tables à la main sur UN squelette partagé (celui
# du graphe) : squelette bâti depuis le brut consommation (naf11art25).
agregats_sans_couverture <- function(tables) {
  squelette <- squelette_enaf_artificialisation_fixture(tables$brut_conso)
  list(
    enaf = construire_agregats_enaf(tables$brut_conso, tables$bracket,
                                    squelette),
    artificialisation = construire_agregats_artificialisation(
      tables$brut_etats, tables$bracket, squelette)
  )
}

test_that("construire_agregats_enaf + construire_agregats_artificialisation : hors couverture exclue des sommes de consommation, jamais 0 ni poison", {
  agregats <- agregats_sans_couverture(communes_sans_couverture())
  territoires <- agregats$enaf
  t <- function(code, type = NULL) {
    bloc <- territoires[territoires$code == code, ]
    if (!is.null(type)) bloc <- bloc[bloc$type == type, ]
    expect_equal(nrow(bloc), 1L, info = paste(code, type))
    bloc
  }
  ta <- function(code, type = NULL) {
    bloc <- agregats$artificialisation[agregats$artificialisation$code == code, ]
    if (!is.null(type)) bloc <- bloc[bloc$type == type, ]
    expect_equal(nrow(bloc), 1L, info = paste(code, type))
    bloc
  }

  # La commune hors couverture : ses consommations sont NA (pas de source),
  # mais son stock OCS-GE et sa population sont là (agrégat artificialisation).
  ile <- t("22099", "commune")
  expect_true(is.na(ile$naf11art12))
  expect_true(is.na(ile$naf21art25))
  expect_true(is.na(ile$surfcom2025))
  expect_true(is.na(ile$conso_fenetre))
  ile_a <- ta("22099", "commune")
  expect_equal(ile_a$artif_m2, 50)
  expect_equal(ile_a$artif_m3, 60)
  expect_equal(ile_a$pop_debut, 100)

  # EPCI X = 22001 seule pour la consommation (22099 exclue, pas comptée 0 —
  # le total est celui des communes couvertes) ; les états somment les deux.
  x <- t("200000001", "epci")
  expect_equal(x$naf11art12, 10)
  expect_equal(x$naf21art22, 30)
  expect_equal(x$naf11art25, 1000)
  expect_equal(x$naf21art25, 100)
  expect_equal(x$surfcom2025, 1000000)
  # la fenêtre 2017-2023 dérivée des annuels : naf17art18 (400) + naf21art22 (30)
  expect_equal(x$conso_fenetre, 430)
  expect_equal(ta("200000001", "epci")$artif_m2, 200 + 50)
  expect_equal(ta("200000001", "epci")$artif_m3, 300 + 60)
  expect_equal(ta("200000001", "epci")$pop_debut, 1000 + 100)

  # Département 22 = même somme couverte ; région = 22001 + 29001 couverts.
  expect_equal(t("22", "departement")$naf21art25, 100)
  expect_equal(t("22", "departement")$surfcom2025, 1000000)
  reg <- t("53", "region")
  expect_equal(reg$naf11art12, 10 + 20)
  expect_equal(reg$naf21art25, 100 + 200)
  expect_equal(reg$naf11art25, 1000 + 2000)
  expect_equal(reg$surfcom2025, 1000000 + 2000000)
  expect_equal(reg$conso_fenetre, 430 + 840)
  # … et les états / populations de la région somment TOUTES les communes.
  expect_equal(ta("53", "region")$artif_m2, 200 + 50 + 400)
  expect_equal(ta("53", "region")$pop_fin, 1100 + 120 + 2100)
})

test_that("construire_agregats_enaf : une valeur NA DANS la source (commune couverte) empoisonne toujours le niveau", {
  complet <- tibble::tibble(
    code = c("22001", "22002", "29001"),
    nom = c("Commune A1", "Commune NA", "Commune B"),
    departement = c("22", "22", "29"),
    epci = c("200000001", "200000001", "200000002"),
    nom_epci = c("EPCI X", "EPCI X", "EPCI Y"),
    # 22002 est PRÉSENTE au fichier Cerema — ses cellules vides sont des
    # inconnues dans la source, pas une absence de couverture.
    consoenaf_couvert = c(TRUE, TRUE, TRUE),
    naf11art12 = c(10, NA_real_, 20),
    naf17art18 = c(400, NA_real_, 800),
    naf21art25 = c(100, NA_real_, 200),
    naf11art25 = c(1000, NA_real_, 2000),
    surfcom2025 = c(1000000, 500000, 2000000),
    pop_debut = c(1000, 500, 2000),
    pop_fin = c(1100, 550, 2100),
    millesime_debut = 2017L,
    millesime_fin = 2023L,
    artif_m2 = c(200, 70, 400),
    artif_m3 = c(300, 80, 500)
  )
  squelette <- squelette_enaf_artificialisation_fixture(complet)
  territoires <- construire_agregats_enaf(
    complet[, c("code", "nom", "departement", "epci", "nom_epci",
                "consoenaf_couvert", "naf11art12", "naf17art18",
                "naf21art25", "naf11art25", "surfcom2025")],
    complet[, c("code", "pop_debut", "pop_fin",
                "millesime_debut", "millesime_fin")],
    squelette)
  artif_agg <- construire_agregats_artificialisation(
    complet[, c("code", "nom", "departement", "epci", "nom_epci",
                "artif_m2", "artif_m3")],
    complet[, c("code", "pop_debut", "pop_fin",
                "millesime_debut", "millesime_fin")],
    squelette)
  t <- function(code, type) {
    bloc <- territoires[territoires$code == code & territoires$type == type, ]
    expect_equal(nrow(bloc), 1L, info = paste(code, type))
    bloc
  }

  # EPCI X, département 22 et région : NA (aucune somme partielle) — le cas
  # opposé de l'exclusion : la source couvre la commune, sa valeur manque.
  # La fenêtre dérivée hérite du NA (naf17art18 NA chez 22002, couvert).
  expect_true(is.na(t("200000001", "epci")$naf11art12))
  expect_true(is.na(t("200000001", "epci")$naf21art25))
  expect_true(is.na(t("22", "departement")$naf21art25))
  expect_true(is.na(t("53", "region")$naf21art25))
  expect_true(is.na(t("53", "region")$conso_fenetre))
  # La surface de 22002 EST dans la source : elle entre dans la somme
  # couverte de surfcom2025 même si sa consommation est inconnue.
  expect_equal(t("200000001", "epci")$surfcom2025, 1000000 + 500000)
  # Les états restent mesurés partout (OCS-GE couvre tout le monde).
  expect_equal(artif_agg$artif_m2[artif_agg$code == "200000001"], 200 + 70)
  expect_equal(artif_agg$artif_m3[artif_agg$code == "53"], 300 + 80 + 500)
})

test_that("ressources v2 : l'île est measured en artif, not_available en consommation ; ses niveaux sont measured sur les couverts", {
  agregats <- agregats_sans_couverture(communes_sans_couverture())
  jeu <- list(
    ordre_cibles = agregats$enaf$code,
    types_cibles = agregats$enaf$type,
    reference_version = "test-couverture"
  )
  vintages_enaf <- vintages_depuis_manifest(sources_pour(registre_agregats()[["enaf"]]$sources))
  vintages_artif <- vintages_depuis_manifest(sources_pour(registre_agregats()[["artificialisation"]]$sources))
  cellule <- function(res, cible, axe = NULL, cle = NULL) {
    sel <- res$cellules$cible == cible
    if (!is.null(axe)) sel <- sel & res$cellules[[axe]] == cle
    bloc <- res$cellules[sel, , drop = FALSE]
    expect_equal(nrow(bloc), 1L, info = cible)
    bloc
  }

  # artif_par_habitant : l'île est mesurée comme toute commune (OCS-GE +
  # population du recensement) ; EPCI X somme les deux membres.
  artif <- ressource_artif_par_habitant(agregats$artificialisation, jeu, vintages_artif)
  ile_m2 <- cellule(artif, "22099", "etat", "M2")
  expect_equal(ile_m2$statut, "measured")
  expect_equal(ile_m2$numerateur, 50)
  expect_equal(ile_m2$denominateur, 100)
  ile_m3 <- cellule(artif, "22099", "etat", "M3")
  expect_equal(ile_m3$statut, "measured")
  expect_equal(ile_m3$numerateur, 60)
  expect_equal(ile_m3$denominateur, 120)
  x_artif <- cellule(artif, "200000001", "etat", "M2")
  expect_equal(x_artif$statut, "measured")
  expect_equal(x_artif$numerateur, 250)
  expect_equal(x_artif$denominateur, 1100)

  # conso_enaf_annuel : les slots de l'île sont not_available SANS nombres ;
  # EPCI X, département 22 et région sont MEASURED (somme des couverts —
  # un agrégat qui exclut les non-couverts est honnête pour ce qu'il
  # couvre, aucun statut « partiel »).
  annuel <- ressource_conso_enaf_annuel(agregats$enaf, jeu, vintages_enaf)
  bloc_ile <- annuel$cellules[annuel$cellules$cible == "22099", ]
  expect_true(all(bloc_ile$statut == "not_available"))
  expect_true(all(is.na(bloc_ile$valeur)))
  for (code in c("200000001", "22", "53")) {
    bloc <- annuel$cellules[annuel$cellules$cible == code, ]
    expect_true(all(bloc$statut == "measured"), info = code)
  }
  expect_equal(cellule(annuel, "200000001", "annee", "2011")$valeur, 10)
  expect_equal(cellule(annuel, "22", "annee", "2011")$valeur, 10)
  expect_equal(cellule(annuel, "53", "annee", "2011")$valeur, 30)
  expect_equal(cellule(annuel, "53", "annee", "2021")$valeur, 30 + 40)

  # part_surface_consoenaf : l'île not_available sans Composantes ; les
  # niveaux mesurés = ratios des sommes couvertes (numérateur ET
  # dénominateur couverts — surfcom2025 suit la même règle).
  part <- ressource_part_surface_consoenaf(agregats$enaf, jeu, vintages_enaf)
  ile_part <- cellule(part, "22099")
  expect_equal(ile_part$statut, "not_available")
  expect_true(is.na(ile_part$numerateur))
  expect_true(is.na(ile_part$denominateur))
  x_part <- cellule(part, "200000001")
  expect_equal(x_part$statut, "measured")
  expect_equal(x_part$numerateur, 100)
  expect_equal(x_part$denominateur, 100)
  reg_part <- cellule(part, "53")
  expect_equal(reg_part$statut, "measured")
  expect_equal(reg_part$numerateur, 300)
  expect_equal(reg_part$denominateur, 300)

  # Les dérivations déclarées restent source/sum (ADR-0054 relu « somme
  # des communes couvertes » — forme-commune.md), repool pour l'état.
  expect_identical(annuel$descripteur$derivation$epci, list(mode = "sum"))
  expect_identical(part$descripteur$derivation$region, list(mode = "sum"))
  expect_identical(artif$descripteur$derivation$commune,
                   list(mode = "repool", grain = "ocsge_polygons"))

  # Aller-retour fichier sur les trois ressources de ce fixture (l'île
  # comprise) — la forme relue est identique à la forme écrite.
  for (res in list(artif, annuel, part)) {
    recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                                 jeu$ordre_cibles,
                                 repertoire = tempfile("formes-couverture-"),
                                 types_cibles = jeu$types_cibles)
    expect_identical(lire_forme_commune(recu$chemin, jeu$ordre_cibles,
                                        jeu$types_cibles),
                     recu$forme)
  }
})

test_that("les bruts ex-milieux : une commune de la base absente du fichier Cerema survit, couverte = FALSE, OCS-GE mesuré", {
  # Le fixture territorial gagne une 8e commune « île » (22099, EPCI X du
  # 22) : présente dans la base des EPCI mockée, ABSENTE du fixture Cerema,
  # présente dans la série du recensement (appendue) et dans la géométrie
  # + les polygones d'état du 22 (listes du helper étendues localement,
  # restaurées en sortie). C'est le cas Île-de-Sein/Île-Molène bout-en-bout.
  env_fixtures <- environment(fixture_gpkg_ocsge_territoire)
  polygones_orig <- get("polygones_etat_ocsge_territoire", envir = env_fixtures)
  grille_orig <- get("grille_communes_ocsge", envir = env_fixtures)
  on.exit(assign("polygones_etat_ocsge_territoire", polygones_orig,
                 envir = env_fixtures), add = TRUE)
  on.exit(assign("grille_communes_ocsge", grille_orig,
                 envir = env_fixtures), add = TRUE)

  grille_fixtures <- grille_orig
  grille_fixtures[["22099"]] <- c(300, 0, 400, 100)
  assign("grille_communes_ocsge", grille_fixtures, envir = env_fixtures)
  polygones_fixtures <- polygones_orig
  polygones_fixtures[["22"]]$etats[["2021"]] <- dplyr::bind_rows(
    polygones_fixtures[["22"]]$etats[["2021"]],
    tibble::tribble(~x0, ~y0, ~x1, ~y1, ~artif, ~aire,
                    310, 10, 330, 30, "artif", 111)
  )
  polygones_fixtures[["22"]]$etats[["2025"]] <- dplyr::bind_rows(
    polygones_fixtures[["22"]]$etats[["2025"]],
    tibble::tribble(~x0, ~y0, ~x1, ~y1, ~artif, ~aire,
                    310, 10, 340, 40, "artif", 222)
  )
  assign("polygones_etat_ocsge_territoire", polygones_fixtures,
         envir = env_fixtures)

  cache <- cache_enaf_artificialisation()
  on.exit(unlink(cache, recursive = TRUE), add = TRUE)
  # La population de l'île dans la série déposée (le recensement la couvre).
  serie_fichier <- file.path(dossier_extrait_cache(cache),
                             NOM_FICHIER_SERIE_HISTORIQUE)
  cat("COM;22099;_T;_T;POP;A;A;2017;100\nCOM;22099;_T;_T;POP;A;A;2023;120\n",
      file = serie_fichier, append = TRUE)

  base_ile <- dplyr::bind_rows(
    base_epci_enaf_artificialisation,
    tibble::tribble(~CODGEO, ~LIBGEO, ~EPCI, ~LIBEPCI, ~DEP, ~REG,
                    "22099", "Commune Ile", "200000001", "EPCI X", "22", "53")
  )
  local_mocked_bindings(lire_epci = function(chemin) base_ile,
                        .package = "lusk")
  brut_conso <- construire_brut_consoenaf(cache = cache,
                                          sortie = tempfile(fileext = ".rds"))
  brut_etats <- construire_brut_etats_ocsge(
    cache = cache, sortie = tempfile(fileext = ".rds"),
    fichier_communes_limites = file.path(cache, "communes_limites.geojson"),
    manifest_ocsge = manifest_ocsge_attendu())
  bracket <- construire_brut_population_bracket(
    cache = cache, sortie = tempfile(fileext = ".rds"))

  # Les tables partent de la BASE : 8 communes, l'île comprise, marquée non
  # couverte ; les 7 autres sont couvertes (29003 comprise — présente au
  # fichier avec des NA, couverte mais inconnue).
  expect_setequal(brut_conso$code,
                  c(base_epci_enaf_artificialisation$CODGEO, "22099"))
  expect_setequal(brut_etats$code, brut_conso$code)
  expect_true(all(brut_conso$consoenaf_couvert[brut_conso$code != "22099"]))
  ile <- brut_conso[brut_conso$code == "22099", ]
  expect_equal(nrow(ile), 1L)
  expect_false(ile$consoenaf_couvert)
  expect_true(is.na(ile$naf21art25))
  expect_true(is.na(ile$surfcom2025))
  # la fenêtre n'est plus une colonne du brut : elle se dérive à l'agrégat
  expect_false("conso_fenetre" %in% names(brut_conso))
  # … mais l'OCS-GE la mesure comme les autres, et le recensement aussi.
  ile_etats <- brut_etats[brut_etats$code == "22099", ]
  expect_equal(ile_etats$artif_m2, 111)
  expect_equal(ile_etats$artif_m3, 222)
  ile_bracket <- bracket[bracket$code == "22099", ]
  expect_equal(ile_bracket$pop_debut, 100)
  expect_equal(ile_bracket$pop_fin, 120)
  expect_equal(ile$nom, "Commune Ile")
  expect_equal(ile$epci, "200000001")
  expect_equal(ile_etats$nom, "Commune Ile")

  # Bout-en-bout v2 : l'île mesurée en artif, not_available en consommation ;
  # l'EPCI X et le département 22 mesurés sur les couverts (inchangés) ;
  # la région reste empoisonnée par 29003 (couverte, NA dans la source).
  squelette <- squelette_enaf_artificialisation_fixture(brut_conso)
  agregats <- list(
    enaf = construire_agregats_enaf(brut_conso, bracket, squelette),
    artificialisation = construire_agregats_artificialisation(
      brut_etats, bracket, squelette))
  # hors couverture : la fenêtre dérivée reste NA chez l'île
  expect_true(is.na(
    agregats$enaf$conso_fenetre[agregats$enaf$code == "22099"]))
  recu_ref <- reference_v2_minimale_test(agregats$enaf,
                                      repertoire = tempfile("ref-ile-"))
  jeu <- lire_reference_v2_jeu(recu_ref$chemin)
  vintages_enaf <- vintages_depuis_manifest(sources_pour(registre_agregats()[["enaf"]]$sources))
  vintages_artif <- vintages_depuis_manifest(sources_pour(registre_agregats()[["artificialisation"]]$sources))

  artif <- ressource_artif_par_habitant(agregats$artificialisation, jeu, vintages_artif)
  ile_artif <- artif$cellules[artif$cellules$cible == "22099" &
                                artif$cellules$etat == "M2", ]
  expect_equal(ile_artif$statut, "measured")
  expect_equal(ile_artif$numerateur, 111)
  expect_equal(ile_artif$denominateur, 100)

  annuel <- ressource_conso_enaf_annuel(agregats$enaf, jeu, vintages_enaf)
  bloc_ile <- annuel$cellules[annuel$cellules$cible == "22099", ]
  expect_true(all(bloc_ile$statut == "not_available"))
  expect_true(all(is.na(bloc_ile$valeur)))
  bloc_x <- annuel$cellules[annuel$cellules$cible == "200000001" &
                              annuel$cellules$annee == "2021", ]
  expect_equal(bloc_x$statut, "measured")
  expect_equal(bloc_x$valeur, 8)
  bloc_reg <- annuel$cellules[annuel$cellules$cible == "53" &
                                annuel$cellules$annee == "2021", ]
  expect_equal(bloc_reg$statut, "not_available")

  part <- ressource_part_surface_consoenaf(agregats$enaf, jeu, vintages_enaf)
  ile_part <- part$cellules[part$cellules$cible == "22099", ]
  expect_equal(ile_part$statut, "not_available")
  x_part <- part$cellules[part$cellules$cible == "200000001", ]
  expect_equal(x_part$statut, "measured")
  expect_equal(x_part$numerateur, 33.3202)
  expect_equal(x_part$denominateur, 6531.1729)

  # Le jeu de la référence mini porte les 8 ensembles (#1399) : les zonages
  # restent not_available sans déclaration, l'île comprise dans le dense.
  expect_true(setequal(unique(jeu$types_cibles),
                       c("commune", "epci", "departement", "region",
                         "aav", "uu", "bv")))
  for (res in list(artif, annuel, part)) {
    zonage <- res$cellules$type %in% c("aav", "uu", "bv")
    expect_true(all(res$cellules$statut[zonage] == "not_available"))
    expect_false(any(c("aav", "uu", "bv") %in%
                       names(res$descripteur$derivation)))
  }
})

# --- Les bords de la fenêtre du bracket (dérivation par l'agrégat) -------------

test_that("construire_agregats_enaf : la fenêtre glissante du bracket — seuls les annuels de [2019, 2023) entrent, jamais les décompositions (#221)", {
  # bracket 2019-2023 : naf17art18 (2017, avant) et naf23art24 (2023, hors
  # [debut, fin)) sont écartés ; art19hab20 (décomposition) ne double pas.
  brut_conso <- tibble::tibble(
    code = c("22001", "22099"),
    nom = c("Commune A1", "Commune Ile"),
    departement = c("22", "22"),
    epci = c("200000001", "200000001"),
    nom_epci = c("EPCI X", "EPCI X"),
    consoenaf_couvert = c(TRUE, FALSE),
    naf17art18 = c(1000, NA_real_),
    naf19art20 = c(10, NA_real_),
    art19hab20 = c(4, NA_real_),
    naf22art23 = c(20, NA_real_),
    naf23art24 = c(9999, NA_real_),
    naf21art25 = c(500, NA_real_),
    surfcom2025 = c(1000000, NA_real_)
  )
  bracket <- tibble::tibble(
    code = c("22001", "22099"),
    pop_debut = c(1000, 100),
    pop_fin = c(1100, 120),
    millesime_debut = 2019L, millesime_fin = 2023L
  )
  agregats <- construire_agregats_enaf(
    brut_conso, bracket,
    squelette_enaf_artificialisation_fixture(brut_conso))
  t <- function(code) agregats[agregats$code == code, ]

  expect_equal(t("22001")$conso_fenetre, 30)
  expect_true(is.na(t("22099")$conso_fenetre))
  # EPCI X = la seule commune couverte (jamais doublée par la décomposition)
  expect_equal(t("200000001")$conso_fenetre, 30)
})

test_that("construire_agregats_enaf : colonnes manquantes refusées nommément (refus seul, jamais une somme sur un brut tronqué)", {
  tables <- communes_sans_couverture()
  squelette <- squelette_enaf_artificialisation_fixture(tables$brut_conso)

  sans_surface <- tables$brut_conso
  sans_surface$surfcom2025 <- NULL
  expect_error(construire_agregats_enaf(sans_surface, tables$bracket,
                                       squelette),
               "surfcom2025")

  sans_millesimes <- tables$bracket
  sans_millesimes$millesime_fin <- NULL
  expect_error(construire_agregats_enaf(tables$brut_conso, sans_millesimes,
                                       squelette),
               "millesime_fin")
})

test_that("construire_agregats_enaf : bracket sans code commun — refus nommé des millésimes introuvables (revue #1444 S1)", {
  brut_conso <- tibble::tibble(
    code = c("22001", "22099"), nom = c("A", "Ile"),
    departement = c("22", "22"), epci = c("200000001", "200000001"),
    nom_epci = c("X", "X"), consoenaf_couvert = c(TRUE, TRUE),
    naf17art18 = c(400, 100), naf21art25 = c(100, 50),
    surfcom2025 = c(1000000, 500000))
  squelette <- squelette_enaf_artificialisation_fixture(brut_conso)

  # Aucun code commun avec le brut : les constantes de fenêtre seraient NA
  # — refus nommé du contrat, jamais l'erreur obscure de sous-ensemble.
  bracket_disjoint <- tibble::tibble(
    code = "99001", pop_debut = 10, pop_fin = 20,
    millesime_debut = 2017L, millesime_fin = 2023L)
  expect_error(construire_agregats_enaf(brut_conso, bracket_disjoint,
                                        squelette),
               "bracket", fixed = TRUE)

  # Recouvrement partiel : les constantes viennent des lignes appariées
  # (22001 seul apparié) et la fenêtre se dérive normalement partout.
  bracket_partiel <- tibble::tibble(
    code = "22001", pop_debut = 1000, pop_fin = 1100,
    millesime_debut = 2017L, millesime_fin = 2023L)
  agregats <- construire_agregats_enaf(brut_conso, bracket_partiel, squelette)
  expect_equal(agregats$conso_fenetre[agregats$code == "22001"], 400)
  expect_equal(agregats$conso_fenetre[agregats$code == "22099"], 100)
  expect_equal(unique(agregats$millesime_debut), 2017L)
})

test_that("construire_agregats_enaf : aucun niveau couvert (table entière hors couverture) — mesures NA, jamais la somme vide 0", {
  brut_conso <- tibble::tibble(
    code = "22099", nom = "Commune Ile", departement = "22",
    epci = "200000001", nom_epci = "EPCI X",
    consoenaf_couvert = FALSE,
    naf21art25 = NA_real_, surfcom2025 = NA_real_)
  bracket <- tibble::tibble(code = "22099", pop_debut = 100, pop_fin = 120,
                            millesime_debut = 2017L, millesime_fin = 2023L)
  squelette <- squelette_enaf_artificialisation_fixture(brut_conso)
  agregats <- construire_agregats_enaf(brut_conso, bracket, squelette)
  expect_true(all(is.na(agregats$naf21art25)))
  expect_true(all(is.na(agregats$conso_fenetre)))
  expect_true(all(is.na(agregats$surfcom2025)))
})

test_that("construire_agregats_enaf : fenêtre sans annuel — commune couverte à 0 fini, hors couverture à NA", {
  # bracket 2017-2017 : aucun annuel ne tombe dans [2017, 2017) — la fenêtre
  # mesure zéro consommation pour une couverte, jamais un 0 inventé pour
  # une commune hors couverture.
  brut_conso <- tibble::tibble(
    code = c("22001", "22099"),
    nom = c("Commune A1", "Commune Ile"),
    departement = c("22", "22"),
    epci = c("200000001", "200000001"),
    nom_epci = c("EPCI X", "EPCI X"),
    consoenaf_couvert = c(TRUE, FALSE),
    naf11art12 = c(10, NA_real_),
    naf21art25 = c(100, NA_real_),
    surfcom2025 = c(1000000, NA_real_)
  )
  bracket <- tibble::tibble(
    code = c("22001", "22099"),
    pop_debut = c(1000, 100),
    pop_fin = c(1000, 100),
    millesime_debut = 2017L, millesime_fin = 2017L
  )
  agregats <- construire_agregats_enaf(
    brut_conso, bracket,
    squelette_enaf_artificialisation_fixture(brut_conso))
  t <- function(code) agregats[agregats$code == code, ]

  expect_equal(t("22001")$conso_fenetre, 0)
  expect_true(is.na(t("22099")$conso_fenetre))
  # le niveau EPCI X somme la seule commune couverte : 0 fini, jamais NA
  expect_equal(t("200000001")$conso_fenetre, 0)
})
