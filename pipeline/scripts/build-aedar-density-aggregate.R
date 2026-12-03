#!/usr/bin/env Rscript
pkgload::load_all(".",quiet=TRUE)

args<-commandArgs(trailingOnly=TRUE)
if(length(args)>0L&&(length(args)!=2L||args[[1L]]!="--output"))
  stop("Usage: Rscript scripts/build-aedar-density-aggregate.R [--output PATH] (from pipeline/)",call.=FALSE)

raw_dir<-Sys.getenv("LUSK_AEDAR_RAW_DIR",unset=file.path("data","raw"))
output_path<-if(length(args)) args[[2L]] else Sys.getenv("LUSK_AEDAR_DENSITY_OUTPUT",unset=file.path("data","processed","aedar","aedar_density_aggregate.parquet"))
inputs<-aedar_preset_inputs("density_class",raw_dir)
mode_paths<-inputs$mode_paths; origins_path<-inputs$origins_path
crosswalk<-inputs$crosswalk

protected<-c(unname(mode_paths),origins_path,
  file.path(raw_dir,AEDAR_AGGREGATE_RESOURCES$filename),inputs$reference_path)
if(tolower(normalizePath(output_path,winslash="/",mustWork=FALSE))%in%
   tolower(normalizePath(protected,winslash="/",mustWork=FALSE)))
  stop("AEDAR density output cannot overwrite a registered source or territorial aggregate",call.=FALSE)

result<-build_aedar_preset_aggregate(mode_paths,origins_path,crosswalk,"density_class",
  inputs$reference_identity,inputs$reference_sha256,inputs$reference_vintage,output_path,
  reference_prefix=inputs$reference_prefix,verify_hashes=TRUE)
cat("Built AEDAR density aggregate:",nrow(result),"rows;",
  length(unique(result$density_class_code)),"density classes;",
  length(unique(result$TYPEQU)),"TYPEQU;",
  length(AEDAR_AGGREGATE_MEASURES),"measures; source",
  inputs$reference_identity,"SHA-256",inputs$reference_sha256,"to",
  normalizePath(output_path,winslash="/",mustWork=TRUE),"\n")
