#!/usr/bin/env Rscript
# Real-data acceptance for the single AEDAR preset builder (#1307).
#
# Rebuilds the density-class and littoral pooled presets into an explicit
# --output-dir (never data/), then compares the density artifact byte for byte
# with the live data/raw/aedar_density_aggregate.parquet, content_version
# included. Run from pipeline/, alone on the PC, with the real sources:
#
#   Rscript scripts/verify-aedar-preset-builder.R --output-dir <dir> \
#     [--reference-density <data/raw/aedar_density_aggregate.parquet>]
#
# The orchestrator measures peak memory from outside this process.
pkgload::load_all(".", quiet = TRUE)

usage <- paste("Usage: Rscript scripts/verify-aedar-preset-builder.R",
  "--output-dir DIR [--reference-density PATH] (from pipeline/)")
args <- commandArgs(trailingOnly = TRUE)
if (length(args) < 2L || args[[1L]] != "--output-dir" || !nzchar(args[[2L]]))
  stop(usage, call. = FALSE)
output_dir <- args[[2L]]
reference_density <- file.path("data", "raw", "aedar_density_aggregate.parquet")
if (length(args) > 2L) {
  if (length(args) != 4L || args[[3L]] != "--reference-density")
    stop(usage, call. = FALSE)
  reference_density <- args[[4L]]
}
if (grepl("(^|/)(data)(/|$)", normalizePath(output_dir, winslash = "/",
    mustWork = FALSE)))
  stop("--output-dir must be outside pipeline/data/", call. = FALSE)
dir.create(output_dir, recursive = TRUE, showWarnings = FALSE)

raw_dir <- Sys.getenv("LUSK_AEDAR_RAW_DIR", unset = file.path("data", "raw"))
origins_path <- aedar_address_origin_path(raw_dir)
resources <- AEDAR_SOURCE_RESOURCES[AEDAR_SOURCE_RESOURCES$kind == "address", , drop = FALSE]
mode_paths <- stats::setNames(file.path(raw_dir, resources$filename), resources$mode)
density_reference <- read_aedar_density_reference(
  file.path(raw_dir, MANIFEST_CLASSES_DENSITE[["fichier"]][[1L]]))
littoral_reference <- read_aedar_littoral_reference(
  file.path(raw_dir, MANIFEST_CLASSES_LITTORAL[["fichier"]][[1L]]))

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
density <- build_aedar_preset_aggregate(mode_paths, origins_path,
  density_reference$crosswalk, "density_class", density_reference$identity,
  density_reference$sha256, density_reference$vintage, density_path,
  reference_prefix = "density", verify_hashes = TRUE)
report("density_class", density, "density_class",
  as.numeric(difftime(Sys.time(), started, units = "secs")))

started <- Sys.time()
littoral_path <- file.path(output_dir, "aedar_littoral_aggregate.parquet")
littoral <- build_aedar_preset_aggregate(mode_paths, origins_path,
  littoral_reference$crosswalk, "littoral", littoral_reference$identity,
  littoral_reference$sha256, littoral_reference$vintage, littoral_path,
  verify_hashes = TRUE)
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
cat("Verification passed.\n")
