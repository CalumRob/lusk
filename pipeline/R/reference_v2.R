# reference_v2 -------------------------------------------------------------------
# La Référence territoriale vivante en Forme commune (#1358 PR1, ADR-0053) :
# le fichier que le producteur remet AVANT toute ressource — `publish` aligne
# chaque ressource sur lui (décision 4 de l'ADR-0053). Ce n'est PAS une
# ressource alignée (aucune coordonnée, aucune Cellule) : il réutilise la
# mécanique de la Forme commune #1356 (paire Parquet + descripteur JSON
# adressée par contenu sous `data/formes_communes/`, SHA-256 des deux
# fichiers via `sha256_fichier()`, poses jamais-écraser via
# `ecrire_atomique()`, pointeur `courant.txt`) sans passer par
# `ecrire_forme_commune()` — sa forme (axes, unités, statuts) ne s'applique
# pas ici. Une seule validation (`valider_reference_v2()`, derrière un cœur
# de normalisation partagé) sert l'adaptateur, l'écrivain et le lecteur —
# et demain `publish-reference` (PR2, même script de publication).
#
# Adaptation des imports (#1356) : la mécanique de pose (`ecrire_atomique`,
# `sha256_fichier`) et la résolution du répertoire (`repertoire_formes_v2()`,
# publication_v2.R) sont réutilisées telles quelles ; seuls le schéma du
# fichier, son descripteur et sa version sont propres à la référence.
#
# Contrat du fichier (voir aussi inst/extdata/forme-commune.md,
# « La référence territoriale ») :
#   - Parquet : une ligne par territoire, colonnes dans l'ordre
#     reference_position (0-based), territory_type, territory_id, name,
#     department_id, epci_id, density_class_code, littoral_code, puis les
#     sept colonnes d'appartenances géographiques (#1397 PR1 ; les colonnes
#     de la table `territory` sont l'affaire du PR2, empilé).
#   - Descripteur JSON : format_version, reference_version,
#     territory_count, sets (chaque jeu : set_id + membres dans l'ordre du
#     jeu), sources (les neuf entrées de provenance, §sources_reference_v2).
#   - Ordre canonique : blocs de type (commune, epci, departement, region)
#     puis territory_id en collation C — égal à l'ordre du producteur
#     canonique actuel et à l'export #1353 (preuve PR3).
#   - Version : SHA-256 hex du flux textuel canonique (§version_canonique_
#     reference) — fonction des seuls faits, jamais des octets Parquet.
#     La version v1 `ec2d980c…` (32 hex, ancien publieur supprimé) n'est
#     jamais réutilisée.
# Classifications obligatoires (#1358 R4) : toute commune porte un code de
# densité (1–7) et un code littoral (C/NC — NC est un code présent) ; les
# non-communes portent NA. Les libellés de densité et le classement source
# littoral (Mer/Estuaire) ne sont PAS portés (R2) : présentation et détail
# de source, jamais des faits de la référence.
# Appartenances géographiques (#1397 PR1) : toute commune porte sa catégorie
# AAV (11/12/13/20/30), son statut UU (B/C/H/I), sa catégorie BV
# (00/11/12/20) et ses codes BV/ZE ; le code AAV/UU est NULL exactement dans
# l'état hors (30 / H). Les non-communes portent NA partout.

fail_reference_v2 <- function(...) stop("Référence v2 : ", ..., call. = FALSE)

REFERENCE_V2_TYPES <- c("commune", "epci", "departement", "region")

# Le slug d'Ensemble de cibles par type de territoire (R1) : l'union
# `tous_territoires` vient en tête, puis un jeu par type présent.
REFERENCE_V2_SLUG_PAR_TYPE <- c(commune = "communes", epci = "epci",
                                departement = "departements",
                                region = "region")

REFERENCE_V2_COLONNES <- c("reference_position", "territory_type",
                           "territory_id", "name", "department_id",
                           "epci_id", "density_class_code", "littoral_code",
                           "aav_id", "aav_category_code", "uu_id",
                           "uu_category_code", "bv_id",
                           "bv_category_code", "ze_id")

REFERENCE_V2_FORMAT <- 1L

# L'identifiant de répertoire sous data/formes_communes/ (vocabulaire du
# producteur : reference_territoires_canonique).
REFERENCE_V2_REPERTOIRE_ID <- "reference_territoires"

# Les cinq Ensembles de cibles requis, exactement (R1) — ensemble, pas un
# ordre : le descripteur peut les déclarer dans n'importe quel ordre, et la
# version les suit dans l'ordre déclaré.
REFERENCE_V2_SETS_REQUIS <- c("tous_territoires", "communes", "epci",
                              "departements", "region")

# --- Flux canonique et version ------------------------------------------------

# Échappe un champ du flux canonique : le séparateur de colonnes (TAB) et le
# saut de ligne sont refusés par le validateur ; seul l'antislash a besoin
# d'être échappé (symétrie du décodage : `\\` = antislash littéral).
echapper_champ_reference <- function(x) {
  gsub("\\", "\\\\", x, fixed = TRUE)
}

champ_ou_vide <- function(x) {
  ifelse(is.na(x), "", echapper_champ_reference(as.character(x)))
}

# L'ordre canonique des Ensembles de cibles : celui de
# REFERENCE_V2_SETS_REQUIS. Exactement les cinq jeux sont requis (même
# refus que le validateur) ; l'ordre déclaré par un descripteur ne change
# ni la version ni la forme canonique rendue — seule l'identité des jeux
# compte, jamais leur ordre de listing.
ensembles_canoniques_reference <- function(ensembles) {
  slugs <- vapply(ensembles, function(jeu) as.character(jeu$set_id[[1]]), "")
  if (length(slugs) != length(REFERENCE_V2_SETS_REQUIS) ||
      anyDuplicated(slugs) || !setequal(slugs, REFERENCE_V2_SETS_REQUIS)) {
    fail_reference_v2("exactement les cinq Ensembles de cibles requis (",
                      paste(REFERENCE_V2_SETS_REQUIS, collapse = ", "),
                      ") ; reçu : ", paste(slugs, collapse = ", "))
  }
  ensembles[match(REFERENCE_V2_SETS_REQUIS, slugs)]
}

# SHA-256 hex du flux canonique : ligne d'en-tête, une ligne T par territoire
# (position, type, id, nom, département, EPCI, densité, littoral et les sept
# appartenances géographiques — NA = champ vide),
# puis par jeu — sérialisés dans l'ordre canonique des slugs
# (REFERENCE_V2_SETS_REQUIS), quel que soit l'ordre déclaré — une ligne S
# et une ligne M par membre (position dans le jeu, position dans la
# référence). LF partout, LF final. Les sources ne font PAS partie du
# flux : elles documentent les faits sans changer l'alignement (une
# vintage requalifiée à faits égaux ne périme aucune ressource).
version_canonique_reference <- function(territoires, ensembles) {
  ensembles <- ensembles_canoniques_reference(ensembles)
  lignes_t <- paste("T", territoires$reference_position,
                    champ_ou_vide(territoires$territory_type),
                    champ_ou_vide(territoires$territory_id),
                    champ_ou_vide(territoires$name),
                    champ_ou_vide(territoires$department_id),
                    champ_ou_vide(territoires$epci_id),
                    champ_ou_vide(territoires$density_class_code),
                    champ_ou_vide(territoires$littoral_code),
                    champ_ou_vide(territoires$aav_id),
                    champ_ou_vide(territoires$aav_category_code),
                    champ_ou_vide(territoires$uu_id),
                    champ_ou_vide(territoires$uu_category_code),
                    champ_ou_vide(territoires$bv_id),
                    champ_ou_vide(territoires$bv_category_code),
                    champ_ou_vide(territoires$ze_id),
                    sep = "\t")
  position_de <- stats::setNames(territoires$reference_position,
                                 territoires$territory_id)
  lignes_sets <- unlist(lapply(ensembles, function(jeu) {
    c(paste("S", jeu$set_id, sep = "\t"),
      paste("M", seq.int(0L, length(jeu$membres) - 1L),
            unname(position_de[jeu$membres]), sep = "\t"))
  }), use.names = FALSE)
  flux <- paste0(paste(c("lusk-reference-v2", lignes_t, lignes_sets),
                       collapse = "\n"), "\n")
  paste(as.character(openssl::sha256(charToRaw(enc2utf8(flux)))),
        collapse = "")
}

# --- Normalisation des pièces ---------------------------------------------------

# Une date seule : NA autorisé (Date NA), sinon Date. Entrée Date, chaîne
# ISO ou NA quelconque.
date_seule_reference <- function(x) {
  if (inherits(x, "Date")) return(as.Date(x))
  if (is.null(x) || length(x) == 0L || is.na(x[[1]])) {
    return(as.Date(NA_character_))
  }
  as.Date(as.character(x)[[1]])
}

champ_source_reference <- function(entrees, nom) {
  vapply(entrees, function(e) {
    v <- e[[nom]]
    if (is.null(v) || length(v) == 0L) return(NA_character_)
    if (inherits(v, "Date")) return(format(v, "%Y-%m-%d"))
    as.character(v)[[1]]
  }, "", USE.NAMES = FALSE)
}

# Les sources du descripteur : liste d'entrées {source_id, vintage_id,
# observation_date, publication_date, license, attribution}. Une par
# version (paire unique, comme la Forme commune), triées (source_id,
# vintage_id) en collation radix — l'ordre canonique en mémoire et au
# fichier. Dates absentes = NA (null en JSON) ; licence/attribution vides
# = NA. Champs inconnus refusés.
#
# Parité et différences INTENTIONNELLES avec `normaliser_sources_forme()`
# (forme_commune.R) — même discipline, pas de fusion en PR1 :
#   - entrée en liste d'objets (les entrées du sidecar JSON, relues telles
#     quelles) plutôt qu'en tableau de versions ;
#   - sortie en liste d'objets à dates `Date`, là où la Forme commune rend
#     un tableau trié ;
#   - observation_date nullable jusqu'à l'absence de clé (NA), alors que la
#     Forme commune exige la colonne (valeurs NA admises) ;
#   - licence/attribution vides normalisées en NA ici ;
#   - CR/LF refusés dans source_id/vintage_id (parité avec la Forme
#     commune, qui refuse CR).
# L'extraction d'un normaliseur partagé est un suivi connu pour la
# prochaine touche commune (noté au corps de PR #1388), pas un refactor de
# forme_commune.R dans cette PR.
normaliser_sources_reference <- function(sources) {
  if (!is.list(sources) || is.data.frame(sources) || length(sources) < 1L) {
    fail_reference_v2("descripteur$sources : liste des versions de sources ",
                      "requise (une entrée par version)")
  }
  champs <- c("source_id", "vintage_id", "observation_date",
              "publication_date", "license", "attribution")
  for (i in seq_along(sources)) {
    inconnus <- setdiff(names(sources[[i]]), champs)
    if (length(inconnus)) {
      fail_reference_v2("sources[[", i, "]] : champ(s) inconnu(s) : ",
                        paste(inconnus, collapse = ", "))
    }
  }
  sid <- champ_source_reference(sources, "source_id")
  vid <- champ_source_reference(sources, "vintage_id")
  if (anyNA(sid) || any(!nzchar(sid)) || anyNA(vid) || any(!nzchar(vid))) {
    fail_reference_v2("source_id et vintage_id sont requis (non vides) ",
                      "dans chaque entrée de sources")
  }
  if (any(grepl("[\r\n]", sid)) || any(grepl("[\r\n]", vid))) {
    fail_reference_v2("source_id/vintage_id : caractère de contrôle ",
                      "(CR/LF) interdit")
  }
  cle <- paste(sid, vid, sep = "\r")
  if (anyDuplicated(cle)) {
    i <- which(duplicated(cle))[[1]]
    fail_reference_v2("version de source en double : (", sid[[i]], ", ",
                      vid[[i]], ") — une entrée par version")
  }
  dates <- function(nom) {
    colonne_date(list(valeur = champ_source_reference(sources, nom)),
                 "valeur")
  }
  opt <- function(nom) {
    txt <- champ_source_reference(sources, nom)
    ifelse(is.na(txt) | !nzchar(txt), NA_character_, txt)
  }
  observation <- dates("observation_date")
  publication <- dates("publication_date")
  license <- opt("license")
  attribution <- opt("attribution")
  o <- order(sid, vid, method = "radix")
  lapply(o, function(i) {
    list(source_id = sid[[i]], vintage_id = vid[[i]],
         observation_date = observation[[i]],
         publication_date = publication[[i]],
         license = license[[i]], attribution = attribution[[i]])
  })
}

# Les Ensembles de cibles : slugs uniques valides, membres existants, sans
# doublon, dans l'ordre de la référence restreint au jeu (positions
# strictement croissantes — jamais un ordre déclaré à croire sur parole).
normaliser_ensembles_reference <- function(ensembles, territoires) {
  if (!is.list(ensembles) || is.data.frame(ensembles) ||
      length(ensembles) < 1L) {
    fail_reference_v2("descripteur$sets : liste des Ensembles de cibles ",
                      "requise (non vide)")
  }
  position_de <- stats::setNames(territoires$reference_position,
                                 territoires$territory_id)
  slugs <- character(0)
  sortie <- list()
  for (i in seq_along(ensembles)) {
    jeu <- ensembles[[i]]
    if (!is.list(jeu) || !all(c("set_id", "membres") %in% names(jeu)) ||
        length(jeu) != 2L) {
      fail_reference_v2("sets[[", i, "]] : attendre list(set_id, membres)")
    }
    slug <- slug_forme(jeu$set_id, paste0("sets[[", i, "]]$set_id"))
    if (slug %in% slugs) {
      fail_reference_v2("set_id en doublon : « ", slug, " »")
    }
    slugs <- c(slugs, slug)
    membres <- jeu$membres
    if (!is.character(membres) || length(membres) < 1L || anyNA(membres) ||
        any(!nzchar(membres))) {
      fail_reference_v2("sets[[", i, "]] (« ", slug,
                        " ») : membres = vecteur de chaînes non vide attendu")
    }
    if (anyDuplicated(membres)) {
      fail_reference_v2("sets[[", i, "]] (« ", slug,
                        " ») : membre en doublon")
    }
    inconnus <- setdiff(membres, names(position_de))
    if (length(inconnus)) {
      fail_reference_v2("sets[[", i, "]] (« ", slug,
                        " ») : membre(s) hors de la référence : ",
                        paste(inconnus, collapse = ", "))
    }
    positions <- unname(position_de[membres])
    if (is.unsorted(positions)) {
      fail_reference_v2("sets[[", i, "]] (« ", slug,
                        " ») : membres hors de l'ordre de la référence")
    }
    sortie[[i]] <- list(set_id = slug, membres = unname(membres))
  }
  sortie
}

# Les territoires : colonnes exactes, positions denses 0..n-1, ids uniques,
# contrat d'appartenance par type (R4 : classifications obligatoires des
# communes), intégrité référentielle interne des appartenances. Rend le
# cadre canonique trié par position.
normaliser_territoires_reference <- function(territoires) {
  if (!is.data.frame(territoires)) {
    fail_reference_v2("territoires : tableau attendu (une ligne par ",
                      "territoire)")
  }
  manquantes <- setdiff(REFERENCE_V2_COLONNES, names(territoires))
  en_trop <- setdiff(names(territoires), REFERENCE_V2_COLONNES)
  if (length(manquantes) || length(en_trop)) {
    fail_reference_v2("colonnes des territoires incorrectes — manquante(s) : ",
                      paste(manquantes, collapse = ", "),
                      " ; en trop : ", paste(en_trop, collapse = ", "))
  }
  if (nrow(territoires) < 1L) {
    fail_reference_v2("territoires : au moins un territoire requis")
  }
  pos_brute <- territoires$reference_position
  if (!is.numeric(pos_brute) || anyNA(pos_brute) ||
      any(pos_brute != floor(pos_brute))) {
    fail_reference_v2("reference_position : entiers requis (0-based)")
  }
  o <- order(as.integer(pos_brute))
  terr <- territoires[o, REFERENCE_V2_COLONNES, drop = FALSE]
  if (!identical(as.integer(terr$reference_position),
                 seq.int(0L, nrow(terr) - 1L))) {
    fail_reference_v2("reference_position non dense : attendu exactement ",
                      "0..", nrow(terr) - 1L)
  }
  chaine <- function(nom, requis) {
    v <- as.character(terr[[nom]])
    if (any(grepl("[\r\n\t]", v[!is.na(v)]))) {
      fail_reference_v2("colonne « ", nom,
                        " » : caractère de contrôle (TAB/LF/CR) interdit")
    }
    if (requis && (anyNA(v) || any(!nzchar(v)))) {
      fail_reference_v2("colonne « ", nom,
                        " » : valeurs non vides requises partout")
    }
    if (!requis && any(!is.na(v) & !nzchar(v))) {
      fail_reference_v2("colonne « ", nom,
                        " » : chaîne vide interdite (NA = absent)")
    }
    v
  }
  type <- chaine("territory_type", TRUE)
  id <- chaine("territory_id", TRUE)
  nom <- chaine("name", TRUE)
  departement <- chaine("department_id", FALSE)
  epci <- chaine("epci_id", FALSE)
  densite <- chaine("density_class_code", FALSE)
  littoral <- chaine("littoral_code", FALSE)
  aav_id <- chaine("aav_id", FALSE)
  aav_cat <- chaine("aav_category_code", FALSE)
  uu_id <- chaine("uu_id", FALSE)
  uu_cat <- chaine("uu_category_code", FALSE)
  bv_id <- chaine("bv_id", FALSE)
  bv_cat <- chaine("bv_category_code", FALSE)
  ze_id <- chaine("ze_id", FALSE)
  inconnus <- setdiff(unique(type), REFERENCE_V2_TYPES)
  if (length(inconnus)) {
    fail_reference_v2("territory_type inconnu : ",
                      paste(inconnus, collapse = ", "),
                      " — attendu : ",
                      paste(REFERENCE_V2_TYPES, collapse = ", "))
  }
  if (anyDuplicated(id)) {
    fail_reference_v2("territory_id en doublon : ",
                      paste(unique(id[duplicated(id)]), collapse = ", "))
  }
  # Contrat par type (§1.3 de la note #1358) : la classification est une
  # propriété des communes (R4), chaque appartenance non NULL pointe un
  # territoire du bon type, présent dans ce même fichier.
  est_commune <- type == "commune"
  sans_densite <- id[est_commune & is.na(densite)]
  if (length(sans_densite)) {
    fail_reference_v2("commune(s) sans classe de densité (obligatoire, R4) : ",
                      paste(sans_densite, collapse = ", "))
  }
  densite_inconnue <- id[est_commune & !is.na(densite) &
                         !(densite %in% as.character(1:7))]
  if (length(densite_inconnue)) {
    fail_reference_v2("classe de densité hors domaine 1–7 pour : ",
                      paste(densite_inconnue, collapse = ", "))
  }
  sans_littoral <- id[est_commune & is.na(littoral)]
  if (length(sans_littoral)) {
    fail_reference_v2("commune(s) sans code littoral (C/NC, obligatoire, ",
                      "R4) : ", paste(sans_littoral, collapse = ", "))
  }
  littoral_inconnu <- id[est_commune & !is.na(littoral) &
                         !(littoral %in% c("C", "NC"))]
  if (length(littoral_inconnu)) {
    fail_reference_v2("code littoral hors domaine C/NC pour : ",
                      paste(littoral_inconnu, collapse = ", "))
  }
  non_commune_classee <- id[!est_commune & (!is.na(densite) |
                                            !is.na(littoral) |
                                            !is.na(aav_id) |
                                            !is.na(aav_cat) |
                                            !is.na(uu_id) |
                                            !is.na(uu_cat) |
                                            !is.na(bv_id) |
                                            !is.na(bv_cat) |
                                            !is.na(ze_id))]
  if (length(non_commune_classee)) {
    fail_reference_v2("classification (densité/littoral/appartenances) ",
                      "portée par un non-commune : ",
                      paste(non_commune_classee, collapse = ", "))
  }
  # Appartenances géographiques (#1397 PR1) : catégories obligatoires sur
  # chaque commune, domaines fermés ; codes BV/ZE obligatoires ; code AAV/UU
  # NULL exactement dans l'état hors porté par la catégorie.
  defaut_app <- function(cond, message) {
    fautifs <- id[est_commune & cond]
    if (length(fautifs)) {
      fail_reference_v2(message, " : ",
                        paste(fautifs, collapse = ", "))
    }
  }
  defaut_app(is.na(aav_cat) | !(aav_cat %in% c("11", "12", "13", "20", "30")),
             "catégorie AAV hors domaine 11/12/13/20/30 (obligatoire)")
  defaut_app(!is.na(aav_id) & !grepl("^[0-9]{3}$", aav_id),
             "code AAV mal formé (3 chiffres)")
  defaut_app(is.na(aav_id) != (aav_cat == "30") |
               (!is.na(aav_id) & aav_id == "000"),
             "code AAV incohérent avec la catégorie (NULL ⇔ hors 30)")
  defaut_app(is.na(uu_cat) | !(uu_cat %in% c("B", "C", "H", "I")),
             "statut UU hors domaine B/C/H/I (obligatoire)")
  defaut_app(!is.na(uu_id) & !grepl("^[0-9]{5}$", uu_id),
             "code UU mal formé (5 chiffres)")
  defaut_app(is.na(uu_id) != (uu_cat == "H") |
               (!is.na(uu_id) & substr(uu_id, 3L, 5L) == "000"),
             "code UU incohérent avec le statut (NULL ⇔ hors H)")
  defaut_app(is.na(bv_id),
             "commune sans code de bassin de vie (obligatoire)")
  defaut_app(!is.na(bv_id) & !grepl(FORMAT_CODE_COMMUNE, bv_id),
             "code BV mal formé (code de commune-pôle, Corse comprise)")
  defaut_app(is.na(bv_cat) | !(bv_cat %in% c("00", "11", "12", "20")),
             "catégorie BV hors domaine 00/11/12/20 (obligatoire)")
  defaut_app(is.na(ze_id),
             "commune sans code de zone d'emploi (obligatoire)")
  defaut_app(!is.na(ze_id) & !grepl("^[0-9]{4}$", ze_id),
             "code ZE mal formé (4 chiffres)")
  # Les appartenances par type.
  defaut <- function(cond_global, cond_ligne, ...) {
    fautifs <- id[cond_global & cond_ligne]
    if (length(fautifs)) {
      fail_reference_v2(paste0(..., collapse = ""), " : ",
                        paste(fautifs, collapse = ", "))
    }
  }
  defaut(est_commune, is.na(departement),
         "commune sans département")
  defaut(type == "epci", is.na(departement),
         "EPCI sans département (pluralité du producteur requise)")
  defaut(type == "epci", !is.na(epci),
         "EPCI portant un epci_id (l'appartenance EPCI ne concerne que ",
         "les communes)")
  defaut(type == "departement", is.na(departement) |
           departement != id,
         "département sans department_id égal à son propre id")
  defaut(type == "departement", !is.na(epci),
         "département portant un epci_id")
  defaut(type == "region", !is.na(departement) | !is.na(epci),
         "région portant une appartenance (département/EPCI requis NA)")
  # Intégrité référentielle interne.
  ids_dep <- id[type == "departement"]
  faux_dep <- id[!is.na(departement) & !(departement %in% ids_dep)]
  if (length(faux_dep)) {
    fail_reference_v2("department_id ne désignant aucun département du ",
                      "fichier pour : ", paste(faux_dep, collapse = ", "))
  }
  ids_epci <- id[type == "epci"]
  faux_epci <- id[!is.na(epci) & !(epci %in% ids_epci)]
  if (length(faux_epci)) {
    fail_reference_v2("epci_id ne désignant aucun EPCI du fichier pour : ",
                      paste(faux_epci, collapse = ", "))
  }
  data.frame(
    reference_position = seq.int(0L, nrow(terr) - 1L),
    territory_type = type,
    territory_id = id,
    name = nom,
    department_id = departement,
    epci_id = epci,
    density_class_code = densite,
    littoral_code = littoral,
    aav_id = aav_id,
    aav_category_code = aav_cat,
    uu_id = uu_id,
    uu_category_code = uu_cat,
    bv_id = bv_id,
    bv_category_code = bv_cat,
    ze_id = ze_id,
    stringsAsFactors = FALSE
  )
}

# Le cœur UNIQUE de validation/normalisation : territoires + descripteur
# → forme canonique complète. La reference_version est REQUISE et doit
# égaler celle recalculée (64 hex) — c'est le contrôle d'intégrité qui rend
# un fichier falsifié illisible ; l'adaptateur la calcule par la fonction
# de production avant d'appeler le validateur (aucun chemin sans version).
# Exactement les cinq Ensembles de cibles et les neuf sources de
# l'adaptateur sont requis (ensembles, ordre libre).
normaliser_reference_v2 <- function(territoires, descripteur) {
  if (!is.list(descripteur) || is.data.frame(descripteur)) {
    fail_reference_v2("descripteur : liste attendue")
  }
  champs_connus <- c("format_version", "reference_version",
                     "territory_count", "sets", "sources")
  inconnus <- setdiff(names(descripteur), champs_connus)
  if (length(inconnus)) {
    fail_reference_v2("champ(s) inconnu(s) dans le descripteur : ",
                      paste(inconnus, collapse = ", "))
  }
  manquants <- setdiff(champs_connus, names(descripteur))
  if (length(manquants)) {
    fail_reference_v2("champ(s) manquant(s) dans le descripteur : ",
                      paste(manquants, collapse = ", "))
  }
  format <- descripteur$format_version
  if (length(format) != 1L || is.na(format) || format != REFERENCE_V2_FORMAT) {
    fail_reference_v2("format_version non pris en charge : ",
                      paste(format, collapse = ", "),
                      " (attendu : ", REFERENCE_V2_FORMAT, ")")
  }
  terr <- normaliser_territoires_reference(territoires)
  compte <- descripteur$territory_count
  if (length(compte) != 1L || is.na(compte) ||
      as.integer(compte) != nrow(terr)) {
    fail_reference_v2("territory_count incohérent : descripteur ",
                      paste(compte, collapse = ", "),
                      ", fichier ", nrow(terr), " territoires")
  }
  ensembles <- normaliser_ensembles_reference(descripteur$sets, terr)
  slugs <- vapply(ensembles, `[[`, "", "set_id")
  if (!setequal(slugs, REFERENCE_V2_SETS_REQUIS)) {
    fail_reference_v2("descripteur$sets : exactement les cinq Ensembles ",
                      "de cibles requis (",
                      paste(REFERENCE_V2_SETS_REQUIS, collapse = ", "),
                      ") ; reçu : ", paste(slugs, collapse = ", "))
  }
  # La forme canonique rendue — comme la version — ordonne les jeux par
  # slug canonique : l'ordre déclaré du descripteur n'est pas un fait.
  ensembles <- ensembles_canoniques_reference(ensembles)
  sources <- normaliser_sources_reference(descripteur$sources)
  ids_sources <- vapply(sources, `[[`, "", "source_id")
  ids_attendus <- ids_sources_reference_v2()
  if (anyDuplicated(ids_sources) || !setequal(ids_sources, ids_attendus)) {
    fail_reference_v2("descripteur$sources : exactement les neuf sources ",
                      "attendues (", paste(ids_attendus, collapse = ", "),
                      ") ; reçu : ", paste(ids_sources, collapse = ", "))
  }
  version <- version_canonique_reference(terr, ensembles)
  fournie <- descripteur$reference_version
  if (length(fournie) != 1L || is.na(fournie) ||
      !grepl("^[0-9a-f]{64}$", as.character(fournie))) {
    fail_reference_v2("reference_version invalide (SHA-256 hex attendu)")
  }
  if (!identical(as.character(fournie), version)) {
    fail_reference_v2("reference_version incohérente : descripteur ",
                      as.character(fournie), ", recalculée ", version)
  }
  list(
    territoires = terr,
    descripteur = list(
      format_version = REFERENCE_V2_FORMAT,
      reference_version = version,
      territory_count = as.integer(nrow(terr)),
      sets = ensembles,
      sources = sources
    )
  )
}

# `valider_reference_v2(reference)` : LA validation publique (une seule
# implémentation, derrière `normaliser_reference_v2()`). Entrée : liste
# list(territoires, descripteur) — le descripteur DOIT porter sa
# reference_version (format relu d'un fichier, ou forme produite par
# l'adaptateur) ; elle est recalculée et comparée. Retour : la forme
# canonique normalisée.
valider_reference_v2 <- function(reference) {
  if (!is.list(reference) || is.data.frame(reference) ||
      !all(c("territoires", "descripteur") %in% names(reference))) {
    fail_reference_v2("forme attendue : list(territoires, descripteur)")
  }
  inconnus <- setdiff(names(reference), c("territoires", "descripteur"))
  if (length(inconnus)) {
    fail_reference_v2("champ(s) inconnu(s) dans la forme : ",
                      paste(inconnus, collapse = ", "))
  }
  normaliser_reference_v2(reference$territoires, reference$descripteur)
}

# --- Les neuf sources de provenance -------------------------------------------
# Dérivées des constantes existantes, jamais recomputées ni inventées :
# les manifestes (epci INSEE, grille de densité, liste littorale DREAL, les
# quatre appartenances #1397) fournissent id/vintage/dates/licence ; le
# snapshot Geo-API donne
# sa date de récupération ; l'épingle de population communale donne son
# année par son nom de fichier épinglé. Attribution : aucune constante ne
# la déclare pour ces sources — NA honnête. L'épingle de population n'a ni
# date ni licence déclarées dans le code : champs null (la Forme commune
# admet une observation_date absente, #1356 Q3).

entree_source_manifest <- function(manifest, id) {
  lignes <- manifest[manifest$id == id, , drop = FALSE]
  if (nrow(lignes) != 1L) {
    fail_reference_v2("source « ", id, " » introuvable ou ambiguë dans ",
                      "son manifeste épinglé")
  }
  ligne <- lignes[1L, , drop = FALSE]
  list(source_id = ligne$id, vintage_id = ligne$vintage,
       observation_date = date_seule_reference(ligne$date_reference),
       publication_date = date_seule_reference(ligne$date_publication),
       license = ligne$licence, attribution = NA_character_)
}

entree_source_epci_geo_api <- function() {
  chemin <- system.file("extdata", EPCI_GEO_API_FICHIER, package = "lusk")
  if (!nzchar(chemin) || !file.exists(chemin)) {
    chemin <- file.path("inst", "extdata", EPCI_GEO_API_FICHIER)
  }
  if (!file.exists(chemin)) {
    fail_reference_v2("snapshot Geo-API introuvable : ", chemin)
  }
  # Seule retrieved_at est lue ici (métadonnée de provenance) ; la
  # validation complète du snapshot (endpoint, labels, couverture) reste
  # celle de lire_noms_epci_geo_api() — aucun helper « métadonnées seules »
  # n'existe dans epci_geo_api.R, on l'appelle plutôt que de la dupliquer
  # (son résultat, les noms, n'est pas utilisé ici).
  invisible(lire_noms_epci_geo_api(chemin))
  snapshot <- jsonlite::fromJSON(chemin, simplifyVector = FALSE)
  recuperee <- snapshot$retrieved_at
  if (length(recuperee) != 1L || is.na(recuperee) ||
      !grepl("^\\d{4}-\\d{2}-\\d{2}$", as.character(recuperee))) {
    fail_reference_v2("snapshot Geo-API invalide : retrieved_at absent ",
                      "ou mal formé")
  }
  list(source_id = sub("\\.[^.]*$", "", EPCI_GEO_API_FICHIER),
       vintage_id = as.character(recuperee),
       observation_date = as.Date(as.character(recuperee)),
       publication_date = as.Date(NA_character_),
       license = NA_character_, attribution = NA_character_)
}

entree_source_population_pin <- function() {
  list(source_id = sub("\\.[^.]*$", "", POPULATION_COMMUNES_FICHIER),
       vintage_id = sub(".*_([0-9]{4})\\..*$", "\\1",
                        POPULATION_COMMUNES_FICHIER),
       observation_date = as.Date(NA_character_),
       publication_date = as.Date(NA_character_),
       license = NA_character_, attribution = NA_character_)
}

# LA liste des neuf source_id requis — définie une seule fois, partagée par
# l'adaptateur (qui construit ces neuf entrées) et le validateur (qui les
# exige exactement). Les ids dérivés le sont des constantes existantes (tiges
# de noms de fichiers épinglés, descripteur des appartenances #1397), jamais
# des littéraux répétés.
ids_sources_reference_v2 <- function() {
  c("epci", "classe_densite_communale", "classe_littorale_communale",
    sub("\\.[^.]*$", "", EPCI_GEO_API_FICHIER),
    sub("\\.[^.]*$", "", POPULATION_COMMUNES_FICHIER),
    vapply(ZONAGES_APPARTENANCE, `[[`, "", "id"))
}

sources_reference_v2 <- function() {
  c(list(
    entree_source_manifest(MANIFEST_DEMOGRAPHIE, "epci"),
    entree_source_manifest(MANIFEST_CLASSES_DENSITE,
                           "classe_densite_communale"),
    entree_source_manifest(MANIFEST_CLASSES_LITTORAL,
                           "classe_littorale_communale"),
    entree_source_epci_geo_api(),
    entree_source_population_pin()
  ), lapply(ZONAGES_APPARTENANCE, function(d) {
    entree_source_manifest(MANIFEST_APPARTENANCES, d$id)
  }))
}

# --- Adaptateur depuis la référence canonique du producteur -------------------

# `reference_v2_depuis_canonique(reference)` : l'adaptateur PUR depuis la
# sortie du producteur canonique (`reference_territoires()`, compute.R —
# colonnes territoire/type/nom/departement/epci, plus les classifications
# classe_densite_code et littoral_code quand elles sont appliquées).
# La forme de transition SANS colonnes de classification est refusée (R4) :
# une référence v2 sans densité/littoral/appartenances serait un
# appauvrissement silencieux.
# Les colonnes de libellés et le classement source littoral, si présents,
# sont ignorés (R2 — jamais portés). L'ordre est canonicalisé ici (blocs de
# type, puis id en collation C) et les positions assignées ; la pluralité
# départementale des EPCI et les classifications arrivent toutes calculées
# du producteur — l'adaptateur ne recalcule rien.
reference_v2_depuis_canonique <- function(reference) {
  if (!is.data.frame(reference)) {
    fail_reference_v2("référence canonique : tableau attendu (sortie de ",
                      "reference_territoires())")
  }
  requis <- c("territoire", "type", "nom", "departement", "epci",
              "classe_densite_code", "littoral_code",
              COLONNES_APPARTENANCES)
  manquants <- setdiff(requis, names(reference))
  if (length(manquants)) {
    fail_reference_v2("référence canonique sans classification(s) : ",
                      "colonne(s) absente(s) : ",
                      paste(manquants, collapse = ", "),
                      " — la forme de transition ne fait pas une ",
                      "référence v2 (R4)")
  }
  terr <- data.frame(
    territory_type = as.character(reference$type),
    territory_id = as.character(reference$territoire),
    name = as.character(reference$nom),
    department_id = as.character(reference$departement),
    epci_id = as.character(reference$epci),
    density_class_code = as.character(reference$classe_densite_code),
    littoral_code = as.character(reference$littoral_code),
    aav_id = as.character(reference$aav_id),
    aav_category_code = as.character(reference$aav_category_code),
    uu_id = as.character(reference$uu_id),
    uu_category_code = as.character(reference$uu_category_code),
    bv_id = as.character(reference$bv_id),
    bv_category_code = as.character(reference$bv_category_code),
    ze_id = as.character(reference$ze_id),
    stringsAsFactors = FALSE
  )
  rang <- match(terr$territory_type, REFERENCE_V2_TYPES)
  if (anyNA(rang)) {
    fail_reference_v2("type de territoire inconnu dans la référence ",
                      "canonique : ",
                      paste(unique(terr$territory_type[is.na(rang)]),
                            collapse = ", "))
  }
  o <- order(rang, terr$territory_id, method = "radix")
  terr <- terr[o, , drop = FALSE]
  terr <- data.frame(
    reference_position = seq.int(0L, nrow(terr) - 1L),
    terr[, REFERENCE_V2_COLONNES[-1], drop = FALSE],
    stringsAsFactors = FALSE
  )
  rownames(terr) <- NULL
  ensembles <- list(list(
    set_id = "tous_territoires",
    membres = terr$territory_id
  ))
  for (type in REFERENCE_V2_TYPES) {
    membres <- terr$territory_id[terr$territory_type == type]
    if (length(membres)) {
      ensembles <- c(ensembles, list(list(
        set_id = unname(REFERENCE_V2_SLUG_PAR_TYPE[[type]]),
        membres = membres
      )))
    }
  }
  # La version est requise et cohérente (validateur strict) : l'adaptateur
  # normalise les pièces, calcule la version par la fonction de production,
  # puis passe par le validateur complet — aucun chemin sans version. Les
  # cinq jeux dérivés ci-dessus sont ceux que le validateur exige
  # exactement : un type absent de l'entrée fait donc refuser la forme.
  terr_n <- normaliser_territoires_reference(terr)
  ensembles_n <- normaliser_ensembles_reference(ensembles, terr_n)
  descripteur <- list(
    format_version = REFERENCE_V2_FORMAT,
    reference_version = version_canonique_reference(terr_n, ensembles_n),
    territory_count = as.integer(nrow(terr_n)),
    sets = ensembles_n,
    sources = sources_reference_v2()
  )
  valider_reference_v2(list(territoires = terr_n, descripteur = descripteur))
}

# --- Descripteur JSON (fichier) -------------------------------------------------

descripteur_json_reference <- function(canon) {
  d <- canon$descripteur
  list(
    format_version = d$format_version,
    reference_version = d$reference_version,
    territory_count = d$territory_count,
    sets = lapply(d$sets, function(jeu) {
      list(set_id = jeu$set_id, members = I(jeu$membres))
    }),
    sources = lapply(d$sources, function(s) {
      list(source_id = s$source_id, vintage_id = s$vintage_id,
           observation_date = date_ou_na(s$observation_date),
           publication_date = date_ou_na(s$publication_date),
           license = if (is.na(s$license)) NA else s$license,
           attribution = if (is.na(s$attribution)) NA else s$attribution)
    })
  )
}

# --- Écrivain -------------------------------------------------------------------

# `ecrire_reference_v2(reference, repertoire)` : valide, écrit la paire
# Parquet + descripteur sous
# `<repertoire>/reference_territoires/<hash>.parquet[.descriptor.json]`
# (mêmes mécaniques que la Forme commune : staging dans le répertoire de
# destination, hash SHA-256 des deux fichiers, poses jamais-écraser via
# `ecrire_atomique()`, `courant.txt` mis à jour atomiquement). Le
# répertoire par défaut est celui de la Forme commune
# (`repertoire_formes_v2()`, publication_v2.R — une seule résolution).
# N'écrase ni ne supprime jamais un fichier posé. Retour : liste
# (chemin, descripteur_chemin, hash, reference_version, territoires,
# ensembles, forme).
ecrire_reference_v2 <- function(reference,
                                repertoire = repertoire_formes_v2()) {
  canon <- valider_reference_v2(reference)
  d <- canon$descripteur
  repertoire_res <- file.path(repertoire, REFERENCE_V2_REPERTOIRE_ID)
  dir.create(repertoire_res, recursive = TRUE, showWarnings = FALSE)
  staging <- tempfile(pattern = ".reference-territoires-",
                      fileext = ".parquet", tmpdir = repertoire_res)
  staging_json <- tempfile(pattern = ".reference-territoires-",
                           fileext = ".descriptor.json",
                           tmpdir = repertoire_res)
  on.exit(unlink(c(staging, staging_json)), add = TRUE)
  nanoparquet::write_parquet(canon$territoires, staging)
  json <- jsonlite::toJSON(descripteur_json_reference(canon),
                           auto_unbox = TRUE, na = "null", pretty = TRUE)
  writeLines(json, staging_json)
  hash <- sha256_fichier(c(staging, staging_json))
  final <- file.path(repertoire_res, paste0(hash, ".parquet"))
  final_json <- file.path(repertoire_res, paste0(hash, ".descriptor.json"))
  ecrire_atomique(function(tmp) file.copy(staging, tmp), final,
                  ecraser = FALSE)
  ecrire_atomique(function(tmp) file.copy(staging_json, tmp), final_json,
                  ecraser = FALSE)
  if (!identical(sha256_fichier(c(final, final_json)), hash)) {
    fail_reference_v2("fichier existant incohérent avec son hash : ",
                      final)
  }
  ecrire_atomique(function(tmp) writeLines(hash, tmp),
                  file.path(repertoire_res, "courant.txt"))
  comptes <- table(factor(canon$territoires$territory_type,
                          levels = REFERENCE_V2_TYPES))
  cat("reference ", substr(d$reference_version, 1, 12),
      " : ", nrow(canon$territoires), " territoires (communes=",
      comptes[["commune"]], ", epci=", comptes[["epci"]],
      ", departements=", comptes[["departement"]],
      ", region=", comptes[["region"]], "), ",
      length(d$sets), " ensembles\n", sep = "")
  list(chemin = final, descripteur_chemin = final_json, hash = hash,
       reference_version = d$reference_version,
       territoires = nrow(canon$territoires),
       ensembles = length(d$sets),
       forme = canon)
}

# --- Lecteur ----------------------------------------------------------------------

# Structure brute du descripteur relu : un champ inconnu (racine, jeu ou
# source) est refusé avant reconstruction plutôt qu'abandonné en silence —
# le lecteur ne doit jamais « perdre » un champ qu'il ne comprend pas. Les
# champs MANQUANTS sont l'affaire du validateur (même refus, un endroit).
verifier_structure_descripteur_reference <- function(desc) {
  champs <- c("format_version", "reference_version", "territory_count",
              "sets", "sources")
  inconnus <- setdiff(names(desc), champs)
  if (length(inconnus)) {
    fail_reference_v2("champ(s) inconnu(s) dans le descripteur relu : ",
                      paste(inconnus, collapse = ", "))
  }
  for (i in seq_along(desc$sets)) {
    inconnus <- setdiff(names(desc$sets[[i]]), c("set_id", "members"))
    if (length(inconnus)) {
      fail_reference_v2("sets[[", i,
                        "]] : champ(s) inconnu(s) dans le descripteur ",
                        "relu : ", paste(inconnus, collapse = ", "))
    }
  }
  champs_source <- c("source_id", "vintage_id", "observation_date",
                     "publication_date", "license", "attribution")
  for (i in seq_along(desc$sources)) {
    inconnus <- setdiff(names(desc$sources[[i]]), champs_source)
    if (length(inconnus)) {
      fail_reference_v2("sources[[", i,
                        "]] : champ(s) inconnu(s) dans le descripteur ",
                        "relu : ", paste(inconnus, collapse = ", "))
    }
  }
  invisible(TRUE)
}

# `lire_reference_v2(chemin)` : lit la paire Parquet + descripteur et rend
# la forme canonique validée (même validation que l'écrivain — une seule
# implémentation). Si le nom de fichier est un hash de contenu (64 hex),
# il est revérifié contre les octets relus : un fichier falsifié est
# refusé avant même la validation de contenu.
lire_reference_v2 <- function(chemin) {
  if (!file.exists(chemin)) {
    fail_reference_v2("Référence introuvable : ", chemin)
  }
  chemin_desc <- sub("\\.parquet$", ".descriptor.json", chemin)
  if (identical(chemin_desc, chemin)) {
    fail_reference_v2("le chemin doit finir par .parquet : ", chemin)
  }
  if (!file.exists(chemin_desc)) {
    fail_reference_v2("descripteur introuvable : ", chemin_desc)
  }
  souche <- sub("\\.parquet$", "", basename(chemin))
  if (grepl("^[0-9a-f]{64}$", souche)) {
    hash <- sha256_fichier(c(chemin, chemin_desc))
    if (!identical(souche, hash)) {
      fail_reference_v2("hash incohérent avec le nom de fichier : ",
                        souche, " ≠ ", hash)
    }
  }
  desc <- jsonlite::fromJSON(chemin_desc, simplifyVector = FALSE)
  verifier_structure_descripteur_reference(desc)
  brut <- nanoparquet::read_parquet(chemin)
  ensembles <- lapply(desc$sets, function(jeu) {
    list(set_id = jeu$set_id,
         membres = as.character(unlist(jeu$members)))
  })
  sources <- lapply(desc$sources, function(s) {
    list(source_id = s$source_id, vintage_id = s$vintage_id,
         observation_date = s$observation_date,
         publication_date = s$publication_date,
         license = s$license, attribution = s$attribution)
  })
  descripteur <- list(format_version = desc$format_version,
                      reference_version = desc$reference_version,
                      territory_count = desc$territory_count,
                      sets = ensembles, sources = sources)
  valider_reference_v2(list(territoires = as.data.frame(brut),
                            descripteur = descripteur))
}

# `lire_reference_v2_jeu(chemin, set_id)` : l'ordre des cibles d'un
# Ensemble de cibles et la version de référence, lus dans le fichier
# canonique publié (#1361 PR1) — l'input d'alignement des producteurs de
# ressources (`publish` refuse toute autre version ; les listes sont
# positionnelles, les identifiants vivent dans la référence). Le jeu par
# défaut est l'union `tous_territoires`. Un jeu absent du fichier est un
# refus bruyant : jamais un ordre deviné. Une seule lecture, derrière
# `lire_reference_v2()` — aucun second lecteur du fichier de référence.
lire_reference_v2_jeu <- function(chemin, set_id = "tous_territoires") {
  canon <- lire_reference_v2(chemin)
  jeux <- canon$descripteur$sets
  slugs <- vapply(jeux, `[[`, "", "set_id")
  i <- match(set_id, slugs)
  if (is.na(i)) {
    fail_reference_v2("Ensemble de cibles absent de la référence : « ",
                      set_id, " » (reçu : ",
                      paste(slugs, collapse = ", "), ")")
  }
  list(ordre_cibles = jeux[[i]]$membres,
       reference_version = canon$descripteur$reference_version)
}
