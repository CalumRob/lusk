# Registre des ressources et grappe généralisée des formes (issue #1424 S3) -
# `registre_ressources()` / `registre_agregats()` (ressources_registre.R)
# portent les faits de câblage que les ex-vecteurs `RESSOURCES_<THÈME>`
# répétaient par producteur : id, builder par symbole (`ressource_<id>`),
# agrégat tranché, table des vintages. Deux portes, aucune donnée réelle :
# le contrat du registre (exact-cover des 41 ressources expédiées — 25
# classiques + les 16 mobilité non-AEDAR de #1363 PR3, builders existants) et la
# structure du VRAI graphe (une cible `forme_<id>` par entrée, aucun
# doublon, sélection ciblée chirurgicale).

test_that("le registre déclare exactement les 25 ressources expédiées, dans l'ordre par slug", {
  attendu <- list(
    logement_stock = c("mix_logements", "statut", "age_du_bati", "type"),
    dpe = c("part_passoires", "distribution_dpe"),
    prix_dvf = c("prix_m2"),
    population = c("densite", "structure_age", "evolution_population",
                    "taille_menages", "taux_solde_naturel",
                    "taux_solde_migratoire", "population"),
    effectifs_salaries = "effectifs_salaries",
    chomage = "chomage",
    eco_activites = "eco_activites",
    structure_etablissements = "structure_etablissements",
    artificialisation = "artif_par_habitant",
    enaf = c("conso_enaf_annuel", "part_surface_consoenaf"),
    membres_programmes = c("couverture_programmes", "convention_valant_ort"),
    subventions = c("subventions_annuelles", "subventions_par_domaine"),
    voitures_menage = "voitures_menage",
    reseaux = c("reseaux", "reseaux_par_habitant"),
    surface_routiere = "surface_reseaux_routiers",
    offre_tc = "offre_tc",
    offre_cyclable = c("offre_cyclable", "offre_cyclable_par_habitant"),
    stationnement = c("places_stationnement_velo_1000",
                      "places_stationnement_voiture_1000",
                      "stationnement_velo_par_voiture"),
    ravitaillement = c("bornes_recharge", "bornes_recharge_1000",
                       "stations_service", "stations_service_1000",
                       "bornes_ev_par_station_service"),
    raccordement = "raccordement_courbe",
    aedar = c("aedar_part", "aedar_moyenne", "aedar_distribution",
              "aedar_volume", "aedar_diversite")
  )
  for (slug in names(attendu)) {
    expect_identical(ids_ressources_registre(slug), attendu[[slug]],
                     info = slug)
  }
  toutes <- unlist(attendu, use.names = FALSE)
  expect_length(toutes, 46L)
  expect_identical(ids_ressources_registre(), toutes)
  expect_identical(anyDuplicated(toutes), 0L)
  # un slug non scalaire ou inconnu est refusé nommément, jamais une
  # erreur cryptique de condition (revue #1431 N2).
  expect_error(ids_ressources_registre(c("logement_stock", "eco_activites")), "un seul agrégat")
  expect_error(ids_ressources_registre("inconnu"), "slug inconnu")
})

test_that("chaque entrée porte id, builder par symbole, agrégat et vintages — builder existant", {
  registre <- registre_ressources()
  agregats <- registre_agregats()
  expect_identical(names(agregats),
                   c("logement_stock", "prix_dvf", "dpe", "population",
                     "eco_activites", "structure_etablissements",
                     "effectifs_salaries", "chomage", "artificialisation",
                     "enaf", "membres_programmes", "subventions",
                     "voitures_menage", "reseaux", "surface_routiere",
                     "offre_tc", "offre_cyclable", "stationnement",
                     "ravitaillement", "raccordement", "aedar"))
  # Garde de RETRAIT (#1363 PR3) : l'ancienne entrée couche 1 seule `mobilite`
  # est supprimée — jamais réintroduite sous son slug historique.
  expect_false("mobilite" %in% names(agregats))
  for (entree in registre) {
    expect_identical(names(entree),
                     c("id", "builder", "agregat", "vintages"), info = entree$id)
    expect_identical(entree$builder, paste0("ressource_", entree$id),
                     info = entree$id)
    # le builder nommé par le registre existe dans le paquet : le graphe
    # l'appelle par symbole, un nom fautif échouerait au run, pas ici.
    expect_true(is.function(getFromNamespace(entree$builder, "lusk")),
                info = entree$id)
    # l'agrégat et les vintages de l'entrée sont ceux de SON agrégat déclaré.
    slug <- names(agregats)[vapply(
      agregats, function(a) identical(a$nom, entree$agregat), logical(1))]
    expect_identical(length(slug), 1L, info = entree$id)
    expect_identical(entree$vintages, agregats[[slug]]$vintages,
                     info = entree$id)
    # Hors partage SIRENE (#1424 S7 P3), les vintages suivent le slug.
    if (!slug %in% c("eco_activites", "structure_etablissements")) {
      expect_identical(entree$vintages, paste0("vintages_table_", slug),
                       info = entree$id)
    }
    expect_true(entree$id %in% ids_ressources_registre(slug), info = entree$id)
  }
  # Partage SIRENE (#1424 S7 P3) : les ressources éco et structure pointent
  # toutes deux sur UNE table des vintages partagée.
  registre_p3 <- registre_ressources()
  vintages_de <- function(id) {
    registre_p3[[match(id, vapply(registre_p3, `[[`, character(1), "id"))]]$vintages
  }
  expect_identical(vintages_de("eco_activites"), "vintages_table_sirene")
  expect_identical(vintages_de("structure_etablissements"),
                   "vintages_table_sirene")
  expect_identical(vintages_de("effectifs_salaries"),
                   "vintages_table_effectifs_salaries")
  expect_identical(vintages_de("chomage"), "vintages_table_chomage")
  # le contrat rejoue à l'appel et refuse un registre fautif bruyamment.
  expect_true(isTRUE(verifier_contrat_registre_ressources(registre, agregats)))
  fautif <- registre
  fautif[[1L]]$builder <- "ressource_inexistante"
  expect_error(verifier_contrat_registre_ressources(fautif, agregats),
               "registre des ressources")
  fautif <- registre
  fautif[[2L]]$id <- fautif[[1L]]$id
  expect_error(verifier_contrat_registre_ressources(fautif, agregats),
               "registre des ressources")
})

test_that("chaque agrégat déclaré porte slug, cible, brut, agrégateur par symbole et entrées tracées", {
  agregats <- registre_agregats()
  attendus <- list(
    logement_stock = list(nom = "agregats_logement_stock",
                   brut = "brut_logement_stock",
                   agregateur = "construire_agregats_logement_stock",
                   brut_builder = "construire_brut_logement_stock",
                   vintages_builder = NULL,
                   sources = as.character(c(MANIFEST_EPCI$id, MANIFEST_RP_LOGEMENT$id))),
    prix_dvf = list(nom = "agregats_prix_dvf", brut = "brut_prix_dvf",
                   agregateur = "construire_agregats_prix_dvf",
                   brut_builder = "construire_transactions_dvf",
                   vintages_builder = NULL,
                   sources = as.character(MANIFEST_DVF$id)),
    dpe = list(nom = "agregats_dpe", brut = "brut_dpe",
                   agregateur = "construire_agregats_dpe",
                   brut_builder = "construire_dpe_processe",
                   vintages_builder = "vintages_dpe",
                   sources = as.character(MANIFEST_DPE$id)),
    population = list(nom = "agregats_population", brut = "brut_population",
                       agregateur = "construire_agregats_population",
                       brut_builder = "construire_brut_population",
                       vintages_builder = NULL,
                       sources = as.character(c(MANIFEST_SERIE_HISTORIQUE$id,
                                                MANIFEST_MENAGES$id, MANIFEST_AGE_DETAIL$id,
                                                MANIFEST_EPCI$id))),
    eco_activites = list(nom = "agregats_eco_activites", brut = "brut_sirene",
                    agregateur = "construire_agregats_eco_activites",
                    brut_builder = "construire_sirene_normalise",
                    vintages_builder = NULL,
                    sources = as.character(MANIFEST_SIRENE$id)),
    structure_etablissements = list(
                    nom = "agregats_structure_etablissements",
                    brut = "brut_sirene",
                    agregateur = "construire_agregats_structure_etablissements",
                    brut_builder = "construire_sirene_normalise",
                    vintages_builder = NULL,
                    sources = as.character(MANIFEST_SIRENE$id)),
    effectifs_salaries = list(nom = "agregats_effectifs_salaries",
                    brut = "brut_effectifs_salaries",
                    agregateur = "construire_agregats_effectifs_salaries",
                    brut_builder = "construire_brut_flores",
                    vintages_builder = NULL,
                    sources = as.character(MANIFEST_FLORES$id)),
    chomage = list(nom = "agregats_chomage", brut = "brut_chomage",
                    agregateur = "construire_agregats_chomage",
                    brut_builder = "construire_brut_rp_chomage",
                    vintages_builder = NULL,
                    sources = as.character(MANIFEST_RP_CHOMAGE$id)),
    artificialisation = list(nom = "agregats_artificialisation",
                   brut = "brut_artificialisation",
                   agregateur = "construire_agregats_artificialisation",
                   brut_builder = "construire_brut_etats_ocsge",
                   vintages_builder = NULL,
                   sources = as.character(c(MANIFEST_EPCI$id,
                                            MANIFEST_SERIE_HISTORIQUE$id,
                                            MANIFEST_OCSGE$id, MANIFEST_OCSGE_PATCH$id))),
    enaf = list(nom = "agregats_enaf", brut = "brut_enaf",
                   agregateur = "construire_agregats_enaf",
                   brut_builder = "construire_brut_consoenaf",
                   vintages_builder = NULL,
                   sources = as.character(c(MANIFEST_EPCI$id, MANIFEST_CONSOENAF$id))),
    membres_programmes = list(
                      nom = "agregats_membres_programmes",
                      brut = "brut_membres_programmes",
                      agregateur = "construire_agregats_membres_programmes",
                      brut_builder = "construire_donnees_programmes",
                      vintages_builder = NULL,
                      sources = as.character(c(MANIFEST_ACV$id, MANIFEST_PVD$id,
                                               MANIFEST_CRTE$id, MANIFEST_TI$id,
                                               MANIFEST_ORT$id))),
    subventions = list(nom = "agregats_subventions",
                      brut = "brut_subventions",
                      agregateur = "construire_agregats_subventions",
                      brut_builder = "construire_brut_subventions",
                      vintages_builder = NULL,
                      sources = as.character(MANIFEST_SUBVENTIONS$id)),
    aedar = list(nom = "agregats_aedar",
                 brut = "brut_aedar_agregats",
                 agregateur = "construire_agregats_aedar",
                 brut_builder = "construire_brut_aedar_agregats",
                 vintages_builder = "vintages_aedar",
                 sources = as.character(MANIFEST_AEDAR$id))
  )
  # #1363 PR3 : l'ancienne entrée couche 1 seule `mobilite` est supprimée du
  # registre ; les huit agrégats de la scission PR1 sont couverts par les
  # tests de graphe dédiés.
  for (slug in names(attendus)) {
    entree <- agregats[[slug]]
    expect_identical(names(entree),
                     c("slug", "nom", "brut", "agregateur", "vintages",
                       "entrees", "sources", "sources_brut", "extractions_brut",
                       "brut_builder",
                       "vintages_builder", "raccordement"), info = slug)
    expect_identical(entree$slug, slug)
    expect_identical(entree$nom, attendus[[slug]]$nom, info = slug)
    expect_identical(entree$brut, attendus[[slug]]$brut, info = slug)
    expect_identical(entree$agregateur, attendus[[slug]]$agregateur,
                     info = slug)
    if (!is.null(entree$agregateur)) {
      expect_true(is.function(getFromNamespace(entree$agregateur, "lusk")),
                  info = slug)
    }
    # Partage SIRENE (#1424 S7 P3) : une seule table pour éco + structure.
    vintages_attendues <- if (slug %in% c("eco_activites",
                                         "structure_etablissements")) {
      "vintages_table_sirene"
    } else {
      paste0("vintages_table_", slug)
    }
    expect_identical(entree$vintages, vintages_attendues, info = slug)
    # Issue #1424 S6 : les faits couche 1 sont déclarés par l'entrée —
    # sources du brut et des vintages (les ids des fragments, dans l'ordre),
    # builders du brut et des vintages par symbole (existants) — jamais un
    # descripteur. S7 P0 : `vintages_builder = NULL` (projection directe du
    # registre par le graphe) pour les quatre agrégats sans calcul propre.
    expect_identical(entree$sources,
                     as.character(attendus[[slug]]$sources), info = slug)
    # Revue #1444 KEY 3 + #1424 S7 P6 (D4/D5) + #1450 PR1 : `sources_brut`
    # explicite là où les fichiers LUS DIRECTEMENT par le brut (son zip)
    # divergent des sources PROJETÉES par les vintages — artificialisation
    # (serie projetée jamais lue, communes_limites + cog_passage lus jamais
    # projetés), mobilité (sncf/dila projetés jamais lus) ; NULL = `sources`
    # seulement quand aucune extraction n'intervient ni divergence. Les six
    # bruts qui lisaient la base EPCI ne déclarent PLUS `epci` en
    # `sources_brut` : ils la lisent via la cible d'extraction
    # `fichier_epci_extrait` (extractions_brut ci-dessous), dont la fraîcheur
    # suit le zip par contenu — epci ne serait un `sources_brut` que si le
    # builder dézipait lui-même.
    # #1450 PR2 : toutes les sources archives passent par les cibles
    # d'extraction — `sources_brut` ne garde que les lectures directes
    # (artificialisation : communes_limites ; mobilité : les sources non
    # archives), et `character(0)` quand le brut ne lit que des extraits.
    attendus_brut <- switch(slug,
      artificialisation = as.character(MANIFEST_COMMUNES_LIMITES$id),
      enaf = as.character(MANIFEST_CONSOENAF$id),
      logement_stock = character(0),
      population = character(0),
      effectifs_salaries = character(0),
      chomage = character(0),
      NULL)
    expect_identical(entree$sources_brut, attendus_brut, info = slug)
    # #1450 PR1/PR2 : les entrées d'extraction du brut — liste nommée par
    # l'id de la source atteinte, valeur le SYMBOLE de la cible d'extraction
    # (écrivain unique, overwrite = TRUE). PR2 : chaque source archive lue
    # par un brut y est déclarée (EPCI + RP/flores/chômage/COG/korrigo/
    # OCS-GE) ; NULL seulement sans aucune archive lue.
    attendus_extractions <- switch(slug,
      logement_stock = list(epci = symbole_extraction("epci"),
                            logements = symbole_extraction("logements")),
      population = list(
        epci = symbole_extraction("epci"),
        serie_historique = symbole_extraction("serie_historique"),
        menages = symbole_extraction("menages"),
        age_detail = symbole_extraction("age_detail")),
      effectifs_salaries = list(
        epci = symbole_extraction("epci"),
        flores_a38 = symbole_extraction("flores_a38"),
        flores_a88 = symbole_extraction("flores_a88")),
      chomage = list(epci = symbole_extraction("epci"),
                     rp_chomage = symbole_extraction("rp_chomage")),
      artificialisation = c(
        list(epci = symbole_extraction("epci"),
             cog_passage = symbole_extraction("cog_passage")),
        stats::setNames(lapply(MANIFEST_OCSGE$id, symbole_extraction),
                        MANIFEST_OCSGE$id),
        stats::setNames(lapply(MANIFEST_OCSGE_PATCH$id, symbole_extraction),
                        MANIFEST_OCSGE_PATCH$id)),
      enaf = list(epci = symbole_extraction("epci")),
      NULL)
    expect_identical(entree$extractions_brut, attendus_extractions,
                     info = slug)
    expect_identical(entree$brut_builder, attendus[[slug]]$brut_builder,
                     info = slug)
    expect_identical(entree$vintages_builder,
                     attendus[[slug]]$vintages_builder, info = slug)
    expect_true(is.function(getFromNamespace(entree$brut_builder, "lusk")),
                info = slug)
    if (!is.null(entree$vintages_builder)) {
      expect_true(is.function(getFromNamespace(entree$vintages_builder, "lusk")),
                  info = slug)
    }
    expect_identical(entree$raccordement,
                     slug %in% "raccordement",
                     info = slug)
  }
  # les entrées supplémentaires tracées sont déclarées par symboles nommés :
  # le squelette CANONIQUE partagé des agrégats à squelette
  # (issue #1424 S4, Q5 option A), la base EPCI PARTAGÉE des blocs
  # SIRENE/Flores/RP et des deux blocs ex-programmes (cible unique
  # `base_epci` — plus de relais par producteur), les relais propres aux
  # blocs SIRENE (Q-E6). Depuis #1424 S7 P4, les conventions SCDL sont le
  # brut même de l'agrégat des subventions, plus une entrée.
  for (slug in c("logement_stock", "prix_dvf", "dpe", "population",
                 "aedar")) {
    expect_identical(names(agregats[[slug]]$entrees), "squelette",
                     info = slug)
    expect_identical(as.character(agregats[[slug]]$entrees$squelette),
                     "squelette_canonique", info = slug)
  }
  # Les deux blocs ex-milieux (#1424 S7 P5) : le squelette canonique PLUS
  # le brut du bracket partagé en entrée tracée (les millésimes de la
  # fenêtre ENAF, les populations de l'artificialisation) — jamais une
  # lecture cachée de la série dans un brut.
  for (slug in c("artificialisation", "enaf")) {
    expect_identical(names(agregats[[slug]]$entrees),
                     c("bracket", "squelette"), info = slug)
    expect_identical(as.character(agregats[[slug]]$entrees$bracket),
                     "brut_population_bracket", info = slug)
    expect_identical(as.character(agregats[[slug]]$entrees$squelette),
                     "squelette_canonique", info = slug)
  }
  # Les quatre blocs ex-économie (#1424 S7 P3) : base + squelette partagés,
  # plus LEUR artefact épinglé tracé (éco : EGSS, structure : NAF→A17).
  expect_identical(names(agregats$eco_activites$entrees),
                   c("base_epci", "squelette", "artefact"))
  expect_identical(as.character(agregats$eco_activites$entrees$artefact),
                   "egss_epingle")
  expect_identical(names(agregats$structure_etablissements$entrees),
                   c("base_epci", "squelette", "correspondance"))
  expect_identical(
    as.character(agregats$structure_etablissements$entrees$correspondance),
    "naf_a17_epingle")
  for (slug_p3 in c("eco_activites", "structure_etablissements",
                    "effectifs_salaries", "chomage")) {
    expect_true(all(vapply(agregats[[slug_p3]]$entrees, is.symbol,
                           logical(1))), info = slug_p3)
    expect_identical(as.character(agregats[[slug_p3]]$entrees$base_epci),
                     "base_epci", info = slug_p3)
    expect_identical(as.character(agregats[[slug_p3]]$entrees$squelette),
                     "squelette_canonique", info = slug_p3)
  }
  expect_identical(names(agregats$effectifs_salaries$entrees),
                   c("base_epci", "squelette"))
  expect_identical(names(agregats$chomage$entrees),
                   c("base_epci", "squelette"))
  # Les deux blocs ex-programmes (#1424 S7 P4) : base EPCI partagée + LEUR
  # table des vintages — plus d'entrée conventions (devenue le brut des
  # subventions).
  for (slug_p4 in c("membres_programmes", "subventions")) {
    expect_identical(names(agregats[[slug_p4]]$entrees),
                     c("base_epci", "vintages"), info = slug_p4)
    expect_true(all(vapply(agregats[[slug_p4]]$entrees, is.symbol,
                           logical(1))), info = slug_p4)
    expect_identical(
      as.character(unlist(agregats[[slug_p4]]$entrees)),
      c("base_epci", paste0("vintages_table_", slug_p4)), info = slug_p4)
  }
})

test_that("le graphe complet déclare chaque forme du registre une fois, sans doublon de cible", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  noms <- manifeste_graphe()$name
  expect_identical(anyDuplicated(noms), 0L)
  ids <- ids_ressources_registre()
  expect_setequal(grep("^forme_", noms, value = TRUE),
                  c(paste0("forme_", ids), "forme_reference_territoires"))
  for (entree in registre_agregats()) {
    # Mobilité n'a pas de cible d'agrégat (couche 1 seule, #1363).
    if (!is.null(entree$nom)) {
      expect_identical(length(which(noms == entree$nom)), 1L, info = entree$nom)
    }
    expect_identical(length(which(noms == entree$vintages)), 1L,
                     info = entree$vintages)
    expect_identical(length(which(noms == entree$brut)), 1L, info = entree$brut)
  }
})

test_that("le contrat des agrégats refuse un registre fautif bruyamment (S6)", {
  agregats <- registre_agregats()
  expect_true(isTRUE(verifier_contrat_registre_agregats(agregats)))

  # source hors registre des sources : refusé en le nommant.
  fautif <- agregats
  fautif$logement_stock$sources <- c(fautif$logement_stock$sources, "source_inexistante")
  expect_error(verifier_contrat_registre_agregats(fautif),
               "source_inexistante", fixed = TRUE)

  # builder du brut inexistant du namespace : refusé en le nommant.
  fautif <- agregats
  fautif$logement_stock$brut_builder <- "construire_inexistant"
  expect_error(verifier_contrat_registre_agregats(fautif),
               "construire_inexistant", fixed = TRUE)

  # builder des vintages inexistant du namespace : refusé en le nommant.
  fautif <- agregats
  fautif$population$vintages_builder <- "vintages_inexistant"
  expect_error(verifier_contrat_registre_agregats(fautif),
               "vintages_inexistant", fixed = TRUE)

  # cible brut qui ne suit pas le slug : refusé.
  fautif <- agregats
  fautif$enaf$brut <- "brut_autre"
  expect_error(verifier_contrat_registre_agregats(fautif),
               "Contrat du registre des agrégats")

  # Partage SIRENE (#1424 S7 P3) : un brut partagé entre entrées jumelles
  # divergentes (builder ou sources différents) est refusé — la
  # déduplication du graphe ne doit jamais masquer une divergence.
  fautif <- agregats
  fautif$structure_etablissements$brut_builder <- "construire_brut_flores"
  expect_error(verifier_contrat_registre_agregats(fautif),
               "brut partagé")
  fautif <- agregats
  fautif$structure_etablissements$sources <- "rp_chomage"
  expect_error(verifier_contrat_registre_agregats(fautif),
               "partagé")
  # Un nom de brut propre à une seule entrée mais pas à son slug : refusé
  # (le partage se déclare entre jumelles, il ne se devine pas).
  fautif <- agregats
  fautif$chomage$brut <- "brut_sirene"
  fautif$eco_activites$brut <- "brut_autre_cible"
  fautif$structure_etablissements$brut <- "brut_autre_cible2"
  expect_error(verifier_contrat_registre_agregats(fautif),
               "Contrat du registre des agrégats")

  # Branche VINTAGES des jumelles, isolée (revue #1442 S1) : les sondes
  # ci-dessus divergent le brut partagé (ou les sources, qui font d'abord
  # refuser la branche brut) — aucune n'isole la branche vintages. Ici le
  # brut partagé reste licite (mêmes sources, même builder) et SEUL le
  # builder des vintages diverge sous le nom partagé
  # `vintages_table_sirene` : le refus doit venir de la branche vintages.
  fautif <- agregats
  fautif$structure_etablissements$vintages_builder <- "vintages_dpe"
  expect_error(verifier_contrat_registre_agregats(fautif),
               "vintages partagées")
  # Un nom de vintages propre à une seule entrée mais pas à son slug :
  # refusé (même discipline que le brut singleton ci-dessus).
  fautif <- agregats
  fautif$chomage$vintages <- "vintages_table_autre"
  expect_error(verifier_contrat_registre_agregats(fautif),
               "Contrat du registre des agrégats")

  # `sources_brut` (revue #1444 KEY 3, relâchée #1424 S7 P6 D5) : la règle
  # exacte — vecteur d'ids non vide, sans doublon ni NA, tous au registre
  # des sources ; il peut diverger de `sources` DANS LES DEUX SENS (projeté
  # jamais lu exclu ; lu jamais projeté inclus — artificialisation/flores/
  # chômage). Chaque sous-condition isolée (D1 : doublon, NA, non-caractère).
  # Lu jamais projeté par SES vintages : LICITE tant que la source est
  # attestée par LES VINTAGES D'UN agrégat (#1450 PR1, revue #1447 KEY 1) —
  # la série sur l'enaf passe (population/artificialisation la projettent) ;
  # la correction des lectures reste épinglée au graphe.
  fautif <- agregats
  fautif$enaf$sources_brut <- "serie_historique"
  expect_true(isTRUE(verifier_contrat_registre_agregats(fautif)))
  fautif <- agregats
  fautif$enaf$sources_brut <- "source_inexistante"
  expect_error(verifier_contrat_registre_agregats(fautif),
               "sources_brut hors registre", fixed = TRUE)
  # #1450 PR2 : `character(0)` explicite = AUCUNE lecture directe — licite
  # seulement avec des extractions (le registre réel le porte : logement_
  # stock, population, effectifs, chômage ne lisent que des extraits) ;
  # sans extractions, le brut ne lirait rien : refus nommé.
  fautif <- agregats
  fautif$prix_dvf$sources_brut <- character(0)
  expect_error(verifier_contrat_registre_agregats(fautif),
               "sources_brut vide sans", fixed = TRUE)
  fautif <- agregats
  fautif$enaf$sources_brut <- c("epci", "epci")
  expect_error(verifier_contrat_registre_agregats(fautif),
               "sources_brut doit être", fixed = TRUE)
  fautif <- agregats
  fautif$enaf$sources_brut <- c("epci", NA_character_)
  expect_error(verifier_contrat_registre_agregats(fautif),
               "sources_brut doit être", fixed = TRUE)
  fautif <- agregats
  fautif$enaf$sources_brut <- 42
  expect_error(verifier_contrat_registre_agregats(fautif),
               "sources_brut doit être", fixed = TRUE)
  # Branche BRUT des jumelles isolée sur `sources_brut` effectif : éco
  # déclare un sous-ensemble explicite divergent de celui de structure
  # (NULL = sources) sous le même `brut_sirene` — le refus vient de la
  # branche brut (epci est au registre : aucun garde de forme dessus).
  fautif <- agregats
  fautif$eco_activites$sources_brut <- "epci"
  expect_error(verifier_contrat_registre_agregats(fautif),
               "brut partagé", fixed = TRUE)

  # Attestation des lectures (#1450 PR1, revue #1447 KEY 1) : toute source
  # LUE par un brut — `sources_brut` effectif OU atteinte via une cible
  # d'extraction (`extractions_brut`) — doit être attestée par les `sources`
  # d'au moins un agrégat. `aav2020` est au registre mais projetée par
  # aucun vintages (référentiel seul) : refus nommé, dans les deux voies.
  fautif <- agregats
  fautif$enaf$sources_brut <- "aav2020"
  expect_error(verifier_contrat_registre_agregats(fautif),
               "non attestée", fixed = TRUE)
  fautif <- agregats
  fautif$logement_stock$extractions_brut <-
    list(aav2020 = as.name("fichier_epci_extrait"))
  expect_error(verifier_contrat_registre_agregats(fautif),
               "non attestée", fixed = TRUE)
  # `extractions_brut` : forme exacte — liste nommée de symboles, noms au
  # registre des sources, disjoints des `sources_brut` (une source lue via
  # l'extraction ne se déclare pas aussi en lecture directe du zip), et
  # chaque cible nommée est un ARGUMENT du builder du brut (le graphe la
  # lui passe par ce nom).
  fautif <- agregats
  fautif$logement_stock$extractions_brut <- "fichier_epci_extrait"
  expect_error(verifier_contrat_registre_agregats(fautif),
               "extractions_brut doit être", fixed = TRUE)
  fautif <- agregats
  fautif$logement_stock$extractions_brut <-
    list(epci = as.name("fichier_epci_extrait"),
         epci = as.name("fichier_epci_extrait"))
  expect_error(verifier_contrat_registre_agregats(fautif),
               "extractions_brut doit être", fixed = TRUE)
  fautif <- agregats
  fautif$logement_stock$extractions_brut <-
    list(epci = "fichier_epci_extrait")
  expect_error(verifier_contrat_registre_agregats(fautif),
               "extractions_brut doit être", fixed = TRUE)
  fautif <- agregats
  fautif$logement_stock$extractions_brut <-
    list(source_inexistante = as.name("fichier_epci_extrait"))
  expect_error(verifier_contrat_registre_agregats(fautif),
               "extractions_brut hors registre", fixed = TRUE)
  fautif <- agregats
  fautif$effectifs_salaries$sources_brut <-
    c(as.character(MANIFEST_FLORES$id), "epci")
  expect_error(verifier_contrat_registre_agregats(fautif),
               "se recoupent", fixed = TRUE)
  fautif <- agregats
  fautif$logement_stock$extractions_brut <-
    list(epci = as.name("cible_sans_argument"))
  expect_error(verifier_contrat_registre_agregats(fautif),
               "sans argument", fixed = TRUE)
  # #1450 PR2 (revue #1451) : les VALEURS d'extraction sont uniques — deux
  # ids sur la même cible passeraient le graphe en silence sans cette garde.
  fautif <- agregats
  fautif$logement_stock$extractions_brut <-
    list(epci = as.name("fichier_epci_extrait"),
         logements = as.name("fichier_epci_extrait"))
  expect_error(verifier_contrat_registre_agregats(fautif),
               "dupliquée", fixed = TRUE)
  # #1450 PR2 : une extraction sans membres déclarés (membres_extraction())
  # ne peut pas être câblée — consoenaf est au registre et attestée, mais
  # aucun membre n'y est déclaré (lecture directe du CSV).
  fautif <- agregats
  fautif$logement_stock$extractions_brut <-
    list(consoenaf = as.name("fichier_epci_extrait"))
  expect_error(verifier_contrat_registre_agregats(fautif),
               "sans membres déclarés", fixed = TRUE)

  # Entrée malformée au-delà de la première position (revue #1442 N3) :
  # refus NOMMÉ du contrat, jamais l'erreur brute de `$` — les gardes des
  # jumelles lisent toutes les entrées avant leur validation propre, donc
  # un vecteur atomique à la place d'une entrée faisait lever l'opérateur
  # lui-même. Les deux formes (valeur atomique, liste tronquée) refusent
  # par le même message d'entrée malformée.
  fautif <- agregats
  fautif$chomage <- "pas une entree"
  expect_error(verifier_contrat_registre_agregats(fautif),
               "entrée malformée", fixed = TRUE)
  fautif <- agregats
  fautif$enaf <- list(slug = "enaf")
  expect_error(verifier_contrat_registre_agregats(fautif),
               "entrée malformée", fixed = TRUE)

  # cible sans agrégateur (ou l'inverse) : refusé (nom et agrégateur vont
  # ensemble — l'ancienne entrée `mobilite` couche 1 seule n'existe plus).
  fautif <- agregats
  fautif$enaf$nom <- NULL
  expect_error(verifier_contrat_registre_agregats(fautif),
               "Contrat du registre des agrégats")
})

test_that("contrat des agrégats : l'exemption sources_brut vide exige le formal raccordement_raccordement", {
  agregats <- registre_agregats()
  # l'entrée réelle raccordement passe : son builder déclare le trait câblé
  expect_true("raccordement_raccordement" %in%
    names(formals(getFromNamespace("construire_brut_raccordement", "lusk"))))
  expect_true(isTRUE(verifier_contrat_registre_agregats(agregats)))
  # un drapeau raccordement = TRUE ne suffit pas : un builder SANS le formal
  # câblé, sans sources_brut ni extractions_brut, ne lirait rien du tout
  fautif <- agregats
  fautif$raccordement$brut_builder <- "construire_brut_offre_tc"
  expect_true(isTRUE(fautif$raccordement$raccordement))
  expect_identical(fautif$raccordement$sources_brut, character(0))
  expect_null(fautif$raccordement$extractions_brut)
  expect_error(verifier_contrat_registre_agregats(fautif),
               "sources_brut vide sans extractions_brut", fixed = TRUE)
})
