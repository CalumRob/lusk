# Ressources du stock de logements en Forme commune (#1361 PR1, ADR-0053 ;
# scindées par agrégat en issue #1424 S7 P2) : les définitions du stock RP
# (ressources_logement_stock.R) sur le fixture commité (helper-fixture-
# logement.R), sans base — les nombres attendus sont ceux déjà épinglés par
# les tests d'indicateurs v1 (même fixture) : numérateur ET dénominateur
# vérifiés séparément, plus le Statut de Cellule de chaque cellule. Les blocs
# transverses (descripteurs, dérivations, épingles) routent chaque builder
# vers SON agrégat/vintages via les helpers du fixture ; les blocs DPE vivent
# dans test-ressources-dpe-v2.R et le prix dans test-ressources-prix-dvf-v2.R.

# Le descripteur masqué de sa version de référence (#1397, revue #1402) : le
# champ reference_version est remplacé par une constante avant hachage, pour
# que l'épingle du CHEMIN descripteur ne bouge pas quand la référence gagne
# un champ — la version elle-même est vérifiée structurellement, jamais en
# littéral (voir le test d'épingles ci-dessous).
masquer_version_descripteur <- function(chemin) {
  txt <- paste(readLines(chemin, warn = FALSE), collapse = "\n")
  masque <- sub('"reference_version":\\s*"[0-9a-f]{64}"',
                '"reference_version": "masquee"', txt)
  if (identical(masque, txt)) {
    stop("masquer_version_descripteur : aucun champ reference_version ",
         "séparable dans ", chemin, ".", call. = FALSE)
  }
  paste(as.character(openssl::sha256(charToRaw(enc2utf8(masque)))),
        collapse = "")
}

# Le jeu de sources résolu d'une cellule de la forme canonique relue.
jeu_resolu_v2 <- function(canon, ligne, cible) {
  j <- match(cible, canon$ordre_cibles)
  idx <- canon$source_set_indexes[ligne, j]
  canon$descripteur$sources[canon$descripteur$source_sets[[idx]], ,
                            drop = FALSE]
}

test_that("le registre déclare les 7 ressources dans l'ordre de l'inventaire, par agrégat (S7 P2)", {
  expect_identical(ids_ressources_registre("logement_stock"),
                   c("mix_logements", "statut", "age_du_bati", "type"))
  expect_identical(ids_ressources_registre("dpe"),
                   c("part_passoires", "distribution_dpe"))
  expect_identical(ids_ressources_registre("prix_dvf"), "prix_m2")
  expect_identical(
    c(ids_ressources_registre("logement_stock"),
      ids_ressources_registre("dpe"), ids_ressources_registre("prix_dvf")),
    c("mix_logements", "statut", "age_du_bati", "type",
      "part_passoires", "distribution_dpe", "prix_m2"))
  # Chaque id du registre a sa définition ressource_<id> dans le paquet :
  # le graphe (PR2) génère les cibles forme_<id> par symbole sur ce nom.
  for (id in ids_ressources_registre()) {
    fn <- paste0("ressource_", id)
    trouve <- tryCatch(
      is.function(getFromNamespace(fn, "lusk")),
      error = function(e) exists(fn, envir = environment(), inherits = TRUE) &&
        is.function(get(fn, envir = environment(), inherits = TRUE)))
    expect_true(trouve, info = id)
  }
})

test_that("mix_logements : composantes du stock, dénominateur total répété", {
  fx <- fixture_ressources_logement()
  res <- ressource_mix_logements(fx$agregats_stock, fx$jeu, fx$vintages_stock)

  expect_identical(res$descripteur$resource_id, "mix_logements")
  expect_identical(res$descripteur$unit, "%")
  expect_true(res$descripteur$composable)
  expect_identical(res$descripteur$axes,
                   list(list(name = "categorie",
                             keys = c("principales", "secondaires", "vacants"))))

  a1p <- cellule_logement_v2(res, "22001", "categorie", "principales")
  expect_equal(a1p$numerateur, 850)
  expect_equal(a1p$denominateur, 1000)
  expect_equal(a1p$statut, "measured")
  expect_equal(cellule_logement_v2(res, "22001", "categorie", "secondaires")$numerateur, 50)
  expect_equal(cellule_logement_v2(res, "22001", "categorie", "vacants")$numerateur, 100)
  # Le dénominateur est le même sur les trois clés.
  expect_equal(unique(res$cellules$denominateur[res$cellules$cible == "22001"]), 1000)
  # La région : 3990 / 4900 résidences principales.
  region <- cellule_logement_v2(res, "53", "categorie", "principales")
  expect_equal(region$numerateur, 3990)
  expect_equal(region$denominateur, 4900)

  recu <- ronde_logement_v2(res, fx$jeu)
  expect_equal(recu$lignes, 3L)
  expect_equal(recu$elements, 3L * 14L)
})

test_that("statut : les quatre parts sur les résidences principales", {
  fx <- fixture_ressources_logement()
  res <- ressource_statut(fx$agregats_stock, fx$jeu, fx$vintages_stock)

  expect_identical(res$descripteur$axes[[1]]$name, "categorie")
  expect_identical(res$descripteur$axes[[1]]$keys,
                   c("proprietaire", "hlm", "locataire_prive", "loge_gratuit"))
  hlm <- cellule_logement_v2(res, "22001", "categorie", "hlm")
  expect_equal(hlm$numerateur, 100)
  expect_equal(hlm$denominateur, 850)
  expect_equal(cellule_logement_v2(res, "22001", "categorie", "proprietaire")$numerateur, 500)
  expect_equal(cellule_logement_v2(res, "22001", "categorie", "locataire_prive")$numerateur, 150)
  expect_equal(cellule_logement_v2(res, "22001", "categorie", "loge_gratuit")$numerateur, 100)

  ronde_logement_v2(res, fx$jeu)
})

test_that("age_du_bati : six tranches sur le stock connu", {
  fx <- fixture_ressources_logement()
  res <- ressource_age_du_bati(fx$agregats_stock, fx$jeu, fx$vintages_stock)

  expect_identical(res$descripteur$axes[[1]]$name, "tranche")
  expect_identical(res$descripteur$axes[[1]]$keys,
                   c("lt1919", "1919_1945", "1946_1970", "1971_1990",
                     "1991_2005", "2006_plus"))
  # A1 : connu = 100+150+200+200+100+100 = 850 sur le fixture.
  lt <- cellule_logement_v2(res, "22001", "tranche", "lt1919")
  expect_equal(lt$numerateur, 100)
  expect_equal(lt$denominateur, 850)
  expect_equal(cellule_logement_v2(res, "22001", "tranche", "2006_plus")$numerateur, 100)

  ronde_logement_v2(res, fx$jeu)
})

test_that("type : maison/appartement sur l'univers des deux", {
  fx <- fixture_ressources_logement()
  res <- ressource_type(fx$agregats_stock, fx$jeu, fx$vintages_stock)

  expect_identical(res$descripteur$axes[[1]]$keys, c("maison", "appartement"))
  app <- cellule_logement_v2(res, "22001", "categorie", "appartement")
  expect_equal(app$numerateur, 300)
  expect_equal(app$denominateur, 850)
  expect_equal(cellule_logement_v2(res, "22001", "categorie", "maison")$numerateur, 550)

  ronde_logement_v2(res, fx$jeu)
})

test_that("les descripteurs ne portent que des faits (champs exacts)", {
  fx <- fixture_ressources_logement()
  builders <- list(
    mix_logements = ressource_mix_logements,
    statut = ressource_statut,
    age_du_bati = ressource_age_du_bati,
    type = ressource_type,
    part_passoires = ressource_part_passoires,
    distribution_dpe = ressource_distribution_dpe,
    prix_m2 = ressource_prix_m2
  )
  for (id in names(builders)) {
    res <- builders[[id]](agregats_pour_ressource(fx, id), fx$jeu, vintages_pour_ressource(fx, id))
    attendus <- c("resource_id", "unit", "composable", "axes",
                  "valid_combinations", "target_set", "sources",
                  "source_sets", "reference_version", "derivation",
                  if (!isTRUE(res$descripteur$composable)) "combinaison")
    expect_true(setequal(names(res$descripteur), attendus), info = id)
    expect_false(any(grepl("label|theme|direction",
                           names(res$descripteur))), info = id)
    expect_identical(res$descripteur$resource_id, id, info = id)
    expect_identical(res$descripteur$target_set, "tous_territoires",
                     info = id)
    expect_identical(res$descripteur$reference_version,
                     fx$jeu$reference_version, info = id)
    expect_null(res$descripteur$valid_combinations, info = id)
    expect_named(res$descripteur$sources,
                 c("source_id", "vintage_id", "observation_date",
                   "publication_date", "license", "attribution", "url"),
                 info = id)
  }
})

test_that("derivation : la table auditée par ressource et par niveau (#1407)", {
  fx <- fixture_ressources_logement()
  somme <- list(commune = list(mode = "source"), epci = list(mode = "sum"),
                departement = list(mode = "sum"), region = list(mode = "sum"))
  # Repool à TOUS les niveaux, commune comprise (revue #1407) : la source
  # publie des lignes (transactions DVF, diagnostics DPE), pas des
  # figures par territoire — le producteur les calcule depuis les lignes.
  repool_dpe <- list(commune = list(mode = "repool", grain = "dpe_rows"),
                     epci = list(mode = "repool", grain = "dpe_rows"),
                     departement = list(mode = "repool", grain = "dpe_rows"),
                     region = list(mode = "repool", grain = "dpe_rows"))
  repool_dvf <- list(commune = list(mode = "repool", grain = "dvf_transactions"),
                     epci = list(mode = "repool", grain = "dvf_transactions"),
                     departement = list(mode = "repool", grain = "dvf_transactions"),
                     region = list(mode = "repool", grain = "dvf_transactions"))
  attendu <- list(mix_logements = somme, statut = somme, age_du_bati = somme,
                  type = somme, part_passoires = repool_dpe,
                  distribution_dpe = repool_dpe, prix_m2 = repool_dvf)
  builders <- list(
    mix_logements = ressource_mix_logements,
    statut = ressource_statut,
    age_du_bati = ressource_age_du_bati,
    type = ressource_type,
    part_passoires = ressource_part_passoires,
    distribution_dpe = ressource_distribution_dpe,
    prix_m2 = ressource_prix_m2
  )
  for (id in names(builders)) {
    res <- builders[[id]](agregats_pour_ressource(fx, id), fx$jeu, vintages_pour_ressource(fx, id))
    expect_identical(res$descripteur$derivation, attendu[[id]], info = id)
    # L'aller-retour complet (types du jeu passés à l'écrivain) passe la
    # complétude et relit la même déclaration.
    canon <- ronde_logement_v2(res, fx$jeu)$forme
    expect_identical(canon$descripteur$derivation, attendu[[id]], info = id)
  }
})

test_that("derivation : les helpers ne déclarent que les niveaux remplis, jamais l'univers des types (#1407 fix)", {
  # Un jeu qui ne remplit que la commune : la carte du builder ne déclare
  # que la commune — un futur type de référence (zonage #1399) n'entre
  # que si la ressource le remplit et le passe (opt-in par ressource).
  fx <- fixture_ressources_logement()
  agregats_stock <- fx$agregats_stock[
    fx$agregats_stock$code %in% c("22001", "22002"), ]
  agregats_prix <- fx$agregats_prix[
    fx$agregats_prix$code %in% c("22001", "22002"), ]
  jeu_communes <- list(ordre_cibles = agregats_stock$code,
                       types_cibles = agregats_stock$type,
                       reference_version = "test-v1")
  mix <- ressource_mix_logements(agregats_stock, jeu_communes, fx$vintages_stock)
  expect_identical(mix$descripteur$derivation,
                   list(commune = list(mode = "source")))
  prix <- ressource_prix_m2(agregats_prix, jeu_communes, fx$vintages_prix)
  expect_identical(prix$descripteur$derivation,
                   list(commune = list(mode = "repool",
                                       grain = "dvf_transactions")))
  # L'écriture contre ces seuls types passe (complétude exacte).
  recu <- ecrire_forme_commune(mix$cellules, mix$descripteur,
                               jeu_communes$ordre_cibles,
                               repertoire = tempfile("formes-habitat-optin-"),
                               types_cibles = jeu_communes$types_cibles)
  expect_identical(recu$forme$descripteur$derivation,
                   list(commune = list(mode = "source")))
  # Et les helpers eux-mêmes : la carte suit les niveaux passés, point.
  expect_identical(names(derivation_somme_communes(c("epci", "region"))),
                   c("epci", "region"))
  expect_identical(names(derivation_repool(c("commune"), "dvf_transactions")),
                   "commune")
})

test_that("sources et jeux : RP unique, DPE par département, DVF par année", {
  fx <- fixture_ressources_logement()

  # RP : une version logements 2023, partout.
  res_mix <- ressource_mix_logements(fx$agregats_stock, fx$jeu, fx$vintages_stock)
  expect_equal(nrow(res_mix$descripteur$sources), 1L)
  expect_identical(res_mix$descripteur$sources$source_id, "logements")
  expect_identical(res_mix$descripteur$sources$vintage_id, "2023")
  expect_identical(as.character(res_mix$descripteur$sources$observation_date),
                   "2023-01-01")
  expect_identical(as.character(res_mix$descripteur$sources$publication_date),
                   "2026-06-30")
  expect_true(all(res_mix$cellules$jeu == 1L))

  # DPE : le dictionnaire porte les 4 pulls départementaux (vintage =
  # mois du pull, observation absente — base roulante), et chaque
  # territoire résout vers SES départements contributeurs.
  res_dpe <- ressource_distribution_dpe(fx$agregats_dpe, fx$jeu, fx$vintages_dpe)
  expect_equal(nrow(res_dpe$descripteur$sources), 4L)
  expect_setequal(res_dpe$descripteur$sources$source_id,
                  c("dpe_22", "dpe_29", "dpe_35", "dpe_56"))
  expect_true(all(grepl("^\\d{4}-\\d{2}$",
                        res_dpe$descripteur$sources$vintage_id)))
  expect_true(all(is.na(res_dpe$descripteur$sources$observation_date)))
  canon <- ronde_logement_v2(res_dpe, fx$jeu)$forme
  # Ligne 1 = combinaison A ; la région (dernière cible du jeu fixture :
  # départements présents 22 et 29 dans ce mini-univers).
  expect_identical(jeu_resolu_v2(canon, 1L, "22001")$source_id, "dpe_22")
  expect_identical(jeu_resolu_v2(canon, 1L, "29001")$source_id, "dpe_29")
  expect_identical(jeu_resolu_v2(canon, 1L, "53")$source_id,
                   c("dpe_22", "dpe_29"))
  expect_identical(jeu_resolu_v2(canon, 1L, "200000002")$source_id, "dpe_29")

  # DVF : 20 versions au dictionnaire ; pool d'une commune = ses 5
  # millésimes de son département, année = le seul millésime.
  res_prix <- ressource_prix_m2(fx$agregats_prix, fx$jeu, fx$vintages_prix)
  expect_equal(nrow(res_prix$descripteur$sources), 20L)
  # Les faits de dates du descripteur DVF : observation = fin du
  # millésime, publication = la livraison du manifeste.
  src_dvf <- res_prix$descripteur$sources
  ligne_dvf <- function(id) src_dvf[src_dvf$source_id == id, ]
  expect_identical(as.character(ligne_dvf("dvf_2025_dep22")$observation_date),
                   "2025-12-31")
  expect_identical(as.character(ligne_dvf("dvf_2021_dep56")$observation_date),
                   "2021-12-31")
  expect_identical(as.character(ligne_dvf("dvf_2021_dep56")$publication_date),
                   DATE_PUBLICATION_DVF)
  expect_identical(as.character(ligne_dvf("dvf_2025_dep22")$vintage_id), "2025")
  canon_prix <- ronde_logement_v2(res_prix, fx$jeu)$forme
  # Ligne 1 = pool, ligne 6 = 2025 (clés pool, 2021..2025).
  expect_setequal(jeu_resolu_v2(canon_prix, 1L, "22001")$source_id,
                  paste0("dvf_", ANNEE_DVF, "_dep22"))
  expect_identical(jeu_resolu_v2(canon_prix, 6L, "22001")$source_id,
                   "dvf_2025_dep22")
  expect_setequal(jeu_resolu_v2(canon_prix, 1L, "53")$source_id,
                  paste0("dvf_", rep(ANNEE_DVF, each = 2L), "_dep",
                         rep(c(22, 29), 5L)))
})

test_that("deps_par_territoire : départements contributeurs, jamais la pluralité", {
  agregats <- tibble::tibble(
    code = c("22001", "29001", "35001", "200000001", "22", "53"),
    type = c("commune", "commune", "commune", "epci", "departement", "region"),
    departement = c("22", "29", "35", "29", "22", NA),
    epci = c("200000001", "200000001", "200000002", NA, NA, NA)
  )
  jeu <- list(
    ordre_cibles = c("22001", "29001", "35001", "200000001", "22", "53",
                     "99999"),
    types_cibles = c("commune", "commune", "commune", "epci",
                     "departement", "region", "commune"),
    reference_version = "test-v1")
  deps <- deps_par_territoire(agregats, jeu)
  expect_identical(deps[[cle_territoire("commune", "22001")]], "22")
  # L'EPCI couvre 22 et 29 : les deux, pas sa pluralité (29).
  expect_identical(deps[[cle_territoire("epci", "200000001")]], c("22", "29"))
  expect_identical(deps[[cle_territoire("departement", "22")]], "22")
  # Région et cible absente des agregats : tous les départements présents.
  expect_identical(deps[[cle_territoire("region", "53")]], c("22", "29", "35"))
  expect_identical(deps[[cle_territoire("commune", "99999")]],
                   c("22", "29", "35"))
})

test_that("helpers partagés (#1399) : niveaux calculés sur les agregats, couple exigé", {
  jeu <- list(
    ordre_cibles = c("22001", "200000001", "22", "53", "22001"),
    types_cibles = c("commune", "epci", "departement", "region", "bv"),
    reference_version = "test-v1")
  agregats <- tibble::tibble(
    code = c("22001", "200000001", "22", "53"),
    type = c("commune", "epci", "departement", "region"),
    valeur = c(1, 2, 3, 4))
  # Le bv 22001 du jeu (même code nu que la commune) n'est PAS calculé :
  # aucun niveau hérité de l'univers du jeu — loi A côté producteur.
  expect_identical(niveaux_calcules_agregats(agregats, jeu),
                   c("commune", "epci", "departement", "region"))
  # Une ligne bv dans les agregats : le niveau entre, dans l'ordre
  # canonique des types (après region).
  agregats_bv <- rbind(agregats, tibble::tibble(
    code = "22001", type = "bv", valeur = 9))
  expect_identical(niveaux_calcules_agregats(agregats_bv, jeu),
                   c("commune", "epci", "departement", "region", "bv"))
  # Sans colonne type : refus bruyant des deux helpers.
  sans_type <- agregats[, c("code", "valeur")]
  expect_error(lignes_par_cibles(sans_type, jeu), "sans colonne « type »")
  expect_error(niveaux_calcules_agregats(sans_type, jeu),
               "sans colonne « type »")
  # Couple hors jeu et couple en double : refus nommant le couple.
  agregats_hors <- rbind(agregats, tibble::tibble(
    code = "99999", type = "commune", valeur = 1))
  expect_error(lignes_par_cibles(agregats_hors, jeu), "hors du jeu")
  agregats_doublon <- rbind(agregats, agregats[1, ])
  expect_error(lignes_par_cibles(agregats_doublon, jeu), "en double")
  # Jeu à couple en double : refus de valider_jeu_reference.
  jeu_doublon <- jeu
  jeu_doublon$types_cibles[5] <- "commune"
  expect_error(valider_jeu_reference(jeu_doublon), "en doublon")
})

test_that("dénominateurs nuls et cible absente : not_available dense, jamais fabriqués", {
  # Agregats synthétiques minimaux : 99001 tout à zéro, 99002 dont les
  # quatre univers divergent (total 100, RP 50, connu 0, type 0) —
  # chaque dénominateur est épinglé séparément de sa définition.
  agregats <- tibble::tibble(
    code = c("99001", "99002"),
    type = c("commune", "commune"),
    departement = c("22", "22"),
    epci = c("990000001", "990000001"),
    logements = c(0, 100),
    logements_principales = c(0, 50),
    logements_secondaires = c(0, 30),
    logements_vacants = c(0, 20),
    statut_proprietaire = c(0, 0), statut_hlm = c(0, 0),
    statut_locataire_prive = c(0, 0), statut_loge_gratuit = c(0, 0),
    bati_lt1919 = c(0, 0), bati_1919_1945 = c(0, 0), bati_1946_1970 = c(0, 0),
    bati_1971_1990 = c(0, 0), bati_1991_2005 = c(0, 0), bati_2006_plus = c(0, 0),
    type_maison = c(0, 0), type_appartement = c(0, 0),
    dpe_n = c(0, 10), dpe_fg_n = c(0, 3),
    dpe_poids_A = c(0, 0), dpe_poids_B = c(0, 0), dpe_poids_C = c(0, 0),
    dpe_poids_D = c(0, 0), dpe_poids_E = c(0, 7), dpe_poids_F = c(0, 3),
    dpe_poids_G = c(0, 0),
    prix_m2_median = c(NA_real_, NA_real_), prix_m2_n = c(0L, 0L),
    prix_m2_2021_median = NA_real_, prix_m2_2021_n = 0L,
    prix_m2_2022_median = NA_real_, prix_m2_2022_n = 0L,
    prix_m2_2023_median = NA_real_, prix_m2_2023_n = 0L,
    prix_m2_2024_median = NA_real_, prix_m2_2024_n = 0L,
    prix_m2_2025_median = NA_real_, prix_m2_2025_n = 0L
  )
  # 99003 est dans le jeu mais absente des agregats.
  jeu <- list(ordre_cibles = c("99001", "99002", "99003"),
              types_cibles = rep("commune", 3L),
              reference_version = "test-v1")
  # vintages par ressource : vintages_pour_ressource_id() (helper, S7 P2)

  mix <- ressource_mix_logements(agregats, jeu, vintages_pour_ressource_id("mix_logements"))
  expect_equal(cellule_logement_v2(mix, "99002", "categorie", "principales")$denominateur, 100)
  expect_equal(cellule_logement_v2(mix, "99002", "categorie", "principales")$statut, "measured")
  expect_equal(cellule_logement_v2(mix, "99001", "categorie", "principales")$statut, "not_available")
  expect_true(is.na(cellule_logement_v2(mix, "99001", "categorie", "principales")$numerateur))

  statut <- ressource_statut(agregats, jeu, vintages_pour_ressource_id("statut"))
  # Dénominateur = RP (50), même quand les quatre parts sont à 0.
  cell <- cellule_logement_v2(statut, "99002", "categorie", "hlm")
  expect_equal(cell$numerateur, 0)
  expect_equal(cell$denominateur, 50)
  expect_equal(cell$statut, "measured")

  age <- ressource_age_du_bati(agregats, jeu, vintages_pour_ressource_id("age_du_bati"))
  # Connu = 0 alors que RP = 50 : not_available (pas le dénominateur RP).
  expect_equal(cellule_logement_v2(age, "99002", "tranche", "lt1919")$statut,
               "not_available")

  type_res <- ressource_type(agregats, jeu, vintages_pour_ressource_id("type"))
  # Univers type = 0 alors que RP = 50 : not_available.
  expect_equal(cellule_logement_v2(type_res, "99002", "categorie", "maison")$statut,
               "not_available")

  # DPE : n=0 -> not_available ; 0<n<30 -> suppressed.
  pp <- ressource_part_passoires(agregats, jeu, vintages_pour_ressource_id("part_passoires"))
  expect_equal(cellule_logement_v2(pp, "99001")$statut, "not_available")
  expect_equal(cellule_logement_v2(pp, "99002")$statut, "suppressed")
  expect_true(is.na(cellule_logement_v2(pp, "99002")$numerateur))

  dist <- ressource_distribution_dpe(agregats, jeu, vintages_pour_ressource_id("distribution_dpe"))
  expect_true(all(dist$cellules$statut[dist$cellules$cible == "99001"] ==
                    "not_available"))
  expect_true(all(dist$cellules$statut[dist$cellules$cible == "99002"] ==
                    "suppressed"))

  prix <- ressource_prix_m2(agregats, jeu, vintages_pour_ressource_id("prix_m2"))
  expect_true(all(prix$cellules$statut[prix$cellules$cible == "99001"] ==
                    "not_available"))

  # La cible absente est partout présente, dense, not_available.
  for (res in list(mix, statut, age, type_res, pp, dist, prix)) {
    bloc <- res$cellules[res$cellules$cible == "99003", ]
    expect_true(nrow(bloc) >= 1L)
    expect_true(all(bloc$statut == "not_available"))
  }
  expect_equal(nrow(dist$cellules), 7L * 3L)
  expect_equal(nrow(prix$cellules), 6L * 3L)
})

test_that("région synthétique quatre départements : jeux DPE (4) et DVF pool (20)", {
  agregats <- tibble::tibble(
    code = c("22001", "29001", "35001", "56001", "53"),
    type = c(rep("commune", 4L), "region"),
    departement = c("22", "29", "35", "56", NA),
    epci = c(NA_character_, NA_character_, NA_character_, NA_character_, NA),
    dpe_n = c(40, 40, 40, 40, 160), dpe_fg_n = c(4, 4, 4, 4, 16),
    dpe_poids_A = 36, dpe_poids_B = 0, dpe_poids_C = 0, dpe_poids_D = 0,
    dpe_poids_E = 0, dpe_poids_F = 16, dpe_poids_G = 0,
    prix_m2_median = c(500, 600, 700, 800, 650),
    prix_m2_n = c(20, 20, 20, 20, 80),
    prix_m2_2021_median = 500, prix_m2_2021_n = 20,
    prix_m2_2022_median = 500, prix_m2_2022_n = 20,
    prix_m2_2023_median = 500, prix_m2_2023_n = 20,
    prix_m2_2024_median = 500, prix_m2_2024_n = 20,
    prix_m2_2025_median = 500, prix_m2_2025_n = 20
  )
  jeu <- list(ordre_cibles = agregats$code, types_cibles = agregats$type,
              reference_version = "test-v1")
  # vintages par ressource : vintages_pour_ressource_id() (helper, S7 P2)

  # Résolution d'un jeu depuis le descripteur du builder (sans écrire).
  resolu <- function(res, cible) {
    lignes <- res$cellules[res$cellules$cible == cible, ]
    idx <- res$descripteur$source_sets[[lignes$jeu[1]]]
    res$descripteur$sources$source_id[idx]
  }
  pp <- ressource_part_passoires(agregats, jeu, vintages_pour_ressource_id("part_passoires"))
  expect_setequal(resolu(pp, "53"),
                  c("dpe_22", "dpe_29", "dpe_35", "dpe_56"))
  prix <- ressource_prix_m2(agregats, jeu, vintages_pour_ressource_id("prix_m2"))
  expect_length(resolu(prix, "53"), 20L)
  expect_setequal(resolu(prix, "22001"),
                  paste0("dvf_", ANNEE_DVF, "_dep22"))
})

test_that("codes doublés ou hors jeu dans les agregats : refus bruyant (#1361 review)", {
  fx <- fixture_ressources_logement()

  # Code dupliqué : match() prendrait la première ligne en silence.
  agregats_stock_dbl <- rbind(fx$agregats_stock,
                              fx$agregats_stock[fx$agregats_stock$code == "22001", ])
  agregats_dpe_dbl <- rbind(fx$agregats_dpe,
                            fx$agregats_dpe[fx$agregats_dpe$code == "22001", ])
  expect_error(ressource_mix_logements(agregats_stock_dbl, fx$jeu, fx$vintages_stock),
               "22001")
  expect_error(ressource_part_passoires(agregats_dpe_dbl, fx$jeu, fx$vintages_dpe),
               "22001")

  # Code hors de l'ordre du jeu : match() le jetterait en silence.
  agregats_stock_extra <- fx$agregats_stock
  ligne_extra_stock <- agregats_stock_extra[1L, ]
  ligne_extra_stock$code <- "99999"
  agregats_stock_extra <- rbind(agregats_stock_extra, ligne_extra_stock)
  agregats_prix_extra <- fx$agregats_prix
  ligne_extra_prix <- agregats_prix_extra[1L, ]
  ligne_extra_prix$code <- "99999"
  agregats_prix_extra <- rbind(agregats_prix_extra, ligne_extra_prix)
  expect_error(ressource_mix_logements(agregats_stock_extra, fx$jeu, fx$vintages_stock),
               "99999")
  expect_error(ressource_prix_m2(agregats_prix_extra, fx$jeu, fx$vintages_prix),
               "99999")
})

test_that("provenance stricte : vintage dupliqué et département sans source refusés", {
  fx <- fixture_ressources_logement()

  # Id dupliqué dans la table des vintages : exactement une ligne par id.
  vintages_dbl <- rbind(fx$vintages_stock,
                        fx$vintages_stock[fx$vintages_stock$id == "logements", ])
  expect_error(ressource_mix_logements(fx$agregats_stock, fx$jeu, vintages_dbl),
               "logements")

  # Département contributeur sans version de source (dpe_99 inexistant) :
  # le match() NA ne doit pas disparaître dans un tri.
  agregats <- tibble::tibble(
    code = "99001", type = "commune", departement = "99",
    epci = NA_character_,
    dpe_n = 40, dpe_fg_n = 4,
    dpe_poids_A = 36, dpe_poids_B = 0, dpe_poids_C = 0, dpe_poids_D = 0,
    dpe_poids_E = 0, dpe_poids_F = 4, dpe_poids_G = 0
  )
  jeu <- list(ordre_cibles = "99001", types_cibles = "commune",
              reference_version = "test-v1")
  expect_error(ressource_part_passoires(agregats, jeu, fx$vintages_dpe),
               "dpe_99")
  expect_error(ressource_distribution_dpe(agregats, jeu, fx$vintages_dpe),
               "dpe_99")
})

test_that("bornes de suppression épinglées : DPE n=30 mesuré, prix n=9/10", {
  # Deux communes synthétiques croisant les bornes dans les deux sens.
  agregats <- tibble::tibble(
    code = c("99010", "99011"),
    type = c("commune", "commune"),
    departement = c("22", "22"),
    epci = c(NA_character_, NA_character_),
    dpe_n = c(30, 30), dpe_fg_n = c(5, 0),
    dpe_poids_A = c(25, 30), dpe_poids_B = 0, dpe_poids_C = 0,
    dpe_poids_D = 0, dpe_poids_E = 0, dpe_poids_F = c(5, 0),
    dpe_poids_G = 0,
    prix_m2_median = c(500, 600), prix_m2_n = c(9L, 10L),
    prix_m2_2021_median = NA_real_, prix_m2_2021_n = 0L,
    prix_m2_2022_median = NA_real_, prix_m2_2022_n = 0L,
    prix_m2_2023_median = NA_real_, prix_m2_2023_n = 0L,
    prix_m2_2024_median = NA_real_, prix_m2_2024_n = 0L,
    prix_m2_2025_median = c(700, 800), prix_m2_2025_n = c(10L, 9L)
  )
  jeu <- list(ordre_cibles = c("99010", "99011"),
              types_cibles = rep("commune", 2L),
              reference_version = "test-v1")
  # vintages par ressource : vintages_pour_ressource_id() (helper, S7 P2)

  # DPE : la borne même (30) est mesurée, numérateur publié — y compris
  # un numérateur nul (99011 : aucun F/G, mesuré à 0).
  pp <- ressource_part_passoires(agregats, jeu, vintages_pour_ressource_id("part_passoires"))
  cell30 <- cellule_logement_v2(pp, "99010")
  expect_equal(cell30$statut, "measured")
  expect_equal(cell30$numerateur, 5)
  expect_equal(cell30$denominateur, 30)
  cell30z <- cellule_logement_v2(pp, "99011")
  expect_equal(cell30z$statut, "measured")
  expect_equal(cell30z$numerateur, 0)
  dist <- ressource_distribution_dpe(agregats, jeu, vintages_pour_ressource_id("distribution_dpe"))
  expect_equal(cellule_logement_v2(dist, "99010", "classe_dpe", "F")$statut,
               "measured")
  expect_equal(cellule_logement_v2(dist, "99010", "classe_dpe", "F")$numerateur, 5)

  # Prix : n=9 suppressed (valeur masquée), n=10 measured — pool et 2025
  # croisés entre les deux communes.
  prix <- ressource_prix_m2(agregats, jeu, vintages_pour_ressource_id("prix_m2"))
  pool9 <- cellule_logement_v2(prix, "99010", "annee", "pool")
  expect_equal(pool9$statut, "suppressed")
  expect_true(is.na(pool9$valeur))
  expect_equal(cellule_logement_v2(prix, "99010", "annee", "2025")$valeur, 700)
  expect_equal(cellule_logement_v2(prix, "99010", "annee", "2025")$statut,
               "measured")
  expect_equal(cellule_logement_v2(prix, "99011", "annee", "pool")$valeur, 600)
  expect_equal(cellule_logement_v2(prix, "99011", "annee", "2025")$statut,
               "suppressed")
  expect_true(is.na(cellule_logement_v2(prix, "99011", "annee", "2025")$valeur))
})

# --- Migration PR3 (#1361) : les faits des anciens tests payload v1 portent
# sur les ressources v2, ou sur les intermédiaires `agregats_logement_stock` /
# `agregats_prix_dvf` / `agregats_dpe` quand le
# fait est interne (comptes, médianes brutes). Les assertions sans équivalent
# v2 (rangs, parts publiées, colonne `n`, classification des Histoires) sont
# retirées avec la machinerie payload — voir le tableau de mapping du PR.

test_that("compléments migrés des indicateurs v1 : agrégats de stock et prix", {
  fx <- fixture_ressources_logement()

  # mix : EPCI-X = A1 + D + E + F (2200 logements, 1790 / 200 / 210).
  mix <- ressource_mix_logements(fx$agregats_stock, fx$jeu, fx$vintages_stock)
  for (cle in c("principales", "secondaires", "vacants")) {
    expect_equal(cellule_logement_v2(mix, "200000001", "categorie", cle)$denominateur,
                 2200, info = cle)
  }
  expect_equal(cellule_logement_v2(mix, "200000001", "categorie", "principales")$numerateur, 1790)
  expect_equal(cellule_logement_v2(mix, "200000001", "categorie", "secondaires")$numerateur, 200)
  expect_equal(cellule_logement_v2(mix, "200000001", "categorie", "vacants")$numerateur, 210)

  # Les quatre familles de parts somment au dénominateur déclaré, territoire
  # par territoire mesuré (l'ex-« parts qui somment à 1 » de validate_payload,
  # relue au niveau Composantes).
  familles <- list(
    ressource_mix_logements(fx$agregats_stock, fx$jeu, fx$vintages_stock),
    ressource_statut(fx$agregats_stock, fx$jeu, fx$vintages_stock),
    ressource_age_du_bati(fx$agregats_stock, fx$jeu, fx$vintages_stock),
    ressource_type(fx$agregats_stock, fx$jeu, fx$vintages_stock))
  for (res in familles) {
    parc <- res$cellules[res$cellules$statut == "measured", ]
    som <- stats::aggregate(numerateur ~ cible, parc, sum)
    den <- stats::aggregate(denominateur ~ cible, parc,
                            function(x) x[1])
    expect_equal(som$numerateur, den$denominateur,
                 info = res$descripteur$resource_id)
  }

  # prix : C ex æquo avec A1 (525 poolé), EPCI-Y à 537.5, A1 2025 mesurée.
  prix <- ressource_prix_m2(fx$agregats_prix, fx$jeu, fx$vintages_prix)
  expect_equal(cellule_logement_v2(prix, "29002", "annee", "pool")$valeur, 525)
  expect_equal(cellule_logement_v2(prix, "200000002", "annee", "pool")$valeur, 537.5)
  a1_2025 <- cellule_logement_v2(prix, "22001", "annee", "2025")
  expect_equal(a1_2025$valeur, 525)
  expect_equal(a1_2025$statut, "measured")

  # Grille dense : chaque builder émet le jeu complet, multiplicité par
  # cible (l'ex-contrat « 7 clés × chaque territoire » du payload v1).
  multiplicitites <- c(mix_logements = 3L, statut = 4L, age_du_bati = 6L,
                       type = 2L, part_passoires = 1L, distribution_dpe = 7L,
                       prix_m2 = 6L)
  builders <- list(
    mix_logements = ressource_mix_logements, statut = ressource_statut,
    age_du_bati = ressource_age_du_bati, type = ressource_type,
    part_passoires = ressource_part_passoires,
    distribution_dpe = ressource_distribution_dpe, prix_m2 = ressource_prix_m2)
  for (id in names(builders)) {
    res <- builders[[id]](agregats_pour_ressource(fx, id), fx$jeu, vintages_pour_ressource(fx, id))
    expect_true(setequal(unique(res$cellules$cible), fx$jeu$ordre_cibles),
                info = id)
    comptes <- table(res$cellules$cible)
    expect_true(all(comptes == multiplicitites[[id]]), info = id)
  }
})

test_that("preuve #1399 : les cibles historiques sont inchangées, les zonages not_available", {
  # Préalable au re-épinglage ci-dessous : les trois builders épinglés sur
  # le jeu SANS zonages (cibles d'origine) et sur le jeu complet — lignes
  # historiques identiques, lignes zonage toutes not_available sans
  # nombres, dérivation identique (aucun niveau zonage déclaré).
  fx <- fixture_ressources_logement()
  garde <- !(fx$jeu$types_cibles %in% c("aav", "uu", "bv"))
  jeu_sans <- list(ordre_cibles = fx$jeu$ordre_cibles[garde],
                   types_cibles = fx$jeu$types_cibles[garde],
                   reference_version = fx$jeu$reference_version)
  builders <- list(mix_logements = ressource_mix_logements,
                   prix_m2 = ressource_prix_m2,
                   distribution_dpe = ressource_distribution_dpe)
  for (id in names(builders)) {
    res_sans <- builders[[id]](agregats_pour_ressource(fx, id), jeu_sans, vintages_pour_ressource(fx, id))
    res_avec <- builders[[id]](agregats_pour_ressource(fx, id), fx$jeu, vintages_pour_ressource(fx, id))
    lignes_admin <- res_avec$cellules$type %in%
      c("commune", "epci", "departement", "region")
    expect_identical(res_avec$cellules[lignes_admin, , drop = FALSE],
                     res_sans$cellules, info = id)
    expect_identical(res_avec$descripteur$derivation,
                     res_sans$descripteur$derivation, info = id)
    lignes_zonage <- res_avec$cellules[!lignes_admin, , drop = FALSE]
    expect_true(all(lignes_zonage$statut == "not_available"), info = id)
    num <- lignes_zonage$numerateur
    if (!is.null(num)) expect_true(all(is.na(num)), info = id)
    val <- lignes_zonage$valeur
    if (!is.null(val)) expect_true(all(is.na(val)), info = id)
  }
})

# Pins parquet + descripteur masqué des trois builders épinglés (#1359,
# #1397, #1407) — bloc transverse conservé ici (premier fichier du split) :
# chaque builder est routé vers SON agrégat/vintages du fixture.
test_that("mix_logements/prix_m2/distribution_dpe : épingles parquet + descripteur masqué, version structurelle (#1359, #1397)", {
  # Avant #1397 PR1, trois hashes combinés (parquet + descripteur) épinglaient
  # les formes AVANT le déménagement des helpers génériques habitat ->
  # ressources_commun.R (#1359 PR1, Q8) et l'unification des assembleurs de
  # descripteur (#1401 review S2) : mix_logements 244e39af…, prix_m2 e89d26a8…,
  # distribution_dpe 3fe0df62…. #1397 a donné sept colonnes de plus à la
  # référence mini du fixture : sa version a bougé (d3ee244c… -> 1db21691…),
  # donc les hashes combinés ont bougé SANS qu'aucun fait bouge. Preuve
  # calculée sur l'arbre d'origine (cbac9713, avant #1397) et sur l'arbre
  # courant : les octets parquet ci-dessous (SHA-256 du parquet seul) et les
  # descripteurs masqués de leur reference_version sont IDENTIQUES des deux
  # côtés — seul le champ version a bougé. Les épingles sont donc scindées :
  # parquet (la garde durable #1359), descripteur masqué (la garde #1401 du
  # chemin descripteur, prix_m2/distribution_dpe inclus), et la version
  # vérifiée structurellement contre le jeu du fixture — jamais en littéral.
  fx <- fixture_ressources_logement()
  builders <- list(mix_logements = ressource_mix_logements,
                   prix_m2 = ressource_prix_m2,
                   distribution_dpe = ressource_distribution_dpe)
  # #1407 : le champ derivation entre dans le descripteur — les masques
  # bougent (fait nouveau déclaré), les octets parquet des trois formes
  # sont inchangés (aucune valeur émise n'a bougé).
  # #1399 PR1 : le jeu du fixture gagne les trois cibles zonage (dense
  # not_available, preuve ci-dessus) — les octets parquet bougent par ces
  # seules colonnes ajoutées ; les descripteurs masqués ne changent pas
  # (même dérivation, mêmes sources — la version reste structurelle).
  # #1500 : prix_m2 (valeur) déclare sa Combinaison `moyenne_des_valeurs` —
  # seul son masque descripteur bouge ; son parquet et les deux composables
  # (mix_logements, distribution_dpe) sont inchangés.
  # #1514 : attribution et url approuvées entrent dans sources des trois
  # descripteurs — les trois masques descripteur bougent, les trois parquets
  # restent identiques (aucune valeur ni provenance de fait ne bouge).
  epingles <- list(
    mix_logements = list(
      parquet = "f02826a8f89c372467645b334fd290d5ed3bf1af061f92353b2257a001cb550d",
      masque = "b2a1f2eccb889d16ac9b3f5ebca31fe3fd78c08885d6a12451f0b16099d957ec"),
    prix_m2 = list(
      parquet = "3d01e4ee1a70d1bc56bfbf997f323ccd34012dee688e0012978a733b6defef7a",
      masque = "db612bfe3dbae4fc2505bc9089938629a2198e3610cb9e5827a180d5b2dbef3a"),
    distribution_dpe = list(
      parquet = "733c587946780994ba114a06139419ee8563121365b9abd81d7df80c0f406152",
      masque = "233fc1bc33289854b96af1e48cd62b89080b60e6d28a9a8922b602d888486604"))
  for (id in names(builders)) {
    res <- builders[[id]](agregats_pour_ressource(fx, id), fx$jeu, vintages_pour_ressource(fx, id))
    recu <- ronde_logement_v2(res, fx$jeu)
    expect_identical(sha256_fichier(recu$chemin), epingles[[id]]$parquet,
                     info = paste(id, "parquet"))
    expect_identical(masquer_version_descripteur(recu$descripteur_chemin),
                     epingles[[id]]$masque,
                     info = paste(id, "descripteur masqué"))
    expect_identical(recu$forme$descripteur$reference_version,
                     fx$jeu$reference_version,
                     info = paste(id, "version de référence"))
  }
})
