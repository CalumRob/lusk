# qualite_amenagements_cyclables -------------------------------------------------
# La porte de qualité + le repli du snapshot Geovelo « Aménagements cyclables »
# (issue #222, ticket #229) — la source du mode `b` de `reseaux`.
# L'incident du 01/08/2026 (un snapshot publié VIDE — FeatureCollection de
# 169 octets, corrigé 5 jours plus tard, signalé par la DDT Haute-Marne)
# impose la garde : un indicateur n'est JAMAIS publié depuis un snapshot frais
# sans contrôle de forme.
#   - verifier_qualite_amenagements : la porte à DEUX niveaux, des modes
#     d'échec distincts (France entière vs Bretagne) ;
#   - construire_amenagements_cyclables : l'orchestrateur — lit le parquet
#     frais (via le lecteur injecté), normalise, passe la porte. Succès : la
#     table normalisée est mise en cache comme `dernier_bon` (le .rds du
#     ticket, avec SA date de snapshot) et la table + le vintage frais sont
#     retournés. Échec : repli sur le `dernier_bon` du cache — la table + SON
#     vintage (la date du dernier bon, jamais celle du cassé, jamais
#     « aujourd'hui ») ; un échec SANS dernier bon en cache est une erreur
#     dure (le run ne publie jamais de la donnée inventée).

# SEUIL_LIGNES_AMENAGEMENTS ------------------------------------------------------
# Le seuil de la porte France entière : le fichier réel porte 412 681 lignes ;
# un seuil à 10 000 (deux ordres de grandeur sous la norme) attrape les
# snapshots vides ET les troncatures, sans jamais frôler la variance
# légitime.
SEUIL_LIGNES_AMENAGEMENTS <- 10000

# SEUIL_REGRESSION_COUVERTURE ---------------------------------------------------
# Le seuil du signal de régression du diagnostic de couverture (issue #233) :
# un département dont les LIGNES ou les KM tombent sous la MOITIÉ de son
# snapshot précédent est un signal pour l'humain — jamais un crash (à la
# différence de la porte de qualité, qui s'arrête sur la forme d'ensemble).
# Le seuil est volontairement éloigné de la variance légitime d'un mois à
# l'autre : une chute de plus de 50 % sur un département est un effondrement,
# pas un bruit.
SEUIL_REGRESSION_COUVERTURE <- 0.5

# diagnostic_couverture_amenagements --------------------------------------------
# Le diagnostic de couverture PAR DÉPARTEMENT (issue #233) : pour chaque
# département breton, les LIGNES et les KM du snapshot COURANT vs le PRÉCÉDENT
# (le dernier bon du cache) — le signal de régression DISTINCT de la porte de
# qualité. La porte vérifie la forme d'ENSEMBLE (France entière, Bretagne non
# vide) et s'arrête bruyamment ; le diagnostic, lui, regarde CHAQUE département
# — une chute nette (lignes ou km qui s'effondrent, un département qui
# disparaît) est un signal, jamais un crash. Le premier run (sans précédent)
# porte le courant et NA pour le précédent : un signal est impossible sans
# base. Les km sont mesurés en EPSG:2154 (la consigne du contrat — jamais en
# degrés), chaque segment compté une fois (géométrie unique, la convention du
# ratio de la figure). Déterministe : trié par département.
diagnostic_couverture_amenagements <- function(actuel, precedent = NULL) {
  verifier <- function(table, quoi) {
    if (!inherits(table, "sf") || !"code_com_d" %in% names(table)) {
      stop("Diagnostic de couverture — ", quoi, " doit être un sf portant ",
           "code_com_d.", call. = FALSE)
    }
  }
  verifier(actuel, "le snapshot actuel")

  resume <- function(table) {
    if (is.null(table)) return(NULL)
    verifier(table, "le snapshot précédent")
    tbl <- sf::st_drop_geometry(table)
    tbl$km <- as.numeric(sf::st_length(
      sf::st_transform(sf::st_geometry(table), 2154)
    )) / 1000
    tbl %>%
      dplyr::mutate(departement = substr(code_com_d, 1, 2)) %>%
      dplyr::group_by(departement) %>%
      dplyr::summarise(lignes = dplyr::n(), km = sum(km), .groups = "drop")
  }

  sur_quatre_departements <- function(mesures) {
    if (is.null(mesures)) {
      tibble::tibble(departement = DEPT_BRETAGNE,
                     lignes = NA_integer_, km = NA_real_)
    } else {
      # un département ABSENT d'un snapshot porte 0 (jamais une ligne
      # manquante, jamais un NA) : disparaître du courant EST un signal
      tibble::tibble(departement = DEPT_BRETAGNE) %>%
        dplyr::left_join(mesures, by = "departement") %>%
        dplyr::mutate(lignes = dplyr::coalesce(lignes, 0L),
                      km = dplyr::coalesce(km, 0))
    }
  }

  dplyr::left_join(
    sur_quatre_departements(resume(actuel)) %>%
      dplyr::rename(lignes_actuel = lignes, km_actuel = km),
    sur_quatre_departements(resume(precedent)) %>%
      dplyr::rename(lignes_precedent = lignes, km_precedent = km),
    by = "departement"
  ) %>%
    dplyr::mutate(
      regression = lignes_actuel < SEUIL_REGRESSION_COUVERTURE * lignes_precedent |
        km_actuel < SEUIL_REGRESSION_COUVERTURE * km_precedent
    ) %>%
    dplyr::arrange(departement)
}

# verifier_qualite_amenagements ---------------------------------------------------
# La porte de qualité du snapshot : DEUX niveaux, des échecs distincts.
#   1. France entière : nrow > SEUIL_LIGNES_AMENAGEMENTS et les colonnes
#      requises (ame_d, ame_g, code_com_d, code_com_g) présentes — attrape le
#      snapshot vide (le 169 octets) ET le parquet à schéma géométrie-seule
#      (le 01/08 : 0 ligne, que geometry) ;
#   2. Bretagne : après le filtre code_com_d ∈ 22/29/35/56, nrow > 0 — attrape
#      un filtre cassé ou un snapshot cassé seulement en Bretagne.
# Retourne TRUE ; tout échec s'arrête bruyamment en nommant le niveau fautif.
verifier_qualite_amenagements <- function(brut) {
  requises <- c("ame_d", "ame_g", "code_com_d", "code_com_g")
  manquantes <- setdiff(requises, names(brut))
  if (length(manquantes) > 0) {
    stop("Porte de qualité Aménagements cyclables — colonne(s) requise(s) ",
         "manquante(s) : ", paste(manquantes, collapse = ", "),
         " (le parquet à schéma géométrie-seule du 01/08/2026).",
         call. = FALSE)
  }
  if (nrow(brut) < SEUIL_LIGNES_AMENAGEMENTS) {
    stop("Porte de qualité Aménagements cyclables — snapshot France entière ",
         "sous le seuil (", nrow(brut), " < ", SEUIL_LIGNES_AMENAGEMENTS,
         " lignes — le FeatureCollection vide du 01/08/2026).", call. = FALSE)
  }
  bretagne <- sum(grepl("^(22|29|35|56)", as.character(brut$code_com_d)))
  if (bretagne == 0) {
    stop("Porte de qualité Aménagements cyclables — aucune ligne bretonne ",
         "après le filtre (filtre cassé ou snapshot cassé seulement en ",
         "Bretagne).", call. = FALSE)
  }
  invisible(TRUE)
}

# construire_amenagements_cyclables -------------------------------------------------
# L'orchestrateur du snapshot : lit le parquet frais (lecteur injecté — la
# convention du pipeline, jamais le réseau dans la boucle), passe la porte de
# qualité sur le BRUT (le snapshot entier — un snapshot vide ou tronqué est
# un fait de la SOURCE, pas une corruption du normaliseur), puis normalise
# (avec la table de passage COG, #227 — les gardes du normaliseur attrapent
# les corruptions APRÈS le filtre).
#   - Succès : la table normalisée est mise en cache comme `dernier_bon` —
#     une liste {vintage, table} écrite en .rds sous `sortie` — et la liste
#     {vintage, table} fraîche est retournée. Le dernier bon est REMPLACÉ à
#     chaque succès (le plus récent bon). Depuis l'issue #233, la liste porte
#     aussi `couverture` : le diagnostic par département (lignes/km) du
#     snapshot frais vs le PRÉCÉDENT dernier bon — le signal de régression
#     distinct de la porte, la matière du rapport de run.
#   - Échec de la porte : repli sur le `dernier_bon` du cache — la liste
#     {vintage, table} du dernier bon est retournée avec SON vintage (la date
#     du dernier bon, jamais celle du cassé, jamais « aujourd'hui »), et le
#     diagnostic compare le publié à lui-même (la couverture publiée ne bouge
#     pas — aucun signal). Un échec SANS dernier bon en cache est une erreur
#     dure.
# `vintage` est la date du snapshot déclarée par le manifeste (le pin) ; le
# repli retourne le vintage du cache, le run report enregistre échec + repli.
construire_amenagements_cyclables <- function(chemin_parquet,
                                              sortie,
                                              vintage,
                                              mappe,
                                              lire = lire_amenagements_cyclables) {
  frais <- lire(chemin_parquet)

  ok <- tryCatch({
    verifier_qualite_amenagements(frais)
    TRUE
  }, error = function(e) FALSE)

  if (!ok) {
    # l'échec : repli sur le dernier bon, avec SON vintage
    if (!file.exists(sortie)) {
      stop("Aménagements cyclables — le snapshot frais a échoué la porte de ",
           "qualité ET aucun dernier bon n'est en cache : le run s'arrête, ",
           "jamais de donnée publiée depuis un snapshot cassé.",
           call. = FALSE)
    }
    precedent <- readRDS(sortie)
    return(list(
      vintage = precedent$vintage,
      table = precedent$table,
      couverture = diagnostic_couverture_amenagements(precedent$table,
                                                      precedent$table)
    ))
  }

  # le succès : normalise, diagnostique vs le précédent, met en cache,
  # retourne la table + le vintage frais + le diagnostic de couverture
  table <- normaliser_amenagements_cyclables(frais, mappe)
  precedent <- if (file.exists(sortie)) readRDS(sortie) else NULL
  couverture <- diagnostic_couverture_amenagements(
    table, if (is.null(precedent)) NULL else precedent$table
  )
  readr::write_rds(list(vintage = vintage, table = table), sortie)
  list(vintage = vintage, table = table, couverture = couverture)
}

# lire_amenagements_cyclables ----------------------------------------------------
# Le lecteur du jeu Geovelo « Aménagements cyclables » (issue #222, ticket
# #229) : le snapshot parquet mensuel du cache, via nanoparquet — les 28
# colonnes du fichier (la forme vérifiée : id_local, id_osm, code_com_d/g,
# ame_d/g, sens_d/g, …, geometry). La colonne geometry est un blob WKB (la
# lecture nanoparquet — vérifiée sur le fichier réel : 412 681 lignes, blob de
# 361 octets pour la première ligne) : elle est décodée en sfc et le CRS
# EPSG:4326 est estampillé depuis les MÉTADONNÉES du fichier (le WKB ne porte
# pas le CRS — vérifié sur le fichier réel, research note §2b). Non testé dans
# la boucle (la convention du pipeline — comme lire_lignes_osm).
lire_amenagements_cyclables <- function(chemin) {
  brut <- nanoparquet::read_parquet(chemin)
  geoms <- sf::st_as_sfc(brut$geometry)
  sf::st_crs(geoms) <- 4326
  brut$geometry <- NULL
  sf::st_sf(brut, geometry = geoms)
}

# normaliser_amenagements_cyclables -----------------------------------------------
# La normalisation PURE du snapshot Geovelo : le sf brut vers la table de
# calcul du mode `b` de `reseaux` (issue #222, ticket #229) :
#   1. les colonnes REQUISES (ame_d, ame_g, code_com_d, code_com_g, geometry)
#      — une colonne manquante nomme le champ fautif ; un fichier vide est une
#      corruption (le snapshot cassé du 01/08/2026 était un FeatureCollection
#      vide) ;
#   2. le filtre Bretagne : code_com_d ∈ 22/29/35/56, UN côté (ADR-0016) — les
#      segments dont un côté est breton appartiennent au réseau breton ;
#   3. le mapping COG 2022 → 2025 via passage_cog (le jeu joint sur des codes
#      COG 2022, le squelette de l'app est au COG 2025) — un code non mappé
#      (absent des deux côtés de la table de passage) est une erreur dure,
#      jamais une NA silencieuse. `mappe` est la table de passage (la sortie
#      de construire_passage_cog, #227) — fournie par l'orchestrateur qui la
#      lit depuis le fichier INSEE du cache.
# Sortie : la table de calcul sf, bretonne, aux clés COG 2025, triée par
# id_local — déterministe.
normaliser_amenagements_cyclables <- function(brut, mappe) {
  requises <- c("ame_d", "ame_g", "code_com_d", "code_com_g", "geometry")
  manquantes <- setdiff(requises, names(brut))
  if (length(manquantes) > 0) {
    stop("Aménagements cyclables corrompus — colonne(s) requise(s) manquante(s) : ",
         paste(manquantes, collapse = ", "), ".", call. = FALSE)
  }
  if (nrow(brut) == 0) {
    stop("Aménagements cyclables corrompus — le snapshot ne porte aucune ligne.",
         call. = FALSE)
  }

  bretagne <- brut[grepl("^(22|29|35|56)", as.character(brut$code_com_d)), ]

  # le mapping COG 2022 → 2025 (passage_cog, #227) — STRICT pour les codes
  # bretons (un code breton non mappé = une corruption de la donnée, jamais une
  # NA silencieuse), LENIENT pour l'autre côté : le côté non-breton (ex. 44006 —
  # un segment de frontière 22/44, vérifié : 1 ligne sur le fichier réel) n'est
  # jamais une clé de territoire, il ne sert qu'à la règle d'attribution par le
  # côté porteur (ADR-0016) — il traverse tel quel. Le côté breton est toujours
  # présent (le filtre), c'est lui qui porte la clé.
  bretagne$code_com_d <- passage_cog(bretagne$code_com_d, mappe)
  bretagne$code_com_g <- passage_cog_lenient(bretagne$code_com_g, mappe)

  # dplyr::arrange sur un sf dégrade la classe (retourne un tbl_df) — le sf
  # est restauré après le tri, CRS conservé (le WKB est estampillé 4326 par le
  # lecteur)
  trie <- bretagne %>%
    dplyr::arrange(id_local)
  sf::st_sf(trie)
}
