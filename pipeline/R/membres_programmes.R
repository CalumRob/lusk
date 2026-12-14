# membres_programmes ------------------------------------------------------------
# Les adhésions aux programmes (ACV/PVD/CRTE/TI/ORT) : LE calcul des lignes
# d'adhésion (construire_membres_programmes, ADR-0013), l'unique prédicat
# « convention signée » (codes_ort_signees), les estampilles vintage, la
# validation forte du payload et les constantes sigle -> colonne/source —
# pièces partagées par l'agrégat des adhésions
# (agregats_membres_programmes.R, #1424 S7 P4) et, pour le prédicat et les
# constantes, par les builders de ressources des adhésions
# (ressources_membres_programmes.R). Les lecteurs des cinq sources ANCT vivent
# dans lire_programmes_anct.R ; aucun calcul de subventions ici (subventions.R).
#
# L'univers territorial non-zonage dérivé de la base EPCI
# (univers_programmes_depuis_base_epci) est la pièce partagée des DEUX agrégats
# issus de l'ancien bundle programmes (adhésions et subventions, #1424 S7 P4,
# principe 4 du design) : une seule construction des lignes
# communes/EPCI/départements/région, plus la validation de la base, jamais
# recopiées dans les deux builders.

# univers_programmes_depuis_base_epci -------------------------------------------
# La validation de la base EPCI fournie (colonnes CODGEO/EPCI/DEP, CODGEO
# unique non manquant, DEP non manquant — `manquer` est le refus nommant
# l'agrégat appelant, passé par chaque builder) et les lignes de l'univers
# non-zonage : les communes de la base, leurs EPCI, leurs départements et
# « 53 ». Extrait verbatim du garde et de la construction de l'univers de
# l'ancien `construire_agregats_programmes` (#1424 S7 P4) — une seule
# implémentation, consommée par les deux agrégats scindés.
univers_programmes_depuis_base_epci <- function(base_epci, manquer) {
  absentes_base <- setdiff(c("CODGEO", "EPCI", "DEP"), names(base_epci))
  if (length(absentes_base)) {
    manquer("base_epci", paste0("colonne(s) absente(s) : ",
                                paste(absentes_base, collapse = ", ")))
  }
  if (anyNA(base_epci$CODGEO) || anyNA(base_epci$DEP) ||
      anyDuplicated(base_epci$CODGEO)) {
    manquer("base_epci", "CODGEO unique non manquant et DEP non manquant requis")
  }

  # L'univers : les territoires non-zonage de la base fournie. Les lignes
  # zonages du jeu de référence resteront absentes d'ici et seront
  # remplies not_available par lignes_par_cibles côté ressources.
  univers <- tibble::tibble(
    code = as.character(base_epci$CODGEO),
    type = "commune",
    departement = as.character(base_epci$DEP),
    epci = as.character(base_epci$EPCI)
  )
  epcis <- sort(unique(base_epci$EPCI[!is.na(base_epci$EPCI)]))
  univers <- dplyr::bind_rows(
    univers,
    tibble::tibble(code = as.character(epcis), type = "epci",
                   departement = NA_character_, epci = NA_character_),
    tibble::tibble(code = sort(unique(as.character(base_epci$DEP))),
                   type = "departement",
                   departement = sort(unique(as.character(base_epci$DEP))),
                   epci = NA_character_),
    tibble::tibble(code = "53", type = "region",
                   departement = NA_character_, epci = NA_character_)
  )
  univers
}

# conventions_ort_signees / codes_ort_signees ----------------------------------
# L'UNIQUE prédicat « convention signée » du thème (revue #1425 S5) :
# consommé par le drapeau rider des membres (construire_membres_programmes)
# et par ort_signee des agregats — les deux ne peuvent pas diverger.
# %in% plutôt que == : un statut NA (le fichier réel porte des lignes
# sans statut) ou « En cours » n'est JAMAIS une convention signée.
conventions_ort_signees <- function(ort) {
  ort[ort$statut %in% "Signée", , drop = FALSE]
}

codes_ort_signees <- function(ort) {
  unique(conventions_ort_signees(ort)$code_commune)
}

# construire_membres_programmes ------------------------------------------------
# LE calcul des lignes d'adhésion (ADR-0013) : une ligne par (territoire ×
# programme) au niveau d'ancrage du programme —
#   - ACV/PVD : une ligne par commune LABELLISÉE (les listes lauréates ANCT) ;
#   - CRTE/TI : une ligne par EPCI signataire (les paires contrat × EPCI des
#     sources) ;
#   - ORT     : les conventions « Signée » des communes NON labellisées, aux
#     deux ancrages — la commune ET son EPCI (via le référentiel partagé
#     commune → EPCI, jamais le libellé du fichier). Une commune labellisée
#     ACV/PVD avec une convention signée porte le drapeau « convention valant
#     ORT » sur SA ligne de label — JAMAIS une seconde ligne ORT (le double
#     badge est interdit). Un EPCI dont l'ORT est entièrement porté par les
#     labels de ses communes membres n'a pas de ligne ORT (user story #162-9) ;
#     « Terminée » et « Non signée » ne produisent AUCUNE ligne.
# Chaque ligne est estampillée du vintage de SA source — la mise à jour du jeu
# ANCT pour les labels/contrats, l'actualisation PAR LIGNE pour l'ORT.
construire_membres_programmes <- function(donnees, base_epci, vintages) {
  acv <- donnees$acv
  pvd <- donnees$pvd
  crte <- donnees$crte
  ti <- donnees$territoires_industrie
  ort <- donnees$ort

  labellisees <- c(acv$code_commune, pvd$code_commune)
  # L'unique prédicat « Signée » (codes_ort_signees, ci-dessus) — le badge
  # ORT et le drapeau rider ne s'allument que sur les conventions signées
  signee <- conventions_ort_signees(ort)
  signee_codes <- unique(signee$code_commune)

  # les labels, ancrés à la commune, avec le drapeau « convention valant ORT »
  acv_rows <- tibble::tibble(
    territoire = acv$code_commune,
    type = "commune",
    sigle = "ACV",
    convention_valant_ort = acv$code_commune %in% signee_codes
  )
  pvd_rows <- tibble::tibble(
    territoire = pvd$code_commune,
    type = "commune",
    sigle = "PVD",
    convention_valant_ort = pvd$code_commune %in% signee_codes
  )

  # les contrats, ancrés à l'EPCI signataire — SEULES les lignes EPCI du
  # fichier de suivi (les groupements « CC » / « CA » / « METRO ») portent le
  # badge : une ligne « COM » est une commune signataire individuelle, son
  # SIREN est celui de la commune, jamais l'EPCI — et un EPCI dont une seule
  # commune a signé n'a PAS signé (la source distingue les deux)
  crte_rows <- crte %>%
    dplyr::filter(nature_juridique != "COM") %>%
    dplyr::distinct(id_crte, siren_epci) %>%
    dplyr::transmute(
      territoire = as.character(siren_epci),
      type = "epci",
      sigle = "CRTE",
      convention_valant_ort = FALSE
    )
  ti_rows <- ti %>%
    dplyr::distinct(id_ti, siren_epci) %>%
    dplyr::transmute(
      territoire = as.character(siren_epci),
      type = "epci",
      sigle = "Territoires d'industrie",
      convention_valant_ort = FALSE
    )

  # l'ORT : les conventions SIGNÉES des communes NON labellisées, aux deux
  # ancrages. Le référentiel commune → EPCI (CODGEO → EPCI de la base partagée)
  # donne l'ancrage EPCI — jamais le libellé du fichier, qui n'est pas un SIREN.
  non_labellisees <- signee[!(signee$code_commune %in% labellisees), ]
  referentiel <- base_epci %>%
    dplyr::transmute(code = as.character(CODGEO), epci = as.character(EPCI)) %>%
    dplyr::distinct()
  inconnues <- setdiff(unique(non_labellisees$code_commune), referentiel$code)
  if (length(inconnues) > 0) {
    stop("construire_membres_programmes : commune(s) ORT inconnue(s) du ",
         "référentiel des territoires : ",
         paste(inconnues, collapse = ", "), ".", call. = FALSE)
  }
  avec_epci <- non_labellisees %>%
    dplyr::left_join(referentiel, by = c("code_commune" = "code")) %>%
    # une convention SIGNÉE sans actualisation ne porte pas de fraîcheur par
    # ligne (le contrat estampille chaque ligne ORT de SA date) — elle n'entre
    # dans AUCUN agrégat de fraîcheur
    dplyr::filter(!is.na(.data$actualisation))

  # l'actualisation la plus récente de chaque convention (commune) et de
  # chaque EPCI — la fraîcheur par ligne portée par les lignes ORT. La garde
  # n() > 0 : sur un input SANS lignes (un run à tables vides, issue #178), un
  # max() sur le groupe vide déclencherait « no non-missing arguments ».
  ort_communes <- avec_epci %>%
    dplyr::group_by(code_commune) %>%
    dplyr::summarise(
      actualisation = if (dplyr::n() > 0) max(actualisation) else NA_character_,
      .groups = "drop"
    ) %>%
    dplyr::transmute(
      territoire = code_commune, type = "commune", sigle = "ORT",
      convention_valant_ort = FALSE, actualisation = actualisation
    )
  ort_epcis <- avec_epci %>%
    dplyr::group_by(epci) %>%
    dplyr::summarise(
      actualisation = if (dplyr::n() > 0) max(actualisation) else NA_character_,
      .groups = "drop"
    ) %>%
    dplyr::transmute(
      territoire = epci, type = "epci", sigle = "ORT",
      convention_valant_ort = FALSE, actualisation = actualisation
    )

  dplyr::bind_rows(acv_rows, pvd_rows, crte_rows, ti_rows,
                   ort_communes, ort_epcis) %>%
    estamper_membres_programmes(vintages)
}

# Les sigles des programmes, leurs colonnes mem_* dans les agregats et
# leurs sources — UNE liste, consommée par l'estampillage
# (estamper_membres_programmes), la validation
# (verifier_membres_programmes), le pivot de la couche 1b
# (construire_agregats_membres_programmes) et la couche 2 qui tranche
# (ressources_membres_programmes.R) : jamais deux copies de la correspondance
# sigle → colonne/source.
SIGLES_PROGRAMMES <- c("ACV", "PVD", "CRTE", "Territoires d'industrie", "ORT")
COLONNES_MEM_PROGRAMMES <- c(
  ACV = "mem_acv", PVD = "mem_pvd", CRTE = "mem_crte",
  "Territoires d'industrie" = "mem_ti", ORT = "mem_ort")
SOURCES_SIGLES_PROGRAMMES <- c(
  ACV = "acv", PVD = "pvd", CRTE = "crte",
  "Territoires d'industrie" = "territoires_industrie", ORT = "ort")

# Les colonnes réservées des agregats (identité + faits) — UNE liste,
# consommée par le pivot de la couche 1b (refus d'un domaine verbatim qui
# collisionnerait) et par la couche 2 (colonnes_domaines_programmes, qui
# lit les domaines hors réserves) : jamais deux copies. « nom » est
# réservé bien que jamais produit ici : un libellé « nom » est refusé
# bruyamment plutôt que silencieusement perdu entre les deux couches.
COLONNES_RESERVEES_AGREGATS_PROGRAMMES <- c(
  "code", "type", "nom", "departement", "epci",
  unname(COLONNES_MEM_PROGRAMMES), "ort_signee", "annee_reference",
  "montant_annuel")

# estamper_membres_programmes ---------------------------------------------------
# Les estampilles vintage de chaque ligne : le vintage de SA source de
# référence (la jointure sigle → id du manifeste → vintages). Exception ORT :
# la ligne porte l'actualisation PAR LIGNE de sa convention (la colonne
# actualisation) comme date de référence — jamais la référence du manifeste
# (NA par contrat : la fraîcheur du fichier est par ligne).
estamper_membres_programmes <- function(rows, vintages) {
  # La correspondance sigle → source : l'unique liste en tête de la
  # couche 1b (SIGLES_PROGRAMMES / SOURCES_SIGLES_PROGRAMMES).
  sources <- tibble::tibble(
    sigle = SIGLES_PROGRAMMES,
    source_reference = unname(SOURCES_SIGLES_PROGRAMMES)
  )
  tampons <- sources %>%
    dplyr::left_join(vintages, by = c("source_reference" = "id")) %>%
    dplyr::select(sigle,
                  vintage_source = source,
                  vintage_version = version,
                  vintage_date_reference_source = date_reference,
                  vintage_date_publication = date_publication)

  rows %>%
    dplyr::left_join(tampons, by = "sigle") %>%
    dplyr::mutate(
      vintage_date_reference = dplyr::if_else(
        sigle == "ORT", actualisation, vintage_date_reference_source
      )
    ) %>%
    dplyr::select(territoire, type, sigle, convention_valant_ort,
                  vintage_source, vintage_version, vintage_date_reference,
                  vintage_date_publication) %>%
    dplyr::arrange(sigle, type, territoire)
}

# verifier_membres_programmes ---------------------------------------------------
# La validation FORTE du payload des adhésions (PRD #162, user story 19) : un
# sigle inconnu, un territoire inconnu du référentiel, un double badge (une
# commune labellisée AVEC une ligne ORT), un drapeau hors label, un vintage
# manquant ou une ligne en double échouent bruyamment — la dérive ne doit
# jamais atteindre la fiche silencieusement.
verifier_membres_programmes <- function(membres, base_epci, vintages) {
  manquer <- function(champ, detail) {
    stop(sprintf("Payload programmes invalide — %s : %s.", champ, detail),
         call. = FALSE)
  }
  attendus <- SIGLES_PROGRAMMES

  if (!identical(names(membres),
                 c("territoire", "type", "sigle", "convention_valant_ort",
                   "vintage_source", "vintage_version",
                   "vintage_date_reference", "vintage_date_publication"))) {
    manquer("forme", "la table des adhésions n'a pas la forme du contrat")
  }
  if (anyDuplicated(membres[c("territoire", "sigle")])) {
    manquer("doublons", "lignes en double (territoire × sigle)")
  }
  inconnus <- setdiff(unique(membres$sigle), attendus)
  if (length(inconnus) > 0) {
    manquer("sigle", paste0("sigle(s) inconnu(s) : ", paste(inconnus, collapse = ", ")))
  }

  # les territoires cités existent dans le référentiel (communes → CODGEO,
  # EPCIs → EPCI) — jamais un territoire fantôme
  connus <- c(unique(base_epci$CODGEO), unique(base_epci$EPCI))
  fantomes <- setdiff(membres$territoire, connus)
  if (length(fantomes) > 0) {
    manquer("territoire", paste0("territoire(s) inconnu(s) : ",
                                 paste(fantomes, collapse = ", ")))
  }

  # JAMAIS de double badge : une commune avec une ligne ORT ne porte aucun
  # label, et le drapeau « convention valant ORT » n'existe que sur les labels
  labellisees <- unique(membres$territoire[membres$sigle %in% c("ACV", "PVD")])
  ort_communes <- membres$territoire[
    membres$sigle == "ORT" & membres$type == "commune"]
  if (length(intersect(labellisees, ort_communes)) > 0) {
    manquer("double badge", paste0(
      "une commune labellisée porte une ligne ORT : ",
      paste(intersect(labellisees, ort_communes), collapse = ", ")))
  }
  drapeau_hors_label <- membres$convention_valant_ort[
    !(membres$sigle %in% c("ACV", "PVD"))]
  if (any(drapeau_hors_label)) {
    manquer("drapeau", "le drapeau « convention valant ORT » n'existe que sur les labels")
  }

  # les estampilles : chaque source de référence présente dans les vintages,
  # et les lignes ORT portent leur actualisation par ligne (la date de
  # référence n'est jamais NA pour elles)
  refs <- unname(SOURCES_SIGLES_PROGRAMMES)
  sans_vintage <- setdiff(refs, vintages$id)
  if (length(sans_vintage) > 0) {
    manquer("vintages", paste0("source(s) absente(s) des vintages : ",
                               paste(sans_vintage, collapse = ", ")))
  }
  if (any(is.na(membres$vintage_source)) || any(is.na(membres$vintage_version))) {
    manquer("vintage", "une ligne sans estampille de source")
  }
  ort <- membres[membres$sigle == "ORT", ]
  if (any(is.na(ort$vintage_date_reference))) {
    manquer("vintage", "une ligne ORT sans actualisation par ligne")
  }

  invisible(membres)
}
