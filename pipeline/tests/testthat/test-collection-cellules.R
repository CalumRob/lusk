# Observed collection -> Cellule conversion (#1225). Pure, no DB.
test_that("anchored_membership converter produces blocs with convention as second position", {
  proj <- list(
    descriptor = list(indicator_id="couverture_programmes", theme_id="programmes",
      kind="anchored_membership", label="Couverture des programmes", unit=NA_character_,
      allowed_levels=c("commune","epci"), comparison_detail=NA_character_,
      comparison_period=NA_character_, direction="none", descriptor_version="1"),
    categories = data.frame(indicator_id="couverture_programmes",
      detail_key=c("ACV","PVD"), label=c("Action coeur de ville","Petites villes de demain"),
      ordinal=0:1, source_id="anct", anchor_levels=c("{commune}","{commune}"),
      rider_label=c("convention valant ORT","convention valant ORT"),
      clock_policy="dataset", stringsAsFactors=FALSE),
    facts = data.frame(indicator_id="couverture_programmes",
      territory_id=c("35001","35001"), territory_type=c("commune","commune"),
      detail_key=c("ACV","PVD"), convention_valant_ort=c(TRUE,FALSE),
      source_id="anct", vintage_id="2026", stringsAsFactors=FALSE),
    datasets = data.frame(source_id="anct", name="ANCT", stringsAsFactors=FALSE),
    vintages = data.frame(source_id="anct", vintage_id="2026", version="2026",
      reference_date=as.Date("2026-01-01"), publication_date=as.Date("2026-02-01"),
      url="https://example.test", licence="open", attribution="ANCT", stringsAsFactors=FALSE),
    provenance = data.frame(source="ANCT", version="2026",
      reference_date=as.Date("2026-01-01"), publication_date=as.Date("2026-02-01"),
      source_url="https://example.test", licence="open", attribution="ANCT", stringsAsFactors=FALSE)
  )
  ref <- list(rows=data.frame(
    territory_id=c("35001","243500139","35","BZH"),
    territory_type=c("commune","epci","departement","region"),
    epci_id=c("243500139",NA,NA,NA),
    density_class_code=c("d",NA,NA,NA), stringsAsFactors=FALSE),
    content_version="ref-v1")
  comparison <- comparaison_collection_ressource(proj, "couverture_programmes", ref)
  contenu <- contenu_artefact(faits_forme(REGISTRE_FORMES_RESSOURCE[["observed_collection"]], proj),
    proj[["descriptor"]], proj[["provenance"]], comparison)
  artefact <- list(ressource="couverture_programmes", forme="observed_collection",
    version=version_artefact(contenu), contenu=contenu)
  cellules <- cellules_artefact("couverture_programmes", "observed_collection", artefact[["version"]], artefact[["contenu"]])
  expect_false(is.null(cellules))
  b <- cellules[["cellule_bloc"]]
  expect_equal(nrow(b), 2)
  expect_identical(b[["bloc_key"]], c("detail:0", "detail:1"))
  expect_identical(b[["target_id"]], c("35001","35001"))
  expect_equal(b[["axis_length"]], c(2L,2L))
  expect_equal(b[["values"]][[1]], c(1, 1))
  expect_equal(b[["values"]][[2]], c(1, 0))
  expect_equal(b[["values_boolean"]][[1]], c(TRUE, TRUE))
  expect_equal(b[["values_boolean"]][[2]], c(TRUE, FALSE))
  expect_true(all(vapply(b[["statuses"]], function(s) all(s == 1L), logical(1))))
  expect_identical(cellules[["cellule_resource_descriptor"]][["absence_rule"]], "no")
  # convention_valant_ort is the second packed position (not a coordinate)
  desc <- jsonlite::fromJSON(cellules[["cellule_resource_descriptor"]][["descriptor"]], simplifyVector = FALSE)
  expect_identical(desc[["packed_axis_kind"]], "membership_attributes")
  expect_identical(desc[["detail_axis"]][[1]][["detail"]], "ACV")

  # facts equal projeter_artefact_collection's
  proj_rows <- projeter_artefact_collection(artefact)
  expect_identical(as.character(proj_rows[["projection"]][["facts"]][["territory_id"]]), b[["target_id"]])
})

test_that("period_detail converter produces per-detail coords and comparison counts", {
  proj <- list(
    descriptor = list(indicator_id="subventions_par_domaine", theme_id="programmes",
      kind="period_detail", label="Subventions", unit="EUR",
      allowed_levels=c("epci"), comparison_detail="anah",
      comparison_period="2024", direction="high", descriptor_version="1"),
    categories = data.frame(indicator_id="subventions_par_domaine",
      detail_key=c("anah","detr"), label=c("ANAH","DETR"), ordinal=0:1,
      source_id="dgcl", stringsAsFactors=FALSE),
    facts = data.frame(indicator_id="subventions_par_domaine",
      territory_id=c("243500139","243500139"), territory_type=c("epci","epci"),
      detail_key=c("anah","detr"), observation_period=c("2024","2024"),
      value=c(1200,800), source_id="dgcl", vintage_id="2025", stringsAsFactors=FALSE),
    datasets = data.frame(source_id="dgcl", name="DGCL", stringsAsFactors=FALSE),
    vintages = data.frame(source_id="dgcl", vintage_id="2025", version="2025",
      reference_date=as.Date("2024-12-31"), publication_date=as.Date("2025-06-01"),
      url="https://example.test", licence="open", attribution="DGCL", stringsAsFactors=FALSE),
    provenance = data.frame(source="DGCL", version="2025",
      reference_date=as.Date("2024-12-31"), publication_date=as.Date("2025-06-01"),
      source_url="https://example.test", licence="open", attribution="DGCL", stringsAsFactors=FALSE)
  )
  ref <- list(rows=data.frame(
    territory_id=c("243500139","35","BZH"),
    territory_type=c("epci","departement","region"),
    epci_id=c(NA,NA,NA),
    density_class_code=c(NA,NA,NA), stringsAsFactors=FALSE),
    content_version="ref-v1")
  comparison <- comparaison_collection_ressource(proj, "subventions_par_domaine", ref)
  contenu <- contenu_artefact(faits_forme(REGISTRE_FORMES_RESSOURCE[["observed_collection"]], proj),
    proj[["descriptor"]], proj[["provenance"]], comparison)
  artefact <- list(ressource="subventions_par_domaine", forme="observed_collection",
    version=version_artefact(contenu), contenu=contenu)
  cellules <- cellules_artefact("subventions_par_domaine", "observed_collection", artefact[["version"]], artefact[["contenu"]])
  b <- cellules[["cellule_bloc"]]
  expect_equal(nrow(b), 2)
  expect_identical(b[["bloc_key"]], c("detail:0.observation_period:2024", "detail:1.observation_period:2024"))
  expect_equal(b[["axis_length"]], c(1L,1L))
  expect_equal(b[["values"]][[1]], 1200)
  expect_equal(b[["values"]][[2]], 800)
  expect_identical(cellules[["cellule_resource_descriptor"]][["absence_rule"]], "missing")
  # per-detail comparison counts preserved (one group row per detail/period)
  g <- cellules[["cellule_comparison_group"]]
  expect_true(all(g[["bloc_key"]] %in% b[["bloc_key"]]))
  expect_true(nrow(g) >= 1)
  # facts equal projeter_artefact_collection's
  proj_rows <- projeter_artefact_collection(artefact)
  expect_equal(as.numeric(proj_rows[["projection"]][["facts"]][["value"]]), c(1200,800))
})
