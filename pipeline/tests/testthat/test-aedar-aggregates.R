
test_that("AEDAR territory summary is identical to the legacy per-territory projector", {
  legacy_summary <- function(facts, source, bindings = aedar_aggregate_reading_bindings(),
                             registry_size = AEDAR_TYPEQU_REGISTRY_COUNT) {
    out <- list(); n <- 0L
    keys <- unique(facts[c("territory_type", "territory_id")])
    for (k in seq_len(nrow(keys))) {
      key <- keys[k, , drop = FALSE]
      rows <- facts[facts$territory_type == key$territory_type[[1L]] &
        facts$territory_id == key$territory_id[[1L]], , drop = FALSE]
      complete <- nrow(rows) == registry_size && !anyDuplicated(rows$TYPEQU)
      for (i in seq_len(nrow(bindings))) {
        underlying <- bindings$underlying[[i]]
        values <- as.numeric(rows[[underlying]])
        address_support <- if (nrow(rows) && !anyNA(rows$n_addresses) &&
          length(unique(rows$n_addresses)) == 1L) rows$n_addresses[[1L]] else NA_real_
        observed_support <- if (any(!is.na(rows$n_observed)))
          sum(rows$n_observed, na.rm = TRUE) else NA_real_
        coverage_support <- if (nrow(rows) && !anyNA(rows$coverage_status) &&
          length(unique(rows$coverage_status)) == 1L)
          rows$coverage_status[[1L]] else NA_character_
        supported <- complete && all(rows$coverage_status == "covered") &&
          length(unique(rows$n_addresses)) == 1L && rows$n_addresses[[1L]] > 0 &&
          all(is.finite(rows$n_observed)) &&
          all(rows$n_observed >= 0 & rows$n_observed <= rows$n_addresses) &&
          all(is.finite(values)) && all(values >= 0) &&
          (!endsWith(underlying, "_share") || all(values <= 1))
        n <- n + 1L
        out[[n]] <- data.frame(territory_type = key$territory_type[[1L]],
          territory_id = key$territory_id[[1L]], measure = bindings$measure[[i]],
          value = if (supported) sum(values) else NA_real_,
          status = if (supported) "available" else "unavailable",
          n_typequ = if (supported) nrow(rows) else NA_integer_,
          n_addresses = address_support, n_observed = observed_support,
          coverage_status = coverage_support, source_id = source$source_id,
          vintage = source$vintage, source_url = source$url, licence = source$licence,
          attribution = source$attribution, reference_date = source$reference_date,
          publication_date = source$publication_date, stringsAsFactors = FALSE)
      }
    }
    if (!length(out)) return(data.frame())
    do.call(rbind, out)
  }

  bindings <- aedar_aggregate_reading_bindings()
  facts <- expand.grid(territory_id = c("1", "2", "3", "4"),
    TYPEQU = c("A", "B", "C"), stringsAsFactors = FALSE)
  facts <- facts[order(facts$TYPEQU, facts$territory_id), , drop = FALSE]
  facts$territory_type <- "commune"
  facts$n_addresses <- ifelse(facts$territory_id == "2", 0L, 2L)
  facts$n_observed <- ifelse(facts$territory_id == "2", 0L, 1L)
  facts$coverage_status <- ifelse(facts$territory_id == "2",
    "uncovered_no_address_origins", "covered")
  for (i in seq_len(nrow(bindings))) {
    base <- if (endsWith(bindings$underlying[[i]], "_share")) 0.25 else i / 10
    facts[[bindings$underlying[[i]]]] <- ifelse(facts$territory_id == "2", NA_real_, base)
  }
  facts$n_observed[facts$territory_id == "3" & facts$TYPEQU == "B"] <- NA_integer_
  share <- bindings$underlying[endsWith(bindings$underlying, "_share")][[1L]]
  facts[[share]][facts$territory_id == "3" & facts$TYPEQU == "C"] <- 1.5
  facts$TYPEQU[facts$territory_id == "4" & facts$TYPEQU == "C"] <- "B"
  source <- list(source_id = "aedar_bretagne", vintage = "2026-v1",
    url = "https://example.test/aedar", licence = "ODbL",
    attribution = "AEDAR fixture", reference_date = as.Date("2026-01-01"),
    publication_date = "2026-09-30")

  expect_identical(project_aedar_territory_summary(facts, source, registry_size = 3L),
    legacy_summary(facts, source, registry_size = 3L))
})

test_that("AEDAR projection preserves the complete 2025 TYPEQU registry at all four levels", {
  levels <- AEDAR_AGGREGATE_LEVELS
  axis <- read_aedar_region_typequ_fixture()
  inputs <- make_aedar_test_inputs()
  projection <- project_aedar_aggregates(inputs)
  expect_equal(unique(projection$facts$territory_type), levels)
  expect_equal(nrow(projection$facts), 4L * AEDAR_TYPEQU_REGISTRY_COUNT)
  expect_equal(length(projection$measures), 312L)
  expect_setequal(unique(projection$facts$TYPEQU), axis$TYPEQU)
  expect_true(all(c("A125","A136","F105") %in% axis$TYPEQU))
  expect_equal(projection$facts$count_5_walk_share, rep(NA_real_, nrow(projection$facts)))
  expect_equal(projection$facts$count_5_walk_min, rep(0, nrow(projection$facts)))
  expect_equal(projection$facts$LIB_TYPEQU[projection$facts$TYPEQU=="F105"], rep("DOMAINE SKIABLE",4))
  expect_equal(projection$source$licence, "ODbL")
})

test_that("the pinned TYPEQU registry matches the producer region aggregate", {
  expect_equal(read_aedar_typequ_registry(),read_aedar_region_typequ_fixture())
})

test_that("hash-pinned TYPEQU artifacts retain LF bytes", {
  paths <- c(testthat::test_path("..","..","inst","extdata",AEDAR_TYPEQU_REGISTRY_FILE),
    testthat::test_path("fixtures","aedar-region-2026v1-typequ.csv"))
  for (path in paths) {
    bytes <- readBin(path,"raw",n=file.info(path)$size)
    expect_false(any(bytes == as.raw(13L)))
  }
})

test_that("AEDAR projection rejects a registered TYPEQU omitted at every level", {
  inputs <- make_aedar_test_inputs()
  inputs <- lapply(inputs,function(x) x[x$TYPEQU!="F105",,drop=FALSE])
  expect_error(project_aedar_aggregates(inputs), "pinned 2025 BPE TYPEQU registry")
})

test_that("AEDAR projection rejects TYPEQU values outside the registry", {
  inputs <- make_aedar_test_inputs()
  extra <- inputs$commune[1,,drop=FALSE]
  extra$TYPEQU <- "Z999"; extra$LIB_TYPEQU <- "Unknown"
  inputs$commune <- rbind(inputs$commune,extra)
  expect_error(project_aedar_aggregates(inputs), "pinned 2025 BPE TYPEQU registry")
})

test_that("AEDAR projection rejects duplicate territory TYPEQU coordinates", {
  inputs <- make_aedar_test_inputs()
  inputs$commune <- rbind(inputs$commune, inputs$commune[1,,drop=FALSE])
  expect_error(project_aedar_aggregates(inputs), "Invalid AEDAR")
})

test_that("AEDAR labels match the independent TYPEQU registry at every level", {
  inputs <- make_aedar_test_inputs()
  inputs$epci$LIB_TYPEQU[inputs$epci$TYPEQU=="A104"] <- "Wrong label"
  expect_error(project_aedar_aggregates(inputs), "pinned 2025 BPE TYPEQU registry")
})

test_that("AEDAR publication refuses territory identities absent from the serving reference", {
  facts <- data.frame(territory_type="commune",territory_id="22001")
  expect_error(validate_aedar_territory_reference(facts,
    data.frame(territory_type="epci",territory_id="200000001")),
    "do not exist in published territory_reference")
})

test_that("AEDAR publication refuses an entire expected territory omitted from the snapshot", {
  inputs <- make_aedar_test_inputs()
  second_commune <- inputs$commune
  second_commune$code_insee <- "22002"
  second_commune$nom_commune <- "Essai deuxième"
  inputs$commune <- rbind(inputs$commune,second_commune)
  projection <- project_aedar_aggregates(inputs,make_aedar_test_typequ_metadata())
  reference_pairs <- data.frame(territory_type=c("commune","commune","epci","departement","region"),
    territory_id=c("22001","22002","200000001","22","53"),stringsAsFactors=FALSE)
  incomplete_facts <- projection$facts[projection$facts$territory_id!="22002",,drop=FALSE]

  expect_silent(validate_aedar_territory_reference(projection$facts,reference_pairs))
  expect_equal(length(unique(incomplete_facts$territory_id[incomplete_facts$territory_type=="commune"])),1L)
  expect_error(validate_aedar_territory_reference(incomplete_facts,reference_pairs),
    "incomplete relative to published territory_reference")
})

test_that("canonical Parquet round trip keeps source columns, null/zero and provenance", {
  levels <- AEDAR_AGGREGATE_LEVELS
  inputs <- make_aedar_test_inputs()
  metadata <- make_aedar_test_typequ_metadata()
  a135 <- match("A135",metadata$TYPEQU); d710 <- match("D710",metadata$TYPEQU)
  c401 <- match("C401",metadata$TYPEQU)
  metadata$LIB_TYPEQU[a135] <- gsub("'","’",metadata$LIB_TYPEQU[a135],fixed=TRUE)
  metadata$LIB_TYPEQU[d710] <- trimws(metadata$LIB_TYPEQU[d710])
  metadata$LIB_TYPEQU[c401] <- "STS SECTION TECHNICIEN SUPÉRIEUR, CPGE CLASSE PRÉPARATOIRE AUX GRANDES\nÉCOLES"
  original<-project_aedar_aggregates(inputs,metadata); path<-tempfile("aedar-canonical-")
  write_aedar_canonical(original,path)
  restored<-read_aedar_canonical(path)
  summary <- project_aedar_territory_summary(restored$facts,restored$source)
  expect_equal(restored$facts$count_5_walk_share,rep(NA_real_,4L * AEDAR_TYPEQU_REGISTRY_COUNT))
  expect_equal(restored$facts$count_5_walk_min,rep(0,4L * AEDAR_TYPEQU_REGISTRY_COUNT))
  expect_equal(restored$facts$territory_type,rep(levels,each=AEDAR_TYPEQU_REGISTRY_COUNT))
  expect_equal(restored$source$licence,"ODbL")
  expect_identical(restored$source$source_id,AEDAR_AGGREGATE_SOURCE_ID)
  expect_identical(restored$source$vintage,AEDAR_AGGREGATE_VINTAGE)
  expect_true(all(summary$source_id==AEDAR_AGGREGATE_SOURCE_ID))
  expect_true(all(summary$vintage==AEDAR_AGGREGATE_VINTAGE))
  expect_equal(restored$typequ_metadata$gamme_status,original$typequ_metadata$gamme_status)
  expect_identical(restored$typequ_metadata$GAMME[2],"Hors Gamme")
  expect_identical(restored$typequ_metadata$LIB_TYPEQU[a135],"COUR D’ASSISES")
  expect_identical(restored$typequ_metadata$LIB_TYPEQU[c401],metadata$LIB_TYPEQU[c401])
  expect_identical(restored$typequ_metadata$description,metadata$description)
  expect_equal(restored$source$attribution,"© OpenStreetMap contributors; données AEDAR — licence ODbL")
})

test_that("canonical aggregate labels compare with approved normalization but retain hierarchy text", {
  inputs <- make_aedar_test_inputs()
  metadata <- make_aedar_test_typequ_metadata()
  a135 <- match("A135",metadata$TYPEQU)
  d710 <- match("D710",metadata$TYPEQU)
  metadata$LIB_TYPEQU[a135] <- gsub("'","’",metadata$LIB_TYPEQU[a135],fixed=TRUE)
  metadata$LIB_TYPEQU[d710] <- trimws(metadata$LIB_TYPEQU[d710])
  projection <- project_aedar_aggregates(inputs,metadata)
  expect_identical(projection$typequ_metadata$LIB_TYPEQU[a135],metadata$LIB_TYPEQU[a135])
  bad <- metadata
  bad$LIB_TYPEQU[a135] <- "COUR D’ASSISES MODIFIÉE"
  expect_error(project_aedar_aggregates(inputs,bad),"canonical registry")
})

test_that("published TYPEQU validator and aggregate projection accept the full 235-row metadata axis", {
  metadata <- make_aedar_test_typequ_metadata()
  c401 <- match("C401",metadata$TYPEQU)
  metadata$LIB_TYPEQU[c401] <- sub(" ","\n",metadata$LIB_TYPEQU[c401],fixed=TRUE)
  expect_equal(nrow(validate_aedar_published_typequ_metadata(metadata)),235L)
  expect_identical(validate_aedar_published_typequ_metadata(metadata)$LIB_TYPEQU[c401],metadata$LIB_TYPEQU[c401])
  other_newline <- metadata
  other <- match("A135",other_newline$TYPEQU)
  other_newline$LIB_TYPEQU[other] <- sub(" ","\n",other_newline$LIB_TYPEQU[other],fixed=TRUE)
  expect_error(validate_aedar_published_typequ_metadata(other_newline),"canonical registry")
  projection <- project_aedar_aggregates(make_aedar_test_inputs(),metadata)
  expect_equal(nrow(projection$typequ_metadata),235L)
  expect_equal(nrow(projection$facts),4L*235L)
})

test_that("AEDAR JSON rows preserve the legacy stream_out bytes", {
  # Generated 2026-11-30 from origin/main
  # df58c55aafb514f9994facdb5b834ccbb863f5f8 with:
  # Rscript E:/Temp/opencode/measure-1197/capture-aedar-legacy-bytes.R
  # The capture script evaluates that commit's serialize_aedar_json_rows()
  # (jsonlite::stream_out into textConnection) on this fixture and dput()s the
  # returned vector. SHA-256 of the newline-joined rows:
  # 231cae51d607e14473f5a11df478f75bb62c0947a12b7e4905d8491f3db0db1f
  x <- data.frame(
    text = c("simple", "quote\"", "line\nbreak", "slash/", "é", "", NA_character_, "中文", "tab\tend"),
    whole = c(1L, NA_integer_, -2L, 3L, 4L, 0L, NA_integer_, 2147483647L, -2147483647L),
    real = c(0.1, NA_real_, pi, 1e-12, 1e20, 0, NA_real_, 1.2345678901234567, 2.2250738585072014e-308),
    flag = c(TRUE, FALSE, NA, TRUE, FALSE, FALSE, NA, TRUE, FALSE),
    date = as.Date(c("2026-01-01", NA, "2026-02-03", "2026-04-05", "2026-06-07", "2026-07-08", NA, "2026-09-10", "2026-11-12")),
    stringsAsFactors = FALSE)
  expected <- c(
    "{\"text\":\"simple\",\"whole\":1,\"real\":0.10000000000000001,\"flag\":true,\"date\":\"2026-01-01\"}",
    "{\"text\":\"quote\\\"\",\"whole\":null,\"real\":null,\"flag\":false,\"date\":null}",
    "{\"text\":\"line\\nbreak\",\"whole\":-2,\"real\":3.1415926535897931,\"flag\":null,\"date\":\"2026-02-03\"}",
    "{\"text\":\"slash/\",\"whole\":3,\"real\":9.9999999999999998e-13,\"flag\":true,\"date\":\"2026-04-05\"}",
    "{\"text\":\"é\",\"whole\":4,\"real\":1e+20,\"flag\":false,\"date\":\"2026-06-07\"}",
    "{\"text\":\"\",\"whole\":0,\"real\":0,\"flag\":false,\"date\":\"2026-07-08\"}",
    "{\"text\":null,\"whole\":null,\"real\":null,\"flag\":null,\"date\":null}",
    "{\"text\":\"中文\",\"whole\":2147483647,\"real\":1.2345678901234567,\"flag\":true,\"date\":\"2026-09-10\"}",
    "{\"text\":\"tab\\tend\",\"whole\":-2147483647,\"real\":2.2250738585072014e-308,\"flag\":false,\"date\":\"2026-11-12\"}")
  actual <- serialize_aedar_json_rows(x)
  expect_identical(actual, expected)
  expect_identical(paste(as.character(openssl::sha256(charToRaw(paste(actual, collapse = "\n")))),
    collapse = ""), "231cae51d607e14473f5a11df478f75bb62c0947a12b7e4905d8491f3db0db1f")
  expect_identical(serialize_aedar_json_rows(x[0, , drop = FALSE]), character())
})

