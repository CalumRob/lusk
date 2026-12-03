#!/usr/bin/env Rscript
# Produce the already-pooled AEDAR littoral artifact (C/NC groups) from the six
# address-grain sources and the pinned DREAL classification. This is the
# producer-side pooling step (#1043): fixed requests never average commune
# summaries and never repeat TYPEQU aggregation.
pkgload::load_all(".",quiet=TRUE)

args<-commandArgs(trailingOnly=TRUE)
if(length(args)>0L&&(length(args)!=2L||args[[1L]]!="--output"))
  stop("Usage: Rscript scripts/build-aedar-littoral-aggregate.R [--output PATH] (from pipeline/)",call.=FALSE)

raw_dir<-Sys.getenv("LUSK_AEDAR_RAW_DIR",unset=file.path("data","raw"))
output_path<-if(length(args)) args[[2L]] else Sys.getenv("LUSK_AEDAR_LITTORAL_OUTPUT",unset=file.path("data","processed","aedar","aedar_littoral_aggregate.parquet"))
# aedar_preset_inputs() builds the crosswalk ONCE from the admitted DREAL
# positive list over the canonical commune universe: listed codes become C,
# the validated complement becomes NC. An absent/unpinned source fails closed;
# no commune is implicitly NC.
inputs<-aedar_preset_inputs("littoral",raw_dir)
mode_paths<-inputs$mode_paths; origins_path<-inputs$origins_path
crosswalk<-inputs$crosswalk

protected<-c(unname(mode_paths),origins_path,
  file.path(raw_dir,AEDAR_AGGREGATE_RESOURCES$filename),inputs$reference_path)
if(tolower(normalizePath(output_path,winslash="/",mustWork=FALSE))%in%
   tolower(normalizePath(protected,winslash="/",mustWork=FALSE)))
  stop("AEDAR littoral output cannot overwrite a registered source or territorial aggregate",call.=FALSE)

result<-build_aedar_preset_aggregate(mode_paths,origins_path,crosswalk,"littoral",
  inputs$reference_identity,inputs$reference_sha256,inputs$reference_vintage,
  output_path,reference_prefix=inputs$reference_prefix,verify_hashes=TRUE)
cat("Built AEDAR littoral aggregate:",nrow(result),"rows;",
  length(unique(result$littoral_code)),"status groups;",
  length(unique(result$TYPEQU)),"TYPEQU;",
  length(AEDAR_AGGREGATE_MEASURES),"measures; source",
  inputs$reference_identity,"SHA-256",inputs$reference_sha256,"to",
  normalizePath(output_path,winslash="/",mustWork=TRUE),"\n")
