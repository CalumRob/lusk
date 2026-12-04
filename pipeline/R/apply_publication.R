# `apply` du Plan de publication (ADR-0049 step 2, #1137) ----------------------
# SEUL nouveau code qui ouvre une connexion de service. Tout refus (gel de
# lignage, régression de code, définition non confirmée, fermeture bloquée)
# intervient AVANT LA PREMIÈRE ÉCRITURE. Une seule transaction couvre toutes les
# ressources de la fermeture ; les reçus (base + JSON local) suivent le commit.
#
# Le lecteur de registre (`lire_listing_live_registre`) remplace le listing
# injecté LUSK_LIVE_LISTING comme source vive du plan. Le listing fichier reste
# une option hors-ligne explicite côn côté de `plan` uniquement.

erreur_apply <- function(refus, message) {
  structure(list(message = message, call = NULL, refus = refus),
            class = c("erreur_apply", "error", "condition"))
}

# Analyser `ids` : "ressource" ou "ressource@version" (rollback depuis l'artefact).
analyser_ids_apply <- function(ids) {
  if (!is.character(ids) || !length(ids))
    stop("apply requires at least one resource id", call. = FALSE)
  parties <- strsplit(ids, "@", fixed = TRUE)
  ressources <- vapply(parties, `[[`, character(1), 1L)
  versions <- vapply(parties, function(p) if (length(p) > 1L) p[[2L]] else NA_character_,
                     character(1))
  for (id in ressources) valider_identite_ressource(id)
  if (anyDuplicated(ressources))
    stop("apply received a duplicate resource id", call. = FALSE)
  data.frame(ressource = ressources, version = versions, stringsAsFactors = FALSE)
}

# Refus PUR : aucun accès à la base, aucun write. Le verdict des fermetures est
# UNIQUE (verdict_fermetures dans plan_publication.R), partagé avec `plan`.
# `apply` ne fait que traduire le résultat en erreur_apply : les causes et leur
# propagation ne sont PAS recalculées ici. `confirm_definition` ne lève que la
# cause « définition » des ressources nommées, dans le même verdict.
verifier_refus_apply <- function(plan, cibles, confirm_definition = character()) {
  lignes <- plan$ressources
  indices <- match(cibles, as.character(lignes$ressource))
  if (anyNA(indices))
    stop(erreur_apply("artefact_absent",
      paste0("apply : ressource sans artefact construit : ",
             paste(cibles[is.na(indices)], collapse = ","), " — zéro écriture.")))

  verdict <- verdict_fermetures(lignes,
    if (is.null(plan$artefacts)) list() else plan$artefacts,
    cibles, confirmes = as.character(confirm_definition))
  for (causes in verdict$causes_groupes) {
    if (!length(causes)) next
    types <- unique(vapply(causes, `[[`, character(1), "type"))
    refus <- if (length(types) == 1L) types[[1L]] else "fermeture_bloquee"
    prefix <- switch(refus,
      gel = "gel de lignage refusé pour ",
      regression = "régression de code pour ",
      definition = "définition modifiée non confirmée pour ",
      "fermeture bloquée pour ")
    suffix <- if (identical(refus, "definition"))
      " — passer --confirm-definition <id> — zéro écriture." else " — zéro écriture."
    stop(erreur_apply(refus, paste0("apply : ", prefix,
      paste(vapply(causes, `[[`, character(1), "motif"), collapse = "; "), suffix)))
  }
  invisible(TRUE)
}

# Charger les artefacts construits SANS connexion : le préflight (adaptateurs,
# gel) travaille sur le magasin local avant même l'ouverture de la base.
charger_artefacts_construits <- function(builds, root = NULL) {
  artefacts <- list()
  for (i in seq_len(nrow(builds))) {
    id <- as.character(builds$ressource[[i]])
    version <- as.character(builds$version[[i]])
    forme <- if ("forme" %in% names(builds)) as.character(builds$forme[[i]]) else NULL
    artefacts[[id]] <- lire_artefact_ressource(id, version, root = root, forme = forme)
  }
  artefacts
}

# Index de dépendances SANS charger les faits, comparaisons ou lignages. La
# cascade déclarée est inverse : publier une scalaire entraîne les profils qui
# déclarent dépendre d'elle. Il faut donc examiner le descripteur de chaque
# build courant, mais seul ce grain est lu et vérifié. Les artefacts complets
# (et tous leurs contrôles) restent réservés à la fermeture réellement appliquée
# et à ses dépendances directes/transitives.
charger_dependances_artefacts_construits <- function(builds, root = NULL) {
  artefacts <- list()
  for (i in seq_len(nrow(builds))) {
    id <- as.character(builds$ressource[[i]])
    version <- as.character(builds$version[[i]])
    forme <- if ("forme" %in% names(builds)) as.character(builds$forme[[i]]) else NULL
    dossier <- file.path(racine_artefacts(root), id, version)
    manifest <- jsonlite::fromJSON(file.path(dossier, "manifest.json"),
                                   simplifyVector = FALSE)
    if (!identical(manifest$ressource, id) || !identical(manifest$version, version) ||
        (!is.null(forme) && !identical(manifest$forme, forme)))
      stop("Artefact de ressource manifest disagrees with its address", call. = FALSE)
    chemin <- file.path(dossier, ARTEFACTES_FICHIERS[["descripteur"]])
    if (!file.exists(chemin))
      stop("Artefact de ressource is incomplete at ", dossier, call. = FALSE)
    attendu <- manifest$hashes[["descripteur"]]
    if (is.null(attendu) || !identical(as.character(tools::md5sum(chemin)),
                                      as.character(attendu)))
      stop("Artefact de ressource checksum mismatch at ", dossier, call. = FALSE)
    artefacts[[id]] <- list(ressource = id, version = version, forme = manifest$forme,
      contenu = list(descriptor = readRDS(chemin)))
  }
  artefacts
}

# Refus PRÉFLIGHT : chaque membre de la fermeture doit avoir l'écrivain de son
# magasin. Une ressource explicitement déplacée (`--to-cellules`) est écrite par
# l'UNIQUE écrivain générique (ADR-0050) ; toute autre reste sur l'adaptateur de
# sa forme. Une ressource ramenée (`--to-legacy`, #1241) suit exactement la même
# règle que l'apply normal — l'adaptateur de sa forme est son seul écrivain — et
# partage donc ce contrôle : sans adaptateur, le retour est refusé AVANT toute
# connexion, sous la même raison `adaptateur_absent`. Aucune connexion, aucune
# écriture — y compris `projeter` pour un `apply` normal (la retirement n'a besoin
# que de `remplacer`).
verifier_adaptateurs_apply <- function(cibles, artefacts, retire = FALSE,
                                       to_cellules = character()) {
  manquants <- character()
  for (ressource in cibles) {
    artefact <- artefacts[[ressource]]
    if (ressource %in% to_cellules) {
      if (!is.list(artefact$cellules))
        stop(erreur_apply("cellules_absentes", paste0(
          "apply : --to-cellules ", ressource,
          " mais son artefact ne porte pas de Cellules — zéro connexion, zéro écriture.")))
      if (!is.function(remplacer_cellules))
        manquants <- c(manquants, paste0(ressource, "(cellule)"))
      next
    }
    forme <- if (is.null(artefact)) NA_character_ else as.character(artefact$forme)
    handler <- if (is.na(forme)) NULL else REGISTRE_FORMES_RESSOURCE[[forme]]
    if (is.na(forme) || is.null(handler) || !is.function(handler$remplacer) ||
        (!isTRUE(retire) && !is.function(handler$projeter))) {
      manquants <- c(manquants, paste0(ressource, "(",
        if (is.na(forme)) "?" else forme, ")"))
    }
  }
  if (length(manquants))
    stop(erreur_apply("adaptateur_absent", paste0(
      "apply : aucun adaptateur pour ", paste(manquants, collapse = ", "),
      " — zéro connexion, zéro écriture.")))
  invisible(TRUE)
}

# Référence territoriale : `apply` ne la publie JAMAIS (changement de classe E,
# ADR-0049) — il la LIT sous le verrou du producteur de référence, dans sa
# propre transaction et AVANT tout write. Une SEULE lecture live, partagée par
# TOUS les adaptateurs qui ont besoin des lignes de référence (série,
# collection, AEDAR) : les adaptateurs ne rouvrent jamais la lecture.
lire_reference_live_apply <- function(con) {
  version <- DBI::dbGetQuery(con,
    "SELECT content_version FROM table_publication WHERE table_name='territory_reference'")
  version_live <- if (is.data.frame(version) && nrow(version) &&
                      !is.na(version$content_version[[1L]]))
    as.character(version$content_version[[1L]]) else NA_character_
  rows <- DBI::dbGetQuery(con, paste0(
    "SELECT territory_id,territory_type,epci_id,density_class_code,",
    "littoral_code,littoral_classement_source FROM territory_reference"))
  list(version = version_live, rows = rows)
}

# Un artefact est lié à la version de référence portée par sa comparaison ;
# lire une autre version (ou aucune) doit refuser avec une raison NOMMÉE,
# jamais une erreur de trigger SQL. La référence déjà lue dans la transaction
# est passée par `reference` : aucune seconde lecture.
verifier_reference_live_apply <- function(con, artefacts, cibles, reference = NULL,
                                           operation = "apply") {
  attendus <- unique(unlist(lapply(cibles, function(id) {
    artefact <- artefacts[[id]]
    comparaison <- if (is.list(artefact)) artefact$contenu$comparison else NULL
    if (is.list(comparaison) && !is.null(comparaison$reference_content_version))
      as.character(comparaison$reference_content_version)[[1L]] else NULL
  }), use.names = FALSE))
  attendus <- attendus[!is.na(attendus) & nzchar(attendus)]
  if (!length(attendus)) return(invisible(TRUE))
  if (length(attendus) > 1L)
    stop(erreur_apply("reference_divergente", paste0(
      operation, " : reference_divergente: artefacts liés à plusieurs références (",
      paste(attendus, collapse = ","), ") — zéro écriture.")))
  version_live <- if (is.null(reference)) NULL else reference$version
  if (is.null(version_live)) version_live <- lire_reference_live_apply(con)$version
  if (is.na(version_live) || !nzchar(version_live))
    stop(erreur_apply("reference_absente", paste0(
      operation, " : reference_absente: aucune référence territoriale publiée ",
      "(table_publication['territory_reference']) — zéro écriture.")))
  if (!identical(version_live, attendus[[1L]]))
    stop(erreur_apply("reference_divergente", paste0(
      operation, " : reference_divergente: live ", version_live,
      ", artefact ", attendus[[1L]], " — zéro écriture.")))
  invisible(TRUE)
}

# Setup partagé de la session de service : une seule isolation, un seul verrou
# de référence, une seule lecture et le même préflight pour apply et adopt.
preparer_session_service_publication <- function(con, artefacts, cibles,
                                                  operation = "apply",
                                                  garde_schema = NULL) {
  DBI::dbExecute(con, "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
  DBI::dbGetQuery(con, "SELECT pg_advisory_xact_lock(593, 1)")
  reference <- lire_reference_live_apply(con)
  verifier_reference_live_apply(con, artefacts, cibles, reference = reference,
                                operation = operation)
  # Operation-specific schema refusal belongs AFTER the shared isolation, lock
  # and reference preflight. It remains in this transaction and before writes.
  if (!is.null(garde_schema)) garde_schema(con)
  reference
}

# SEAM PARTAGÉE apply/adopt (#1142) : le gel de lignage est évalué ici,
# immédiatement avant l'unique dbConnect du nouveau chemin. Les deux opérations
# passent par cette fonction; aucun allowlist ne doit être ajouté pour adopt.
# `con` injecté sert uniquement les tests et conserve le même préflight.
avec_session_service_publication <- function(artefacts, cibles, lock = NULL,
                                             registre = NULL, code, con = NULL,
                                              attestation = NULL) {
  artefacts <- enrichir_lignage_attestation(artefacts, attestation)
  for (ressource in cibles)
    verifier_gel_lignage_ressource(artefacts[[ressource]], registre = registre, lock = lock)
  owns_con <- is.null(con)
  if (owns_con) {
    config <- configuration_service_postgres()
    con <- do.call(DBI::dbConnect, c(list(drv = RPostgres::Postgres()), config))
  }
  on.exit(if (owns_con) try(DBI::dbDisconnect(con), silent = TRUE), add = TRUE)
  code(con)
}

# Listing vivant du registre en LECTURE SEULE, par le même seam de session que
# apply/adopt (aucune ressource à geler : cibles vides). `plan` ne se connecte
# jamais (#1136) : l'opérateur obtient son listing vif ici (`publication.R listing
# --output <fichier>`, #1205)
# et le fournit à `plan` par LUSK_LIVE_LISTING.
lister_registre_publication <- function(lock = NULL, registre = NULL, con = NULL) {
  avec_session_service_publication(list(), character(), lock = lock, registre = registre,
    con = con, code = function(con) {
      verifier_magasin_cellules(con, "listing")
      with_publication_transaction(con, lecture_seule = TRUE,
        lire_listing_live_registre(con))
    })
}

# Statistiques après un basculement de magasin (#1300, défaut #1294) : la
# première lecture qui suit `--to-cellules` était ~2x plus lente sans `ANALYZE`,
# et un balayage a expiré jusqu'à ce qu'autovacuum passe. `apply` analyse donc,
# avant de rendre la main, EXACTEMENT les tables que SA transaction vient
# d'écrire : `pg_stat_xact_user_tables` est une vue par backend qui porte les
# compteurs de la transaction courante, la seule liste dont `apply` dispose sans
# connaître les tables d'une forme ni d'une ressource. `ANALYZE` voit les lignes
# non encore validées de sa propre transaction.
analyser_tables_ecrites <- function(con) {
  tables <- DBI::dbGetQuery(con, paste0(
    "SELECT schemaname,relname FROM pg_stat_xact_user_tables ",
    "WHERE schemaname=current_schema() ",
    "AND (n_tup_ins > 0 OR n_tup_upd > 0 OR n_tup_del > 0) ",
    "ORDER BY schemaname,relname"))
  for (i in seq_len(nrow(tables))) {
    nom <- paste0(DBI::dbQuoteIdentifier(con, tables$schemaname[[i]]), ".",
                  DBI::dbQuoteIdentifier(con, tables$relname[[i]]))
    DBI::dbExecute(con, paste0("ANALYZE ", nom))
  }
  invisible(nrow(tables))
}

# Orchestration. `con` peut être injecté (tests) ; sinon la SEULE ouverture de
# connexion de service du nouveau chemin a lieu dans le seam partagé ci-dessus.
apply_publication <- function(ids, confirm_definition = character(), retire = FALSE,
                              root = NULL, lock = NULL, registre = NULL,
                              attributions = NULL, con = NULL,
                              receipts_dir = NULL, commit_sha = NULL,
                               attestation = NULL, to_cellules = character(),
                              to_legacy = character()) {
  analysés <- analyser_ids_apply(ids)
  attestation <- normaliser_attestation_raccordement(attestation)
  # Le magasin est une décision EXPLICITE par ressource (ADR-0050) : `apply` ne
  # déplace une ressource vers les Cellules que si l'opérateur la nomme, et une
  # ressource déjà déplacée y reste (aucun retour arrière implicite). Le retour
  # (`--to-legacy`, #1241) n'est pas davantage implicite : il n'a lieu que si
  # l'opérateur nomme la ressource.
  to_cellules <- unique(as.character(to_cellules))
  to_legacy <- unique(as.character(to_legacy))
  for (id in to_cellules) valider_identite_ressource(id)
  for (id in to_legacy) valider_identite_ressource(id)
  if (length(to_cellules) && isTRUE(retire))
    stop("apply : --to-cellules ne s'applique pas à une retirement", call. = FALSE)
  if (length(to_cellules) && !all(to_cellules %in% analysés$ressource))
    stop("apply : --to-cellules doit nommer une ressource publiée par ce apply",
         call. = FALSE)
  # Les deux décisions de magasin sont exclusives pour une même ressource, et une
  # retirement ne ramène rien : refus TYPÉS, avant toute connexion et écriture.
  conflit <- intersect(to_cellules, to_legacy)
  if (length(conflit))
    stop(erreur_apply("drapeaux_incompatibles", paste0(
      "apply : --to-cellules et --to-legacy pour la même ressource (",
      paste(conflit, collapse = ","), ") — zéro connexion, zéro écriture.")))
  if (length(to_legacy) && isTRUE(retire))
    stop(erreur_apply("drapeaux_incompatibles", paste0(
      "apply : --to-legacy ne s'applique pas à une retirement — ",
      "zéro connexion, zéro écriture.")))
  if (length(to_legacy) && !all(to_legacy %in% analysés$ressource))
    stop("apply : --to-legacy doit nommer une ressource publiée par ce apply",
         call. = FALSE)

  # --- PRÉFLIGHT 100% LOCAL : aucune connexion, aucune écriture -------------
  builds <- construites_depuis_magasin(root)
  # Version override -> rollback depuis l'artefact de cette version.
  for (i in seq_len(nrow(analysés))) {
    if (!is.na(analysés$version[[i]])) {
      j <- match(analysés$ressource[[i]], as.character(builds$ressource))
      if (is.na(j)) stop(erreur_apply("artefact_absent", paste0(
        "apply : ressource inconnue dans le magasin : ", analysés$ressource[[i]],
        " — zéro connexion, zéro écriture.")))
      builds$version[[j]] <- analysés$version[[i]]
    }
  }
  artefacts_dependances <- if (isTRUE(retire)) list() else
    charger_dependances_artefacts_construits(builds, root)
  cibles <- if (isTRUE(retire)) {
    analysés$ressource
  } else {
    fermeture_cascade_publication(analysés$ressource, artefacts_dependances)
  }
  # Le préflight couvre la COMPOSANTE CONNEXE complète, pas seulement les
  # dépendances forward des cibles. `composantes_cascade` est la seule traversée
  # du graphe : les profils frères qui déclarent la même scalaire partagent le
  # même verdict de refus. La publication, elle, reste limitée à `cibles`.
  composantes <- if (isTRUE(retire)) list(cibles) else
    composantes_cascade(names(artefacts_dependances), artefacts_dependances)
  requis <- unique(c(cibles, unlist(lapply(composantes, function(composante)
    if (any(cibles %in% composante)) composante else character()), use.names = FALSE)))
  indices_requis <- match(requis, as.character(builds$ressource))
  builds_requis <- builds[indices_requis[!is.na(indices_requis)], , drop = FALSE]
  artefacts_pre <- enrichir_lignage_attestation(
    charger_artefacts_construits(builds_requis, root), attestation)
  verifier_adaptateurs_apply(requis, artefacts_pre, retire = retire,
                             to_cellules = to_cellules)

  # Le seam partagé porte le gel AVANT la connexion, puis rend la session au
  # callback. apply et adopt ne peuvent pas dériver ce garde.
  avec_session_service_publication(artefacts_pre, requis, lock = lock,
    registre = registre, con = con, attestation = attestation, code = function(con) {
  # Le magasin fait partie du registre depuis la migration 050 : `apply` l'écrit,
  # donc il l'exige et refuse AVANT toute lecture de registre et toute écriture.
  verifier_magasin_cellules(con, "apply")
  # Le registre vivant est la source du plan (remplace LUSK_LIVE_LISTING).
  live <- lire_listing_live_registre(con)
  plan <- plan_publication(builds = builds_requis, live = live, lock = lock,
                           registre = registre, attributions = attributions, root = root,
                            artefacts = artefacts_pre)
  verifier_refus_apply(plan, requis, confirm_definition)

  recettes <- list()
  with_publication_transaction(con, {
    # Un seul niveau d'isolement pour TOUTE la transaction (comme le producteur
    # AEDAR le faisait) : il est positionné AVANT la première requête, ici.
    reference <- preparer_session_service_publication(con, plan$artefacts, cibles,
                                                       operation = "apply")
    # Le magasin courant de chaque ressource : une ressource déjà déplacée y
    # reste, une ressource historique n'en bouge que si l'opérateur la nomme.
    registre_courant <- lire_registre_ressource(con)
    stockage_courant <- function(id) {
      ligne <- registre_courant[registre_courant$ressource == id, , drop = FALSE]
      if (nrow(ligne) && identical(ligne$storage[[1L]], "cellule")) "cellule" else "legacy"
    }
    # Refus TYPÉ avant la PREMIÈRE écriture : `--to-legacy` sur une ressource que
    # ses propres tables servent déjà est un no-op, jamais un silence.
    if (length(to_legacy)) {
      deja <- to_legacy[vapply(to_legacy, function(id)
        identical(stockage_courant(id), "legacy"), logical(1))]
      if (length(deja))
        stop(erreur_apply("deja_legacy", paste0(
          "apply : --to-legacy ", paste(deja, collapse = ","),
          " mais la ressource est déjà servie par ses tables de forme — zéro écriture.")))
    }
    for (ressource in cibles) {
      artefact <- plan$artefacts[[ressource]]
      if (is.null(artefact))
        stop(erreur_apply("artefact_absent", paste0(
          "apply : artefact absent pour ", ressource, " — zéro écriture.")))
      old <- version_live_ressource(ressource, live)
      # UNE branche de stockage, jamais une branche par forme : le magasin est une
      # propriété de la ressource (ADR-0050), décidée explicitement par l'opérateur.
      stockage <- if (ressource %in% to_cellules) "cellule" else
        if (ressource %in% to_legacy) "legacy" else stockage_courant(ressource)
      if (identical(stockage, "cellule")) {
        if (!is.list(artefact$cellules))
          stop(erreur_apply("cellules_absentes", paste0(
            "apply : ", ressource, " est servie par le magasin de Cellules mais son ",
            "artefact n'en porte pas — zéro écriture.")))
        remplacer_cellules(con, ressource, artefact$cellules,
          as.character(artefact$version), retire = isTRUE(retire),
          forme = as.character(artefact$forme),
          reference_content_version = reference$version)
      } else {
        handler <- REGISTRE_FORMES_RESSOURCE[[as.character(artefact$forme)]]
        if (is.null(handler) || !is.function(handler$remplacer))
          stop(erreur_apply("adaptateur_absent", paste0(
            "apply : aucun adaptateur pour la forme ", artefact$forme,
            " — zéro écriture.")))
        # Le retour (`--to-legacy`, #1241) : les Cellules de la ressource sont
        # supprimées DANS CETTE transaction, par l'unique écrivain du magasin ;
        # l'adaptateur de la forme écrit ensuite ses lignes et le pointeur de
        # registre (`storage = 'legacy'`), dans la même transaction.
        if (ressource %in% to_legacy) supprimer_cellules(con, ressource)
        rows <- if (isTRUE(retire)) NULL else handler$projeter(artefact)
        # The closure's artefact versions travel with the apply so a shape adapter
        # can bind a declared dependency to its RESOURCE version in this same
        # transaction (the DPE profile's required_scalar_version, #1138).
        handler$remplacer(con, ressource, rows, as.character(artefact$version),
                          retire = isTRUE(retire), artefacts = plan$artefacts,
                          reference_content_version = reference$version,
                          reference_rows = reference$rows)
      }
      operation <- if (isTRUE(retire)) "retire" else "apply"
      ecrire_recette_ressource(con = con, ressource = ressource,
        forme = as.character(artefact$forme), operation = operation,
        old_version = if (is.na(old)) NULL else old,
        new_version = as.character(artefact$version), commit_sha = commit_sha,
        confirmed_definition = ressource %in% as.character(confirm_definition),
        lineage_digests = artefact$digests_lignage)
      recettes[[length(recettes) + 1L]] <- list(
        ressource = ressource, forme = as.character(artefact$forme),
        operation = operation, old_version = if (is.na(old)) NULL else old,
        new_version = as.character(artefact$version),
        confirmed_definition = ressource %in% as.character(confirm_definition),
        lineage_digests = artefact$digests_lignage, commit_sha = commit_sha,
        recorded_at = format(Sys.time(), "%Y-%m-%dT%H:%M:%OS3Z", tz = "UTC"))
    }
    # Un basculement remplace le magasin d'une ressource entière : ses tables
    # doivent avoir des statistiques fraîches avant la première lecture.
    if (length(to_cellules) || length(to_legacy)) analyser_tables_ecrites(con)
  })

  # Copie locale APRÈS LE COMMIT (jamais dans la transaction).
  for (recette in recettes) ecrire_recette_locale(recette, receipts_dir)
  invisible(list(applied = vapply(recettes, `[[`, character(1), "ressource"),
                 receipts = recettes, cascade = cibles))
  })
}
