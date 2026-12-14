# agregats_membres_programmes ---------------------------------------------------
# La couche 1b v2 des adhésions (#1364 PR1, ADR-0053 ; agrégat scindé par
# contenu en #1424 S7 P4) : la table territoriale des adhésions dont les
# builders `ressource_couverture_programmes` / `ressource_convention_valant_ort`
# tranchent les Cellules — une ligne par territoire non-zonage de la base EPCI
# fournie (communes, leurs EPCI, leurs départements, « 53 »), colonnes
# code/type/departement/epci + mem_acv/mem_pvd/mem_crte/mem_ti/mem_ort +
# ort_signee. Fonction PURE : donnees (les cinq tables normalisées ANCT),
# base_epci (la forme de lire_epci) et vintages entrent en ARGUMENTS — jamais
# un chemin de cache lu ici.
#
# La matrice d'ancrage vit ICI, en données : mem_acv/mem_pvd/mem_crte/
# mem_ti/mem_ort valent 0/1 aux types ancrés du programme (commune ← ACV,
# PVD, ORT ; epci ← CRTE, Territoires d'industrie, ORT), NA aux types non
# ancrés — département/région NA partout (les voix en échelle restent une
# jointure app-side, décision verrouillée du thème). Les builders v2
# lisent ce patron NA, jamais une table type × programme recopiée.
# `ort_signee` (communes seulement) est l'ensemble signé AVANT le filtre
# des labellisées — le numérateur de la ressource rider
# `convention_valant_ort` — construit par l'unique prédicat
# codes_ort_signees (statut « Signée », sans filtre d'actualisation).
# Finding P-D4 épinglé par fixture : une
# commune non labellisée signée SANS actualisation porte ort_signee = 1
# mais mem_ort = 0 (les membres l'écartent faute de fraîcheur par ligne),
# une labellisée signée sans date porte le rider (le drapeau des membres
# la suit) — la divergence est visible, jamais héritée en silence.
# La ligne CRTE « COM » ne produit aucun fait (P-D7) : CRTE reste NA en
# commune, jamais un 0.
#
construire_agregats_membres_programmes <- function(donnees, base_epci,
                                                 vintages) {
  manquer <- function(champ, detail) {
    stop("construire_agregats_membres_programmes : ", champ, " — ", detail, ".",
         call. = FALSE)
  }
  absentes_donnees <- setdiff(
    c("acv", "pvd", "crte", "territoires_industrie", "ort"), names(donnees))
  if (length(absentes_donnees)) {
    manquer("donnees", paste0("élément(s) absent(s) : ",
                              paste(absentes_donnees, collapse = ", ")))
  }
  absentes_ort <- setdiff(c("code_commune", "statut"), names(donnees$ort))
  if (length(absentes_ort)) {
    manquer("ort", paste0("colonne(s) absente(s) : ",
                          paste(absentes_ort, collapse = ", ")))
  }
  univers <- univers_programmes_depuis_base_epci(base_epci, manquer)

  # Les adhésions existantes, réutilisées telles quelles (estampilles
  # abandonnées : seules les colonnes de fait traversent la couture).
  membres <- construire_membres_programmes(donnees, base_epci, vintages)
  # Couture B1 (revue #1425) : une commune sans EPCI (EPCI NA —
  # l'île « Sans objet ») signée et datée fait émettre à v1 un groupe
  # epci NA fantôme dans les lignes ORT ; la ligne commune ORT est un
  # fait, le fantôme n'en est pas un (aucun slot EPCI pour une commune
  # sans EPCI, comme les totaux de subventions). On abandonne la ligne
  # fantôme ICI, au pivot — jamais dans le builder v1, dont le sujet
  # reste les membres.
  membres <- membres[!(membres$type == "epci" & membres$sigle == "ORT" &
                         is.na(membres$territoire)), , drop = FALSE]

  # Les adhésions pivotées : 0 aux types ancrés, 1 aux territoires membres,
  # NA aux types non ancrés (la matrice d'ancrage, une seule maison).
  colonnes_mem <- COLONNES_MEM_PROGRAMMES
  for (colonne in colonnes_mem) univers[[colonne]] <- NA_real_
  ancrages <- list(
    commune = unname(COLONNES_MEM_PROGRAMMES[c("ACV", "PVD", "ORT")]),
    epci = unname(COLONNES_MEM_PROGRAMMES[
      c("CRTE", "Territoires d'industrie", "ORT")]))
  for (type in names(ancrages)) {
    univers[univers$type == type, ancrages[[type]]] <- 0
  }
  sigles_inconnus <- setdiff(unique(membres$sigle), names(colonnes_mem))
  if (length(sigles_inconnus)) {
    manquer("sigle", paste0("sigle(s) inconnu(s) : ",
                            paste(sigles_inconnus, collapse = ", ")))
  }
  rang_membres <- match(
    cle_territoire(as.character(membres$type), as.character(membres$territoire)),
    cle_territoire(univers$type, univers$code))
  if (anyNA(rang_membres)) {
    i <- which(is.na(rang_membres))[1L]
    manquer("territoire", paste0(
      "adhésion (", membres$sigle[i], ", ", membres$type[i], ", ",
      membres$territoire[i], ") hors de l'univers de la base EPCI"))
  }
  for (sigle in names(colonnes_mem)) {
    univers[[colonnes_mem[[sigle]]]][rang_membres[membres$sigle == sigle]] <- 1
  }

  # ort_signee : l'ensemble signé avant le filtre des labellisées, par
  # l'unique prédicat codes_ort_signees (sans filtre d'actualisation —
  # P-D4 épinglé par fixture, voir l'en-tête).
  signees <- codes_ort_signees(donnees$ort)
  univers$ort_signee <- NA_real_
  univers$ort_signee[univers$type == "commune"] <-
    as.numeric(univers$code[univers$type == "commune"] %in% signees)

  # L'intersection ne retire que « nom » : réservé bien que jamais
  # produit, tout domaine « nom » a déjà été refusé dans l'agrégat des
  # subventions. Ici, aucun domaine : les colonnes réservées présentes.
  colonnes <- intersect(COLONNES_RESERVEES_AGREGATS_PROGRAMMES, names(univers))
  univers <- univers[, colonnes, drop = FALSE]
  univers <- univers[order(match(univers$type, REFERENCE_V2_TYPES),
                           univers$code), , drop = FALSE]
  rownames(univers) <- NULL
  univers
}
