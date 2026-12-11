# habitat etendre_points : les communes sans EPCI (issue #1410) ----------------
# Défaut corrigé : le filtre `!is.na(epci)` survenait AVANT le pivot, donc les
# points d'une commune sans EPCI (les trois îles bretonnes, epci = NA après
# normalisation du « ZZZZZZZZZ » INSEE par lire_epci) tombaient à TOUS les
# niveaux — commune comprise. Le filtre ne vaut que pour la branche EPCI :
# la commune garde ses lignes commune / département / région et ne produit
# AUCUNE ligne EPCI (jamais de groupe NA, jamais d'EPCI fantôme).

# Le référentiel synthétique : une commune avec EPCI en 22, une avec EPCI en
# 29, et l'île sans EPCI en 29 (epci = NA, comme lire_epci la produit).
communes_etendre_test <- function() {
  tibble::tibble(
    code = c("22001", "29001", "29083"),
    departement = c("22", "29", "29"),
    epci = c("200000001", "200000002", NA_character_)
  )
}

test_that("etendre_points : un point d'une commune sans EPCI atteint commune/département/région, sans AUCUNE ligne EPCI (#1410)", {
  points <- tibble::tibble(id_point = "ile-1", code_insee_ban = "29083")
  longs <- etendre_points(points, communes_etendre_test(), "code_insee_ban")

  # Présence : exactement les trois niveaux non-EPCI.
  expect_setequal(longs$territoire, c("29083", "29", "53"))
  expect_equal(nrow(longs), 3L)
  # Absence EXPLICITE : aucune ligne EPCI — ni l'EPCI du voisin (200000002),
  # ni un groupe NA, ni un territoire NA quelconque.
  expect_false("200000002" %in% longs$territoire)
  expect_false(any(is.na(longs$territoire)))
  expect_named(longs, c("id_point", "territoire"))
})

test_that("etendre_points : un point d'une commune AVEC EPCI est inchangé (quatre lignes, mêmes territoires) (#1410)", {
  points <- tibble::tibble(id_point = "b-1", code_insee_ban = "29001")
  longs <- etendre_points(points, communes_etendre_test(), "code_insee_ban")

  expect_equal(nrow(longs), 4L)
  expect_setequal(longs$territoire, c("29001", "200000002", "29", "53"))
  expect_false(any(is.na(longs$territoire)))
  expect_named(longs, c("id_point", "territoire"))
})

test_that("etendre_points : un point dont la commune est inconnue du référentiel tombe toujours (garde du schéma conservée)", {
  points <- tibble::tibble(
    id_point = c("ile-1", "inconnue-1"),
    code_insee_ban = c("29083", "99999")
  )
  longs <- etendre_points(points, communes_etendre_test(), "code_insee_ban")

  # Seul le point de l'île survit (3 lignes) ; le point inconnu ne produit
  # ni ligne commune, ni ligne NA, ni contribution régionale fantôme.
  expect_setequal(unique(longs$id_point), "ile-1")
  expect_equal(nrow(longs), 3L)
  expect_false(any(is.na(longs$territoire)))
})

test_that("agreger_dpe_par_territoire : les poids de l'île comptent à la commune, au département et à la région, jamais à un EPCI (#1410)", {
  # Île (29083) : A×1, F×2, G×1 (total 4, F+G = 3). Voisine (29001, même
  # département, EPCI 200000002) : F×1. Autre département (22001) : A×6.
  dpe <- tibble::tibble(
    code_insee_ban = c("29083", "29083", "29083", "29001", "22001"),
    etiquette_dpe = c("A", "F", "G", "F", "A"),
    poids = c(1, 2, 1, 1, 6)
  )
  agg <- agreger_dpe_par_territoire(dpe, communes_etendre_test())
  ligne <- function(code) agg[agg$code == code, ]

  # Commune de l'île : ses propres poids, désormais présents (c'était le trou).
  expect_equal(ligne("29083")$dpe_n, 4)
  expect_equal(ligne("29083")$dpe_fg_n, 3)
  expect_equal(ligne("29083")$dpe_poids_A, 1)
  expect_equal(ligne("29083")$dpe_poids_F, 2)
  expect_equal(ligne("29083")$dpe_poids_G, 1)

  # Département 29 = île + voisine = somme des points qui lui sont assignés.
  expect_equal(ligne("29")$dpe_n, 5)
  expect_equal(ligne("29")$dpe_fg_n, 4)
  # Région = tous les points.
  expect_equal(ligne("53")$dpe_n, 11)
  expect_equal(ligne("53")$dpe_fg_n, 4)

  # L'EPCI voisin ne reçoit QUE le point de sa commune membre — l'île n'y
  # contribue pas, et aucun groupe EPCI NA n'apparaît.
  expect_equal(ligne("200000002")$dpe_n, 1)
  expect_equal(ligne("200000002")$dpe_fg_n, 1)
  expect_false(any(is.na(agg$code)))
})

test_that("agreger_dvf_par_territoire : les mutations de l'île comptent à la commune, au département et à la région, jamais à un EPCI (#1410)", {
  # Prix/m² : île 1000 et 3000 ; voisine 29001 : 5000 ; 22001 : 9000.
  # Médiane département 29 = médiane(1000, 3000, 5000) = 3000 (n = 3, île
  # comprise) ; médiane région = médiane(1000, 3000, 5000, 9000) = 4000.
  tx <- tibble::tibble(
    code_commune = c("29083", "29083", "29001", "22001"),
    departement = c("29", "29", "29", "22"),
    annee = rep("2025", 4L),
    valeur_fonciere = c(100000, 300000, 500000, 900000),
    surface_reelle_bati = rep(100, 4L)
  )
  agg <- agreger_dvf_par_territoire(tx, communes_etendre_test())
  ligne <- function(code) agg[agg$code == code, ]

  # Commune de l'île : la médiane de ses deux mutations (c'était le trou).
  expect_equal(ligne("29083")$prix_m2_n, 2L)
  expect_equal(ligne("29083")$prix_m2_median, 2000)

  # Département et région incluent la contribution de l'île.
  expect_equal(ligne("29")$prix_m2_n, 3L)
  expect_equal(ligne("29")$prix_m2_median, 3000)
  expect_equal(ligne("53")$prix_m2_n, 4L)
  expect_equal(ligne("53")$prix_m2_median, 4000)

  # L'EPCI voisin ne voit que sa commune ; aucun groupe NA.
  expect_equal(ligne("200000002")$prix_m2_n, 1L)
  expect_equal(ligne("200000002")$prix_m2_median, 5000)
  expect_false(any(is.na(agg$code)))
})
