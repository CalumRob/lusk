# publication_v2 ----------------------------------------------------------------
# Publication de la Forme commune en base v2 (ADR-0053, #1356 PR2) : le seul
# chemin fichier → base. `publish <resource>` remplace une ressource en UNE
# transaction ; `publish-reference` (#1358 PR2, plus bas) remplace la
# Référence territoriale vivante dans la même discipline (même verrou, une
# transaction). Chaque forme est validée complètement par son lecteur PR1
# (`lire_forme_commune()` / `lire_reference_v2()`) — aucune validation
# propre ici, sauf les faits de liaison à la base vivante (pour une
# ressource : version de référence, Ensemble de cibles, dictionnaire des
# statuts ; pour la référence : garde des slugs référencés).
#
# Adaptation au schéma canonique (`inst/extdata/v2-schema.sql`, appliqué par
# `installer_schema_v2()`, l'unique applier) :
#   - `coordinate text[]` porte les clés PRÉFIXÉES par leur axe
#     (`typequ:A104`) : le préfixe est ajouté ICI, le seul endroit ;
#   - les mots de Statut de Cellule deviennent des codes `smallint` lus dans
#     `cellule_status` (jamais codés en dur), par matrice entière ;
#   - les jeux de sources du descripteur deviennent des lignes
#     `source_version` + `source_set`/`source_set_member`, dédupliqués par
#     contenu de jeu — sur les quelques jeux DISTINCTS du fichier, jamais
#     par cellule.
#
# Transfert des cellules : table de staging TEMPORAIRE alimentée par COPY
# (littéraux de tableaux PostgreSQL construits matriciellement par tranches
# de lignes, nombres en "%.17g" — aller-retour exact vers float8), puis un
# seul INSERT…SELECT qui caste les littéraux. Aucun travail par cellule :
# le coût est vectoriel en R et en COPY, ce qui rend la taille AEDAR
# tenable (preuve palier lent 1/10 dans pipeline/slow-tests/).
#
# `lire_ressource_v2()` est l'unique lecteur de la base publiée : il lit les
# lignes en matrices et rend la même forme alignée que
# `lire_forme_commune()` (même validation partagée) pour prouver
# l'aller-retour exact de la note §7.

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

# --- Allocation d'ids des dictionnaires -----------------------------------------
# Une seule implémentation du « prochain id » des petits dictionnaires du
# schéma (source_version, source_set, target_set) : max() de la table
# elle-même, lu sous le verrou advisory de publication (pas de séquences au
# schéma). Les couples (table, colonne) sont fermés — ce sont les trois
# sites d'allocation existants, aucun autre n'est prévisible. Appelé à
# chaque insertion nouvelle : les lignes insérées plus tôt dans la même
# transaction sont visibles sur la même connexion, donc jamais réallouées.
v2_prochain_id <- function(con, table, colonne) {
  attendues <- list(source_version = "source_version_id",
                    source_set = "source_set_id",
                    target_set = "target_set_id")
  if (!is.character(table) || length(table) != 1L || is.na(table) ||
      !(table %in% names(attendues)) ||
      !identical(colonne, attendues[[table]])) {
    fail_v2("allocation d'id non prévue pour « ", paste(table, collapse = ","),
            ".", paste(colonne, collapse = ","), " »")
  }
  n <- v2_lire(con, paste0(
    "SELECT COALESCE(max(", DBI::dbQuoteIdentifier(con, colonne),
    "), 0)::int n FROM ", DBI::dbQuoteIdentifier(con, table)))
  as.integer(n$n[[1]]) + 1L
}

# Le schéma v2 est-il installé dans le schéma courant ? `publish-reference`
# (et son lecteur) l'exigent et refusent sinon — jamais de DDL hors
# `installer_schema_v2()` (l'unique applier). Contrôle par le catalogue,
# tables attendues en paramètre (constantes internes).
v2_verifier_tables_v2 <- function(
    con, tables = c("reference_info", "territory", "target_set",
                    "target_set_member", "resource")) {
  presentes <- as.character(v2_lire(con, paste0(
    "SELECT table_name FROM information_schema.tables ",
    "WHERE table_schema = current_schema()"))$table_name)
  manquantes <- setdiff(tables, presentes)
  if (length(manquantes)) {
    fail_v2("schéma v2 non installé dans « ", paste(
      v2_lire(con, "SELECT current_schema() AS s")$s[[1]]),
      " » (tables manquantes : ", paste(manquantes, collapse = ", "),
      ") : installer d'abord avec install-schema")
  }
  invisible(TRUE)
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
  lignes <- lignes[!grepl("^\\s*--", lignes)]
  txt <- paste(lignes, collapse = "\n")
  enonces <- trimws(strsplit(txt, ";\n", fixed = TRUE)[[1]])
  for (enonce in enonces[nzchar(enonces)]) {
    DBI::dbExecute(con, paste0(enonce, ";"))
  }
  invisible(TRUE)
}

# --- Littéraux de tableaux PostgreSQL (staging COPY) ---------------------------
# Une seule implémentation du formatage : matricielle (une chaîne par ligne).
# Elle tokenise la matrice entière en un appel sprintf, puis recolle chaque
# ligne — jamais de boucle par cellule.

# Clé du verrou advisory de publication (une seule pour toutes les
# ressources : un propriétaire, des publications rares — le choix le plus
# simple et correct, voir publier_forme_v2).
cle_verrou_publication_v2 <- function() 13561356L

lignes_litteral <- function(tokens_m) {
  # tokens_m : matrice de chaînes déjà formatées (une par cellule).
  paste0("{", apply(tokens_m, 1L, paste, collapse = ","), "}")
}

formater_matrice_float8 <- function(m) {
  tok <- matrix(ifelse(is.na(m), "NULL", sprintf("%.17g", as.numeric(m))),
                nrow = nrow(m), ncol = ncol(m))
  lignes_litteral(tok)
}

formater_matrice_entier <- function(m) {
  tok <- matrix(ifelse(is.na(m), "NULL", sprintf("%d", as.integer(m))),
                nrow = nrow(m), ncol = ncol(m))
  lignes_litteral(tok)
}

formater_matrice_texte <- function(m) {
  echappe <- gsub("\\", "\\\\", m, fixed = TRUE)
  echappe <- gsub('"', '\\"', echappe, fixed = TRUE)
  tok <- matrix(ifelse(is.na(m), "NULL", paste0('"', echappe, '"')),
                nrow = nrow(m), ncol = ncol(m))
  lignes_litteral(tok)
}

# --- Égalité canonique des descripteurs ---------------------------------------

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

# Lectures vivantes PARTAGÉES publish/lecteur (une implémentation chacune).

v2_lire_reference_info <- function(con) {
  ref <- v2_lire(con, "SELECT version FROM reference_info WHERE id = 1")
  if (nrow(ref) != 1L) {
    fail_v2("reference_info absente ou multiple : la Référence territoriale ",
            "vivante n'est pas publiée dans ce schéma")
  }
  as.character(ref$version[[1]])
}

# Les membres d'un jeu lus en base : avec_types = ordre + types des
# cibles (alignement des formes) ; sinon les POSITIONS de référence —
# la forme des ensembles du descripteur (format 2, #1399), sans id nu.
v2_lire_membres_jeu <- function(con, target_set_id, avec_types = FALSE) {
  membres <- v2_lire(con, paste0(
    "SELECT t.territory_id, t.territory_type, m.reference_position ",
    "FROM target_set_member m ",
    "JOIN territory t ON t.reference_position = m.reference_position ",
    "WHERE m.target_set_id = $1 ORDER BY m.set_position"),
    list(as.integer(target_set_id)))
  if (avec_types) {
    return(list(ordre_cibles = as.character(membres$territory_id),
                types_cibles = as.character(membres$territory_type)))
  }
  as.integer(membres$reference_position)
}

v2_lire_jeu_par_slug <- function(con, set_id) {
  jeu <- v2_lire(con,
                 "SELECT target_set_id FROM target_set WHERE set_id = $1",
                 list(set_id))
  if (nrow(jeu) != 1L) {
    fail_v2("Ensemble de cibles inconnu en base : « ", set_id, " »")
  }
  id <- as.integer(jeu$target_set_id[[1]])
  membres <- v2_lire_membres_jeu(con, id, avec_types = TRUE)
  list(target_set_id = id, ordre_cibles = membres$ordre_cibles,
       types_cibles = membres$types_cibles)
}

v2_lire_jeu_par_id <- function(con, target_set_id) {
  jeu <- v2_lire(con,
                 "SELECT set_id FROM target_set WHERE target_set_id = $1",
                 list(as.integer(target_set_id)))
  if (nrow(jeu) != 1L) {
    fail_v2("Ensemble de cibles introuvable en base : id ",
            target_set_id)
  }
  membres <- v2_lire_membres_jeu(con, target_set_id, avec_types = TRUE)
  list(set_id = as.character(jeu$set_id[[1]]),
       ordre_cibles = membres$ordre_cibles,
       types_cibles = membres$types_cibles)
}

v2_lire_statuts <- function(con) {
  statuts <- v2_lire(con,
                     "SELECT code, label FROM cellule_status ORDER BY code")
  data.frame(code = as.integer(statuts$code),
             label = as.character(statuts$label),
             stringsAsFactors = FALSE)
}

contexte_v2 <- function(con, descripteur) {
  jeu <- v2_lire_jeu_par_slug(con, descripteur$target_set)
  statuts <- v2_lire_statuts(con)
  list(version_vivante = v2_lire_reference_info(con),
       target_set_id = jeu$target_set_id,
       ordre_cibles = jeu$ordre_cibles,
       types_cibles = jeu$types_cibles,
       codes_statut = stats::setNames(statuts$code, statuts$label))
}

lire_descripteur_brut_v2 <- function(descripteur_chemin) {
  if (!file.exists(descripteur_chemin)) {
    fail_v2("descripteur introuvable : ", descripteur_chemin)
  }
  tryCatch(
    jsonlite::fromJSON(descripteur_chemin, simplifyVector = FALSE),
    error = function(e) fail_v2("descripteur illisible (", descripteur_chemin, ") : ",
                                conditionMessage(e))
  )
}

date_texte_v2 <- function(x) {
  fmt <- function(v) {
    if (length(v) == 0L || is.na(v)) return(NA_character_)
    format(as.Date(v), "%Y-%m-%d")
  }
  if (length(x) == 1L) return(fmt(x))
  vapply(x, fmt, "")
}

# --- Résolution des versions de sources -----------------------------------------
# UNE implémentation de l'upsert par (source_id, vintage_id) du dictionnaire
# `source_version`, partagée par `publish` et son `--dry-run`. Les dates
# d'observation et de publication sont des faits : un écart avec la ligne en
# base refuse bruyamment. La licence et l'attribution d'une édition déjà
# publiée sont corrigées sur la ligne existante (le descripteur les tire de
# l'unique table `sources_attributions()`, #1514) et l'édition corrigée est
# rendue dans le reçu. `ecrire = FALSE` (dry-run) fait les mêmes lectures et
# refus, rend les corrections à venir, sans aucune écriture.
resoudre_versions_sources_v2 <- function(con, sources_canon, ecrire = TRUE) {
  existant_v <- v2_lire(con, paste0(
    "SELECT source_version_id, source_id, vintage_id, ",
    "observation_date::text AS od, publication_date::text AS pd, ",
    "license, attribution FROM source_version"))
  cle_v <- function(sid, vid) paste(sid, vid, sep = "\r")
  map_v <- stats::setNames(as.integer(existant_v$source_version_id),
                           cle_v(existant_v$source_id,
                                 existant_v$vintage_id))
  id_version_canon <- integer(nrow(sources_canon))
  corrigees <- list()
  for (i in seq_len(nrow(sources_canon))) {
    v <- sources_canon[i, ]
    cle <- cle_v(v$source_id, v$vintage_id)
    license_v <- if (is.na(v$license)) NA_character_ else v$license
    attribution_v <- if (is.na(v$attribution)) NA_character_ else
      v$attribution
    if (cle %in% names(map_v)) {
      ligne <- existant_v[match(unname(map_v[cle]),
                                existant_v$source_version_id), ]
      od_db <- if (is.na(ligne$od[[1]])) NA_character_ else ligne$od[[1]]
      pd_db <- if (is.na(ligne$pd[[1]])) NA_character_ else ligne$pd[[1]]
      if (!identical(od_db, date_texte_v2(v$observation_date)) ||
          !identical(pd_db, date_texte_v2(v$publication_date))) {
        fail_v2("source_version incohérente en base pour (",
                v$source_id, ", ", v$vintage_id,
                ") : faits différents du descripteur")
      }
      lic_db <- if (is.na(ligne$license[[1]])) NA_character_ else
        ligne$license[[1]]
      att_db <- if (is.na(ligne$attribution[[1]])) NA_character_ else
        ligne$attribution[[1]]
      if (!identical(lic_db, license_v) ||
          !identical(att_db, attribution_v)) {
        if (isTRUE(ecrire)) {
          v2_executer(con, paste0(
            "UPDATE source_version SET license = $1, attribution = $2 ",
            "WHERE source_version_id = $3"),
            list(license_v, attribution_v, unname(map_v[cle])))
        }
        corrigees[[length(corrigees) + 1L]] <- data.frame(
          source_id = as.character(v$source_id),
          vintage_id = as.character(v$vintage_id),
          license = license_v, attribution = attribution_v,
          stringsAsFactors = FALSE)
      }
      id_version_canon[i] <- unname(map_v[cle])
    } else if (isTRUE(ecrire)) {
      prochain_id <- v2_prochain_id(con, "source_version",
                                    "source_version_id")
      if (prochain_id > 32767L) {
        fail_v2("dictionnaire source_version épuisé (smallint)")
      }
      v2_executer(con, paste0(
        "INSERT INTO source_version (source_version_id, source_id, ",
        "vintage_id, observation_date, publication_date, license, ",
        "attribution) VALUES ($1,$2,$3,$4::date,$5::date,$6,$7)"),
        list(as.integer(prochain_id), v$source_id, v$vintage_id,
             date_texte_v2(v$observation_date),
             date_texte_v2(v$publication_date),
             license_v, attribution_v))
      map_v[cle] <- prochain_id
      id_version_canon[i] <- prochain_id
    }
  }
  editions <- if (length(corrigees)) do.call(rbind, corrigees) else
    data.frame(source_id = character(0), vintage_id = character(0),
               license = character(0), attribution = character(0),
               stringsAsFactors = FALSE)
  rownames(editions) <- NULL
  list(id_version_canon = id_version_canon,
       editions_corrigees = editions)
}

editions_recu_v2 <- function(recu) {
  ed <- recu$editions_corrigees
  if (is.null(ed) || !nrow(ed)) return("")
  paste0(if (isTRUE(recu$dry_run)) " éditions à corriger : " else
           " éditions corrigées : ",
         paste(sprintf("(%s, %s)", ed$source_id, ed$vintage_id),
               collapse = ", "))
}

# --- Publish --------------------------------------------------------------------
# Le descripteur d'une Forme commune : lecture JSON, garde des unités (liste
# fermée #1366 Q4), champs requis, validation PR1, cohérence avec l'id demandé,
# puis garde des libellés (#1366 Q8) — dans cet ordre stable. Toutes ces gardes
# sont dans cet unique lecteur : `publier_ressource_v2()` l'appelle avant toute
# connexion et `publier_forme_v2()` avant toute transaction. Refuse bruyamment
# sur un fichier illisible, une unité inconnue, un champ absent, un
# resource_id absent/mal formé ou un id qui ne correspond pas à celui demandé —
# sans aucun accès base.
lire_descripteur_forme_v2 <- function(descripteur_chemin,
                                      resource_id_attendu = NULL) {
  desc_brut <- lire_descripteur_brut_v2(descripteur_chemin)
  if (!is.list(desc_brut)) {
    fail_v2("descripteur invalide : un objet JSON est attendu")
  }
  verifier_unite_descripteur_v2(desc_brut)
  requis <- c("resource_id", "unit", "composable", "axes", "target_set",
              "sources", "source_sets", "reference_version", "derivation")
  absents <- setdiff(requis, names(desc_brut))
  if (length(absents)) {
    fail_v2("descripteur incomplet : champs requis absents : ",
            paste(absents, collapse = ", "))
  }
  id_brut <- desc_brut$resource_id
  if (!is.character(id_brut) || length(id_brut) != 1L || is.na(id_brut) ||
      !nzchar(id_brut)) {
    fail_v2("descripteur invalide : resource_id absent ou mal formé")
  }
  descripteur <- valider_descripteur_forme(
    descripteur_depuis_json(desc_brut))
  if (!is.null(resource_id_attendu) &&
      !identical(descripteur$resource_id, resource_id_attendu)) {
    fail_v2("le descripteur annonce « ", descripteur$resource_id,
            " », pas « ", resource_id_attendu, " »")
  }
  verifier_libelles_descripteur_v2(descripteur)
  list(brut = desc_brut, descripteur = descripteur)
}

# Publie le fichier Forme commune `chemin` (connexion déjà ouverte, schéma
# déjà en search_path). Étapes : hash des octets et descripteur PR1 (fichier
# seul), puis UNE transaction dont le PREMIER énoncé est le verrou advisory
# de publication : sous ce verrou (un propriétaire, publications rares —
# choix retenu plutôt que des séquences, le schéma reste inchangé), les
# faits vivants sont lus, le fichier est validé contre l'ordre vivant,
# le chemin rapide est tranché, et les dictionnaires/ressource/cellules
# sont remplacés. Aucune lecture vivante avant BEGIN. `dry_run` fait les
# mêmes lectures sous le verrou puis annule (rollback), sans écriture.
# Retour : reçu (list).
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
  lecture <- lire_descripteur_forme_v2(descripteur_chemin, resource_id_attendu)
  desc_brut <- lecture$brut
  descripteur <- lecture$descripteur
  noms_axes <- vapply(descripteur$axes, `[[`, "", "name")
  DBI::dbBegin(con)
  ouverte <- TRUE
  recu <- tryCatch({
    # PREMIER énoncé de la transaction : sérialiser les publications. Tout
    # le reste (faits vivants, validation contre l'ordre vivant, chemin
    # rapide, allocations d'ids par max() des tables) se fait sous ce verrou.
    v2_lire(con, sprintf("SELECT pg_advisory_xact_lock(%d)",
                         cle_verrou_publication_v2()))
    ctx <- contexte_v2(con, descripteur)
    if (!identical(descripteur$reference_version, ctx$version_vivante)) {
      fail_v2("version de référence incompatible : le fichier est aligné sur « ",
              descripteur$reference_version,
              " », la base vivante sur « ", ctx$version_vivante, " »")
    }
    # La validation complète du fichier, contre l'ordre vivant du jeu :
    # c'est lire_forme_commune (forme alignée) qui tranche, rien d'autre.
    canon <- lire_forme_commune(chemin, ctx$ordre_cibles, ctx$types_cibles)
    nb_cibles <- length(ctx$ordre_cibles)
    ncombo <- nrow(canon$combos)
    recu_local <- list(resource_id = descripteur$resource_id, hash = hash,
                       chemin = chemin, lignes = ncombo,
                       elements = ncombo * nb_cibles,
                       reference_version = descripteur$reference_version,
                       dry_run = isTRUE(dry_run), deja_publie = FALSE,
                       editions_corrigees = data.frame(
                         source_id = character(0),
                         vintage_id = character(0),
                         license = character(0),
                         attribution = character(0),
                         stringsAsFactors = FALSE))
    # Statuts : codes matriciels lus dans le dictionnaire vivant.
    codes_m <- matrix(unname(ctx$codes_statut[as.vector(canon$statuts)]),
                      nrow = nrow(canon$statuts), ncol = ncol(canon$statuts))
    if (anyNA(codes_m)) {
      mot <- unique(as.vector(canon$statuts)[is.na(as.vector(codes_m))])[[1]]
      fail_v2("Statut de Cellule « ", mot,
              " » absent du dictionnaire cellule_status de la base")
    }
    # Chemin rapide : même hash, même descripteur, même jeu de cibles et
    # même version de référence déjà en base.
    existant <- v2_lire(con, paste0(
      "SELECT content_hash, descriptor::text AS d, target_set_id, ",
      "reference_version FROM resource WHERE resource_id = $1"),
      list(descripteur$resource_id))
    deja <- nrow(existant) == 1L &&
      identical(as.character(existant$content_hash[[1]]), hash) &&
      descripteurs_forme_egaux(
        jsonlite::fromJSON(as.character(existant$d[[1]]),
                           simplifyVector = FALSE),
        desc_brut) &&
      identical(as.integer(existant$target_set_id[[1]]),
                ctx$target_set_id) &&
      identical(as.character(existant$reference_version[[1]]),
                descripteur$reference_version)
    if (deja) {
      recu_local$deja_publie <- TRUE
      DBI::dbCommit(con)
      ouverte <- FALSE
      recu_local
    } else {
    # Versions de sources : l'UNIQUE résolveur (source_id, vintage_id),
    # partagé par le dry-run (corrections rapportées, aucune écriture) et la
    # publication réelle (correction des éditions, dates refusées).
    res_v <- resoudre_versions_sources_v2(
      con, canon$descripteur$sources, ecrire = !isTRUE(dry_run))
    recu_local$editions_corrigees <- res_v$editions_corrigees
    if (isTRUE(dry_run)) {
      DBI::dbRollback(con)
      ouverte <- FALSE
      recu_local
    } else {
    id_version_canon <- res_v$id_version_canon
    jeux_canon <- canon$descripteur$source_sets
    # Jeux distincts du fichier (une poignée) : dédupliqués par contenu DB.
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
    # Allocations par `v2_prochain_id()` (max() des tables, sous le verrou
    # advisory) : un jeu orphelin sans membre garde son id et ne peut pas
    # être réalloué — les jeux vides ne sont jamais créés ici (chaque jeu
    # inséré reçoit ses membres dans la même transaction), mais un orphelin
    # manuel ne casse rien.
    id_jeu_canon <- integer(length(jeux_canon))
    for (j in seq_along(jeux_canon)) {
      ids_db <- sort(id_version_canon[jeux_canon[[j]]])
      cle <- cle_jeu(ids_db)
      if (is.null(map_jeu[[cle]])) {
        prochain_jeu <- v2_prochain_id(con, "source_set", "source_set_id")
        if (prochain_jeu > 32767L) {
          fail_v2("dictionnaire source_set épuisé (smallint)")
        }
        v2_executer(con, "INSERT INTO source_set (source_set_id) VALUES ($1)",
                    list(as.integer(prochain_jeu)))
        for (id in ids_db) {
          v2_executer(con, paste0(
            "INSERT INTO source_set_member (source_set_id, ",
            "source_version_id) VALUES ($1,$2)"),
            list(as.integer(prochain_jeu), as.integer(id)))
        }
        map_jeu[[cle]] <- prochain_jeu
      }
      id_jeu_canon[j] <- as.integer(map_jeu[[cle]])
    }
    ids_m <- matrix(id_jeu_canon[as.vector(canon$source_set_indexes)],
                    nrow = nrow(canon$source_set_indexes),
                    ncol = ncol(canon$source_set_indexes))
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
    # Staging COPY par tranches de lignes entières, littéraux matriciels.
    v2_executer(con, paste0(
      "CREATE TEMP TABLE v2_staging_cell (coordinate text, ",
      "\"values\" text, numerators text, denominators text, ",
      "statuses text, source_set_ids text) ON COMMIT DROP"))
    fabrique_chunk <- function(idx) {
      if (length(noms_axes)) {
        mat_axes <- as.matrix(canon$combos[idx, noms_axes, drop = FALSE])
        storage.mode(mat_axes) <- "character"
        elems <- matrix(paste0(rep(noms_axes, each = length(idx)), ":",
                               as.vector(mat_axes)),
                        nrow = length(idx), ncol = length(noms_axes))
        coords <- formater_matrice_texte(elems)
      } else {
        coords <- rep("{}", length(idx))
      }
      vals <- rep(NA_character_, length(idx))
      nums <- rep(NA_character_, length(idx))
      dens <- rep(NA_character_, length(idx))
      if (isTRUE(descripteur$composable)) {
        nums <- formater_matrice_float8(canon$numerateurs[idx, , drop = FALSE])
        dens <- formater_matrice_float8(canon$denominators[idx, , drop = FALSE])
      } else {
        vals <- formater_matrice_float8(canon$valeurs[idx, , drop = FALSE])
      }
      data.frame(coordinate = coords, values = vals, numerators = nums,
                 denominators = dens,
                 statuses = formater_matrice_entier(codes_m[idx, , drop = FALSE]),
                 source_set_ids = formater_matrice_entier(ids_m[idx, , drop = FALSE]),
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
    recu_local
    }
    }
  }, error = function(e) {
    if (isTRUE(ouverte)) try(DBI::dbRollback(con), silent = TRUE)
    stop(conditionMessage(e), call. = FALSE)
  })
  recu$duree_secondes <- proc.time()[["elapsed"]] - t0
  if (isTRUE(recu$deja_publie)) {
    cat("publish ", recu$resource_id, " ", substr(hash, 1, 12),
        " déjà publié (lignes=", recu$lignes, " éléments=",
        recu$elements, ", référence=", recu$reference_version, ")\n",
        sep = "")
  } else if (isTRUE(recu$dry_run)) {
    cat("publish (dry-run) ", recu$resource_id, " ", substr(hash, 1, 12),
        " lignes=", recu$lignes, " éléments=", recu$elements,
        " référence=", recu$reference_version, editions_recu_v2(recu),
        "\n", sep = "")
  } else {
    cat("publish ", recu$resource_id, " ", substr(hash, 1, 12),
        " lignes=", recu$lignes, " éléments=", recu$elements,
        " référence=", recu$reference_version,
        sprintf(" (%.2fs)", recu$duree_secondes), editions_recu_v2(recu),
        "\n", sep = "")
  }
  invisible(recu)
}

# Résout le fichier (hash explicite ou courant.txt), vérifie son descripteur
# et la table des libellés v2 de l'app (garde de présentation, #1366 Q8 : la
# ressource, ses axes et ses clés doivent être libellés) avant toute connexion,
# puis publie. La garde est aussi dans publier_forme_v2() pour ses appelants
# directs. Ouvre sa propre connexion (depuis l'environnement) seulement si
# `con` est NULL.
publier_ressource_v2 <- function(resource_id, hash = NULL,
                                 repertoire = repertoire_formes_v2(),
                                 con = NULL, dry_run = FALSE) {
  res <- resoudre_forme_v2(resource_id, hash = hash,
                           repertoire = repertoire)
  # Les gardes d'unité puis de libellés passent avant toute connexion : une
  # unité ou un libellé manquant refuse `publish` comme `--dry-run` sans base.
  lire_descripteur_forme_v2(res$descripteur_chemin,
                            resource_id_attendu = resource_id)
  if (is.null(con)) {
    con <- connexion_v2()
    on.exit(DBI::dbDisconnect(con))
  }
  publier_forme_v2(con, res$chemin, hash_attendu = res$hash,
                   resource_id_attendu = resource_id,
                   dry_run = dry_run)
}

# --- Résolution du fichier de la référence ---------------------------------------

# Miroir de `resoudre_forme_v2()` pour la référence : hash explicite ou
# `courant.txt`, sous `<repertoire>/reference_territoires/` (l'id du
# répertoire du producteur, REFERENCE_V2_REPERTOIRE_ID).
resoudre_reference_v2 <- function(hash = NULL,
                                  repertoire = repertoire_formes_v2()) {
  dossier <- file.path(repertoire, REFERENCE_V2_REPERTOIRE_ID)
  if (is.null(hash)) {
    pointeur <- file.path(dossier, "courant.txt")
    if (!file.exists(pointeur)) {
      fail_v2("courant.txt introuvable pour la référence dans ", dossier,
              " : publier avec un hash explicite")
    }
    hash <- trimws(readLines(pointeur, warn = FALSE)[[1]])
  }
  if (!grepl("^[0-9a-f]{64}$", hash)) {
    fail_v2("hash invalide (SHA-256 hex attendu) : « ", hash, " »")
  }
  chemin <- file.path(dossier, paste0(hash, ".parquet"))
  descripteur_chemin <- file.path(dossier, paste0(hash, ".descriptor.json"))
  if (!file.exists(chemin)) fail_v2("Référence introuvable : ", chemin)
  if (!file.exists(descripteur_chemin)) {
    fail_v2("descripteur introuvable : ", descripteur_chemin)
  }
  list(chemin = chemin, descripteur_chemin = descripteur_chemin, hash = hash)
}

# --- Publish de la référence ------------------------------------------------------
# `publier_reference_v2(con, chemin, descripteur_chemin, ...)` : le seul
# chemin fichier → base de la Référence territoriale vivante (#1358 PR2,
# note §4) — même script, même verrou advisory (même clé que `publish`),
# une transaction. La validation du fichier est celle du lecteur PR1
# (`lire_reference_v2()`, validateur partagé) : aucune validation propre
# ici, sauf les faits de liaison à la base vivante (garde des slugs
# référencés). Le schéma doit déjà être installé (`install-schema`, jamais
# de DDL ici). Étapes, toutes sous le verrou pris en premier énoncé :
# lectures vivantes, chemin rapide (version + comptes égaux ⇒ no-op),
# garde des slugs disparus référencés par une ressource, puis remplacement
# (membres + territoires supprimés, lignes insérées dans l'ordre des
# positions, `target_set` upserté en préservant les ids par slug, membres
# insérés, `reference_info` upserté singleton). Les lignes `resource` ne
# sont jamais touchées : sur changement de version elles deviennent
# périmées (`reference_version` ≠ vivante) et le reçu imprime leur compte
# — republier chaque ressource est la récupération (ADR-0053 décision 4).
# `dry_run` fait les mêmes lectures et gardes sous le verrou, puis annule.
# Tout échec ⇒ rollback, référence vivante intacte, erreur bruyante.
publier_reference_v2 <- function(con, chemin, descripteur_chemin = NULL,
                                 hash_attendu = NULL, dry_run = FALSE) {
  t0 <- proc.time()[["elapsed"]]
  if (!file.exists(chemin)) fail_v2("Référence introuvable : ", chemin)
  compagnon <- sub("\\.parquet$", ".descriptor.json", chemin)
  if (identical(compagnon, chemin)) {
    fail_v2("le chemin doit finir par .parquet : ", chemin)
  }
  # Le descripteur passé (par le résolveur/CLI) doit être le compagnon du
  # Parquet : `lire_reference_v2()` relit la paire par ce chemin, un
  # descripteur ailleurs serait silencieusement ignoré.
  if (!is.null(descripteur_chemin)) {
    equivalents <- tryCatch(
      identical(normalizePath(descripteur_chemin, winslash = "/",
                              mustWork = FALSE),
                normalizePath(compagnon, winslash = "/", mustWork = FALSE)),
      error = function(e) identical(descripteur_chemin, compagnon))
    if (!isTRUE(equivalents)) {
      fail_v2("descripteur_chemin doit être le descripteur compagnon de ",
              "chemin (", compagnon, ") : reçu ", descripteur_chemin)
    }
    compagnon <- descripteur_chemin
  }
  if (!file.exists(compagnon)) {
    fail_v2("descripteur introuvable : ", compagnon)
  }
  hash <- sha256_fichier(c(chemin, compagnon))
  souche <- sub("\\.parquet$", "", basename(chemin))
  if (!is.null(hash_attendu) && !identical(hash_attendu, hash)) {
    fail_v2("hash incohérent : attendu ", hash_attendu,
            ", calculé ", hash)
  }
  if (grepl("^[0-9a-f]{64}$", souche) && !identical(souche, hash)) {
    fail_v2("hash incohérent avec le nom de fichier : ", souche,
            " ≠ ", hash)
  }
  # Validation complète du fichier par le lecteur PR1 — la seule.
  canon <- lire_reference_v2(chemin)
  terr <- canon$territoires
  desc <- canon$descripteur
  version_nouvelle <- desc$reference_version
  nb_membres_fichier <- sum(vapply(desc$sets, function(j) length(j$membres),
                                   0L))
  DBI::dbBegin(con)
  ouverte <- TRUE
  recu <- tryCatch({
    # PREMIER énoncé de la transaction : le même verrou advisory que
    # `publish` — un remplacement de référence ne s'entremêle jamais avec
    # une publication de ressource lisant l'ancienne référence.
    v2_lire(con, sprintf("SELECT pg_advisory_xact_lock(%d)",
                         cle_verrou_publication_v2()))
    v2_verifier_tables_v2(con)
    # Lectures vivantes, toutes sous le verrou.
    info <- v2_lire(con, "SELECT version FROM reference_info WHERE id = 1")
    if (nrow(info) > 1L) {
      fail_v2("reference_info multiple : singleton attendu")
    }
    version_vivante <- if (nrow(info) == 1L) {
      as.character(info$version[[1]])
    } else {
      NA_character_
    }
    nb_territoires_vivant <- as.integer(v2_lire(
      con, "SELECT count(*)::int n FROM territory")$n[[1]])
    nb_membres_vivant <- as.integer(v2_lire(
      con, "SELECT count(*)::int n FROM target_set_member")$n[[1]])
    jeux_vivants <- v2_lire(con, paste0(
      "SELECT target_set_id, set_id FROM target_set"))
    nb_jeux_vivant <- nrow(jeux_vivants)
    id_par_slug_vivant <- if (nb_jeux_vivant) {
      stats::setNames(as.integer(jeux_vivants$target_set_id),
                      as.character(jeux_vivants$set_id))
    } else {
      stats::setNames(integer(0), character(0))
    }
    slugs_references <- as.character(v2_lire(con, paste0(
      "SELECT DISTINCT ts.set_id AS set_id FROM resource r ",
      "JOIN target_set ts ON ts.target_set_id = r.target_set_id"))$set_id)
    # Les ressources ne sont jamais touchées ici : ce compte est le même
    # avant et après la transaction (reçu de la dette de republication).
    ressources_perimees <- as.integer(v2_lire(con, paste0(
      "SELECT count(*)::int n FROM resource ",
      "WHERE reference_version <> $1"), list(version_nouvelle))$n[[1]])
    recu_local <- list(hash = hash, chemin = chemin,
                       descripteur_chemin = compagnon,
                       reference_version = version_nouvelle,
                       version_precedente = version_vivante,
                       territoires = nrow(terr),
                       ensembles = length(desc$sets),
                       membres = nb_membres_fichier,
                       ressources_perimees = ressources_perimees,
                       dry_run = isTRUE(dry_run), deja_publie = FALSE)
    # Chemin rapide : même version (hash des faits — contenu égal par
    # construction) et même comptes vivants que le fichier.
    deja <- !is.na(version_vivante) &&
      identical(version_vivante, version_nouvelle) &&
      identical(nb_territoires_vivant, as.integer(nrow(terr))) &&
      identical(nb_membres_vivant, as.integer(nb_membres_fichier)) &&
      identical(as.integer(nb_jeux_vivant), as.integer(length(desc$sets)))
    if (deja) {
      recu_local$deja_publie <- TRUE
      DBI::dbCommit(con)
      ouverte <- FALSE
      recu_local
    } else {
      # Garde des slugs disparus : un slug vivant absent du fichier que
      # des lignes `resource` référencent ne peut pas disparaître (FK et
      # alignement de la ressource) ; un slug disparu non référencé est
      # supprimé avec le reste.
      slugs_fichier <- vapply(desc$sets, `[[`, "", "set_id")
      slugs_disparus <- setdiff(names(id_par_slug_vivant), slugs_fichier)
      references_disparus <- intersect(slugs_disparus, slugs_references)
      if (length(references_disparus)) {
        fail_v2("Ensemble(s) de cibles référencé(s) par une ressource ",
                "publiée absent(s) du fichier : ",
                paste(references_disparus, collapse = ", "))
      }
      if (isTRUE(dry_run)) {
        DBI::dbRollback(con)
        ouverte <- FALSE
        recu_local
      } else {
        v2_executer(con, "DELETE FROM target_set_member")
        v2_executer(con, "DELETE FROM territory")
        DBI::dbWriteTable(con, "territory", terr[, reference_v2_colonnes(),
                                                  drop = FALSE],
                          append = TRUE, row.names = FALSE)
        # target_set : ids préservés par slug pour les survivants, frais
        # (`v2_prochain_id()`) pour les nouveaux — alloués AVANT la
        # suppression des disparus, pour ne jamais réutiliser l'id d'un
        # slug qui vient de disparaître dans cette même transaction.
        id_par_slug <- id_par_slug_vivant
        for (jeu in desc$sets) {
          if (!(jeu$set_id %in% names(id_par_slug))) {
            nouvel_id <- v2_prochain_id(con, "target_set", "target_set_id")
            if (nouvel_id > 32767L) {
              fail_v2("dictionnaire target_set épuisé (smallint)")
            }
            v2_executer(con, paste0(
              "INSERT INTO target_set (target_set_id, set_id) ",
              "VALUES ($1, $2)"),
              list(as.integer(nouvel_id), jeu$set_id))
            id_par_slug[jeu$set_id] <- as.integer(nouvel_id)
          }
        }
        for (slug in slugs_disparus) {
          v2_executer(con, "DELETE FROM target_set WHERE set_id = $1",
                      list(slug))
        }
        # Les membres du fichier sont des positions (format 2, #1399) :
        # la ligne target_set_member les porte telles quelles.
        lignes_membres <- do.call(rbind, lapply(desc$sets, function(jeu) {
          data.frame(
            target_set_id = as.integer(unname(id_par_slug[jeu$set_id])),
            set_position = seq.int(0L, length(jeu$membres) - 1L),
            reference_position = as.integer(jeu$membres),
            stringsAsFactors = FALSE)
        }))
        rownames(lignes_membres) <- NULL
        DBI::dbWriteTable(con, "target_set_member", lignes_membres,
                          append = TRUE, row.names = FALSE)
        v2_executer(con, paste0(
          "INSERT INTO reference_info (id, version) VALUES (1, $1) ",
          "ON CONFLICT (id) DO UPDATE SET version = EXCLUDED.version"),
          list(version_nouvelle))
        nb_territoires_apres <- as.integer(v2_lire(
          con, "SELECT count(*)::int n FROM territory")$n[[1]])
        nb_membres_apres <- as.integer(v2_lire(
          con, "SELECT count(*)::int n FROM target_set_member")$n[[1]])
        if (!identical(nb_territoires_apres, as.integer(nrow(terr))) ||
            !identical(nb_membres_apres, as.integer(nb_membres_fichier))) {
          fail_v2("remplacement incomplet : ", nb_territoires_apres,
                  " territoires et ", nb_membres_apres,
                  " membres en base, attendus ", nrow(terr), " et ",
                  nb_membres_fichier)
        }
        DBI::dbCommit(con)
        ouverte <- FALSE
        recu_local
      }
    }
  }, error = function(e) {
    if (isTRUE(ouverte)) try(DBI::dbRollback(con), silent = TRUE)
    stop(conditionMessage(e), call. = FALSE)
  })
  recu$duree_secondes <- proc.time()[["elapsed"]] - t0
  if (isTRUE(recu$deja_publie)) {
    cat("publish-reference ", substr(version_nouvelle, 1, 12),
        " déjà publiée (territoires=", recu$territoires,
        " ensembles=", recu$ensembles, " membres=", recu$membres,
        " ressources périmées=", recu$ressources_perimees, ")\n", sep = "")
  } else if (isTRUE(recu$dry_run)) {
    cat("publish-reference (dry-run) ", substr(version_nouvelle, 1, 12),
        " territoires=", recu$territoires,
        " ensembles=", recu$ensembles, " membres=", recu$membres,
        " ressources périmées=", recu$ressources_perimees, "\n", sep = "")
  } else {
    cat("publish-reference ", substr(version_nouvelle, 1, 12),
        " territoires=", recu$territoires,
        " ensembles=", recu$ensembles, " membres=", recu$membres,
        " ressources périmées=", recu$ressources_perimees,
        sprintf(" (%.2fs)\n", recu$duree_secondes), sep = "")
  }
  invisible(recu)
}

# `lire_reference_publiee_v2(con)` : le jumeau base du lecteur fichier
# (`lire_reference_v2()`, le motif `lire_ressource_v2()`). Rend
# list(territoires, descripteur) dans la forme canonique du validateur
# PR1 — territoires par position, ensembles rangés dans l'ordre canonique
# des slugs (REFERENCE_V2_SETS_REQUIS, par match() après lecture par
# target_set_id : l'ordre d'allocation des ids en base n'est pas un fait
# et ne doit ni diverger de la forme fichier ni fausser la version
# recalculée, elle-même définie sur l'ordre canonique), membres dans
# l'ordre du jeu. Les `sources` ne sont PAS
# rendues : elles vivent dans le sidecar seul, jamais en base (contrat
# #1358) — l'égalité avec la forme du fichier se juge donc descripteur
# privé de `sources`. Les normaliseurs PR1 partagés revalident les pièces
# relues et la version stockée est recalculée et comparée.
lire_reference_publiee_v2 <- function(con) {
  v2_verifier_tables_v2(con, tables = c("reference_info", "territory",
                                       "target_set", "target_set_member"))
  version <- v2_lire_reference_info(con)
  terr_brut <- v2_lire(con, paste0(
    "SELECT ", paste(reference_v2_colonnes(), collapse = ", "),
    " FROM territory ORDER BY reference_position"))
  if (!nrow(terr_brut)) {
    fail_v2("référence publiée sans aucun territoire en base")
  }
  terr <- normaliser_territoires_reference(as.data.frame(terr_brut))
  jeux <- v2_lire(con, paste0(
    "SELECT target_set_id, set_id FROM target_set ORDER BY target_set_id"))
  ensembles_brut <- lapply(seq_len(nrow(jeux)), function(i) {
    list(set_id = as.character(jeux$set_id[[i]]),
         membres = v2_lire_membres_jeu(
           con, as.integer(jeux$target_set_id[[i]])))
  })
  ensembles <- normaliser_ensembles_reference(ensembles_brut, terr)
  slugs <- vapply(ensembles, `[[`, "", "set_id")
  if (!setequal(slugs, REFERENCE_V2_SETS_REQUIS)) {
    fail_v2("Ensembles de cibles publiés incohérents : exactement les ",
            mot_nombre_fr(length(REFERENCE_V2_SETS_REQUIS)),
            " requis (", paste(REFERENCE_V2_SETS_REQUIS, collapse = ", "),
            ") ; reçu : ", paste(slugs, collapse = ", "))
  }
  # Lecture par target_set_id ci-dessus, rendu dans l'ordre canonique.
  ensembles <- ensembles_canoniques_reference(ensembles)
  version_calculee <- version_canonique_reference(terr, ensembles)
  if (!identical(version, version_calculee)) {
    fail_v2("version publiée incohérente : reference_info ",
            version, ", recalculée ", version_calculee)
  }
  list(
    territoires = terr,
    descripteur = list(
      format_version = REFERENCE_V2_FORMAT,
      reference_version = version,
      territory_count = as.integer(nrow(terr)),
      sets = ensembles
    )
  )
}

# --- Lecteur de la base publiée -------------------------------------------------
# Lit les lignes en matrices et rend la forme alignée canonique (même
# validation que le fichier), le descripteur JSON relu en base et le hash.
# Les tableaux numériques/statuts reviennent en texte littéral PG
# (`array::text`) découpé vectoriellement ; seules les coordonnées (texte)
# passent par to_json, une analyse par ligne de combinaison.

# Colonne de tableaux littéraux PG ("{a,b,NULL}") → matrice (lignes = entrées).
# Les lignes entièrement NULL (NA_character_) restent NA dans la matrice.
matrice_depuis_litteraux <- function(txts, nb, colonne, garder_entier = FALSE) {
  out <- matrix(NA_real_, nrow = length(txts), ncol = nb)
  presents <- !is.na(txts)
  if (any(presents)) {
    corps <- sub("^\\{", "", sub("\\}$", "", txts[presents]))
    toks <- strsplit(corps, ",", fixed = TRUE)
    if (any(lengths(toks) != nb)) {
      fail_v2("tableau ", colonne,
              " en base non aligné sur l'Ensemble de cibles")
    }
    vals <- unlist(toks, use.names = FALSE)
    vals[vals == "NULL"] <- NA_character_
    out[presents, ] <- matrix(suppressWarnings(as.numeric(vals)),
                              ncol = nb, byrow = TRUE)
  }
  if (garder_entier) {
    m <- matrix(suppressWarnings(as.integer(out)), nrow = nrow(out),
                ncol = ncol(out))
    m
  } else {
    out
  }
}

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
  jeu <- tryCatch(
    v2_lire_jeu_par_id(con, as.integer(res$target_set_id[[1]])),
    error = function(e) fail_v2("Ensemble de cibles incohérent en base pour « ",
                                resource_id, " »"))
  if (!identical(jeu$set_id, descripteur$target_set)) {
    fail_v2("Ensemble de cibles incohérent en base pour « ",
            resource_id, " »")
  }
  ordre_cibles <- jeu$ordre_cibles
  nb <- length(ordre_cibles)
  statuts_db <- v2_lire_statuts(con)
  label_de <- stats::setNames(statuts_db$label, statuts_db$code)
  cellules <- v2_lire(con, paste0(
    "SELECT to_json(c.coordinate) AS coord, ",
    "c.\"values\"::text AS vals, c.numerators::text AS nums, ",
    "c.denominators::text AS dens, c.statuses::text AS sts, ",
    "c.source_set_ids::text AS sids ",
    "FROM cell c WHERE c.resource_id = $1"),
    list(resource_id))
  if (!nrow(cellules)) {
    fail_v2("ressource sans cellules en base : « ", resource_id, " »")
  }
  noms_axes <- vapply(descripteur$axes, `[[`, "", "name")
  # Coordonnées nue par ligne (le préfixe d'axe est retiré et vérifié).
  bare_mat <- NULL
  if (length(noms_axes)) {
    coords <- lapply(as.character(cellules$coord), function(txt) {
      if (is.na(txt)) return(NULL)
      v <- jsonlite::fromJSON(txt, simplifyVector = TRUE)
      if (is.list(v)) v <- unlist(v)
      as.character(v)
    })
    if (any(vapply(coords, length, 0L) != length(noms_axes))) {
      fail_v2("coordonnées incohérentes en base pour « ", resource_id, " »")
    }
    mat <- do.call(rbind, coords)
    pos <- regexpr(":", mat, fixed = TRUE)
    if (any(pos < 1L)) {
      fail_v2("coordonnées incohérentes en base pour « ", resource_id, " »")
    }
    prefixes <- matrix(substr(mat, 1, pos - 1), nrow = nrow(mat),
                       ncol = ncol(mat))
    if (any(prefixes != rep(noms_axes, each = nrow(mat)))) {
      fail_v2("coordonnées incohérentes en base pour « ", resource_id, " »")
    }
    bare_mat <- matrix(substr(mat, pos + 1, nchar(mat)), nrow = nrow(mat),
                       ncol = ncol(mat))
    combos <- tibble::as_tibble(data.frame(
      lapply(seq_len(ncol(bare_mat)), function(j) bare_mat[, j]),
      stringsAsFactors = FALSE))
    names(combos) <- noms_axes
  } else {
    combos <- data.frame(row.names = seq_len(nrow(cellules)))
  }
  sts_txt <- as.character(cellules$sts)
  codes_m <- matrice_depuis_litteraux(sts_txt, nb, "statuses",
                                      garder_entier = TRUE)
  mots_vec <- unname(label_de[as.character(as.vector(codes_m))])
  if (anyNA(mots_vec)) {
    fail_v2("code de statut inconnu en base pour « ", resource_id, " »")
  }
  statuts_m <- matrix(mots_vec, nrow = nrow(codes_m), ncol = ncol(codes_m))
  sids_m <- matrice_depuis_litteraux(as.character(cellules$sids), nb,
                                     "source_set_ids", garder_entier = TRUE)
  # Jeux DB → index de jeux du descripteur, via les versions de sources.
  versions_db <- v2_lire(con, paste0(
    "SELECT source_version_id, source_id, vintage_id FROM source_version"))
  membres_db <- v2_lire(con, paste0(
    "SELECT source_set_id, source_version_id FROM source_set_member"))
  sources_desc <- sources_depuis_json(desc_db$sources)
  cle_desc <- paste(sources_desc$source_id, sources_desc$vintage_id,
                    sep = "\r")
  id_db_de <- stats::setNames(as.integer(versions_db$source_version_id),
                              paste(versions_db$source_id,
                                    versions_db$vintage_id, sep = "\r"))
  id_desc <- unname(id_db_de[cle_desc])
  if (anyNA(id_desc)) {
    fail_v2("source du descripteur absente du dictionnaire en base pour « ",
            resource_id, " »")
  }
  jeux_desc <- jeux_depuis_json(desc_db$source_sets)
  cle_jeu_de <- stats::setNames(
    seq_along(jeux_desc),
    vapply(jeux_desc, function(s) paste(sort(id_desc[s]), collapse = ","),
           ""))
  membres_par_set <- split(as.integer(membres_db$source_version_id),
                           as.integer(membres_db$source_set_id))
  index_de_set_db <- stats::setNames(integer(0), character(0))
  # Seuls les jeux réellement utilisés par CETTE ressource sont traduits :
  # la base peut porter les jeux d'autres ressources, hors descripteur ici.
  for (nm in unique(as.character(as.vector(sids_m)))) {
    cle <- paste(sort(membres_par_set[[nm]]), collapse = ",")
    j <- unname(cle_jeu_de[cle])
    if (is.na(j)) {
      fail_v2("jeu de sources en base hors descripteur pour « ",
              resource_id, " »")
    }
    index_de_set_db[nm] <- j
  }
  vec_sids <- as.vector(sids_m)
  indexes_vec <- unname(index_de_set_db[as.character(vec_sids)])
  if (anyNA(indexes_vec)) {
    fail_v2("source_set_id inconnu en base pour « ", resource_id, " »")
  }
  indexes_m <- matrix(as.integer(indexes_vec), nrow = nrow(sids_m),
                      ncol = ncol(sids_m))
  forme_brute <- list(
    descripteur = list(sources = sources_desc, source_sets = jeux_desc),
    combos = combos, statuts = statuts_m,
    source_set_indexes = indexes_m)
  if (isTRUE(descripteur$composable)) {
    forme_brute$numerateurs <- matrice_depuis_litteraux(
      as.character(cellules$nums), nb, "numerators")
    forme_brute$denominators <- matrice_depuis_litteraux(
      as.character(cellules$dens), nb, "denominators")
  } else {
    forme_brute$valeurs <- matrice_depuis_litteraux(
      as.character(cellules$vals), nb, "values")
  }
  canon <- valider_forme_commune(forme_brute, descripteur, ordre_cibles,
                                 jeu$types_cibles)
  list(resource_id = resource_id, forme = canon, descripteur = desc_db,
       content_hash = as.character(res$content_hash[[1]]),
       reference_version = as.character(res$reference_version[[1]]),
       ordre_cibles = ordre_cibles,
       target_set = descripteur$target_set)
}
