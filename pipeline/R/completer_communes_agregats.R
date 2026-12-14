# completer_communes_agregats --------------------------------------------------
# Les pièces PARTAGÉES des quatre agrégats issus de l'ancien bundle économie
# (issue #1424 S7 P3, principe 4 du design : partagées, jamais recopiées) :
# la complétion des tables communales aux communes de la base EPCI fournie,
# la validation de cette base, et l'assemblage final d'un bloc décliné sur
# le squelette canonique. Chaque agrégat (agregats_eco_activites.R,
# agregats_structure_etablissements.R, agregats_effectifs_salaries.R,
# agregats_chomage.R) compose les mêmes trois étapes avec SES mesures.

# completer_communes_agregats --------------------------------------------------
# La complétion aux communes de la base EPCI fournie (couche 1b, Q-E3/D2) :
# une ligne par commune de la base, dans l'ordre de la base. Le remplissage
# nommé (colonne -> valeur) ne vaut que pour les communes ABSENTES de la
# table — une commune présente garde ses comptes tels quels, y compris un
# NA : un NA présent empoisonne ses agrégats au decliner (jamais de somme
# partielle, jamais transformé en 0 — revue #1413, should-fix spec : le
# remplissage par is.na() précédent convertissait silencieusement un NA
# présent en 0). Une commune de source hors de la base fournie est un
# refus nommant le code (les reshapes joignent déjà la base : un tel code
# est une rupture de contrat, jamais un agrégat fantôme). Helper de
# niveau module (testé directement) plutôt que closure locale.
completer_communes_agregats <- function(table, base_epci,
                                        remplissage = list()) {
  communes_base <- unique(as.character(base_epci$CODGEO))
  codes_table <- unique(as.character(table$commune))
  hors_base <- setdiff(codes_table, communes_base)
  if (length(hors_base)) {
    stop("Agrégats — commune(s) hors de la base EPCI fournie : ",
         paste(hors_base, collapse = ", "),
         " (les tables de sources joignent déjà la base ; un code hors ",
         "base est une rupture de contrat, jamais un agrégat fantôme).",
         call. = FALSE)
  }
  presentes <- communes_base %in% codes_table
  complete <- dplyr::left_join(
    tibble::tibble(commune = communes_base), table, by = "commune")
  for (colonne in names(remplissage)) {
    complete[[colonne]][!presentes] <- remplissage[[colonne]]
  }
  complete
}

# verifier_base_epci_agregats --------------------------------------------------
# Le contrat de la base EPCI passée aux agrégateurs (jamais lue par chemin
# dans les builders, Q-E6) : les colonnes de lire_epci (CODGEO/LIBGEO/EPCI/
# LIBEPCI/DEP), un CODGEO unique non manquant par commune et un DEP non
# manquant. Extrait verbatim du garde de l'ancien bundle économie
# (theme_economie.R, #1424 S7 P3) — une seule implémentation, quatre
# consommateurs.
verifier_base_epci_agregats <- function(base_epci) {
  colonnes_base <- setdiff(c("CODGEO", "LIBGEO", "EPCI", "LIBEPCI", "DEP"),
                           names(base_epci))
  if (length(colonnes_base)) {
    stop("Agrégats — colonne(s) absente(s) de la base EPCI fournie : ",
         paste(colonnes_base, collapse = ", "), ".", call. = FALSE)
  }
  if (anyNA(base_epci$CODGEO) || anyNA(base_epci$DEP) ||
      anyDuplicated(base_epci$CODGEO)) {
    stop(paste0("Agrégats — la base EPCI fournie doit porter un ",
                "CODGEO unique non manquant par commune et un DEP non ",
                "manquant."),
         call. = FALSE)
  }
  invisible(TRUE)
}

# finaliser_agregats_territoires -------------------------------------------------
# L'assemblage final d'UN bloc décliné (decliner_aux_niveaux) sur le
# squelette canonique fourni : les codes du bloc et du squelette doivent
# être uniques, non manquants et EXACTEMENT les mêmes territoires — un
# écart est un refus nommant les codes divergents (squelette sans comptes /
# comptes sans squelette), jamais un NA de jointure silencieux. L'identité
# (code/type/epci/departement) vient du squelette ; la sortie porte
# code/type/epci/departement + les mesures du bloc, triée par bloc de type
# (REFERENCE_V2_TYPES) puis code. Extrait verbatim de la queue de l'ancien
# bundle économie (theme_economie.R, #1424 S7 P3) : l'ancien refus
# d'égalité entre les quatre blocs disparaît avec la jointure entre blocs
# (chaque bloc est désormais prouvé contre le squelette partagé).
finaliser_agregats_territoires <- function(bloc, squelette, mesures) {
  bloc$code <- as.character(bloc$code)
  codes <- as.character(bloc$code)
  if (anyNA(codes) || anyDuplicated(codes)) {
    stop(paste0("Agrégats — code(s) manquant(s) ou en double ",
                "dans un bloc décliné par niveau : une déclinaison ne ",
                "peut pas porter le même territoire deux fois."),
         call. = FALSE)
  }
  codes_squelette <- as.character(squelette$code)
  if (anyNA(codes_squelette) || anyDuplicated(codes_squelette)) {
    stop(paste0("Agrégats — code(s) manquant(s) ou en double dans ",
                "le squelette partagé des territoires."),
         call. = FALSE)
  }
  if (!setequal(codes_squelette, codes)) {
    stop(paste0(
      "Agrégats — les territoires du squelette partagé et ceux ",
      "des comptes déclinés divergent (squelette sans comptes : ",
      paste(setdiff(codes_squelette, codes), collapse = ", "),
      " ; comptes sans squelette : ",
      paste(setdiff(codes, codes_squelette), collapse = ", "), ")."),
      call. = FALSE)
  }
  agregats <- dplyr::left_join(
    squelette[c("code", "type", "epci", "departement")], bloc,
    by = "code")
  agregats <- dplyr::select(
    agregats, "code", "type", "epci", "departement",
    dplyr::all_of(mesures))
  agregats <- agregats[order(match(agregats$type, REFERENCE_V2_TYPES),
                             agregats$code), , drop = FALSE]
  rownames(agregats) <- NULL
  agregats
}
