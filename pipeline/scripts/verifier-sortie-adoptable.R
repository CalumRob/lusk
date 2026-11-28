#!/usr/bin/env Rscript
# Offline step 0 of the adoption operator flow (#1189). Run from pipeline/:
#   Rscript scripts/verifier-sortie-adoptable.R <sortie> [--attestation <file>]
# Exit 0 only when every split Artefact de ressource passes the lineage freeze.
if (!file.exists("DESCRIPTION") || !dir.exists("R"))
  stop("Run this script from the pipeline/ directory.", call. = FALSE)
pkgload::load_all(".", quiet = TRUE)
args <- commandArgs(trailingOnly = TRUE)
statut <- executer_preflight_sortie(args)
quit(save = "no", status = statut)
