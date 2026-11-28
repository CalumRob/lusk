test_that("registered observed collections preserve worked grant coordinates and sparse absence", {
  fixture <- programme_collection_fixture()
  registry <- register_programme_observed_collections(fixture$metadata)
  projection <- registry$subventions_par_domaine$project(fixture$canonical)
  expect_equal(nrow(projection$facts),2L)
  expect_equal(projection$facts$value,c(100,200))
  expect_equal(sum(projection$facts$value),300)
  expect_equal(projection$facts$detail_key,fixture$canonical$programmes$subventions$programme_libl)
  expect_equal(projection$facts$observation_period,as.character(fixture$canonical$programmes$subventions$annee))
  expect_gt(nrow(projection$categories),nrow(projection$facts))
  # Declared categories without a source row are not zero-valued observations.
  expect_false(any(projection$facts$value==0))
})

test_that("registered memberships retain anchor, rider and nullable row-reference publication clocks", {
  fixture <- programme_collection_fixture()
  registry <- register_programme_observed_collections(fixture$metadata)
  projection <- registry$couverture_programmes$project(fixture$canonical)
  expect_equal(projection$facts$territory_id,c("C_TEST","C_ORT"))
  expect_equal(projection$facts$convention_valant_ort,c(TRUE,FALSE))
  ort <- projection$vintages[projection$vintages$source_id=="ort",]
  expect_equal(as.character(ort$reference_date),"2025-11-10")
  expect_true(is.na(ort$publication_date))
  expect_equal(projection$descriptor$direction,"none")
  expect_true(is.na(projection$descriptor$comparison_detail))
})

test_that("real collection projectors carry the provenance used by resource lineage", {
  fixture <- programme_collection_fixture()
  registry <- register_programme_observed_collections(fixture$metadata)
  period <- registry$subventions_par_domaine$project(fixture$canonical)
  membres <- registry$couverture_programmes$project(fixture$canonical)

  expected_period <- unique(period$facts[c("indicator_id", "source_id", "vintage_id")])
  expected_period <- expected_period[order(expected_period$source_id,
    expected_period$vintage_id), , drop = FALSE]
  rownames(expected_period) <- NULL
  expect_identical(period$provenance, expected_period)

  expected_membres <- unique(membres$facts[c("indicator_id", "source_id", "vintage_id")])
  expected_membres <- expected_membres[order(expected_membres$source_id,
    expected_membres$vintage_id), , drop = FALSE]
  rownames(expected_membres) <- NULL
  expect_identical(membres$provenance, expected_membres)

  reference <- list(rows = data.frame(
    territory_id = c("C_TEST", "C_ORT", "E_TEST", "D_TEST", "BZH"),
    territory_type = c("commune", "commune", "epci", "departement", "region"),
    epci_id = c("E_TEST", "E_TEST", NA, NA, NA),
    density_class_code = c("d", "d", NA, NA, NA),
    stringsAsFactors = FALSE), content_version = "collection-reference-v1")
  source_ids <- sort(unique(c(period$provenance$source_id,
    membres$provenance$source_id)))
  digests <- artefacts_fixture_digests(source_ids)
  root <- artefacts_fixture_root()
  on.exit(unlink(root, recursive = TRUE), add = TRUE)
  builds <- splitter_sortie(tempfile("sortie-collections-"), root = root,
    projections = list(observed_collection = list(
      subventions_par_domaine = period, couverture_programmes = membres)),
    reference = reference, digests = digests)
  expect_setequal(builds$ressource, c("subventions_par_domaine", "couverture_programmes"))
  for (i in seq_len(nrow(builds))) {
    artefact <- lire_artefact_ressource(builds$ressource[[i]], builds$version[[i]], root = root)
    expect_setequal(names(artefact$digests_lignage),
      unique(artefact$contenu$provenance$source_id))
    expect_silent(verifier_gel_lignage_ressource(artefact, registre = digests))
  }
})

test_that("collection content and comparison tokens exclude derived provenance", {
  fixture <- programme_collection_fixture()
  registry <- register_programme_observed_collections(fixture$metadata)
  period <- registry$subventions_par_domaine$project(fixture$canonical)
  membres <- registry$couverture_programmes$project(fixture$canonical)
  reference <- list(rows = data.frame(
    territory_id = c("C_TEST", "C_ORT", "E_TEST", "D_TEST", "BZH"),
    territory_type = c("commune", "commune", "epci", "departement", "region"),
    epci_id = c("E_TEST", "E_TEST", NA, NA, NA),
    density_class_code = c("d", "d", NA, NA, NA),
    stringsAsFactors = FALSE), content_version = "collection-reference-v1")

  for (projection in list(period, membres)) {
    sans_provenance <- projection
    sans_provenance$provenance <- NULL
    attendu <- scalar_content_version(sans_provenance)
    expect_identical(version_contenu_collection(projection), attendu)
    expect_false(identical(version_contenu_collection(projection),
      scalar_content_version(projection)))
  }

  sans_provenance <- period
  sans_provenance$provenance <- NULL
  attendu <- scalar_content_version(sans_provenance)
  avec <- comparaison_collection_ressource(period, "subventions_par_domaine", reference)
  sans <- comparaison_collection_ressource(sans_provenance,
    "subventions_par_domaine", reference)
  expect_identical(avec, sans)
  expect_identical(avec$collection_content_version, attendu)
  expect_identical(scalar_content_version(avec), scalar_content_version(sans))
})

test_that("adopt collection fixtures use the real projector and cannot mask missing provenance", {
  reference <- artefacts_fixture_reference()
  period <- .adopt_db_collection_projection(reference, "subventions_par_domaine")
  membres <- .adopt_db_collection_projection(reference, "couverture_programmes")
  for (projection in list(period, membres)) {
    expect_gt(nrow(projection$facts), 0L)
    expect_gt(nrow(projection$provenance), 0L)
    expected <- unique(projection$facts[c("indicator_id", "source_id", "vintage_id")])
    expected <- expected[order(expected$source_id, expected$vintage_id), , drop = FALSE]
    rownames(expected) <- NULL
    expect_identical(projection$provenance, expected)
    expect_true(all(nzchar(projection$provenance$source_id)))
  }
})

test_that("registered collections reject vocabulary, source, anchor and clock drift", {
  fixture <- programme_collection_fixture()
  registry <- register_programme_observed_collections(fixture$metadata)
  bad <- fixture$canonical
  bad$programmes$subventions$programme_libl[[1L]] <- "undeclared-domain"
  expect_error(registry$subventions_par_domaine$project(bad),"declared coordinates")
  bad <- fixture$canonical
  bad$programmes$subventions$vintage_version[[2L]] <- "stale"
  expect_error(registry$subventions_par_domaine$project(bad),"source vintage")
  bad <- fixture$canonical
  bad$programmes$membres$type[[1L]] <- "epci"
  expect_error(registry$couverture_programmes$project(bad),"anchor")
  bad <- fixture$canonical
  bad$programmes$membres$vintage_date_publication[[2L]] <- "2025-11-11"
  expect_error(registry$couverture_programmes$project(bad),"publication inventée")
  bad <- fixture$canonical
  bad$programmes$membres$territoire[[2L]] <- "C_TEST"
  expect_error(registry$couverture_programmes$project(bad),"double badge")
})

test_that("period/detail inventory is metadata-derived and excludes categorical memberships", {
  fixture <- programme_collection_fixture()
  registry <- register_programme_observed_collections(fixture$metadata)
  expected <- names(Filter(function(x) identical(x$kind,"period_detail"),fixture$metadata$observed_collection_contracts))
  expect_setequal(observed_collection_inventory(fixture$metadata),
    expected)
  registered_periods <- names(registry)[vapply(registry,function(x)
    identical(x$project(fixture$canonical)$descriptor$kind,"period_detail"),logical(1L))]
  expect_setequal(expected, registered_periods)
  expect_false("couverture_programmes" %in% observed_collection_inventory(fixture$metadata))
  broken <- fixture$metadata
  broken$indicator_pages$subventions_par_domaine$comparison$dimension <- NULL
  expect_error(observed_collection_inventory(broken),"typed comparison descriptor")
})

test_that("sparse comparison projection emits every canonical context member without synthesizing facts", {
  fixture <- programme_collection_fixture()
  p <- register_programme_observed_collections(fixture$metadata)$subventions_par_domaine$project(fixture$canonical)
  p$facts <- data.frame(indicator_id=p$descriptor$indicator_id,territory_id=c("C_TEST","C_ORT"),
    territory_type="commune",detail_key=p$descriptor$comparison_detail,
    observation_period=p$descriptor$comparison_period,value=c(100,200),source_id="subventions_scdl",
    vintage_id=p$vintages$vintage_id[[1L]])
  refs <- data.frame(territory_id=c("C_TEST","C_ORT","C_MISSING","E_TEST","D_TEST","BZH"),
    territory_type=c("commune","commune","commune","epci","departement","region"),
    epci_id=c("E_TEST","E_TEST","E_TEST",NA,NA,NA),density_class_code=c("d","d","empty",NA,NA,NA))
  out <- project_observed_collection_comparisons(p,refs,"collection-v1","reference-v1")
  bretagne <- out$territories[out$territories$comparison_context=="bretagne",]
  expect_equal(nrow(bretagne),3L)
  expect_equal(sum(bretagne$status=="not_published"),1L)
  expect_true(is.na(bretagne$value[bretagne$territory_id=="C_MISSING"]))
  expect_equal(out$groups$eligible_count[out$groups$comparison_context=="bretagne"],2L)
  expect_equal(out$groups$missing_count[out$groups$comparison_context=="bretagne"],1L)
  high <- bretagne[bretagne$status=="measured",]
  expect_equal(high$rank[match("C_TEST",high$territory_id)],2L)
  expect_equal(high$rank[match("C_ORT",high$territory_id)],1L)
  expect_equal(high$tie_count,c(1L,1L))
  expect_equal(high$rank_size,c(2L,2L))
  absent <- bretagne[bretagne$status=="not_published",]
  expect_true(all(is.na(absent[c("rank","tie_count","rank_size")])) )
  expect_equal(out$groups$median[out$groups$comparison_context=="bretagne"],150)
  lineage <- out$lineage[out$lineage$comparison_context=="bretagne",]
  actual_pairs <- unique(lineage[c("source_id","vintage_id")])
  expected_pairs <- unique(p$facts[p$facts$territory_id %in% c("C_TEST","C_ORT"),c("source_id","vintage_id")])
  rownames(actual_pairs) <- rownames(expected_pairs) <- NULL
  expect_equal(actual_pairs,expected_pairs)
  expect_true(all(out$groups$lineage_source_count[out$groups$eligible_count==0L]==0L))
  expect_true(all(out$groups$eligible_count[out$groups$eligible_count==0L]==0L))
  expect_equal(out$groups$member_count[out$groups$comparison_context=="density_class" & out$groups$group_id=="empty"],1L)
  low_tie <- p; low_tie$descriptor$direction <- "low"; low_tie$facts$value <- 100
  tied <- project_observed_collection_comparisons(low_tie,refs,"collection-v1","reference-v1")
  tied_bretagne <- tied$territories[tied$territories$comparison_context=="bretagne" & tied$territories$status=="measured",]
  expect_equal(tied_bretagne$rank,c(1L,1L))
  expect_equal(tied_bretagne$tie_count,c(2L,2L))
  expect_equal(tied$groups$median[tied$groups$comparison_context=="bretagne"],100)
  expect_error(project_observed_collection_comparisons(p,rbind(refs,refs[1,]),"v","r"),"reference")
})

test_that("collection competition ranking shares tie ranks and skips the next position", {
  fixture <- programme_collection_fixture()
  projection <- register_programme_observed_collections(fixture$metadata)$subventions_par_domaine$project(fixture$canonical)
  projection$facts <- data.frame(indicator_id=projection$descriptor$indicator_id,
    territory_id=c("C_TEST","C_ORT","C_OTHER"), territory_type="commune",
    detail_key=projection$descriptor$comparison_detail,
    observation_period=projection$descriptor$comparison_period,value=c(100,100,50),
    source_id="subventions_scdl",vintage_id=projection$vintages$vintage_id[[1L]])
  refs <- data.frame(territory_id=c("C_TEST","C_ORT","C_OTHER","BZH"),
    territory_type=c("commune","commune","commune","region"), epci_id=NA_character_,
    density_class_code=NA_character_)
  comparison <- project_observed_collection_comparisons(projection,refs,"cv","rv")
  bretagne <- comparison$territories[comparison$territories$comparison_context=="bretagne",]
  expect_equal(bretagne$rank[match(c("C_TEST","C_ORT","C_OTHER"),bretagne$territory_id)],c(1L,1L,3L))
  expect_equal(bretagne$tie_count[match(c("C_TEST","C_ORT","C_OTHER"),bretagne$territory_id)],c(2L,2L,1L))
})

test_that("observed collection comparison Parquet generations are immutable and version-keyed", {
  fixture <- programme_collection_fixture()
  projection <- register_programme_observed_collections(fixture$metadata)$subventions_par_domaine$project(fixture$canonical)
  projection$facts <- data.frame(indicator_id=projection$descriptor$indicator_id,
    territory_id=c("C_TEST","C_ORT"),territory_type="commune",
    detail_key=projection$descriptor$comparison_detail,
    observation_period=projection$descriptor$comparison_period,value=c(100,200),
    source_id="subventions_scdl",vintage_id=projection$vintages$vintage_id[[1L]])
  refs <- data.frame(territory_id=c("C_TEST","C_ORT","C_MISSING","BZH"),
    territory_type=c("commune","commune","commune","region"),
    epci_id=c("E_TEST","E_TEST","E_TEST",NA),density_class_code=c("d","d","d",NA))
  comparison <- project_observed_collection_comparisons(projection,refs,"collection-v1","reference-v1")
  directory <- tempfile("observed-collection-comparison-")
  first <- write_observed_collection_comparison_parquets(comparison,directory,
    projection$descriptor$indicator_id)
  old_bytes <- lapply(first,function(path) readBin(path,what="raw",n=file.info(path)$size))
  expect_true(isTRUE(all.equal(nanoparquet::read_parquet(first[[1L]]),comparison$groups,check.attributes=FALSE)))
  expect_true(isTRUE(all.equal(nanoparquet::read_parquet(first[[2L]]),comparison$territories,check.attributes=FALSE)))
  expect_true(isTRUE(all.equal(nanoparquet::read_parquet(first[[3L]]),comparison$lineage,check.attributes=FALSE)))

  changed <- projection
  changed$facts$value[[1L]] <- changed$facts$value[[1L]]+10
  refreshed <- project_observed_collection_comparisons(changed,refs,"collection-v2","reference-v1")
  second <- write_observed_collection_comparison_parquets(refreshed,directory,
    projection$descriptor$indicator_id)
  expect_false(identical(first,second))
  expect_identical(lapply(first,function(path) readBin(path,what="raw",n=file.info(path)$size)),old_bytes)
  expect_identical(write_observed_collection_comparison_parquets(refreshed,directory,
    projection$descriptor$indicator_id),second)
})

test_that("observed collection publication repairs comparison state and rebuilds atomically", {
  fixture <- programme_collection_fixture()
  p <- register_programme_observed_collections(fixture$metadata)$subventions_par_domaine$project(fixture$canonical)
  p$facts <- data.frame(indicator_id=p$descriptor$indicator_id,territory_id=c("C_TEST","C_ORT"),
    territory_type="commune",detail_key=p$descriptor$comparison_detail,
    observation_period=p$descriptor$comparison_period,value=c(100,200),source_id="subventions_scdl",
    vintage_id=p$vintages$vintage_id[[1L]])
  refs <- data.frame(territory_id=c("C_TEST","C_ORT","C_MISSING","E_TEST","D_TEST","BZH"),
    territory_type=c("commune","commune","commune","epci","departement","region"),
    epci_id=c("E_TEST","E_TEST","E_TEST",NA,NA,NA),density_class_code=c("d","d","d",NA,NA,NA))
  state <- new.env(parent=emptyenv()); state$reference_version <- "r1"; state$territory_reference <- refs
  state$collection_version <- NULL; state$collection_reference_version <- NULL; state$comparison <- NULL
  writes <- 0L
  adapter <- list(
    transaction=function(fn) { before <- as.list.environment(state); tryCatch(fn(),error=function(e) {rm(list=ls(state),envir=state);list2env(before,state);stop(e)}) },
    state=function(id) as.list.environment(state),
    replace_base=function(x,v,r) {writes <<- writes+1L;state$collection_version <- v;state$collection_reference_version <- r},
    replace_comparisons=function(x,v,c,r) {writes <<- writes+1L;state$comparison <- list(content_version=v,collection_content_version=c,
      reference_content_version=r,group_row_count=nrow(x$groups),territory_row_count=nrow(x$territories),
      lineage_row_count=nrow(x$lineage),lineage_complete=TRUE,
      actual_group_rows=nrow(x$groups),actual_territory_rows=nrow(x$territories),
      actual_lineage_rows=nrow(x$lineage))}
  )
  first <- publish_observed_collection_with_adapter(p,adapter)
  expect_true(first$changed)
  expect_identical(state$collection_version, version_contenu_collection(p))
  expect_equal(writes,2L)
  expect_false(publish_observed_collection_with_adapter(p,adapter)$changed)
  expect_equal(writes,2L)
  state$comparison$actual_group_rows <- 0L
  expect_true(publish_observed_collection_with_adapter(p,adapter)$changed)
  state$mismatched_group_versions <- 1L
  expect_true(publish_observed_collection_with_adapter(p,adapter)$changed)
  state$mismatched_group_versions <- 0L
  state$comparison <- NULL
  expect_true(publish_observed_collection_with_adapter(p,adapter)$changed)
  state$reference_version <- "r2"
  expect_true(publish_observed_collection_with_adapter(p,adapter)$changed)
  old <- state$comparison
  adapter$replace_comparisons <- function(...) stop("injected comparison write failure")
  state$reference_version <- "r3"
  expect_error(publish_observed_collection_with_adapter(p,adapter),"injected")
  expect_equal(state$comparison,old)
  expect_equal(state$collection_reference_version,"r2")
})
