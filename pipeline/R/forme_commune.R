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
# <repertoire>/<resource_id>/<hash>.parquet (+ .descriptor.json). Le hash
# couvre les deux fichiers : SHA-256 des octets du Parquet suivis des octets
# du JSON du descripteur, dans cet ordre — un descripteur corrigé à données
# égales obtient donc un nouveau hash. Les poses passent par ecrire_atomique()
# (download.R) en mode jamais écraser : un fichier publié n'est jamais
# remplacé ni supprimé ; les staging temporaires sont retirés sur refus.
# `courant.txt` n'est qu'un pointeur local de convenance, écrit atomiquement ;
# la forme reproductible est `publish` avec un hash explicite.
# Le lecteur lire_forme_commune() reconstruit la table longue depuis le
# fichier et le descripteur, puis lui applique la MÊME validation que
# l'écrivain (valider_forme_commune) : le futur `publish` (PR2) le réutilise
# tel quel et n'a aucune validation propre. Le lecteur exige l'ordre des
# cibles, car les listes sont positionnelles (les identifiants vivent dans
# la Référence territoriale).

# Le vocabulaire du Statut de Cellule : les cinq mots de l'app
# (app/src/payload/celluleStatus.ts), en un seul endroit côté R.
STATUTS_DE_CELLULE <- c("measured", "suppressed", "not_available", "unsupported",
                        "not_published")

COLONNES_RESERVEES_FORME <- c("cible", "target_id", "valeur", "values",
  "numerateur", "numerators", "denominateur", "denominators", "statut",
  "statuses", "provenance", "source_id", "vintage_id", "observation_date",
  "publication_date", "license", "attribution", "source_indexes",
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
      any(grepl("\r", ordre_cibles, fixed = TRUE)) ||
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
    if (any(grepl(":", cles, fixed = TRUE)) ||
        any(grepl("\r", cles, fixed = TRUE))) {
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
      "observation_date", "publication_date", "license", "attribution"))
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
      publication_date = if ("publication_date" %in% names(el)) {
        colonne_date(el, "publication_date")
      } else rep(as.Date(NA), nrow(el)),
      license = if ("license" %in% names(el)) {
        colonne_caractere(el, "license")
      } else rep(NA_character_, nrow(el)),
      attribution = if ("attribution" %in% names(el)) {
        colonne_caractere(el, "attribution")
      } else rep(NA_character_, nrow(el)),
      stringsAsFactors = FALSE
    )
  }
  plat <- do.call(rbind, blocs)
  if (anyNA(plat$source_id) || any(!nzchar(plat$source_id)) ||
      anyNA(plat$vintage_id) || any(!nzchar(plat$vintage_id)) ||
      any(grepl("\r", plat$source_id, fixed = TRUE)) ||
      any(grepl("\r", plat$vintage_id, fixed = TRUE))) {
    fail_forme("source_id et vintage_id sont requis (non vides) dans la provenance")
  }
  cle <- paste(plat$source_id, plat$vintage_id, sep = "\r")
  fmt <- function(x) {
    if (inherits(x, "Date")) format(x, "%Y-%m-%d") else as.character(x)
  }
  for (nom_champ in c("observation_date", "publication_date", "license",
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
                              "publication_date", "license", "attribution")])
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

# L'UNIQUE validation d'une Forme commune : cellules longues contre
# descripteur (déjà validé) et ordre des cibles. L'écrivain l'applique à son
# entrée, le lecteur à ce qu'il reconstruit du fichier — une seule
# implémentation, celle que `publish` réutilisera via le lecteur. Rend les
# cellules triées (combinaison déclarée, cible) et le dictionnaire de sources.
valider_forme_commune <- function(cellules, descripteur, ordre_cibles) {
  if (!is.data.frame(cellules) || nrow(cellules) < 1L) {
    fail_forme("les cellules doivent être un tableau non vide")
  }
  noms_axes <- vapply(descripteur$axes, `[[`, "", "name")
  numeriques <- if (isTRUE(descripteur$composable)) {
    c("numerateur", "denominateur")
  } else "valeur"
  attendues <- c("cible", noms_axes, numeriques, "statut", "provenance")
  if (isTRUE(descripteur$composable) && "valeur" %in% names(cellules)) {
    fail_forme("en composable, numerateur et denominateur sont requis et valeur absent")
  }
  inconnues <- setdiff(names(cellules), attendues)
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
  # La règle de valeur est celle de la loi de l'app (loi.ts) : NaN n'est
  # jamais un nombre — ni mesuré, ni l'absence d'un non-mesuré (NA seul).
  if (isTRUE(descripteur$composable)) {
    num <- colonne_numerique(cellules, "numerateur")
    den <- colonne_numerique(cellules, "denominateur")
    if (any(is.nan(num)) || any(is.nan(den))) {
      fail_forme("NaN interdit dans les Composantes")
    }
    if (any(mesure & (!is.finite(num) | !is.finite(den)))) {
      fail_forme("measured exige numerateur et denominateur finis")
    }
    if (any(mesure & den <= 0)) {
      fail_forme("measured exige un dénominateur > 0")
    }
    if (any(mesure & !is.finite(num / den))) {
      fail_forme("measured exige un ratio fini (numerateur/denominateur)")
    }
    if (any(!mesure & (!is.na(num) | !is.na(den)))) {
      fail_forme("cellule non mesuré avec des Composantes présentes")
    }
  } else {
    num <- colonne_numerique(cellules, "valeur")
    den <- NULL
    if (any(is.nan(num))) {
      fail_forme("NaN interdit dans les valeurs")
    }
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

date_ou_na <- function(d) if (length(d) != 1L || is.na(d)) NA else d

ecrire_forme_commune <- function(cellules, descripteur, ordre_cibles,
                                 repertoire = file.path("data", "formes_communes")) {
  descripteur <- valider_descripteur_forme(descripteur)
  ordre_cibles <- valider_ordre_cibles(ordre_cibles)
  norm <- valider_forme_commune(cellules, descripteur, ordre_cibles)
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
         publication_date = date_ou_na(s$publication_date),
         license = if (is.na(s$license)) NA else s$license,
         attribution = if (is.na(s$attribution)) NA else s$attribution)
  })
  descripteur_json <- list(
    resource_id = descripteur$resource_id, unit = descripteur$unit,
    composable = descripteur$composable,
    # I() partout où un vecteur doit rester un tableau JSON, même à un
    # seul élément (auto_unbox déballerait sinon clés et sous-ensembles).
    axes = lapply(descripteur$axes, function(a) list(name = a$name,
                                                     keys = I(a$keys))),
    # NA + na = "null" ci-dessous : un NULL seul écrirait {} en JSON.
    valid_combinations = if (is.null(descripteur$valid_combinations)) NA else
      lapply(descripteur$valid_combinations, function(b) lapply(b, I)),
    target_set = descripteur$target_set, sources = sources_json,
    source_sets = lapply(norm$source_sets, function(s) I(as.integer(s))),
    reference_version = descripteur$reference_version
  )
  repertoire_res <- file.path(repertoire, descripteur$resource_id)
  dir.create(repertoire_res, recursive = TRUE, showWarnings = FALSE)
  staging <- tempfile(pattern = paste0(".forme-", descripteur$resource_id, "-"),
                      fileext = ".parquet", tmpdir = repertoire_res)
  staging_json <- tempfile(pattern = paste0(".forme-", descripteur$resource_id, "-"),
                           fileext = ".descriptor.json", tmpdir = repertoire_res)
  # Les staging ne survivent jamais à la sortie, succès ou refus compris.
  on.exit(unlink(c(staging, staging_json)), add = TRUE)
  nanoparquet::write_parquet(large, staging)
  json <- jsonlite::toJSON(descripteur_json, auto_unbox = TRUE, na = "null",
                           pretty = TRUE)
  writeLines(json, staging_json)
  # Le hash couvre les deux fichiers : octets du Parquet, puis du JSON.
  hash <- sha256_fichier(c(staging, staging_json))
  final <- file.path(repertoire_res, paste0(hash, ".parquet"))
  final_json <- file.path(repertoire_res, paste0(hash, ".descriptor.json"))
  ecrire_atomique(function(tmp) file.copy(staging, tmp), final, ecraser = FALSE)
  ecrire_atomique(function(tmp) file.copy(staging_json, tmp), final_json,
                  ecraser = FALSE)
  # Un pair préexistant fichier/descripteur doit porter exactement ces octets.
  if (!identical(sha256_fichier(c(final, final_json)), hash)) {
    fail_forme("fichier existant incohérent avec son hash : ", final)
  }
  ecrire_atomique(function(tmp) writeLines(hash, tmp),
                  file.path(repertoire_res, "courant.txt"))
  list(chemin = final, descripteur_chemin = final_json, hash = hash,
       resource_id = descripteur$resource_id, lignes = ncombo,
       elements = ncombo * length(ordre_cibles))
}

champ_json <- function(entree, nom) {
  v <- entree[[nom]]
  if (is.null(v) || length(v) == 0L) return(NA_character_)
  as.character(v)
}

# Le descripteur du sidecar (JSON, simplifyVector = FALSE : les tableaux y
# sont des listes) ramené à la forme de liste qu'attend la validation.
descripteur_depuis_json <- function(desc) {
  vecteur <- function(x) {
    if (is.null(x)) character(0) else as.character(unlist(x))
  }
  axes <- lapply(desc$axes, function(a) {
    list(name = a$name, keys = vecteur(a$keys))
  })
  blocs <- desc$valid_combinations
  # JSON null (et, chez les réécriteurs étrangers, [] ou {}) = produit cartésien.
  if (is.null(blocs) || length(blocs) == 0L) {
    blocs <- NULL
  } else {
    blocs <- lapply(blocs, function(b) {
      noms <- names(b)
      stats::setNames(lapply(noms, function(nm) vecteur(b[[nm]])), noms)
    })
  }
  list(resource_id = desc$resource_id, unit = desc$unit,
       composable = desc$composable, axes = axes,
       valid_combinations = blocs, target_set = desc$target_set,
       reference_version = desc$reference_version)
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
  descripteur <- valider_descripteur_forme(descripteur_depuis_json(desc))
  noms_axes <- vapply(descripteur$axes, `[[`, "", "name")
  brut <- nanoparquet::read_parquet(chemin)
  colonnes_num <- if (isTRUE(descripteur$composable)) {
    c("numerators", "denominators")
  } else "values"
  attendues <- c(noms_axes, colonnes_num, "statuses", "source_set_indexes")
  manquantes <- setdiff(attendues, names(brut))
  if (length(manquantes)) {
    fail_forme("colonne(s) manquante(s) dans le Parquet : ",
               paste(manquantes, collapse = ", "))
  }
  en_trop <- setdiff(names(brut), attendues)
  if (length(en_trop)) {
    fail_forme("colonne(s) en trop dans le Parquet : ",
               paste(en_trop, collapse = ", "))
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
    if (length(membres) < 1L || anyNA(membres) || any(membres < 1L) ||
        any(membres > length(sources))) {
      fail_forme("jeu de sources hors du dictionnaire du descripteur")
    }
    bloc <- data.frame(
      source_id = champ_jeux(membres, "source_id"),
      vintage_id = champ_jeux(membres, "vintage_id"),
      observation_date = suppressWarnings(as.Date(
        champ_jeux(membres, "observation_date"), format = "%Y-%m-%d")),
      publication_date = suppressWarnings(as.Date(
        champ_jeux(membres, "publication_date"), format = "%Y-%m-%d")),
      license = champ_jeux(membres, "license"),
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
  if (isTRUE(descripteur$composable)) {
    long$numerateur <- unlist(listes_num[[1]], use.names = FALSE)
    long$denominateur <- unlist(listes_num[[2]], use.names = FALSE)
  } else {
    long$valeur <- unlist(listes_num[[1]], use.names = FALSE)
  }
  long$statut <- mots
  long$provenance <- lapply(indexes, function(k) blocs_jeux[[k]])
  # La même validation que l'écrivain, sur la table reconstruite : le
  # lecteur ne rend jamais une forme que l'écrivain aurait refusée.
  reconstruit <- valider_forme_commune(long, descripteur, ordre_cibles)
  tibble::as_tibble(reconstruit$long)
}
