# Ressources démographie en Forme commune (#1359 PR1, ADR-0053) : les
# définitions par ressource (pipeline/R/ressources_demographie.R) sur le
# fixture démographie commité, sans base — l'aller-retour complet vers la
# base est PR2 (palier 2), la preuve données réelles suit PR2.
# Les nombres attendus sont ceux déjà épinglés par les tests v1
# (test-indicateurs-*.R, test-histoires.R — même fixture) : les assertions
# migrent, elles ne s'affaiblissent pas — numérateur ET dénominateur sont
# vérifiés séparément, plus le Statut de Cellule de chaque cellule.
# Décisions owner (#1359, commentaire 2026-12-10) appliquées : 7 ressources
# dont `population` en valeur (axe `annee`) ; dénominateur de `structure_age`
# = la somme de ses 14 cellules, jeu de sources {age_detail} seul (Q7) ;
# fenêtres `periode` et durée dérivées des constantes épinglées du pivot
# (theme_demographie.R), jamais de littéraux recopiés (Q2).

# --- Le jeu de test : agregats du fixture + référence mini publiée en
# fichier via le seam partagé `reference_v2_theme_test`
# (helper-reference-canonique.R — le seul endroit qui pose les neuf
# colonnes de classification de la référence mini, #1359 PR2/#1397).
demographie_v2_fixture <- local({
  cache <- NULL
  function() {
    if (!is.null(cache)) return(cache)
    # S4 : squelette canonique du fixture (épingle = population du
    # fixture — le squelette historique du thème, octet pour octet)
    fx <- load_fixture()
    agregats <- build_territoires(
      fx, squelette_canonique_depuis_communes_test(fx, fx$population))
    recu_ref <- reference_v2_theme_test(
      agregats, repertoire = tempfile("ref-demographie-"))
    cache <<- list(
      agregats = agregats,
      jeu = lire_reference_v2_jeu(recu_ref$chemin),
      vintages = vintages_demographie()
    )
    cache
  }
})

# Une cellule du long produit par un builder (axes optionnels, un ou deux).
cellule_demographie_v2 <- function(res, cible, axe = NULL, cle = NULL,
                                   axe2 = NULL, cle2 = NULL) {
  cellules <- res$cellules
  sel <- cellules$cible == cible
  if (!is.null(axe)) sel <- sel & cellules[[axe]] == cle
  if (!is.null(axe2)) sel <- sel & cellules[[axe2]] == cle2
  bloc <- cellules[sel, , drop = FALSE]
  expect_equal(nrow(bloc), 1L)
  bloc
}

# L'aller-retour écrivain/lecteur (répertoire temporaire, jamais data/).
ronde_demographie_v2 <- function(res, jeu) {
  recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                               jeu$ordre_cibles,
                               repertoire = tempfile("formes-demographie-"),
                               types_cibles = jeu$types_cibles)
  expect_identical(lire_forme_commune(recu$chemin, jeu$ordre_cibles,
                                      jeu$types_cibles),
                   recu$forme)
  recu
}

# Le jeu de sources résolu d'une cellule de la forme canonique relue.
jeu_resolu_demographie_v2 <- function(canon, ligne, cible) {
  j <- match(cible, canon$ordre_cibles)
  idx <- canon$source_set_indexes[ligne, j]
  canon$descripteur$sources[canon$descripteur$source_sets[[idx]], ,
                             drop = FALSE]
}

test_that("le registre déclare les 7 ressources dans l'ordre des décisions (#1359)", {
  expect_identical(ids_ressources_registre("demographie"),
                   c("densite", "structure_age", "evolution_population",
                     "taille_menages", "taux_solde_naturel",
                     "taux_solde_migratoire", "population"))
  # Chaque id du registre a sa définition ressource_<id> : le graphe (PR2)
  # génère les cibles forme_<id> par symbole sur ce nom.
  for (id in ids_ressources_registre("demographie")) {
    fn <- paste0("ressource_", id)
    trouve <- tryCatch(
      is.function(getFromNamespace(fn, "lusk")),
      error = function(e) exists(fn, envir = environment(), inherits = TRUE) &&
        is.function(get(fn, envir = environment(), inherits = TRUE)))
    expect_true(trouve, info = id)
  }
  # Les clés et la durée des fenêtres viennent des épingles du pivot
  # (theme_demographie.R) — leurs valeurs littérales sont épinglées ici une
  # seule fois, côté test.
  expect_identical(CLE_PERIODE_EVOLUTION_LONGUE, "1968_2023")
  expect_identical(CLE_PERIODE_TRAJECTOIRE, "2017_2023")
  expect_identical(DUREE_TRAJECTOIRE, 6L)
  expect_identical(PERIODE_TRAJECTOIRE, "2017-2023")
  # Le nom de colonne du premier millésime est dérivé de l'épingle (S3),
  # jamais recopié dans les builders.
  expect_identical(COL_POP_DEBUT, "population_1968")
})

test_that("densite : population 2023 / superficie, composable sans axe", {
  fx <- demographie_v2_fixture()
  res <- ressource_densite(fx$agregats, fx$jeu, fx$vintages)

  expect_identical(res$descripteur$resource_id, "densite")
  expect_identical(res$descripteur$unit, "hab/km²")
  expect_equal(utf8ToInt(res$descripteur$unit),
               c(104L, 97L, 98L, 47L, 107L, 109L, 178L))
  expect_true(res$descripteur$composable)
  expect_length(res$descripteur$axes, 0L)
  expect_named(res$cellules, c("cible", "type", "numerateur", "denominateur",
                               "statut", "jeu"))

  # Communes (test-indicateurs-densite.R) : 2000/10, 400/8, 3000/20 x2.
  a1 <- cellule_demographie_v2(res, "22001")
  expect_equal(a1$numerateur, 2000)
  expect_equal(a1$denominateur, 10)
  expect_equal(a1$statut, "measured")
  expect_equal(cellule_demographie_v2(res, "22002")$numerateur, 400)
  expect_equal(cellule_demographie_v2(res, "29001")$denominateur, 20)
  expect_equal(cellule_demographie_v2(res, "29002")$numerateur, 3000)
  # Agrégats : sommes des communes.
  expect_equal(cellule_demographie_v2(res, "200000001")$numerateur, 2400)
  expect_equal(cellule_demographie_v2(res, "200000001")$denominateur, 18)
  expect_equal(cellule_demographie_v2(res, "200000002")$numerateur, 6000)
  expect_equal(cellule_demographie_v2(res, "53")$numerateur, 8400)
  expect_equal(cellule_demographie_v2(res, "53")$denominateur, 58)

  recu <- ronde_demographie_v2(res, fx$jeu)
  expect_equal(recu$lignes, 1L)
  expect_equal(recu$elements, 12L)
})

test_that("preuve #1399 : les cibles historiques sont inchangées, les zonages not_available", {
  # Le re-épinglage des hashes (#1399 PR1) ne se fait qu'avec cette preuve :
  # le même builder sur le jeu SANS zonages (les cibles d'origine) et sur le
  # jeu complet du fixture — lignes historiques identiques (valeurs,
  # statuts, jeux), lignes zonage toutes not_available sans nombres,
  # dérivation identique (aucun niveau zonage déclaré).
  fx <- demographie_v2_fixture()
  garde <- !(fx$jeu$types_cibles %in% c("aav", "uu", "bv"))
  jeu_sans <- list(ordre_cibles = fx$jeu$ordre_cibles[garde],
                   types_cibles = fx$jeu$types_cibles[garde],
                   reference_version = fx$jeu$reference_version)
  res_sans <- ressource_densite(fx$agregats, jeu_sans, fx$vintages)
  res_avec <- ressource_densite(fx$agregats, fx$jeu, fx$vintages)
  lignes_admin <- res_avec$cellules$type %in%
    c("commune", "epci", "departement", "region")
  expect_identical(res_avec$cellules[lignes_admin, , drop = FALSE],
                   res_sans$cellules)
  expect_identical(res_avec$descripteur$derivation,
                   res_sans$descripteur$derivation)
  lignes_zonage <- res_avec$cellules[!lignes_admin, , drop = FALSE]
  expect_equal(nrow(lignes_zonage), 3L)
  expect_true(all(lignes_zonage$statut == "not_available"))
  expect_true(all(is.na(lignes_zonage$numerateur)))
  expect_true(all(is.na(lignes_zonage$denominateur)))
})

test_that("structure_age : 7 tranches x 2 sexes sur la somme des 14 cellules (Q7)", {
  fx <- demographie_v2_fixture()
  res <- ressource_structure_age(fx$agregats, fx$jeu, fx$vintages)

  expect_identical(res$descripteur$unit, "%")
  expect_true(res$descripteur$composable)
  expect_identical(res$descripteur$axes,
                   list(list(name = "tranche",
                             keys = c("lt15", "15_24", "25_39", "40_54",
                                      "55_64", "65_79", "80_plus")),
                        list(name = "sexe", keys = c("F", "M"))))
  expect_equal(nrow(res$cellules), 14L * 12L)

  # 22001 : lt15_F 204 sur la somme des cellules (2000 sur le fixture).
  f15 <- cellule_demographie_v2(res, "22001", "tranche", "lt15", "sexe", "F")
  expect_equal(f15$numerateur, 204)
  expect_equal(f15$denominateur, 2000)
  expect_equal(f15$statut, "measured")
  m80 <- cellule_demographie_v2(res, "22001", "tranche", "80_plus", "sexe", "M")
  expect_equal(m80$numerateur, 49)
  # EPCI-X = A1 + D, dénominateur = somme de SES cellules (2400).
  ex <- cellule_demographie_v2(res, "200000001", "tranche", "lt15", "sexe", "F")
  expect_equal(ex$numerateur, 204 + 36)
  expect_equal(ex$denominateur, 2400)

  # Σ des 14 numérateurs = le dénominateur, territoire par territoire mesuré ;
  # les parts somment donc à 1 (le fixture porte Σ cellules = population).
  parc <- res$cellules[res$cellules$statut == "measured", ]
  som <- stats::aggregate(numerateur ~ cible, parc, sum)
  den <- stats::aggregate(denominateur ~ cible, parc, function(x) x[1])
  expect_equal(som$numerateur, den$denominateur)
  expect_equal(som$numerateur / den$denominateur,
               rep(1, nrow(som)))

  recu <- ronde_demographie_v2(res, fx$jeu)
  expect_equal(recu$lignes, 14L)
})

test_that("evolution_population : différence 1968->2023, numérateur négatif mesuré", {
  fx <- demographie_v2_fixture()
  res <- ressource_evolution_population(fx$agregats, fx$jeu, fx$vintages)

  expect_identical(res$descripteur$resource_id, "evolution_population")
  expect_identical(res$descripteur$unit, "%")
  expect_true(res$descripteur$composable)
  expect_identical(res$descripteur$axes,
                   list(list(name = "periode",
                             keys = CLE_PERIODE_EVOLUTION_LONGUE)))

  # Communes (test-indicateurs-evolution.R) : 500/1500, -200/600, ...
  a1 <- cellule_demographie_v2(res, "22001", "periode",
                               CLE_PERIODE_EVOLUTION_LONGUE)
  expect_equal(a1$numerateur, 500)
  expect_equal(a1$denominateur, 1500)
  expect_equal(a1$statut, "measured")
  d <- cellule_demographie_v2(res, "22002", "periode",
                              CLE_PERIODE_EVOLUTION_LONGUE)
  expect_equal(d$numerateur, -200)
  expect_equal(d$denominateur, 600)
  expect_equal(d$statut, "measured") # déclin = numérateur négatif mesuré
  expect_equal(cellule_demographie_v2(
    res, "29002", "periode", CLE_PERIODE_EVOLUTION_LONGUE)$numerateur, -300)
  # Agrégats.
  expect_equal(cellule_demographie_v2(
    res, "200000001", "periode", CLE_PERIODE_EVOLUTION_LONGUE)$numerateur, 300)
  expect_equal(cellule_demographie_v2(
    res, "53", "periode", CLE_PERIODE_EVOLUTION_LONGUE)$denominateur, 7800)

  recu <- ronde_demographie_v2(res, fx$jeu)
  expect_equal(recu$lignes, 1L)
})

test_that("taille_menages : population des ménages / ménages, unité épinglée aux codepoints", {
  fx <- demographie_v2_fixture()
  res <- ressource_taille_menages(fx$agregats, fx$jeu, fx$vintages)

  expect_identical(res$descripteur$unit, "pers./ménage")
  expect_equal(utf8ToInt(res$descripteur$unit),
               c(112L, 101L, 114L, 115L, 46L, 47L, 109L, 233L, 110L, 97L,
                 103L, 101L))
  expect_length(res$descripteur$axes, 0L)

  expect_equal(cellule_demographie_v2(res, "22001")$numerateur, 1950)
  expect_equal(cellule_demographie_v2(res, "22001")$denominateur, 850)
  expect_equal(cellule_demographie_v2(res, "22002")$numerateur, 390)
  expect_equal(cellule_demographie_v2(res, "29001")$denominateur, 1400)
  expect_equal(cellule_demographie_v2(res, "29002")$numerateur, 2950)
  expect_equal(cellule_demographie_v2(res, "200000001")$numerateur, 2340)
  expect_equal(cellule_demographie_v2(res, "200000001")$denominateur, 1025)
  expect_equal(cellule_demographie_v2(res, "53")$numerateur, 8210)
  expect_equal(cellule_demographie_v2(res, "53")$denominateur, 3925)

  ronde_demographie_v2(res, fx$jeu)
})

test_that("taux_solde_naturel/migratoire : soldes sur 6 x population moyenne (ADR-0011)", {
  fx <- demographie_v2_fixture()
  nat <- ressource_taux_solde_naturel(fx$agregats, fx$jeu, fx$vintages)
  mig <- ressource_taux_solde_migratoire(fx$agregats, fx$jeu, fx$vintages)

  for (res in list(nat, mig)) {
    expect_identical(res$descripteur$unit, "‰/an")
    expect_equal(utf8ToInt(res$descripteur$unit),
                 c(8240L, 47L, 97L, 110L))
    expect_true(res$descripteur$composable)
    expect_identical(res$descripteur$axes,
                     list(list(name = "periode",
                               keys = CLE_PERIODE_TRAJECTOIRE)))
  }

  # 22001 : pop. moyenne 1950, dénominateur 6 x 1950 = 11700 ; soldes 70/30.
  n1 <- cellule_demographie_v2(nat, "22001", "periode", CLE_PERIODE_TRAJECTOIRE)
  expect_equal(n1$numerateur, 70)
  expect_equal(n1$denominateur, 11700)
  expect_equal(n1$statut, "measured")
  m1 <- cellule_demographie_v2(mig, "22001", "periode", CLE_PERIODE_TRAJECTOIRE)
  expect_equal(m1$numerateur, 30)
  expect_equal(m1$denominateur, 11700)
  # 29002 : soldes -20 et -380 (négatifs mesurés), dénominateur 19200.
  expect_equal(cellule_demographie_v2(
    nat, "29002", "periode", CLE_PERIODE_TRAJECTOIRE)$numerateur, -20)
  expect_equal(cellule_demographie_v2(
    mig, "29002", "periode", CLE_PERIODE_TRAJECTOIRE)$numerateur, -380)
  expect_equal(cellule_demographie_v2(
    mig, "29002", "periode", CLE_PERIODE_TRAJECTOIRE)$denominateur, 19200)
  # EPCI-X : 50/25 sur 14175 (pop. moyenne 2362,5).
  expect_equal(cellule_demographie_v2(
    nat, "200000001", "periode", CLE_PERIODE_TRAJECTOIRE)$numerateur, 50)
  expect_equal(cellule_demographie_v2(
    nat, "200000001", "periode", CLE_PERIODE_TRAJECTOIRE)$denominateur, 14175)
  expect_equal(cellule_demographie_v2(
    mig, "200000001", "periode", CLE_PERIODE_TRAJECTOIRE)$numerateur, 25)
  # EPCI-Y : soldes nuls (0/0) mesurés sur 36000 — zéro n'est pas absent.
  for (res in list(nat, mig)) {
    y <- cellule_demographie_v2(res, "200000002", "periode",
                                CLE_PERIODE_TRAJECTOIRE)
    expect_equal(y$numerateur, 0)
    expect_equal(y$denominateur, 36000)
    expect_equal(y$statut, "measured")
  }

  # Le dénominateur des deux taux est le MÊME fait, cible par cible : un
  # seul helper le calcule, les deux builders ne peuvent pas diverger.
  expect_identical(nat$cellules$denominateur, mig$cellules$denominateur)
  expect_identical(nat$cellules$cible, mig$cellules$cible)

  # Les ratios x1000 redonnent les taux de l'ancienne Histoire du fixture.
  ratio <- function(res, code) {
    cell <- cellule_demographie_v2(res, code, "periode",
                                   CLE_PERIODE_TRAJECTOIRE)
    cell$numerateur / cell$denominateur * 1000
  }
  expect_equal(ratio(nat, "22001"), 70 / 6 / 1950 * 1000)
  expect_equal(ratio(mig, "29002"), -380 / 6 / 3200 * 1000)

  ronde_demographie_v2(nat, fx$jeu)
  ronde_demographie_v2(mig, fx$jeu)
})

test_that("population : ressource valeur par millésime, années découvertes des colonnes", {
  fx <- demographie_v2_fixture()
  res <- ressource_population(fx$agregats, fx$jeu, fx$vintages)

  expect_identical(res$descripteur$resource_id, "population")
  expect_identical(res$descripteur$unit, "hab.")
  expect_false(res$descripteur$composable)
  expect_named(res$cellules, c("cible", "type", "annee", "valeur", "statut", "jeu"))
  # Sur le fixture : les trois millésimes épinglés, dans l'ordre.
  expect_identical(res$descripteur$axes,
                   list(list(name = "annee",
                             keys = c("1968", "2017", "2023"))))

  expect_equal(cellule_demographie_v2(res, "22001", "annee", "1968")$valeur, 1500)
  expect_equal(cellule_demographie_v2(res, "22001", "annee", "2017")$valeur, 1900)
  c23 <- cellule_demographie_v2(res, "22001", "annee", "2023")
  expect_equal(c23$valeur, 2000)
  expect_equal(c23$statut, "measured")
  expect_equal(cellule_demographie_v2(res, "53", "annee", "2023")$valeur, 8400)
  expect_equal(cellule_demographie_v2(res, "200000002", "annee", "1968")$valeur,
               2400 + 3300)

  recu <- ronde_demographie_v2(res, fx$jeu)
  expect_equal(recu$lignes, 3L)
  expect_equal(recu$elements, 3L * 12L)

  # Une colonne population_<année> supplémentaire dans les agregats devient
  # une clé `annee` (le pivot générique, #1359) — année synthétique.
  agregats <- tibble::tibble(
    code = "99001", type = "commune", population = 2000, population_1968 = 1500,
    population_precedente = 1900, population_1975 = 1600)
  jeu <- list(ordre_cibles = "99001", types_cibles = "commune",
              reference_version = "test-v1")
  res2 <- ressource_population(agregats, jeu, fx$vintages)
  expect_identical(res2$descripteur$axes[[1]]$keys,
                   c("1968", "1975", "2017", "2023"))
  expect_equal(cellule_demographie_v2(res2, "99001", "annee", "1975")$valeur,
               1600)

  # La même année par deux colonnes (épinglée + extra) : refus bruyant.
  agregats_dbl <- agregats
  agregats_dbl$population_2017 <- 1900
  expect_error(ressource_population(agregats_dbl, jeu, fx$vintages), "2017")
})

test_that("fait démographie porté : signes des deux taux sur le fixture (ex-Histoire)", {
  # Le fait de l'ancien test-histoires-habitat.R (« l'Histoire Démographie
  # n'est pas touchée » : lignes trajectoire-demographique sans classification
  # NA sur le fixture), relu comme signes des numérateurs des deux ressources
  # taux — l'original a déménagé ici en #1359 PR3, le fichier habitat est
  # supprimé avec le payload v1.
  fx <- demographie_v2_fixture()
  nat <- ressource_taux_solde_naturel(fx$agregats, fx$jeu, fx$vintages)
  mig <- ressource_taux_solde_migratoire(fx$agregats, fx$jeu, fx$vintages)
  num <- function(res, code) {
    cellule_demographie_v2(res, code, "periode",
                           CLE_PERIODE_TRAJECTOIRE)$numerateur
  }
  # attire-renouvelle / vide-meurt du fixture v1.
  expect_true(num(nat, "22001") > 0 && num(mig, "22001") > 0)
  expect_true(num(nat, "29001") > 0 && num(mig, "29001") > 0)
  expect_true(num(nat, "22002") < 0 && num(mig, "22002") < 0)
  expect_true(num(nat, "29002") < 0 && num(mig, "29002") < 0)
  expect_true(num(nat, "200000001") > 0 && num(mig, "200000001") > 0)
  expect_true(num(nat, "200000002") == 0 && num(mig, "200000002") == 0)
  expect_true(num(nat, "53") > 0 && num(mig, "53") > 0)
  # Aucune cible administrative du fixture n'est sans taux mesuré ; les
  # zonages du jeu (#1399) sont dense not_available, jamais mesurés.
  admin <- c("commune", "epci", "departement", "region")
  expect_true(all(nat$cellules$statut[nat$cellules$type %in% admin] ==
                    "measured"))
  expect_true(all(mig$cellules$statut[mig$cellules$type %in% admin] ==
                    "measured"))
  expect_true(all(nat$cellules$statut[!nat$cellules$type %in% admin] ==
                    "not_available"))

  # Cas mixte reconstruit en lignes d'agregats (22004/-228/+309 et
  # 22006/+50/-250, ex-test-histoires.R) : les signes opposés survivent
  # comme numérateurs négatif/positif des deux ressources.
  agregats <- tibble::tibble(
    code = c("22004", "22006"), type = c("commune", "commune"),
    population = c(1962, 1800),
    population_precedente = c(1881, 2000),
    naissances = c(400, 450),
    deces = c(628, 400)
  )
  jeu <- list(ordre_cibles = agregats$code,
              types_cibles = rep("commune", length(agregats$code)),
              reference_version = "test-v1")
  nat2 <- ressource_taux_solde_naturel(agregats, jeu, fx$vintages)
  mig2 <- ressource_taux_solde_migratoire(agregats, jeu, fx$vintages)
  expect_equal(cellule_demographie_v2(
    nat2, "22004", "periode", CLE_PERIODE_TRAJECTOIRE)$numerateur, -228)
  expect_equal(cellule_demographie_v2(
    mig2, "22004", "periode", CLE_PERIODE_TRAJECTOIRE)$numerateur, 309)
  expect_equal(cellule_demographie_v2(
    nat2, "22004", "periode", CLE_PERIODE_TRAJECTOIRE)$denominateur,
    3 * (1881 + 1962))
  expect_equal(cellule_demographie_v2(
    nat2, "22006", "periode", CLE_PERIODE_TRAJECTOIRE)$numerateur, 50)
  expect_equal(cellule_demographie_v2(
    mig2, "22006", "periode", CLE_PERIODE_TRAJECTOIRE)$numerateur, -250)
})

test_that("derivation : les sept ressources déclarent source en commune, somme aux autres niveaux (#1407)", {
  fx <- demographie_v2_fixture()
  somme <- list(commune = list(mode = "source"), epci = list(mode = "sum"),
                departement = list(mode = "sum"), region = list(mode = "sum"))
  builders <- list(
    densite = ressource_densite,
    structure_age = ressource_structure_age,
    evolution_population = ressource_evolution_population,
    taille_menages = ressource_taille_menages,
    taux_solde_naturel = ressource_taux_solde_naturel,
    taux_solde_migratoire = ressource_taux_solde_migratoire,
    population = ressource_population
  )
  for (id in names(builders)) {
    res <- builders[[id]](fx$agregats, fx$jeu, fx$vintages)
    expect_identical(res$descripteur$derivation, somme, info = id)
    canon <- ronde_demographie_v2(res, fx$jeu)$forme
    expect_identical(canon$descripteur$derivation, somme, info = id)
  }
})

test_that("les descripteurs ne portent que des faits (champs exacts, unités, jeux de sources)", {
  fx <- demographie_v2_fixture()
  builders <- list(
    densite = ressource_densite,
    structure_age = ressource_structure_age,
    evolution_population = ressource_evolution_population,
    taille_menages = ressource_taille_menages,
    taux_solde_naturel = ressource_taux_solde_naturel,
    taux_solde_migratoire = ressource_taux_solde_migratoire,
    population = ressource_population
  )
  unites <- c(densite = "hab/km²", structure_age = "%",
              evolution_population = "%", taille_menages = "pers./ménage",
              taux_solde_naturel = "‰/an", taux_solde_migratoire = "‰/an",
              population = "hab.")
  # Le jeu de sources de CHAQUE cellule (mesurée ici) : la source du
  # numérateur ET du dénominateur (Q7 : structure_age ne lit que age_detail).
  sources_attendues <- list(
    densite = "serie_historique",
    structure_age = "age_detail",
    evolution_population = "serie_historique",
    taille_menages = "menages",
    taux_solde_naturel = "serie_historique",
    taux_solde_migratoire = "serie_historique",
    population = "serie_historique"
  )
  for (id in names(builders)) {
    res <- builders[[id]](fx$agregats, fx$jeu, fx$vintages)
    expect_true(setequal(names(res$descripteur),
                         c("resource_id", "unit", "composable", "axes",
                           "valid_combinations", "target_set", "sources",
                           "source_sets", "reference_version", "derivation")),
                info = id)
    expect_false(any(grepl("label|theme|direction",
                           names(res$descripteur))), info = id)
    expect_identical(res$descripteur$resource_id, id, info = id)
    expect_identical(res$descripteur$unit, unites[[id]], info = id)
    expect_identical(res$descripteur$target_set, "tous_territoires",
                     info = id)
    expect_identical(res$descripteur$reference_version,
                     fx$jeu$reference_version, info = id)
    expect_null(res$descripteur$valid_combinations, info = id)
    expect_named(res$descripteur$sources,
                 c("source_id", "vintage_id", "observation_date",
                   "publication_date", "license", "attribution"),
                 info = id)
    # Une version par ressource démographie (sources nationales), vintage
    # 2023 attesté de la table des vintages du thème.
    expect_identical(res$descripteur$sources$source_id,
                     sources_attendues[[id]], info = id)
    expect_identical(res$descripteur$sources$vintage_id, "2023", info = id)
    expect_identical(as.character(
      res$descripteur$sources$observation_date), "2023-01-01", info = id)
    expect_identical(as.character(
      res$descripteur$sources$publication_date), "2026-06-30", info = id)
    # Un seul jeu, partout (cellules mesurées comme vides).
    expect_identical(res$descripteur$source_sets, list(1L), info = id)
    expect_true(all(res$cellules$jeu == 1L), info = id)

    # Résolution depuis la forme canonique relue (ligne 1 = première
    # combinaison déclarée) : le même jeu fidèle.
    canon <- ronde_demographie_v2(res, fx$jeu)$forme
    expect_identical(jeu_resolu_demographie_v2(canon, 1L, "22001")$source_id,
                     sources_attendues[[id]], info = id)
  }
})

test_that("dénominateurs nuls, entrées manquantes, cible absente : not_available dense (#1359 Q6)", {
  fx <- demographie_v2_fixture()
  # 99001 : tout à zéro (chaque dénominateur nul séparément).
  # 99002 : numérateur taux NA, ménages mesurés à 0, une cellule d'âge à 0.
  # 99003 : dans le jeu, absente des agregats.
  # 99004 : une cellule d'âge NA -> dénominateur Σ NA -> pyramide entière
  # not_available ; les autres ressources restent mesurées.
  agregats <- tibble::tibble(
    code = c("99001", "99002", "99004"), type = rep("commune", 3L),
    population = c(0, 1000, 1400),
    population_1968 = c(0, 500, 700),
    population_precedente = c(0, 900, 1000),
    superficie_km2 = c(0, 10, 14),
    naissances = c(0, NA_real_, 80),
    deces = c(0, 10, 40),
    population_menages = c(0, 0, 1200),
    menages = c(0, 10, 500),
    age_lt15_F = c(0, 0, NA_real_), age_lt15_M = 100,
    age_15_24_F = 100, age_15_24_M = 100,
    age_25_39_F = 100, age_25_39_M = 100,
    age_40_54_F = 100, age_40_54_M = 100,
    age_55_64_F = 100, age_55_64_M = 100,
    age_65_79_F = 100, age_65_79_M = 100,
    age_80_plus_F = 100, age_80_plus_M = 100
  )
  agregats$age_lt15_M[1] <- 0
  agregats$age_15_24_F[1] <- 0; agregats$age_15_24_M[1] <- 0
  agregats$age_25_39_F[1] <- 0; agregats$age_25_39_M[1] <- 0
  agregats$age_40_54_F[1] <- 0; agregats$age_40_54_M[1] <- 0
  agregats$age_55_64_F[1] <- 0; agregats$age_55_64_M[1] <- 0
  agregats$age_65_79_F[1] <- 0; agregats$age_65_79_M[1] <- 0
  agregats$age_80_plus_F[1] <- 0; agregats$age_80_plus_M[1] <- 0
  jeu <- list(ordre_cibles = c("99001", "99002", "99003", "99004"),
              types_cibles = rep("commune", 4L),
              reference_version = "test-v1")
  vintages <- fx$vintages

  densite <- ressource_densite(agregats, jeu, vintages)
  expect_equal(cellule_demographie_v2(densite, "99001")$statut, "not_available")
  expect_true(is.na(cellule_demographie_v2(densite, "99001")$numerateur))
  d2 <- cellule_demographie_v2(densite, "99002")
  expect_equal(d2$numerateur, 1000); expect_equal(d2$denominateur, 10)

  evolution <- ressource_evolution_population(agregats, jeu, vintages)
  expect_equal(cellule_demographie_v2(
    evolution, "99001", "periode", CLE_PERIODE_EVOLUTION_LONGUE)$statut,
    "not_available")
  ev2 <- cellule_demographie_v2(evolution, "99002", "periode",
                                CLE_PERIODE_EVOLUTION_LONGUE)
  expect_equal(ev2$numerateur, 500); expect_equal(ev2$denominateur, 500)

  taille <- ressource_taille_menages(agregats, jeu, vintages)
  expect_equal(cellule_demographie_v2(taille, "99001")$statut, "not_available")
  t2 <- cellule_demographie_v2(taille, "99002")
  expect_equal(t2$numerateur, 0)          # numérateur nul : mesuré
  expect_equal(t2$statut, "measured")

  nat <- ressource_taux_solde_naturel(agregats, jeu, vintages)
  mig <- ressource_taux_solde_migratoire(agregats, jeu, vintages)
  for (res in list(nat, mig)) {
    # Dénominateur nul (pop + préc = 0) et numérateur NA : not_available.
    expect_equal(cellule_demographie_v2(
      res, "99001", "periode", CLE_PERIODE_TRAJECTOIRE)$statut,
      "not_available")
    expect_equal(cellule_demographie_v2(
      res, "99002", "periode", CLE_PERIODE_TRAJECTOIRE)$statut,
      "not_available")
    expect_true(is.na(cellule_demographie_v2(
      res, "99002", "periode", CLE_PERIODE_TRAJECTOIRE)$numerateur))
  }

  structure <- ressource_structure_age(agregats, jeu, vintages)
  bloc1 <- structure$cellules[structure$cellules$cible == "99001", ]
  expect_true(all(bloc1$statut == "not_available")) # Σ = 0
  f0 <- cellule_demographie_v2(structure, "99002", "tranche", "lt15",
                               "sexe", "F")
  expect_equal(f0$numerateur, 0)                     # cellule nulle mesurée
  expect_equal(f0$denominateur, 1300)
  expect_equal(f0$statut, "measured")
  bloc4 <- structure$cellules[structure$cellules$cible == "99004", ]
  expect_true(all(bloc4$statut == "not_available")) # Σ NA (une cellule NA)

  pop <- ressource_population(agregats, jeu, vintages)
  # Valeur 0 finie : mesurée (un millésime à zéro habitants est un fait).
  expect_equal(cellule_demographie_v2(pop, "99001", "annee", "2023")$valeur, 0)
  expect_equal(cellule_demographie_v2(pop, "99001", "annee", "2023")$statut,
               "measured")

  # La cible absente est partout présente, dense, not_available — avec le
  # jeu de sources fidèle de la ressource jusque sur ses cellules vides.
  for (res in list(densite, evolution, taille, nat, mig, structure, pop)) {
    bloc <- res$cellules[res$cellules$cible == "99003", ]
    expect_true(nrow(bloc) >= 1L, info = res$descripteur$resource_id)
    expect_true(all(bloc$statut == "not_available"),
                info = res$descripteur$resource_id)
    expect_true(all(bloc$jeu == 1L), info = res$descripteur$resource_id)
  }
  canon_densite <- ronde_demographie_v2(densite, jeu)$forme
  canon_structure <- ronde_demographie_v2(structure, jeu)$forme
  # Le jeu de sources se résout aussi sur les cellules VIDES (design §6.1) :
  # cible absente (99003) et dénominateur nul (99001) portent le même jeu
  # fidèle que les cellules mesurées — pas seulement le builder, la forme
  # canonique relue du fichier.
  expect_identical(jeu_resolu_demographie_v2(canon_densite, 1L, "99003")$source_id,
                   "serie_historique")
  expect_identical(jeu_resolu_demographie_v2(canon_densite, 1L, "99001")$source_id,
                   "serie_historique")
  expect_identical(jeu_resolu_demographie_v2(canon_structure, 1L, "99003")$source_id,
                   "age_detail")
  expect_identical(jeu_resolu_demographie_v2(canon_structure, 1L, "99001")$source_id,
                   "age_detail")
})

test_that("codes doublés ou hors jeu et colonnes manquantes : refus bruyant", {
  fx <- demographie_v2_fixture()

  agregats_dbl <- rbind(fx$agregats,
                        fx$agregats[fx$agregats$code == "22001", ])
  expect_error(ressource_densite(agregats_dbl, fx$jeu, fx$vintages), "22001")
  expect_error(ressource_structure_age(agregats_dbl, fx$jeu, fx$vintages),
               "22001")

  agregats_extra <- fx$agregats
  ligne_extra <- agregats_extra[1L, ]
  ligne_extra$code <- "99999"
  agregats_extra <- rbind(agregats_extra, ligne_extra)
  expect_error(ressource_taille_menages(agregats_extra, fx$jeu, fx$vintages),
               "99999")
  expect_error(ressource_population(agregats_extra, fx$jeu, fx$vintages),
               "99999")

  sans_colonne <- fx$agregats
  sans_colonne$superficie_km2 <- NULL
  expect_error(ressource_densite(sans_colonne, fx$jeu, fx$vintages),
               "superficie_km2")
  sans_colonne2 <- fx$agregats
  sans_colonne2$age_lt15_F <- NULL
  expect_error(ressource_structure_age(sans_colonne2, fx$jeu, fx$vintages),
               "age_lt15_F")
})

# --- #1359 PR3 : faits hérités des anciens tests v1, épinglés avant le
# retrait du payload (même fixture, mêmes nombres — assertions migrées,
# jamais affaiblies : numérateur ET dénominateur séparément). -------------

test_that("nombres hérités v1 : compléments communes/départements des trois ressources scalaires", {
  fx <- demographie_v2_fixture()
  densite <- ressource_densite(fx$agregats, fx$jeu, fx$vintages)
  # Compléments de test-indicateurs-densite.R (22002 : 400/8, 29001 : 3000/20,
  # 29002 : 3000/20, départements = sommes de leurs communes).
  expect_equal(cellule_demographie_v2(densite, "22002")$denominateur, 8)
  expect_equal(cellule_demographie_v2(densite, "29001")$numerateur, 3000)
  expect_equal(cellule_demographie_v2(densite, "29002")$denominateur, 20)
  expect_equal(cellule_demographie_v2(densite, "200000002")$denominateur, 40)
  expect_equal(cellule_demographie_v2(densite, "22")$numerateur, 2400)
  expect_equal(cellule_demographie_v2(densite, "22")$denominateur, 18)
  expect_equal(cellule_demographie_v2(densite, "29")$numerateur, 6000)
  expect_equal(cellule_demographie_v2(densite, "29")$denominateur, 40)

  evolution <- ressource_evolution_population(fx$agregats, fx$jeu, fx$vintages)
  # Compléments de test-indicateurs-evolution.R (29001 : 600/2400,
  # 29002 : -300/3300, EPCI-X : 300/2100, EPCI-Y : 300/5700).
  e29 <- cellule_demographie_v2(evolution, "29001", "periode",
                                CLE_PERIODE_EVOLUTION_LONGUE)
  expect_equal(e29$numerateur, 600)
  expect_equal(e29$denominateur, 2400)
  expect_equal(cellule_demographie_v2(
    evolution, "29002", "periode", CLE_PERIODE_EVOLUTION_LONGUE)$denominateur,
    3300)
  expect_equal(cellule_demographie_v2(
    evolution, "200000001", "periode", CLE_PERIODE_EVOLUTION_LONGUE)$denominateur,
    2100)
  ey <- cellule_demographie_v2(evolution, "200000002", "periode",
                              CLE_PERIODE_EVOLUTION_LONGUE)
  expect_equal(ey$numerateur, 300)
  expect_equal(ey$denominateur, 5700)
  expect_equal(cellule_demographie_v2(
    evolution, "22", "periode", CLE_PERIODE_EVOLUTION_LONGUE)$numerateur, 300)
  expect_equal(cellule_demographie_v2(
    evolution, "29", "periode", CLE_PERIODE_EVOLUTION_LONGUE)$numerateur, 300)

  taille <- ressource_taille_menages(fx$agregats, fx$jeu, fx$vintages)
  # Compléments de test-indicateurs-menages.R (22002 : 390/175,
  # 29001 : 2920/1400, 29002 : 2950/1500, EPCI-Y : 5870/2900).
  expect_equal(cellule_demographie_v2(taille, "22002")$denominateur, 175)
  expect_equal(cellule_demographie_v2(taille, "29001")$numerateur, 2920)
  expect_equal(cellule_demographie_v2(taille, "29002")$denominateur, 1500)
  expect_equal(cellule_demographie_v2(taille, "200000002")$numerateur, 5870)
  expect_equal(cellule_demographie_v2(taille, "200000002")$denominateur, 2900)
  expect_equal(cellule_demographie_v2(taille, "22")$numerateur, 2340)
  expect_equal(cellule_demographie_v2(taille, "29")$numerateur, 5870)

  # Un dénominateur NA (commune sans population 1968 — l'ancien cas
  # « évolution NA acceptée » de test-validate.R) : not_available sans
  # nombres, jamais un ratio fabriqué.
  agregats_na <- tibble::tibble(code = "99001", type = "commune",
                                population = 1000,
                                population_1968 = NA_real_)
  jeu_na <- list(ordre_cibles = "99001", types_cibles = "commune",
                 reference_version = "test-v1")
  ev_na <- ressource_evolution_population(agregats_na, jeu_na, fx$vintages)
  cell_na <- cellule_demographie_v2(ev_na, "99001", "periode",
                                    CLE_PERIODE_EVOLUTION_LONGUE)
  expect_equal(cell_na$statut, "not_available")
  expect_true(is.na(cell_na$numerateur))
  expect_true(is.na(cell_na$denominateur))
})

test_that("structure_age héritée v1 : chaque cellule par sexe des 9 territoires + part 65+ dérivable", {
  fx <- demographie_v2_fixture()
  res <- ressource_structure_age(fx$agregats, fx$jeu, fx$vintages)
  cles <- sub("^age_", "", COLS_STRUCTURE_AGE)

  # La boucle de test-indicateurs-structure-age.R, relue en Composantes :
  # pour CHAQUE territoire des agregats (communes comprises), chaque
  # numérateur = l'effectif par sexe de l'intermédiaire, chaque
  # dénominateur = la somme des 14 cellules (sur le fixture elle égale la
  # population — les parts somment à 1, déjà épinglé ci-dessus).
  for (i in seq_len(nrow(fx$agregats))) {
    ligne <- fx$agregats[i, ]
    denominateur <- sum(unlist(ligne[, COLS_STRUCTURE_AGE_SEXE], use.names = FALSE))
    for (j in seq_along(cles)) {
      for (sexe in SEXES_STRUCTURE_AGE) {
        cell <- cellule_demographie_v2(res, ligne$code, "tranche", cles[j],
                                       "sexe", sexe)
        expect_equal(cell$numerateur,
                     ligne[[paste0(COLS_STRUCTURE_AGE[j], "_", sexe)]],
                     info = paste(ligne$code, cles[j], sexe))
        expect_equal(cell$denominateur, denominateur,
                     info = paste(ligne$code, cles[j], sexe))
        expect_equal(cell$statut, "measured",
                     info = paste(ligne$code, cles[j], sexe))
      }
    }
  }

  # La part 65+ de l'ancien Aperçu (test-contract-payload.R) : dérivable
  # des 4 cellules 65_79/80_plus sur leur dénominateur commun — aucun
  # builder dédié (décision §1.8 de la note de design #1359). 22001 :
  # (200 + 100) / 2000, les totaux F+M de l'intermédiaire.
  derivee <- function(code) {
    bloc <- res$cellules[res$cellules$cible == code &
                           res$cellules$tranche %in% c("65_79", "80_plus"), ]
    sum(bloc$numerateur) / bloc$denominateur[1]
  }
  expect_equal(derivee("22001"), 300 / 2000)
  for (i in seq_len(nrow(fx$agregats))) {
    ligne <- fx$agregats[i, ]
    expect_equal(derivee(ligne$code),
                 (ligne$age_65_79 + ligne$age_80_plus) / ligne$population,
                 info = ligne$code)
  }
})

test_that("theme_demographie : descripteur v2 exact + trait forme_commune_v2 (#1359 PR3)", {
  th <- theme_demographie()
  # La forme post-PR3, celle d'habitat (#1361 PR3) : les pièces du graphe
  # (manifeste, vintages, constructions) + le trait qui retire le target
  # payload_demographie de grappe_theme. Aucune pièce payload v1.
  expect_named(th, c("theme", "manifest", "vintages", "construire_donnees",
                     "construire_territoires", "forme_commune_v2"))
  expect_equal(th$theme, "demographie")
  expect_identical(th$manifest, MANIFEST_DEMOGRAPHIE)
  expect_identical(th$vintages, vintages_demographie)
  expect_identical(th$construire_donnees, construire_donnees_brut)
  expect_identical(th$construire_territoires, build_territoires)
  expect_true(isTRUE(th$forme_commune_v2))
  expect_false(any(c("indicateurs", "apercu", "construire_indicateurs",
                     "construire_apercu", "scalaires", "directions",
                     "compute_histoires", "validations") %in% names(th)))
})

test_that("provenance héritée v1 : chaque descripteur suit SA source dans la table des vintages", {
  # Le fait de l'ancien bloc « l'estampille vient de la source de référence,
  # pas du dénominateur » (test-vintage.R) : des vintages différenciés par
  # source — chaque descripteur porte la date de publication de SA source,
  # jamais un tampon commun ni celle du dénominateur partagé.
  fx <- demographie_v2_fixture()
  vintages <- tibble::tibble(
    id = c("serie_historique", "menages", "age_detail"),
    source = c("Série historique", "Ménages", "PRINC détail"),
    version = c("2023", "2023", "2023"),
    licence = c("lov2", "lov2", "lov2"),
    date_reference = c("2023-01-01", "2023-01-01", "2023-01-01"),
    date_publication = c("2026-06-30", "2026-07-01", "2026-06-25")
  )
  attendues <- c(densite = "2026-06-30", structure_age = "2026-06-25",
                 evolution_population = "2026-06-30",
                 taille_menages = "2026-07-01",
                 taux_solde_naturel = "2026-06-30",
                 taux_solde_migratoire = "2026-06-30",
                 population = "2026-06-30")
  builders <- list(
    densite = ressource_densite, structure_age = ressource_structure_age,
    evolution_population = ressource_evolution_population,
    taille_menages = ressource_taille_menages,
    taux_solde_naturel = ressource_taux_solde_naturel,
    taux_solde_migratoire = ressource_taux_solde_migratoire,
    population = ressource_population)
  for (id in names(builders)) {
    res <- builders[[id]](fx$agregats, fx$jeu, vintages)
    expect_identical(as.character(res$descripteur$sources$publication_date),
                     attendues[[id]], info = id)
    expect_identical(as.character(res$descripteur$sources$observation_date),
                     "2023-01-01", info = id)
  }
})

test_that("taux hérités v1 : le cas 22005 à naturel nul (ex-test-histoires.R)", {
  # 22005 : naturel 0, variation totale +100 -> migratoire +100 : le zéro
  # est un numérateur mesuré des deux ressources (la classification qui le
  # lisait « attire-meurt » est supprimée avec la fonction d'Histoire).
  fx <- demographie_v2_fixture()
  agregats <- tibble::tibble(
    code = "22005", type = "commune", population = 2000,
    population_precedente = 1900, naissances = 400, deces = 400)
  jeu <- list(ordre_cibles = "22005", types_cibles = "commune",
              reference_version = "test-v1")
  nat <- ressource_taux_solde_naturel(agregats, jeu, fx$vintages)
  mig <- ressource_taux_solde_migratoire(agregats, jeu, fx$vintages)
  cn <- cellule_demographie_v2(nat, "22005", "periode", CLE_PERIODE_TRAJECTOIRE)
  cm <- cellule_demographie_v2(mig, "22005", "periode", CLE_PERIODE_TRAJECTOIRE)
  expect_equal(cn$numerateur, 0)
  expect_equal(cn$statut, "measured")
  expect_equal(cm$numerateur, 100)
  expect_equal(cm$statut, "measured")
})

test_that("grille dense : chaque builder émet le jeu complet, multiplicité par cible", {
  fx <- demographie_v2_fixture()
  multiplicitites <- c(densite = 1L, structure_age = 14L,
                       evolution_population = 1L, taille_menages = 1L,
                       taux_solde_naturel = 1L, taux_solde_migratoire = 1L,
                       population = 3L)
  builders <- list(
    densite = ressource_densite,
    structure_age = ressource_structure_age,
    evolution_population = ressource_evolution_population,
    taille_menages = ressource_taille_menages,
    taux_solde_naturel = ressource_taux_solde_naturel,
    taux_solde_migratoire = ressource_taux_solde_migratoire,
    population = ressource_population
  )
  for (id in names(builders)) {
    res <- builders[[id]](fx$agregats, fx$jeu, fx$vintages)
    expect_true(setequal(unique(res$cellules$cible), fx$jeu$ordre_cibles),
                info = id)
    comptes <- table(res$cellules$cible)
    expect_true(all(comptes == multiplicitites[[id]]), info = id)
  }
})
