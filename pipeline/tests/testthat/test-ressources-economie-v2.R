# Ressources économie en Forme commune (#1360 PR1, ADR-0053/ADR-0054) :
# les définitions par ressource (pipeline/R/ressources_economie.R) et
# l'intermédiaire brut `construire_agregats_economie` (couche 1b), sans base
# et sans graphe (le câblage _targets.R est PR2). Les nombres attendus sont
# ceux déjà épinglés par les tests v1 (test-analytics-economie-territoires.R,
# test-analytics-economie-{chomage,green,dormitory,lq}.R,
# test-run-pipeline-economie.R — mêmes fixtures, assertions migrées sans
# affaiblissement : numérateur ET dénominateur séparément, plus le Statut).
# Décisions owner/orchestrateur (#1360, commentaire 2026-12-11 — elles
# priment sur la note de design là où elles diffèrent) : 4 ressources sur
# `tous_territoires` ; `effectifs_salaries` en valeur sans plancher (Q-E2) ;
# plancher communal `eco_activites` 0 < n < 5 (Q-E1) ; D1/D2/D5/D6/D7
# épinglés ; dérivation ADR-0054 : source/sum pour
# `effectifs_salaries`/`chomage`, repool (grain lignes d'établissements
# SIRENE) à tous les niveaux pour `eco_activites`/`structure_etablissements`.

# --- Le jeu de test : vintages épinglées à la main (les valeurs que
# vintages_depuis_manifest(sources_pour(registre_agregats()[["economie"]]$sources), cache = "data/raw") atteste hors run — les mêmes dates que
# test-theme-economie.R, y compris rp_chomage 2026-07-15, jamais la date
# périmée du JSON d'app 2026-06-30) et jeu de référence manuel aligné. ----
vintages_economie_v2 <- tibble::tibble(
  id = c("flores_a88", "rp_chomage", "sirene_snapshot"),
  source = c("Flores A88", "RP Chômage", "SIRENE"),
  version = c("2024", "2023", "2026-10"),
  licence = "lov2",
  date_reference = c("2024-12-31", "2023-01-01", "2026-09-30"),
  date_publication = c("2026-08-27", "2026-07-15", "2026-11-18")
)

jeu_economie_v2 <- list(
  ordre_cibles = c("22001", "22002", "29001", "29002", "200000001",
                   "200000002", "22", "29", "53"),
  types_cibles = c(rep("commune", 4L), rep("epci", 2L),
                   rep("departement", 2L), "region"),
  reference_version = "test-v1"
)

# Les colonnes `etab_<A17>` d'un agregats construit à la main : seuls AZ,
# GZ, OQ sont non nuls (les 14 autres clés à 0 — leur présence est le
# contrat : un agregats tronqué d'une clé est un refus, jamais un 0 deviné).
etab_colonnes_v2 <- function(codes, az, gz, oq) {
  codes17 <- names(VOCABULAIRE_NA17_OFFICIEL)
  colonnes <- stats::setNames(
    lapply(codes17, function(k) rep(0, length(codes))),
    paste0("etab_", codes17))
  colonnes$etab_AZ <- az
  colonnes$etab_GZ <- gz
  colonnes$etab_OQ <- oq
  data.frame(code = codes, colonnes,
             etab_total_mappe = az + gz + oq,
             stringsAsFactors = FALSE, check.names = FALSE)
}

# Le fixture principal (niveaux déjà agrégés, à la main) : les nombres des
# tests v1 portés — effectifs 100/200/300/50 (territoires), chômage
# 1/10, 9/30, 5/20, 2/10 (territoires), éco 2/10, 8/20, 3/30, 1/5
# (territoires), structure AZ/GZ/OQ portés de la fixture LQ (2/3/5…).
agregats_economie_v2_main <- function() {
  structure <- etab_colonnes_v2(
    jeu_economie_v2$ordre_cibles,
    az = c(2, 1, 4, 2, 3, 6, 3, 6, 9),
    gz = c(3, 2, 1, 2, 5, 3, 5, 3, 8),
    oq = c(5, 7, 5, 2, 12, 7, 12, 7, 19))
  dplyr::bind_cols(
    tibble::tibble(
      code = jeu_economie_v2$ordre_cibles,
      type = jeu_economie_v2$types_cibles,
      effectifs_salaries = c(100, 200, 300, 50, 300, 350, 300, 350, 650),
      effectifs_salaries_k_contamine = 0,
      chomeurs = c(1, 9, 5, 2, 10, 7, 10, 7, 17),
      population_active = c(10, 30, 20, 10, 40, 30, 40, 30, 70),
      n_eco = c(2, 8, 3, 1, 10, 4, 10, 4, 14),
      n_etablissements = c(10, 20, 30, 5, 30, 35, 30, 35, 65)
    ),
    structure[names(structure) != "code"]
  )
}

cellule_economie_v2 <- function(res, cible, axe = NULL, cle = NULL) {
  cellules <- res$cellules
  sel <- cellules$cible == cible
  if (!is.null(axe)) sel <- sel & cellules[[axe]] == cle
  bloc <- cellules[sel, , drop = FALSE]
  expect_equal(nrow(bloc), 1L)
  bloc
}

ronde_economie_v2 <- function(res, jeu) {
  recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                               jeu$ordre_cibles,
                               repertoire = tempfile("formes-economie-"),
                               types_cibles = jeu$types_cibles)
  expect_identical(lire_forme_commune(recu$chemin, jeu$ordre_cibles,
                                      jeu$types_cibles),
                   recu$forme)
  recu
}

jeu_resolu_economie_v2 <- function(canon, ligne, cible) {
  j <- match(cible, canon$ordre_cibles)
  idx <- canon$source_set_indexes[ligne, j]
  canon$descripteur$sources[canon$descripteur$source_sets[[idx]], ,
                            drop = FALSE]
}

builders_economie_v2 <- list(
  effectifs_salaries = ressource_effectifs_salaries,
  chomage = ressource_chomage,
  eco_activites = ressource_eco_activites,
  structure_etablissements = ressource_structure_etablissements
)

test_that("le registre déclare les 4 ressources dans l'ordre des décisions (#1360)", {
  expect_identical(ids_ressources_registre("economie"),
                   c("effectifs_salaries", "chomage", "eco_activites",
                     "structure_etablissements"))
  # Chaque id du registre a sa définition ressource_<id> : le graphe (PR2)
  # génère les cibles forme_<id> par symbole sur ce nom.
  for (id in ids_ressources_registre("economie")) {
    fn <- paste0("ressource_", id)
    expect_true(exists(fn, envir = environment(), inherits = TRUE) &&
                  is.function(get(fn, envir = environment(), inherits = TRUE)),
                info = id)
  }
  # Les clés A17 viennent du vocabulaire officiel épinglé, jamais recopiées.
  expect_identical(names(VOCABULAIRE_NA17_OFFICIEL),
                   c("AZ", "C1", "C2", "C3", "C4", "C5", "DE", "FZ", "GZ",
                     "HZ", "IZ", "JZ", "KZ", "LZ", "MN", "OQ", "RU"))
})

test_that("effectifs_salaries : valeur Flores sommée par niveau, jamais moyennée (port territoires)", {
  res <- ressource_effectifs_salaries(agregats_economie_v2_main(),
                                      jeu_economie_v2, vintages_economie_v2)
  expect_identical(res$descripteur$resource_id, "effectifs_salaries")
  expect_identical(res$descripteur$unit, "salariés")
  expect_equal(utf8ToInt(res$descripteur$unit),
               c(115L, 97L, 108L, 97L, 114L, 105L, 233L, 115L))
  expect_false(res$descripteur$composable)
  expect_length(res$descripteur$axes, 0L)
  expect_named(res$cellules, c("cible", "type", "valeur", "statut", "jeu"))

  # 100/200/300/50 (test-analytics-economie-territoires.R) : EPCI X = 300,
  # Y = 350, départements 300/350, région 650.
  expect_equal(cellule_economie_v2(res, "22001")$valeur, 100)
  expect_equal(cellule_economie_v2(res, "29002")$valeur, 50)
  expect_equal(cellule_economie_v2(res, "22001")$statut, "measured")
  expect_equal(cellule_economie_v2(res, "200000001")$valeur, 300)
  expect_equal(cellule_economie_v2(res, "200000002")$valeur, 350)
  expect_equal(cellule_economie_v2(res, "22")$valeur, 300)
  expect_equal(cellule_economie_v2(res, "29")$valeur, 350)
  expect_equal(cellule_economie_v2(res, "53")$valeur, 650)

  recu <- ronde_economie_v2(res, jeu_economie_v2)
  expect_equal(recu$lignes, 1L)
  expect_equal(recu$elements, 9L)
})

test_that("chomage : Σ chômeurs / Σ actifs publiés 1T2, jamais la moyenne des taux (ports territoires + run-pipeline)", {
  res <- ressource_chomage(agregats_economie_v2_main(), jeu_economie_v2,
                           vintages_economie_v2)
  expect_identical(res$descripteur$resource_id, "chomage")
  expect_identical(res$descripteur$unit, "%")
  expect_true(res$descripteur$composable)
  expect_length(res$descripteur$axes, 0L)
  expect_named(res$cellules, c("cible", "type", "numerateur", "denominateur",
                               "statut", "jeu"))

  # Communes (territoires) : 1/10, 9/30, 5/20, 2/10.
  a1 <- cellule_economie_v2(res, "22001")
  expect_equal(a1$numerateur, 1); expect_equal(a1$denominateur, 10)
  expect_equal(a1$statut, "measured")
  expect_equal(cellule_economie_v2(res, "22002")$denominateur, 30)
  # EPCI X : (1+9)/(10+30) = 10/40 — la moyenne des taux (0,2) est fausse.
  ex <- cellule_economie_v2(res, "200000001")
  expect_equal(ex$numerateur, 10); expect_equal(ex$denominateur, 40)
  expect_equal(ex$numerateur / ex$denominateur, 10 / 40)
  expect_false(ex$numerateur / ex$denominateur == mean(c(0.1, 0.3)))
  expect_equal(cellule_economie_v2(res, "200000002")$numerateur, 7)
  expect_equal(cellule_economie_v2(res, "200000002")$denominateur, 30)
  expect_equal(cellule_economie_v2(res, "53")$numerateur, 17)
  expect_equal(cellule_economie_v2(res, "53")$denominateur, 70)

  # Le cas run-pipeline (fixture_analytiques_economie : EPCI X = 3/20),
  # reconstruit en lignes d'agregats : 22001 2/10 + 22002 1/10.
  agregats <- tibble::tibble(code = c("22001", "22002", "200000001"),
                             type = c("commune", "commune", "epci"),
                             chomeurs = c(2, 1, 3),
                             population_active = c(10, 10, 20))
  jeu <- list(ordre_cibles = agregats$code,
              types_cibles = c("commune", "commune", "epci"),
              reference_version = "test-v1")
  res2 <- ressource_chomage(agregats, jeu, vintages_economie_v2)
  x2 <- cellule_economie_v2(res2, "200000001")
  expect_equal(x2$numerateur, 3); expect_equal(x2$denominateur, 20)
  expect_equal(x2$numerateur / x2$denominateur, 3 / 20)

  recu <- ronde_economie_v2(res, jeu_economie_v2)
  expect_equal(recu$lignes, 1L)
})

test_that("eco_activites : Σ éco / Σ établissements, jamais la moyenne des parts (port territoires)", {
  res <- ressource_eco_activites(agregats_economie_v2_main(), jeu_economie_v2,
                                 vintages_economie_v2)
  expect_identical(res$descripteur$resource_id, "eco_activites")
  expect_identical(res$descripteur$unit, "%")
  expect_true(res$descripteur$composable)

  expect_equal(cellule_economie_v2(res, "22001")$numerateur, 2)
  expect_equal(cellule_economie_v2(res, "22001")$denominateur, 10)
  # 29002 : dénominateur 5 = le plancher exactement -> mesuré (borne incluse).
  c5 <- cellule_economie_v2(res, "29002")
  expect_equal(c5$denominateur, 5)
  expect_equal(c5$statut, "measured")
  # EPCI X : (2+8)/(10+20) = 10/30 — pas la moyenne de (0,2 ; 0,4) = 0,3.
  ex <- cellule_economie_v2(res, "200000001")
  expect_equal(ex$numerateur, 10); expect_equal(ex$denominateur, 30)
  expect_false(ex$numerateur / ex$denominateur == mean(c(0.2, 0.4)))
  expect_equal(cellule_economie_v2(res, "200000002")$numerateur, 4)
  expect_equal(cellule_economie_v2(res, "200000002")$denominateur, 35)
  expect_equal(cellule_economie_v2(res, "53")$numerateur, 14)
  expect_equal(cellule_economie_v2(res, "53")$denominateur, 65)

  recu <- ronde_economie_v2(res, jeu_economie_v2)
  expect_equal(recu$lignes, 1L)
})

test_that("structure_etablissements : parts A17 sur le total mappé, axe activite, Σ numérateurs = dénominateur", {
  res <- ressource_structure_etablissements(agregats_economie_v2_main(),
                                            jeu_economie_v2,
                                            vintages_economie_v2)
  expect_identical(res$descripteur$resource_id, "structure_etablissements")
  expect_identical(res$descripteur$unit, "%")
  expect_true(res$descripteur$composable)
  expect_identical(res$descripteur$axes,
                   list(list(name = "activite",
                             keys = names(VOCABULAIRE_NA17_OFFICIEL))))
  expect_equal(nrow(res$cellules), 17L * 9L)

  az <- cellule_economie_v2(res, "22001", "activite", "AZ")
  expect_equal(az$numerateur, 2); expect_equal(az$denominateur, 10)
  expect_equal(az$statut, "measured")
  expect_equal(cellule_economie_v2(res, "22001", "activite", "GZ")$numerateur, 3)
  expect_equal(cellule_economie_v2(res, "22001", "activite", "OQ")$numerateur, 5)
  # Une clé absente d'une commune est un 0 mesuré, jamais une absence (C2
  # reste une clé du descripteur, mesurée à 0 partout ici).
  c2 <- cellule_economie_v2(res, "22001", "activite", "C2")
  expect_equal(c2$numerateur, 0); expect_equal(c2$denominateur, 10)
  expect_equal(c2$statut, "measured")
  ex <- cellule_economie_v2(res, "200000001", "activite", "AZ")
  expect_equal(ex$numerateur, 3); expect_equal(ex$denominateur, 20)
  expect_equal(cellule_economie_v2(res, "53", "activite", "OQ")$numerateur, 19)
  expect_equal(cellule_economie_v2(res, "53", "activite", "OQ")$denominateur, 36)

  # Σ des 17 numérateurs = le dénominateur répété, territoire par territoire.
  parc <- res$cellules[res$cellules$statut == "measured", ]
  som <- stats::aggregate(numerateur ~ cible, parc, sum)
  den <- stats::aggregate(denominateur ~ cible, parc, function(x) x[1L])
  som <- som[match(den$cible, som$cible), ]
  expect_equal(som$numerateur, den$denominateur)

  recu <- ronde_economie_v2(res, jeu_economie_v2)
  expect_equal(recu$lignes, 17L)
  expect_equal(recu$elements, 17L * 9L)
})

test_that("structure_etablissements : la LQ Balassa v1 se redérive côté lecture (port LQ, Q-E4)", {
  # Les nombres de la fixture LQ v1 (22001 AZ2/GZ3/OQ5, 29001 AZ4/GZ1/OQ5,
  # 35001 AZ6/GZ2/OQ2, région AZ12/GZ6/OQ12 sur 30) : le producteur publie
  # les parts, l'app calcule LQ = part(commune)/part(région) — les LQ
  # 0,5 / 1,5 / 1,25 de 22001 et son top-1 (GZ, n = 3) se redérivent.
  codes <- c("22001", "29001", "35001", "53")
  structure <- etab_colonnes_v2(codes, az = c(2, 4, 6, 12), gz = c(3, 1, 2, 6),
                                oq = c(5, 5, 2, 12))
  agregats <- structure
  agregats$type <- c("commune", "commune", "commune", "region")
  jeu <- list(ordre_cibles = codes,
              types_cibles = c("commune", "commune", "commune", "region"),
              reference_version = "test-v1")
  res <- ressource_structure_etablissements(agregats, jeu, vintages_economie_v2)
  part <- function(cible, cle) {
    cell <- cellule_economie_v2(res, cible, "activite", cle)
    cell$numerateur / cell$denominateur
  }
  expect_equal(part("22001", "AZ") / part("53", "AZ"), 0.5)
  expect_equal(part("22001", "GZ") / part("53", "GZ"), 1.5)
  expect_equal(part("22001", "OQ") / part("53", "OQ"), 1.25)
  # top-1 par LQ dérivée : GZ, dont le numérateur publié vaut 3 (top1_n v1).
  lqs <- vapply(c("AZ", "GZ", "OQ"),
                function(k) part("22001", k) / part("53", k), numeric(1))
  expect_equal(names(lqs)[which.max(lqs)], "GZ")
  expect_equal(cellule_economie_v2(res, "22001", "activite", "GZ")$numerateur, 3)
})

test_that("preuve #1399 : les cibles historiques sont inchangées, les zonages not_available", {
  # Même preuve que habitat/démographie, sur les 4 builders économie : le
  # jeu historique (9 cibles) contre le jeu étendu aux trois zonages — le
  # bv 22001 partage son code nu avec la commune 22001 (couple (type, id)).
  fx <- agregats_economie_v2_main()
  jeu_avec <- list(
    ordre_cibles = c(jeu_economie_v2$ordre_cibles, "042", "29301", "22001"),
    types_cibles = c(jeu_economie_v2$types_cibles, "aav", "uu", "bv"),
    reference_version = "test-v1")
  for (id in names(builders_economie_v2)) {
    res_sans <- builders_economie_v2[[id]](fx, jeu_economie_v2,
                                           vintages_economie_v2)
    res_avec <- builders_economie_v2[[id]](fx, jeu_avec,
                                           vintages_economie_v2)
    lignes_admin <- res_avec$cellules$type %in%
      c("commune", "epci", "departement", "region")
    expect_identical(res_avec$cellules[lignes_admin, , drop = FALSE],
                     res_sans$cellules, info = id)
    expect_identical(res_avec$descripteur$derivation,
                     res_sans$descripteur$derivation, info = id)
    expect_false(any(c("aav", "uu", "bv") %in%
                       names(res_avec$descripteur$derivation)), info = id)
    lignes_zonage <- res_avec$cellules[!lignes_admin, , drop = FALSE]
    expect_true(all(lignes_zonage$statut == "not_available"), info = id)
    for (colonne in c("numerateur", "valeur")) {
      if (colonne %in% names(lignes_zonage)) {
        expect_true(all(is.na(lignes_zonage[[colonne]])), info = id)
      }
    }
    if ("denominateur" %in% names(lignes_zonage)) {
      expect_true(all(is.na(lignes_zonage$denominateur)), info = id)
    }
  }
})

test_that("derivation : source/sum pour effectifs+chomage, repool SIRENE à tous les niveaux pour éco+structure (#1407/ADR-0054)", {
  fx <- agregats_economie_v2_main()
  somme <- list(commune = list(mode = "source"), epci = list(mode = "sum"),
                departement = list(mode = "sum"), region = list(mode = "sum"))
  repool <- list(commune = list(mode = "repool", grain = "sirene_establishment_rows"),
                 epci = list(mode = "repool", grain = "sirene_establishment_rows"),
                 departement = list(mode = "repool", grain = "sirene_establishment_rows"),
                 region = list(mode = "repool", grain = "sirene_establishment_rows"))
  attendues <- list(effectifs_salaries = somme, chomage = somme,
                    eco_activites = repool, structure_etablissements = repool)
  for (id in names(builders_economie_v2)) {
    res <- builders_economie_v2[[id]](fx, jeu_economie_v2, vintages_economie_v2)
    expect_identical(res$descripteur$derivation, attendues[[id]], info = id)
    canon <- ronde_economie_v2(res, jeu_economie_v2)$forme
    expect_identical(canon$descripteur$derivation, attendues[[id]], info = id)
  }
  # Les helpers ne déclarent que les niveaux réellement remplis (Q-E9) :
  # un jeu commune+EPCI ne déclare que ces deux niveaux, jamais la région
  # héritée ni un zonage non rempli.
  lignes <- fx$code %in% c("22001", "22002", "200000001")
  jeu_petit <- list(ordre_cibles = c("22001", "22002", "200000001"),
                    types_cibles = c("commune", "commune", "epci"),
                    reference_version = "test-v1")
  for (id in names(builders_economie_v2)) {
    res <- builders_economie_v2[[id]](fx[lignes, ], jeu_petit,
                                      vintages_economie_v2)
    expect_identical(names(res$descripteur$derivation), c("commune", "epci"),
                     info = id)
  }
  res_eco <- ressource_eco_activites(fx[fx$code == "22001", ],
                                     list(ordre_cibles = "22001",
                                          types_cibles = "commune",
                                          reference_version = "test-v1"),
                                     vintages_economie_v2)
  expect_identical(res_eco$descripteur$derivation,
                   list(commune = list(mode = "repool",
                                       grain = "sirene_establishment_rows")))
})

test_that("les descripteurs ne portent que des faits (champs exacts, unités, jeux de sources)", {
  fx <- agregats_economie_v2_main()
  unites <- c(effectifs_salaries = "salariés", chomage = "%",
              eco_activites = "%", structure_etablissements = "%")
  composables <- c(effectifs_salaries = FALSE, chomage = TRUE,
                   eco_activites = TRUE, structure_etablissements = TRUE)
  sources_attendues <- list(effectifs_salaries = "flores_a88",
                            chomage = "rp_chomage",
                            eco_activites = "sirene_snapshot",
                            structure_etablissements = "sirene_snapshot")
  vintages_attendus <- list(
    effectifs_salaries = c("2024", "2024-12-31", "2026-08-27"),
    chomage = c("2023", "2023-01-01", "2026-07-15"),
    eco_activites = c("2026-10", "2026-09-30", "2026-11-18"),
    structure_etablissements = c("2026-10", "2026-09-30", "2026-11-18"))
  for (id in names(builders_economie_v2)) {
    res <- builders_economie_v2[[id]](fx, jeu_economie_v2, vintages_economie_v2)
    expect_true(setequal(names(res$descripteur),
                         c("resource_id", "unit", "composable", "axes",
                           "valid_combinations", "target_set", "sources",
                           "source_sets", "reference_version", "derivation")),
                info = id)
    expect_false(any(grepl("label|theme|direction", names(res$descripteur))),
                 info = id)
    expect_identical(res$descripteur$resource_id, id, info = id)
    expect_identical(res$descripteur$unit, unites[[id]], info = id)
    expect_identical(res$descripteur$composable, composables[[id]], info = id)
    expect_identical(res$descripteur$target_set, "tous_territoires", info = id)
    expect_identical(res$descripteur$reference_version, "test-v1", info = id)
    expect_null(res$descripteur$valid_combinations, info = id)
    expect_named(res$descripteur$sources,
                 c("source_id", "vintage_id", "observation_date",
                   "publication_date", "license", "attribution"), info = id)
    expect_identical(res$descripteur$sources$source_id,
                     sources_attendues[[id]], info = id)
    expect_identical(res$descripteur$sources$vintage_id,
                     vintages_attendus[[id]][1L], info = id)
    expect_identical(as.character(res$descripteur$sources$observation_date),
                     vintages_attendus[[id]][2L], info = id)
    expect_identical(as.character(res$descripteur$sources$publication_date),
                     vintages_attendus[[id]][3L], info = id)
    expect_identical(res$descripteur$source_sets, list(1L), info = id)
    expect_true(all(res$cellules$jeu == 1L), info = id)
    canon <- ronde_economie_v2(res, jeu_economie_v2)$forme
    expect_identical(jeu_resolu_economie_v2(canon, 1L, "22001")$source_id,
                     sources_attendues[[id]], info = id)
  }
  # La provenance suit SA source dans la table des vintages (jamais un
  # tampon commun) : des dates différenciées par source se projettent
  # chacune dans son descripteur.
  vintages_diff <- vintages_economie_v2
  vintages_diff$date_publication <- c("2026-01-01", "2026-02-02", "2026-03-03")
  attendues <- c(effectifs_salaries = "2026-01-01", chomage = "2026-02-02",
                 eco_activites = "2026-03-03",
                 structure_etablissements = "2026-03-03")
  for (id in names(builders_economie_v2)) {
    res <- builders_economie_v2[[id]](fx, jeu_economie_v2, vintages_diff)
    expect_identical(as.character(res$descripteur$sources$publication_date),
                     attendues[[id]], info = id)
  }
})

test_that("grille dense : chaque builder émet le jeu complet, multiplicité par cible", {
  fx <- agregats_economie_v2_main()
  multiplicitites <- c(effectifs_salaries = 1L, chomage = 1L,
                       eco_activites = 1L, structure_etablissements = 17L)
  for (id in names(builders_economie_v2)) {
    res <- builders_economie_v2[[id]](fx, jeu_economie_v2, vintages_economie_v2)
    expect_true(setequal(unique(res$cellules$cible), jeu_economie_v2$ordre_cibles),
                info = id)
    comptes <- table(res$cellules$cible)
    expect_true(all(comptes == multiplicitites[[id]]), info = id)
  }
})

# --- Les bords de statut, sur un agregats à la main -----------------------------
# 99001 : zéros mesurés (numérateurs nuls, effectifs 0) ; 99002 : petit
# dénominateur (éco/structure 4 < plancher, effectifs 2 SANS plancher) ;
# 99003 : absente des agregats (dense not_available partout) ; 99004 :
# effectifs K (NA, k = 1) et borne 5 mesurée ; 99005 : effectifs absents
# (NA, k = 0), dénominateurs éco/structure nuls ; l'EPCI agrège à la main.
agregats_economie_v2_bords <- function() {
  codes <- c("99001", "99002", "99004", "99005", "200000099")
  structure <- etab_colonnes_v2(
    codes,
    az = c(0, 4, 5, 0, 9), gz = c(10, 0, 0, 0, 10), oq = c(0, 0, 0, 0, 0))
  dplyr::bind_cols(
    tibble::tibble(
      code = codes,
      type = c(rep("commune", 4L), "epci"),
      effectifs_salaries = c(0, 2, NA_real_, NA_real_, NA_real_),
      effectifs_salaries_k_contamine = c(0, 0, 1, 0, 1),
      chomeurs = c(0, NA_real_, 5, NA_real_, NA_real_),
      population_active = c(10, 10, 0, NA_real_, NA_real_),
      n_eco = c(0, 1, 2, 0, 3),
      # 99001 : éco dénominateur 12 ≠ total mappé structure 10 (D6, voir le
      # test dédié) — 2 établissements non mappés vivent dans l'éco seul.
      n_etablissements = c(12, 4, 5, 0, 21)
    ),
    structure[names(structure) != "code"]
  )
}

jeu_economie_v2_bords <- list(
  ordre_cibles = c("99001", "99002", "99003", "99004", "99005", "200000099"),
  types_cibles = c(rep("commune", 5L), "epci"),
  reference_version = "test-v1"
)

test_that("effectifs : 0 et 2 mesurés sans plancher, K supprimé, absent not_available (Q-E2)", {
  res <- ressource_effectifs_salaries(agregats_economie_v2_bords(),
                                      jeu_economie_v2_bords,
                                      vintages_economie_v2)
  # 0 salarié est un fait mesuré (Q-E2 : aucun plancher sur le compte —
  # le plancher dortoir ne supprimait que la classification, jamais le total).
  c0 <- cellule_economie_v2(res, "99001")
  expect_equal(c0$valeur, 0); expect_equal(c0$statut, "measured")
  # 2 salariés : mesuré aussi (v1 publiait les totaux sous le plancher).
  c2 <- cellule_economie_v2(res, "99002")
  expect_equal(c2$valeur, 2); expect_equal(c2$statut, "measured")
  # Cellule K (NA + drapeau) : suppressed, aucun nombre (règle stricte).
  ck <- cellule_economie_v2(res, "99004")
  expect_equal(ck$statut, "suppressed"); expect_true(is.na(ck$valeur))
  # NA sans K (commune absente de Flores) : not_available, pas suppressed.
  ca <- cellule_economie_v2(res, "99005")
  expect_equal(ca$statut, "not_available"); expect_true(is.na(ca$valeur))
  # L'agrégat suit la cause : k = 1 (un membre K) -> suppressed.
  expect_equal(cellule_economie_v2(res, "200000099")$statut, "suppressed")
  # Cible absente des agregats : dense not_available.
  expect_equal(cellule_economie_v2(res, "99003")$statut, "not_available")

  canon <- ronde_economie_v2(res, jeu_economie_v2_bords)$forme
  # Le jeu de sources se résout aussi sur les cellules vides (K et absente).
  expect_identical(jeu_resolu_economie_v2(canon, 1L, "99004")$source_id,
                   "flores_a88")
  expect_identical(jeu_resolu_economie_v2(canon, 1L, "99003")$source_id,
                   "flores_a88")
})

test_that("chomage : numérateur nul mesuré, NA et dénominateur nul not_available (aucun plancher)", {
  res <- ressource_chomage(agregats_economie_v2_bords(), jeu_economie_v2_bords,
                           vintages_economie_v2)
  c0 <- cellule_economie_v2(res, "99001")
  expect_equal(c0$numerateur, 0); expect_equal(c0$denominateur, 10)
  expect_equal(c0$statut, "measured") # zéro chômage observé, pas une absence
  for (code in c("99002", "99004", "99005", "99003", "200000099")) {
    cell <- cellule_economie_v2(res, code)
    expect_equal(cell$statut, "not_available", info = code)
    expect_true(is.na(cell$numerateur), info = code)
    expect_true(is.na(cell$denominateur), info = code)
  }
})

test_that("eco : plancher communal strict (0 < n < 5 supprimé), agrégats mesurés dès que n > 0 (Q-E1/D1)", {
  res <- ressource_eco_activites(agregats_economie_v2_bords(),
                                 jeu_economie_v2_bords, vintages_economie_v2)
  c0 <- cellule_economie_v2(res, "99001")
  expect_equal(c0$numerateur, 0); expect_equal(c0$denominateur, 12)
  expect_equal(c0$statut, "measured") # numérateur nul mesuré
  # 0 < n = 4 < 5 en commune : suppressed SANS nombres (le dénominateur est
  # lui-même le petit nombre protégé).
  c4 <- cellule_economie_v2(res, "99002")
  expect_equal(c4$statut, "suppressed")
  expect_true(is.na(c4$numerateur)); expect_true(is.na(c4$denominateur))
  # n = 5 exactement : mesuré (le seuil est n ≥ 5, borne incluse).
  c5 <- cellule_economie_v2(res, "99004")
  expect_equal(c5$numerateur, 2); expect_equal(c5$denominateur, 5)
  expect_equal(c5$statut, "measured")
  # n = 0 : not_available (pas suppressed — il n'y a rien à protéger).
  expect_equal(cellule_economie_v2(res, "99005")$statut, "not_available")
  expect_equal(cellule_economie_v2(res, "99003")$statut, "not_available")
  # D1 épinglé : l'EPCI publie la somme INCLUANT la commune supprimée
  # (1/4 de 99002) — (0+1+2+0)/(12+4+5+0) = 3/21, mesuré sans plancher.
  ex <- cellule_economie_v2(res, "200000099")
  expect_equal(ex$numerateur, 3); expect_equal(ex$denominateur, 21)
  expect_equal(ex$statut, "measured")

  canon <- ronde_economie_v2(res, jeu_economie_v2_bords)$forme
  expect_identical(jeu_resolu_economie_v2(canon, 1L, "99002")$source_id,
                   "sirene_snapshot")
})

test_that("structure : plancher sur le total MAPPÉ, D6 (les deux dénominateurs diffèrent)", {
  res <- ressource_structure_etablissements(agregats_economie_v2_bords(),
                                            jeu_economie_v2_bords,
                                            vintages_economie_v2)
  # 99001 : total mappé 10 mesuré, AZ nul mesuré, C2 nul mesuré.
  expect_equal(cellule_economie_v2(res, "99001", "activite", "AZ")$numerateur, 0)
  expect_equal(cellule_economie_v2(res, "99001", "activite", "AZ")$statut,
               "measured")
  expect_equal(cellule_economie_v2(res, "99001", "activite", "GZ")$numerateur, 10)
  expect_equal(cellule_economie_v2(res, "99001", "activite", "C2")$statut,
               "measured")
  # Total mappé 4 < 5 en commune : supprimé sur les 17 clés, sans nombres.
  bloc <- res$cellules[res$cellules$cible == "99002", ]
  expect_true(all(bloc$statut == "suppressed"))
  expect_true(all(is.na(bloc$numerateur)))
  # Total mappé 5 : mesuré (borne incluse). Total 0 : not_available.
  expect_equal(cellule_economie_v2(res, "99004", "activite", "AZ")$statut,
               "measured")
  bloc5 <- res$cellules[res$cellules$cible == "99005", ]
  expect_true(all(bloc5$statut == "not_available"))
  bloc_abs <- res$cellules[res$cellules$cible == "99003", ]
  expect_true(all(bloc_abs$statut == "not_available"))
  # L'agrégat inclut les comptes de la commune supprimée (AZ 0+4+5+0 = 9
  # sur 19) et se mesure dès que le total mappé > 0.
  ex <- cellule_economie_v2(res, "200000099", "activite", "AZ")
  expect_equal(ex$numerateur, 9); expect_equal(ex$denominateur, 19)
  expect_equal(ex$statut, "measured")

  # D6 : même ligne d'agregats, deux dénominateurs distincts — l'éco compte
  # les non-mappés (12), la structure non (10). Jamais aliasés.
  res_eco <- ressource_eco_activites(agregats_economie_v2_bords(),
                                     jeu_economie_v2_bords,
                                     vintages_economie_v2)
  expect_equal(cellule_economie_v2(res_eco, "99001")$denominateur, 12)
  expect_equal(cellule_economie_v2(res, "99001", "activite", "AZ")$denominateur, 10)
  expect_equal(cellule_economie_v2(res_eco, "200000099")$denominateur, 21)
  expect_equal(cellule_economie_v2(res, "200000099", "activite", "AZ")$denominateur, 19)
})

test_that("codes doublés ou hors jeu et colonnes manquantes : refus bruyant", {
  fx <- agregats_economie_v2_main()
  agregats_dbl <- rbind(fx, fx[fx$code == "22001", ])
  expect_error(ressource_effectifs_salaries(agregats_dbl, jeu_economie_v2,
                                            vintages_economie_v2), "22001")
  expect_error(ressource_structure_etablissements(agregats_dbl, jeu_economie_v2,
                                                  vintages_economie_v2), "22001")
  ligne_extra <- fx[1L, ]
  ligne_extra$code <- "99999"
  agregats_extra <- rbind(fx, ligne_extra)
  expect_error(ressource_chomage(agregats_extra, jeu_economie_v2,
                                 vintages_economie_v2), "99999")
  expect_error(ressource_eco_activites(agregats_extra, jeu_economie_v2,
                                       vintages_economie_v2), "99999")

  sans_colonne <- fx
  sans_colonne$population_active <- NULL
  expect_error(ressource_chomage(sans_colonne, jeu_economie_v2,
                                 vintages_economie_v2), "population_active")
  sans_k <- fx
  sans_k$effectifs_salaries_k_contamine <- NULL
  expect_error(ressource_effectifs_salaries(sans_k, jeu_economie_v2,
                                            vintages_economie_v2),
               "effectifs_salaries_k_contamine")
  sans_etab <- fx
  sans_etab$etab_AZ <- NULL
  expect_error(ressource_structure_etablissements(sans_etab, jeu_economie_v2,
                                                  vintages_economie_v2), "etab_AZ")

  # Un jeu sans types_cibles est un refus bruyant (dérivation #1407), jamais
  # un niveau deviné.
  jeu_sans_types <- jeu_economie_v2
  jeu_sans_types$types_cibles <- NULL
  expect_error(ressource_eco_activites(fx, jeu_sans_types, vintages_economie_v2),
               "types_cibles")
})

# --- `construire_agregats_economie` : la couche 1b pure -------------------------
# Les données layer-1 miniatures vivent dans helper-fixture-economie.R
# (`donnees_economie_v2_agregats`, UNE définition partagée avec les tests de
# graphe et le bloc tier-2 du PR2) : la base EPCI y est passée en ARGUMENT
# (jamais lue par chemin — Q-E6), et les cas couverts (D5/D6/D7, Q-E3) y
# sont énumérés une fois.

# S4 : le squelette canonique du fixture économie (épingle constante —
# les EPCIs du fixture sont monodépartementaux, la pluralité est la
# même qu'avec le poids historique).
squelette_economie_fixture <- squelette_canonique_depuis_base_test(
  base_epci_economie)

agregats_economie_v2_fixture <- local({
  cache <- NULL
  function() {
    if (!is.null(cache)) return(cache)
    cache <<- construire_agregats_economie(donnees_economie_v2_agregats(),
                                           base_epci_economie,
                                           squelette = squelette_economie_fixture)
    cache
  }
})

valeur_agregats_v2 <- function(agregats, code, colonne) {
  agregats[[colonne]][agregats$code == code]
}

test_that("construire_agregats_economie : les comptes bruts par territoire, aucun taux ni rang", {
  agregats <- agregats_economie_v2_fixture()

  # Le contrat large : identité + comptes bruts des 4 ressources, rien
  # d'autre — surtout ni taux ni part ni rang (les v1 agreger_* jetaient les
  # comptes après le ratio ; ici seuls les comptes survivent).
  expect_named(agregats,
               c("code", "type", "epci", "departement",
                 "effectifs_salaries", "effectifs_salaries_k_contamine",
                 "chomeurs", "population_active", "n_eco", "n_etablissements",
                 paste0("etab_", names(VOCABULAIRE_NA17_OFFICIEL)),
                 "etab_total_mappe"))
  expect_false(any(c("taux_chomage", "part_economie_verte", "actifs_occupes",
                     "ratio", "lq", "workplace", "resident") %in% names(agregats)))
  expect_false(any(grepl("rang", names(agregats))))

  # 9 territoires : 4 communes + 2 EPCI + 2 départements + la région, en
  # blocs de type puis code.
  expect_identical(agregats$code,
                   c("22001", "22002", "29001", "29002", "200000001",
                     "200000002", "22", "29", "53"))
  expect_identical(agregats$type, jeu_economie_v2$types_cibles)
  expect_equal(valeur_agregats_v2(agregats, "22001", "epci"), "200000001")
  expect_equal(valeur_agregats_v2(agregats, "22001", "departement"), "22")
  expect_equal(valeur_agregats_v2(agregats, "29001", "departement"), "29")
  # Identité du squelette CANONIQUE (revue #1413 S1, S4 pour la source) :
  # la ligne EPCI porte epci = NA (la colonne epci ne concerne que les
  # communes) et son département de pluralité — ici chaque EPCI est
  # mono-départemental, donc 22 / 29 sans ambiguïté.
  expect_true(is.na(valeur_agregats_v2(agregats, "200000001", "epci")))
  expect_equal(valeur_agregats_v2(agregats, "200000001", "departement"), "22")
  expect_equal(valeur_agregats_v2(agregats, "200000002", "departement"), "29")
  expect_equal(valeur_agregats_v2(agregats, "22", "departement"), "22")
  expect_true(is.na(valeur_agregats_v2(agregats, "22", "epci")))
  expect_true(is.na(valeur_agregats_v2(agregats, "53", "epci")))
  expect_true(is.na(valeur_agregats_v2(agregats, "53", "departement")))

  # Effectifs : 22001 = 1 + 1 = 2 (le _T = 999 et la mesure etablissements
  # = 50 sont hors somme — même mécanisme que le fixture dortoir (le _T et
  # la mesure etablissements exclus de la somme), aux valeurs du §7.1(b) :
  # 22001 effectifs 2) ; 29001 = 15.
  expect_equal(valeur_agregats_v2(agregats, "22001", "effectifs_salaries"), 2)
  expect_equal(valeur_agregats_v2(agregats, "29001", "effectifs_salaries"), 15)
  # 22002 absente de Flores : NA avec drapeau K nul — jamais un 0 deviné.
  expect_true(is.na(valeur_agregats_v2(agregats, "22002", "effectifs_salaries")))
  expect_equal(valeur_agregats_v2(agregats, "22002",
                                  "effectifs_salaries_k_contamine"), 0)
  # 29002 : la cellule K rend la somme NA et lève le drapeau.
  expect_true(is.na(valeur_agregats_v2(agregats, "29002", "effectifs_salaries")))
  expect_equal(valeur_agregats_v2(agregats, "29002",
                                  "effectifs_salaries_k_contamine"), 1)
  # Q-E3/D2 : un membre manquant empoisonne ses agrégats — jamais de somme
  # partielle. EPCI X (22002 absente) : NA, drapeau 0. EPCI Y (29002 en K) :
  # NA, drapeau 1. La région hérite des deux causes : NA, drapeau propagé.
  expect_true(is.na(valeur_agregats_v2(agregats, "200000001",
                                       "effectifs_salaries")))
  expect_equal(valeur_agregats_v2(agregats, "200000001",
                                  "effectifs_salaries_k_contamine"), 0)
  expect_true(is.na(valeur_agregats_v2(agregats, "200000002",
                                       "effectifs_salaries")))
  expect_equal(valeur_agregats_v2(agregats, "200000002",
                                  "effectifs_salaries_k_contamine"), 1)
  expect_equal(valeur_agregats_v2(agregats, "53",
                                  "effectifs_salaries_k_contamine"), 1)

  # Chômage : les comptes publiés, actifs_occupes jamais porté (D7).
  expect_equal(valeur_agregats_v2(agregats, "22001", "chomeurs"), 2)
  expect_equal(valeur_agregats_v2(agregats, "22001", "population_active"), 10)
  expect_equal(valeur_agregats_v2(agregats, "29001", "population_active"), 11)
  expect_equal(valeur_agregats_v2(agregats, "200000001", "chomeurs"), 3)
  expect_equal(valeur_agregats_v2(agregats, "200000001", "population_active"), 20)
  # 29002 absente du RP chômage : NA, et EPCI Y / région NA (Q-E3).
  expect_true(is.na(valeur_agregats_v2(agregats, "29002", "chomeurs")))
  expect_true(is.na(valeur_agregats_v2(agregats, "200000002", "chomeurs")))
  expect_true(is.na(valeur_agregats_v2(agregats, "53", "population_active")))

  # Éco : 22001 = 4/10 (le 00.00Z est au dénominateur, jamais au
  # numérateur — même mécanisme que le fixture green 22006 (4 verts + 1
  # inconnue), miniature ici à 10 établissements : 4 verts, 5 GZ, 1
  # inconnue) ; 22002 = 1/4 ; 29002 absente
  # de SIRENE = 0/0 (zéro observé : le snapshot ne porte que des cellules).
  expect_equal(valeur_agregats_v2(agregats, "22001", "n_eco"), 4)
  expect_equal(valeur_agregats_v2(agregats, "22001", "n_etablissements"), 10)
  expect_equal(valeur_agregats_v2(agregats, "22002", "n_etablissements"), 4)
  expect_equal(valeur_agregats_v2(agregats, "29002", "n_eco"), 0)
  expect_equal(valeur_agregats_v2(agregats, "29002", "n_etablissements"), 0)
  expect_equal(valeur_agregats_v2(agregats, "200000001", "n_eco"), 5)
  expect_equal(valeur_agregats_v2(agregats, "200000001", "n_etablissements"), 14)
  expect_equal(valeur_agregats_v2(agregats, "53", "n_etablissements"), 24)

  # Structure (D6) : 22001 total MAPPÉ = 9 (le 00.00Z est exclu), distinct
  # du dénominateur éco 10 ; 37.00Z -> DE (4), 47.11A -> GZ (5), AZ = 0.
  expect_equal(valeur_agregats_v2(agregats, "22001", "etab_DE"), 4)
  expect_equal(valeur_agregats_v2(agregats, "22001", "etab_GZ"), 5)
  expect_equal(valeur_agregats_v2(agregats, "22001", "etab_AZ"), 0)
  expect_equal(valeur_agregats_v2(agregats, "22001", "etab_total_mappe"), 9)
  expect_equal(valeur_agregats_v2(agregats, "22002", "etab_total_mappe"), 4)
  expect_equal(valeur_agregats_v2(agregats, "29002", "etab_total_mappe"), 0)
  expect_equal(valeur_agregats_v2(agregats, "200000001", "etab_total_mappe"), 13)
  expect_equal(valeur_agregats_v2(agregats, "53", "etab_DE"), 15)
  expect_equal(valeur_agregats_v2(agregats, "53", "etab_total_mappe"), 23)
  # Σ des 17 colonnes = le total mappé, partout.
  totaux <- rowSums(agregats[, paste0("etab_",
                                      names(VOCABULAIRE_NA17_OFFICIEL))])
  expect_equal(unname(totaux), agregats$etab_total_mappe)
})

test_that("les builders consomment les agregats bout-en-bout : chaque bord porté par la couche 1b", {
  agregats <- agregats_economie_v2_fixture()
  jeu <- list(ordre_cibles = agregats$code, types_cibles = agregats$type,
              reference_version = "test-v1")

  eff <- ressource_effectifs_salaries(agregats, jeu, vintages_economie_v2)
  expect_equal(cellule_economie_v2(eff, "22001")$valeur, 2) # sous le plancher dortoir, mesuré
  expect_equal(cellule_economie_v2(eff, "22001")$statut, "measured")
  expect_equal(cellule_economie_v2(eff, "22002")$statut, "not_available")
  expect_equal(cellule_economie_v2(eff, "29002")$statut, "suppressed")
  expect_equal(cellule_economie_v2(eff, "200000001")$statut, "not_available")
  expect_equal(cellule_economie_v2(eff, "200000002")$statut, "suppressed")
  # Région : deux causes (absente + K) — le K l'emporte (suppressed).
  expect_equal(cellule_economie_v2(eff, "53")$statut, "suppressed")
  expect_equal(cellule_economie_v2(eff, "22")$statut, "not_available")
  expect_equal(cellule_economie_v2(eff, "29")$statut, "suppressed")

  cho <- ressource_chomage(agregats, jeu, vintages_economie_v2)
  x <- cellule_economie_v2(cho, "200000001")
  expect_equal(x$numerateur, 3); expect_equal(x$denominateur, 20)
  # D7 : le dénominateur de 29001 est la ligne publiée 1T2 (11), jamais
  # actifs_occupés + chômeurs (10).
  expect_equal(cellule_economie_v2(cho, "29001")$denominateur, 11)
  expect_equal(cellule_economie_v2(cho, "200000002")$statut, "not_available")

  eco <- ressource_eco_activites(agregats, jeu, vintages_economie_v2)
  expect_equal(cellule_economie_v2(eco, "22001")$numerateur, 4)
  expect_equal(cellule_economie_v2(eco, "22001")$denominateur, 10)
  # 22002 : 4 établissements < plancher -> suppressed en commune…
  expect_equal(cellule_economie_v2(eco, "22002")$statut, "suppressed")
  # …mais ses comptes (1/4) vivent dans l'EPCI mesuré (D1 bout-en-bout).
  ex <- cellule_economie_v2(eco, "200000001")
  expect_equal(ex$numerateur, 5); expect_equal(ex$denominateur, 14)
  expect_equal(ex$statut, "measured")
  expect_equal(cellule_economie_v2(eco, "29002")$statut, "not_available")
  expect_equal(cellule_economie_v2(eco, "53")$denominateur, 24)

  str <- ressource_structure_etablissements(agregats, jeu, vintages_economie_v2)
  expect_equal(cellule_economie_v2(str, "22001", "activite", "DE")$numerateur, 4)
  expect_equal(cellule_economie_v2(str, "22001", "activite", "DE")$denominateur, 9)
  expect_equal(cellule_economie_v2(str, "22001", "activite", "AZ")$statut,
               "measured") # 0 mesuré sur total 9
  bloc <- str$cellules[str$cellules$cible == "22002", ]
  expect_true(all(bloc$statut == "suppressed")) # total mappé 4 < plancher
  bloc <- str$cellules[str$cellules$cible == "29002", ]
  expect_true(all(bloc$statut == "not_available")) # total mappé 0
  expect_equal(cellule_economie_v2(str, "200000001", "activite", "DE")$numerateur, 5)
  expect_equal(cellule_economie_v2(str, "200000001", "activite", "DE")$denominateur, 13)

  # Un aller-retour écrivain par-dessus la couche 1b complète.
  ronde_economie_v2(eco, jeu)
})

test_that("construire_agregats_economie : count-all EGSS (une classe partielle compte entière)", {
  # Port du fixture green 22005 : 5 établissements dans la classe partielle
  # 28.30 (drapeau v) -> n_eco = 5, jamais une fraction.
  donnees <- donnees_economie_v2_agregats()
  donnees$sirene_snapshot <- tibble::tibble(
    commune = "22001", activity_code = "28.30Z",
    activity_label = "Machines agricoles", value = 5L)
  donnees$flores_a88 <- donnees$flores_a88[donnees$flores_a88$commune == "22001", ]
  donnees$rp_chomage <- donnees$rp_chomage[donnees$rp_chomage$commune == "22001", ]
  agregats <- construire_agregats_economie(
    donnees, base_epci_economie, squelette = squelette_economie_fixture)
  expect_equal(valeur_agregats_v2(agregats, "22001", "n_eco"), 5)
  expect_equal(valeur_agregats_v2(agregats, "22001", "n_etablissements"), 5)
})

test_that("commune aux seuls établissements non mappés : éco mesurée 0/6, structure sans total mappé (D6)", {
  # 6 établissements 00.00Z seuls : l'éco les compte au dénominateur (0 au
  # numérateur, mesuré au-delà du plancher) ; la structure n'a AUCUN
  # établissement mappé (table mappée vide) — total 0, donc
  # not_available partout, jamais un dénominateur 6 emprunté à l'éco.
  donnees <- donnees_economie_v2_agregats()
  donnees$sirene_snapshot <- tibble::tibble(
    commune = "22001", activity_code = "00.00Z",
    activity_label = "Activité inconnue", value = 6L)
  donnees$flores_a88 <- donnees$flores_a88[donnees$flores_a88$commune == "22001", ]
  donnees$rp_chomage <- donnees$rp_chomage[donnees$rp_chomage$commune == "22001", ]
  agregats <- construire_agregats_economie(
    donnees, base_epci_economie, squelette = squelette_economie_fixture)
  expect_equal(valeur_agregats_v2(agregats, "22001", "n_eco"), 0)
  expect_equal(valeur_agregats_v2(agregats, "22001", "n_etablissements"), 6)
  expect_equal(valeur_agregats_v2(agregats, "22001", "etab_total_mappe"), 0)

  jeu <- list(ordre_cibles = agregats$code, types_cibles = agregats$type,
              reference_version = "test-v1")
  eco <- ressource_eco_activites(agregats, jeu, vintages_economie_v2)
  expect_equal(cellule_economie_v2(eco, "22001")$numerateur, 0)
  expect_equal(cellule_economie_v2(eco, "22001")$denominateur, 6)
  expect_equal(cellule_economie_v2(eco, "22001")$statut, "measured")
  str <- ressource_structure_etablissements(agregats, jeu, vintages_economie_v2)
  bloc <- str$cellules[str$cellules$cible == "22001", ]
  expect_true(all(bloc$statut == "not_available"))
})

test_that("construire_agregats_economie : refus bruyants (données manquantes, hors base, K muet)", {
  donnees <- donnees_economie_v2_agregats()
  sans_rp <- donnees[names(donnees) != "rp_chomage"]
  expect_error(construire_agregats_economie(
    sans_rp, base_epci_economie, squelette = squelette_economie_fixture),
    "rp_chomage")
  # Sans la colonne de statut d'observation, un K serait invisible : refus
  # nommant la colonne, jamais une absence devinée.
  sans_statut <- donnees
  sans_statut$flores_a88$statut_observation <- NULL
  expect_error(construire_agregats_economie(
    sans_statut, base_epci_economie, squelette = squelette_economie_fixture),
    "statut_observation")
  # Une commune de source hors de la base passée en argument : refus
  # nommant le code (les reshapes joignent déjà la base — un code hors base
  # est une rupture de contrat, jamais un agrégat fantôme).
  hors_base <- donnees
  hors_base$sirene_snapshot <- dplyr::bind_rows(
    hors_base$sirene_snapshot,
    tibble::tibble(commune = "99999", activity_code = "37.00Z",
                   activity_label = "Fantôme", value = 1L))
  expect_error(construire_agregats_economie(
    hors_base, base_epci_economie, squelette = squelette_economie_fixture),
    "99999")
  # La base vient de l'ARGUMENT (Q-E6) : la signature la nomme, le fixture
  # ci-dessus (base synthétique en argument, liste de 3 tables sans
  # rp_emploi ni flores_a38 — découplage D5) produit les codes de cette
  # base — aucun chemin de fichier n'est lu dans la fonction.
  expect_true("base_epci" %in% names(formals(construire_agregats_economie)))
  # S4 : le squelette canonique est aussi un argument (jamais dérivé ici)
  expect_true("squelette" %in% names(formals(construire_agregats_economie)))
})

# --- Revue #1413 : complétion sans NA→0, identité du squelette partagé,
# prédicat de part partagé avec plancher optionnel. -----------------------------

test_that("completer_communes_agregats_economie : absente remplie, présente garde son NA (Q-E3)", {
  base <- tibble::tibble(CODGEO = c("22001", "22002", "29001"))
  # 22001 PRÉSENTE avec des comptes NA (snapshot corrompu) : son NA doit
  # survivre — il empoisonnera ses agrégats au decliner, jamais transformé
  # en 0 (une somme partielle déguisée). 22002 présente normale gardée.
  # 29001 ABSENTE de la table : le remplissage 0 s'applique (zéro SIRENE).
  table <- tibble::tibble(commune = c("22001", "22002"),
                          n_eco = c(NA_real_, 4),
                          n_etablissements = c(NA_real_, 4))
  complete <- completer_communes_agregats_economie(
    table, base, remplissage = list(n_eco = 0, n_etablissements = 0))
  expect_identical(complete$commune, c("22001", "22002", "29001"))
  expect_true(is.na(complete$n_eco[complete$commune == "22001"]))
  expect_true(is.na(complete$n_etablissements[complete$commune == "22001"]))
  expect_equal(complete$n_eco[complete$commune == "22002"], 4)
  expect_equal(complete$n_eco[complete$commune == "29001"], 0)
  expect_equal(complete$n_etablissements[complete$commune == "29001"], 0)
  # Sans remplissage nommé (chômage, effectifs) : NA des deux côtés —
  # présente NA et absente restent toutes deux inconnues.
  complete_na <- completer_communes_agregats_economie(table, base)
  expect_true(is.na(complete_na$n_eco[complete_na$commune == "22001"]))
  expect_true(is.na(complete_na$n_eco[complete_na$commune == "29001"]))
  # Hors base : refus nommant le code (rappel direct du mécanisme).
  hors <- rbind(table, tibble::tibble(commune = "99999", n_eco = 1,
                                      n_etablissements = 1))
  expect_error(completer_communes_agregats_economie(hors, base), "99999")
})

test_that("statut_part : plancher optionnel en commune seulement, défaut inchangé pour les autres thèmes", {
  # Sans seuil : le comportement historique habitat/démographie — un
  # dénominateur 4 est mesuré, un numérateur nul est mesuré, NA = absent.
  sans <- statut_part(c(1, 0, NA_real_), c(4, 10, 10))
  expect_identical(sans$statut, c("measured", "measured", "not_available"))
  expect_equal(sans$numerateur, c(1, 0, NA_real_))
  # Avec seuil = 5 en commune : 0 < n < 5 supprimé sans nombres, n = 5
  # mesuré, et hors commune (agrégat) aucun plancher — un dénominateur 3
  # y reste mesuré (les comptes des communes supprimées y sont inclus).
  avec <- statut_part(c(1, 2, 2), c(4, 5, 3), seuil = 5,
                      en_commune = c(TRUE, TRUE, FALSE))
  expect_identical(avec$statut, c("suppressed", "measured", "measured"))
  expect_true(is.na(avec$numerateur[1L]))
  expect_true(is.na(avec$denominateur[1L]))
  expect_equal(avec$numerateur[3L], 2)
  expect_equal(avec$denominateur[3L], 3)
  # Seuil sans le vecteur de communes (ou l'inverse) : refus bruyant.
  expect_error(statut_part(1, 4, seuil = 5), "en_commune")
  expect_error(statut_part(1, 4, en_commune = TRUE), "en_commune")
})

test_that("identité : l'EPCI transdépartemental prend le département de pluralité du squelette canonique fourni (S4)", {
  # Deux communes de départements différents dans le même EPCI : 3
  # établissements en 22, 10 en 29 — mais l'épingle canonique du
  # squelette fourni penche pour le 22 (100 contre 10) : l'identité de
  # l'EPCI suit le squelette canonique (issue #1424 S4, Q5 option A),
  # jamais le poids économie `n_etablissements`.
  base_cross <- tibble::tibble(
    CODGEO = c("22001", "29001"), LIBGEO = c("Commune A1", "Commune B"),
    EPCI = "200000099", LIBEPCI = "EPCI transdépartemental",
    DEP = c("22", "29"), REG = "53")
  donnees <- list(
    sirene_snapshot = tibble::tibble(
      commune = c("22001", "29001"),
      activity_code = "37.00Z",
      activity_label = "Assainissement",
      value = c(3L, 10L)),
    flores_a88 = tibble::tibble(
      commune = c("22001", "29001"), activity_code = "01",
      measure = "effectifs_salaries", value = 1,
      statut_observation = "A"),
    rp_chomage = tibble::tibble(
      commune = rep(c("22001", "29001"), each = 3),
      departement = rep(c("22", "29"), each = 3),
      measure = rep(c("chomeurs", "actifs_occupes", "population_active"), 2),
      value = rep(c(1, 9, 10), 2))
  )
  squelette_cross <- squelette_canonique_depuis_base_test(
    base_cross, poids = c(100, 10))
  agregats <- construire_agregats_economie(
    donnees, base_cross, squelette = squelette_cross)
  expect_equal(valeur_agregats_v2(agregats, "200000099", "departement"), "22")
  expect_true(is.na(valeur_agregats_v2(agregats, "200000099", "epci")))
  expect_equal(valeur_agregats_v2(agregats, "200000099", "type"), "epci")
  expect_equal(valeur_agregats_v2(agregats, "200000099", "n_etablissements"), 13)
})

test_that("decliner_aux_niveaux : une commune sans EPCI (île) n'entre dans aucun EPCI, mais reste en département/région (#1360 PR3)", {
  # Le fait survit de test-analytics-economie-territoires.R (porté ici sous
  # la mécanique partagée que construire_agregats_economie consomme) : les
  # versions valeur (`agreger_*_territoires`) et histoire de ce fichier sont
  # supprimées avec la chaîne v1 ; le decliner, lui, reste la seule
  # agrégation par niveau des comptes v2.
  base_ile <- tibble::tibble(
    CODGEO = c("22016", "22001"), LIBGEO = c("Île-de-Bréhat", "Commune A1"),
    EPCI = c(NA_character_, "200000001"), LIBEPCI = c(NA_character_, "EPCI X"),
    DEP = c("22", "22"), REG = "53")
  table <- tibble::tibble(commune = c("22016", "22001"), n = c(10, 5))
  decline <- decliner_aux_niveaux(table, base_ile, "n")
  valeur <- function(code) decline$n[decline$code == code]
  # commune île telle quelle ; l'EPCI X ne somme que 22001 (jamais l'île)
  expect_equal(valeur("22016"), 10)
  expect_equal(valeur("200000001"), 5)
  # département et région incluent l'île
  expect_equal(valeur("22"), 15)
  expect_equal(valeur("53"), 15)
})
