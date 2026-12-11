# validate_payload ------------------------------------------------------------
# Point 7 : la validation de bon sens du payload réel. Le fixture teste la
# logique ; validate_payload() attrape les dérives de format des sources sur
# les données réelles (l'INSEE change de format entre vagues — c'est ce qui
# a tué les anciens fichiers per-département). Appelée par les producteurs
# de payload restants (Mobilité) : un payload invalide fait échouer le
# pipeline bruyamment.
#
# #1362 PR3 : Milieux n'a plus de payload v1 (dernier thème classique
# retiré, compute_payload supprimé) — les gardes GÉNÉRIQUES ci-dessous ne
# passent plus par un payload de thème construit : elles sont relues sur
# un payload SYNTHÉTIQUE minimal (forme Mobilité : tables indicateurs /
# territoires / apercu + tables déclaratives explicites), assemblé à la
# main et passé directement à validate_payload(). Les gardes restent
# celles qui protègent le payload Mobilité en production. Supprimés avec
# leur sujet démographie (#1359 PR3, inchangés) :
#   - parts d'âge sommant à 1 et densité positive (validations_demographie) :
#     les sommes se ré-assertent au niveau Composantes dans
#     test-ressources-demographie-v2.R (Σ numérateurs = dénominateur) ;
#   - le fixture cassé « somment pas » à la sortie de compute_payload ;
#   - l'évolution NA acceptée : l'équation v2 est not_available, assertée
#     dans test-ressources-demographie-v2.R ;
#   - l'estampille hors source de référence (structure_age série vs PRINC) :
#     la provenance par descripteur est assertée dans le même fichier v2 ;
#   - les clés d'apercu manquante/non déclarée/doublon : les tables APERCU_*
#     restantes sont vides — les branches clés du §5ter (compute.R) n'ont
#     aucun véhicule atteignable, ni en test ni en production ; ce sont des
#     gardes du code v1, retirées avec les thèmes v1 restants. Seules la
#     présence et la forme de la table restent exercées (bloc « table
#     absente » conservé ci-dessous).
# #1362 PR3 : les validations de VALEUR propres à Milieux (négativité des
# consommations/intensités) sont supprimées avec validations_milieux —
# la non-négativité devient un verrou données réelles sur les agregats
# (verifier_milieux_agregats_reel), jamais un Statut (Q-M6).

# Le payload synthétique minimal : 2 communes (dont une île sans EPCI,
# légitime — issue #131), 1 EPCI (SIREN 9 chiffres), la région ; 2 clés
# déclarées (multiplicité 1), chacune estampillée de SA source de
# référence ; apercu vide mais présent, dans la forme du contrat.
payload_validate_synthetique <- function() {
  territoires <- tibble::tibble(
    territoire = c("22001", "29083", "200000001", "53"),
    type = c("commune", "commune", "epci", "region"),
    nom = c("Commune A", "Île B", "EPCI X", "Région"),
    departement = c("22", "29", "22", NA_character_),
    epci = c("200000001", NA_character_, NA_character_, NA_character_)
  )
  vintages <- tibble::tibble(
    id = c("ref_a", "ref_b"),
    source = c("Source A", "Source B"),
    version = c("2024", "2025"),
    date_reference = c("2024-01-01", "2025-01-01"),
    date_publication = c("2024-06-01", "2025-06-01")
  )
  indicateurs_declares <- tibble::tibble(
    key = c("cle_a", "cle_b"),
    source_reference = c("ref_a", "ref_b"),
    multiplicite = c(1L, 1L)
  )
  ligne <- function(territoire, cle, ref) {
    v <- vintages[vintages$id == ref, ]
    tibble::tibble(
      territoire = territoire, type = "commune", theme = "synthetique",
      key = cle, detail = NA_character_, value = 1, unit = "u",
      rang_epci = 1L, rang_dep = 1L, rang_reg = 1L,
      rang_epci_n = 4L, rang_dep_n = 4L, rang_reg_n = 4L,
      vintage_source = v$source, vintage_version = v$version,
      vintage_date_reference = v$date_reference,
      vintage_date_publication = v$date_publication,
      source_reference = ref
    )
  }
  indicateurs <- do.call(rbind, lapply(territoires$territoire, function(code) {
    rbind(ligne(code, "cle_a", "ref_a"), ligne(code, "cle_b", "ref_b"))
  }))
  rownames(indicateurs) <- NULL
  apercu_vide <- tibble::tibble(
    territoire = character(), type = character(), key = character(),
    value = numeric(), unit = character()
  )
  list(
    payload = list(indicateurs = indicateurs, territoires = territoires,
                   apercu = apercu_vide),
    indicateurs = indicateurs_declares,
    vintages = vintages,
    apercu = tibble::tibble(key = character(), multiplicite = integer())
  )
}

valider_synthetique <- function(fx, vintages = NULL) {
  validate_payload(fx$payload,
                   indicateurs = fx$indicateurs,
                   vintages = if (is.null(vintages)) fx$vintages else vintages,
                   validations = list(),
                   apercu = fx$apercu)
}

test_that("validate_payload : le payload synthétique est valide", {
  fx <- payload_validate_synthetique()
  expect_no_error(valider_synthetique(fx))
})

test_that("validate_payload : un rang hors de l'ordinal -> erreur", {
  fx <- payload_validate_synthetique()
  fx$payload$indicateurs$rang_reg[1] <- 1.5
  expect_error(valider_synthetique(fx), "rang")
})

test_that("validate_payload : une ligne en double -> erreur", {
  fx <- payload_validate_synthetique()
  fx$payload$indicateurs <- rbind(fx$payload$indicateurs,
                                  fx$payload$indicateurs[1, ])
  expect_error(valider_synthetique(fx), "double")
})

test_that("validate_payload : une clé d'indicateur absente -> erreur", {
  fx <- payload_validate_synthetique()
  fx$payload$indicateurs <- fx$payload$indicateurs[
    fx$payload$indicateurs$key != "cle_b", ]
  expect_error(valider_synthetique(fx), "cle_b")
})

test_that("validate_payload : une clé non déclarée dans la table du thème -> erreur (issue #9)", {
  fx <- payload_validate_synthetique()
  fx$payload$indicateurs$key[1] <- "superficie"  # jamais déclarée dans la table
  expect_error(valider_synthetique(fx), "non déclarée")
})

test_that("validate_payload : un vintage falsifié (version) -> erreur (issue #9)", {
  fx <- payload_validate_synthetique()
  fx$payload$indicateurs$vintage_version[
    fx$payload$indicateurs$key == "cle_b"] <- "2024"
  expect_error(valider_synthetique(fx), "source de référence")
})

test_that("validate_payload : une source de référence absente des vintages -> erreur", {
  fx <- payload_validate_synthetique()
  v <- fx$vintages[fx$vintages$id != "ref_b", ]  # la référence de cle_b disparaît
  expect_error(valider_synthetique(fx, vintages = v), "absente des vintages")
})

test_that("validate_payload : un fait SANS AUCUNE horloge (référence ET publication NA) -> erreur (#408, le miroir de l'app)", {
  # La règle des DEUX horloges : une base roulante n'a pas de référence (DPE,
  # ADR-0009), un suivi continu n'a pas de publication (ORT, #175) — l'une des
  # deux dates peut manquer, JAMAIS les deux ensemble. Sans cette garde R, le
  # pipeline publierait ce que validerIndicateurs refuse au chargement de
  # l'app (le miroir exact, TOUTE ligne d'indicateurs publiée). Le cas se
  # produit quand le vintage déclaré LUI-MÊME perd ses deux horloges (l'état
  # pré-pull d'une base roulante) et que les estampilles le suivent fidèlement.
  fx <- payload_validate_synthetique()
  v <- fx$vintages
  v$date_reference[v$id == "ref_b"] <- NA_character_
  v$date_publication[v$id == "ref_b"] <- NA_character_
  lignes <- fx$payload$indicateurs$key == "cle_b"
  fx$payload$indicateurs$vintage_date_reference[lignes] <- NA_character_
  fx$payload$indicateurs$vintage_date_publication[lignes] <- NA_character_

  expect_error(valider_synthetique(fx, vintages = v), "au moins une horloge")

  # le cas valide symétrique : UNE seule horloge manquante reste légitime —
  # la référence absente (base roulante) passe comme la publication absente
  fx <- payload_validate_synthetique()
  v <- fx$vintages
  v$date_reference[v$id == "ref_b"] <- NA_character_
  lignes <- fx$payload$indicateurs$key == "cle_b"
  fx$payload$indicateurs$vintage_date_reference[lignes] <- NA_character_
  expect_no_error(valider_synthetique(fx, vintages = v))
})

test_that("validate_payload : une colonne epci manquante -> erreur (issue #32)", {
  fx <- payload_validate_synthetique()
  fx$payload$territoires$epci <- NULL
  expect_error(valider_synthetique(fx), "epci")
})

test_that("validate_payload : une commune sans EPCI est ACCEPTÉE (fix sans-objet, issue #131)", {
  # les îles bretonnes (22016 Île-de-Bréhat, 29083 Île-de-Sein, 29155
  # Ouessant) n'ont pas d'EPCI — la base INSEE les code « ZZZZZZZZZ »,
  # normalisé en NA à la lecture : une commune sans EPCI est légitime, jamais
  # une faute (l'inversion du §5bis, décidée 2026-08-06)
  fx <- payload_validate_synthetique()
  fx$payload$territoires$epci[fx$payload$territoires$territoire == "22001"] <-
    NA_character_
  expect_no_error(valider_synthetique(fx))
})

test_that("validate_payload : une ligne EPCI qui ne porte pas un vrai SIREN -> erreur (fix #131)", {
  fx <- payload_validate_synthetique()
  # le code de l'EPCI devient un code fantôme (pas 9 chiffres — le
  # « ZZZZZZZZZ » de la base INSEE n'est pas un SIREN). La référentielle reste
  # INTACTE (le territoire renommé, la colonne epci des communes, les faits
  # qui le citent) : c'est la garde SIREN du §5bis qui doit attraper la dérive.
  epci_ancien <- "200000001"
  fx$payload$territoires$territoire[
    fx$payload$territoires$territoire == epci_ancien] <- "12345"
  fx$payload$territoires$epci[fx$payload$territoires$epci == epci_ancien] <- "12345"
  fx$payload$indicateurs$territoire[
    fx$payload$indicateurs$territoire == epci_ancien] <- "12345"
  expect_error(valider_synthetique(fx), "SIREN")
})

test_that("validate_payload : un agrégat portant un EPCI -> erreur (issue #32)", {
  fx <- payload_validate_synthetique()
  fx$payload$territoires$epci[fx$payload$territoires$territoire == "53"] <-
    "200000001"
  expect_error(valider_synthetique(fx), "EPCI")
})

test_that("validate_payload : un EPCI de commune inconnu de la référence -> erreur", {
  fx <- payload_validate_synthetique()
  fx$payload$territoires$epci[fx$payload$territoires$territoire == "22001"] <-
    "999999999"
  expect_error(valider_synthetique(fx), "inconnu")
})

test_that("validate_payload : la table apercu absente -> erreur (issue #32)", {
  fx <- payload_validate_synthetique()
  fx$payload$apercu <- NULL
  expect_error(valider_synthetique(fx), "apercu")
})

test_that("`%||%` accepte une valeur de longueur > 1 (jamais un is.na() scalaire)", {
  # #1354 : le `%||%` du paquet est le repli des métadonnées et de la validation.
  # R >= 4.4 fait une ERREUR d'un `is.na(a)` de longueur > 1 dans `||` : le
  # repli doit garder la valeur entière.
  expect_identical(c("a", "b") %||% "repli", c("a", "b"))
  expect_identical(NA %||% "repli", "repli")
  expect_identical(character() %||% "repli", "repli")
  expect_identical(NULL %||% "repli", "repli")
})
