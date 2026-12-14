# consoenaf ---------------------------------------------------------------------
# Le module source CONSOENAF (issue #1424 S7 P5 — ex-theme_milieux.R scindé
# par contenu) : la lecture du CSV Cerema CONSOENAF, le reshape m² -> ha
# (l'anomalie d'unité du dictionnaire, ADR-0014), la sélection des annuels
# de la fenêtre du bracket, et le brut `brut_enaf` — la table des
# communes de la base EPCI avec les consommations Cerema jointes À GAUCHE
# (le drapeau de couverture `consoenaf_couvert`, #1362 décision A).
# Le fragment de source vit dans sources_consoenaf.R ; l'agrégat qui somme
# ces consommations (avec la fenêtre du bracket) vit dans agregats_enaf.R ;
# les ressources v2 dans ressources_enaf.R.
# TRAJECTOIRE ZAN (#173) : la formule annualise les fenêtres natives avant
# le rapport — naf11art21 couvre la décennie de référence 2011-2021 (10 ans)
# et naf21art25 couvre 2021-2025 (4 ans : naf{AA}art{BB} = BB−AA tranches
# annuelles, 1er janvier 2021 -> 1er janvier 2025) — le rapport des rythmes
# (÷ 10 contre ÷ 4) se lit dans les colonnes du brut, jamais en dur.

# lire_consoenaf ---------------------------------------------------------------
# Le lecteur du CSV CONSOENAF (conso_com.csv) : tout est lu en chaînes — les
# codes (idcom, iddep, epci25) ne sont jamais des nombres (le 0 de tête des
# codes < 10000), les champs texte du fichier (scot, libdens_aav, littoral,
# abc...) portent des valeurs non numériques (« NC », « out »). La conversion
# des champs de consommation en double se fait au reshape, pas à la lecture.
lire_consoenaf <- function(chemin) {
  readr::read_csv(
    chemin,
    col_types = readr::cols(.default = readr::col_character()),
    show_col_types = FALSE, progress = FALSE
  )
}

# conso_en_m2 -----------------------------------------------------------------
# Le motif des colonnes de consommation diffusées en m² (l'anomalie d'unité,
# ADR-0014) : les annuels naf{AA}art{AA+1} / art{AA}{dest}{AA+1} et les totaux
# de période naf{AA}art{BB} / art{AA}{dest}{BB} (AA, BB = les deux chiffres de
# l'année — 11..25). Les DÉCORS du fichier sont exclus, jamais convertis :
#   - artpop{AA}{BB} / mepart{AA}{BB} / menhab{AA}{BB} : des ratios déjà en
#     ha/hab ou en ha-1 — leur nom commence par « art »/« me » mais ce ne sont
#     pas des consommations en m² ;
#   - artcom1125 : la part de surface communale consommée (un %) ;
#   - surfcom2025 : la surface de la commune (en m² — une mesure du référentiel,
#     jamais divisée) ;
#   - pop*/men*/emp* : les populations/ménages/emplois RP embarqués (jamais
#     convertis — la règle de source de population d'ADR-0014).
conso_en_m2 <- function(noms) {
  noms[grepl("^(naf|art)[0-9]{2}(art|hab|act|mix|rou|fer|inc)[0-9]{2}$", noms)]
}

# conso_annuelles_fenetre ------------------------------------------------------
# La part du thème côté terre (la règle des deux horloges, #174) : les
# colonnes ANNUELES CONSOENAF dont l'année tombe dans la fenêtre
# [millesime_debut, millesime_fin). Chaque annuel naf{AA}art{AA+1} couvre
# l'ANNÉE {AA} — du 1er janvier {AA} au 1er janvier {AA+1} — et les millésimes
# RP étant des dates au 1er janvier, la fenêtre de terre re-somme la MÊME
# période que la fenêtre de population. Seuls les TOTAUX naf{AA}art{AA+1} sont
# sommés — JAMAIS les colonnes de décomposition art{AA}{dest}{AA+1} (hab, act,
# inc, mix, fer, rou) que le fichier Cerema distribue à côté de chaque total :
# elles somment EXACTEMENT au total, les sommer en plus DOUBLERAIT la
# consommation (le bug #221). Les TOTAUX de période (naf11art25, naf11art21,
# naf21art25...) ne sont JAMAIS sommés : seul est annuel un champ dont la
# deuxième paire d'années suit la première (AA+1 == AA + 1). La fenêtre arrive
# du lecteur de la série historique — jamais une liste d'années codée en dur.
conso_annuelles_fenetre <- function(noms, millesime_debut, millesime_fin) {
  m <- regmatches(noms, regexec(
    "^naf([0-9]{2})art([0-9]{2})$", noms
  ))
  annees <- vapply(m, function(mm) if (length(mm) > 0) mm[[2]] else NA_character_,
                   character(1))
  fins <- vapply(m, function(mm) if (length(mm) > 0) mm[[3]] else NA_character_,
                 character(1))
  annee <- as.integer(annees) + 2000
  fin <- as.integer(fins) + 2000
  noms[!is.na(annee) & fin == annee + 1 &
         annee >= millesime_debut & annee < millesime_fin]
}

# normaliser_consoenaf ----------------------------------------------------------
# LE reshape CONSOENAF : renomme l'identité (idcom -> code, idcomtxt -> nom,
# iddep -> departement, epci25 -> epci, epci25txt -> nom_epci), convertit les
# champs de consommation de m² en hectares (÷ 10 000 — le fichier distribue des
# m², le dictionnaire dit hectares ; la conversion est testée, jamais
# silencieusement trustée) et filtre la Bretagne (22/29/35/56). Une valeur de
# consommation vide reste NA — jamais un 0 inventé. Les décors (ratios, parts,
# surfaces, populations embarquées) passent intacts.
normaliser_consoenaf <- function(table_conso) {
  m2 <- conso_en_m2(names(table_conso))
  table_conso %>%
    dplyr::rename(
      code = idcom, nom = idcomtxt, departement = iddep,
      epci = epci25, nom_epci = epci25txt
    ) %>%
    dplyr::mutate(dplyr::across(dplyr::all_of(m2), ~ as.double(.x) / 10000)) %>%
    filter_bretagne()
}

# construire_brut_consoenaf -----------------------------------------------------
# L'acte « trouver la donnée » CONSOENAF (issue #1424 S7 P5 — le tiers
# consommation de l'ancien construire_donnees_milieux, extrait verbatim) :
# lit le CSV CONSOENAF dans le cache, le reshape (m² -> ha + Bretagne), puis
# JOINT les seules colonnes Cerema sur la base des EPCI partagée (lire_epci —
# l'identité vient du référentiel partagé, jamais des champs embarqués du
# fichier : les noms réels LIBGEO/LIBEPCI et l'appartenance EPCI/département).
# La table PART DE LA BASE DES EPCI (les 1 202 communes bretonnes — le
# référentiel) : Cerema est joint À GAUCHE (#1362, preuve données réelles).
# Le fichier Cerema ne couvre pas toutes les communes de la base (Île-de-Sein
# 29083, sans EPCI, et Île-Molène 29084 sur le run réel) : une commune hors
# couverture garde donc sa ligne — identité — avec des colonnes de
# consommation NA *parce que la source ne la couvre pas*, et
# `consoenaf_couvert` FALSE (la présence au fichier, jamais la présence
# d'une valeur : une commune présente à cellules vides est couverte,
# inconnue — TRUE). Une commune de Cerema hors base tombe à la jointure
# gauche, comme avant à l'interne.
# Les seules colonnes Cerema portées : la surface communale surfcom2025
# (m², portée telle quelle, jamais convertie — le décor ADR-0014, le
# dénominateur de `part_surface_consoenaf`) et les consommations converties.
# La consommation de la FENÊTRE du bracket n'est PAS calculée ici : elle se
# dérive dans l'agrégat (agregats_enaf.R) depuis les annuels de ce brut et
# les millésimes du brut population du bracket — la dépendance est tracée
# au graphe (entrée `bracket` de l'agrégat), jamais une relecture cachée.
# Persiste la table des communes sous data/processed/milieux/ (idempotent,
# comme les builders des sources) et la retourne.
construire_brut_consoenaf <- function(cache = "data/raw",
                                     sortie = "data/processed/milieux/consoenaf_communes.rds") {
  extrait <- dossier_extrait_cache(cache)
  if (!dir.exists(extrait)) dir.create(extrait, recursive = TRUE)

  # la base des EPCI est partagée entre les thèmes : le manifeste du thème la
  # télécharge, on l'extrait ici (idempotent) pour lire l'identité des communes
  zip_epci <- MANIFEST_EPCI$fichier[[1L]]
  suppressWarnings(
    utils::unzip(file.path(cache, zip_epci), exdir = extrait, overwrite = FALSE)
  )

  conso <- normaliser_consoenaf(
    lire_consoenaf(file.path(cache, "conso-com.csv"))
  )
  base_epci <- lire_epci(file.path(extrait, "EPCI_au_01-01-2025.xlsx"))

  colonnes_conso <- conso_en_m2(names(conso))
  # Les seules colonnes Cerema de la table (l'identité vient de la base,
  # jamais des champs embarqués du fichier) : la surface communale
  # (surfcom2025, porté tel quel) + les consommations converties.
  # Jointes à gauche sur la base : une commune absente du fichier garde NA
  # partout ici — jamais un 0 inventé.
  conso_cerema <- conso %>%
    dplyr::transmute(
      code = code,
      surfcom2025 = as.double(surfcom2025),
      dplyr::across(dplyr::all_of(colonnes_conso), ~ .x)
    )

  communes <- base_epci %>%
    dplyr::transmute(
      code = CODGEO,
      nom = LIBGEO,
      departement = DEP,
      epci = EPCI,
      nom_epci = LIBEPCI,
      # la couverture de la source Cerema (#1362) : TRUE ssi la commune est
      # PRÉSENTE au fichier (après le filtre Bretagne du reshape) — la
      # distinction « hors couverture » / « inconnue dans la source » que
      # l'agrégation consomme (agreger_territoires_enaf, agregats_enaf.R).
      consoenaf_couvert = CODGEO %in% conso$code
    ) %>%
    dplyr::left_join(conso_cerema, by = "code") %>%
    dplyr::transmute(
      code = code,
      nom = nom,
      departement = departement,
      epci = epci,
      nom_epci = nom_epci,
      consoenaf_couvert = consoenaf_couvert,
      # la surface communale : le champ surfcom2025 du fichier, une MESURE du
      # référentiel en m² — portée telle quelle, jamais convertie (le décor,
      # ADR-0014) ; elle s'agrège avec les consommations (le dénominateur
      # de la part de surface v2, #172/#1362).
      surfcom2025 = surfcom2025,
      dplyr::across(dplyr::all_of(colonnes_conso), ~ .x)
    )

  if (!dir.exists(dirname(sortie))) dir.create(dirname(sortie), recursive = TRUE)
  readr::write_rds(communes, sortie)
  communes
}
