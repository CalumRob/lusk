#!/usr/bin/env Rscript
# Local publication commands (ADR-0049 step 2, #1135/#1136/#1137/#1142).
# Thin dispatcher: every command lives in pipeline/R/publication_cli.R as an entry
# function that tests call exactly as the operator does.
#   split <sortie>            -> immutable per-resource artefacts (LUSK_ARTEFACTS)
#   plan [sortie]             -> READ-ONLY plan over the artefact store built by
#                                `split`/`adopt` (LUSK_ARTEFACTS). Never opens a
#                                serving connection (#1136). The sortie supplies the
#                                attributions and its closed resource inventory; the
#                                live source is the explicit offline listing file
#                                LUSK_LIVE_LISTING. Refuses (magasin_vide /
#                                magasin_incomplet) an empty or incomplete store
#                                instead of reporting a false green (#1205).
#   listing --output <file>   -> writes the LIVE registry as the JSON listing `plan`
#                                reads: read-only, through the shared serving-session
#                                seam, UTF-8 without BOM, atomically (temporary file in
#                                the same directory, then rename). Then
#                                `LUSK_LIVE_LISTING=<file> plan <sortie>`. The listing
#                                never goes to stdout: renv prints its startup notice
#                                there before our code runs (#1205).
#   adopt <sortie> [--dry-run] [--attestation <file>]
#                             -> split the kept sortie, prove EVERY resource's
#                                live rows equal its artefact, then write only
#                                registry rows, descriptors and adopted receipts in
#                                one transaction. Any mismatch refuses with zero
#                                writes. Typed readings are ignored.
#   apply <ids...> [--confirm-definition <id>] [--retire <id>] [--attestation <file>]
#         [--to-cellules <id>]... [--to-legacy <id>]...
#                             -> publishes explicit resources through the SAME
#                                serving-session seam and the SAME lock/registre
#                                options as adopt. Refuses before any write on
#                                lineage freeze, code regression or unconfirmed
#                                definition change. One transaction; append-only DB
#                                receipt; local JSON after commit.
#                                `<id>@<version>` applies that artefact version
#                                (rollback). Run from pipeline/.
#                                `--to-cellules <id>` moves that resource into the
#                                Cellule store (ADR-0050); `--to-legacy <id>`
#                                (#1241) returns it to its shape's tables at the
#                                SAME version. Both are explicit per-resource
#                                decisions: without the flag a resource keeps the
#                                store its registry row names.
if (!requireNamespace("pkgload", quietly = TRUE)) {
  stop("pkgload is required to load the pipeline.", call. = FALSE)
}
pkgload::load_all(".", quiet = TRUE)

executer_commande_publication(commandArgs(trailingOnly = TRUE))
