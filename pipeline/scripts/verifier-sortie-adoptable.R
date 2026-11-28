#!/usr/bin/env Rscript
# Offline step 0 of the adoption operator flow (#1189). Run from pipeline/:
#   Rscript scripts/verifier-sortie-adoptable.R <sortie>
# Exit 0 only when every split Artefact de ressource passes the lineage freeze.
if (!file.exists("DESCRIPTION") || !dir.exists("R"))
  stop("Run this script from the pipeline/ directory.", call. = FALSE)
pkgload::load_all(".", quiet = TRUE)
args <- commandArgs(trailingOnly = TRUE)
if (length(args) != 1L)
  stop("Usage: Rscript scripts/verifier-sortie-adoptable.R <sortie> (from pipeline/)",
       call. = FALSE)
resultat <- verifier_sortie_adoptable(args[[1L]])
quit(save = "no", status = if (resultat$ok) 0L else 1L)
