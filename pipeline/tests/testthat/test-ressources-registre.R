# Registre des ressources et grappe généralisée des formes (issue #1424 S3) -
# `registre_ressources()` / `registre_agregats()` (ressources_registre.R)
# portent les faits de câblage que les ex-vecteurs `RESSOURCES_<THÈME>`
# répétaient par producteur : id, builder par symbole (`ressource_<id>`),
# agrégat tranché, table des vintages. Deux portes, aucune donnée réelle :
# le contrat du registre (exact-cover des 21 ressources expédiées, builders
# existants) et la structure du VRAI graphe (une cible `forme_<id>` par
# entrée, aucun doublon, sélection ciblée chirurgicale).

test_that("le registre déclare exactement les 21 ressources expédiées, dans l'ordre par slug", {
  attendu <- list(
    habitat = c("mix_logements", "statut", "age_du_bati", "type",
                "part_passoires", "distribution_dpe", "prix_m2"),
    demographie = c("densite", "structure_age", "evolution_population",
                    "taille_menages", "taux_solde_naturel",
                    "taux_solde_migratoire", "population"),
    economie = c("effectifs_salaries", "chomage", "eco_activites",
                 "structure_etablissements"),
    milieux = c("artif_par_habitant", "conso_enaf_annuel",
                "part_surface_consoenaf")
  )
  for (slug in names(attendu)) {
    expect_identical(ids_ressources_registre(slug), attendu[[slug]],
                     info = slug)
  }
  toutes <- unlist(attendu, use.names = FALSE)
  expect_length(toutes, 21L)
  expect_identical(ids_ressources_registre(), toutes)
  expect_identical(anyDuplicated(toutes), 0L)
})

test_that("chaque entrée porte id, builder par symbole, agrégat et vintages — builder existant", {
  registre <- registre_ressources()
  agregats <- registre_agregats()
  expect_identical(names(agregats),
                   c("habitat", "demographie", "economie", "milieux"))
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
    expect_identical(entree$vintages, paste0("vintages_table_", slug),
                     info = entree$id)
    expect_true(entree$id %in% ids_ressources_registre(slug), info = entree$id)
  }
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
    habitat = list(nom = "agregats_habitat", brut = "brut_habitat",
                   agregateur = "construire_territoires_habitat"),
    demographie = list(nom = "agregats_demographie", brut = "brut_demographie",
                       agregateur = "build_territoires"),
    economie = list(nom = "agregats_economie", brut = "brut_economie",
                    agregateur = "construire_agregats_economie"),
    milieux = list(nom = "agregats_milieux", brut = "brut_milieux",
                   agregateur = "construire_territoires_milieux")
  )
  for (slug in names(attendus)) {
    entree <- agregats[[slug]]
    expect_identical(names(entree),
                     c("slug", "nom", "brut", "agregateur", "vintages",
                       "entrees"), info = slug)
    expect_identical(entree$slug, slug)
    expect_identical(entree$nom, attendus[[slug]]$nom, info = slug)
    expect_identical(entree$brut, attendus[[slug]]$brut, info = slug)
    expect_identical(entree$agregateur, attendus[[slug]]$agregateur,
                     info = slug)
    expect_true(is.function(getFromNamespace(entree$agregateur, "lusk")),
                info = slug)
    expect_identical(entree$vintages, paste0("vintages_table_", slug),
                     info = slug)
  }
  # seules les entrées supplémentaires tracées de l'économie (Q-E6) sont
  # déclarées, par symboles nommés ; les trois autres agrégats n'en ont pas.
  expect_identical(names(agregats$economie$entrees),
                   c("base_epci", "artefact", "correspondance"))
  expect_true(all(vapply(agregats$economie$entrees, is.symbol, logical(1))))
  expect_identical(as.character(agregats$economie$entrees$base_epci),
                   "base_epci_economie")
  expect_length(agregats$habitat$entrees, 0L)
  expect_length(agregats$demographie$entrees, 0L)
  expect_length(agregats$milieux$entrees, 0L)
})

test_that("le graphe complet déclare chaque forme du registre une fois, sans doublon de cible", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  noms <- manifeste_graphe()$name
  expect_identical(anyDuplicated(noms), 0L)
  ids <- ids_ressources_registre()
  expect_setequal(grep("^forme_", noms, value = TRUE),
                  c(paste0("forme_", ids), "forme_reference_territoires"))
  for (entree in registre_agregats()) {
    expect_identical(length(which(noms == entree$nom)), 1L, info = entree$nom)
    expect_identical(length(which(noms == entree$vintages)), 1L,
                     info = entree$vintages)
    expect_identical(length(which(noms == entree$brut)), 1L, info = entree$brut)
  }
})

test_that("une forme ciblée ne tire que son agrégat, la référence et ses sources (sélection chirurgicale)", {
  racine <- pkgload::pkg_path()
  withr::local_dir(racine)
  withr::local_envvar(LUSK_THEMES = "")

  reseau <- reseau_graphe()
  aretes <- reseau$edges
  stems <- reseau$vertices$name[reseau$vertices$type == "stem"]
  # clôture amont (from = dépendance, to = cible dépendante) restreinte aux
  # cibles du graphe : les sommets d'imports ne sont pas des cibles.
  amont <- function(cible) {
    vus <- cible
    file <- cible
    while (length(file)) {
      suivants <- setdiff(unique(aretes$from[aretes$to %in% file]), vus)
      vus <- c(vus, suivants)
      file <- suivants
    }
    intersect(vus, stems)
  }
  autres_slugs <- function(slug) setdiff(names(registre_agregats()), slug)

  # forme habitat : son brut, son agrégat, ses vintages, la référence —
  # jamais le brut/l'agrégat d'un autre producteur.
  amont_prix <- amont("forme_prix_m2")
  expect_true(all(c("agregats_habitat", "brut_habitat",
                    "vintages_table_habitat", "forme_reference_territoires",
                    "reference_canonique") %in% amont_prix))
  for (slug in autres_slugs("habitat")) {
    expect_false(any(c(paste0("brut_", slug), paste0("agregats_", slug),
                       paste0("vintages_table_", slug)) %in% amont_prix),
                 info = slug)
  }
  for (id in ids_ressources_registre("demographie")) {
    expect_false(paste0("forme_", id) %in% amont_prix, info = id)
  }

  # forme économie : ses entrées tracées (Q-E6) et son brut, jamais habitat.
  amont_chomage <- amont("forme_chomage")
  expect_true(all(c("agregats_economie", "brut_economie",
                    "base_epci_economie", "artefact_egss_economie",
                    "correspondance_naf_a17_economie",
                    "vintages_table_economie") %in% amont_chomage))
  expect_false(any(c("brut_habitat", "agregats_habitat") %in% amont_chomage))
})
