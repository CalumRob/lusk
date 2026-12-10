# publication_v2 ----------------------------------------------------------------
# Publication de la Forme commune en base v2 (ADR-0053, #1356 PR2) : le seul
# chemin fichier → base. `publish <resource>` remplace une ressource en UNE
# transaction, après validation complète du fichier par le lecteur PR1
# (`lire_forme_commune()`, qui applique la même validation que l'écrivain —
# aucune validation propre ici, sauf les faits de liaison à la base vivante :
# version de référence, Ensemble de cibles, dictionnaire des statuts).
#
# Adaptation au schéma canonique (`inst/extdata/v2-schema.sql`, appliqué par
# `installer_schema_v2()`, l'unique applier) :
#   - `coordinate text[]` porte les clés PRÉFIXÉES par leur axe
#     (`typequ:A104`) : le préfixe est ajouté ICI, le seul endroit ;
#   - les mots de Statut de Cellule deviennent des codes `smallint` lus dans
#     `cellule_status` (jamais codés en dur) ;
#   - les jeux de sources du descripteur deviennent des lignes
#     `source_version` + `source_set`/`source_set_member`, dédupliquées par
#     contenu de jeu.
#
# Transfert des cellules : table de staging TEMPORAIRE alimentée par COPY
# (littéraux de tableaux PostgreSQL en texte, nombres formatés en "%.17g" —
# aller-retour exact vers float8, prouvé par les tests), puis un seul
# INSERT…SELECT qui caste les littéraux. Aucun pivot ni formatage SQL des
# valeurs : le fichier est déjà large et aligné.
#
# `lire_ressource_v2()` est l'unique lecteur de la base publiée : il
# reconstruit la même table longue que `lire_forme_commune()` (même
# validation partagée) pour prouver l'aller-retour exact de la note §7.

fail_v2 <- function(...) stop("Publication v2 : ", ..., call. = FALSE)

# --- Connexion -----------------------------------------------------------------

valider_nom_schema_v2 <- function(schema) {
  if (!is.character(schema) || length(schema) != 1L || is.na(schema) ||
      !grepl("^[a-z_][a-z0-9_]*$", schema)) {
    fail_v2("nom de schéma invalide : « ", paste(schema, collapse = ", "),
            " » (minuscules, chiffres, _)")
  }
  schema
}

parametres_connexion_v2 <- function() {
  port <- suppressWarnings(as.integer(Sys.getenv("LUSK_V2_PORT", "5432")))
  if (is.na(port)) fail_v2("LUSK_V2_PORT doit être un entier")
  list(host = Sys.getenv("LUSK_V2_HOST", "127.0.0.1"),
       port = port,
       dbname = Sys.getenv("LUSK_V2_DB", "lusk_v2"),
       user = Sys.getenv("LUSK_V2_USER", "lusk_v2"),
       schema = valider_nom_schema_v2(
         Sys.getenv("LUSK_V2_SCHEMA", "public")))
}

# Connexion DBI/RPostgres : hôte/port/base/joueur/schéma lus dans
# LUSK_V2_HOST/PORT/DB/USER/SCHEMA, mot de passe uniquement par libpq
# (passfile — jamais une valeur dans le code ou l'environnement de l'app).
connexion_v2 <- function() {
  p <- parametres_connexion_v2()
  con <- DBI::dbConnect(RPostgres::Postgres(), host = p$host, port = p$port,
                        dbname = p$dbname, user = p$user)
  DBI::dbExecute(con, paste0("SET search_path TO ",
                             DBI::dbQuoteIdentifier(con, p$schema)))
  attr(con, "schema_v2") <- p$schema
  con
}

v2_executer <- function(con, sql, params = list()) {
  q <- DBI::dbSendQuery(con, sql)
  on.exit(DBI::dbClearResult(q))
  if (length(params)) DBI::dbBind(q, params = params)
  invisible(TRUE)
}

v2_lire <- function(con, sql, params = list()) {
  q <- DBI::dbSendQuery(con, sql)
  on.exit(DBI::dbClearResult(q))
  if (length(params)) DBI::dbBind(q, params = params)
  DBI::dbFetch(q)
}

# --- Installation du schéma (l'unique applier de v2-schema.sql) ----------------

chemin_schema_v2 <- function() {
  candidats <- c(system.file("extdata", "v2-schema.sql", package = "lusk"),
                 file.path("inst", "extdata", "v2-schema.sql"))
  trouve <- candidats[nzchar(candidats) & file.exists(candidats)]
  if (!length(trouve)) {
    fail_v2("v2-schema.sql introuvable (ni package installé, ni inst/extdata)")
  }
  trouve[[1]]
}

installer_schema_v2 <- function(con, chemin = chemin_schema_v2()) {
  lignes <- readLines(chemin, warn = FALSE)
  # Les commentaires de ligne pleine ne portent aucun SQL ; les retirer rend
  # le découpage « un énoncé par ligne finissant en ; » sûr pour ce fichier
  # canonique (aucune chaîne ne contient « ;\n »).
  lignes <- lignes[!grepl("^\\s*--", lignes)]
  txt <- paste(lignes, collapse = "\n")
  enonces <- trimws(strsplit(txt, ";\n", fixed = TRUE)[[1]])
  for (enonce in enonces[nzchar(enonces)]) {
    DBI::dbExecute(con, paste0(enonce, ";"))
  }
  invisible(TRUE)
}

# --- Littéraux de tableaux PostgreSQL (staging COPY) ---------------------------

formater_tableau_float8 <- function(v) {
  if (!length(v)) return("{}")
  fmt <- ifelse(is.na(v), "NULL", sprintf("%.17g", as.numeric(v)))
  paste0("{", paste(fmt, collapse = ","), "}")
}

formater_tableau_entier <- function(v) {
  if (!length(v)) return("{}")
  fmt <- ifelse(is.na(v), "NULL", sprintf("%d", as.integer(v)))
  paste0("{", paste(fmt, collapse = ","), "}")
}

formater_tableau_texte <- function(v) {
  if (!length(v)) return("{}")
  echappe <- gsub("\\", "\\\\", v, fixed = TRUE)
  echappe <- gsub('"', '\\"', echappe, fixed = TRUE)
  fmt <- ifelse(is.na(v), "NULL", paste0('"', echappe, '"'))
  paste0("{", paste(fmt, collapse = ","), "}")
}

# --- Égalité canonique des descripteurs ---------------------------------------
# Comparaison sémantique profonde : l'ordre des clés d'objet est libre (jsonb
# réordonne), les entiers JSON reviennent en numériques, null devient un
# sentinelle unique.

canon_descripteur_v2 <- function(x) {
  if (is.null(x)) return("__null__")
  if (is.list(x)) {
    if (!length(x)) return("__vide__")
    noms <- names(x)
    if (!is.null(noms)) {
      if (any(!nzchar(noms))) return(lapply(unname(x), canon_descripteur_v2))
      o <- order(noms)
      return(stats::setNames(lapply(x[o], canon_descripteur_v2), noms[o]))
    }
    return(lapply(x, canon_descripteur_v2))
  }
  if (length(x) == 1L && is.atomic(x) && is.na(x) &&
      !is.numeric(x)) {
    return("__null__")
  }
  if (is.numeric(x)) return(as.numeric(x))
  x
}

descripteurs_forme_egaux <- function(a, b) {
  identical(canon_descripteur_v2(a), canon_descripteur_v2(b))
}

# --- Résolution du fichier d'une ressource -------------------------------------

repertoire_formes_v2 <- function() {
  Sys.getenv("LUSK_FORMES_COMMUNES", file.path("data", "formes_communes"))
}

resoudre_forme_v2 <- function(resource_id, hash = NULL,
                              repertoire = repertoire_formes_v2()) {
  if (!is.character(resource_id) || length(resource_id) != 1L ||
      !grepl("^[a-z0-9_]+$", resource_id)) {
    fail_v2("resource_id doit être un slug [a-z0-9_] : « ",
            paste(resource_id, collapse = ", "), " »")
  }
  dossier <- file.path(repertoire, resource_id)
  if (is.null(hash)) {
    pointeur <- file.path(dossier, "courant.txt")
    if (!file.exists(pointeur)) {
      fail_v2("courant.txt introuvable pour « ", resource_id, " » dans ",
              dossier, " : publier avec un hash explicite")
    }
    hash <- trimws(readLines(pointeur, warn = FALSE)[1])
  }
  if (!grepl("^[0-9a-f]{64}$", hash)) {
    fail_v2("hash invalide (SHA-256 hex attendu) : « ", hash, " »")
  }
  chemin <- file.path(dossier, paste0(hash, ".parquet"))
  descripteur <- file.path(dossier, paste0(hash, ".descriptor.json"))
  if (!file.exists(chemin)) fail_v2("Forme commune introuvable : ", chemin)
  if (!file.exists(descripteur)) {
    fail_v2("descripteur introuvable : ", descripteur)
  }
  list(chemin = chemin, descripteur_chemin = descripteur, hash = hash,
       resource_id = resource_id)
}

# --- Faits vivants lus en base --------------------------------------------------
# reference_info (version unique), Ensemble de cibles du descripteur (ordre
# des membres = ordre des cibles), dictionnaire des statuts.

contexte_v2 <- function(con, descripteur) {
  ref <- v2_lire(con, "SELECT version FROM reference_info WHERE id = 1")
  if (nrow(ref) != 1L) {
    fail_v2("reference_info absente ou multiple : la Référence territoriale ",
            "vivante n'est pas publiée dans ce schéma")
  }
  version_vivante <- as.character(ref$version[[1]])
  jeu <- v2_lire(con,
                 "SELECT target_set_id FROM target_set WHERE set_id = $1",
                 list(descripteur$target_set))
  if (nrow(jeu) != 1L) {
    fail_v2("Ensemble de cibles inconnu en base : « ",
            descripteur$target_set, " »")
  }
  membres <- v2_lire(con, paste0(
    "SELECT t.territory_id FROM target_set_member m ",
    "JOIN territory t ON t.reference_position = m.reference_position ",
    "WHERE m.target_set_id = $1 ORDER BY m.set_position"),
    list(as.integer(jeu$target_set_id[[1]])))
  statuts <- v2_lire(con,
                     "SELECT code, label FROM cellule_status ORDER BY code")
  list(version_vivante = version_vivante,
       target_set_id = as.integer(jeu$target_set_id[[1]]),
       ordre_cibles = as.character(membres$territory_id),
       codes_statut = stats::setNames(as.integer(statuts$code),
                                      as.character(statuts$label)))
}

date_texte_v2 <- function(x) {
  fmt <- function(v) {
    if (length(v) == 0L || is.na(v)) return(NA_character_)
    format(as.Date(v), "%Y-%m-%d")
  }
  if (length(x) == 1L) return(fmt(x))
  vapply(x, fmt, "")
}

# --- Publish --------------------------------------------------------------------

# Publie le fichier Forme commune `chemin` (connexion déjà ouverte, schéma
# déjà en search_path). Étapes : hash des octets, descripteur PR1, faits
# vivants, lecture+validation PR1 contre l'ordre vivant, chemin rapide,
# puis UNE transaction (dictionnaires de sources, ressource, DELETE +
# staging COPY + INSERT des cellules). `dry_run` s'arrête avant toute
# écriture. Retour : reçu (list).
publier_forme_v2 <- function(con, chemin, hash_attendu = NULL,
                             resource_id_attendu = NULL, dry_run = FALSE) {
  t0 <- proc.time()[["elapsed"]]
  if (!file.exists(chemin)) fail_v2("Forme commune introuvable : ", chemin)
  descripteur_chemin <- sub("\\.parquet$", ".descriptor.json", chemin)
  if (identical(descripteur_chemin, chemin)) {
    fail_v2("le chemin doit finir par .parquet : ", chemin)
  }
  if (!file.exists(descripteur_chemin)) {
    fail_v2("descripteur introuvable : ", descripteur_chemin)
  }
  hash <- sha256_fichier(c(chemin, descripteur_chemin))
  souche <- sub("\\.parquet$", "", basename(chemin))
  if (!is.null(hash_attendu) && !identical(hash_attendu, hash)) {
    fail_v2("hash incohérent : attendu ", hash_attendu,
            ", calculé ", hash)
  }
  if (grepl("^[0-9a-f]{64}$", souche) && !identical(souche, hash)) {
    fail_v2("hash incohérent avec le nom de fichier : ", souche,
            " ≠ ", hash)
  }
  desc_brut <- jsonlite::fromJSON(descripteur_chemin, simplifyVector = FALSE)
  requis <- c("resource_id", "unit", "composable", "axes", "target_set",
              "sources", "source_sets", "reference_version")
  if (!all(requis %in% names(desc_brut))) {
    fail_v2("descripteur incomplet : champs requis absents")
  }
  descripteur <- valider_descripteur_forme(
    descripteur_depuis_json(desc_brut))
  if (!is.null(resource_id_attendu) &&
      !identical(descripteur$resource_id, resource_id_attendu)) {
    fail_v2("le descripteur annonce « ", descripteur$resource_id,
            " », pas « ", resource_id_attendu, " »")
  }
  ctx <- contexte_v2(con, descripteur)
  if (!identical(descripteur$reference_version, ctx$version_vivante)) {
    fail_v2("version de référence incompatible : le fichier est aligné sur « ",
            descripteur$reference_version,
            " », la base vivante sur « ", ctx$version_vivante, " »")
  }
  # La validation complète du fichier, contre l'ordre vivant du jeu :
  # c'est lire_forme_commune (PR1) qui tranche, rien d'autre.
  long <- lire_forme_commune(chemin, ctx$ordre_cibles)
  noms_axes <- vapply(descripteur$axes, `[[`, "", "name")
  nb_cibles <- length(ctx$ordre_cibles)
  ncombo <- nrow(long) %/% nb_cibles
  if (!identical(descripteur$resource_id, desc_brut$resource_id)) {
    fail_v2("resource_id du descripteur incohérent")
  }
  recu <- list(resource_id = descripteur$resource_id, hash = hash,
               chemin = chemin, lignes = ncombo,
               elements = ncombo * nb_cibles,
               reference_version = descripteur$reference_version,
               dry_run = isTRUE(dry_run), deja_publie = FALSE)
  # Statuts : chaque mot du fichier doit exister dans le dictionnaire vivant.
  mots_db <- unname(ctx$codes_statut[long$statut])
  if (anyNA(mots_db)) {
    mot <- unique(long$statut[is.na(mots_db)])[[1]]
    fail_v2("Statut de Cellule « ", mot,
            " » absent du dictionnaire cellule_status de la base")
  }
  # Chemin rapide : même hash ET même descripteur déjà en base.
  existant <- v2_lire(con, paste0(
    "SELECT content_hash, descriptor::text AS d FROM resource ",
    "WHERE resource_id = $1"), list(descripteur$resource_id))
  if (nrow(existant) == 1L &&
      identical(as.character(existant$content_hash[[1]]), hash) &&
      descripteurs_forme_egaux(
        jsonlite::fromJSON(as.character(existant$d[[1]]),
                           simplifyVector = FALSE),
        desc_brut)) {
    recu$deja_publie <- TRUE
    recu$duree_secondes <- proc.time()[["elapsed"]] - t0
    cat("publish ", recu$resource_id, " ", substr(hash, 1, 12),
        " déjà publié (lignes=", ncombo, " éléments=",
        ncombo * nb_cibles, ", référence=", recu$reference_version, ")\n",
        sep = "")
    return(invisible(recu))
  }
  if (isTRUE(dry_run)) {
    recu$duree_secondes <- proc.time()[["elapsed"]] - t0
    cat("publish (dry-run) ", recu$resource_id, " ", substr(hash, 1, 12),
        " lignes=", ncombo, " éléments=", ncombo * nb_cibles,
        " référence=", recu$reference_version, "\n", sep = "")
    return(invisible(recu))
  }

  # Dictionnaire des versions de sources du descripteur (source_sets =>
  # versions), dans l'ordre du fichier.
  versions_desc <- lapply(desc_brut$sources, function(s) {
    list(source_id = champ_json(s, "source_id"),
         vintage_id = champ_json(s, "vintage_id"),
         observation_date = champ_json(s, "observation_date"),
         publication_date = champ_json(s, "publication_date"),
         license = champ_json(s, "license"),
         attribution = champ_json(s, "attribution"))
  })
  # Jeux de sources par cellule (ids de versions résolus en transaction).
  cle_triplet <- function(b) paste(b$source_id, b$vintage_id, sep = "\r")
  jeux_cellules <- lapply(long$provenance, function(b) {
    sort(unique(cle_triplet(b)))
  })

  DBI::dbBegin(con)
  ouverte <- TRUE
  recu <- tryCatch({
    # Versions de sources : upsert par (source_id, vintage_id), faits vérifiés.
    existant_v <- v2_lire(con, paste0(
      "SELECT source_version_id, source_id, vintage_id, ",
      "observation_date::text AS od, publication_date::text AS pd, ",
      "license, attribution FROM source_version"))
    cle_v <- function(sid, vid) paste(sid, vid, sep = "\r")
    map_v <- stats::setNames(as.integer(existant_v$source_version_id),
                             cle_v(existant_v$source_id,
                                   existant_v$vintage_id))
    prochain_id <- if (nrow(existant_v)) max(as.integer(
      existant_v$source_version_id)) else 0L
    id_de <- stats::setNames(integer(0), character(0))
    for (v in versions_desc) {
      if (anyNA(v$source_id) || !nzchar(v$source_id) ||
          anyNA(v$vintage_id) || !nzchar(v$vintage_id)) {
        fail_v2("source sans source_id/vintage_id dans le descripteur")
      }
      cle <- cle_v(v$source_id, v$vintage_id)
      if (cle %in% names(map_v)) {
        ligne <- existant_v[match(unname(map_v[cle]),
                                  existant_v$source_version_id), ]
        faits_ok <- identical(
          if (is.na(ligne$od[[1]])) NA_character_ else ligne$od[[1]],
          if (is.na(v$observation_date)) NA_character_ else v$observation_date) &&
          identical(if (is.na(ligne$pd[[1]])) NA_character_ else ligne$pd[[1]],
                    if (is.na(v$publication_date)) NA_character_ else
                      v$publication_date) &&
          identical(if (is.na(ligne$license[[1]])) NA_character_ else
                      ligne$license[[1]],
                    if (is.na(v$license)) NA_character_ else v$license) &&
          identical(if (is.na(ligne$attribution[[1]])) NA_character_ else
                      ligne$attribution[[1]],
                    if (is.na(v$attribution)) NA_character_ else
                      v$attribution)
        if (!faits_ok) {
          fail_v2("source_version incohérente en base pour (",
                  v$source_id, ", ", v$vintage_id,
                  ") : faits différents du descripteur")
        }
        id_de[cle] <- unname(map_v[cle])
      } else {
        prochain_id <- prochain_id + 1L
        if (prochain_id > 32767L) {
          fail_v2("dictionnaire source_version épuisé (smallint)")
        }
        d_obs <- suppressWarnings(as.Date(v$observation_date,
                                          format = "%Y-%m-%d"))
        if (!is.na(v$observation_date) && is.na(d_obs)) {
          fail_v2("observation_date invalide pour (", v$source_id,
                  ") : ", v$observation_date)
        }
        d_pub <- suppressWarnings(as.Date(v$publication_date,
                                          format = "%Y-%m-%d"))
        if (!is.na(v$publication_date) && is.na(d_pub)) {
          fail_v2("publication_date invalide pour (", v$source_id,
                  ") : ", v$publication_date)
        }
        v2_executer(con, paste0(
          "INSERT INTO source_version (source_version_id, source_id, ",
          "vintage_id, observation_date, publication_date, license, ",
          "attribution) VALUES ($1,$2,$3,$4::date,$5::date,$6,$7)"),
          list(as.integer(prochain_id), v$source_id, v$vintage_id,
               if (is.na(d_obs)) NA_character_ else format(d_obs),
               if (is.na(d_pub)) NA_character_ else format(d_pub),
               if (is.na(v$license)) NA_character_ else v$license,
               if (is.na(v$attribution)) NA_character_ else v$attribution))
        map_v[cle] <- prochain_id
        id_de[cle] <- prochain_id
      }
    }
    id_triplet <- function(cle) {
      id <- unname(map_v[cle])
      if (is.na(id)) fail_v2("triplet de source hors descripteur : ", cle)
      id
    }
    # Jeux de sources : dédupliqués par contenu (ids de versions triés).
    cle_jeu <- function(ids) paste(sort(as.integer(ids)), collapse = ",")
    precedents <- v2_lire(con, paste0(
      "SELECT s.source_set_id, m.source_version_id FROM source_set s ",
      "JOIN source_set_member m USING (source_set_id)"))
    map_jeu <- list()
    if (nrow(precedents)) {
      par_jeu <- split(as.integer(precedents$source_version_id),
                       as.integer(precedents$source_set_id))
      for (nm in names(par_jeu)) {
        map_jeu[[cle_jeu(par_jeu[[nm]])]] <- as.integer(nm)
      }
    }
    prochain_jeu <- if (length(map_jeu)) max(unlist(map_jeu)) else 0L
    jeux_ids_cellules <- integer(length(jeux_cellules))
    for (si in seq_along(jeux_cellules)) {
      ids <- sort(unique(vapply(jeux_cellules[[si]], id_triplet, 0L)))
      cle <- cle_jeu(ids)
      if (is.null(map_jeu[[cle]])) {
        prochain_jeu <- prochain_jeu + 1L
        if (prochain_jeu > 32767L) {
          fail_v2("dictionnaire source_set épuisé (smallint)")
        }
        v2_executer(con, "INSERT INTO source_set (source_set_id) VALUES ($1)",
                    list(as.integer(prochain_jeu)))
        for (id in ids) {
          v2_executer(con, paste0(
            "INSERT INTO source_set_member (source_set_id, ",
            "source_version_id) VALUES ($1,$2)"),
            list(as.integer(prochain_jeu), as.integer(id)))
        }
        map_jeu[[cle]] <- prochain_jeu
      }
      jeux_ids_cellules[si] <- as.integer(map_jeu[[cle]])
    }
    # Ligne resource d'abord (FK des cellules), puis remplacement des cellules.
    descriptor_txt <- paste(readLines(descripteur_chemin, warn = FALSE),
                            collapse = "\n")
    v2_executer(con, paste0(
      "INSERT INTO resource (resource_id, target_set_id, descriptor, ",
      "content_hash, reference_version, row_count, element_count) ",
      "VALUES ($1,$2,$3::jsonb,$4,$5,$6::bigint,$7::bigint) ",
      "ON CONFLICT (resource_id) DO UPDATE SET ",
      "target_set_id = EXCLUDED.target_set_id, ",
      "descriptor = EXCLUDED.descriptor, ",
      "content_hash = EXCLUDED.content_hash, ",
      "reference_version = EXCLUDED.reference_version, ",
      "row_count = EXCLUDED.row_count, ",
      "element_count = EXCLUDED.element_count, ",
      "published_at = now()"),
      list(descripteur$resource_id, as.integer(ctx$target_set_id),
           descriptor_txt, hash, descripteur$reference_version,
           as.character(ncombo), as.character(ncombo * nb_cibles)))
    v2_executer(con, "DELETE FROM cell WHERE resource_id = $1",
                list(descripteur$resource_id))
    # Staging COPY par tranches de lignes, puis INSERT…SELECT avec casts.
    v2_executer(con, paste0(
      "CREATE TEMP TABLE v2_staging_cell (coordinate text, ",
      "\"values\" text, numerators text, denominators text, ",
      "statuses text, source_set_ids text) ON COMMIT DROP"))
    combo_de <- rep(seq_len(ncombo), each = nb_cibles)
    lignes_combo <- split(seq_len(nrow(long)), combo_de)
    fabrique_chunk <- function(idx) {
      coords <- character(length(idx))
      vals <- rep(NA_character_, length(idx))
      nums <- rep(NA_character_, length(idx))
      dens <- rep(NA_character_, length(idx))
      sts <- character(length(idx))
      srcs <- character(length(idx))
      for (k in seq_along(idx)) {
        i <- idx[k]
        lignes <- lignes_combo[[i]]
        coord <- if (length(noms_axes)) {
          paste0(noms_axes, ":",
                 vapply(noms_axes, function(nm)
                   as.character(long[[nm]][lignes[1]]), ""))
        } else character(0)
        coords[k] <- formater_tableau_texte(coord)
        if (isTRUE(descripteur$composable)) {
          nums[k] <- formater_tableau_float8(long$numerateur[lignes])
          dens[k] <- formater_tableau_float8(long$denominateur[lignes])
        } else {
          vals[k] <- formater_tableau_float8(long$valeur[lignes])
        }
        sts[k] <- formater_tableau_entier(mots_db[lignes])
        srcs[k] <- formater_tableau_entier(jeux_ids_cellules[lignes])
      }
      data.frame(coordinate = coords, values = vals, numerators = nums,
                 denominators = dens, statuses = sts, source_set_ids = srcs,
                 stringsAsFactors = FALSE)
    }
    pas <- 1000L
    debuts <- seq(1L, ncombo, by = pas)
    for (d in debuts) {
      fins <- min(d + pas - 1L, ncombo)
      DBI::dbWriteTable(con, "v2_staging_cell",
                        fabrique_chunk(d:fins), append = TRUE,
                        row.names = FALSE)
    }
    v2_executer(con, paste0(
      "INSERT INTO cell (resource_id, target_set_id, coordinate, ",
      "\"values\", numerators, denominators, statuses, source_set_ids) ",
      "SELECT $1, $2, coordinate::text[], \"values\"::float8[], ",
      "numerators::float8[], denominators::float8[], ",
      "statuses::smallint[], source_set_ids::smallint[] ",
      "FROM v2_staging_cell"),
      list(descripteur$resource_id, as.integer(ctx$target_set_id)))
    n_inserees <- as.integer(v2_lire(con, paste0(
      "SELECT count(*)::int n FROM cell WHERE resource_id = $1"),
      list(descripteur$resource_id))$n[[1]])
    if (!identical(n_inserees, as.integer(ncombo))) {
      fail_v2("insertion incomplète : ", n_inserees, " lignes pour ",
              ncombo, " attendues")
    }
    DBI::dbCommit(con)
    ouverte <- FALSE
    recu
  }, error = function(e) {
    if (isTRUE(ouverte)) try(DBI::dbRollback(con), silent = TRUE)
    stop(conditionMessage(e), call. = FALSE)
  })
  recu$duree_secondes <- proc.time()[["elapsed"]] - t0
  cat("publish ", recu$resource_id, " ", substr(hash, 1, 12),
      " lignes=", ncombo, " éléments=", ncombo * nb_cibles,
      " référence=", recu$reference_version,
      sprintf(" (%.2fs)\n", recu$duree_secondes), sep = "")
  invisible(recu)
}

# Résout le fichier (hash explicite ou courant.txt) puis publie. Ouvre sa
# propre connexion (depuis l'environnement) seulement si `con` est NULL.
publier_ressource_v2 <- function(resource_id, hash = NULL,
                                 repertoire = repertoire_formes_v2(),
                                 con = NULL, dry_run = FALSE) {
  res <- resoudre_forme_v2(resource_id, hash = hash,
                           repertoire = repertoire)
  if (is.null(con)) {
    con <- connexion_v2()
    on.exit(DBI::dbDisconnect(con))
  }
  publier_forme_v2(con, res$chemin, hash_attendu = res$hash,
                   resource_id_attendu = resource_id,
                   dry_run = dry_run)
}

# --- Lecteur de la base publiée -------------------------------------------------
# Reconstruit la table longue depuis cell + dictionnaires et lui applique la
# validation partagée PR1 : même forme de retour que lire_forme_commune
# (provenance en colonne liste), plus le descripteur relu en base.

lire_ressource_v2 <- function(con, resource_id) {
  res <- v2_lire(con, paste0(
    "SELECT target_set_id, descriptor::text AS d, content_hash, ",
    "reference_version FROM resource WHERE resource_id = $1"),
    list(resource_id))
  if (nrow(res) != 1L) {
    fail_v2("ressource non publiée : « ", resource_id, " »")
  }
  desc_db <- jsonlite::fromJSON(as.character(res$d[[1]]),
                                simplifyVector = FALSE)
  descripteur <- valider_descripteur_forme(
    descripteur_depuis_json(desc_db))
  if (!identical(descripteur$resource_id, resource_id) ||
      !identical(as.character(res$reference_version[[1]]),
                 descripteur$reference_version)) {
    fail_v2("resource incohérente en base pour « ", resource_id, " »")
  }
  jeu <- v2_lire(con, "SELECT set_id FROM target_set WHERE target_set_id = $1",
                 list(as.integer(res$target_set_id[[1]])))
  if (nrow(jeu) != 1L ||
      !identical(as.character(jeu$set_id[[1]]),
                 descripteur$target_set)) {
    fail_v2("Ensemble de cibles incohérent en base pour « ",
            resource_id, " »")
  }
  membres <- v2_lire(con, paste0(
    "SELECT t.territory_id FROM target_set_member m ",
    "JOIN territory t ON t.reference_position = m.reference_position ",
    "WHERE m.target_set_id = $1 ORDER BY m.set_position"),
    list(as.integer(res$target_set_id[[1]])))
  ordre_cibles <- as.character(membres$territory_id)
  statuts <- v2_lire(con,
                     "SELECT code, label FROM cellule_status ORDER BY code")
  label_de <- stats::setNames(as.character(statuts$label),
                              as.integer(statuts$code))
  versions <- v2_lire(con, paste0(
    "SELECT source_version_id, source_id, vintage_id, observation_date, ",
    "publication_date, license, attribution FROM source_version"))
  membres_src <- v2_lire(con,
                         "SELECT source_set_id, source_version_id FROM source_set_member")
  bloc_de <- function(set_id) {
    ids <- as.integer(membres_src$source_version_id[
      as.integer(membres_src$source_set_id) == set_id])
    if (!length(ids) || anyNA(match(ids, versions$source_version_id))) {
      fail_v2("jeu de sources incohérent en base (set ", set_id, ")")
    }
    bloc <- data.frame(
      source_id = as.character(versions$source_id[
        match(ids, versions$source_version_id)]),
      vintage_id = as.character(versions$vintage_id[
        match(ids, versions$source_version_id)]),
      observation_date = as.Date(versions$observation_date[
        match(ids, versions$source_version_id)]),
      publication_date = as.Date(versions$publication_date[
        match(ids, versions$source_version_id)]),
      license = as.character(versions$license[
        match(ids, versions$source_version_id)]),
      attribution = as.character(versions$attribution[
        match(ids, versions$source_version_id)]),
      stringsAsFactors = FALSE)
    bloc <- bloc[order(bloc$source_id, bloc$vintage_id,
                       method = "radix"), , drop = FALSE]
    rownames(bloc) <- NULL
    bloc
  }
  cellules <- v2_lire(con, paste0(
    "SELECT to_json(c.coordinate) AS coord, to_json(c.\"values\") AS vals, ",
    "to_json(c.numerators) AS nums, to_json(c.denominators) AS dens, ",
    "to_json(c.statuses) AS sts, to_json(c.source_set_ids) AS sids ",
    "FROM cell c WHERE c.resource_id = $1"),
    list(resource_id))
  parse_tab <- function(txt, type) {
    if (is.na(txt)) return(NULL)
    v <- jsonlite::fromJSON(txt, simplifyVector = TRUE)
    if (type == "texte") {
      if (is.list(v) && !length(v)) return(character(0))
      return(as.character(v))
    }
    if (type == "entier") return(as.integer(v))
    as.numeric(v)
  }
  noms_axes <- vapply(descripteur$axes, `[[`, "", "name")
  nb <- length(ordre_cibles)
  lignes_liste <- list()
  for (i in seq_len(nrow(cellules))) {
    coord <- parse_tab(as.character(cellules$coord[[i]]), "texte")
    vals <- parse_tab(as.character(cellules$vals[[i]]), "nombre")
    nums <- parse_tab(as.character(cellules$nums[[i]]), "nombre")
    dens <- parse_tab(as.character(cellules$dens[[i]]), "nombre")
    sts <- parse_tab(as.character(cellules$sts[[i]]), "entier")
    sids <- parse_tab(as.character(cellules$sids[[i]]), "entier")
    if (!identical(length(coord), length(noms_axes)) ||
        !identical(length(sts), nb) || !identical(length(sids), nb)) {
      fail_v2("cellule incohérente en base pour « ", resource_id, " »")
    }
    if (isTRUE(descripteur$composable)) {
      if (!is.null(vals) || is.null(nums) || is.null(dens) ||
          !identical(length(nums), nb) || !identical(length(dens), nb)) {
        fail_v2("Composantes incohérentes en base pour « ",
                resource_id, " »")
      }
    } else if (is.null(vals) || !is.null(nums) || !is.null(dens) ||
               !identical(length(vals), nb)) {
      fail_v2("valeurs incohérentes en base pour « ", resource_id, " »")
    }
    bare <- character(0)
    if (length(coord)) {
      pos <- regexpr(":", coord, fixed = TRUE)
      if (any(pos < 1L) ||
          !identical(substr(coord, 1, pos - 1), noms_axes)) {
        fail_v2("coordonnées incohérentes en base pour « ",
                resource_id, " » : ", paste(coord, collapse = ","))
      }
      bare <- substr(coord, pos + 1, nchar(coord))
    }
    bloc_ligne <- data.frame(cible = ordre_cibles,
                             stringsAsFactors = FALSE)
    for (ax in seq_along(noms_axes)) {
      bloc_ligne[[noms_axes[ax]]] <- rep(bare[ax], nb)
    }
    if (isTRUE(descripteur$composable)) {
      bloc_ligne$numerateur <- nums
      bloc_ligne$denominateur <- dens
    } else {
      bloc_ligne$valeur <- vals
    }
    mots <- unname(label_de[as.character(sts)])
    if (anyNA(mots)) {
      fail_v2("code de statut inconnu en base pour « ",
              resource_id, " »")
    }
    bloc_ligne$statut <- mots
    bloc_ligne$provenance <- lapply(sids, bloc_de)
    lignes_liste[[i]] <- bloc_ligne
  }
  if (!length(lignes_liste)) {
    fail_v2("ressource sans cellules en base : « ", resource_id, " »")
  }
  long <- do.call(rbind, lignes_liste)
  reconstruit <- valider_forme_commune(long, descripteur, ordre_cibles)
  list(resource_id = resource_id, cellules = tibble::as_tibble(reconstruit$long),
       descripteur = desc_db,
       content_hash = as.character(res$content_hash[[1]]),
       reference_version = as.character(res$reference_version[[1]]),
       ordre_cibles = ordre_cibles,
       target_set = descripteur$target_set)
}
