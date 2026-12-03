#!/usr/bin/env Rscript
# Real-data acceptance for the single AEDAR preset builder (#1307).
#
# Rebuilds the density-class and littoral pooled presets into an explicit
# --output-dir (never data/), then:
#   - compares the density artifact byte for byte with the live
#     data/raw/aedar_density_aggregate.parquet, content_version included;
#   - optionally compares the rebuilt littoral cell by cell with a live
#     artefact's comparison.rds (--live-artefact).
#
# Run from pipeline/, alone on the PC, with the real sources:
#
#   Rscript scripts/verify-aedar-preset-builder.R --output-dir <dir> \
#     [--reference-density <data/raw/aedar_density_aggregate.parquet>] \
#     [--live-artefact <artefact-dir>]
#
# The orchestrator measures peak memory from outside this process.
pkgload::load_all(".", quiet = TRUE)

usage <- paste("Usage: Rscript scripts/verify-aedar-preset-builder.R",
  "--output-dir DIR [--reference-density PATH] [--live-artefact DIR] (from pipeline/)")
args <- commandArgs(trailingOnly = TRUE)
known <- c("--output-dir", "--reference-density", "--live-artefact")
values <- list()
i <- 1L
while (i <= length(args)) {
  key <- args[[i]]
  if (!key %in% known || i == length(args))
    stop(usage, call. = FALSE)
  values[[key]] <- args[[i + 1L]]
  i <- i + 2L
}
if (is.null(values[["--output-dir"]]) || !nzchar(values[["--output-dir"]]))
  stop(usage, call. = FALSE)
output_dir <- values[["--output-dir"]]
reference_density <- values[["--reference-density"]]
if (is.null(reference_density))
  reference_density <- file.path("data", "raw", "aedar_density_aggregate.parquet")
live_artefact <- values[["--live-artefact"]]
if (grepl("(^|/)(data)(/|$)", normalizePath(output_dir, winslash = "/",
    mustWork = FALSE)))
  stop("--output-dir must be outside pipeline/data/", call. = FALSE)
dir.create(output_dir, recursive = TRUE, showWarnings = FALSE)

raw_dir <- Sys.getenv("LUSK_AEDAR_RAW_DIR", unset = file.path("data", "raw"))
density_inputs <- aedar_preset_inputs("density_class", raw_dir)
littoral_inputs <- aedar_preset_inputs("littoral", raw_dir)

read_bytes <- function(path) {
  if (!file.exists(path)) stop("Missing artifact: ", path, call. = FALSE)
  readBin(path, "raw", n = file.info(path)$size)
}

report <- function(label, facts, preset, elapsed) {
  cat(sprintf("%s: %d rows; %d groups; %d TYPEQU; %.1f s\n",
    label, nrow(facts),
    length(unique(as.character(facts[[paste0(preset, "_code")]]))),
    length(unique(as.character(facts$TYPEQU))), elapsed))
}

started <- Sys.time()
density_path <- file.path(output_dir, "aedar_density_aggregate.parquet")
density <- build_aedar_preset_aggregate(density_inputs$mode_paths,
  density_inputs$origins_path, density_inputs$crosswalk, "density_class",
  density_inputs$reference_identity, density_inputs$reference_sha256,
  density_inputs$reference_vintage, density_path,
  reference_prefix = density_inputs$reference_prefix, verify_hashes = TRUE)
report("density_class", density, "density_class",
  as.numeric(difftime(Sys.time(), started, units = "secs")))

started <- Sys.time()
littoral_path <- file.path(output_dir, "aedar_littoral_aggregate.parquet")
littoral <- build_aedar_preset_aggregate(littoral_inputs$mode_paths,
  littoral_inputs$origins_path, littoral_inputs$crosswalk, "littoral",
  littoral_inputs$reference_identity, littoral_inputs$reference_sha256,
  littoral_inputs$reference_vintage, littoral_path,
  reference_prefix = littoral_inputs$reference_prefix, verify_hashes = TRUE)
report("littoral", littoral, "littoral",
  as.numeric(difftime(Sys.time(), started, units = "secs")))

rebuilt_bytes <- read_bytes(density_path)
reference_bytes <- read_bytes(reference_density)
cat("reference density:", normalizePath(reference_density, winslash = "/", mustWork = TRUE), "\n")
cat("density sha256 rebuilt:  ", sha256_aedar_file(density_path), "\n")
cat("density sha256 reference:", sha256_aedar_file(reference_density), "\n")
reference_facts <- as.data.frame(nanoparquet::read_parquet(reference_density),
  stringsAsFactors = FALSE)
reference_version <- unique(as.character(reference_facts$content_version))
rebuilt_version <- unique(as.character(density$content_version))
cat("density content_version rebuilt:  ", rebuilt_version, "\n")
cat("density content_version reference:", reference_version, "\n")
if (!identical(reference_version, rebuilt_version))
  stop("Rebuilt density content_version differs from the reference artifact",
    call. = FALSE)
if (!identical(rebuilt_bytes, reference_bytes))
  stop("Rebuilt density artifact is not byte-identical to the reference artifact",
    call. = FALSE)
cat("density byte-identical: TRUE\n")

if (!is.null(live_artefact)) {
  comparison_path <- file.path(live_artefact, "comparison.rds")
  if (!file.exists(comparison_path))
    stop("Live artefact comparison.rds is missing: ", comparison_path,
      call. = FALSE)
  comparison <- compare_aedar_littoral_comparison(littoral,
    readRDS(comparison_path))
  cat(sprintf(paste0("littoral live comparison: matched %d/%d cells; ",
    "max |value diff| %.6g; max |n_addresses diff| %.6g; ",
    "max |n_observed diff| %.6g\n"),
    comparison$matched, comparison$total, comparison$max_value,
    comparison$max_addresses, comparison$max_observed))
  if (!isTRUE(comparison$keys_match))
    stop("Rebuilt littoral cell keys do not match the live artefact",
      call. = FALSE)
  if (!isTRUE(comparison$identical))
    stop("Rebuilt littoral differs from the live artefact", call. = FALSE)
}
cat("Verification passed.\n")
