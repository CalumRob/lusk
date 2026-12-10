# forme_commune ------------------------------------------------------------------
# La Forme commune (ADR-0053, #1356 PR1) : la forme unique dans laquelle un
# producteur remet une ressource. Contrat du fichier (voir aussi
# pipeline/inst/extdata/forme-commune.md) :
#   - un Parquet, une ligne par combinaison de coordonnées valide, colonnes
#     d'axes (clé nue, le nom de colonne est l'axe) puis listes alignées à
#     l'ordre des cibles : `values` (non composable) ou `numerators` +
#     `denominators` (composable), `statuses` (les cinq mots du Statut de
#     Cellule), `source_set_indexes` (1-based dans descripteur$source_sets).
#   - un descripteur JSON `<hash>.descriptor.json` à côté : les faits seuls
#     (resource_id, unit, composable, axes, valid_combinations, target_set,
#     sources, source_sets, reference_version). Aucun libellé, thème,
#     direction ni forme. La provenance d'une cellule est un ENSEMBLE de
#     versions de sources : `sources` liste les versions, chaque entrée de
#     `source_sets` est la liste triée des index de sources d'un jeu.
#   - dans la base v2, `coordinate text[]` porte les clés préfixées par l'axe
#     (« typequ:A104 ») ; le préfixe est ajouté par `publish` (PR2), jamais ici :
#     le Parquet et le descripteur ne connaissent que la clé nue.
# L'écrivain prend une table longue (une ligne par cible × combinaison),
# valide tout, trie, pivote en listes alignées et écrit sous
# <repertoire>/<resource_id>/<sha256>.parquet (+ .descriptor.json). Il
# n'écrase ni ne supprime jamais un fichier publié ; seul le fichier de
# staging temporaire du même dossier peut être retiré.
# Le lecteur lire_forme_commune() est l'inverse exact, pour les tests comme
# pour le futur `publish` : il exige l'ordre des cibles, car les listes sont
# positionnelles (les identifiants vivent dans la Référence territoriale).

# Le vocabulaire du Statut de Cellule : les cinq mots de l'app
# (app/src/payload/celluleStatus.ts), en un seul endroit côté R.
STATUTS_DE_CELLULE <- c("measured", "suppressed", "not_available", "unsupported",
                        "not_published")

COLONNES_RESERVEES_FORME <- c("cible", "target_id", "valeur", "values",
  "numerateur", "numerators", "denominateur", "denominators", "statut",
  "statuses", "provenance", "source_id", "vintage_id", "observation_date",
  "date_publication", "licence", "attribution", "source_indexes",
  "source_set_indexes", "source_sets", "reference_version")

fail_forme <- function(...) stop("Forme commune : ", ..., call. = FALSE)

chaine_unique <- function(x, nom) {
  if (!is.character(x) || length(x) != 1L || is.na(x) || !nzchar(x)) {
    fail_forme(nom, " doit être une seule chaîne non vide")
  }
  x
}

slug_forme <- function(x, nom) {
  chaine_unique(x, nom)
  if (!grepl("^[a-z0-9_]+$", x)) {
    fail_forme(nom, " doit être un slug [a-z0-9_] : « ", x, " »")
  }
  x
}

valider_ordre_cibles <- function(ordre_cibles) {
  if (!is.character(ordre_cibles) || length(ordre_cibles) < 1L ||
      anyNA(ordre_cibles) || any(!nzchar(ordre_cibles)) ||
      anyDuplicated(ordre_cibles)) {
    fail_forme("ordre_cibles doit être un vecteur de chaînes uniques non vides")
  }
  ordre_cibles
}

# Descripteur : champs exacts, axes bien formés, blocs de combinaisons valides.
# Retourne une copie normalisée (clés en character, blocs en listes nommées).
valider_descripteur_forme <- function(descripteur) {
  if (!is.list(descripteur)) fail_forme("le descripteur doit être une liste")
  champs <- c("resource_id", "unit", "composable", "axes", "valid_combinations",
              "target_set", "reference_version")
  inconnus <- setdiff(names(descripteur), champs)
  if (length(inconnus)) {
    fail_forme("champ inconnu dans le descripteur : ",
               paste(inconnus, collapse = ", "))
  }
  manquants <- setdiff(setdiff(champs, "valid_combinations"), names(descripteur))
  if (length(manquants)) {
    fail_forme("champ manquant dans le descripteur : ",
               paste(manquants, collapse = ", "))
  }
  slug_forme(descripteur$resource_id, "descripteur$resource_id")
  chaine_unique(descripteur$unit, "descripteur$unit")
  slug_forme(descripteur$target_set, "descripteur$target_set")
  chaine_unique(descripteur$reference_version, "descripteur$reference_version")
  if (!identical(descripteur$composable, TRUE) &&
      !identical(descripteur$composable, FALSE)) {
    fail_forme("descripteur$composable doit être TRUE ou FALSE unique")
  }
  axes <- descripteur$axes
  if (is.null(axes)) axes <- list()
  if (!is.list(axes)) fail_forme("descripteur$axes doit être une liste")
  noms_axes <- character(0)
  axes_norm <- list()
  for (i in seq_along(axes)) {
    axe <- axes[[i]]
    if (!is.list(axe) || !all(c("name", "keys") %in% names(axe)) ||
        length(axe) != 2L) {
      fail_forme("axe ", i, " : attendre list(name, keys)")
    }
    nom <- slug_forme(axe$name, paste0("axes[[", i, "]]$name"))
    if (nom %in% COLONNES_RESERVEES_FORME) {
      fail_forme("nom d'axe réservé : « ", nom, " »")
    }
    if (nom %in% noms_axes) fail_forme("nom d'axe en doublon : « ", nom, " »")
    cles <- axe$keys
    if (!is.character(cles) || length(cles) < 1L || anyNA(cles) ||
        any(!nzchar(cles))) {
      fail_forme("axe « ", nom, " » : keys doit être un vecteur non vide")
    }
    if (anyDuplicated(cles)) fail_forme("clés en doublon dans l'axe « ", nom, " »")
    if (any(grepl(":", cles, fixed = TRUE))) {
      fail_forme("clé d'axe interdite (préfixe axe:) dans « ", nom, " »")
    }
    noms_axes <- c(noms_axes, nom)
    axes_norm[[i]] <- list(name = nom, keys = unname(cles))
  }
  # Combinaisons valides : NULL (produit cartésien complet) ou union de blocs,
  # chaque bloc nommant chaque axe une fois avec un sous-ensemble de ses clés.
  blocs <- descripteur$valid_combinations
  blocs_norm <- NULL
  if (!is.null(blocs)) {
    if (!length(noms_axes)) {
      fail_forme("valid_combinations avec des blocs mais aucun axe")
    }
    if (!is.list(blocs) || length(blocs) < 1L) {
      fail_forme("bloc de combinaisons invalide : liste de blocs attendue")
    }
    blocs_norm <- list()
    for (i in seq_along(blocs)) {
      bloc <- blocs[[i]]
      if (!is.list(bloc) || !setequal(names(bloc), noms_axes)) {
        fail_forme("bloc ", i, " invalide : il nomme chaque axe exactement une fois")
      }
      bloc_norm <- list()
      for (nom in noms_axes) {
        sous <- bloc[[nom]]
        toutes <- axes_norm[[match(nom, noms_axes)]]$keys
        if (!is.character(sous) || length(sous) < 1L || anyNA(sous) ||
            anyDuplicated(sous) || !all(sous %in% toutes)) {
          fail_forme("bloc ", i, " invalide : sous-ensemble de l'axe « ", nom,
                     " » hors des clés déclarées ou en doublon")
        }
        bloc_norm[[nom]] <- unname(sous)
      }
      blocs_norm[[i]] <- bloc_norm
    }
  }
  list(resource_id = descripteur$resource_id, unit = descripteur$unit,
       composable = descripteur$composable, axes = axes_norm,
       valid_combinations = blocs_norm, target_set = descripteur$target_set,
       reference_version = descripteur$reference_version)
}

# Les combinaisons valides comme table, triées par la position de chaque clé
# dans les axes déclarés (ordre déterministe du fichier).
combinaisons_forme <- function(descripteur) {
  noms_axes <- vapply(descripteur$axes, `[[`, "", "name")
  if (!length(noms_axes)) return(data.frame(row.names = 1L))
  clefs_axes <- lapply(descripteur$axes, `[[`, "keys")
  if (is.null(descripteur$valid_combinations)) {
    combos <- expand.grid(clefs_axes, stringsAsFactors = FALSE)
    names(combos) <- noms_axes
  } else {
    parties <- lapply(descripteur$valid_combinations, function(bloc) {
      g <- expand.grid(lapply(noms_axes, function(nom) bloc[[nom]]),
                       stringsAsFactors = FALSE)
      names(g) <- noms_axes
      g
    })
    combos <- do.call(rbind, parties)
  }
  combos <- unique(combos)
  ordre <- do.call(order, Map(match, combos[noms_axes],
                              lapply(descripteur$axes, `[[`, "keys")))
  combos <- combos[ordre, , drop = FALSE]
  rownames(combos) <- NULL
  combos
}

# vecs : liste ordonnée des vecteurs de clés des axes ; liste vide = la
# combinaison unique sans axe, clé "".
cle_combinaison <- function(vecs) {
  if (!length(vecs)) return("")
  do.call(paste, c(vecs, sep = "\r"))
}

colonne_caractere <- function(cellules, nom) {
  x <- cellules[[nom]]
  if (is.list(x) || !is.null(dim(x))) {
    fail_forme("colonne « ", nom, " » : vecteur de caractères attendu")
  }
  as.character(x)
}

colonne_numerique <- function(cellules, nom) {
  x <- cellules[[nom]]
  if (!is.numeric(x) || is.list(x)) {
    fail_forme("colonne « ", nom, " » : vecteur numérique attendu")
  }
  as.numeric(x)
}

colonne_date <- function(cellules, nom) {
  x <- cellules[[nom]]
  if (inherits(x, "Date")) return(as.Date(x))
  txt <- as.character(x)
  d <- suppressWarnings(as.Date(txt, format = "%Y-%m-%d"))
  mauvais <- !is.na(txt) & is.na(d)
  if (any(mauvais)) {
    fail_forme("colonne « ", nom, " » : dates ISO (YYYY-MM-DD) attendues")
  }
  d
}

# La provenance : chaque cellule nomme un ENSEMBLE de versions de sources
# (au moins une), en colonne liste `provenance` dont chaque élément est un
# tableau source_id / vintage_id / observation_date (+ faits optionnels).
# Forme d'entrée choisie : la liste-colonne garde une ligne par cellule
# (même grille que les faits) sans dupliquer les clés cible × axe d'une
# table séparée. Chaque triplet est complet et cohérent pour un même
# (source, vintage) dans tout le fichier. Retourne le dictionnaire trié des
# versions (le `sources` du descripteur) et, par ligne d'entrée, le jeu
# trié des index de versions.
extraire_provenance <- function(cellules) {
  prov <- cellules$provenance
  if (!is.list(prov) || length(prov) != nrow(cellules)) {
    fail_forme("colonne provenance : liste d'un tableau par cellule attendue")
  }
  blocs <- list()
  for (i in seq_len(nrow(cellules))) {
    el <- prov[[i]]
    if (!is.data.frame(el) || nrow(el) < 1L) {
      fail_forme("provenance de la cellule ", i,
                 " : ensemble non vide de versions attendu")
    }
    inconnues <- setdiff(names(el), c("source_id", "vintage_id",
      "observation_date", "date_publication", "licence", "attribution"))
    if (length(inconnues)) {
      fail_forme("provenance de la cellule ", i, " : colonne inconnue : ",
                 paste(inconnues, collapse = ", "))
    }
    manquantes <- setdiff(c("source_id", "vintage_id", "observation_date"),
                          names(el))
    if (length(manquantes)) {
      fail_forme("provenance de la cellule ", i, " : colonne manquante : ",
                 paste(manquantes, collapse = ", "))
    }
    blocs[[i]] <- data.frame(
      slot = i,
      source_id = colonne_caractere(el, "source_id"),
      vintage_id = colonne_caractere(el, "vintage_id"),
      observation_date = colonne_date(el, "observation_date"),
      date_publication = if ("date_publication" %in% names(el)) {
        colonne_date(el, "date_publication")
      } else rep(as.Date(NA), nrow(el)),
      licence = if ("licence" %in% names(el)) {
        colonne_caractere(el, "licence")
      } else rep(NA_character_, nrow(el)),
      attribution = if ("attribution" %in% names(el)) {
        colonne_caractere(el, "attribution")
      } else rep(NA_character_, nrow(el)),
      stringsAsFactors = FALSE
    )
  }
  plat <- do.call(rbind, blocs)
  if (anyNA(plat$source_id) || any(!nzchar(plat$source_id)) ||
      anyNA(plat$vintage_id) || any(!nzchar(plat$vintage_id))) {
    fail_forme("source_id et vintage_id sont requis (non vides) dans la provenance")
  }
  cle <- paste(plat$source_id, plat$vintage_id, sep = "\r")
  fmt <- function(x) {
    if (inherits(x, "Date")) format(x, "%Y-%m-%d") else as.character(x)
  }
  for (nom_champ in c("observation_date", "date_publication", "licence",
                      "attribution")) {
    v <- fmt(plat[[nom_champ]])
    for (k in unique(cle)) {
      if (length(unique(v[cle == k])) > 1L) {
        fail_forme("provenance incohérente pour (", plat$source_id[cle == k][1],
                   ", ", plat$vintage_id[cle == k][1], ") : ", nom_champ,
                   " contradictoires")
      }
    }
  }
  versions <- unique(plat[, c("source_id", "vintage_id", "observation_date",
                              "date_publication", "licence", "attribution")])
  versions <- versions[order(versions$source_id, versions$vintage_id,
                             method = "radix"), , drop = FALSE]
  rownames(versions) <- NULL
  idx_version <- match(cle, paste(versions$source_id, versions$vintage_id,
                                  sep = "\r"))
  jeux <- lapply(seq_len(nrow(cellules)), function(i) {
    sort(unique(idx_version[plat$slot == i]))
  })
  list(versions = versions, jeux = jeux)
}

# Valide les cellules longues et les rend triées (combinaison déclarée, cible),
# prêtes au pivot. Le dictionnaire de sources y est joint.
normaliser_cellules_forme <- function(cellules, descripteur, ordre_cibles) {
  if (!is.data.frame(cellules) || nrow(cellules) < 1L) {
    fail_forme("les cellules doivent être un tableau non vide")
  }
  noms_axes <- vapply(descripteur$axes, `[[`, "", "name")
  numeriques <- if (isTRUE(descripteur$composable)) {
    c("numerateur", "denominateur")
  } else "valeur"
  attendues <- c("cible", noms_axes, numeriques, "statut", "provenance")
  optionnelles <- character(0)
  if (isTRUE(descripteur$composable) && "valeur" %in% names(cellules)) {
    fail_forme("en composable, numerateur et denominateur sont requis et valeur absent")
  }
  inconnues <- setdiff(names(cellules), c(attendues, optionnelles))
  if (length(inconnues)) {
    fail_forme("colonne(s) inconnue(s) dans les cellules : ",
               paste(inconnues, collapse = ", "))
  }
  manquantes <- setdiff(attendues, names(cellules))
  if (length(manquantes)) {
    fail_forme("colonne(s) manquante(s) dans les cellules : ",
               paste(manquantes, collapse = ", "))
  }
  cible <- colonne_caractere(cellules, "cible")
  hors <- setdiff(unique(cible), ordre_cibles)
  if (length(hors) || anyNA(cible)) {
    fail_forme("cible hors de l'ordre des cibles : ",
               paste(c(hors, if (anyNA(cible)) "NA"), collapse = ", "))
  }
  for (axe in descripteur$axes) {
    v <- colonne_caractere(cellules, axe$name)
    if (anyNA(v) || !all(v %in% axe$keys)) {
      fail_forme("valeur d'axe hors des clés déclarées dans « ", axe$name, " »")
    }
  }
  statut <- colonne_caractere(cellules, "statut")
  if (anyNA(statut) || !all(statut %in% STATUTS_DE_CELLULE)) {
    fail_forme("Statut de Cellule invalide : attendre l'un des cinq mots ",
               "(measured, suppressed, not_available, unsupported, not_published)")
  }
  mesure <- statut == "measured"
  if (isTRUE(descripteur$composable)) {
    num <- colonne_numerique(cellules, "numerateur")
    den <- colonne_numerique(cellules, "denominateur")
    if (any(mesure & (!is.finite(num) | !is.finite(den)))) {
      fail_forme("measured exige numerateur et denominateur finis")
    }
    if (any(mesure & den <= 0)) {
      fail_forme("measured exige un dénominateur > 0")
    }
    if (any(!mesure & (!is.na(num) | !is.na(den)))) {
      fail_forme("cellule non mesuré avec des Composantes présentes")
    }
  } else {
    num <- colonne_numerique(cellules, "valeur")
    den <- NULL
    if (any(mesure & !is.finite(num))) {
      fail_forme("measured exige une valeur finie")
    }
    if (any(!mesure & !is.na(num))) {
      fail_forme("cellule non mesuré avec une valeur présente")
    }
  }
  prov <- extraire_provenance(cellules)
  combos <- combinaisons_forme(descripteur)
  clefs_valides <- cle_combinaison(as.list(combos))
  clefs <- if (length(noms_axes)) {
    cle_combinaison(lapply(noms_axes, function(nom) colonne_caractere(cellules, nom)))
  } else {
    rep("", nrow(cellules))
  }
  if (anyDuplicated(paste(cible, clefs, sep = "\r"))) {
    fail_forme("doublon de cellule (cible, combinaison)")
  }
  presentes <- unique(clefs)
  if (!setequal(presentes, clefs_valides) ||
      any(table(factor(clefs, levels = clefs_valides)) != length(ordre_cibles))) {
    fail_forme("grille incomplète : chaque combinaison valide porte chaque cible une fois")
  }
  rang_combo <- match(clefs, clefs_valides)
  rang_cible <- match(cible, ordre_cibles)
  o <- order(rang_combo, rang_cible)
  long <- data.frame(cible = cible[o], stringsAsFactors = FALSE)
  for (nom in noms_axes) long[[nom]] <- colonne_caractere(cellules, nom)[o]
  if (isTRUE(descripteur$composable)) {
    long$numerateur <- num[o]; long$denominateur <- den[o]
  } else {
    long$valeur <- num[o]
  }
  long$statut <- statut[o]
  long$provenance <- lapply(prov$jeux[o], function(idx) {
    bloc <- prov$versions[idx, , drop = FALSE]
    rownames(bloc) <- NULL
    bloc
  })
  # Les jeux du descripteur, dans l'ordre de première apparition sur les
  # lignes triées (déterministe quelle que soit l'ordre d'entrée).
  jeux_tries <- prov$jeux[o]
  clefs_jeux <- vapply(jeux_tries, function(idx) paste(idx, collapse = ","),
                       "")
  jeux_uniques <- unique(jeux_tries)
  jeu_index <- match(clefs_jeux, vapply(jeux_uniques, function(idx) {
    paste(idx, collapse = ",")
  }, ""))
  list(long = long, combos = combos, sources = prov$versions,
       source_sets = jeux_uniques, source_set_index = jeu_index)
}

sha256_fichier <- function(chemin) {
  taille <- file.info(chemin)$size
  con <- file(chemin, "rb"); on.exit(close(con))
  octets <- readBin(con, "raw", n = taille)
  paste0(openssl::sha256(octets), collapse = "")
}

# Pose un fichier de staging sous son nom final (<hash>...) sans jamais
# écraser : si la cible existe déjà (vérifiée par l'appelant), le staging
# (notre temporaire) est retiré, le fichier publié est gardé tel quel.
poser_sans_ecraser <- function(staging, final) {
  dir.create(dirname(final), recursive = TRUE, showWarnings = FALSE)
  if (file.exists(final)) {
    unlink(staging)  # seul le temporaire de staging est retiré, jamais l'archive
    return(final)
  }
  if (!file.rename(staging, final)) {
    fail_forme("renommage du fichier temporaire refusé : ", staging, " -> ", final)
  }
  final
}

date_ou_na <- function(d) if (length(d) != 1L || is.na(d)) NA else d

ecrire_forme_commune <- function(cellules, descripteur, ordre_cibles,
                                 repertoire = file.path("data", "formes_communes")) {
  descripteur <- valider_descripteur_forme(descripteur)
  ordre_cibles <- valider_ordre_cibles(ordre_cibles)
  norm <- normaliser_cellules_forme(cellules, descripteur, ordre_cibles)
  long <- norm$long
  noms_axes <- vapply(descripteur$axes, `[[`, "", "name")
  ncombo <- nrow(norm$combos)
  rang <- rep(seq_len(ncombo), each = length(ordre_cibles))
  en_listes <- function(v) I(lapply(split(v, rang), unname))
  large <- data.frame(row.names = seq_len(ncombo), stringsAsFactors = FALSE)
  for (nom in noms_axes) large[[nom]] <- as.character(norm$combos[[nom]])
  if (isTRUE(descripteur$composable)) {
    large$numerators <- en_listes(long$numerateur)
    large$denominators <- en_listes(long$denominateur)
  } else {
    large$values <- en_listes(long$valeur)
  }
  large$statuses <- en_listes(long$statut)
  large$source_set_indexes <- I(lapply(split(norm$source_set_index, rang),
                                       function(x) as.integer(unname(x))))
  sources_json <- lapply(seq_len(nrow(norm$sources)), function(i) {
    s <- norm$sources[i, ]
    list(source_id = s$source_id, vintage_id = s$vintage_id,
         observation_date = date_ou_na(s$observation_date),
         date_publication = date_ou_na(s$date_publication),
         licence = if (is.na(s$licence)) NA else s$licence,
         attribution = if (is.na(s$attribution)) NA else s$attribution)
  })
  descripteur_json <- list(
    resource_id = descripteur$resource_id, unit = descripteur$unit,
    composable = descripteur$composable, axes = descripteur$axes,
    # NA + na = "null" ci-dessous : un NULL seul écrirait {} en JSON.
    valid_combinations = if (is.null(descripteur$valid_combinations)) NA else descripteur$valid_combinations,
    target_set = descripteur$target_set, sources = sources_json,
    # I() : chaque jeu reste un tableau JSON, même à un seul membre.
    source_sets = lapply(norm$source_sets, function(s) I(as.integer(s))),
    reference_version = descripteur$reference_version
  )
  repertoire_res <- file.path(repertoire, descripteur$resource_id)
  dir.create(repertoire_res, recursive = TRUE, showWarnings = FALSE)
  staging <- tempfile(pattern = paste0(".staging-", descripteur$resource_id, "-"),
                      fileext = ".parquet", tmpdir = repertoire_res)
  nanoparquet::write_parquet(large, staging)
  hash <- sha256_fichier(staging)
  json <- jsonlite::toJSON(descripteur_json, auto_unbox = TRUE, na = "null",
                           pretty = TRUE)
  staging_json <- tempfile(pattern = paste0(".staging-", descripteur$resource_id, "-"),
                           fileext = ".descriptor.json", tmpdir = repertoire_res)
  writeLines(json, staging_json)
  # Vérifier les deux cibles avant de poser quoi que ce soit.
  final <- file.path(repertoire_res, paste0(hash, ".parquet"))
  if (file.exists(final) && sha256_fichier(final) != hash) {
    fail_forme("fichier existant incohérent avec son hash : ", final)
  }
  final_json <- file.path(repertoire_res, paste0(hash, ".descriptor.json"))
  if (file.exists(final_json) &&
      !identical(readLines(final_json, warn = FALSE), readLines(staging_json, warn = FALSE))) {
    fail_forme("descripteur existant différent pour ce hash : ", final_json)
  }
  final <- poser_sans_ecraser(staging, final)
  final_json <- poser_sans_ecraser(staging_json, final_json)
  writeLines(hash, file.path(repertoire_res, "courant.txt"))
  list(chemin = final, descriptor_chemin = final_json, hash = hash,
       resource_id = descripteur$resource_id, lignes = ncombo,
       elements = ncombo * length(ordre_cibles))
}

champ_json <- function(entree, nom) {
  v <- entree[[nom]]
  if (is.null(v) || length(v) == 0L) return(NA_character_)
  as.character(v)
}

lire_forme_commune <- function(chemin, ordre_cibles) {
  if (!file.exists(chemin)) fail_forme("Forme commune introuvable : ", chemin)
  ordre_cibles <- valider_ordre_cibles(ordre_cibles)
  chemin_desc <- sub("\\.parquet$", ".descriptor.json", chemin)
  if (identical(chemin_desc, chemin)) {
    fail_forme("le chemin doit finir par .parquet : ", chemin)
  }
  if (!file.exists(chemin_desc)) {
    fail_forme("descripteur introuvable : ", chemin_desc)
  }
  desc <- jsonlite::fromJSON(chemin_desc, simplifyVector = FALSE)
  requis <- c("resource_id", "unit", "composable", "axes", "target_set",
              "sources", "source_sets", "reference_version")
  if (!all(requis %in% names(desc))) {
    fail_forme("descripteur incomplet : champs requis absents")
  }
  noms_axes <- vapply(desc$axes, function(a) as.character(a$name), "")
  brut <- nanoparquet::read_parquet(chemin)
  colonnes_num <- if (isTRUE(desc$composable)) c("numerators", "denominators") else "values"
  attendues <- c(noms_axes, colonnes_num, "statuses", "source_set_indexes")
  manquantes <- setdiff(attendues, names(brut))
  if (length(manquantes)) {
    fail_forme("colonne(s) manquante(s) dans le Parquet : ",
               paste(manquantes, collapse = ", "))
  }
  nb_cibles <- length(ordre_cibles)
  verifier_listes <- function(colonne) {
    v <- brut[[colonne]]
    if (!is.list(v) || any(vapply(v, length, 0L) != nb_cibles)) {
      fail_forme("les listes ", colonne, " ne sont pas alignées sur l'ordre des cibles")
    }
    v
  }
  listes_num <- lapply(colonnes_num, verifier_listes)
  statuts <- verifier_listes("statuses")
  src_idx <- verifier_listes("source_set_indexes")
  mots <- unlist(statuts, use.names = FALSE)
  if (anyNA(mots) || !all(mots %in% STATUTS_DE_CELLULE)) {
    fail_forme("Statut de Cellule invalide dans le Parquet")
  }
  sources <- desc$sources
  jeux <- desc$source_sets
  indexes <- unlist(src_idx, use.names = FALSE)
  if (anyNA(indexes) || any(indexes < 1L) || any(indexes > length(jeux))) {
    fail_forme("source_set_indexes hors des jeux du descripteur")
  }
  champ_jeux <- function(membres, nom) {
    vapply(membres, function(j) champ_json(sources[[j]], nom), "")
  }
  blocs_jeux <- lapply(jeux, function(jeu) {
    membres <- as.integer(unlist(jeu))
    if (anyNA(membres) || any(membres < 1L) || any(membres > length(sources))) {
      fail_forme("jeu de sources hors du dictionnaire du descripteur")
    }
    bloc <- data.frame(
      source_id = champ_jeux(membres, "source_id"),
      vintage_id = champ_jeux(membres, "vintage_id"),
      observation_date = suppressWarnings(as.Date(
        champ_jeux(membres, "observation_date"), format = "%Y-%m-%d")),
      date_publication = suppressWarnings(as.Date(
        champ_jeux(membres, "date_publication"), format = "%Y-%m-%d")),
      licence = champ_jeux(membres, "licence"),
      attribution = champ_jeux(membres, "attribution"),
      stringsAsFactors = FALSE
    )
    rownames(bloc) <- NULL
    bloc
  })
  n <- nrow(brut)
  lignes <- rep(seq_len(n), each = nb_cibles)
  long <- data.frame(cible = rep(ordre_cibles, n), stringsAsFactors = FALSE)
  for (nom in noms_axes) {
    long[[nom]] <- as.character(brut[[nom]])[lignes]
  }
  if (isTRUE(desc$composable)) {
    long$numerateur <- unlist(listes_num[[1]], use.names = FALSE)
    long$denominateur <- unlist(listes_num[[2]], use.names = FALSE)
  } else {
    long$valeur <- unlist(listes_num[[1]], use.names = FALSE)
  }
  long$statut <- mots
  long$provenance <- lapply(indexes, function(k) blocs_jeux[[k]])
  tibble::as_tibble(long)
}
