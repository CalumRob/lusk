# agregats_logement_stock / prix_dvf / dpe — sources, vintages, blocs --------
# Issue #1424 S7 P2 : l'ancien producteur habitat est scindé en trois
# agrégats. Ce fichier épingle (a) les sous-ensembles de sources déclarés par
# chaque entrée du registre (l'union égale les 26 ids de l'ancien bundle),
# (b) la forme des tables de vintages directes (stock, prix) — le repli DPE
# réel vit dans test-vintages-dpe.R — et (c) la partition en colonnes des
# trois blocs (portée exacte dite au bloc d'égalité, revue #1441 S1) et la
# sémantique décidée du référentiel canonique DVF/DPE (résolution B1), épinglée
# par le test discriminant de fin de fichier.

test_that("les trois entrées logement/prix/dpe déclarent les fragments, union = ancien bundle", {
  agregats <- registre_agregats()
  m_stock <- sources_pour(agregats[["logement_stock"]]$sources)
  m_prix <- sources_pour(agregats[["prix_dvf"]]$sources)
  m_dpe <- sources_pour(agregats[["dpe"]]$sources)

  expect_identical(agregats[["logement_stock"]]$sources,
                   c("epci", "logements"))
  expect_identical(agregats[["prix_dvf"]]$sources,
                   as.character(MANIFEST_DVF$id))
  expect_identical(agregats[["dpe"]]$sources,
                   as.character(MANIFEST_DPE$id))
  # L'union égale les 26 ids de l'ancien bundle habitat, sans doublon.
  ids_union <- c(agregats[["logement_stock"]]$sources,
                 agregats[["prix_dvf"]]$sources,
                 agregats[["dpe"]]$sources)
  expect_length(ids_union, 26L)
  expect_setequal(ids_union, c("epci", "logements", MANIFEST_DVF$id,
                               MANIFEST_DPE$id))
  expect_identical(anyDuplicated(ids_union), 0L)

  # la source epci réutilise l'id et l'URL du fragment EPCI partagé (le cache
  # idempotent évite le re-téléchargement)
  ligne_epci <- m_stock[m_stock$id == "epci", ]
  ref_epci <- sources_pour(agregats[["population"]]$sources)
  ref_epci <- ref_epci[ref_epci$id == "epci", ]
  expect_equal(ligne_epci$url, ref_epci$url)
  expect_equal(ligne_epci$fichier, ref_epci$fichier)
  # les types et modes des sources sont portés (fichier/api, cron/manuel)
  expect_true(all(m_stock$type[m_stock$id == "epci"] == "fichier"))
  expect_true(all(m_prix$type == "fichier"))
  expect_true(all(m_dpe$type == "api"))
  expect_true(all(m_prix$mode == "manuel"))
  expect_true(all(m_dpe$mode == "manuel"))
  expect_equal(m_stock$mode[m_stock$id == "logements"], "cron")
})

test_that("vintages directes du stock et du prix : une ligne par source déclarée", {
  v_stock <- vintages_depuis_manifest(sources_pour(
    registre_agregats()[["logement_stock"]]$sources))
  expect_named(v_stock, c("id", "source", "version", "licence",
                          "date_reference", "date_publication"))
  expect_setequal(v_stock$id, c("epci", "logements"))
  # RP : millésime annuel 2023
  expect_equal(v_stock$date_reference[v_stock$id == "logements"], "2023-01-01")
  expect_equal(v_stock$date_publication[v_stock$id == "logements"], "2026-06-30")
  expect_equal(v_stock$version[v_stock$id == "logements"], "2023")

  v_prix <- vintages_depuis_manifest(sources_pour(
    registre_agregats()[["prix_dvf"]]$sources))
  expect_length(v_prix$id, 20L)
  expect_setequal(v_prix$id, MANIFEST_DVF$id)
  # le millésime de la fenêtre DVF porte ses deux dates (référence + livraison)
  expect_equal(v_prix$date_reference[v_prix$id == "dvf_2025_dep22"], "2025-12-31")
  expect_equal(v_prix$date_publication[v_prix$id == "dvf_2025_dep22"], "2026-05-18")
  expect_equal(v_prix$version[v_prix$id == "dvf_2021_dep56"], "2021")
})

# Issue #1424 S7 P2, revue #1441 S1 — portée exacte de cette égalité.
# Ce qu'elle prouve : sur le fixture commité, chaque sous-agrégat égale le
# bloc de colonnes correspondant de la table reconstruite par la jointure
# manuelle des trois blocs conservés, dans la composition de l'ancien
# construire_territoires_habitat (stock joint sur le squelette, puis blocs
# DVF et DPE joints par code) — soit la partition en colonnes et la forme de
# jointure. Pour le bloc stock, la fonction reconstruite est celle du
# sous-agrégat lui-même : la comparaison y borne le découpage, pas le calcul.
# Ce qu'elle ne prouve PAS : l'équivalence avec l'ancien bundle quand le
# squelette canonique et la table RP divergent — ici le squelette est bâti
# DEPUIS les communes RP du fixture, les deux référentiels coïncident donc
# par construction. (La forme transitoire contre le vrai
# construire_territoires_habitat, supprimée avec lui, avait le même angle
# mort.) Quand ils divergent, la sémantique décidée — résolution B1 de la
# revue #1441 : référentiel canonique pour DVF/DPE, ensembles égaux sur les
# épingles courantes et 7 formes octet-pour-octet (preuve réelle du
# 2026-12-14) — est épinglée par le test discriminant ci-dessous.
test_that("les trois sous-agrégats égalent les blocs de colonnes de la table large historique (identical)", {
  fx <- load_fixture_logement()
  squelette <- squelette_canonique_depuis_communes_test(
    fx$communes, fx$communes$logements)
  large <- agreger_territoires_logement_stock(fx$communes, squelette) %>%
    dplyr::left_join(
      agreger_dvf_par_territoire(fx$transactions, fx$communes), by = "code") %>%
    dplyr::left_join(
      agreger_dpe_par_territoire(fx$dpe, fx$communes), by = "code")
  cols_squelette <- names(squelette)

  stock <- construire_agregats_logement_stock(fx$communes, squelette)
  expect_identical(
    stock,
    large[, c(cols_squelette, COLONNES_LOGEMENT_STOCK), drop = FALSE])

  prix <- construire_agregats_prix_dvf(fx$transactions, squelette)
  colonnes_prix <- setdiff(names(large), c(cols_squelette,
                                           COLONNES_LOGEMENT_STOCK,
                                           grep("^dpe_", names(large),
                                                value = TRUE)))
  expect_identical(
    prix,
    large[, c(cols_squelette, colonnes_prix), drop = FALSE])

  dpe <- construire_agregats_dpe(fx$dpe, squelette)
  colonnes_dpe <- grep("^dpe_", names(large), value = TRUE)
  expect_identical(
    dpe,
    large[, c(cols_squelette, colonnes_dpe), drop = FALSE])
})

# Résolution B1 (revue #1441) — sémantique DÉCIDÉE du référentiel DVF/DPE :
# le squelette canonique fait foi. Une commune canonique absente de la table
# RP voit ses points DVF/DPE compter à TOUS les niveaux (commune, EPCI,
# département, région) dans agregats_prix_dvf/agregats_dpe, alors que
# l'ancien bundle (référentiel = table RP) les jetait partout ; le stock,
# lui, garde la règle de couverture du producteur (S4) : la commune est une
# ligne du squelette à mesures NA. Ce test discrimine : avec l'ancien
# référentiel, les comptes département/région ci-dessous vaudraient 0 —
# vérifié en contraste explicite via agreger_*_par_territoire sur la table RP.
test_that("référentiel canonique décidé (B1) : une commune du squelette absente du RP compte ses points DVF/DPE à tous les niveaux, le stock la laisse en NA", {
  base <- tibble::tribble(
    ~CODGEO, ~LIBGEO, ~EPCI, ~LIBEPCI, ~DEP, ~REG,
    "22001", "A", "200000001", "EPCI X", "22", "53",
    "22002", "B", "200000001", "EPCI X", "22", "53",
    "99001", "X canonique seule", "200000001", "EPCI X", "22", "53"
  )
  squelette <- squelette_canonique_depuis_base_test(base)
  # La table RP ne couvre que 22001/22002 : 99001 est canonique seule.
  communes_rp <- tibble::tibble(
    code = c("22001", "22002"), nom = c("A", "B"),
    departement = c("22", "22"), epci = c("200000001", "200000001"),
    nom_epci = c("EPCI X", "EPCI X"))
  for (colonne in COLONNES_LOGEMENT_STOCK) communes_rp[[colonne]] <- 0
  communes_rp$logements <- c(10, 20)

  # Stock : couverture producteur inchangée — la commune canonique seule est
  # une ligne du squelette à mesures NA, et ne contribue à aucun agrégat.
  stock <- construire_agregats_logement_stock(communes_rp, squelette)
  expect_true("99001" %in% stock$code)
  expect_true(is.na(stock$logements[stock$code == "99001"]))
  expect_identical(stock$logements[stock$code == "200000001"], 30)

  # DVF : deux mutations de la commune canonique seule (prix/m² 1000, 3000).
  transactions <- tibble::tibble(
    code_commune = c("99001", "99001"), departement = c("22", "22"),
    annee = c("2025", "2025"), valeur_fonciere = c(100000, 300000),
    surface_reelle_bati = c(100, 100))
  prix <- construire_agregats_prix_dvf(transactions, squelette)
  ligne_prix <- function(code) prix[prix$code == code, ]
  expect_equal(ligne_prix("99001")$prix_m2_n, 2L)
  expect_equal(ligne_prix("99001")$prix_m2_median, 2000)
  expect_equal(ligne_prix("99001")$prix_m2_2025_n, 2L)
  expect_equal(ligne_prix("200000001")$prix_m2_n, 2L)
  expect_equal(ligne_prix("22")$prix_m2_median, 2000)
  expect_equal(ligne_prix("53")$prix_m2_n, 2L)
  expect_equal(ligne_prix("22001")$prix_m2_n, 0L)
  # Contraste explicite : avec l'ancien référentiel (table RP), ces points
  # tombaient à TOUS les niveaux — département à 0, commune absente du bloc.
  ancien_prix <- agreger_dvf_par_territoire(transactions, communes_rp)
  expect_equal(ancien_prix$prix_m2_n[ancien_prix$code == "22"], 0L)
  expect_false("99001" %in% ancien_prix$code)

  # DPE : étiquettes F (poids 2) et A (poids 1) de la même commune.
  dpe_points <- tibble::tibble(
    code_insee_ban = c("99001", "99001"), etiquette_dpe = c("F", "A"),
    poids = c(2, 1))
  dpe <- construire_agregats_dpe(dpe_points, squelette)
  ligne_dpe <- function(code) dpe[dpe$code == code, ]
  expect_equal(ligne_dpe("99001")$dpe_n, 3)
  expect_equal(ligne_dpe("99001")$dpe_fg_n, 2)
  expect_equal(ligne_dpe("99001")$dpe_poids_F, 2)
  expect_equal(ligne_dpe("200000001")$dpe_n, 3)
  expect_equal(ligne_dpe("22")$dpe_fg_n, 2)
  expect_equal(ligne_dpe("53")$dpe_n, 3)
  ancien_dpe <- agreger_dpe_par_territoire(dpe_points, communes_rp)
  expect_equal(ancien_dpe$dpe_n[ancien_dpe$code == "22"], 0)
  expect_false("99001" %in% ancien_dpe$code)
})

test_that("les helpers de routage du fixture refusent un id inconnu (revue #1441 S3)", {
  fx <- fixture_ressources_logement()
  expect_error(agregats_pour_ressource(fx, "ressource_inconnue"), "inconnu")
  expect_error(vintages_pour_ressource(fx, "ressource_inconnue"), "inconnu")
  expect_error(vintages_pour_ressource_id("ressource_inconnue"), "inconnu")
})
