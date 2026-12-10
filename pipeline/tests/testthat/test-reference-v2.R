# Référence territoriale v2 — fichier Forme commune (#1358 PR1, sans base) :
# adaptateur depuis la référence canonique du producteur, écrivain/lecteur
# par paire Parquet + descripteur, version canonique SHA-256 et batterie de
# refus du validateur unique. Répertoire temporaire à chaque test : aucun
# accès au cache réel, aucune base (la publication en base est PR2).

# La référence canonique MINI, dans la forme de reference_territoires()
# (compute.R), délibérément mélangée. 8 territoires : l'EPCI 200000001
# couvre trois communes de deux départements (sa pluralité « 29 » arrive
# calculée du producteur — l'adaptateur ne la recalcule pas) ; 29083 est
# l'île sans EPCI ; les colonnes de libellés/classement source sont là pour
# prouver qu'elles ne sont jamais portées (R2).
reference_mini_1358 <- function() {
  tibble::tibble(
    territoire = c("29001", "53", "22002", "29", "29083",
                   "200000001", "22001", "22"),
    type = c("commune", "region", "commune", "departement", "commune",
             "epci", "commune", "departement"),
    nom = c("Brest", "Bretagne", "Andel", "Finistère", "Île-de-Sein",
            "CC Test", "Allineuc", "Côtes-d'Armor"),
    departement = c("29", NA, "22", "29", "29", "29", "22", "22"),
    epci = c("200000001", NA, "200000001", NA, NA, NA,
             "200000001", NA),
    classe_densite_code = c("1", NA, "5", NA, "7", NA, "7", NA),
    classe_densite_libelle_insee = c("Grands centres urbains", NA,
                                     "Bourgs ruraux", NA,
                                     "Rural à habitat très dispersé", NA,
                                     "Rural à habitat très dispersé", NA),
    classe_densite_libelle_public = c("grands centres urbains bretons", NA,
                                      "bourgs ruraux bretons", NA,
                                      "communes rurales à habitat très dispersé en Bretagne",
                                      NA,
                                      "communes rurales à habitat très dispersé en Bretagne",
                                      NA),
    littoral_code = c("C", NA, "NC", NA, "C", NA, "NC", NA),
    littoral_classement_source = c("Estuaire", NA, NA, NA, "Mer", NA,
                                   NA, NA)
  )
}

canon_mini_1358 <- function() {
  reference_v2_depuis_canonique(reference_mini_1358())
}

# Une copie mutée dont la version est retirée : le validateur atteint alors
# le contrôle structurel visé (la comparaison de version est la dernière).
mutee_1358 <- function(canon, terr_mod = NULL, desc_mod = NULL) {
  m <- canon
  if (!is.null(terr_mod)) m$territoires <- terr_mod(m$territoires)
  if (!is.null(desc_mod)) m$descripteur <- desc_mod(m$descripteur)
  m$descripteur$reference_version <- NULL
  m
}

test_that("l'adaptateur canonicalise l'ordre mélangé et dérive les cinq jeux", {
  canon <- canon_mini_1358()

  # Blocs de type puis id en collation C, positions 0-based denses.
  expect_identical(canon$territoires$territory_id,
                   c("22001", "22002", "29001", "29083",
                     "200000001", "22", "29", "53"))
  expect_identical(canon$territoires$reference_position, 0:7)
  expect_identical(names(canon$territoires), REFERENCE_V2_COLONNES)

  # L'île garde epci_id NA ; la pluralité du producteur est portée telle quelle.
  expect_true(is.na(canon$territoires$epci_id[
    canon$territoires$territory_id == "29083"]))
  expect_identical(canon$territoires$department_id[
    canon$territoires$territory_id == "200000001"], "29")

  # R2 : libellés et classement source jamais portés.
  expect_false(any(grepl("libelle|classement", names(canon$territoires))))

  jeux <- canon$descripteur$sets
  expect_identical(vapply(jeux, `[[`, "", "set_id"),
                   c("tous_territoires", "communes", "epci",
                     "departements", "region"))
  membres <- stats::setNames(lapply(jeux, `[[`, "membres"),
                             vapply(jeux, `[[`, "", "set_id"))
  expect_identical(membres$tous_territoires,
                   canon$territoires$territory_id)
  expect_identical(membres$communes, c("22001", "22002", "29001", "29083"))
  expect_identical(membres$epci, "200000001")
  expect_identical(membres$departements, c("22", "29"))
  expect_identical(membres$region, "53")

  # Une autre permutation de l'entrée donne la même forme canonique.
  autre <- reference_mini_1358()[8:1, ]
  expect_identical(reference_v2_depuis_canonique(autre), canon)
})

test_that("les cinq sources viennent des constantes existantes du paquet", {
  canon <- canon_mini_1358()
  sources <- canon$descripteur$sources
  ids <- vapply(sources, `[[`, "", "source_id")
  expect_length(sources, 5L)
  expect_setequal(ids, c("epci", "classe_densite_communale",
                         "classe_littorale_communale",
                         sub("\\.[^.]*$", "", EPCI_GEO_API_FICHIER),
                         sub("\\.[^.]*$", "", POPULATION_COMMUNES_FICHIER)))

  par_id <- function(id) sources[[match(id, ids)]]
  ligne_epci <- MANIFEST_DEMOGRAPHIE[MANIFEST_DEMOGRAPHIE$id == "epci", ]
  expect_identical(par_id("epci")$vintage_id, ligne_epci$vintage[[1]])
  expect_identical(par_id("epci")$observation_date,
                   as.Date(ligne_epci$date_reference[[1]]))
  expect_identical(par_id("epci")$license, ligne_epci$licence[[1]])
  expect_true(is.na(par_id("epci")$publication_date))

  ligne_densite <- MANIFEST_CLASSES_DENSITE[
    MANIFEST_CLASSES_DENSITE$id == "classe_densite_communale", ]
  expect_identical(par_id("classe_densite_communale")$vintage_id,
                   ligne_densite$vintage[[1]])
  expect_identical(par_id("classe_densite_communale")$publication_date,
                   as.Date(ligne_densite$date_publication[[1]]))

  ligne_littoral <- MANIFEST_CLASSES_LITTORAL[
    MANIFEST_CLASSES_LITTORAL$id == "classe_littorale_communale", ]
  expect_identical(par_id("classe_littorale_communale")$vintage_id,
                   ligne_littoral$vintage[[1]])
  expect_true(is.na(par_id("classe_littorale_communale")$
                      observation_date))

  geo <- par_id(sub("\\.[^.]*$", "", EPCI_GEO_API_FICHIER))
  expect_true(grepl("^\\d{4}-\\d{2}-\\d{2}$",
                    format(geo$observation_date, "%Y-%m-%d")))
  expect_identical(geo$vintage_id,
                   format(geo$observation_date, "%Y-%m-%d"))
})

test_that("écrivain → lecteur : aller-retour identique, pose adressée par contenu", {
  repertoire <- tempfile("reference-1358-")
  canon <- canon_mini_1358()
  recu <- ecrire_reference_v2(canon, repertoire = repertoire)

  expect_identical(recu$reference_version,
                   canon$descripteur$reference_version)
  expect_identical(recu$territoires, 8L)
  expect_identical(recu$ensembles, 5L)
  expect_true(file.exists(recu$chemin))
  expect_true(file.exists(recu$descripteur_chemin))
  expect_identical(basename(recu$chemin), paste0(recu$hash, ".parquet"))
  expect_identical(
    trimws(readLines(file.path(repertoire, "reference_territoires",
                               "courant.txt"), warn = FALSE)[[1]]),
    recu$hash)
  expect_identical(sha256_fichier(c(recu$chemin, recu$descripteur_chemin)),
                   recu$hash)

  relu <- lire_reference_v2(recu$chemin)
  expect_identical(relu, canon)
})

test_that("version déterministe : même référence, même version et même hash", {
  canon <- canon_mini_1358()
  a <- ecrire_reference_v2(canon, repertoire = tempfile("ref-a-"))
  b <- ecrire_reference_v2(canon, repertoire = tempfile("ref-b-"))
  expect_identical(b$reference_version, a$reference_version)
  expect_identical(b$hash, a$hash)

  # Réécrire dans le même répertoire : jamais écraser, même hash.
  a2 <- ecrire_reference_v2(canon, repertoire = dirname(dirname(a$chemin)))
  expect_identical(a2$hash, a$hash)
  expect_identical(lire_reference_v2(a2$chemin), canon)
})

test_that("tout changement de fait change la version (nom, appartenance, jeu)", {
  canon <- canon_mini_1358()
  v0 <- canon$descripteur$reference_version
  expect_true(grepl("^[0-9a-f]{64}$", v0))
  expect_false(grepl("ec2d980c", v0, fixed = TRUE))

  # Nom seul.
  entree_nom <- reference_mini_1358()
  entree_nom$nom[entree_nom$territoire == "22001"] <- "Allineuc-sur-Mer"
  expect_false(identical(
    reference_v2_depuis_canonique(entree_nom)$descripteur$reference_version,
    v0))

  # Appartenance seule : la pluralité portée par la ligne EPCI.
  entree_app <- reference_mini_1358()
  entree_app$departement[entree_app$type == "epci"] <- "22"
  expect_false(identical(
    reference_v2_depuis_canonique(entree_app)$descripteur$reference_version,
    v0))

  # Appartenance seule : une commune quitte son EPCI (devient une île).
  entree_ile <- reference_mini_1358()
  entree_ile$epci[entree_ile$territoire == "22002"] <- NA_character_
  expect_false(identical(
    reference_v2_depuis_canonique(entree_ile)$descripteur$reference_version,
    v0))

  # Jeu seul : retirer le jeu région change la version, faits égaux par ailleurs.
  sans_region <- mutee_1358(canon, desc_mod = function(d) {
    d$sets <- d$sets[vapply(d$sets, `[[`, "", "set_id") != "region"]
    d
  })
  renormalisee <- normaliser_reference_v2(sans_region$territoires,
                                          sans_region$descripteur)
  expect_false(identical(renormalisee$descripteur$reference_version, v0))
})

test_that("le validateur refuse les formes structurellement fausses", {
  canon <- canon_mini_1358()
  terr <- canon$territoires
  pose <- function(i, colonne, valeur) {
    force(valeur)
    function(t) { t[[colonne]][i] <- valeur; t }
  }
  ligne <- function(id) match(id, terr$territory_id)

  # Type inconnu.
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "territory_type", "arrondissement"))),
    "territory_type inconnu")
  # Classifications obligatoires (R4) : absentes ou hors domaine.
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "density_class_code", NA_character_))),
    "sans classe de densité")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "density_class_code", "9"))),
    "hors domaine")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "littoral_code", NA_character_))),
    "sans code littoral")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "littoral_code", "L"))),
    "hors domaine")
  # Classification portée par un non-commune.
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("200000001"), "littoral_code", "C"))),
    "non-commune")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22"), "density_class_code", "3"))),
    "non-commune")
  # Intégrité référentielle interne des appartenances.
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "epci_id", "22002"))),
    "epci_id ne désignant aucun EPCI")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "department_id", "200000001"))),
    "department_id ne désignant aucun département")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "department_id", "35"))),
    "department_id ne désignant aucun département")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22"), "department_id", "29"))),
    "sans department_id égal")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("53"), "department_id", "22"))),
    "région portant")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("200000001"), "epci_id", "200000001"))),
    "EPCI portant un epci_id")
  # Identité et positions.
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22002"), "territory_id", "22001"))),
    "territory_id en doublon")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22002"), "reference_position", 99L))),
    "non dense")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "name", ""))),
    "non vides")
})

test_that("le validateur refuse les descripteurs faux (jeux, compte, version)", {
  canon <- canon_mini_1358()

  sans_jeu <- function(d, slug) {
    d$sets <- d$sets[vapply(d$sets, `[[`, "", "set_id") != slug]
    d
  }
  expect_error(valider_reference_v2(mutee_1358(canon, desc_mod = function(d) {
    d$sets[[2]]$membres <- rev(d$sets[[2]]$membres); d
  })), "hors de l'ordre")
  expect_error(valider_reference_v2(mutee_1358(canon, desc_mod = function(d) {
    d$sets[[2]]$membres <- c(d$sets[[2]]$membres, "99999"); d
  })), "hors de la référence")
  expect_error(valider_reference_v2(mutee_1358(canon, desc_mod = function(d) {
    d$sets[[2]]$membres <- c(d$sets[[2]]$membres, d$sets[[2]]$membres[[1]]); d
  })), "membre en doublon")
  expect_error(valider_reference_v2(mutee_1358(canon, desc_mod = function(d) {
    d$sets[[2]]$set_id <- "tous_territoires"; d
  })), "set_id en doublon")
  expect_error(valider_reference_v2(mutee_1358(canon, desc_mod = function(d) {
    d$territory_count <- 99L; d
  })), "territory_count incohérent")
  expect_error(valider_reference_v2(mutee_1358(canon, desc_mod = function(d) {
    d$format_version <- 2L; d
  })), "format_version")

  # Version présente mais fausse : refus avant toute écriture.
  fausse <- canon
  fausse$descripteur$reference_version <- paste(rep("0", 64), collapse = "")
  expect_error(valider_reference_v2(fausse), "reference_version incohérente")
  expect_error(ecrire_reference_v2(fausse,
                                   repertoire = tempfile("ref-x-")),
               "reference_version incohérente")

  # Les jeux calculés par l'adaptateur sont ceux du §R1, dans cet ordre.
  expect_identical(vapply(canon$descripteur$sets, `[[`, "", "set_id"),
                   c("tous_territoires", "communes", "epci",
                     "departements", "region"))
  invisible(sans_jeu)
})

test_that("l'adaptateur refuse la forme de transition sans classifications", {
  entree <- reference_mini_1358()
  sans_densite <- entree[, setdiff(names(entree), "classe_densite_code")]
  expect_error(reference_v2_depuis_canonique(sans_densite), "classification")

  sans_littoral <- entree[, setdiff(names(entree), "littoral_code")]
  expect_error(reference_v2_depuis_canonique(sans_littoral),
               "classification")

  type_inconnu <- entree
  type_inconnu$type[[1]] <- "arrondissement"
  expect_error(reference_v2_depuis_canonique(type_inconnu),
               "type de territoire inconnu")
})

test_that("un fichier falsifié est refusé à la lecture (hash puis version)", {
  canon <- canon_mini_1358()
  repertoire <- tempfile("reference-falsifiee-")
  recu <- ecrire_reference_v2(canon, repertoire = repertoire)

  # Octets Parquet altérés : le hash de nom ne correspond plus aux octets.
  # La copie garde le nom de contenu (64 hex) pour que le contrôle de hash
  # du lecteur s'applique.
  dir_copie <- tempfile("copie-")
  dir.create(dir_copie, recursive = TRUE)
  copie <- file.path(dir_copie, basename(recu$chemin))
  file.copy(recu$chemin, copie)
  file.copy(recu$descripteur_chemin,
            sub("\\.parquet$", ".descriptor.json", copie))
  con <- file(copie, "ab")
  writeBin(as.raw(0x00L), con)
  close(con)
  expect_error(lire_reference_v2(copie), "hash incohérent")

  # Descripteur falsifié (version à zéro) mais fichiers renommés au hash
  # recalculé : le hash passe, la version recalculée refuse.
  desc_txt <- paste(readLines(recu$descripteur_chemin, warn = FALSE),
                    collapse = "\n")
  desc_txt <- sub(canon$descripteur$reference_version,
                  paste(rep("0", 64), collapse = ""), desc_txt,
                  fixed = TRUE)
  dir2 <- tempfile("reference-falsifiee2-")
  dir.create(dir2, recursive = TRUE)
  p2 <- file.path(dir2, "forme.parquet")
  dchr2 <- file.path(dir2, "forme.descriptor.json")
  file.copy(recu$chemin, p2)
  writeLines(desc_txt, dchr2)
  h2 <- sha256_fichier(c(p2, dchr2))
  p3 <- file.path(dir2, paste0(h2, ".parquet"))
  d3 <- file.path(dir2, paste0(h2, ".descriptor.json"))
  file.rename(p2, p3)
  file.rename(dchr2, d3)
  expect_error(lire_reference_v2(p3), "reference_version incohérente")
})
