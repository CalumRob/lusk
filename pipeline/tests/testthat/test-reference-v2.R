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
  # #1399 PR1 : les lignes zonage (aav/uu/bv) arrivent du producteur comme
  # les autres types — codes INSEE verbatim, noms de la feuille zonage du
  # fichier épinglé (ici synthétiques, échelle fixture). Le BV 22001 a le
  # MÊME code que la commune 22001 (code de commune-pôle) : l'identité est
  # le couple (type, id), jamais l'id seul. Chaque zonage a ≥1 commune
  # membre ; les codes hors (AAV 000, UU <DEP>000) ne sont pas des lignes.
  lignes_zones <- tibble::tibble(
    territoire = c("042", "520", "29301", "22351",
                   "29019", "22119", "22001", "29083"),
    type = c("aav", "aav", "uu", "uu", "bv", "bv", "bv", "bv"),
    nom = c("Aire de Brest (fixture)", "Aire de Lamballe (fixture)",
            "Unité urbaine de Brest (fixture)",
            "Unité urbaine de Lamballe (fixture)",
            "Bassin de Brest (fixture)", "Bassin de Lamballe (fixture)",
            "Bassin d'Allineuc (fixture)", "Bassin de l'île (fixture)"),
    departement = NA_character_,
    epci = NA_character_,
    classe_densite_code = NA_character_,
    classe_densite_libelle_insee = NA_character_,
    classe_densite_libelle_public = NA_character_,
    littoral_code = NA_character_,
    littoral_classement_source = NA_character_,
    aav_id = NA_character_, aav_category_code = NA_character_,
    uu_id = NA_character_, uu_category_code = NA_character_,
    bv_id = NA_character_, bv_category_code = NA_character_,
    ze_id = NA_character_
  )
  reference <- tibble::tibble(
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
                                   NA, NA),
    # #1397 PR1 : les sept appartenances géographiques. 22002/29083 sont hors
    # attraction et hors unité urbaine (code NULL, catégorie 30/H portée).
    aav_id = c("042", NA, NA, NA, NA, NA, "520", NA),
    aav_category_code = c("20", NA, "30", NA, "30", NA, "11", NA),
    uu_id = c("29301", NA, NA, NA, NA, NA, "22351", NA),
    uu_category_code = c("C", NA, "H", NA, "H", NA, "B", NA),
    bv_id = c("29019", NA, "22119", NA, "29083", NA, "22001", NA),
    bv_category_code = c("00", NA, "20", NA, "00", NA, "11", NA),
    ze_id = c("5303", NA, "5305", NA, "5303", NA, "5305", NA)
  )
  dplyr::bind_rows(reference, lignes_zones)
}

canon_mini_1358 <- function() {
  reference_v2_depuis_canonique(reference_mini_1358())
}

# Une copie mutée : la version (requise) est recalculée par la fonction de
# production quand la forme mutée reste normalisable ; sinon l'ancienne
# version est conservée — le refus structurel visé précède toujours le
# contrôle de version dans le validateur.
mutee_1358 <- function(canon, terr_mod = NULL, desc_mod = NULL) {
  m <- canon
  if (!is.null(terr_mod)) m$territoires <- terr_mod(m$territoires)
  if (!is.null(desc_mod)) m$descripteur <- desc_mod(m$descripteur)
  m$descripteur$reference_version <- tryCatch({
    t2 <- normaliser_territoires_reference(m$territoires)
    e2 <- normaliser_ensembles_reference(m$descripteur$sets, t2)
    version_canonique_reference(t2, e2)
  }, error = function(e) canon$descripteur$reference_version)
  m
}

test_that("l'adaptateur canonicalise l'ordre mélangé et dérive les huit jeux", {
  canon <- canon_mini_1358()

  # Blocs de type puis id en collation C, positions 0-based denses. Les
  # blocs zonage suivent la région (ordre canonique des types, #1399).
  expect_identical(canon$territoires$territory_id,
                   c("22001", "22002", "29001", "29083",
                     "200000001", "22", "29", "53",
                     "042", "520", "22351", "29301",
                     "22001", "22119", "29019", "29083"))
  expect_identical(canon$territoires$reference_position, 0:15)
  # Le même id nu sous deux types (commune 22001 / bv 22001) coexiste :
  # l'identité est le couple (type, id).
  expect_true(anyDuplicated(canon$territoires$territory_id) > 0L)
  expect_true(anyDuplicated(paste(canon$territoires$territory_type,
                                   canon$territoires$territory_id,
                                   sep = "\r")) == 0L)
  expect_identical(names(canon$territoires), reference_v2_colonnes())

  # L'île garde epci_id NA ; la pluralité du producteur est portée telle quelle.
  expect_true(is.na(canon$territoires$epci_id[
    canon$territoires$territory_id == "29083" &
      canon$territoires$territory_type == "commune"]))
  expect_identical(canon$territoires$department_id[
    canon$territoires$territory_id == "200000001"], "29")

  # R2 : libellés et classement source jamais portés.
  expect_false(any(grepl("libelle|classement", names(canon$territoires))))

  jeux <- canon$descripteur$sets
  expect_identical(vapply(jeux, `[[`, "", "set_id"),
                   c("tous_territoires", "communes", "epci",
                     "departements", "region", "aav", "uu", "bv"))
  # Les membres sont des POSITIONS de référence (#1399, format 2) :
  # sans ambiguïté quand le même code nu existe sous deux types.
  membres <- stats::setNames(lapply(jeux, `[[`, "membres"),
                             vapply(jeux, `[[`, "", "set_id"))
  expect_identical(membres$tous_territoires, 0:15)
  expect_identical(membres$communes, 0:3)
  expect_identical(membres$epci, 4L)
  expect_identical(membres$departements, 5:6)
  expect_identical(membres$region, 7L)
  expect_identical(membres$aav, 8:9)
  expect_identical(membres$uu, 10:11)
  expect_identical(membres$bv, 12:15)
  # Les zonages sont membres de l'union comme les autres types.
  expect_true(all(c(membres$aav, membres$uu, membres$bv) %in%
                    membres$tous_territoires))

  # Une autre permutation de l'entrée donne la même forme canonique.
  autre <- reference_mini_1358()[rev(seq_len(nrow(reference_mini_1358()))), ]
  expect_identical(reference_v2_depuis_canonique(autre), canon)
})

test_that("les neuf sources viennent des constantes existantes du paquet", {
  canon <- canon_mini_1358()
  sources <- canon$descripteur$sources
  ids <- vapply(sources, `[[`, "", "source_id")
  expect_length(sources, 9L)
  # Ordre canonique (tri radix source_id puis vintage_id) — identité, pas
  # simple égalité d'ensemble : l'ordre au fichier est contractuel.
  expect_identical(ids, c("aav2020", "bv2022",
                          "classe_densite_communale",
                          "classe_littorale_communale", "epci",
                          sub("\\.[^.]*$", "", EPCI_GEO_API_FICHIER),
                          sub("\\.[^.]*$", "", POPULATION_COMMUNES_FICHIER),
                          "uu2020", "ze2020"))

  par_id <- function(id) sources[[match(id, ids)]]
  ligne_epci <- sources_pour(registre_agregats()[["population"]]$sources)[sources_pour(registre_agregats()[["population"]]$sources)$id == "epci", ]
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

  # #1397 PR1 : les quatre appartenances viennent du descripteur unique et
  # de son manifeste dérivé — dates 01/01/2025 et 21/03/2025, licence lov2.
  for (d in ZONAGES_APPARTENANCE) {
    entree <- par_id(d$id)
    ligne <- MANIFEST_APPARTENANCES[MANIFEST_APPARTENANCES$id == d$id, ]
    expect_identical(entree$vintage_id, ligne$vintage[[1]])
    expect_identical(entree$observation_date,
                     as.Date(ligne$date_reference[[1]]))
    expect_identical(entree$publication_date,
                     as.Date(ligne$date_publication[[1]]))
    expect_identical(entree$license, "lov2")
  }

  geo <- par_id(sub("\\.[^.]*$", "", EPCI_GEO_API_FICHIER))
  expect_true(grepl("^\\d{4}-\\d{2}-\\d{2}$",
                    format(geo$observation_date, "%Y-%m-%d")))
  expect_identical(geo$vintage_id,
                   format(geo$observation_date, "%Y-%m-%d"))
})

test_that("les sources de la référence portent attribution et url approuvées (#1514)", {
  canon <- canon_mini_1358()
  for (source in canon$descripteur$sources) {
    attendu <- sources_attributions(source$source_id)
    expect_identical(source$attribution, attendu$attribution,
                     info = source$source_id)
    expect_identical(source$url, attendu$url, info = source$source_id)
  }
  sans_url <- canon
  sans_url$descripteur$sources[[1]]$url <- NA_character_
  expect_error(valider_reference_v2(sans_url), "url non vide")
  sans_attribution <- canon
  sans_attribution$descripteur$sources[[1]]$attribution <- ""
  expect_error(valider_reference_v2(sans_attribution),
               "attribution non vide")
  mauvaise_url <- canon
  mauvaise_url$descripteur$sources[[1]]$url <- "http://example.test/source"
  expect_error(valider_reference_v2(mauvaise_url), "https://")
})

test_that("les appartenances de la référence ne dérivent pas du descripteur (#1397 fix)", {
  # Une seule liste de noms : la tranche appartenances de la table est
  # COLONNES_APPARTENANCES, dans l'ordre des sorties du descripteur.
  expect_identical(reference_v2_colonnes()[1:8],
                   c("reference_position", "territory_type", "territory_id",
                     "name", "department_id", "epci_id",
                     "density_class_code", "littoral_code"))
  expect_identical(reference_v2_colonnes()[-(1:8)], COLONNES_APPARTENANCES)
  sorties <- unlist(lapply(ZONAGES_APPARTENANCE, function(d) {
    c(d$colonne_sortie_id, d$colonne_sortie_categorie)
  }), use.names = FALSE)
  expect_identical(sorties[!is.na(sorties)], COLONNES_APPARTENANCES)

  # Le validateur enforce les domaines/formats DU descripteur : pour chaque
  # zonage, une catégorie inventée et un code mal formé échouent avec le
  # libellé du descripteur — si le validateur re-listait des littéraux, ces
  # cas cesseraient de suivre le descripteur et ce test casserait.
  canon <- canon_mini_1358()
  ligne <- match("22001", canon$territoires$territory_id)
  for (d in ZONAGES_APPARTENANCE) {
    expect_error(valider_reference_v2(mutee_1358(canon, function(t) {
      t[[d$colonne_sortie_id]][ligne] <- "!!"
      t
    })), "mal formé")
    if (!is.na(d$colonne_sortie_categorie)) {
      expect_error(valider_reference_v2(mutee_1358(canon, function(t) {
        t[[d$colonne_sortie_categorie]][ligne] <- "ZZINVALIDE"
        t
      })), paste0(d$etiquette_categorie, " hors domaine"))
    }
    expect_true(grepl(d$format_code, canon$territoires[[
      d$colonne_sortie_id]][ligne]) ||
                  (d$regle_hors$type != "aucune" &&
                   is.na(canon$territoires[[d$colonne_sortie_id]][ligne])))
  }
})

test_that("écrivain → lecteur : aller-retour identique, pose adressée par contenu", {
  repertoire <- tempfile("reference-1358-")
  canon <- canon_mini_1358()
  # L'écrivain imprime son reçu : version courte + comptes par type/jeu.
  sortie <- capture.output(
    recu <- ecrire_reference_v2(canon, repertoire = repertoire))
  expect_true(any(grepl("territoires (communes=4, epci=1, departements=2, region=1, aav=2, uu=2, bv=4)",
                        sortie, fixed = TRUE)))
  expect_true(any(grepl(substr(canon$descripteur$reference_version, 1, 12),
                        sortie, fixed = TRUE)))

  expect_identical(recu$reference_version,
                   canon$descripteur$reference_version)
  expect_identical(recu$territoires, 16L)
  expect_identical(recu$ensembles, 8L)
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

  # Entrée mélangée autrement : octets de fichiers identiques, hash égal
  # (comparaison directe des sha256 des paires produites).
  c2 <- ecrire_reference_v2(
    reference_v2_depuis_canonique(
      reference_mini_1358()[rev(seq_len(nrow(reference_mini_1358()))), ]),
    repertoire = tempfile("ref-c-"))
  expect_identical(sha256_fichier(c(c2$chemin, c2$descripteur_chemin)),
                   sha256_fichier(c(a$chemin, a$descripteur_chemin)))
  expect_identical(c2$hash, a$hash)
})

test_that("tout changement de fait change la version (nom, appartenance, jeu)", {
  canon <- canon_mini_1358()
  v0 <- canon$descripteur$reference_version
  expect_true(grepl("^[0-9a-f]{64}$", v0))
  expect_false(grepl("ec2d980c", v0, fixed = TRUE))

  # Nom seul.
  entree_nom <- reference_mini_1358()
  entree_nom$nom[entree_nom$territoire == "22001" &
                   entree_nom$type == "commune"] <- "Allineuc-sur-Mer"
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

  # Appartenance géographique seule (#1397 PR1) : une commune change de
  # zone d'emploi — la catégorie AAV/UU/BV changent la version de même.
  entree_ze <- reference_mini_1358()
  entree_ze$ze_id[entree_ze$territoire == "22001" &
                    entree_ze$type == "commune"] <- "5304"
  expect_false(identical(
    reference_v2_depuis_canonique(entree_ze)$descripteur$reference_version,
    v0))
  # Catégorie BV seule (le zonage garde sa commune membre).
  entree_hors <- reference_mini_1358()
  entree_hors$bv_category_code[entree_hors$territoire == "22001" &
                                 entree_hors$type == "commune"] <- "12"
  expect_false(identical(
    reference_v2_depuis_canonique(entree_hors)$descripteur$reference_version,
    v0))

  # Jeu seul : retirer une commune du jeu `communes` (les huit slugs
  # restent — exactement huit sont requis) change la version.
  jeu_retire <- mutee_1358(canon, desc_mod = function(d) {
    i <- match("communes", vapply(d$sets, `[[`, "", "set_id"))
    pos_22001 <- canon$territoires$reference_position[
      canon$territoires$territory_id == "22001" &
        canon$territoires$territory_type == "commune"]
    d$sets[[i]]$membres <- setdiff(d$sets[[i]]$membres, pos_22001)
    d
  })
  expect_false(identical(
    valider_reference_v2(jeu_retire)$descripteur$reference_version, v0))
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
  # Appartenances géographiques (#1397 PR1) : obligatoires, domaines fermés,
  # code NULL exactement dans l'état hors, jamais sur un non-commune.
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "bv_id", NA_character_))),
    "sans code de bassin de vie")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "ze_id", NA_character_))),
    "sans code de zone d'emploi")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "aav_category_code", "99"))),
    "catégorie AAV hors domaine")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "aav_id", NA_character_))),
    "code AAV incohérent")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22002"), "aav_id", "000"))),
    "code AAV incohérent")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "uu_category_code", "H"))),
    "code UU incohérent")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "bv_category_code", "99"))),
    "catégorie BV hors domaine")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "bv_id", "2200"))),
    "code BV mal formé")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("200000001"), "ze_id", "5303"))),
    "non-commune")
  # Formats UU/ZE (découverts en revue Spec : branches sans cas direct).
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "uu_id", "1234"))),
    "code UU mal formé")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "ze_id", "530"))),
    "code ZE mal formé")
  # La rangée hors UU légitime : code NULL + statut H est ACCEPTÉE (le
  # sentinelle <DEP>000 du fichier ne devient jamais un code publié).
  hors_uu <- mutee_1358(canon, function(t) {
    i <- ligne("22001")
    t$uu_id[i] <- NA_character_
    t$uu_category_code[i] <- "H"
    # 22002 (hors jusque-là) entre dans l'UU 22351 : elle garde un membre.
    j <- ligne("22002")
    t$uu_id[j] <- "22351"
    t$uu_category_code[j] <- "B"
    t
  })
  expect_no_error(revalidee_hors <- valider_reference_v2(hors_uu))
  expect_true(is.na(revalidee_hors$territoires$uu_id[
    revalidee_hors$territoires$territory_id == "22001" &
      revalidee_hors$territoires$territory_type == "commune"]))
  expect_identical(revalidee_hors$territoires$uu_category_code[
    revalidee_hors$territoires$territory_id == "22001" &
      revalidee_hors$territoires$territory_type == "commune"], "H")
  # Un code BV corse (2A/2B) est un format valide : les codes BV sont des
  # codes de communes-pôles, pas des chiffres. Le zonage 2A004 devient une
  # ligne du fichier (membre : la commune mutée) — sinon l'appartenance
  # commune pendrait sans zonage correspondant (#1399 intégrité).
  entree_corse <- reference_mini_1358()
  entree_corse$bv_id[entree_corse$territoire == "22001" &
                       entree_corse$type == "commune"] <- "2A004"
  ligne_corse <- entree_corse[entree_corse$territoire == "22001" &
                                entree_corse$type == "bv", ]
  ligne_corse$territoire <- "2A004"
  ligne_corse$nom <- "Bassin de Corse (fixture)"
  entree_corse <- entree_corse[!(entree_corse$type == "bv" &
                                   entree_corse$territoire == "22001"), ]
  revalidee_bv <- reference_v2_depuis_canonique(
    rbind(entree_corse, ligne_corse))
  expect_identical(revalidee_bv$territoires$bv_id[
    revalidee_bv$territoires$territory_id == "22001" &
      revalidee_bv$territoires$territory_type == "commune"], "2A004")
  expect_true(any(revalidee_bv$territoires$territory_id == "2A004" &
                    revalidee_bv$territoires$territory_type == "bv"))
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
    "en doublon")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22002"), "reference_position", 99L))),
    "non dense")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose(ligne("22001"), "name", ""))),
    "non vides")
})

test_that("contrat zonage (#1399) : NULL partout sauf le nom, intégrité typée", {
  canon <- canon_mini_1358()
  terr <- canon$territoires
  ligne_paire <- function(type, id) {
    which(terr$territory_type == type & terr$territory_id == id)
  }
  pose_paire <- function(type, id, colonne, valeur) {
    i <- ligne_paire(type, id)
    force(valeur)
    function(t) { t[[colonne]][i] <- valeur; t }
  }
  # department_id / epci_id d'un zonage : NULL exigé (décision propriétaire
  # 2026-12-11 : un périmètre statistique n'a pas de parent administratif).
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose_paire("bv", "22001", "department_id", "22"))),
    "zonage portant un département")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose_paire("aav", "042", "epci_id", "200000001"))),
    "zonage portant un EPCI")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose_paire("uu", "29301", "density_class_code", "1"))),
    "non-commune")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose_paire("bv", "29083", "name", ""))),
    "non vides")
  # Appartenance communale pendante : le code pointe un zonage absent du
  # fichier (résolu dans le type de la colonne, piloté par le descripteur).
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose_paire("commune", "22001", "aav_id", "999"))),
    "ne désignant aucun zonage")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose_paire("commune", "22001", "uu_id", "99999"))),
    "ne désignant aucun zonage")
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose_paire("commune", "22001", "bv_id", "99999"))),
    "ne désignant aucun zonage")
  # Un zonage sans commune membre est refusé (29001 quitte l'AAV 042).
  expect_error(valider_reference_v2(mutee_1358(canon, function(t) {
    i <- which(t$territory_type == "commune" & t$territory_id == "29001")
    t$aav_id[i] <- "520"
    t
  })), "sans commune membre")
  # Doublon de couple (type, id) refusé ; le même id nu sous un autre
  # type (fixture : commune 22001 / bv 22001) est accepté — voir ci-dessus.
  expect_error(valider_reference_v2(mutee_1358(
    canon, pose_paire("bv", "22119", "territory_id", "22001"))),
    "en doublon")
  # Le flux de version distingue les lignes à id nu égal : renommer le
  # seul BV 22001 change la version (les lignes T portent type + id).
  bv_renomme <- mutee_1358(canon, pose_paire("bv", "22001", "name",
                                             "Autre bassin (fixture)"))
  expect_false(identical(
    valider_reference_v2(bv_renomme)$descripteur$reference_version,
    canon$descripteur$reference_version))
})

test_that("le validateur refuse les descripteurs faux (jeux, compte, version)", {
  canon <- canon_mini_1358()

  expect_error(valider_reference_v2(mutee_1358(canon, desc_mod = function(d) {
    d$sets[[2]]$membres <- rev(d$sets[[2]]$membres); d
  })), "hors de l'ordre")
  expect_error(valider_reference_v2(mutee_1358(canon, desc_mod = function(d) {
    d$sets[[2]]$membres <- c(d$sets[[2]]$membres, 99999L); d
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
    d$format_version <- 1L; d
  })), "format_version")

  # Version présente mais fausse : refus avant toute écriture.
  fausse <- canon
  fausse$descripteur$reference_version <- paste(rep("0", 64), collapse = "")
  expect_error(valider_reference_v2(fausse), "reference_version incohérente")
  expect_error(ecrire_reference_v2(fausse,
                                   repertoire = tempfile("ref-x-")),
               "reference_version incohérente")

  # Exactement les huit jeux requis : en retirer un (ou renommer un slug)
  # est un refus, même version recalculée par la production.
  expect_error(valider_reference_v2(mutee_1358(canon, desc_mod = function(d) {
    d$sets <- d$sets[vapply(d$sets, `[[`, "", "set_id") != "region"]; d
  })), "exactement les huit Ensembles")
  expect_error(valider_reference_v2(mutee_1358(canon, desc_mod = function(d) {
    d$sets[[5]]$set_id <- "regions"; d
  })), "exactement les huit Ensembles")

  # Exactement les neuf sources requises : entrée retirée ou source_id
  # doublé (vintage différente) sont des refus.
  expect_error(valider_reference_v2(mutee_1358(canon, desc_mod = function(d) {
    d$sources <- d$sources[-1]; d
  })), "neuf sources")
  expect_error(valider_reference_v2(mutee_1358(canon, desc_mod = function(d) {
    doublon <- d$sources[[1]]
    doublon$vintage_id <- "autre-vintage"
    d$sources <- c(d$sources, list(doublon)); d
  })), "neuf sources")

  # Version ABSENTE : refus (elle est requise, jamais recalculée en silence).
  sans_version <- canon
  sans_version$descripteur$reference_version <- NULL
  expect_error(valider_reference_v2(sans_version), "manquant")

  # Les jeux calculés par l'adaptateur sont ceux du §R1, dans cet ordre.
  expect_identical(vapply(canon$descripteur$sets, `[[`, "", "set_id"),
                   c("tous_territoires", "communes", "epci",
                     "departements", "region", "aav", "uu", "bv"))
})

test_that("l'adaptateur refuse la forme de transition sans classifications", {
  entree <- reference_mini_1358()
  sans_densite <- entree[, setdiff(names(entree), "classe_densite_code")]
  expect_error(reference_v2_depuis_canonique(sans_densite), "classification")

  sans_littoral <- entree[, setdiff(names(entree), "littoral_code")]
  expect_error(reference_v2_depuis_canonique(sans_littoral),
               "classification")

  # #1397 PR1 : la forme de transition sans appartenances est refusée aussi.
  sans_appartenances <- entree[, setdiff(names(entree),
                                         COLONNES_APPARTENANCES)]
  expect_error(reference_v2_depuis_canonique(sans_appartenances),
               "classification")
  sans_bv <- entree[, setdiff(names(entree), "bv_id")]
  expect_error(reference_v2_depuis_canonique(sans_bv), "classification")

  type_inconnu <- entree
  type_inconnu$type[[1]] <- "arrondissement"
  expect_error(reference_v2_depuis_canonique(type_inconnu),
               "type de territoire inconnu")
})

test_that("un ordre construit à la main, version recalculée, est une autre référence", {
  canon <- canon_mini_1358()
  m <- canon
  # Échange les positions de 22001 (0) et 29083 (3) ; les jeux suivent le
  # nouvel ordre. Le validateur ne canonicalise pas l'ordre (c'est
  # l'adaptateur) : positions denses + version cohérente = référence valide
  # mais distincte — la sécurité d'alignement est l'égalité de version.
  i1 <- match("22001", m$territoires$territory_id)
  i2 <- match("29083", m$territoires$territory_id)
  echange <- m$territoires$reference_position
  echange[c(i1, i2)] <- echange[c(i2, i1)]
  m$territoires$reference_position <- echange
  # Les membres sont des positions : chaque jeu suit ses lignes dans le
  # nouvel ordre (la ligne d'ancienne position p porte echange[p+1]).
  for (i in seq_along(m$descripteur$sets)) {
    membres <- m$descripteur$sets[[i]]$membres
    m$descripteur$sets[[i]]$membres <- sort(as.integer(echange[membres + 1L]))
  }
  m <- mutee_1358(m)
  revalidee <- valider_reference_v2(m)
  expect_false(identical(revalidee$descripteur$reference_version,
                         canon$descripteur$reference_version))
  expect_identical(revalidee$territoires$territory_id[[1]], "29083")
  expect_identical(revalidee$territoires$territory_id[[4]], "22001")
})

test_that("noms limites : virgule et antislash voyagent, TAB est refusé", {
  # Un nom à virgule et antislash survit à l'aller-retour, version stable
  # (le flux canonique échappe l'antislash).
  entree <- reference_mini_1358()
  entree$nom[entree$territoire == "22001"] <- "Allineuc,\\Nord"
  canon <- reference_v2_depuis_canonique(entree)
  recu <- ecrire_reference_v2(canon, repertoire = tempfile("ref-nom-"))
  relu <- lire_reference_v2(recu$chemin)
  expect_identical(relu, canon)
  expect_identical(
    relu$territoires$name[relu$territoires$territory_id == "22001" &
                            relu$territoires$territory_type == "commune"],
    "Allineuc,\\Nord")
  expect_identical(relu$descripteur$reference_version,
                   canon$descripteur$reference_version)

  # TAB dans un nom : refusé à l'adaptation comme au validateur direct.
  entree_tab <- reference_mini_1358()
  entree_tab$nom[entree_tab$territoire == "29001"] <- "Brest\tNord"
  expect_error(reference_v2_depuis_canonique(entree_tab),
               "caractère de contrôle")
  expect_error(valider_reference_v2(mutee_1358(
    canon_mini_1358(),
    function(t) {
      t$name[t$territory_id == "29001"] <- "Brest\tNord"
      t
    })),
    "caractère de contrôle")
})

test_that("un fichier falsifié est refusé à la lecture (hash, version, champs inconnus)", {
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

  # Champs inconnus dans le descripteur relu (racine puis objet source) :
  # refus de structure avant reconstruction, même fichiers renommés au
  # hash recalculé (le hash passe, la structure refuse).
  renomme_au_hash <- function(desc_obj, sous_dossier) {
    dir <- tempfile(sous_dossier)
    dir.create(dir, recursive = TRUE)
    p <- file.path(dir, "forme.parquet")
    dc <- file.path(dir, "forme.descriptor.json")
    file.copy(recu$chemin, p)
    writeLines(jsonlite::toJSON(desc_obj, auto_unbox = TRUE, na = "null",
                                pretty = TRUE), dc)
    h <- sha256_fichier(c(p, dc))
    p2 <- file.path(dir, paste0(h, ".parquet"))
    d2 <- file.path(dir, paste0(h, ".descriptor.json"))
    file.rename(p, p2)
    file.rename(dc, d2)
    p2
  }
  desc_racine <- jsonlite::fromJSON(recu$descripteur_chemin,
                                    simplifyVector = FALSE)
  desc_racine$champ_inconnu <- 1L
  expect_error(lire_reference_v2(renomme_au_hash(desc_racine, "ref-inc1-")),
               "inconnu")
  desc_source <- jsonlite::fromJSON(recu$descripteur_chemin,
                                    simplifyVector = FALSE)
  desc_source$sources[[1]]$champ_inconnu <- "x"
  expect_error(lire_reference_v2(renomme_au_hash(desc_source, "ref-inc2-")),
               "inconnu")
})

test_that("l'ordre des jeux du descripteur ne change ni la version ni la forme", {
  canon <- canon_mini_1358()
  # La version du fixture adaptateur est figée : canonicaliser la
  # sérialisation des jeux dans la version ne doit pas la changer
  # (l'adaptateur produisait déjà l'ordre canonique).
  # #1397 PR1 : le flux T gagne les sept appartenances — la version change
  # (aaa442d4… → 40fd2afa…). #1399 PR1 : lignes zonage + membres en
  # positions (format 2) — la version change encore (→ 4fe1e321…,
  # recalculée par la fonction de production sur le fixture augmenté,
  # jamais éditée à la main).
  expect_identical(
    canon$descripteur$reference_version,
    "4fe1e3219b73a5752bb63bc11259f370f842c98626db54f308896eeee6c4bfff")

  melanges <- canon
  melanges$descripteur$sets <- canon$descripteur$sets[c(3L, 5L, 1L, 8L, 2L, 7L, 4L, 6L)]
  expect_identical(
    version_canonique_reference(canon$territoires,
                                melanges$descripteur$sets),
    canon$descripteur$reference_version)

  revalidee <- valider_reference_v2(melanges)
  expect_identical(revalidee, canon)
  expect_identical(vapply(revalidee$descripteur$sets, `[[`, "", "set_id"),
                   REFERENCE_V2_SETS_REQUIS)

  recu_melange <- ecrire_reference_v2(melanges,
                                      repertoire = tempfile("ref-melange-"))
  recu_canon <- ecrire_reference_v2(canon,
                                    repertoire = tempfile("ref-canon-"))
  expect_identical(recu_melange$reference_version, recu_canon$reference_version)
  expect_identical(recu_melange$hash, recu_canon$hash)
  expect_identical(lire_reference_v2(recu_melange$chemin), canon)
})

test_that("lire_reference_v2_jeu rend l'ordre d'un jeu et la version du sidecar (#1361 PR1)", {
  canon <- canon_mini_1358()
  recu <- ecrire_reference_v2(canon, repertoire = tempfile("ref-jeu-"))

  # Jeu par défaut : tous_territoires = la référence entière, dans l'ordre.
  jeu <- lire_reference_v2_jeu(recu$chemin)
  expect_identical(jeu$ordre_cibles, canon$territoires$territory_id)
  expect_identical(jeu$reference_version,
                   canon$descripteur$reference_version)

  # Un jeu restreint : ses membres dans l'ordre du jeu, même version.
  communes <- lire_reference_v2_jeu(recu$chemin, "communes")
  expect_identical(communes$ordre_cibles,
                   c("22001", "22002", "29001", "29083"))
  expect_identical(communes$reference_version,
                   canon$descripteur$reference_version)

  # Jeu inconnu : refus bruyant, jamais un ordre deviné.
  expect_error(lire_reference_v2_jeu(recu$chemin, "inexistant"),
               "Ensemble de cibles absent")
})
