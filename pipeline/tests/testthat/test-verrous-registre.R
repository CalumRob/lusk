# Registre plat des verrous (issue #1424 S5) -------------------------------------
# `registre_verrous()` (verrous_registre.R) remplace l'imbrication par thème
# VERIFICATIONS_RUN de _targets.R : UNE entrée plate par verrou (slug, vérifieur
# nommé, arguments explicites, sources d'attribution explicites, dépendances de
# cibles explicites), assemblée à l'appel comme les autres registres. Aucune
# clé de thème : la sélection d'un run ciblé (par noms de cibles, #1424 S6)
# se dérive des dépendances déclarées, jamais d'une étiquette de thème.
# Les commandes des verrous restent BYTE-IDENTIQUES à origin/main (avant S5) :
# les gabarits épinglés ci-dessous ont été capturés sur le manifeste du graphe
# complet avant le refactoring (cache/sortie de la lecture structurelle
# remplacés par des jetons) — sauf `verif_mobilite_e2e`, qui perd son argument
# cache le 2026-12-13 avec la partie payload v1 retirée du verrou (#1363), et
# les verrous ex-économie scindés par sujet en #1424 S7 P3 (economie_e2e
# supprimé, quatre verrous de bloc à commandes nouvelles épinglées ci-dessous)
# et le verrou programmes scindé en #1424 S7 P4 (programmes supprimé,
# membres_programmes + subventions sur leurs bruts, commandes nouvelles) ;
# les verrous milieux renommés au contenu en #1424 S7 P5 (consoenaf,
# serie_historique) et milieux_agregats scindé en enaf + artificialisation
# (chacun sur son brut + le bracket tracé, commandes nouvelles épinglées).

slugs_attendus <- c(
  "passage_cog", "amenagements_cyclables", "raccordement",
  "voitures_menage", "reseaux", "surface_routiere", "offre_tc",
  "offre_cyclable", "stationnement", "ravitaillement",
  "consoenaf", "serie_historique",
  "enaf", "artificialisation", "chomage", "eco_activites", "effectifs_salaries",
  "structure_etablissements", "subventions", "membres_programmes", "aedar"
)

sources_attendues <- list(
  # #1363 PR3 : les verrous mobilité par sujet — sources resserrées à leur
  # agrégat / leur brut (l'ancienne attribution à 15 ids de mobilite_e2e meurt
  # avec lui). Le verrou raccordement reçoit les deux sources projetées de son
  # agrégat (provenance), plus de sentinelle published.
  passage_cog = c("cog_passage"),
  amenagements_cyclables = c("amenagements_cyclables", "cog_passage"),
  raccordement = c("sncf_voyageurs", "dila_bdl"),
  voitures_menage = c("logements"),
  reseaux = c("osm_reseaux", "amenagements_cyclables", "communes_limites",
              "cog_passage", "serie_historique"),
  surface_routiere = c("communes_limites",
                       "ocsge_artificialisation_22_2025",
                       "ocsge_artificialisation_29_2024",
                       "ocsge_artificialisation_35_2023",
                       "ocsge_artificialisation_56_2024"),
  offre_tc = c("korrigo", "aedar_adresses"),
  offre_cyclable = c("amenagements_cyclables", "cog_passage",
                     "serie_historique"),
  stationnement = c("stationnement-velo", "osm_reseaux", "communes_limites",
                    "serie_historique"),
  ravitaillement = c("bornes-recharges", "bpe_b316", "serie_historique"),
  consoenaf = c("consoenaf"),
  serie_historique = c("serie_historique"),
  # #1424 S7 P5 : sources resserrées au sujet de chaque verrou ex-milieux —
  # epci est ici une vraie source du registre lue via les bruts, pas la
  # sentinelle d'argument (exclue partout ailleurs, cf. mobilite_e2e) ;
  # l'union des deux = les 14 ids de l'ancien milieux_agregats.
  enaf = c("epci", "consoenaf", "serie_historique"),
  artificialisation = c(
    "epci", "serie_historique", "ocsge_artificialisation_22_2021",
    "ocsge_artificialisation_22_2025", "ocsge_artificialisation_29_2021",
    "ocsge_artificialisation_29_2024", "ocsge_artificialisation_35_2020",
    "ocsge_artificialisation_35_2023", "ocsge_artificialisation_56_2022",
    "ocsge_artificialisation_56_2024", "ocsge_patch_correctif_22",
    "ocsge_patch_correctif_29", "ocsge_patch_correctif_56"
  ),
  # #1424 S7 P3 : sources resserrées au sujet de chaque verrou de bloc.
  chomage = c("rp_chomage"),
  eco_activites = c("sirene_snapshot"),
  effectifs_salaries = c("flores_a38", "flores_a88"),
  structure_etablissements = c("sirene_snapshot"),
  # #1424 S7 P4 : sources resserrées au sujet de chaque verrou ex-programmes.
  subventions = c("subventions_scdl"),
  membres_programmes = c("acv", "pvd", "crte", "territoires_industrie", "ort"),
  # #1363 PR4 : le verrou aedar attribue ses quatre agrégats territoriaux.
  aedar = as.character(MANIFEST_AEDAR$id)
)

entree_par_slug <- function(registre, slug) {
  registre[[match(slug, vapply(registre, function(e) e$slug, character(1)))]]
}

test_that("le registre plat déclare les 21 verrous, slugs uniques, sans clé de thème", {
  registre <- registre_verrous()
  slugs <- vapply(registre, function(e) e$slug, character(1))
  expect_identical(slugs, slugs_attendus)
  expect_identical(anyDuplicated(slugs), 0L)
  expect_length(registre, 21L)
  # Garde de RETRAIT sur les slugs HISTORIQUES des verrous économie
  # (S7 P3) : épinglés tels quels, jamais renommés aux slugs courants.
  expect_false(any(c("economie_chomage", "economie_eco_activites",
                     "economie_e2e") %in% slugs))
  # Garde de RETRAIT sur le slug HISTORIQUE du verrou programmes
  # (#1424 S7 P4) : épinglé tel quel, jamais renommé au slug courant —
  # le verrou d'adhésions vit sous `membres_programmes`.
  expect_false("programmes" %in% slugs)
  # Garde de RETRAIT sur les slugs HISTORIQUES des verrous mobilité
  # (#1363 PR3) : épinglés tels quels, jamais réutilisés sous leurs noms
  # historiques — les sujets vivent sous passage_cog, amenagements_cyclables,
  # raccordement et les sept verrous par sujet.
  expect_false(any(c("mobilite_passage_cog", "mobilite_amenagements",
                     "mobilite_raccordement", "mobilite_e2e") %in% slugs))
  # Garde de RETRAIT sur les slugs HISTORIQUES des verrous milieux
  # (#1424 S7 P5) : épinglés tels quels, jamais renommés aux slugs courants.
  expect_false(any(c("milieux_consoenaf", "milieux_serie_historique",
                     "milieux_agregats") %in% slugs))
  for (entree in registre) {
    expect_identical(
      names(entree),
      c("slug", "verifier", "donnees", "args", "sources", "deps", "published"),
      info = entree$slug
    )
    expect_false("theme" %in% names(entree), info = entree$slug)
    # le vérifieur nommé par le registre existe : le graphe l'appelle par
    # symbole (as.name), un nom fautif échouerait au run, pas ici.
    expect_true(is.function(getFromNamespace(entree$verifier, "lusk")),
                info = paste(entree$slug, entree$verifier))
    expect_true(nzchar(entree$verifier), info = entree$slug)
    # dépendances explicites : non vides, uniques, et chaque dépendance est
    # réellement consommée (donnée ou argument) — jamais une dépendance dormante.
    expect_true(length(entree$deps) >= 1L, info = entree$slug)
    expect_identical(anyDuplicated(entree$deps), 0L, info = entree$slug)
    if (!is.null(entree$donnees)) {
      expect_true(entree$donnees %in% entree$deps, info = entree$slug)
    }
  }
  # assemblage à l'appel, déterministe (même discipline que sources_registre).
  expect_identical(registre_verrous(), registre)
  # la seule conversion id -> suffixe de cible vit dans le paquet, partagée
  # par le contrat ci-dessus et par symbole_fichier du graphe (revue #1436 N-3).
  expect_true(is.function(getFromNamespace("suffixe_source_cible", "lusk")))
  expect_identical(suffixe_source_cible("bornes-recharges"), "bornes_recharges")
})

test_that("les sources d'attribution sont explicites, du registre, sentinelles exclues", {
  registre <- registre_verrous()
  ids_registre <- sources_registre()$id
  for (slug in slugs_attendus) {
    entree <- entree_par_slug(registre, slug)
    expect_identical(entree$sources, sources_attendues[[slug]], info = slug)
    expect_true(all(entree$sources %in% ids_registre), info = slug)
    # ordre inchangé = ordre du vecteur d'attribution dans la commande du
    # graphe (épinglé aussi par les gabarits ci-dessous).
    expect_false("published" %in% entree$sources, info = slug)
    expect_false("cache" %in% entree$sources, info = slug)
    expect_false("raccordement" %in% entree$sources, info = slug)
  }
  # la sentinelle epci (fichier_epci_extrait) n'entre jamais en attribution
  # via un argument : seuls les bruts dont les sources la déclarent la
  # portent comme source réelle (enaf/artificialisation, épinglés ci-dessus).
  expect_false("epci" %in% entree_par_slug(registre, "raccordement")$sources)
  expect_false("epci" %in% entree_par_slug(registre, "chomage")$sources)
  expect_false("epci" %in% entree_par_slug(registre, "membres_programmes")$sources)
})

test_that("le contrat du registre refuse un registre fautif bruyamment", {
  registre <- registre_verrous()
  expect_true(isTRUE(verifier_contrat_registre_verrous(registre)))

  fautif <- registre
  fautif[[2L]]$slug <- fautif[[1L]]$slug
  expect_error(verifier_contrat_registre_verrous(fautif),
               "Contrat du registre des verrous")

  fautif <- registre
  fautif[[1L]]$sources <- "source_inexistante"
  expect_error(verifier_contrat_registre_verrous(fautif),
               "Contrat du registre des verrous")

  # la sentinelle historique "epci" comme valeur d'argument résoudrait vers
  # fichier_epci (le zip), jamais vers l'extrait : refusée, la cible
  # fichier_epci_extrait se déclare par son nom.
  fautif <- registre
  rang <- match("chomage", vapply(fautif, function(e) e$slug, character(1)))
  fautif[[rang]]$args$base_epci <- "epci"
  expect_error(verifier_contrat_registre_verrous(fautif),
               "Contrat du registre des verrous")

  # l'argument "published" exige le nom du parquet publié explicite — plus
  # aucun verrou n'utilise la sentinelle depuis la suppression de la moitié
  # payload de mobilite_raccordement (#1363 PR3), la règle du contrat reste
  # testée sur une entrée fabriquée.
  fautif <- registre
  rang <- match("amenagements_cyclables",
                vapply(fautif, function(e) e$slug, character(1)))
  fautif[[rang]]$args$payload <- "published"
  fautif[[rang]]$published <- NULL
  expect_error(verifier_contrat_registre_verrous(fautif),
               "Contrat du registre des verrous")

  # Revue #1436 S-1 (symétrie des dépendances) : un argument source exige sa
  # cible fichier_<id> dans deps — sinon la sélection câblerait un verrou
  # référençant une cible absente du graphe restreint. Forme exacte de la
  # sonde de la revue (donnees/deps remplacés, args conservé) : elle est
  # refusée par le garde des FORMELS, qui précède celui des deps (le message
  # épinglé ci-dessous isole ce garde ; la symétrie deps elle-même est
  # épinglée par la forme isolée suivante).
  fautif <- registre
  rang <- match("consoenaf",
                vapply(fautif, function(e) e$slug, character(1)))
  fautif[[rang]]$donnees <- "brut_enaf"
  fautif[[rang]]$deps <- "brut_enaf"
  expect_error(verifier_contrat_registre_verrous(fautif),
               "formels du vérifieur", fixed = TRUE)
  # forme isolée (seule la règle deps peut refuser) :
  fautif <- registre
  rang <- match("consoenaf",
                vapply(fautif, function(e) e$slug, character(1)))
  fautif[[rang]]$deps <- "fichier_epci_extrait"
  expect_error(verifier_contrat_registre_verrous(fautif),
               "exige la cible fichier_consoenaf dans deps", fixed = TRUE)
  # symétrique attribution : un argument source direct doit figurer dans
  # sources (l'ancienne dérivation l'y mettait toujours).
  fautif <- registre
  rang <- match("consoenaf",
                vapply(fautif, function(e) e$slug, character(1)))
  fautif[[rang]]$sources <- character(0)
  expect_error(verifier_contrat_registre_verrous(fautif),
               "absent de sources", fixed = TRUE)
  # dépendance dormante : déclarée mais jamais consommée.
  fautif <- registre
  rang <- match("consoenaf",
                vapply(fautif, function(e) e$slug, character(1)))
  fautif[[rang]]$deps <- c("fichier_consoenaf", "brut_enaf")
  expect_error(verifier_contrat_registre_verrous(fautif),
               "non consommée", fixed = TRUE)
  # argument hors de toute classe (ni source, ni cible déclarée, ni sentinelle) :
  # le message épinglé isole le garde de classification (revue #1436, delta).
  fautif <- registre
  rang <- match("consoenaf",
                vapply(fautif, function(e) e$slug, character(1)))
  fautif[[rang]]$args$fichier <- "cible_inexistante"
  expect_error(verifier_contrat_registre_verrous(fautif),
               "ni source du registre", fixed = TRUE)
  # argument cible retiré de deps (base_epci de chomage sans sa cible).
  fautif <- registre
  rang <- match("chomage",
                vapply(fautif, function(e) e$slug, character(1)))
  fautif[[rang]]$deps <- "brut_chomage"
  expect_error(verifier_contrat_registre_verrous(fautif),
               "Contrat du registre des verrous")
  # vérifieur inexistant du namespace (revue #1436 N-1) : le contrat refuse,
  # plus seulement les tests — le message épinglé isole le garde d'existence
  # (sans lui, le garde des formels refuserait avec un message trompeur).
  fautif <- registre
  fautif[[1L]]$verifier <- "verifier_inexistant_reel"
  expect_error(verifier_contrat_registre_verrous(fautif),
               "vérifieur inexistant", fixed = TRUE)
  # noms d'arguments ≠ formels du vérifieur (revue #1436 N-1).
  fautif <- registre
  rang <- match("consoenaf",
                vapply(fautif, function(e) e$slug, character(1)))
  names(fautif[[rang]]$args) <- "zip"
  expect_error(verifier_contrat_registre_verrous(fautif),
               "Contrat du registre des verrous")
})

# Sélection dérivée des dépendances (unité, grappe_verrous de _targets.R) -------
charger_pieces_verrous <- function() {
  env <- charger_pieces_graphe(
    c("symbole_fichier", "grappe_verrous"))
  assign("tar_target_raw", get("tar_target_raw", asNamespace("targets")),
         envir = env)
  env
}

noms_verifs_cables <- function(cibles_existantes) {
  env <- charger_pieces_verrous()
  cibles <- env$grappe_verrous(
    registre_verrous(), cibles_existantes = cibles_existantes,
    cache = "cache-test", sortie = "sortie-test")
  vapply(cibles, function(t) t$name, character(1))
}

test_that("la sélection d'un grappe restreint se dérive des dépendances déclarées", {
  registre <- registre_verrous()
  toutes_deps <- unique(unlist(lapply(registre, function(e) e$deps),
                               use.names = FALSE))
  expect_identical(
    noms_verifs_cables(toutes_deps),
    paste0("verif_", slugs_attendus)
  )
  # les quatre blocs seuls : leurs bruts + l'extrait EPCI suffisent aux
  # quatre verrous par sujet, et à aucun autre (les verrous ex-programmes
  # restent gated : leurs bruts n'existent que sur le run complet).
  expect_identical(
    noms_verifs_cables(c("brut_chomage", "brut_sirene",
                         "brut_effectifs_salaries",
                         "fichier_epci_extrait")),
    paste0("verif_", c("chomage", "eco_activites", "effectifs_salaries",
                       "structure_etablissements"))
  )
  # un seul bloc présent ne câble que SON verrou (sélection chirurgicale).
  expect_identical(
    noms_verifs_cables(c("brut_chomage", "fichier_epci_extrait")),
    "verif_chomage"
  )
  # série historique partagée (population + ex-milieux) : le verrou ne lit que
  # la cible d'extraction fichier_serie_historique_extrait — il existe dès
  # que cette cible existe, sans
  # étiquette de thème (comportement dérivé des dépendances, S5).
  expect_identical(
    noms_verifs_cables(c("brut_population", "fichier_serie_historique_extrait",
                         "fichier_epci", "fichier_epci_extrait")),
    "verif_serie_historique"
  )
  # #1363 PR3 : un agrégat mobilité présent ne câble que SON verrou par
  # sujet ; passage_cog et amenagements_cyclables restent sur leurs fichiers
  # d'extraction (#1450 PR2) ; les verrous sans leur agrégat tombent.
  expect_identical(
    noms_verifs_cables(c("fichier_cog_passage_extrait",
                         "fichier_amenagements_cyclables")),
    paste0("verif_", c("passage_cog", "amenagements_cyclables"))
  )
  expect_identical(
    noms_verifs_cables(c("agregats_voitures_menage")),
    "verif_voitures_menage"
  )
  # #1480 delta item 3 : ravitaillement dépend aussi de la référence et des
  # deux formes publiées qu'il relit — sans elles, le verrou n'est pas câblé.
  expect_identical(
    noms_verifs_cables(c("agregats_ravitaillement", "brut_bornes",
                         "brut_stations_service")),
    character(0)
  )
  expect_identical(
    noms_verifs_cables(c("agregats_ravitaillement", "brut_bornes",
                         "brut_stations_service",
                         "forme_reference_territoires",
                         "forme_bornes_ev_par_station_service",
                         "forme_stations_service_1000")),
    "verif_ravitaillement"
  )
  # #1363 PR4 / #1522 : le verrou aedar exige son brut épinglé, la référence et
  # les cinq formes publiées qu'il relit — sans l'une d'elles, pas de câblage.
  expect_identical(
    noms_verifs_cables(c("brut_aedar_agregats", "forme_reference_territoires",
                         "forme_aedar_part", "forme_aedar_moyenne")),
    character(0)
  )
  expect_identical(
    noms_verifs_cables(c("brut_aedar_agregats", "forme_reference_territoires",
                         "forme_aedar_part", "forme_aedar_moyenne",
                         "forme_aedar_distribution")),
    character(0)
  )
  expect_identical(
    noms_verifs_cables(c("brut_aedar_agregats", "forme_reference_territoires",
                         "forme_aedar_part", "forme_aedar_moyenne",
                         "forme_aedar_distribution", "forme_aedar_volume",
                         "forme_aedar_diversite")),
    "verif_aedar"
  )
  # cibles_existantes est REQUIS (revue #1436 N-5) : l'oublier est une erreur
  # bruyante, jamais zéro verrou câblé en silence.
  env <- charger_pieces_verrous()
  expect_error(env$grappe_verrous(registre_verrous(),
                                  cache = "cache-test",
                                  sortie = "sortie-test"))
})

# Graphe réel : 20 verrous, commandes épinglées -----------------------------
commandes_verrous_attendues <- function() {
  suffixe <- ',"<<CACHE>>","<<SORTIE>>")'
  list(
    verif_passage_cog = paste0(
      'verifier_avec_attribution(verifier_passage_cog_reel,',
      'list(chemin_cog_extrait=fichier_cog_passage_extrait),"cog_passage"',
      suffixe),
    verif_amenagements_cyclables = paste0(
      'verifier_avec_attribution(verifier_amenagements_cyclables_reel,',
      'list(parquet=fichier_amenagements_cyclables,',
      'chemin_cog_extrait=fichier_cog_passage_extrait),',
      'c("amenagements_cyclables","cog_passage")', suffixe),
    verif_raccordement = paste0(
      'verifier_avec_attribution(verifier_raccordement_reel,',
      'list(donnees=agregats_raccordement),',
      'c("sncf_voyageurs","dila_bdl")', suffixe),
    verif_voitures_menage = paste0(
      'verifier_avec_attribution(verifier_voitures_menage_reel,',
      'list(donnees=agregats_voitures_menage),"logements"', suffixe),
    verif_reseaux = paste0(
      'verifier_avec_attribution(verifier_reseaux_reel,',
      'list(donnees=agregats_reseaux),',
      'c("osm_reseaux","amenagements_cyclables","communes_limites",',
      '"cog_passage","serie_historique")', suffixe),
    verif_surface_routiere = paste0(
      'verifier_avec_attribution(verifier_surface_routiere_reel,',
      'list(donnees=agregats_surface_routiere),',
      'c("communes_limites","ocsge_artificialisation_22_2025",',
      '"ocsge_artificialisation_29_2024","ocsge_artificialisation_35_2023",',
      '"ocsge_artificialisation_56_2024")', suffixe),
    verif_offre_tc = paste0(
      'verifier_avec_attribution(verifier_offre_tc_reel,',
      'list(donnees=agregats_offre_tc,brut_offre_tc=brut_offre_tc),',
      'c("korrigo","aedar_adresses")', suffixe),
    verif_offre_cyclable = paste0(
      'verifier_avec_attribution(verifier_offre_cyclable_reel,',
      'list(donnees=agregats_offre_cyclable),',
      'c("amenagements_cyclables","cog_passage","serie_historique")',
      suffixe),
    verif_stationnement = paste0(
      'verifier_avec_attribution(verifier_stationnement_reel,',
      'list(donnees=agregats_stationnement,',
      'brut_stationnement=brut_stationnement),',
      'c("stationnement-velo","osm_reseaux","communes_limites",',
      '"serie_historique")', suffixe),
    verif_ravitaillement = paste0(
      'verifier_avec_attribution(verifier_ravitaillement_reel,',
      'list(donnees=agregats_ravitaillement,brut_bornes=brut_bornes,',
      'brut_stations_service=brut_stations_service,',
      'reference=forme_reference_territoires,',
      'forme_bornes_ev_par_station_service=',
      'forme_bornes_ev_par_station_service,',
      'forme_stations_service_1000=forme_stations_service_1000),',
      'c("bornes-recharges","bpe_b316","serie_historique")', suffixe),
    verif_consoenaf = paste0(
      'verifier_avec_attribution(verifier_consoenaf_reel,',
      'list(fichier=fichier_consoenaf),"consoenaf"', suffixe),
    verif_serie_historique = paste0(
      'verifier_avec_attribution(verifier_serie_historique_reel,',
      'list(chemin_serie_extrait=fichier_serie_historique_extrait),',
      '"serie_historique"', suffixe),
    # #1424 S7 P5 : les deux verrous ex-milieux scindés reçoivent leur brut
    # (donnees=) et le brut du bracket tracé (bracket=), sources resserrées.
    verif_enaf = paste0(
      'verifier_avec_attribution(verifier_enaf_reel,',
      'list(donnees=brut_enaf,bracket=brut_population_bracket),',
      'c("epci","consoenaf","serie_historique")', suffixe),
    verif_artificialisation = paste0(
      'verifier_avec_attribution(verifier_artificialisation_reel,',
      'list(donnees=brut_artificialisation,',
      'bracket=brut_population_bracket),',
      'c("epci","serie_historique",',
      '"ocsge_artificialisation_22_2021","ocsge_artificialisation_22_2025",',
      '"ocsge_artificialisation_29_2021","ocsge_artificialisation_29_2024",',
      '"ocsge_artificialisation_35_2020","ocsge_artificialisation_35_2023",',
      '"ocsge_artificialisation_56_2022","ocsge_artificialisation_56_2024",',
      '"ocsge_patch_correctif_22","ocsge_patch_correctif_29",',
      '"ocsge_patch_correctif_56")', suffixe),
    # #1424 S7 P3 : quatre verrous par bloc (l'ancien economie_e2e est
    # supprimé, ses assertions d'agrégats vivent dans chaque verrou de bloc).
    verif_chomage = paste0(
      'verifier_avec_attribution(verifier_chomage_reel,',
      'list(donnees=brut_chomage,base_epci=fichier_epci_extrait),',
      '"rp_chomage"', suffixe),
    verif_eco_activites = paste0(
      'verifier_avec_attribution(verifier_eco_activites_reel,',
      'list(donnees=brut_sirene,base_epci=fichier_epci_extrait),',
      '"sirene_snapshot"', suffixe),
    verif_effectifs_salaries = paste0(
      'verifier_avec_attribution(verifier_effectifs_salaries_reel,',
      'list(donnees=brut_effectifs_salaries,base_epci=fichier_epci_extrait),',
      'c("flores_a38","flores_a88")', suffixe),
    verif_structure_etablissements = paste0(
      'verifier_avec_attribution(verifier_structure_etablissements_reel,',
      'list(donnees=brut_sirene,base_epci=fichier_epci_extrait),',
      '"sirene_snapshot"', suffixe),
    # #1424 S7 P4 : les deux verrous ex-programmes reçoivent leur brut
    # (donnees=) — subventions gagne le brut SCDL, membres_programmes
    # remplace programmes sur le brut ANCT, sources resserrées au sujet.
    verif_subventions = paste0(
      'verifier_avec_attribution(verifier_subventions_reel,',
      'list(donnees=brut_subventions,base_epci=fichier_epci_extrait),',
      '"subventions_scdl"', suffixe),
    verif_membres_programmes = paste0(
      'verifier_avec_attribution(verifier_membres_programmes_reel,',
      'list(donnees=brut_membres_programmes,base_epci=fichier_epci_extrait),',
      'c("acv","pvd","crte","territoires_industrie","ort")',
      suffixe),
    # #1363 PR4 / #1522 : le verrou aedar sur le brut épinglé + les cinq formes.
    verif_aedar = paste0(
      'verifier_avec_attribution(verifier_aedar_reel,',
      'list(donnees=brut_aedar_agregats,',
      'reference=forme_reference_territoires,',
      'forme_aedar_part=forme_aedar_part,',
      'forme_aedar_moyenne=forme_aedar_moyenne,',
      'forme_aedar_distribution=forme_aedar_distribution,',
      'forme_aedar_volume=forme_aedar_volume,',
      'forme_aedar_diversite=forme_aedar_diversite),',
      'c("aedar_aggregate_commune","aedar_aggregate_epci",',
      '"aedar_aggregate_departement","aedar_aggregate_region")',
      suffixe)
  )
}

normaliser_commande_verif <- function(commande) {
  chemins <- entree_graphe_structure()$chemins
  x <- gsub("\\s+", "", commande)
  x <- gsub("\\\\+", "/", x)
  x <- gsub(gsub("\\", "/", chemins$cache, fixed = TRUE), "<<CACHE>>", x,
            fixed = TRUE)
  x <- gsub(gsub("\\", "/", chemins$sortie, fixed = TRUE), "<<SORTIE>>", x,
            fixed = TRUE)
  x
}

test_that("le graphe complet câble les 21 verrous aux commandes épinglées (mobilité par sujet #1363 PR3, aedar #1363 PR4, blocs S7 P3, ex-programmes S7 P4, ex-milieux S7 P5)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  manifeste <- manifeste_graphe()
  noms <- manifeste$name
  expect_identical(anyDuplicated(noms), 0L)
  expect_setequal(grep("^verif_", noms, value = TRUE),
                  paste0("verif_", slugs_attendus))

  # chaque dépendance déclarée est une vraie cible du graphe complet.
  for (entree in registre_verrous()) {
    expect_true(all(entree$deps %in% noms),
                info = paste(entree$slug, ":",
                             paste(setdiff(entree$deps, noms),
                                   collapse = ",")))
  }

  attendues <- commandes_verrous_attendues()
  for (nom in names(attendues)) {
    commande <- manifeste$command[manifeste$name == nom]
    expect_identical(length(commande), 1L, info = nom)
    expect_identical(normaliser_commande_verif(commande), attendues[[nom]],
                     info = nom)
  }
})

test_that("les verrous du run léger sont ceux dont tout l'amont est défini (S6)", {
  # L'ancien run restreint ne câblait que les verrous de ses blocs ; la
  # sélection vit désormais dans cibles_cron() (graphe_cron.R) : les verrous
  # du run léger sont exactement ceux dont les dépendances déclarées sont
  # définies par les agrégats légers et le référentiel partagé (les quatre
  # verrous de bloc depuis #1424 S7 P3, economie_e2e supprimé).
  verrous_legers <- grep("^verif_", cibles_cron(), value = TRUE)
  expect_setequal(verrous_legers,
                  c("verif_chomage", "verif_eco_activites",
                    "verif_effectifs_salaries",
                    "verif_structure_etablissements",
                    "verif_serie_historique"))
  # les verrous ex-programmes restent hors du run léger, comme avant.
  expect_false(any(c("verif_membres_programmes", "verif_subventions") %in%
                       verrous_legers))
  # les verrous ex-milieux restent hors du run léger (leurs bruts ne sont
  # pas définis par les agrégats légers) — seul verif_serie_historique y
  # entre, par sa seule dépendance d'extraction (#1450 PR2).
  expect_false(any(c("verif_consoenaf", "verif_enaf",
                     "verif_artificialisation", "verif_aedar") %in%
                     verrous_legers))
})

test_that("verif_serie_historique ne dépend que de fichier_serie_historique_extrait (revue #1436 N-4, S6 ; #1450 PR2)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)

  # Épinglé sur le graphe RÉEL : la série historique est une source partagée
  # population/ex-milieux et ce verrou ne lit que le membre extrait
  # (cible d'extraction, #1450 PR2) — sa sélection se dérive de ses
  # dépendances déclarées, sans étiquette de thème ; il est donc aussi dans
  # la liste du run léger.
  reseau <- reseau_graphe()
  aretes <- reseau$edges
  stems <- reseau$vertices$name[reseau$vertices$type == "stem"]
  deps <- intersect(
    unique(aretes$from[aretes$to == "verif_serie_historique"]),
    stems)
  expect_setequal(deps, "fichier_serie_historique_extrait")
  expect_true("verif_serie_historique" %in% cibles_cron())
})
