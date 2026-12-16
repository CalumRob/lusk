# forme_commune ------------------------------------------------------------------
# La Forme commune (ADR-0053, #1356 PR1, refondue alignée PR2) : la forme
# unique dans laquelle un producteur remet une ressource. Contrat du fichier
# (voir aussi pipeline/inst/extdata/forme-commune.md) :
#   - un Parquet, une ligne par combinaison de coordonnées valide, colonnes
#     d'axes (clé nue, le nom de colonne est l'axe) puis listes alignées à
#     l'ordre des cibles : `values` (non composable) ou `numerators` +
#     `denominators` (composable), `statuses` (les cinq mots du Statut de
#     Cellule), `source_set_indexes` (1-based dans descripteur$source_sets).
#   - un descripteur JSON `<hash>.descriptor.json` à côté : les faits seuls
#     (resource_id, unit, composable, axes, valid_combinations, target_set,
#     sources, source_sets, reference_version, derivation, combinaison) —
#     derivation déclare par niveau comment le chiffre de ce niveau a été
#     obtenu (source/sum/weighted_mean/repool, vocabulaire fermé
#     MODES_DERIVATION, aucun défaut ; voir le commentaire de la constante) ;
#     combinaison, présente sur une non composable seule, déclare comment le
#     chiffre se combine sur une Cohorte (COMBINAISONS_VALEUR, requis sans
#     défaut, interdit en composable ; voir le commentaire de la constante).
#   - dans la base v2, `coordinate text[]` porte les clés préfixées par l'axe
#     (« typequ:A104 ») ; le préfixe est ajouté par `publish`, jamais ici.
#
# FORME CANONIQUE EN MÉMOIRE = la forme ALIGNÉE, celle du fichier et de la
# ligne de base : une ligne par combinaison, les nombres en matrices
# (lignes = combinaisons dans l'ordre déclaré, colonnes = cibles dans
# l'ordre du jeu), les statuts en matrice de mots, les index de jeux de
# sources en matrice d'entiers, plus le descripteur complet (sources en
# tableau, source_sets en liste de vecteurs d'index). Tout le gros volume
# (validation, écriture du Parquet, publication) travaille sur cette forme
# avec des opérations vectorisées sur les colonnes délistées — aucun travail
# par cellule, aucun tableau de données par cellule. C'est ce qui rend la
# taille AEDAR (93 M cellules) tenable : la validation est en O(cells) C,
# pas en O(cells) interprétée.
#
# Entrées de l'écrivain `ecrire_forme_commune()` :
#   - la forme alignée directement (liste canonique ci-dessus, ou tableau
#     aligné à colonnes matricielles/listées) — le chemin des gros volumes ;
#   - une table LONGUE de convenance producteur (une ligne par cible ×
#     combinaison), pivotée UNE fois en aligné par un tri vectoriel. Sa
#     provenance est déclarée vectoriellement : le descripteur d'entrée
#     porte `sources` (un tableau, une ligne par version) et `source_sets`
#     (liste de vecteurs d'index dans `sources`, ou liste nommée), et chaque
#     ligne longue nomme son jeu dans la colonne entière `jeu` (index dans
#     `source_sets`, ou nom si la liste est nommée). Jamais de tableau par
#     cellule.
# Le hash couvre les deux fichiers : SHA-256 des octets du Parquet suivis
# des octets du JSON du descripteur. Les poses passent par ecrire_atomique()
# en mode jamais écraser. `courant.txt` n'est qu'un pointeur local.
# `lire_forme_commune()` rend la forme alignée validée (même validation que
# l'écrivain — une seule implémentation, réutilisée par `publish`).
# `forme_longue()` déplie une forme alignée en table longue pour les
# petits consommateurs/tests seulement.
# Le lecteur exige l'ordre des cibles, car les listes sont positionnelles
# (les identifiants vivent dans la Référence territoriale).

# Le vocabulaire du Statut de Cellule : les cinq mots de l'app
# (app/src/payload/celluleStatus.ts), en un seul endroit côté R.
STATUTS_DE_CELLULE <- c("measured", "suppressed", "not_available", "unsupported",
                        "not_published")

# Le vocabulaire fermé de la déclaration de dérivation (#1407, ADR-0054) :
# UNE seule table — mode -> champs requis / champs interdits — consommée
# par le validateur ci-dessous, le lecteur JSON et les helpers des
# builders (ressources_commun.R) : jamais une seconde liste. Un cinquième
# mode est UNE ligne de cette table.
#   - source : la source PUBLIE ce chiffre pour ce territoire. La
#     sommation sur les cellules-coordonnées propres de la ressource
#     (divisions NAF, APET × tranche, tranches d'âge) est la DÉFINITION
#     de la ressource, présente à tous les niveaux, et n'est pas une
#     dérivation : des cellules sont un axe du MÊME territoire.
#   - sum : somme des chiffres des COMMUNES membres du territoire — jamais
#     d'un niveau intermédiaire (un département est la somme de ses
#     communes, pas de ses EPCI).
#   - weighted_mean : moyenne sur les communes membres, pondérée par le
#     poids DÉCLARÉ (`weight`, requis).
#   - repool : recalculé depuis un grain de lignes plus fin DÉCLARÉ
#     (`grain`, requis) — à TOUS les niveaux, commune comprise, quand le
#     producteur calcule le chiffre depuis des lignes plus fines que le
#     territoire (médiane des transactions DVF, poids des lignes DPE) :
#     des lignes sont une observation plus fine, pas un axe du territoire.
# Aucun défaut nulle part : chaque niveau rempli déclare sa dérivation, et
# l'écrivain refuse un descripteur qui remplit un niveau sans la déclarer
# (contrôle de complétude de valider_forme_commune — les types des cibles
# y sont requis, jamais optionnels).
DERIVATIONS_MODES <- list(
  source = list(requis = character(0), interdits = c("weight", "grain")),
  sum = list(requis = character(0), interdits = c("weight", "grain")),
  weighted_mean = list(requis = "weight", interdits = "grain"),
  repool = list(requis = "grain", interdits = "weight")
)
MODES_DERIVATION <- names(DERIVATIONS_MODES)
CHAMPS_DERIVATION <- unique(c(
  "mode",
  unlist(lapply(DERIVATIONS_MODES, `[[`, "requis"), use.names = FALSE),
  unlist(lapply(DERIVATIONS_MODES, `[[`, "interdits"), use.names = FALSE)))

# Le vocabulaire fermé de la Combinaison (#1500, CONTEXT.md « Combinaison ») :
# UNE seule table des termes admissibles pour une ressource non composable —
# comment son chiffre se combine sur une Cohorte : somme (comptes, longueurs,
# montants, adhésions — exacte), minimum ou maximum (le plus petit des
# minima, le plus grand des maxima — exacts), moyenne_des_valeurs
# (l'approximation déclarée d'une figure non récupérable des membres : une
# médiane, un décile, un point de courbe). Un composable n'en déclare pas :
# il se lit par la Moyenne poolée. Le champ `combinaison` du descripteur est
# soit l'un de ces termes pour toute la ressource, soit une carte
# clé -> terme couvrant exactement les clés d'UN axe déclaré (une ressource
# qui mêle plusieurs statistiques, ex. `aedar_distribution` sur
# `statistique`). Aucune seconde liste : ce vecteur est l'unique table.
COMBINAISONS_VALEUR <- c("somme", "minimum", "maximum", "moyenne_des_valeurs")

COLONNES_RESERVEES_FORME <- c("cible", "target_id", "valeur", "valeurs", "values",
  "numerateur", "numerators", "denominateur", "denominators", "statut",
  "statuts", "statuses", "provenance", "jeu", "source_id", "vintage_id",
  "observation_date", "publication_date", "license", "attribution", "url",
  "source_indexes", "source_set_indexes", "source_sets", "sources",
  "reference_version")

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
  # L'unicité se juge sur le COUPLE (type, cible) (#1399) : le même code nu
  # peut revenir sous un autre type (commune 22001 / bv 22001). Ce contrôle
  # ne voit que les codes — l'unicité de couple vit dans
  # valider_forme_commune(), qui reçoit les types.
  if (!is.character(ordre_cibles) || length(ordre_cibles) < 1L ||
      anyNA(ordre_cibles) || any(!nzchar(ordre_cibles)) ||
      any(grepl("\r", ordre_cibles, fixed = TRUE))) {
    fail_forme("ordre_cibles doit être un vecteur de chaînes non vides")
  }
  ordre_cibles
}

# La déclaration de dérivation par niveau (#1407) : une liste nommée
# niveau -> list(mode, [weight], [grain]). Structure seulement ici — la
# complétude (chaque niveau rempli est déclaré, aucun niveau déclaré n'est
# hors du jeu) se juge dans valider_forme_commune contre les types des
# cibles, quand ils sont fournis. weight est requis ssi weighted_mean,
# grain requis ssi repool ; les deux sont interdits sinon — une
# déclaration qui nomme un poids ou un grain inexistant mentirait.
valider_derivation_forme <- function(derivation) {
  if (!is.list(derivation) || is.data.frame(derivation)) {
    fail_forme("descripteur$derivation doit être une liste nommée par niveau")
  }
  if (!length(derivation)) {
    return(stats::setNames(list(), character(0)))
  }
  niveaux <- names(derivation)
  if (is.null(niveaux) || anyNA(niveaux) || any(!nzchar(niveaux))) {
    fail_forme("descripteur$derivation : chaque entrée doit nommer son niveau")
  }
  if (anyDuplicated(niveaux)) {
    fail_forme("descripteur$derivation : niveau en double : ",
               paste(unique(niveaux[duplicated(niveaux)]), collapse = ", "))
  }
  for (niveau in niveaux) {
    slug_forme(niveau, paste0("descripteur$derivation[[\"", niveau, "\"]]"))
  }
  norm <- list()
  for (niveau in niveaux) {
    entree <- derivation[[niveau]]
    nom <- paste0("descripteur$derivation[[\"", niveau, "\"]]")
    if (!is.list(entree) || is.data.frame(entree)) {
      fail_forme(nom, " doit être une liste list(mode, [weight|grain])")
    }
    inconnus <- setdiff(names(entree), CHAMPS_DERIVATION)
    if (length(inconnus)) {
      fail_forme(nom, " : champ inconnu : ", paste(inconnus, collapse = ", "))
    }
    mode <- entree$mode
    if (!is.character(mode) || length(mode) != 1L || is.na(mode) ||
        !(mode %in% MODES_DERIVATION)) {
      fail_forme(nom, "$mode doit être l'un des modes déclarés (",
                 paste(MODES_DERIVATION, collapse = ", "), ") : reçu « ",
                 if (length(mode) == 1L) mode else "<absent ou multiple>", " »")
    }
    # La table unique dit les champs requis et interdits du mode.
    spec <- DERIVATIONS_MODES[[mode]]
    manquants <- setdiff(spec$requis, names(entree))
    if (length(manquants)) {
      fail_forme(nom, " : mode « ", mode, " » exige « ",
                 paste(manquants, collapse = ", "), " » déclaré")
    }
    presents_interdits <- intersect(spec$interdits, names(entree))
    if (length(presents_interdits)) {
      fail_forme(nom, " : mode « ", mode, " » n'admet pas « ",
                 paste(presents_interdits, collapse = ", "), " »")
    }
    entree_norm <- list(mode = mode)
    for (champ in spec$requis) {
      entree_norm[[champ]] <- slug_forme(entree[[champ]],
                                         paste0(nom, "$", champ))
    }
    norm[[niveau]] <- entree_norm
  }
  # Ordre canonique des niveaux : l'ordre des types de la référence, puis
  # les autres (futurs zonages) par ordre alphabétique. Le JSON stocké en
  # base (jsonb) ne préserve pas l'ordre des clés d'objet — sans cette
  # canonicalisation, la forme relue en base ne serait jamais identique à
  # la forme fichier.
  connus <- REFERENCE_V2_TYPES[REFERENCE_V2_TYPES %in% niveaux]
  autres <- sort(setdiff(niveaux, REFERENCE_V2_TYPES))
  norm[c(connus, autres)]
}

# La Combinaison déclarée (#1500) : requise pour une ressource non composable,
# interdite pour une composable. Un terme unique (COMBINAISONS_VALEUR) ou une
# carte nommée couvrant exactement les clés d'UN axe déclaré (l'axe est
# identifié par l'égalité des ensembles de clés ; plusieurs axes candidats =
# ambigu, refusé). La carte est normalisée dans l'ordre des clés de l'axe —
# l'ordre du JSON stocké en base n'est pas garanti, la canonicalisation rend
# la forme relue identique à la forme fichier. Retourne NULL pour une
# composable (aucun champ émis), le terme ou la carte ordonnée sinon.
valider_combinaison_forme <- function(combinaison, composable, axes) {
  if (isTRUE(composable)) {
    if (!is.null(combinaison)) {
      fail_forme("descripteur$combinaison : interdit pour une ressource ",
                 "composable (un Indicateur composable se lit par la ",
                 "Moyenne poolée, sans Combinaison déclarée)")
    }
    return(NULL)
  }
  if (is.null(combinaison)) {
    fail_forme("champ manquant dans le descripteur : combinaison (requis ",
               "pour une ressource non composable : ",
               paste(COMBINAISONS_VALEUR, collapse = ", "), ")")
  }
  terme_valide <- function(x, nom) {
    if (!is.character(x) || length(x) != 1L || is.na(x) ||
        !(x %in% COMBINAISONS_VALEUR)) {
      fail_forme(nom, " : terme de Combinaison inconnu « ",
                 if (is.character(x) && length(x) == 1L && !is.na(x)) x
                 else "<invalide>",
                 " » (attendu : ", paste(COMBINAISONS_VALEUR, collapse = ", "),
                 ")")
    }
    x
  }
  if (is.character(combinaison) && !is.list(combinaison)) {
    return(terme_valide(combinaison, "descripteur$combinaison"))
  }
  if (!is.list(combinaison) || is.data.frame(combinaison)) {
    fail_forme("descripteur$combinaison doit être un terme unique (",
               paste(COMBINAISONS_VALEUR, collapse = ", "),
               ") ou une carte clé -> terme nommée par les clés d'un axe")
  }
  cles <- names(combinaison)
  if (is.null(cles) || anyNA(cles) || any(!nzchar(cles))) {
    fail_forme("descripteur$combinaison : une carte clé -> terme doit ",
               "nommer chaque clé")
  }
  if (anyDuplicated(cles)) {
    fail_forme("descripteur$combinaison : clé en double : ",
               paste(unique(cles[duplicated(cles)]), collapse = ", "))
  }
  if (!length(cles)) {
    fail_forme("descripteur$combinaison : carte vide ; un terme unique ou ",
               "une carte clé -> terme attendue")
  }
  valeurs <- lapply(cles, function(cle) {
    terme_valide(combinaison[[cle]],
                 paste0("descripteur$combinaison[[\"", cle, "\"]]"))
  })
  names(valeurs) <- cles
  noms_axes <- vapply(axes, function(axe) as.character(axe$name), "")
  cles_axes <- lapply(axes, function(axe) as.character(axe$keys))
  candidats <- which(vapply(cles_axes, function(ks) setequal(ks, cles),
                            logical(1)))
  if (!length(candidats)) {
    fail_forme("descripteur$combinaison : la carte doit couvrir exactement ",
               "les clés d'un axe déclaré (reçu : ",
               paste(cles, collapse = ", "), " ; axes : ",
               if (length(axes)) {
                 paste(mapply(function(nom, ks) {
                   paste0(nom, " (", paste(ks, collapse = ", "), ")")
                 }, noms_axes, cles_axes), collapse = " ; ")
               } else "aucun", ")")
  }
  if (length(candidats) > 1L) {
    fail_forme("descripteur$combinaison : la carte couvre les clés de ",
               "plusieurs axes (",
               paste(noms_axes[candidats], collapse = ", "),
               ") ; un seul axe déclaré attendu")
  }
  cles_axe <- cles_axes[[candidats]]
  stats::setNames(valeurs[cles_axe], cles_axe)
}

# Descripteur de base : champs exacts, axes bien formés, blocs de combinaisons
# valides. Retourne une copie normalisée. (Les champs sources/source_sets du
# descripteur COMPLET sont traités par descripteur_complet_entree() et la
# validation de la forme, pas ici.)
valider_descripteur_forme <- function(descripteur) {
  if (!is.list(descripteur)) fail_forme("le descripteur doit être une liste")
  champs <- c("resource_id", "unit", "composable", "axes", "valid_combinations",
              "target_set", "reference_version", "derivation", "combinaison")
  inconnus <- setdiff(names(descripteur), champs)
  if (length(inconnus)) {
    fail_forme("champ inconnu dans le descripteur : ",
               paste(inconnus, collapse = ", "))
  }
  # `combinaison` est conditionnelle (requise en non composable, interdite en
  # composable) : sa présence est jugée par valider_combinaison_forme().
  manquants <- setdiff(
    setdiff(champs, c("valid_combinations", "combinaison")),
    names(descripteur))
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
  combinaison_norm <- valider_combinaison_forme(
    descripteur$combinaison, descripteur$composable, axes_norm)
  out <- list(resource_id = descripteur$resource_id, unit = descripteur$unit,
              composable = descripteur$composable, axes = axes_norm,
              valid_combinations = blocs_norm,
              target_set = descripteur$target_set,
              reference_version = descripteur$reference_version,
              derivation = valider_derivation_forme(descripteur$derivation))
  if (!is.null(combinaison_norm)) out$combinaison <- combinaison_norm
  out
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

date_ou_na <- function(d) if (length(d) != 1L || is.na(d)) NA else d

# --- Descripteur complet (entrée) ----------------------------------------------
# Sépare le descripteur d'entrée (avec sources/source_sets éventuels) en
# descripteur de base validé + les deux pièces de provenance déclarées.
descripteur_complet_entree <- function(descripteur) {
  if (!is.list(descripteur)) fail_forme("le descripteur doit être une liste")
  base <- descripteur[setdiff(names(descripteur),
                              c("sources", "source_sets"))]
  verifie <- valider_descripteur_forme(base)
  list(base = verifie, sources = descripteur$sources,
       source_sets = descripteur$source_sets)
}

# --- Matrices depuis listes ou matrices ----------------------------------------
# listes : liste de vecteurs ligne (longueur nb chacun, vérifié par lengths()
# vectoriel) ; le remplissage par ligne est en C (unlist + byrow=TRUE).
matrice_depuis_listes <- function(listes, nb, colonne) {
  if (!is.list(listes) || is.data.frame(listes)) {
    fail_forme("colonne « ", colonne,
               " » : liste de vecteurs ou matrice attendue")
  }
  if (any(lengths(listes) != nb)) {
    fail_forme("les listes ", colonne,
               " ne sont pas alignées sur l'ordre des cibles")
  }
  matrix(unlist(listes, use.names = FALSE), ncol = nb, byrow = TRUE)
}

matrice_depuis_entree <- function(x, nb, colonne, type) {
  if (is.matrix(x)) {
    if (ncol(x) != nb) {
      fail_forme("les listes ", colonne,
                 " ne sont pas alignées sur l'ordre des cibles")
    }
    m <- x
  } else {
    m <- matrice_depuis_listes(x, nb, colonne)
  }
  if (type == "nombre") {
    if (!is.numeric(m)) {
      fail_forme("colonne « ", colonne, " » : matrice numérique attendue")
    }
    storage.mode(m) <- "double"
  } else if (type == "entier") {
    m <- matrix(suppressWarnings(as.integer(m)), nrow = nrow(m),
                ncol = ncol(m))
  } else {
    m <- matrix(as.character(m), nrow = nrow(m), ncol = ncol(m))
  }
  m
}

# --- Normalisation des sources (tableau) ---------------------------------------
# Une ligne par version de source. Retourne le tableau trié (source_id,
# vintage_id, ordre radix — l'ordre canonique du descripteur fichier) avec
# dates en Date. Les faits optionnels absents deviennent NA.
normaliser_sources_forme <- function(sources) {
  if (!is.data.frame(sources) || nrow(sources) < 1L) {
    fail_forme("sources : tableau des versions de sources requis ",
               "(une ligne par version)")
  }
  inconnues <- setdiff(names(sources), c("source_id", "vintage_id",
    "observation_date", "publication_date", "license", "attribution", "url"))
  if (length(inconnues)) {
    fail_forme("sources : colonne(s) inconnue(s) : ",
               paste(inconnues, collapse = ", "))
  }
  manquantes <- setdiff(c("source_id", "vintage_id", "observation_date"),
                        names(sources))
  if (length(manquantes)) {
    fail_forme("sources : colonne(s) manquante(s) : ",
               paste(manquantes, collapse = ", "))
  }
  complet <- function(nom, defaut) {
    if (nom %in% names(sources)) sources[[nom]] else defaut
  }
  sid <- colonne_caractere(sources, "source_id")
  vid <- colonne_caractere(sources, "vintage_id")
  if (anyNA(sid) || any(!nzchar(sid)) || anyNA(vid) || any(!nzchar(vid)) ||
      any(grepl("\r", sid, fixed = TRUE)) ||
      any(grepl("\r", vid, fixed = TRUE))) {
    fail_forme("source_id et vintage_id sont requis (non vides) dans sources")
  }
  cle <- paste(sid, vid, sep = "\r")
  if (anyDuplicated(cle)) {
    i <- which(duplicated(cle))[1]
    fail_forme("version de source en double dans sources : (", sid[i], ", ",
               vid[i], ") — une ligne par version, faits cohérents requis")
  }
  attribution <- as.character(complet("attribution",
                                      rep(NA_character_, nrow(sources))))
  if (anyNA(attribution) || any(!nzchar(attribution))) {
    fail_forme("sources : attribution non vide requise pour chaque source")
  }
  url <- as.character(complet("url", rep(NA_character_, nrow(sources))))
  if (anyNA(url) || any(!nzchar(url))) {
    fail_forme("sources : url non vide requise pour chaque source")
  }
  if (any(!grepl("^https://", url))) {
    fail_forme("sources : url doit commencer par https:// (reçu : ",
               paste(unique(url[!grepl("^https://", url)]), collapse = ", "),
               ")")
  }
  norm <- data.frame(
    source_id = sid, vintage_id = vid,
    observation_date = colonne_date(sources, "observation_date"),
    publication_date = colonne_date(
      list(publication_date = complet("publication_date",
                                      rep(NA_character_, nrow(sources)))),
      "publication_date"),
    license = as.character(complet("license",
                                   rep(NA_character_, nrow(sources)))),
    attribution = attribution,
    url = url,
    stringsAsFactors = FALSE)
  norm <- norm[order(norm$source_id, norm$vintage_id,
                     method = "radix"), , drop = FALSE]
  rownames(norm) <- NULL
  norm
}

# Suffixe « (première cellule : combinaison i, cible j) » des refus de
# règles numériques — la validation nomme l'emplacement fautif.
slot_suffixe <- function(cond) {
  idx <- which(cond, arr.ind = TRUE)
  if (!nrow(idx)) return("")
  sprintf(" (première cellule : combinaison %d, cible %d)", idx[1, 1], idx[1, 2])
}

# --- LA validation : forme ALIGNÉE contre descripteur de base + cibles -------
# `forme` : liste alignée brute
#   list(descripteur = list(sources = <tableau>, source_sets = <liste>),
#        combos = <tableau des axes, une ligne par combinaison>,
#        valeurs | numerateurs+denominateurs = <matrices ou listes de lignes>,
#        statuts = <matrice ou liste de lignes de mots>,
#        source_set_indexes = <matrice ou liste de lignes d'entiers>)
# Toutes les vérifications sont vectorisées sur les cellules délistées.
# Retourne la forme canonique : lignes de combinaisons dans l'ordre déclaré,
# matrices, sources triées et réduites aux versions utilisées, jeux réduits
# aux jeux utilisés (ordre de première apparition ligne par ligne), index
# remappés.
valider_forme_commune <- function(forme, descripteur, ordre_cibles,
                                  types_cibles) {
  ordre_cibles <- valider_ordre_cibles(ordre_cibles)
  nb <- length(ordre_cibles)
  # types_cibles est requis (aucun défaut) : un appelant qui omet le
  # contexte échoue bruyamment (argument manquant), jamais en silence.
  # La complétude de la dérivation (loi A, #1399) se juge plus bas, sur
  # les cellules elles-mêmes : un niveau est REMPLI quand il porte un fait.
  if (!is.character(types_cibles) || length(types_cibles) != nb ||
      anyNA(types_cibles) || any(!nzchar(types_cibles))) {
    fail_forme("types_cibles : un type par cible, aligné sur l'ordre des cibles")
  }
  # Identité = (type, cible) (#1399) : le couple désigne la cible ;
  # le code nu seul peut se répéter d'un type à l'autre.
  cles_cibles <- cle_territoire(types_cibles, ordre_cibles)
  if (anyDuplicated(cles_cibles)) {
    fautives <- unique(cles_cibles[duplicated(cles_cibles)])
    fail_forme("ordre_cibles : couple(s) (type, cible) en doublon : ",
               paste(gsub("\r", ":", fautives, fixed = TRUE),
                     collapse = ", "))
  }
  noms_axes <- vapply(descripteur$axes, `[[`, "", "name")
  if (!is.list(forme) || is.data.frame(forme)) {
    fail_forme("forme alignée attendue (liste) : voir forme-commune.md")
  }
  champs_autorises <- c("descripteur", "combos", "valeurs", "numerateurs",
                        "denominators", "statuts",
                        "source_set_indexes", "ordre_cibles", "types_cibles")
  inconnus <- setdiff(names(forme), champs_autorises)
  if (length(inconnus)) {
    fail_forme("champ(s) inconnu(s) dans la forme alignée : ",
               paste(inconnus, collapse = ", "))
  }
  comp <- isTRUE(descripteur$composable)
  num_present <- !is.null(forme$numerateurs) || !is.null(forme$denominateurs)
  val_present <- !is.null(forme$valeurs)
  if (comp && val_present) {
    fail_forme("en composable, numerateurs et denominateurs sont requis et valeurs absent")
  }
  if (comp && (!num_present || is.null(forme$numerateurs) ||
               is.null(forme$denominators))) {
    fail_forme("en composable, numerateurs et denominateurs sont requis")
  }
  if (!comp && num_present) {
    fail_forme("valeurs requis, numerateurs/denominators absents")
  }
  if (!comp && !val_present) {
    fail_forme("valeurs requis pour une ressource non composable")
  }
  if (is.null(forme$statuts) || is.null(forme$source_set_indexes) ||
      is.null(forme$descripteur$sources) ||
      is.null(forme$descripteur$source_sets)) {
    fail_forme("statuts, source_set_indexes et descripteur$sources/source_sets requis")
  }
  combos_attendues <- combinaisons_forme(descripteur)
  ncombo <- nrow(combos_attendues)
  combos <- forme$combos
  if (!length(noms_axes)) {
    if (!is.null(combos) && is.data.frame(combos) && nrow(combos) != 1L) {
      fail_forme("grille incomplète : une seule combinaison sans axe")
    }
    combos <- combos_attendues
  } else {
    if (!is.data.frame(combos) || !all(noms_axes %in% names(combos)) ||
        any(!nzchar(setdiff(names(combos), noms_axes))) ||
        length(setdiff(names(combos), noms_axes))) {
      fail_forme("colonne(s) inconnue(s) dans les combinaisons alignées")
    }
    combos <- combos[noms_axes]
    for (axe in descripteur$axes) {
      v <- colonne_caractere(combos, axe$name)
      if (anyNA(v) || !all(v %in% axe$keys)) {
        fail_forme("valeur d'axe hors des clés déclarées dans « ", axe$name, " »")
      }
    }
    clefs_presentes <- cle_combinaison(
      lapply(noms_axes, function(nom) colonne_caractere(combos, nom)))
    clefs_attendues <- cle_combinaison(as.list(combos_attendues))
    if (anyDuplicated(clefs_presentes)) {
      fail_forme("doublon de combinaison dans la forme alignée")
    }
    if (!setequal(clefs_presentes, clefs_attendues)) {
      fail_forme("grille incomplète : chaque combinaison valide doit être présente une fois")
    }
    o <- match(clefs_attendues, clefs_presentes)
    combos <- combos[o, , drop = FALSE]
    rownames(combos) <- NULL
  }
  materiel <- function(x, colonne, type) {
    m <- matrice_depuis_entree(x, nb, colonne, type)
    if (nrow(m) != nrow(combos)) {
      fail_forme("lignes incohérentes : « ", colonne, " » a ", nrow(m),
                 " lignes pour ", nrow(combos), " combinaisons")
    }
    m
  }
  statuts_m <- materiel(forme$statuts, "statuts", "texte")
  mots <- as.vector(statuts_m)
  if (anyNA(mots) || !all(mots %in% STATUTS_DE_CELLULE)) {
    fail_forme("Statut de Cellule invalide : attendre l'un des cinq mots ",
               "(measured, suppressed, not_available, unsupported, not_published)")
  }
  mesure <- statuts_m == "measured"
  # La règle de valeur est celle de la loi de l'app (loi.ts) : NaN interdit.
  valeurs_m <- NULL; numerateurs_m <- NULL; denominateurs_m <- NULL
  if (comp) {
    numerateurs_m <- materiel(forme$numerateurs, "numerateurs", "nombre")
    denominateurs_m <- materiel(forme$denominators, "denominators", "nombre")
    if (any(is.nan(numerateurs_m)) || any(is.nan(denominateurs_m))) {
      fail_forme("NaN interdit dans les Composantes",
                 slot_suffixe(is.nan(numerateurs_m) | is.nan(denominateurs_m)))
    }
    if (any(mesure & (!is.finite(numerateurs_m) |
                      !is.finite(denominateurs_m)))) {
      fail_forme("measured exige numerateur et denominateur finis",
                 slot_suffixe(mesure & (!is.finite(numerateurs_m) |
                                        !is.finite(denominateurs_m))))
    }
    if (any(mesure & denominateurs_m <= 0)) {
      fail_forme("measured exige un dénominateur > 0",
                 slot_suffixe(mesure & denominateurs_m <= 0))
    }
    if (any(mesure & !is.finite(numerateurs_m / denominateurs_m))) {
      fail_forme("measured exige un ratio fini (numerateur/denominateur)",
                 slot_suffixe(mesure &
                                !is.finite(numerateurs_m / denominateurs_m)))
    }
    if (any(!mesure & (!is.na(numerateurs_m) | !is.na(denominateurs_m)))) {
      fail_forme("cellule non mesuré avec des Composantes présentes",
                 slot_suffixe(!mesure & (!is.na(numerateurs_m) |
                                           !is.na(denominateurs_m))))
    }
  } else {
    valeurs_m <- materiel(forme$valeurs, "valeurs", "nombre")
    if (any(is.nan(valeurs_m))) {
      fail_forme("NaN interdit dans les valeurs",
                 slot_suffixe(is.nan(valeurs_m)))
    }
    if (any(mesure & !is.finite(valeurs_m))) {
      fail_forme("measured exige une valeur finie",
                 slot_suffixe(mesure & !is.finite(valeurs_m)))
    }
    if (any(!mesure & !is.na(valeurs_m))) {
      fail_forme("cellule non mesuré avec une valeur présente",
                 slot_suffixe(!mesure & !is.na(valeurs_m)))
    }
  }
  # Provenance : sources triées ; jeux normalisés (index triés uniques) ;
  # puis réduction aux versions et jeux réellement utilisés, index remappés.
  src_brutes <- forme$descripteur$sources
  src_norm <- normaliser_sources_forme(src_brutes)
  # Les positions des versions après tri, pour remapper les jeux déclarés
  # (qui indexent le tableau d'entrée, non trié).
  cle_in <- paste(colonne_caractere(src_brutes, "source_id"),
                 colonne_caractere(src_brutes, "vintage_id"), sep = "\r")
  cle_sorted <- paste(src_norm$source_id, src_norm$vintage_id, sep = "\r")
  # position (dans le tableau trié) de chaque ligne du tableau d'entrée :
  pos_triee_de <- match(cle_in, cle_sorted)
  jeux_in <- forme$descripteur$source_sets
  if (!is.list(jeux_in) || is.data.frame(jeux_in) || length(jeux_in) < 1L) {
    fail_forme("source_sets : liste de jeux attendue")
  }
  jeux_norm <- list()
  for (i in seq_along(jeux_in)) {
    membres <- jeux_in[[i]]
    if (!is.numeric(membres) || is.list(membres) || length(membres) < 1L) {
      fail_forme("jeu de sources ", i, " : vecteur d'index non vide attendu")
    }
    membres <- suppressWarnings(as.integer(membres))
    if (anyNA(membres) || any(membres < 1L) ||
        any(membres > nrow(src_brutes))) {
      fail_forme("jeu de sources ", i,
                 " : index hors du dictionnaire des sources")
    }
    jeux_norm[[i]] <- sort(unique(pos_triee_de[membres]))
  }
  indexes_m <- materiel(forme$source_set_indexes, "source_set_indexes",
                        "entier")
  vec_idx <- as.vector(indexes_m)
  if (anyNA(vec_idx) || any(vec_idx < 1L) ||
      any(vec_idx > length(jeux_norm))) {
    fail_forme("source_set_indexes hors des jeux du descripteur")
  }
  # Réordonner les lignes des matrices selon l'ordre des combinaisons déjà
  # appliqué à `combos` : materiel() a construit les matrices dans l'ordre
  # d'entrée ; l'ordre `o` (sans axe : identité) doit leur être appliqué.
  # (Pour le sans-axe, o est NULL et ncombo == 1.)
  if (exists("o") && !is.null(o)) {
    statuts_m <- statuts_m[o, , drop = FALSE]
    if (!is.null(valeurs_m)) valeurs_m <- valeurs_m[o, , drop = FALSE]
    if (!is.null(numerateurs_m)) {
      numerateurs_m <- numerateurs_m[o, , drop = FALSE]
      denominateurs_m <- denominateurs_m[o, , drop = FALSE]
    }
    indexes_m <- indexes_m[o, , drop = FALSE]
  }
  # Jeux utilisés, dans l'ordre de première apparition en lecture par ligne
  # (le même ordre que l'ancien pivot long) ; versions utilisées seulement.
  premieres <- unique(as.vector(t(indexes_m)))
  remap_jeu <- stats::setNames(seq_along(premieres), as.character(premieres))
  jeux_gardes <- jeux_norm[premieres]
  indexes_m <- matrix(unname(remap_jeu[as.character(as.vector(indexes_m))]),
                      nrow = nrow(indexes_m), ncol = ncol(indexes_m))
  versions_utilisees <- sort(unique(unlist(jeux_gardes, use.names = FALSE)))
  remap_v <- stats::setNames(seq_along(versions_utilisees),
                             as.character(versions_utilisees))
  jeux_gardes <- lapply(jeux_gardes, function(s)
    sort(as.integer(remap_v[as.character(s)])))
  sources_gardees <- src_norm[versions_utilisees, , drop = FALSE]
  rownames(sources_gardees) <- NULL
  # combos toujours en data.frame ordinaire : le lecteur fichier (tibble
  # nanoparquet) et le lecteur base doivent rendre la même forme canonique.
  if (length(noms_axes)) {
    combos <- data.frame(lapply(combos, as.character),
                         stringsAsFactors = FALSE)
  }
  # Complétude de la dérivation — LOI A (#1399, amende ADR-0054 décision
  # 3) : un niveau est REMPLI quand il porte un fait (≥1 cellule dont le
  # statut n'est pas not_available). Requis = les niveaux remplis ;
  # admis = tout niveau déclaré présent dans le jeu, même entièrement
  # not_available (la règle existe, la donnée est absente). Le contrôle
  # reste inconditionnel et vectorisé sur les cellules ; types_cibles
  # reste requis. Une ressource qui ne calcule pas un niveau du jeu le
  # publie not_available sans le déclarer — jamais un niveau hérité de
  # l'univers des types.
  niveaux_declares <- names(descripteur$derivation)
  if (is.null(niveaux_declares)) niveaux_declares <- character(0)
  niveaux_presents <- unique(types_cibles)
  remplis <- unique(types_cibles[colSums(statuts_m != "not_available") > 0])
  manquants <- setdiff(remplis, niveaux_declares)
  if (length(manquants)) {
    fail_forme("derivation incomplète : niveau(x) rempli(s) sans ",
               "déclaration de dérivation : ",
               paste(manquants, collapse = ", "),
               " — déclarer chaque niveau, aucun défaut n'est appliqué")
  }
  en_trop <- setdiff(niveaux_declares, niveaux_presents)
  if (length(en_trop)) {
    fail_forme("derivation : niveau(x) déclaré(s) hors du jeu : ",
               paste(en_trop, collapse = ", "))
  }
  list(descripteur = c(descripteur,
                       list(sources = sources_gardees,
                            source_sets = jeux_gardes)),
       combos = combos,
       valeurs = valeurs_m, numerateurs = numerateurs_m,
       denominators = denominateurs_m, statuts = statuts_m,
       source_set_indexes = indexes_m, ordre_cibles = ordre_cibles,
       types_cibles = types_cibles)
}

# --- Pivot long → aligné (vectoriel, une seule fois) ---------------------------
# Entrée longue : cible, axes, valeur | numerateur+denominateur, statut, jeu.
# Provenance déclarée dans le descripteur d'entrée : `sources` (tableau) et
# `source_sets` (liste de vecteurs d'index dans `sources`, éventuellement
# nommée — alors `jeu` est le nom). `jeu` entier = index dans `source_sets`.
pivoter_forme_longue <- function(cellules, descripteur_complet, ordre_cibles,
                                 types_cibles) {
  if (!is.data.frame(cellules) || nrow(cellules) < 1L) {
    fail_forme("les cellules longues doivent être un tableau non vide")
  }
  descripteur <- descripteur_complet$base
  noms_axes <- vapply(descripteur$axes, `[[`, "", "name")
  numeriques <- if (isTRUE(descripteur$composable)) {
    c("numerateur", "denominateur")
  } else "valeur"
  attendues <- c("cible", noms_axes, numeriques, "statut", "jeu")
  # La colonne `type` (#1399) désigne le niveau de chaque ligne longue :
  # l'identité est le couple (type, cible). Elle est OPTIONNELLE seulement
  # quand l'ordre des cibles ne répète aucun code nu entre types — sinon
  # la ligne serait ambiguë et le pivot la refuse bruyamment ci-dessous.
  attendues <- c(attendues, "type")
  if (isTRUE(descripteur$composable) && "valeur" %in% names(cellules)) {
    fail_forme("en composable, numerateur et denominateur sont requis et valeur absent")
  }
  inconnues <- setdiff(names(cellules), attendues)
  if (length(inconnues)) {
    fail_forme("colonne(s) inconnue(s) dans les cellules : ",
               paste(inconnues, collapse = ", "))
  }
  manquantes <- setdiff(setdiff(attendues, "type"), names(cellules))
  if (length(manquantes)) {
    fail_forme("colonne(s) manquante(s) dans les cellules : ",
               paste(manquantes, collapse = ", "))
  }
  if (is.null(descripteur_complet$sources) ||
      is.null(descripteur_complet$source_sets)) {
    fail_forme("cellules longues : descripteur$sources (tableau) et ",
               "descripteur$source_sets requis — provenance déclarée ",
               "vectoriellement, colonne « jeu » par cellule")
  }
  cible <- colonne_caractere(cellules, "cible")
  if ("type" %in% names(cellules)) {
    type_lignes <- colonne_caractere(cellules, "type")
    cles_lignes <- cle_territoire(type_lignes, cible)
    rang_cible <- match(cles_lignes, cle_territoire(types_cibles, ordre_cibles))
  } else {
    if (anyDuplicated(ordre_cibles)) {
      fail_forme("cellules longues : colonne « type » requise — l'ordre ",
                 "des cibles répète un code nu sous plusieurs types ",
                 "et la cible seule serait ambiguë")
    }
    cles_lignes <- cible
    rang_cible <- match(cible, ordre_cibles)
  }
  if (anyNA(rang_cible)) {
    hors <- unique(cible[is.na(rang_cible)])
    fail_forme("cible hors de l'ordre des cibles : ",
               paste(c(hors, if (anyNA(cible)) "NA"), collapse = ", "))
  }
  for (axe in descripteur$axes) {
    v <- colonne_caractere(cellules, axe$name)
    if (anyNA(v) || !all(v %in% axe$keys)) {
      fail_forme("valeur d'axe hors des clés déclarées dans « ", axe$name, " »")
    }
  }
  # Le pivot ne fait que reshaper : aucune règle de statut ni de nombre ici.
  # Toutes vivent dans valider_forme_commune() sur la forme alignée pivotée
  # (qui nomme la première cellule fautive). Seules restent les mécaniques
  # du pivot : colonnes, cible ∈ ordre (rang), clés d'axes déclarées (rang
  # des combinaisons), grille complète, conversion de `jeu`.
  statut <- colonne_caractere(cellules, "statut")
  if (isTRUE(descripteur$composable)) {
    num <- colonne_numerique(cellules, "numerateur")
    den <- colonne_numerique(cellules, "denominateur")
  } else {
    num <- colonne_numerique(cellules, "valeur")
    den <- NULL
  }
  # Jeu de chaque cellule : entier (index) ou nom (liste nommée).
  jeux_definis <- descripteur_complet$source_sets
  jeu_brut <- cellules$jeu
  if (is.list(jeu_brut) || !is.null(dim(jeu_brut))) {
    fail_forme("colonne « jeu » : vecteur d'index ou de noms attendu")
  }
  if (is.character(jeu_brut)) {
    if (is.null(names(jeux_definis))) {
      fail_forme("colonne « jeu » en noms mais source_sets sans noms")
    }
    jeu <- match(jeu_brut, names(jeux_definis))
    if (anyNA(jeu) || anyNA(jeu_brut)) {
      fail_forme("jeu inconnu dans source_sets : ",
                 paste(unique(jeu_brut[is.na(jeu)]), collapse = ", "))
    }
  } else {
    if (!is.numeric(jeu_brut)) {
      fail_forme("colonne « jeu » : vecteur d'index ou de noms attendu")
    }
    jeu <- suppressWarnings(as.integer(jeu_brut))
    if (anyNA(jeu) || any(jeu < 1L) || any(jeu > length(jeux_definis))) {
      fail_forme("jeu hors des jeux du descripteur")
    }
  }
  combos_attendues <- combinaisons_forme(descripteur)
  clefs_valides <- cle_combinaison(as.list(combos_attendues))
  clefs <- if (length(noms_axes)) {
    cle_combinaison(lapply(noms_axes,
                           function(nom) colonne_caractere(cellules, nom)))
  } else {
    rep("", nrow(cellules))
  }
  if (anyDuplicated(paste(cles_lignes, clefs, sep = "\r"))) {
    fail_forme("doublon de cellule (cible, combinaison)")
  }
  if (!setequal(unique(clefs), clefs_valides) ||
      any(table(factor(clefs, levels = clefs_valides)) !=
          length(ordre_cibles))) {
    fail_forme("grille incomplète : chaque combinaison valide porte chaque cible une fois")
  }
  rang_combo <- match(clefs, clefs_valides)
  o <- order(rang_combo, rang_cible)
  nb <- length(ordre_cibles)
  en_matrice <- function(v) matrix(v[o], ncol = nb, byrow = TRUE)
  combos_triees <- combos_attendues
  forme <- list(
    descripteur = list(sources = descripteur_complet$sources,
                       source_sets = descripteur_complet$source_sets),
    combos = combos_triees,
    statuts = en_matrice(statut),
    source_set_indexes = en_matrice(jeu))
  if (isTRUE(descripteur$composable)) {
    forme$numerateurs <- en_matrice(num)
    forme$denominators <- en_matrice(den)
  } else {
    forme$valeurs <- en_matrice(num)
  }
  valider_forme_commune(forme, descripteur, ordre_cibles, types_cibles)
}

# --- Forme alignée depuis un tableau aligné ------------------------------------
# Colonnes (noms français canoniques UNIQUES — les noms anglais sont ceux du
# seul fichier Parquet, jamais acceptés ici) : axes,
# valeurs | numerateurs+denominators (matrices ou listes de lignes),
# statuts, source_set_indexes. La provenance vient du descripteur complet.
forme_alignee_depuis_tableau <- function(cellules, descripteur_complet,
                                         ordre_cibles, types_cibles) {
  descripteur <- descripteur_complet$base
  noms_axes <- vapply(descripteur$axes, `[[`, "", "name")
  if (is.null(descripteur_complet$sources) ||
      is.null(descripteur_complet$source_sets)) {
    fail_forme("forme alignée en tableau : descripteur$sources et ",
               "descripteur$source_sets requis")
  }
  forme <- list(
    descripteur = list(sources = descripteur_complet$sources,
                       source_sets = descripteur_complet$source_sets),
    combos = if (length(noms_axes)) cellules[noms_axes] else NULL,
    statuts = cellules$statuts,
    source_set_indexes = cellules$source_set_indexes)
  if (isTRUE(descripteur$composable)) {
    forme$numerateurs <- cellules$numerateurs
    forme$denominators <- cellules$denominators
  } else {
    forme$valeurs <- cellules$valeurs
  }
  inconnues <- setdiff(names(cellules),
    c(noms_axes, "valeurs", "numerateurs", "denominators", "statuts",
      "source_set_indexes"))
  if (length(inconnues)) {
    fail_forme("colonne(s) inconnue(s) dans la forme alignée : ",
               paste(inconnues, collapse = ", "))
  }
  valider_forme_commune(forme, descripteur, ordre_cibles, types_cibles)
}

# --- Descripteur complet du fichier (JSON) depuis la forme canonique ----------
descripteur_json_forme <- function(canon) {
  d <- canon$descripteur
  sources <- d$sources
  sources_json <- lapply(seq_len(nrow(sources)), function(i) {
    s <- sources[i, ]
    list(source_id = s$source_id, vintage_id = s$vintage_id,
         observation_date = date_ou_na(s$observation_date),
         publication_date = date_ou_na(s$publication_date),
         license = if (is.na(s$license)) NA else s$license,
         attribution = if (is.na(s$attribution)) NA else s$attribution,
         url = if (is.na(s$url)) NA else s$url)
  })
  out <- list(
    resource_id = d$resource_id, unit = d$unit,
    composable = d$composable,
    axes = lapply(d$axes, function(a) list(name = a$name, keys = I(a$keys))),
    valid_combinations = if (is.null(d$valid_combinations)) NA else
      lapply(d$valid_combinations, function(b) lapply(b, I)),
    target_set = d$target_set, sources = sources_json,
    source_sets = lapply(d$source_sets, function(s) I(as.integer(s))),
    reference_version = d$reference_version,
    derivation = lapply(d$derivation, function(e) e))
  # La Combinaison : absente du JSON d'une composable (aucune clé émise —
  # le descripteur et le hash restent inchangés), présente sinon (terme
  # unique ou carte clé -> terme, dans l'ordre canonique de son axe).
  if (!is.null(d$combinaison)) out$combinaison <- d$combinaison
  out
}

# Lignes d'une matrice en liste de vecteurs (une ligne = une combinaison).
# Travaille par ligne de combinaison, jamais par cellule.
lignes_matrice <- function(m) {
  lapply(seq_len(nrow(m)), function(i) unname(m[i, ]))
}

ecrire_forme_commune <- function(cellules, descripteur = NULL,
                                 ordre_cibles = NULL, types_cibles,
                                 repertoire = file.path("data", "formes_communes")) {
  if (is.list(cellules) && !is.data.frame(cellules) &&
      "statuts" %in% names(cellules)) {
    # Forme alignée directe (liste canonique ou brute).
    if (is.null(cellules$descripteur$sources)) {
      fail_forme("forme alignée : descripteur complet (sources, source_sets) requis")
    }
    base_in <- valider_descripteur_forme(cellules$descripteur[
      setdiff(names(cellules$descripteur), c("sources", "source_sets"))])
    if (!is.null(descripteur)) {
      fourni <- valider_descripteur_forme(descripteur[
        setdiff(names(descripteur), c("sources", "source_sets"))])
      if (!identical(fourni, base_in)) {
        fail_forme("descripteur fourni incohérent avec la forme alignée")
      }
    }
    ordre_use <- if (!is.null(ordre_cibles)) ordre_cibles else
      cellules$ordre_cibles
    if (is.null(ordre_use)) {
      fail_forme("ordre_cibles requis pour une forme alignée sans ordre")
    }
    if (!is.null(ordre_cibles) && !is.null(cellules$ordre_cibles) &&
        !identical(ordre_cibles, cellules$ordre_cibles)) {
      fail_forme("ordre_cibles incohérent avec la forme alignée")
    }
    canon <- valider_forme_commune(cellules, base_in, ordre_use, types_cibles)
  } else if (is.data.frame(cellules) && "cible" %in% names(cellules)) {
    if (is.null(descripteur)) {
      fail_forme("descripteur requis pour des cellules longues")
    }
    if (is.null(ordre_cibles)) {
      fail_forme("ordre_cibles requis pour des cellules longues")
    }
    canon <- pivoter_forme_longue(
      cellules, descripteur_complet_entree(descripteur),
      valider_ordre_cibles(ordre_cibles), types_cibles)
  } else if (is.data.frame(cellules)) {
    if (is.null(descripteur)) {
      fail_forme("descripteur complet requis pour une forme alignée en tableau")
    }
    if (is.null(ordre_cibles)) {
      fail_forme("ordre_cibles requis pour une forme alignée en tableau")
    }
    canon <- forme_alignee_depuis_tableau(
      cellules, descripteur_complet_entree(descripteur),
      valider_ordre_cibles(ordre_cibles), types_cibles)
  } else {
    fail_forme("entrée non reconnue : liste alignée ou tableau ",
               "(long avec « cible », ou aligné) attendu")
  }
  d <- canon$descripteur
  noms_axes <- vapply(d$axes, `[[`, "", "name")
  ncombo <- nrow(canon$combos)
  nb <- length(canon$ordre_cibles)
  large <- data.frame(row.names = seq_len(ncombo), stringsAsFactors = FALSE)
  for (nom in noms_axes) large[[nom]] <- as.character(canon$combos[[nom]])
  if (isTRUE(d$composable)) {
    large$numerators <- I(lignes_matrice(canon$numerateurs))
    large$denominators <- I(lignes_matrice(canon$denominators))
  } else {
    large$values <- I(lignes_matrice(canon$valeurs))
  }
  large$statuses <- I(lignes_matrice(canon$statuts))
  large$source_set_indexes <- I(lignes_matrice(canon$source_set_indexes))
  descripteur_json <- descripteur_json_forme(canon)
  repertoire_res <- file.path(repertoire, d$resource_id)
  dir.create(repertoire_res, recursive = TRUE, showWarnings = FALSE)
  staging <- tempfile(pattern = paste0(".forme-", d$resource_id, "-"),
                      fileext = ".parquet", tmpdir = repertoire_res)
  staging_json <- tempfile(pattern = paste0(".forme-", d$resource_id, "-"),
                           fileext = ".descriptor.json", tmpdir = repertoire_res)
  on.exit(unlink(c(staging, staging_json)), add = TRUE)
  nanoparquet::write_parquet(large, staging)
  json <- jsonlite::toJSON(descripteur_json, auto_unbox = TRUE, na = "null",
                           pretty = TRUE)
  writeLines(json, staging_json)
  hash <- sha256_fichier(c(staging, staging_json))
  final <- file.path(repertoire_res, paste0(hash, ".parquet"))
  final_json <- file.path(repertoire_res, paste0(hash, ".descriptor.json"))
  ecrire_atomique(function(tmp) file.copy(staging, tmp), final, ecraser = FALSE)
  ecrire_atomique(function(tmp) file.copy(staging_json, tmp), final_json,
                  ecraser = FALSE)
  if (!identical(sha256_fichier(c(final, final_json)), hash)) {
    fail_forme("fichier existant incohérent avec son hash : ", final)
  }
  ecrire_atomique(function(tmp) writeLines(hash, tmp),
                  file.path(repertoire_res, "courant.txt"))
  list(chemin = final, descripteur_chemin = final_json, hash = hash,
       resource_id = d$resource_id, lignes = ncombo,
       elements = ncombo * nb, forme = canon)
}

# --- Dépliage aligné → long (petits consommateurs/tests seulement) -------------
forme_longue <- function(canon) {
  nb <- length(canon$ordre_cibles)
  ncombo <- nrow(canon$combos)
  noms_axes <- names(canon$combos)
  long <- data.frame(cible = rep(canon$ordre_cibles, ncombo),
                     stringsAsFactors = FALSE)
  # Le type de chaque cible (#1399) quand la forme le porte : sans lui,
  # une cible répétée entre types serait ambiguë dans le dépliage.
  if (!is.null(canon$types_cibles)) {
    long$type <- rep(canon$types_cibles, ncombo)
  }
  for (nom in noms_axes) {
    long[[nom]] <- rep(as.character(canon$combos[[nom]]), each = nb)
  }
  aplati <- function(m) as.vector(t(m))
  if (!is.null(canon$numerateurs)) {
    long$numerateur <- aplati(canon$numerateurs)
    long$denominateur <- aplati(canon$denominators)
  } else {
    long$valeur <- aplati(canon$valeurs)
  }
  long$statut <- aplati(canon$statuts)
  long$jeu <- as.integer(aplati(canon$source_set_indexes))
  out <- tibble::as_tibble(long)
  attr(out, "sources") <- canon$descripteur$sources
  attr(out, "source_sets") <- canon$descripteur$source_sets
  attr(out, "descripteur") <- canon$descripteur
  out
}

champ_json <- function(entree, nom) {
  v <- entree[[nom]]
  if (is.null(v) || length(v) == 0L) return(NA_character_)
  as.character(v)
}

# Le descripteur du sidecar (JSON, simplifyVector = FALSE) ramené à la forme
# de liste qu'attend la validation de base.
descripteur_depuis_json <- function(desc) {
  vecteur <- function(x) {
    if (is.null(x)) character(0) else as.character(unlist(x))
  }
  axes <- lapply(desc$axes, function(a) {
    list(name = a$name, keys = vecteur(a$keys))
  })
  blocs <- desc$valid_combinations
  if (is.null(blocs) || length(blocs) == 0L) {
    blocs <- NULL
  } else {
    blocs <- lapply(blocs, function(b) {
      noms <- names(b)
      stats::setNames(lapply(noms, function(nm) vecteur(b[[nm]])), noms)
    })
  }
  # derivation JSON (objet niveau -> {mode, [weight], [grain]}) ramenée à
  # la liste qu'attend la validation — champs absents = absents, jamais
  # inventés ; un descripteur sans derivation est refusé par la validation
  # de base (champ requis, aucun défaut).
  derivation <- if (is.null(desc$derivation)) NULL else stats::setNames(
    lapply(names(desc$derivation), function(niveau) {
      e <- desc$derivation[[niveau]]
      # Les champs admissibles viennent de la table unique
      # (CHAMPS_DERIVATION) — jamais d'une seconde énumération ici ; la
      # validation de base normalise ensuite (mode d'abord).
      if (!is.list(e)) return(list(mode = NULL))
      e[intersect(names(e), CHAMPS_DERIVATION)]
    }), names(desc$derivation))
  # combinaison JSON : terme unique (chaîne) ou carte clé -> terme (objet
  # nommé), None -> absent. La validation de base rend NULL pour une
  # composable et normalise l'ordre des clés d'une carte.
  combinaison <- desc$combinaison
  if (is.list(combinaison)) {
    combinaison <- stats::setNames(
      lapply(names(combinaison), function(cle) as.character(combinaison[[cle]])),
      names(combinaison))
  } else if (!is.null(combinaison)) {
    combinaison <- as.character(combinaison)
  }
  out <- list(resource_id = desc$resource_id, unit = desc$unit,
              composable = desc$composable, axes = axes,
              valid_combinations = blocs, target_set = desc$target_set,
              reference_version = desc$reference_version,
              derivation = derivation)
  if (!is.null(combinaison)) out$combinaison <- combinaison
  out
}

# sources JSON → tableau (vecteurs par champ, dates ISO laissées en texte :
# la validation les parse).
sources_depuis_json <- function(sources_desc) {
  if (!is.list(sources_desc) || !length(sources_desc)) {
    fail_forme("descripteur incomplet : sources requises")
  }
  champ <- function(nom) vapply(sources_desc,
                                function(s) champ_json(s, nom), "")
  data.frame(source_id = champ("source_id"),
             vintage_id = champ("vintage_id"),
             observation_date = champ("observation_date"),
             publication_date = champ("publication_date"),
             license = champ("license"),
             attribution = champ("attribution"),
             url = champ("url"),
             stringsAsFactors = FALSE)
}

jeux_depuis_json <- function(jeux_desc) {
  if (!is.list(jeux_desc) || !length(jeux_desc)) {
    fail_forme("descripteur incomplet : source_sets requis")
  }
  lapply(jeux_desc, function(s) {
    v <- suppressWarnings(as.integer(unlist(s)))
    v
  })
}

lire_forme_commune <- function(chemin, ordre_cibles, types_cibles) {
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
              "sources", "source_sets", "reference_version", "derivation")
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
  nb <- length(ordre_cibles)
  forme <- list(
    descripteur = list(sources = sources_depuis_json(desc$sources),
                       source_sets = jeux_depuis_json(desc$source_sets)),
    combos = if (length(noms_axes)) brut[noms_axes] else NULL,
    statuts = brut$statuses,
    source_set_indexes = brut$source_set_indexes)
  if (isTRUE(descripteur$composable)) {
    forme$numerateurs <- brut$numerators
    forme$denominators <- brut$denominators
  } else {
    forme$valeurs <- brut$values
  }
  valider_forme_commune(forme, descripteur, ordre_cibles, types_cibles)
}
