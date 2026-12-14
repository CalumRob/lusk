# agregats_subventions ---------------------------------------------------------
# La couche 1b v2 des subventions (#1364 PR1, ADR-0053 ; agrégat scindé par
# contenu en #1424 S7 P4) : la table territoriale des montants SCDL dont les
# builders `ressource_subventions_annuelles` /
# `ressource_subventions_par_domaine` tranchent les Cellules — une ligne par
# territoire non-zonage de la base EPCI fournie (communes, leurs EPCI, leurs
# départements, « 53 »), colonnes code/type/departement/epci +
# annee_reference + montant_annuel + une colonne € par domaine verbatim.
# Fonction PURE : conventions (la table normalisée SCDL), base_epci (la forme
# de lire_epci) et vintages entrent en ARGUMENTS — jamais un chemin de cache
# lu ici (les conventions et la base sont des cibles tracées par contenu du
# graphe).
#
# L'année de référence est l'UNIQUE loi de la couche 1b (max des années
# de décision − 1, annee_reference_subventions — la loi par territoire des
# anciens faits meurt avec eux, P-D3) ; absente des conventions (une seule
# année = partielle par construction), elle est refusée bruyamment plutôt
# que publiée en zéros. Q-P3=A (décision 2026-12-13) : un territoire présent
# sans convention attribuable cette année porte montant_annuel = 0 FINI
# (mesuré côté ressource) — « 0 » signifie « aucune convention attribuable
# dans l'export SCDL », jamais « la Région n'a rien accordé » : les
# exclusions P-D2 (« Non disponible », ancres invalides, montants/dates
# illisibles, communes hors de la base bretonne) sont invisibles dans tout
# total. Les colonnes domaine (les libellés programme_libl verbatim émis
# l'année de référence, triés) portent le montant communal ou 0 à l'absence
# (ventilation complète) et NA au-dessus de la commune — jamais 0 (P-D6 : la
# ventilation supra-communale n'est pas publiée). Pour une commune,
# montant_annuel égale la somme de ses domaines par construction (les lignes
# communales des analytiques SONT la ventilation).
#
construire_agregats_subventions <- function(conventions, base_epci,
                                            vintages) {
  manquer <- function(champ, detail) {
    stop("construire_agregats_subventions : ", champ, " — ", detail, ".",
         call. = FALSE)
  }
  absentes_conventions <- setdiff(
    c("commune", "annee", "programme_libl", "montant"), names(conventions))
  if (length(absentes_conventions)) {
    manquer("conventions", paste0("colonne(s) absente(s) : ",
                                  paste(absentes_conventions, collapse = ", ")))
  }
  univers <- univers_programmes_depuis_base_epci(base_epci, manquer)

  # Les montants existants, réutilisés tels quels (estampilles
  # abandonnées : seules les colonnes de fait traversent la couture).
  subventions <- construire_analytiques_subventions(conventions, base_epci,
                                                    vintages)
  annee_ref <- annee_reference_subventions(conventions$annee)
  # Une année de référence absente des conventions (une seule année
  # présente = partielle par construction, ou table vide) est un refus :
  # jamais un exercice complet de zéros mesurés sur une année sans
  # donnée (miroir du verrou données réelles, revue S1).
  if (is.na(annee_ref) ||
      !any(conventions$annee == annee_ref, na.rm = TRUE)) {
    manquer("annee_reference", paste0(
      "l'année de référence dérivée (",
      if (is.na(annee_ref)) "<aucune>" else annee_ref,
      ") n'a aucune convention dans les conventions fournies"))
  }

  univers$annee_reference <- rep(annee_ref, nrow(univers))

  # Les montants : le total de référence d'abord (0 fini partout où
  # l'univers porte une ligne — Q-P3, voir l'en-tête), les totaux
  # EPCI/département/région des analytiques ensuite, la ventilation
  # communale par domaine enfin (0 à l'absence en commune, NA au-dessus).
  univers$montant_annuel <- 0
  totaux <- subventions[subventions$type != "commune", , drop = FALSE]
  if (nrow(totaux)) {
    rang_totaux <- match(
      cle_territoire(as.character(totaux$type),
                     as.character(totaux$territoire)),
      cle_territoire(univers$type, univers$code))
    if (anyNA(rang_totaux)) {
      i <- which(is.na(rang_totaux))[1L]
      manquer("territoire", paste0(
        "total de subventions (", totaux$type[i], ", ", totaux$territoire[i],
        ") hors de l'univers de la base EPCI"))
    }
    if (anyDuplicated(rang_totaux)) {
      manquer("totaux", "un territoire supra-communal porte deux totaux")
    }
    univers$montant_annuel[rang_totaux] <- as.numeric(totaux$montant)
  }

  communales <- subventions[subventions$type == "commune", , drop = FALSE]
  # Un libellé NA en année de référence perdrait son montant du total
  # communal (la ventilation l'écarte, les totaux EPCI+ le gardent) :
  # refus, jamais une somme silencieusement amputée (revue S2 — le
  # normaliseur garantit des libellés, la couche 1b refuse la rupture
  # de ce contrat comme les autres).
  if (anyNA(communales$programme_libl)) {
    manquer("domaines", paste0(
      "programme_libl NA dans les lignes communales de l'année de ",
      "référence (", sum(is.na(communales$programme_libl)),
      " ligne(s)) — le total communal doit égaler la somme des domaines"))
  }
  domaines <- sort(unique(communales$programme_libl))
  reserves <- COLONNES_RESERVEES_AGREGATS_PROGRAMMES
  if (any(domaines %in% reserves) || any(grepl(":", domaines, fixed = TRUE)) ||
      any(grepl("\r", domaines, fixed = TRUE)) || any(!nzchar(domaines))) {
    manquer("domaines", paste0(
      "libellé(s) de domaine inutilisable(s) comme colonne/clé : ",
      paste(domaines[domaines %in% reserves |
                       grepl(":", domaines, fixed = TRUE) |
                       grepl("\r", domaines, fixed = TRUE) |
                       !nzchar(domaines)], collapse = ", ")))
  }
  if (length(domaines) && nrow(communales)) {
    large <- tidyr::pivot_wider(
      communales[, c("territoire", "programme_libl", "montant"),
                 drop = FALSE],
      id_cols = "territoire", names_from = "programme_libl",
      values_from = "montant", values_fill = 0)
    # Appariement par le COUPLE (type, code) partout (#1399), jamais le
    # code nu : les lignes du large sont des communes par construction.
    rang_communes <- match(
      cle_territoire(rep("commune", nrow(large)),
                     as.character(large$territoire)),
      cle_territoire(univers$type, univers$code))
    if (anyNA(rang_communes)) {
      i <- which(is.na(rang_communes))[1L]
      manquer("territoire", paste0(
        "ventilation communale (", large$territoire[i],
        ") hors de l'univers de la base EPCI"))
    }
    en_commune <- univers$type == "commune"
    montants_large <- as.matrix(large[, domaines, drop = FALSE])
    univers$montant_annuel[rang_communes] <- rowSums(montants_large)
    correspondance <- match(
      cle_territoire(rep("commune", sum(en_commune)),
                     univers$code[en_commune]),
      cle_territoire(rep("commune", nrow(large)),
                     as.character(large$territoire)))
    for (domaine in domaines) {
      univers[[domaine]] <- NA_real_
      valeurs <- montants_large[, domaine]
      univers[[domaine]][en_commune] <-
        ifelse(is.na(correspondance), 0, valeurs[correspondance])
    }
  }

  # L'intersection ne retire que « nom » : réservé bien que jamais
  # produit, tout domaine « nom » a déjà été refusé ci-dessus.
  colonnes <- c(intersect(reserves, names(univers)), domaines)
  univers <- univers[, colonnes, drop = FALSE]
  univers <- univers[order(match(univers$type, REFERENCE_V2_TYPES),
                           univers$code), , drop = FALSE]
  rownames(univers) <- NULL
  univers
}
