# Entrées CLI de `scripts/publication.R` (ADR-0049 step 2, #1135-#1142).
#
# Le script n'est qu'un dispatcheur : TOUT le comportement vit ici, dans des
# fonctions que les tests (y compris les épreuves gardées PostgreSQL) appellent
# exactement comme l'opérateur. Les commandes qui touchent la base (`adopt`,
# `apply`, `listing`) partagent les MÊMES options d'injection — `lock`, `registre`,
# `con`, `root`, `receipts_dir`, `commit_sha` — avec les MÊMES défauts (NULL :
# `lire_lock()` et la configuration de service du seam partagé). Aucune n'a une
# option que l'autre n'a pas.
#
#   split <sortie>                     artefacts de ressource immuables
#   plan [sortie]                      plan en LECTURE SEULE ; ne se connecte JAMAIS
#                                      (contrat #1136). Lit le MAGASIN construit par
#                                      `split`/`adopt` (LUSK_ARTEFACTS) ; la sortie
#                                      fournit les attributions et son inventaire
#                                      fermé. Source vive = fichier LUSK_LIVE_LISTING.
#                                      Refuse (magasin_vide / magasin_incomplet) un
#                                      magasin vide ou plus petit que cet inventaire.
#   listing --output <fichier>         écrit (ressource, version) du REGISTRE vivant
#                                      dans <fichier> : UTF-8 sans BOM, atomique, en
#                                      lecture seule, via le seam de session partagé.
#                                      CE fichier est le LUSK_LIVE_LISTING de `plan`.
#                                      Aucune forme stdout : renv imprime son avis de
#                                      démarrage avant notre code (#1205).
#   adopt <sortie> [--dry-run]         prouve puis enregistre (registre + descripteurs
#                                      + reçus, une transaction)
#   apply <ids...> [--confirm-definition <id>] [--retire <id>]
#                                     [--to-cellules <id>]... [--to-legacy <id>]...
#
# `--to-cellules` moves a resource into the Cellule store and `--to-legacy`
# (#1241) returns it to its shape's tables: two explicit, per-resource store
# decisions, never implicit. `--to-legacy` is the mirror of `--to-cellules` and
# cannot be combined with it, or with `--retire`, for the same resource.

usage_publication <- paste0("Usage: Rscript scripts/publication.R split <sortie> | ",
  "plan [sortie] | listing --output <fichier> | ",
  "adopt <sortie> [--dry-run] [--attestation <file>] | ",
  "apply <ids...> [--confirm-definition <id>] [--retire <id>] ",
  "[--to-cellules <id>]... [--to-legacy <id>]... [--attestation <file>] ",
  "(from pipeline/)")

commande_publication_split <- function(args, root = NULL, out = stdout()) {
  if (length(args) != 2L) stop("Usage: Rscript scripts/publication.R split <sortie> (from pipeline/)",
                               call. = FALSE)
  resultat <- splitter_sortie(args[[2L]], root = root)
  for (i in seq_len(nrow(resultat)))
    cat(sprintf("%s, %s, %s, %s\n", resultat$ressource[[i]], resultat$forme[[i]],
                resultat$version[[i]], resultat$statut[[i]]), file = out)
  invisible(resultat)
}

# `plan` ne se connecte jamais : le listing vif est un fichier explicite. Il lit
# le MAGASIN construit par `split`/`adopt` ; la sortie ne sert qu'aux attributions
# et à son inventaire fermé. Un magasin vide ou incomplet refusait de se voir :
# `plan` annonçait `changed=`/`blocked=no` sur zéro ressource (#1205).
commande_publication_plan <- function(args, root = NULL, lock = NULL, registre = NULL,
                                      live = Sys.getenv("LUSK_LIVE_LISTING", unset = ""),
                                      out = stdout()) {
  if (length(args) > 2L)
    stop("Usage: Rscript scripts/publication.R plan [sortie] (from pipeline/)", call. = FALSE)
  sortie <- if (length(args) == 2L) args[[2L]] else ""
  builds <- construites_depuis_magasin(root)
  attendues <- if (nzchar(sortie)) inventaire_attendu_sortie(sortie) else NULL
  refus <- refus_magasin_plan(builds, attendues)
  if (!is.null(refus)) stop(refus)
  plan <- plan_publication(root = root, builds = builds, live = live, lock = lock,
    registre = registre, attributions = if (nzchar(sortie)) sortie else NULL)
  imprimer_plan_publication(plan, con = out)
  invisible(plan)
}

# Le JSON du listing, exactement le format que relit lire_listing_live_fichier().
texte_listing_publication <- function(listing) {
  as.character(jsonlite::toJSON(
    data.frame(ressource = as.character(listing$ressource),
               version = as.character(listing$version), stringsAsFactors = FALSE),
    dataframe = "rows", auto_unbox = TRUE))
}

# Écriture ATOMIQUE du listing (#1205) : le JSON complet part dans un temporaire
# du MÊME dossier puis est renommé (ecrire_atomique, #1103), en UTF-8 SANS BOM.
# Aucun flux stdout n'intervient : un avis de démarrage (renv) ne peut plus
# corrompre le fichier que `plan` lit.
ecrire_listing_live <- function(listing, chemin) {
  texte <- enc2utf8(paste0(texte_listing_publication(listing), "\n"))
  ecrire_atomique(function(temporaire) {
    con <- file(temporaire, open = "wb")
    on.exit(close(con), add = TRUE)
    writeBin(charToRaw(texte), con)
  }, chemin)
  invisible(chemin)
}

# Listing vivant du registre (lister_registre_publication, apply_publication.R),
# écrit en JSON dans un FICHIER que `plan` relit. La forme stdout est RETIRÉE
# (#1205) : renv imprime son avis de démarrage sur stdout AVANT notre code, donc
# `listing > live.json` produisait un fichier illisible. Refuser est plus sûr
# qu'un flux qu'on ne peut pas garantir propre.
commande_publication_listing <- function(args, lock = NULL, registre = NULL, con = NULL,
                                         out = stdout()) {
  if (length(args) != 3L || !identical(args[[2L]], "--output") || !nzchar(args[[3L]]))
    stop("Usage: Rscript scripts/publication.R listing --output <fichier> (from pipeline/)",
         call. = FALSE)
  listing <- lister_registre_publication(lock = lock, registre = registre, con = con)
  ecrire_listing_live(listing, args[[3L]])
  cat(sprintf("listing=%s resources=%d\n", args[[3L]], nrow(listing)), file = out)
  invisible(listing)
}

commande_publication_adopt <- function(args, root = NULL, lock = NULL, registre = NULL,
                                       con = NULL, receipts_dir = NULL,
                                       commit_sha = Sys.getenv("GITHUB_SHA", unset = ""),
                                       projections = NULL, reference = NULL, digests = NULL,
                                       metadata_directory = NULL, attestation = NULL,
                                       out = stdout()) {
  usage <- paste0("Usage: Rscript scripts/publication.R adopt <sortie> ",
    "[--dry-run] [--attestation <file>] (from pipeline/)")
  if (length(args) < 2L || startsWith(args[[2L]], "--")) stop(usage, call. = FALSE)
  reste <- args[-(1L:2L)]; dry_run <- FALSE; i <- 1L
  while (i <= length(reste)) {
    token <- reste[[i]]
    if (identical(token, "--dry-run")) { dry_run <- TRUE; i <- i + 1L }
    else if (identical(token, "--attestation")) {
      if (i == length(reste)) stop("Missing file after --attestation", call. = FALSE)
      attestation <- reste[[i + 1L]]; i <- i + 2L
    } else stop(usage, call. = FALSE)
  }
  resultat <- adopter_ressources(args[[2L]], dry_run = dry_run, root = root,
    lock = lock, registre = registre, con = con, receipts_dir = receipts_dir,
    commit_sha = commit_sha, projections = projections, reference = reference,
    digests = digests, metadata_directory = metadata_directory,
    attestation = attestation)
  imprimer_adoption(resultat, con = out)
  invisible(resultat)
}

commande_publication_apply <- function(args, root = NULL, lock = NULL, registre = NULL,
                                       con = NULL, receipts_dir = NULL,
                                       commit_sha = Sys.getenv("GITHUB_SHA", unset = ""),
                                       attestation = NULL, out = stdout()) {
  if (length(args) < 2L)
    stop(paste0("Usage: Rscript scripts/publication.R apply <ids...> ",
      "[--confirm-definition <id>] [--retire <id>] [--to-cellules <id>]... ",
      "[--to-legacy <id>]... [--attestation <file>] (from pipeline/)"),
      call. = FALSE)
  reste <- args[-1L]
  confirmer <- character(); retirer <- character(); ids <- character()
  deplacer <- character(); rapatrier <- character()
  i <- 1L
  while (i <= length(reste)) {
    token <- reste[[i]]
    if (identical(token, "--confirm-definition") || identical(token, "--retire") ||
        identical(token, "--to-cellules") || identical(token, "--to-legacy")) {
      if (i == length(reste)) stop("Missing id after ", token, call. = FALSE)
      if (identical(token, "--confirm-definition")) confirmer <- c(confirmer, reste[[i + 1L]])
      else if (identical(token, "--to-cellules")) deplacer <- c(deplacer, reste[[i + 1L]])
      else if (identical(token, "--to-legacy")) rapatrier <- c(rapatrier, reste[[i + 1L]])
      else retirer <- c(retirer, reste[[i + 1L]])
      i <- i + 2L
    } else if (identical(token, "--attestation")) {
      if (i == length(reste)) stop("Missing file after --attestation", call. = FALSE)
      attestation <- reste[[i + 1L]]; i <- i + 2L
    } else {
      ids <- c(ids, token)
      i <- i + 1L
    }
  }
  if (length(ids) && length(retirer))
    stop("--retire cannot be mixed with normal apply ids in one command", call. = FALSE)
  cibles <- c(ids, retirer)
  if (!length(cibles)) stop("apply requires at least one resource id", call. = FALSE)
  resultat <- apply_publication(cibles, confirm_definition = confirmer,
    retire = length(retirer) > 0L, root = root, lock = lock, registre = registre, con = con,
    receipts_dir = receipts_dir, commit_sha = commit_sha,
    attestation = attestation, to_cellules = deplacer, to_legacy = rapatrier)
  for (recette in resultat$receipts)
    cat(sprintf("applied %s %s %s -> %s\n", recette$ressource, recette$operation,
                if (is.null(recette$old_version)) "none" else recette$old_version,
                recette$new_version), file = out)
  invisible(resultat)
}

# Dispatcheur UNIQUE : `scripts/publication.R` l'appelle avec commandArgs ; les
# tests l'appellent avec les mêmes arguments et leurs injections.
executer_commande_publication <- function(args, ...) {
  commande <- if (length(args)) args[[1L]] else ""
  fonction <- switch(commande, split = commande_publication_split,
    plan = commande_publication_plan, listing = commande_publication_listing,
    adopt = commande_publication_adopt, apply = commande_publication_apply, NULL)
  if (is.null(fonction)) stop(usage_publication, call. = FALSE)
  fonction(args, ...)
}
