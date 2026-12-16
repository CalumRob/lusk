# Ressources ENAF + artificialisation en Forme commune (#1362 PR1,
# ADR-0053/ADR-0054 ; scindées par contenu en #1424 S7 P5) :
# les définitions par ressource (pipeline/R/ressources_enaf.R et
# pipeline/R/ressources_artificialisation.R) sur le
# fixture territorial OCS-GE commité, sans base et sans graphe (le câblage
# _targets.R est PR2, la preuve données réelles suit PR2). Les nombres
# attendus sont ceux déjà épinglés par les tests v1 (même fixture —
# test-contract-payload-milieux.R, test-rangs-milieux.R,
# test-territoire-ocsge.R) : les assertions migrent sans affaiblissement —
# numérateur ET dénominateur séparément, plus le Statut de Cellule et le
# jeu de sources de chaque cellule. Depuis #1362 (finding M2 corrigé), le
# cache du fixture dépose les patchs correctifs M2 comme le run réel :
# 22002 M2 vaut 300, 56001 M2 vaut 600 (les valeurs v1 non corrigées
# 400/800 ne sont plus celles du fixture).
# Décisions (#1362, commentaire owner/orchestrateur 2026-12-11 — elles
# priment sur la note de design là où elles diffèrent) : 3 ressources sur
# `tous_territoires` ; `artif_par_habitant` composable, axe `etat` M2/M3,
# jeux par îlot incluant le patch M2 là où appliqué, dérivation repool
# grain ocsge_polygons à tous les niveaux ; `conso_enaf_annuel` valeur ha,
# axe `annee` sur les années présentes (générique, finding M9) ;
# `part_surface_consoenaf` composable %, numérateur naf21art25 verbatim,
# dénominateur surfcom2025 m² -> ha dans le builder (finding M11).

# --- Le jeu de test : agregats du fixture territorial (le VRAI builder
# bout-en-bout) + référence mini publiée en fichier via le seam partagé
# `reference_v2_minimale_test` (helper-reference-canonique.R). -------------
enaf_artif_v2_fixture <- local({
  cache <- NULL
  function() {
    if (!is.null(cache)) return(cache)
    # Même composition que le graphe (#1424 S7 P5) : les trois bruts sur le
    # fixture territorial complet (base EPCI mockée commune aux deux bruts
    # à identité), UN squelette canonique partagé (S4 : épingle = conso
    # coalescée — le squelette historique du thème, octet pour octet), puis
    # chaque agrégat sur SON brut + le bracket partagé.
    cache_territoire <- cache_enaf_artificialisation()
    local_mocked_bindings(lire_epci = function(chemin) base_epci_enaf_artificialisation,
                          .package = "lusk")
    brut_conso <- construire_brut_consoenaf(
      cache = cache_territoire, sortie = tempfile(fileext = ".rds"))
    brut_etats <- construire_brut_etats_ocsge(
      cache = cache_territoire, sortie = tempfile(fileext = ".rds"),
      fichier_communes_limites =
        file.path(cache_territoire, "communes_limites.geojson"),
      manifest_ocsge = manifest_ocsge_attendu())
    bracket <- construire_brut_population_bracket(
      cache = cache_territoire, sortie = tempfile(fileext = ".rds"))
    squelette <- squelette_canonique_depuis_communes_test(
      brut_conso, dplyr::coalesce(brut_conso$naf11art25, 0))
    recu_ref <- reference_v2_minimale_test(
      construire_agregats_artificialisation(brut_etats, bracket, squelette),
      repertoire = tempfile("ref-enaf-artif-"))
    cache <<- list(
      agregats_enaf = construire_agregats_enaf(brut_conso, bracket, squelette),
      agregats_artificialisation = construire_agregats_artificialisation(
        brut_etats, bracket, squelette),
      jeu = lire_reference_v2_jeu(recu_ref$chemin),
      vintages_enaf = vintages_depuis_manifest(
        sources_pour(registre_agregats()[["enaf"]]$sources)),
      vintages_artificialisation = vintages_depuis_manifest(
        sources_pour(registre_agregats()[["artificialisation"]]$sources))
    )
    cache
  }
})

# Le routage ressource -> (agrégat, vintages) dérivé du REGISTRE (#1424 S7
# P5, leçon revue #1441 S3) : jamais une route par défaut silencieuse — un
# id ou un agrégat inconnu arrête bruyamment.
objet_enaf_artif_v2 <- function(fx, id) {
  registre <- registre_ressources()
  rang <- match(id, vapply(registre, function(e) e$id, character(1)))
  if (is.na(rang)) {
    stop("routage inconnu pour la ressource ", id, call. = FALSE)
  }
  agregat <- registre[[rang]]$agregat
  if (identical(agregat, "agregats_enaf")) {
    list(agregats = fx$agregats_enaf, vintages = fx$vintages_enaf)
  } else if (identical(agregat, "agregats_artificialisation")) {
    list(agregats = fx$agregats_artificialisation,
         vintages = fx$vintages_artificialisation)
  } else {
    stop("routage inconnu pour l'agregat ", agregat, call. = FALSE)
  }
}

cellule_enaf_artif_v2 <- function(res, cible, axe = NULL, cle = NULL) {
  cellules <- res$cellules
  sel <- cellules$cible == cible
  if (!is.null(axe)) sel <- sel & cellules[[axe]] == cle
  bloc <- cellules[sel, , drop = FALSE]
  expect_equal(nrow(bloc), 1L)
  bloc
}

ronde_enaf_artif_v2 <- function(res, jeu) {
  recu <- ecrire_forme_commune(res$cellules, res$descripteur,
                               jeu$ordre_cibles,
                               repertoire = tempfile("formes-milieux-"),
                               types_cibles = jeu$types_cibles)
  expect_identical(lire_forme_commune(recu$chemin, jeu$ordre_cibles,
                                      jeu$types_cibles),
                   recu$forme)
  recu
}

# Le jeu de sources résolu d'une cellule de la forme canonique relue.
jeu_resolu_enaf_artif_v2 <- function(canon, ligne, cible) {
  j <- match(cible, canon$ordre_cibles)
  idx <- canon$source_set_indexes[ligne, j]
  canon$descripteur$sources[canon$descripteur$source_sets[[idx]], ,
                            drop = FALSE]
}

# Le jeu de sources résolu depuis le descripteur du builder (sans écrire).
resolu_enaf_artif_v2 <- function(res, cible, axe = NULL, cle = NULL) {
  lignes <- res$cellules[res$cellules$cible == cible, ]
  if (!is.null(axe)) lignes <- lignes[lignes[[axe]] == cle, ]
  idx <- res$descripteur$source_sets[[lignes$jeu[1]]]
  res$descripteur$sources$source_id[idx]
}

jeu_enaf_artif_v2 <- function(codes, types) {
  list(ordre_cibles = codes, types_cibles = types,
       reference_version = "test-v1")
}

builders_enaf_artif_v2 <- list(
  artif_par_habitant = ressource_artif_par_habitant,
  conso_enaf_annuel = ressource_conso_enaf_annuel,
  part_surface_consoenaf = ressource_part_surface_consoenaf
)

# Le builder d'une ressource sur SON agrégat et SES vintages du fixture
# (routage registre ci-dessus, arrêt bruyant sur id inconnu).
ressource_enaf_artif_v2 <- function(id, fx, jeu, lignes = NULL) {
  objet <- objet_enaf_artif_v2(fx, id)
  agregats <- objet$agregats
  if (!is.null(lignes)) agregats <- agregats[lignes, ]
  builders_enaf_artif_v2[[id]](agregats, jeu, objet$vintages)
}

test_that("le registre déclare les 3 ressources dans l'ordre des décisions (#1362)", {
  expect_identical(ids_ressources_registre("artificialisation"),
                   "artif_par_habitant")
  expect_identical(ids_ressources_registre("enaf"),
                   c("conso_enaf_annuel", "part_surface_consoenaf"))
  expect_identical(c(ids_ressources_registre("artificialisation"),
                     ids_ressources_registre("enaf")),
                   c("artif_par_habitant", "conso_enaf_annuel",
                     "part_surface_consoenaf"))
  # Chaque id du registre a sa définition ressource_<id> : le graphe (PR2)
  # génère les cibles forme_<id> par symbole sur ce nom.
  for (id in c(ids_ressources_registre("artificialisation"),
               ids_ressources_registre("enaf"))) {
    fn <- paste0("ressource_", id)
    expect_true(exists(fn, envir = environment(), inherits = TRUE) &&
                  is.function(get(fn, envir = environment(), inherits = TRUE)),
                info = id)
  }
})

test_that("artif_par_habitant : stocks m² / populations du bracket, axe etat M2/M3 (ports contrat + territoire)", {
  fx <- enaf_artif_v2_fixture()
  res <- ressource_artif_par_habitant(fx$agregats_artificialisation, fx$jeu, fx$vintages_artificialisation)

  expect_identical(res$descripteur$resource_id, "artif_par_habitant")
  expect_identical(res$descripteur$unit, "m²/hab")
  expect_equal(utf8ToInt(res$descripteur$unit),
               c(109L, 178L, 47L, 104L, 97L, 98L))
  expect_true(res$descripteur$composable)
  expect_identical(res$descripteur$axes,
                   list(list(name = "etat", keys = c("M2", "M3"))))
  expect_named(res$cellules,
               c("cible", "type", "etat", "numerateur", "denominateur",
                 "statut", "jeu"))

  # Communes (ports directs de test-contract-payload-milieux.R, valeurs M2
  # corrigées par le patch depuis #1362) : numérateur m² ET dénominateur
  # population au bracket (RP 2017 pour M2, RP 2023 pour M3) épinglés
  # séparément.
  a1m2 <- cellule_enaf_artif_v2(res, "22001", "etat", "M2")
  expect_equal(a1m2$numerateur, 400); expect_equal(a1m2$denominateur, 2200)
  expect_equal(a1m2$statut, "measured")
  a1m3 <- cellule_enaf_artif_v2(res, "22001", "etat", "M3")
  expect_equal(a1m3$numerateur, 1200); expect_equal(a1m3$denominateur, 2400)
  d2 <- cellule_enaf_artif_v2(res, "22002", "etat", "M2")
  expect_equal(d2$numerateur, 300); expect_equal(d2$denominateur, 1200)
  expect_equal(cellule_enaf_artif_v2(res, "22002", "etat", "M3")$numerateur, 800)
  expect_equal(cellule_enaf_artif_v2(res, "22002", "etat", "M3")$denominateur, 1300)
  expect_equal(cellule_enaf_artif_v2(res, "29001", "etat", "M2")$numerateur, 800)
  expect_equal(cellule_enaf_artif_v2(res, "29001", "etat", "M2")$denominateur, 3100)
  expect_equal(cellule_enaf_artif_v2(res, "29001", "etat", "M3")$numerateur, 1200)
  expect_equal(cellule_enaf_artif_v2(res, "29001", "etat", "M3")$denominateur, 2950)
  # 29002 (port des intensités de test-rangs-milieux.R, #1362 PR3) :
  expect_equal(cellule_enaf_artif_v2(res, "29002", "etat", "M2")$numerateur, 800)
  expect_equal(cellule_enaf_artif_v2(res, "29002", "etat", "M2")$denominateur, 920)
  expect_equal(cellule_enaf_artif_v2(res, "29002", "etat", "M3")$numerateur, 800)
  expect_equal(cellule_enaf_artif_v2(res, "29002", "etat", "M3")$denominateur, 910)
  expect_equal(cellule_enaf_artif_v2(res, "29003", "etat", "M2")$numerateur, 500)
  expect_equal(cellule_enaf_artif_v2(res, "29003", "etat", "M2")$denominateur, 500)
  expect_equal(cellule_enaf_artif_v2(res, "29003", "etat", "M3")$numerateur, 700)
  expect_equal(cellule_enaf_artif_v2(res, "29003", "etat", "M3")$denominateur, 500)
  expect_equal(cellule_enaf_artif_v2(res, "35001", "etat", "M2")$numerateur, 400)
  expect_equal(cellule_enaf_artif_v2(res, "35001", "etat", "M2")$denominateur, 4800)
  expect_equal(cellule_enaf_artif_v2(res, "35001", "etat", "M3")$numerateur, 400)
  expect_equal(cellule_enaf_artif_v2(res, "35001", "etat", "M3")$denominateur, 5200)
  expect_equal(cellule_enaf_artif_v2(res, "56001", "etat", "M2")$numerateur, 600)
  expect_equal(cellule_enaf_artif_v2(res, "56001", "etat", "M2")$denominateur, 2900)
  expect_equal(cellule_enaf_artif_v2(res, "56001", "etat", "M3")$numerateur, 600)
  expect_equal(cellule_enaf_artif_v2(res, "56001", "etat", "M3")$denominateur, 3100)
  # Aucune cible administrative sans fait mesuré ; zonages (#1399) denses
  # not_available.
  admin_enaf_artif <- c("commune", "epci", "departement", "region")
  expect_true(all(res$cellules$statut[res$cellules$type %in% admin_enaf_artif] ==
                    "measured"))
  expect_true(all(res$cellules$statut[!res$cellules$type %in% admin_enaf_artif] ==
                    "not_available"))

  # Agrégats : les stocks somment, l'intensité se lit sur la population du
  # niveau — EPCI Z transfrontalier (35001 + 56001), région (7 communes).
  zm2 <- cellule_enaf_artif_v2(res, "200000003", "etat", "M2")
  expect_equal(zm2$numerateur, 1000); expect_equal(zm2$denominateur, 7700)
  zm3 <- cellule_enaf_artif_v2(res, "200000003", "etat", "M3")
  expect_equal(zm3$numerateur, 1000); expect_equal(zm3$denominateur, 8300)
  xm2 <- cellule_enaf_artif_v2(res, "200000001", "etat", "M2")
  expect_equal(xm2$numerateur, 700); expect_equal(xm2$denominateur, 3400)
  # EPCI Y / département 29 = 29001 + 29002 + 29003 (ports de
  # test-contract-payload-milieux.R sur le fixture 7 communes, #1362 PR3 —
  # le fixture payload à 5 communes donnait 1300/3600 et 1900/3450) :
  ym2 <- cellule_enaf_artif_v2(res, "200000002", "etat", "M2")
  expect_equal(ym2$numerateur, 2100); expect_equal(ym2$denominateur, 4520)
  ym3 <- cellule_enaf_artif_v2(res, "200000002", "etat", "M3")
  expect_equal(ym3$numerateur, 2700); expect_equal(ym3$denominateur, 4360)
  d29m2 <- cellule_enaf_artif_v2(res, "29", "etat", "M2")
  expect_equal(d29m2$numerateur, 2100); expect_equal(d29m2$denominateur, 4520)
  d29m3 <- cellule_enaf_artif_v2(res, "29", "etat", "M3")
  expect_equal(d29m3$numerateur, 2700); expect_equal(d29m3$denominateur, 4360)
  reg_m2 <- cellule_enaf_artif_v2(res, "53", "etat", "M2")
  expect_equal(reg_m2$numerateur, 3800); expect_equal(reg_m2$denominateur, 15620)
  reg_m3 <- cellule_enaf_artif_v2(res, "53", "etat", "M3")
  expect_equal(reg_m3$numerateur, 5700); expect_equal(reg_m3$denominateur, 16360)

  recu <- ronde_enaf_artif_v2(res, fx$jeu)
  expect_equal(recu$lignes, 2L)
  expect_equal(recu$elements, 2L * length(fx$jeu$ordre_cibles))
})

test_that("conso_enaf_annuel : série annuelle ha 2011-2024, NA propagé aux niveaux (ports contrat)", {
  fx <- enaf_artif_v2_fixture()
  res <- ressource_conso_enaf_annuel(fx$agregats_enaf, fx$jeu, fx$vintages_enaf)

  expect_identical(res$descripteur$resource_id, "conso_enaf_annuel")
  expect_identical(res$descripteur$unit, "ha")
  expect_false(res$descripteur$composable)
  # #1500 : des hectares consommés s'additionnent exactement sur une Cohorte.
  expect_identical(res$descripteur$combinaison, "somme")
  expect_identical(res$descripteur$axes,
                   list(list(name = "annee", keys = as.character(2011:2024))))
  expect_named(res$cellules, c("cible", "type", "annee", "valeur", "statut", "jeu"))
  expect_true(all(res$cellules$jeu == 1L))

  # 22001 : les 14 annuels vérifiés à la main (naf{AA}art{AA+1} / 10 000).
  attendues <- c(
    "2011" = 12, "2012" = 8, "2013" = 10, "2014" = 10, "2015" = 10,
    "2016" = 10, "2017" = 10, "2018" = 10, "2019" = 10, "2020" = 10,
    "2021" = 6, "2022" = 5, "2023" = 8, "2024" = 4.3202
  )
  for (an in names(attendues)) {
    cell <- cellule_enaf_artif_v2(res, "22001", "annee", an)
    expect_equal(cell$valeur, unname(attendues[[an]]), info = an)
    expect_equal(cell$statut, "measured", info = an)
  }
  # EPCI X 2021 = 22001 (6) + 22002 (2) ; 22002 2023 = 2 (20000 m²).
  expect_equal(cellule_enaf_artif_v2(res, "200000001", "annee", "2021")$valeur, 8)
  expect_equal(cellule_enaf_artif_v2(res, "22002", "annee", "2023")$valeur, 2)

  # 29003 : consommation vide au fichier — ses 14 annuels sont
  # not_available SANS valeur (jamais des 0 inventés), et ses niveaux
  # (EPCI Y, département 29, région) héritent du NA (M6/Q-E3 : aucune
  # somme partielle).
  for (code in c("29003", "200000002", "29", "53")) {
    bloc <- res$cellules[res$cellules$cible == code, ]
    expect_equal(nrow(bloc), 14L, info = code)
    expect_true(all(bloc$statut == "not_available"), info = code)
    expect_true(all(is.na(bloc$valeur)), info = code)
  }

  recu <- ronde_enaf_artif_v2(res, fx$jeu)
  expect_equal(recu$lignes, 14L)
})

test_that("part_surface_consoenaf : naf21art25 verbatim / surfcom2025 en ha (ports rangs, M11)", {
  fx <- enaf_artif_v2_fixture()
  res <- ressource_part_surface_consoenaf(fx$agregats_enaf, fx$jeu, fx$vintages_enaf)

  expect_identical(res$descripteur$resource_id, "part_surface_consoenaf")
  expect_identical(res$descripteur$unit, "%")
  expect_true(res$descripteur$composable)
  expect_length(res$descripteur$axes, 0L)
  expect_named(res$cellules,
               c("cible", "type", "numerateur", "denominateur", "statut", "jeu"))

  # 22001 : numérateur 233202 m² = 23,3202 ha (colonne publiée verbatim,
  # déjà convertie au reshape) ; dénominateur 50311729 m² / 10 000 =
  # 5031,1729 ha — une seule constante nommée (M2_PAR_HA_ENAF).
  a1 <- cellule_enaf_artif_v2(res, "22001")
  expect_equal(a1$numerateur, 23.3202)
  expect_equal(a1$denominateur, 5031.1729)
  expect_equal(a1$statut, "measured")
  expect_equal(a1$numerateur / a1$denominateur, 233202 / 50311729)
  # 29002 : 2,5 ha / 900 ha ; EPCI X : (23,3202 + 10) / (5031,1729 + 1500).
  b <- cellule_enaf_artif_v2(res, "29002")
  expect_equal(b$numerateur, 2.5); expect_equal(b$denominateur, 900)
  x <- cellule_enaf_artif_v2(res, "200000001")
  expect_equal(x$numerateur, 33.3202); expect_equal(x$denominateur, 6531.1729)
  # les parts des autres communes du fixture (ports des scalaires vérifiés
  # à la main dans test-rangs-milieux.R, #1362 PR3) :
  a2 <- cellule_enaf_artif_v2(res, "22002")
  expect_equal(a2$numerateur, 10); expect_equal(a2$denominateur, 1500)
  c1 <- cellule_enaf_artif_v2(res, "29001")
  expect_equal(c1$numerateur, 15); expect_equal(c1$denominateur, 2000)
  e1 <- cellule_enaf_artif_v2(res, "35001")
  expect_equal(e1$numerateur, 23.3202); expect_equal(e1$denominateur, 800)
  f1 <- cellule_enaf_artif_v2(res, "56001")
  expect_equal(f1$numerateur, 23.3202); expect_equal(f1$denominateur, 600)
  z <- cellule_enaf_artif_v2(res, "200000003")
  expect_equal(z$numerateur, 46.6404); expect_equal(z$denominateur, 1400)

  # 29003 : naf21art25 NA au fichier -> not_available sans nombres, et ses
  # niveaux (EPCI Y, 29, région) avec (M6).
  for (code in c("29003", "200000002", "29", "53")) {
    cell <- cellule_enaf_artif_v2(res, code)
    expect_equal(cell$statut, "not_available", info = code)
    expect_true(is.na(cell$numerateur), info = code)
    expect_true(is.na(cell$denominateur), info = code)
  }

  # L'identité du fixture (Q-M5) : Σ des annuels 2021-2024 de 22001 =
  # 23,3202 ha = le numérateur publié naf21art25. Sur données réelles
  # l'identité se vérifie dans la preuve (PR2) ; si elle y échoue, le
  # numérateur reste la colonne publiée et l'écart est rapporté.
  annuel <- ressource_conso_enaf_annuel(fx$agregats_enaf, fx$jeu, fx$vintages_enaf)
  bloc <- annuel$cellules[annuel$cellules$cible == "22001" &
                            annuel$cellules$annee %in% c("2021", "2022",
                                                          "2023", "2024"), ]
  expect_equal(sum(bloc$valeur), a1$numerateur)

  recu <- ronde_enaf_artif_v2(res, fx$jeu)
  expect_equal(recu$lignes, 1L)
})

test_that("les descripteurs ne portent que des faits (champs exacts, sources)", {
  fx <- enaf_artif_v2_fixture()
  for (id in names(builders_enaf_artif_v2)) {
    res <- ressource_enaf_artif_v2(id, fx, fx$jeu)
    attendus <- c("resource_id", "unit", "composable", "axes",
                  "valid_combinations", "target_set", "sources",
                  "source_sets", "reference_version", "derivation",
                  if (!isTRUE(res$descripteur$composable)) "combinaison")
    expect_true(setequal(names(res$descripteur), attendus), info = id)
    expect_false(any(grepl("label|theme|direction",
                           names(res$descripteur))), info = id)
    expect_identical(res$descripteur$resource_id, id, info = id)
    expect_identical(res$descripteur$target_set, "tous_territoires", info = id)
    expect_identical(res$descripteur$reference_version,
                     fx$jeu$reference_version, info = id)
    expect_null(res$descripteur$valid_combinations, info = id)
    expect_named(res$descripteur$sources,
                 c("source_id", "vintage_id", "observation_date",
                   "publication_date", "license", "attribution", "url"), info = id)
  }
  # conso/part : la seule version consoenaf (2025, observée 2025-01-01,
  # publiée 2026-07-24 — la table des vintages, jamais le JSON d'app).
  for (id in c("conso_enaf_annuel", "part_surface_consoenaf")) {
    res <- ressource_enaf_artif_v2(id, fx, fx$jeu)
    expect_identical(res$descripteur$sources$source_id, "consoenaf", info = id)
    expect_identical(res$descripteur$sources$vintage_id, "2025", info = id)
    expect_identical(as.character(res$descripteur$sources$observation_date),
                     "2025-01-01", info = id)
    expect_identical(as.character(res$descripteur$sources$publication_date),
                     "2026-07-24", info = id)
    expect_identical(res$descripteur$source_sets, list(1L), info = id)
  }
})

test_that("preuve #1399 : les cibles historiques sont inchangées, les zonages not_available", {
  # Même preuve que les autres thèmes, sur les 3 builders milieux : le jeu
  # historique (cibles du fixture) contre le même jeu étendu aux trois
  # zonages — le bv 22001 partage son code nu avec la commune 22001.
  # Lignes administratives identiques, zonages not_available sans nombres,
  # dérivation inchangée et sans entrée zonage (artif reste repool
  # ocsge_polygons aux seuls niveaux calculés).
  fx <- enaf_artif_v2_fixture()
  # Le jeu du fixture porte déjà les zonages (helper partagé #1399) : le
  # jeu « historique » est le même jeu sans les cibles aav/uu/bv.
  garde <- !(fx$jeu$types_cibles %in% c("aav", "uu", "bv"))
  jeu_sans <- list(ordre_cibles = fx$jeu$ordre_cibles[garde],
                   types_cibles = fx$jeu$types_cibles[garde],
                   reference_version = fx$jeu$reference_version)
  for (id in names(builders_enaf_artif_v2)) {
    res_sans <- ressource_enaf_artif_v2(id, fx, jeu_sans)
    res_avec <- ressource_enaf_artif_v2(id, fx, fx$jeu)
    lignes_admin <- res_avec$cellules$type %in%
      c("commune", "epci", "departement", "region")
    lignes_hist <- res_avec$cellules[lignes_admin, , drop = FALSE]
    lignes_sans <- res_sans$cellules
    rownames(lignes_hist) <- NULL
    rownames(lignes_sans) <- NULL
    expect_identical(lignes_hist, lignes_sans, info = id)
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

test_that("derivation : repool ocsge_polygons pour l'état, source/sum pour les consommations (#1407/ADR-0054)", {
  fx <- enaf_artif_v2_fixture()
  repool <- list(
    commune = list(mode = "repool", grain = "ocsge_polygons"),
    epci = list(mode = "repool", grain = "ocsge_polygons"),
    departement = list(mode = "repool", grain = "ocsge_polygons"),
    region = list(mode = "repool", grain = "ocsge_polygons"))
  somme <- list(commune = list(mode = "source"), epci = list(mode = "sum"),
                departement = list(mode = "sum"), region = list(mode = "sum"))
  attendues <- list(artif_par_habitant = repool, conso_enaf_annuel = somme,
                    part_surface_consoenaf = somme)
  for (id in names(builders_enaf_artif_v2)) {
    res <- ressource_enaf_artif_v2(id, fx, fx$jeu)
    expect_identical(res$descripteur$derivation, attendues[[id]], info = id)
    canon <- ronde_enaf_artif_v2(res, fx$jeu)$forme
    expect_identical(canon$descripteur$derivation, attendues[[id]], info = id)
  }
  # Les helpers ne déclarent que les niveaux réellement calculés
  # (niveaux_calcules_agregats, loi A #1399) : un jeu commune-seule ne déclare que commune —
  # aucun niveau hérité de l'univers des types (un futur zonage #1399
  # n'entre que si la ressource le remplit).
  lignes <- fx$agregats_enaf$code %in% c("22001", "35001")
  jeu_communes <- jeu_enaf_artif_v2(c("22001", "35001"), c("commune", "commune"))
  attendu_commune <- list(artif_par_habitant =
                            list(commune = list(mode = "repool",
                                                grain = "ocsge_polygons")),
                          conso_enaf_annuel =
                            list(commune = list(mode = "source")),
                          part_surface_consoenaf =
                            list(commune = list(mode = "source")))
  for (id in names(builders_enaf_artif_v2)) {
    res <- ressource_enaf_artif_v2(id, fx, jeu_communes, lignes)
    expect_identical(res$descripteur$derivation, attendu_commune[[id]],
                     info = id)
  }
})

test_that("artif_par_habitant : jeux de sources par îlot, patch M2 inclus là où appliqué (Q-M2)", {
  fx <- enaf_artif_v2_fixture()
  res <- ressource_artif_par_habitant(fx$agregats_artificialisation, fx$jeu, fx$vintages_artificialisation)

  # Le dictionnaire : les 8 archives d'état + les 3 patchs + la série.
  expect_setequal(res$descripteur$sources$source_id,
                  c(IDS_OCSGE_ARTIFICIALISATION, IDS_OCSGE_PATCH_CORRECTIF,
                    "serie_historique"))
  expect_equal(nrow(res$descripteur$sources), 12L)

  serie <- "serie_historique"
  # Commune du 22 : M2 = archive + patch + série ; M3 = archive + série.
  expect_setequal(resolu_enaf_artif_v2(res, "22001", "etat", "M2"),
                  c("ocsge_artificialisation_22_2021",
                    "ocsge_patch_correctif_22", serie))
  expect_setequal(resolu_enaf_artif_v2(res, "22001", "etat", "M3"),
                  c("ocsge_artificialisation_22_2025", serie))
  # Commune du 35 : AUCUN patch (le département n'en a pas, par conception).
  expect_setequal(resolu_enaf_artif_v2(res, "35001", "etat", "M2"),
                  c("ocsge_artificialisation_35_2020", serie))
  expect_setequal(resolu_enaf_artif_v2(res, "35001", "etat", "M3"),
                  c("ocsge_artificialisation_35_2023", serie))
  # Finistère patché ; EPCI Z transfrontalier (35 sans patch + 56 patché).
  expect_setequal(resolu_enaf_artif_v2(res, "29001", "etat", "M2"),
                  c("ocsge_artificialisation_29_2021",
                    "ocsge_patch_correctif_29", serie))
  expect_setequal(resolu_enaf_artif_v2(res, "200000003", "etat", "M2"),
                  c("ocsge_artificialisation_35_2020",
                    "ocsge_artificialisation_56_2022",
                    "ocsge_patch_correctif_56", serie))
  expect_setequal(resolu_enaf_artif_v2(res, "200000003", "etat", "M3"),
                  c("ocsge_artificialisation_35_2023",
                    "ocsge_artificialisation_56_2024", serie))
  # Région : les 4 archives du rang (+ les 3 patchs en M2) + la série.
  expect_setequal(resolu_enaf_artif_v2(res, "53", "etat", "M2"),
                  c("ocsge_artificialisation_22_2021",
                    "ocsge_artificialisation_29_2021",
                    "ocsge_artificialisation_35_2020",
                    "ocsge_artificialisation_56_2022",
                    "ocsge_patch_correctif_22", "ocsge_patch_correctif_29",
                    "ocsge_patch_correctif_56", serie))
  expect_setequal(resolu_enaf_artif_v2(res, "53", "etat", "M3"),
                  c("ocsge_artificialisation_22_2025",
                    "ocsge_artificialisation_29_2024",
                    "ocsge_artificialisation_35_2023",
                    "ocsge_artificialisation_56_2024", serie))

  # Les jeux se résolvent aussi sur la forme canonique relue (ligne 1 = M2,
  # ligne 2 = M3 dans l'ordre déclaré des clés).
  canon <- ronde_enaf_artif_v2(res, fx$jeu)$forme
  expect_setequal(jeu_resolu_enaf_artif_v2(canon, 1L, "22001")$source_id,
                  c("ocsge_artificialisation_22_2021",
                    "ocsge_patch_correctif_22", serie))
  expect_setequal(jeu_resolu_enaf_artif_v2(canon, 2L, "35001")$source_id,
                  c("ocsge_artificialisation_35_2023", serie))
})

test_that("conso/part : le jeu unique consoenaf se résout partout, cellules vides comprises", {
  fx <- enaf_artif_v2_fixture()
  for (id in c("conso_enaf_annuel", "part_surface_consoenaf")) {
    res <- ressource_enaf_artif_v2(id, fx, fx$jeu)
    canon <- ronde_enaf_artif_v2(res, fx$jeu)$forme
    # Une cellule mesurée et une cellule vide (29003) portent le même jeu.
    expect_identical(jeu_resolu_enaf_artif_v2(canon, 1L, "22001")$source_id,
                     "consoenaf", info = id)
    expect_identical(jeu_resolu_enaf_artif_v2(canon, 1L, "29003")$source_id,
                     "consoenaf", info = id)
  }
})

test_that("conso_enaf_annuel : les années se lisent dans les colonnes, jamais codées en dur (M9)", {
  # Agregats à la main : 2019-2021 + 2025 (un fichier Cerema étendu), un
  # total de période (naf11art25) et une décomposition (art21hab22) qui ne
  # doivent jamais devenir des clés. L'ordre des colonnes est mélangé.
  agregats <- tibble::tibble(
    code = c("99001", "99002"),
    type = c("commune", "commune"),
    departement = c("22", "22"),
    epci = c(NA_character_, NA_character_),
    naf25art26 = c(40, 400),
    naf11art25 = c(999, 999),
    art21hab22 = c(888, 888),
    naf19art20 = c(10, 100),
    naf20art21 = c(20, 200),
    naf21art22 = c(30, 0)
  )
  jeu <- jeu_enaf_artif_v2(agregats$code, agregats$type)
  res <- ressource_conso_enaf_annuel(agregats, jeu, vintages_depuis_manifest(sources_pour(registre_agregats()[["enaf"]]$sources)))
  expect_identical(res$descripteur$axes,
                   list(list(name = "annee",
                             keys = c("2019", "2020", "2021", "2025"))))
  expect_equal(cellule_enaf_artif_v2(res, "99001", "annee", "2025")$valeur, 40)
  expect_equal(cellule_enaf_artif_v2(res, "99001", "annee", "2019")$valeur, 10)
  # Zéro consommation : mesuré (Cerema remplit 0,0 — un fait, pas une absence).
  z <- cellule_enaf_artif_v2(res, "99002", "annee", "2021")
  expect_equal(z$valeur, 0); expect_equal(z$statut, "measured")

  # Aucune colonne annuelle : refus bruyant nommant la ressource, jamais
  # un axe vide inventé.
  sans_annuel <- agregats[, !names(agregats) %in%
                            c("naf25art26", "naf19art20", "naf20art21",
                              "naf21art22")]
  expect_error(ressource_conso_enaf_annuel(sans_annuel, jeu, vintages_depuis_manifest(sources_pour(registre_agregats()[["enaf"]]$sources))),
               "conso_enaf_annuel")
})

test_that("part_surface_consoenaf : la conversion m² -> ha est une constante nommée, épinglée (M11)", {
  expect_identical(M2_PAR_HA_ENAF, 10000)
  agregats <- tibble::tibble(
    code = c("99001", "99002", "99003"),
    type = rep("commune", 3L),
    departement = rep("22", 3L),
    epci = rep(NA_character_, 3L),
    naf21art25 = c(25, 10, 0),
    surfcom2025 = c(1000000, 0, 500000)
  )
  jeu <- jeu_enaf_artif_v2(agregats$code, agregats$type)
  res <- ressource_part_surface_consoenaf(agregats, jeu, vintages_depuis_manifest(sources_pour(registre_agregats()[["enaf"]]$sources)))
  # 1 000 000 m² -> 100 ha en dénominateur ; numérateur verbatim (25 ha).
  c1 <- cellule_enaf_artif_v2(res, "99001")
  expect_equal(c1$numerateur, 25); expect_equal(c1$denominateur, 100)
  expect_equal(c1$numerateur / c1$denominateur, 0.25)
  expect_equal(c1$statut, "measured")
  # Surface nulle : dénominateur 0 -> not_available sans nombres.
  c2 <- cellule_enaf_artif_v2(res, "99002")
  expect_equal(c2$statut, "not_available")
  expect_true(is.na(c2$numerateur))
  # Consommation nulle sur surface réelle : mesuré à 0 (Q-M6).
  c3 <- cellule_enaf_artif_v2(res, "99003")
  expect_equal(c3$numerateur, 0); expect_equal(c3$denominateur, 50)
  expect_equal(c3$statut, "measured")
})

test_that("artif_par_habitant : bords de statut à la main — 0 mesuré, dénominateur nul/absent not_available (Q-M6)", {
  agregats <- tibble::tibble(
    code = c("99001", "99002", "200000099"),
    type = c("commune", "commune", "epci"),
    departement = c("22", "29", "22"),
    epci = c(NA_character_, NA_character_, NA_character_),
    artif_m2 = c(0, NA_real_, NA_real_),
    artif_m3 = c(50, 10, 80),
    pop_debut = c(100, 100, 500),
    pop_fin = c(0, NA_real_, 400)
  )
  # 99003 est dans le jeu mais absente des agregats : remplissage dense.
  jeu <- jeu_enaf_artif_v2(c("99001", "99002", "99003", "200000099"),
                        c(rep("commune", 3L), "epci"))
  res <- ressource_artif_par_habitant(agregats, jeu, vintages_depuis_manifest(sources_pour(registre_agregats()[["artificialisation"]]$sources)))
  # Stock géométrique nul : mesuré (un 0 produit par la géométrie est un
  # fait — la positivité des stocks réels est un verrou PR3, pas un Statut).
  z <- cellule_enaf_artif_v2(res, "99001", "etat", "M2")
  expect_equal(z$numerateur, 0); expect_equal(z$denominateur, 100)
  expect_equal(z$statut, "measured")
  # Population nulle au bracket : not_available, sans nombres.
  p0 <- cellule_enaf_artif_v2(res, "99001", "etat", "M3")
  expect_equal(p0$statut, "not_available")
  expect_true(is.na(p0$numerateur)); expect_true(is.na(p0$denominateur))
  # État NA et population NA : not_available, chaque rang indépendamment.
  expect_equal(cellule_enaf_artif_v2(res, "99002", "etat", "M2")$statut,
               "not_available")
  expect_equal(cellule_enaf_artif_v2(res, "99002", "etat", "M3")$statut,
               "not_available")
  # Agrégat empoisonné (M6) : la ligne EPCI porte le NA propagé par les
  # sommes de l'intermédiaire sur M2 seul — not_available sur ce rang,
  # mesuré sur l'autre (aucune somme partielle, rang par rang).
  agg_m2 <- cellule_enaf_artif_v2(res, "200000099", "etat", "M2")
  expect_equal(agg_m2$statut, "not_available")
  expect_true(is.na(agg_m2$numerateur))
  agg_m3 <- cellule_enaf_artif_v2(res, "200000099", "etat", "M3")
  expect_equal(agg_m3$numerateur, 80); expect_equal(agg_m3$denominateur, 400)
  expect_equal(agg_m3$statut, "measured")
  # Cible absente : dense not_available sur les deux états — avec le jeu
  # fidèle région-large (tous les départements présents + patchs + série).
  for (et in c("M2", "M3")) {
    expect_equal(cellule_enaf_artif_v2(res, "99003", "etat", et)$statut,
                 "not_available", info = et)
  }
  expect_setequal(resolu_enaf_artif_v2(res, "99003", "etat", "M2"),
                  c("ocsge_artificialisation_22_2021",
                    "ocsge_artificialisation_29_2021",
                    "ocsge_patch_correctif_22", "ocsge_patch_correctif_29",
                    "serie_historique"))
})

test_that("absente des agregats : dense not_available sur les trois ressources", {
  fx <- enaf_artif_v2_fixture()
  jeu <- fx$jeu
  jeu$ordre_cibles <- c(jeu$ordre_cibles, "99999")
  jeu$types_cibles <- c(jeu$types_cibles, "commune")
  for (id in names(builders_enaf_artif_v2)) {
    res <- ressource_enaf_artif_v2(id, fx, jeu)
    bloc <- res$cellules[res$cellules$cible == "99999", ]
    expect_true(nrow(bloc) >= 1L, info = id)
    expect_true(all(bloc$statut == "not_available"), info = id)
  }
})

test_that("deps_par_territoire : une commune sans EPCI ne crée aucun jeu fantôme (M13)", {
  agregats <- tibble::tibble(
    code = c("22016", "22001", "35001", "56001",
             "200000001", "200000003", "22", "53"),
    type = c(rep("commune", 4L), "epci", "epci", "departement", "region"),
    departement = c("22", "22", "35", "56", "22", "56", "22", NA),
    epci = c(NA_character_, "200000001", "200000003", "200000003",
             NA_character_, NA_character_, NA_character_, NA_character_)
  )
  jeu <- list(ordre_cibles = agregats$code, types_cibles = agregats$type,
              reference_version = "test-v1")
  deps <- deps_par_territoire(agregats, jeu)
  # L'île (22016, sans EPCI) n'entre dans AUCUN EPCI…
  expect_false("NA" %in% names(deps))
  expect_identical(deps[[cle_territoire("epci", "200000003")]], c("35", "56"))
  expect_identical(deps[[cle_territoire("epci", "200000001")]], "22")
  # …mais son département compte à la région ; le département se désigne
  # lui-même.
  expect_identical(deps[[cle_territoire("region", "53")]], c("22", "35", "56"))
  expect_identical(deps[[cle_territoire("departement", "22")]], "22")
  expect_identical(deps[[cle_territoire("commune", "22016")]], "22")
})

test_that("codes doublés ou hors jeu et colonnes manquantes : refus bruyant (Q-M7)", {
  fx <- enaf_artif_v2_fixture()

  agregats_dbl_artif <- rbind(fx$agregats_artificialisation,
                        fx$agregats_artificialisation[
                          fx$agregats_artificialisation$code == "22001", ])
  expect_error(ressource_artif_par_habitant(agregats_dbl_artif, fx$jeu,
                                            fx$vintages_artificialisation),
               "22001")
  agregats_dbl_enaf <- rbind(fx$agregats_enaf,
                        fx$agregats_enaf[fx$agregats_enaf$code == "22001", ])
  expect_error(ressource_conso_enaf_annuel(agregats_dbl_enaf, fx$jeu,
                                           fx$vintages_enaf),
               "22001")

  ligne_extra <- fx$agregats_enaf[1L, ]
  ligne_extra$code <- "99998"
  agregats_extra <- rbind(fx$agregats_enaf, ligne_extra)
  expect_error(ressource_part_surface_consoenaf(agregats_extra, fx$jeu,
                                                fx$vintages_enaf), "99998")

  # États OCS-GE absents des agregats (cache sans archives) : refus nommant
  # les colonnes — jamais le repli NA silencieux de v1 (Q-M7).
  sans_etats <- fx$agregats_artificialisation
  sans_etats$artif_m2 <- NULL
  expect_error(ressource_artif_par_habitant(sans_etats, fx$jeu,
                                            fx$vintages_artificialisation),
               "artif_m2")
  sans_pop <- fx$agregats_artificialisation
  sans_pop$pop_fin <- NULL
  expect_error(ressource_artif_par_habitant(sans_pop, fx$jeu,
                                            fx$vintages_artificialisation),
               "pop_fin")
  sans_num <- fx$agregats_enaf
  sans_num$naf21art25 <- NULL
  expect_error(ressource_part_surface_consoenaf(sans_num, fx$jeu,
                                                fx$vintages_enaf),
               "naf21art25")
  sans_surf <- fx$agregats_enaf
  sans_surf$surfcom2025 <- NULL
  expect_error(ressource_part_surface_consoenaf(sans_surf, fx$jeu,
                                                fx$vintages_enaf),
               "surfcom2025")

  # Un jeu sans types_cibles est un refus bruyant (dérivation #1407).
  jeu_sans_types <- fx$jeu
  jeu_sans_types$types_cibles <- NULL
  expect_error(ressource_artif_par_habitant(fx$agregats_artificialisation,
                                            jeu_sans_types,
                                            fx$vintages_artificialisation),
               "types_cibles")
})

test_that("grille dense : chaque builder émet le jeu complet, multiplicité par cible", {
  fx <- enaf_artif_v2_fixture()
  multiplicitites <- c(artif_par_habitant = 2L, conso_enaf_annuel = 14L,
                       part_surface_consoenaf = 1L)
  for (id in names(builders_enaf_artif_v2)) {
    res <- ressource_enaf_artif_v2(id, fx, fx$jeu)
    expect_true(setequal(unique(res$cellules$cible), fx$jeu$ordre_cibles),
                info = id)
    comptes <- table(res$cellules$cible)
    expect_true(all(comptes == multiplicitites[[id]]), info = id)
  }
})

test_that("M2 : un patch attendu absent du cache arrête la construction du brut des états (#1362)", {
  # Le verrou couche 1 (test-patch-correctif.R) lu ici bout-en-bout : la
  # construction du brut des états sur un cache dont l'archive du patch 56 a
  # disparu refuse en nommant le patch — les builders v2 ne reçoivent
  # jamais un M2 non corrigé silencieux.
  cache <- cache_enaf_artificialisation()
  on.exit(unlink(cache, recursive = TRUE))
  ligne_patch <- sources_pour(registre_agregats()[["artificialisation"]]$sources)[sources_pour(registre_agregats()[["artificialisation"]]$sources)$id == "ocsge_patch_correctif_56", ]
  unlink(file.path(cache, ligne_patch$fichier))

  local_mocked_bindings(lire_epci = function(chemin) base_epci_enaf_artificialisation,
                        .package = "lusk")
  expect_error(
    construire_brut_etats_ocsge(
      cache = cache, sortie = tempfile(fileext = ".rds"),
      fichier_communes_limites = file.path(cache, "communes_limites.geojson"),
      manifest_ocsge = manifest_ocsge_attendu()),
    "ocsge_patch_correctif_56"
  )
})
