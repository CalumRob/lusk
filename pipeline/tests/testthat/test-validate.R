# validate_payload ------------------------------------------------------------
# Point 7 : la validation de bon sens du payload réel. Le fixture teste la
# logique ; validate_payload() attrape les dérives de format des sources sur
# les données réelles (l'INSEE change de format entre vagues — c'est ce qui
# a tué les anciens fichiers per-département). Appelée à la sortie de
# compute_payload : un payload invalide fait échouer le pipeline bruyamment.
#
# #1359 PR3 : Démographie n'a plus de payload v1 (trait `forme_commune_v2`) —
# les gardes GÉNÉRIQUES ci-dessous sont relues sur le payload Milieux
# (thème classique restant, tables explicites : validate_payload n'a plus
# de défaut démographie). Supprimés avec leur sujet démographie :
#   - parts d'âge sommant à 1 et densité positive (validations_demographie) :
#     les sommes se ré-assertent au niveau Composantes dans
#     test-ressources-demographie-v2.R (Σ numérateurs = dénominateur) ;
#   - le fixture cassé « somment pas » à la sortie de compute_payload ;
#   - l'évolution NA acceptée : l'équation v2 est not_available, assertée
#     dans test-ressources-demographie-v2.R ;
#   - l'estampille hors source de référence (structure_age série vs PRINC) :
#     la provenance par descripteur est assertée dans le même fichier v2 ;
#   - les clés d'apercu manquante/non déclarée/doublon : l'apercu Milieux
#     est vide par gating, comme toutes les tables APERCU_* restantes —
#     les branches clés du §5ter (compute.R) n'ont plus aucun véhicule
#     atteignable, ni en test ni en production ; ce sont des gardes du
#     code v1, retirées avec les thèmes v1 restants. Seules la présence
#     et la forme de la table restent exercées (contrat Milieux + bloc
#     « table absente » conservé ci-dessous).

payload_validate_milieux <- function() {
  compute_payload_test(communes_fixture_payload_milieux(),
                       theme = theme_milieux())
}

valider_milieux <- function(p, vintages = vintages_milieux()) {
  validate_payload(p,
                   indicateurs = INDICATEURS_MILIEUX,
                   vintages = vintages,
                   validations = validations_milieux,
                   apercu = APERCU_MILIEUX)
}

test_that("validate_payload : le payload du fixture est valide", {
  p <- payload_validate_milieux()
  expect_no_error(valider_milieux(p))
})

test_that("validate_payload : un rang hors de l'ordinal -> erreur", {
  p <- payload_validate_milieux()
  p$indicateurs$rang_reg[1] <- 1.5
  expect_error(valider_milieux(p), "rang")
})

test_that("validate_payload : une ligne en double -> erreur", {
  p <- payload_validate_milieux()
  p$indicateurs <- rbind(p$indicateurs, p$indicateurs[1, ])
  expect_error(valider_milieux(p), "double")
})

test_that("validate_payload : une clé d'indicateur absente -> erreur", {
  p <- payload_validate_milieux()
  p$indicateurs <- p$indicateurs[p$indicateurs$key != "conso_enaf_annuel", ]
  expect_error(valider_milieux(p), "conso_enaf_annuel")
})

test_that("validate_payload : une clé non déclarée dans INDICATEURS_<theme> -> erreur (issue #9)", {
  p <- payload_validate_milieux()
  p$indicateurs$key[1] <- "superficie"  # jamais déclaré dans la table
  expect_error(valider_milieux(p), "non déclarée")
})

test_that("validate_payload : un vintage falsifié (version) -> erreur (issue #9)", {
  p <- payload_validate_milieux()
  p$indicateurs$vintage_version[p$indicateurs$key == "conso_enaf_annuel"] <- "2024"
  expect_error(valider_milieux(p), "source de référence")
})

test_that("validate_payload : une source de référence absente des vintages -> erreur", {
  p <- payload_validate_milieux()
  v <- vintages_milieux()
  v <- v[v$id != "consoenaf", ]  # la référence de conso_enaf_annuel disparaît
  expect_error(valider_milieux(p, vintages = v), "absente des vintages")
})

test_that("validate_payload : un fait SANS AUCUNE horloge (référence ET publication NA) -> erreur (#408, le miroir de l'app)", {
  # La règle des DEUX horloges : une base roulante n'a pas de référence (DPE,
  # ADR-0009), un suivi continu n'a pas de publication (ORT, #175) — l'une des
  # deux dates peut manquer, JAMAIS les deux ensemble. Sans cette garde R, le
  # pipeline publierait ce que validerIndicateurs refuse au chargement de
  # l'app (le miroir exact, TOUTE ligne d'indicateurs publiée). Le cas se
  # produit quand le vintage déclaré LUI-MÊME perd ses deux horloges (l'état
  # pré-pull d'une base roulante) et que les estampilles le suivent fidèlement.
  p <- payload_validate_milieux()
  v <- vintages_milieux()
  cle_ref <- INDICATEURS_MILIEUX$source_reference[
    INDICATEURS_MILIEUX$key == "conso_enaf_annuel"]
  v$date_reference[v$id == cle_ref] <- NA_character_
  v$date_publication[v$id == cle_ref] <- NA_character_
  lignes <- p$indicateurs$key == "conso_enaf_annuel"
  p$indicateurs$vintage_date_reference[lignes] <- NA_character_
  p$indicateurs$vintage_date_publication[lignes] <- NA_character_

  expect_error(valider_milieux(p, vintages = v), "au moins une horloge")

  # le cas valide symétrique : UNE seule horloge manquante reste légitime —
  # la référence absente (base roulante) passe comme la publication absente
  p <- payload_validate_milieux()
  v <- vintages_milieux()
  v$date_reference[v$id == cle_ref] <- NA_character_
  lignes <- p$indicateurs$key == "conso_enaf_annuel"
  p$indicateurs$vintage_date_reference[lignes] <- NA_character_
  expect_no_error(valider_milieux(p, vintages = v))
})

test_that("validate_payload : une colonne epci manquante -> erreur (issue #32)", {
  p <- payload_validate_milieux()
  p$territoires$epci <- NULL
  expect_error(valider_milieux(p), "epci")
})

test_that("validate_payload : une commune sans EPCI est ACCEPTÉE (fix sans-objet, issue #131)", {
  # les trois îles bretonnes (22016 Île-de-Bréhat, 29083 Île-de-Sein, 29155
  # Ouessant) n'ont pas d'EPCI — la base INSEE les code « ZZZZZZZZZ »,
  # normalisé en NA à la lecture : une commune sans EPCI est légitime, jamais
  # une faute (l'inversion du §5bis, décidée 2026-08-06)
  p <- payload_validate_milieux()
  p$territoires$epci[p$territoires$type == "commune"][1] <- NA_character_
  expect_no_error(valider_milieux(p))
})

test_that("validate_payload : une ligne EPCI qui ne porte pas un vrai SIREN -> erreur (fix #131)", {
  p <- payload_validate_milieux()
  # le code de la première EPCI devient un code fantôme (pas 9 chiffres — le
  # « ZZZZZZZZZ » de la base INSEE n'est pas un SIREN). La référentielle reste
  # INTACTE (le territoire renommé, la colonne epci des communes, les faits
  # qui le citent) : c'est la garde SIREN du §5bis qui doit attraper la dérive.
  epci_ancien <- "200000001"
  p$territoires$territoire[p$territoires$territoire == epci_ancien] <- "12345"
  p$territoires$epci[p$territoires$epci == epci_ancien] <- "12345"
  p$indicateurs$territoire[p$indicateurs$territoire == epci_ancien] <- "12345"
  expect_error(valider_milieux(p), "SIREN")
})

test_that("validate_payload : un agrégat portant un EPCI -> erreur (issue #32)", {
  p <- payload_validate_milieux()
  p$territoires$epci[p$territoires$territoire == "53"] <- "200000001"
  expect_error(valider_milieux(p), "EPCI")
})

test_that("validate_payload : un EPCI de commune inconnu de la référence -> erreur", {
  p <- payload_validate_milieux()
  p$territoires$epci[p$territoires$territoire == "22001"] <- "999999999"
  expect_error(valider_milieux(p), "inconnu")
})

test_that("validate_payload : la table apercu absente -> erreur (issue #32)", {
  p <- payload_validate_milieux()
  p$apercu <- NULL
  expect_error(valider_milieux(p), "apercu")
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
