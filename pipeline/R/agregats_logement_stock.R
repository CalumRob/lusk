# theme_habitat ---------------------------------------------------------------
# Le module du thème Habitat (issue #17) : tout ce qui DIFFÈRE d'un thème à
# l'autre vit ici ; le graphe le consomme via l'entrée `habitat` du registre
# des agrégats (ressources_registre.R, #1424 S6) sans jamais nommer le thème.
# Habitat brise le confort du traceur de balle : trois sources (INSEE RP
# Logements, Etalab DVF, ADEME DPE), des données PONCTUELLES (transactions,
# DPE) qui s'agrègent par territoire au lieu de se sommer, et la suppression
# statistique (n < 10 / n < 30) — portée par le Statut de Cellule des
# ressources v2 (ressources_habitat.R), plus par un payload.
#
# #1361 PR3 : ce module ne porte plus que les pièces du graphe et de la
# couche intermédiaire — le builder de vintages (calcul réel DPE, conservé),
# la construction des données, la construction de la table des territoires
# (l'intermédiaire partagé `agregats_habitat` : squelette + colonnes
# d'agrégation du thème, poids bruts et médianes non supprimées) — aucun
# target payload v1 n'en sort plus.
# Les définitions de ressources v2 vivent dans ressources_habitat.R ; les
# anciens constructeurs d'indicateurs v1 (parts publiées, scalaires, rangs,
# directions, validations, Histoires) sont supprimés avec le payload.

# (Issue #1424 S7 P0 : la concaténation MANIFEST_HABITAT est supprimée — les
# fragments RP logements / DVF / DPE / EPCI vivent dans leurs fichiers de
# famille (sources_rp_logement.R, dvf.R, dpe.R, sources_epci.R) et le registre
# des sources les assemble ; ce module ne déclare plus aucun manifeste.)

# La construction des données du thème ----------------------------------------
# L'acte « trouver la donnée » : assemble les trois tables processées (RP
# Logements, DVF, DPE) + la base des EPCI (extrait ici — le manifeste du thème
# la porte, le builder RP la lit dans data/extracted) dans la forme brute
# du thème : UNE LISTE nommée (communes / transactions / dpe) que
# construire_territoires_habitat() consomme. Idempotent par construction,
# comme les builders des sources.
construire_donnees_habitat <- function(cache = "data/raw") {
  extrait <- dossier_extrait_cache(cache)
  if (!dir.exists(extrait)) dir.create(extrait, recursive = TRUE)

  # la base des EPCI est partagée entre les thèmes : le manifeste du thème la
  # télécharge, on l'extrait ici (idempotent) pour le builder RP qui la lit
  zip_epci <- sources_pour("epci")$fichier[[1L]]
  suppressWarnings(
    utils::unzip(file.path(cache, zip_epci), exdir = extrait, overwrite = FALSE)
  )

  list(
    communes = construire_donnees_brut_rp(cache = cache),
    transactions = construire_transactions_dvf(cache = cache),
    dpe = construire_dpe_processe(cache = cache)
  )
}

# La construction de la table des territoires du thème ------------------------
# Le squelette partagé (squelette_territoires, compute.R) fournit les codes,
# les vrais noms, la hiérarchie et la règle de pluralité départementale ; le
# thème ajoute SES colonnes d'agrégation :
#   - les colonnes de stock RP, sommées par niveau de territoire (le pattern
#     Démographie — les comptes de logements se somment) ;
#   - les colonnes ISSUES DES POINTS (DVF, DPE) : chaque transaction / DPE est
#     étendue à TOUS ses territoires (commune + EPCI + département + région),
#     puis les médianes prix/m² brutes, les poids A–G bruts et les n sont calculés PAR
#     TERRITOIRE — les indicateurs d'échantillon ne passent jamais par la table
#     agrégée des communes.

# COLONNES_HABITAT_RP ---------------------------------------------------------
# Les colonnes de mesure du stock RP, sommées par niveau de territoire.
COLONNES_HABITAT_RP <- c(
  "logements", "logements_principales", "logements_secondaires",
  "logements_vacants",
  "statut_proprietaire", "statut_hlm", "statut_locataire_prive",
  "statut_loge_gratuit",
  "bati_lt1919", "bati_1919_1945", "bati_1946_1970",
  "bati_1971_1990", "bati_1991_2005", "bati_2006_plus",
  "type_maison", "type_appartement"
)

# agreger_territoires_habitat : la part du thème côté stock — les comptes RP,
# agrégés par niveau de territoire (même structure que Démographie), rejoints
# sur le squelette partagé par code.
agreger_territoires_habitat <- function(communes, squelette) {
  base <- communes %>%
    dplyr::mutate(dplyr::across(c(departement, epci), as.character))

  mesures <- dplyr::bind_rows(
    base[c("code", COLONNES_HABITAT_RP)],
    base %>%
      dplyr::group_by(epci) %>%
      dplyr::summarise(
        dplyr::across(dplyr::all_of(COLONNES_HABITAT_RP), sum),
        .groups = "drop"
      ) %>%
      dplyr::rename(code = epci),
    base %>%
      dplyr::group_by(departement) %>%
      dplyr::summarise(
        dplyr::across(dplyr::all_of(COLONNES_HABITAT_RP), sum),
        .groups = "drop"
      ) %>%
      dplyr::rename(code = departement),
    base %>%
      dplyr::summarise(
        dplyr::across(dplyr::all_of(COLONNES_HABITAT_RP), sum),
        .groups = "drop"
      ) %>%
      dplyr::mutate(code = "53")
  )

  dplyr::left_join(squelette, mesures, by = "code")
}

# construire_agregats_logement_stock -------------------------------------------
# Une ligne par territoire du squelette canonique fourni + les colonnes du
# stock RP sommées par niveau (issue #1424 S7 P2 : le bloc stock de l'ancien
# bundle habitat, `agreger_territoires_habitat` ci-dessus — renommé et câblé
# en C dans ce même fichier). La cible `agregats_logement_stock` (entrée
# `logement_stock` de registre_agregats(), ressources_registre.R) lit ce
# symbole ; les définitions de ressources v2 vivent dans
# ressources_logement_stock.R.
construire_agregats_logement_stock <- function(communes, squelette) {
  agreger_territoires_habitat(communes, squelette)
}

# construire_territoires_habitat ---------------------------------------------
# Une ligne par territoire (communes + agrégats EPCI / département / région),
# mêmes colonnes partout : le squelette partagé + les colonnes d'agrégation du
# thème (stock RP sommé + points DVF/DPE agrégés par territoire). Une fois que
# chaque territoire est une ligne d'une seule table, les définitions de
# ressources v2 (ressources_habitat.R) en tranchent les Cellules uniformément.
construire_territoires_habitat <- function(donnees, squelette) {
  communes <- donnees$communes
  # Issue #1424 S4 (Q5 option A) : le squelette est le squelette
  # CANONIQUE partagé (cible `squelette_canonique`, pluralité par la
  # population épinglée de la référence) — plus de dérivation depuis
  # les communes RP au poids « logements ». Les mesures du thème sont
  # jointes dessus par code (couverture du producteur inchangée).

  agreger_territoires_habitat(communes, squelette) %>%
    dplyr::left_join(
      agreger_dvf_par_territoire(donnees$transactions, communes),
      by = "code"
    ) %>%
    dplyr::left_join(
      agreger_dpe_par_territoire(donnees$dpe, communes),
      by = "code"
    )
}

# Le builder de vintages du thème ---------------------------------------------
# Les vintages se projettent depuis le manifeste (vintages_depuis_manifest,
# vintage.R). Les sources DPE sont une base ROULANTE : leur vintage est la date
# du pull — lue sur le cache (.rds écrit au pull). Sans pull (premier run,
# fixtures), l'horloge de publication devient celle du RUN (#408 : la règle des
# deux horloges interdit de publier une ligne sans AUCUNE date — l'app
# refuserait au chargement ce que le pipeline aurait écrit ; la fraîcheur
# déclarée reste celle du jour où CE run est construit, jamais une date de
# source inventée ; la référence reste NA, la sémantique roulante d'ADR-0009).
vintages_habitat <- function(cache = "data/raw") {
  # Issue #1114 : le cache atteint la projection — les sidecars écrits par le
  # pull DPE portent la vintage DÉRIVÉE (base `telechargement`). On ne recolle
  # plus le mtime du .rds dans `version` : la date complète reste dans
  # `date_publication`, la version suit le format dérivé YYYY-MM.
  manifest <- sources_pour(registre_agregats()[["habitat"]]$sources)
  v <- vintages_depuis_manifest(manifest, cache = cache)
  dpe_ids <- manifest$id[manifest$type == "api"]
  for (id in dpe_ids) {
    version <- v$version[v$id == id]
    # Sans attestation (aucun run — premier build, fixtures), le manifeste DPE
    # ne déclare pas de vintage (NA) : l'horloge du pull reste le mtime du .rds,
    # à défaut celle du run (#408 — jamais une ligne sans aucune date).
    if (!is.na(version) && nzchar(version)) next
    chemin <- file.path(cache, manifest$fichier[manifest$id == id])
    date_pull <- if (file.exists(chemin)) {
      as.Date(file.info(chemin)$mtime)
    } else {
      Sys.Date()
    }
    v$version[v$id == id] <- format(date_pull, "%Y-%m")
    v$date_publication[v$id == id] <- as.character(date_pull)
  }
  v
}

# (Issue #1424 S6 : le descripteur Habitat est mort avec les
# autres — les pièces du graphe Habitat (manifeste, vintages, brut,
# agrégateur) sont déclarées par l'entrée `habitat` de registre_agregats()
# (ressources_registre.R) et câblées par grappe_couche1 / grappe_formes.)
