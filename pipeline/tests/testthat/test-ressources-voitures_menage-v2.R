# Ressource voitures_menage en Forme commune (#1363 PR2, ADR-0053/0054) :
# les trois parts de l'équipement automobile des ménages (sans / une / deux+)
# tranchées depuis l'agrégat des COMPTES `agregats_voitures_menage` — jamais
# un recalcul, jamais une comparaison. Les nombres à la main migrent de
# test-mobilite.R (fixture_voitures_mini : 22001 10/70/20 sur 100, 22002
# 60/150/90 sur 300, 29001 80/80/40 sur 200, 29002 100/60/240 sur 400).

agregats_voitures_v2mob <- function() {
  tibble::tribble(
    ~code, ~type, ~menages_total, ~menages_sans_voiture,
    ~menages_une_voiture, ~menages_deux_plus,
    "22001", "commune", 100, 10, 70, 20,
    "22002", "commune", 300, 60, 150, 90,
    "29001", "commune", 200, 80, 80, 40,
    "29002", "commune", 400, 100, 60, 240,
    "29083", "commune", 50, 10, 0, 40,
    "200000001", "epci", 400, 70, 220, 110,
    "200000002", "epci", 600, 180, 140, 280,
    "22", "departement", 400, 70, 220, 110,
    "29", "departement", 650, 190, 160, 300,
    "53", "region", 1050, 260, 380, 410
  )
}

test_that("voitures_menage : descripteur factuel, parts comptées et dérivation source/sum", {
  jeu <- jeu_mobilite_v2()
  res <- ressource_voitures_menage(
    agregats_voitures_v2mob(), jeu, vintages_mobilite_v2())
  d <- res$descripteur

  expect_identical(d$resource_id, "voitures_menage")
  expect_identical(d$unit, "%")
  expect_true(d$composable)
  expect_identical(d$axes, list(list(
    name = "voitures", keys = c("sans_voiture", "une_voiture", "deux_plus"))))
  expect_null(d$valid_combinations)
  expect_identical(d$target_set, "tous_territoires")
  expect_identical(d$reference_version, jeu$reference_version)
  expect_identical(d$sources$source_id, "logements")
  expect_identical(d$source_sets, list(1L))
  expect_identical(d$derivation, list(
    commune = list(mode = "source"),
    epci = list(mode = "sum"),
    departement = list(mode = "sum"),
    region = list(mode = "sum")))
  # Faits seuls : aucun libellé, thème ni direction.
  expect_identical(names(d), c(
    "resource_id", "unit", "composable", "axes", "valid_combinations",
    "target_set", "reference_version", "sources", "source_sets",
    "derivation"))
  expect_named(res$cellules, c(
    "cible", "type", "voitures", "numerateur", "denominateur", "statut", "jeu"))

  lire <- function(cible, type, cle) {
    cellule_mobilite_v2(res, cible, type, list(voitures = cle))
  }
  # Commune : les comptes bruts du cube RP, mesurés.
  a <- lire("22001", "commune", "sans_voiture")
  expect_equal(a$numerateur, 10)
  expect_equal(a$denominateur, 100)
  expect_identical(a$statut, "measured")
  expect_equal(lire("22001", "commune", "une_voiture")$numerateur, 70)
  expect_equal(lire("22001", "commune", "deux_plus")$numerateur, 20)
  # EPCI / département / région : les comptes sommés des communes.
  expect_equal(lire("200000001", "epci", "sans_voiture")$numerateur, 70)
  expect_equal(lire("200000001", "epci", "sans_voiture")$denominateur, 400)
  expect_equal(lire("29", "departement", "deux_plus")$numerateur, 300)
  expect_equal(lire("53", "region", "sans_voiture")$numerateur, 260)
  expect_equal(lire("53", "region", "sans_voiture")$denominateur, 1050)
  expect_equal(lire("53", "region", "une_voiture")$numerateur, 380)
  expect_true(all(lire("29", "departement", "deux_plus")$statut == "measured"))

  # Identité M-D14 sur les comptes : Σ composantes = ménages_total, par
  # territoire (jamais un Statut de part).
  for (code in codes_admin_mobilite_v2()) {
    type <- types_admin_mobilite_v2()[match(code, codes_admin_mobilite_v2())]
    somme <- sum(vapply(c("sans_voiture", "une_voiture", "deux_plus"),
                        function(cle) lire(code, type, cle)$numerateur,
                        numeric(1)))
    total <- lire(code, type, "sans_voiture")$denominateur
    expect_equal(somme, total, info = paste(type, code))
  }

  # Zéro couvert : une part nulle reste mesurée (numérateur 0).
  z <- lire("29083", "commune", "une_voiture")
  expect_identical(z$statut, "measured")
  expect_equal(z$numerateur, 0)
  expect_equal(z$denominateur, 50)

  # Cible absente des agrégats et zonages : not_available sans nombres,
  # jeu {logements} fidèle sur les cellules vides.
  for (cible_type in list(c("99999", "commune"), c("042", "aav"),
                          c("29301", "uu"), c("22001", "bv"))) {
    for (cle in c("sans_voiture", "une_voiture", "deux_plus")) {
      x <- lire(cible_type[1], cible_type[2], cle)
      expect_identical(x$statut, "not_available")
      expect_true(is.na(x$numerateur))
      expect_true(is.na(x$denominateur))
      expect_identical(
        sources_cellule_mobilite_v2(res, cible_type[1], cible_type[2],
                                    list(voitures = cle)),
        "logements")
    }
  }

  recu <- ronde_mobilite_v2(res, jeu)
  expect_equal(recu$lignes, 3L)
  expect_equal(recu$elements, 3L * length(jeu$ordre_cibles))
})

test_that("voitures_menage : dénominateur nul => not_available sans nombres", {
  jeu <- jeu_mobilite_v2()
  agg <- agregats_voitures_v2mob()
  agg$menages_total[agg$code == "29002"] <- 0
  agg$menages_sans_voiture[agg$code == "29002"] <- 0
  agg$menages_une_voiture[agg$code == "29002"] <- 0
  agg$menages_deux_plus[agg$code == "29002"] <- 0
  res <- ressource_voitures_menage(agg, jeu, vintages_mobilite_v2())
  for (cle in c("sans_voiture", "une_voiture", "deux_plus")) {
    x <- cellule_mobilite_v2(res, "29002", "commune",
                             list(voitures = cle))
    expect_identical(x$statut, "not_available")
    expect_true(is.na(x$numerateur))
    expect_true(is.na(x$denominateur))
  }
})

test_that("voitures_menage : codes dupliqués ou hors jeu refusés en nommant le code", {
  jeu <- jeu_mobilite_v2()
  agg <- agregats_voitures_v2mob()
  doublon <- dplyr::bind_rows(agg, agg[agg$code == "22001", ])
  expect_error(
    ressource_voitures_menage(doublon, jeu, vintages_mobilite_v2()),
    "22001")
  hors <- agg
  hors$code[hors$code == "29083"] <- "99998"
  expect_error(
    ressource_voitures_menage(hors, jeu, vintages_mobilite_v2()),
    "99998")
})
