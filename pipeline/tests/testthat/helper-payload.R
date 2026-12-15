# helper-payload ---------------------------------------------------------------
# Accès de test au payload tabulaire : les lignes d'un indicateur pour un
# territoire (et une tranche de détail, pour la structure par âge).
valeur_payload <- function(payload, territoire, key, detail = NULL) {
  tab <- payload$indicateurs
  lignes <- tab[tab$territoire == territoire & tab$key == key, , drop = FALSE]
  if (!is.null(detail)) {
    lignes <- lignes[lignes$detail == detail, , drop = FALSE]
  }
  lignes
}

# verifier_non_derivee ----------------------------------------------------------
# Le contrat de non-dérive (issue #10, ADR-0004) : le JSON se relit EXACTEMENT
# comme les tables parquet — colonne pour colonne, valeur pour valeur (bit à
# bit). Le texte JSON d'un entier relu par jsonlite est un entier (70) quand
# le parquet le relit en double (70) — une différence de STOCKAGE, pas de
# valeur ; en double (as.numeric), l'aller-retour à digits = 17 est identique.
# Issue #131 : une colonne ENTIÈREMENT NA (ex. `detail` du payload Économie,
# dont les trois clés sont scalaires) est relue par jsonlite en LOGICAL (un
# tableau JSON de null ne porte aucune chaîne pour inférer le type) quand le
# parquet la relit en CHARACTER — deux encodages de la MÊME information :
# une colonne sans aucune valeur n'a pas de type à préserver, les deux
# sérialisations sont égales.
verifier_non_derivee <- function(parquet, json, nom) {
  # colonne pour colonne : le même ordre, les mêmes noms
  testthat::expect_identical(names(json), names(parquet), info = nom)
  testthat::expect_equal(nrow(json), nrow(parquet), info = nom)
  for (col in names(parquet)) {
    if (is.numeric(parquet[[col]])) {
      testthat::expect_identical(as.numeric(json[[col]]), as.numeric(parquet[[col]]),
                                 info = paste(nom, col))
    } else if (all(is.na(parquet[[col]])) && all(is.na(json[[col]]))) {
      # colonne entièrement NA : l'inférence de type de jsonlite diffère (null →
      # logical vs character) — la valeur est identique (rien à préserver)
      testthat::expect_equal(length(json[[col]]), length(parquet[[col]]),
                             info = paste(nom, col))
    } else {
      testthat::expect_identical(json[[col]], parquet[[col]], info = paste(nom, col))
    }
  }
}

# payload_producteur_fixture ----------------------------------------------------
# Fixture seam des tests : les thèmes sans Parquet de faits thématique sont
# produits par leurs builders avec les fixtures d'entrée déjà présentes dans
# testthat. Depuis #1363 PR5, les six producteurs v1 (Démographie, Habitat,
# Économie, Milieux, Programmes et Mobilité) refusent bruyamment : leurs faits
# sont des formes communes v2, et le Parquet Mobilité conservé (#619) est
# supprimé. Aucun ancien JSON numérique ni RDS de secours.
payload_producteur_fixture <- function(
    theme,
    public = file.path(pkgload::pkg_path(), "..", "public", "data")) {
  if (!is.character(theme) || length(theme) != 1L || is.na(theme) || !nzchar(theme))
    stop("Producer fixture theme is required", call.=FALSE)
  if (!theme %in% slugs_themes_app())
    stop("Unknown producer fixture theme: ", theme, call.=FALSE)

  switch(theme,
    # #1359 PR3 : Démographie n'a plus de payload v1 (trait `forme_commune_v2`,
    # faits publiés comme formes communes). Les scans génériques qui
    # bouclent sur les thèmes excluent donc explicitement demographie ; un
    # appel direct reste un refus bruyant, jamais un trou silencieux.
    demographie = stop("Demographie payload retired (#1359 PR3): v2 formes only",
                       call. = FALSE),
    # #1361 PR3 : Habitat n'a plus de payload v1 (trait `forme_commune_v2`,
    # faits publiés comme formes communes). Les scans génériques qui
    # bouclent sur les thèmes excluent donc explicitement habitat ; un
    # appel direct reste un refus bruyant, jamais un trou silencieux.
    habitat = stop("Habitat payload retired (#1361 PR3): v2 formes only",
                   call. = FALSE),
    # #1360 PR3 : Économie n'a plus de payload v1 (trait `forme_commune_v2`,
    # le seam `publier` est retiré). Les scans génériques qui bouclent sur
    # les thèmes excluent donc explicitement economie ; un appel direct
    # reste un refus bruyant, jamais un trou silencieux.
    economie = stop("Economie payload retired (#1360 PR3): v2 formes only",
                    call. = FALSE),
    # #1362 PR3 : Milieux n'a plus de payload v1 (trait `forme_commune_v2`,
    # dernier thème classique retiré — compute_payload est supprimé). Les
    # scans génériques qui bouclent sur les thèmes excluent donc
    # explicitement milieux ; un appel direct reste un refus bruyant, jamais
    # un trou silencieux.
    milieux = stop("Milieux payload retired (#1362 PR3): v2 formes only",
                   call. = FALSE),
    # #1363 PR5 : Mobilité n'a plus de payload v1 (le seam est retiré, le
    # Parquet conservé supprimé). Les scans génériques excluent explicitement
    # mobilite ; un appel direct reste un refus bruyant, jamais un trou muet.
    mobilite = stop("Mobilite payload retired (#1363 PR5): v2 formes only",
                    call. = FALSE),
    # #1364 PR3 : Programmes n'a plus de payload v1 (faits publiés comme
    # formes communes v2, seam `publier` retiré, Parquets retenus supprimés).
    # Les scans génériques qui bouclent sur les thèmes excluent donc
    # explicitement programmes ; un appel direct reste un refus bruyant,
    # jamais un trou silencieux.
    programmes = stop("Programmes payload retired (#1364 PR3): v2 formes only",
                       call. = FALSE)
  )
}

lire_faits_producteur_fixture <- function(
    theme, kind,
    public = file.path(pkgload::pkg_path(), "..", "public", "data")) {
  if (!kind %in% c("indicateurs", "histoires"))
    stop("Producer fixture kind must be 'indicateurs' or 'histoires'", call.=FALSE)
  payload <- payload_producteur_fixture(theme, public)
  value <- payload[[kind]]
  if (is.null(value))
    stop("Producer fixture has no ", kind, " table for theme ", theme, call.=FALSE)
  value
}

lire_indicateurs_producteur_fixture <- function(theme, public = file.path(
    pkgload::pkg_path(), "..", "public", "data")) {
  lire_faits_producteur_fixture(theme, "indicateurs", public)
}

territoires_producteur_fixture <- function(themes, public = file.path(
    pkgload::pkg_path(), "..", "public", "data")) {
  canonical <- nanoparquet::read_parquet(file.path(public, "territoires.parquet"))
  tables <- lapply(themes, function(theme)
    payload_producteur_fixture(theme, public)$territoires)
  tables <- Filter(is.data.frame, tables)
  id_column <- if ("territoire" %in% names(canonical)) "territoire" else "code"
  if (id_column == "code") names(canonical)[names(canonical) == "code"] <- "territoire"
  tables <- lapply(tables, function(table) {
    if (!"territoire" %in% names(table) && "code" %in% names(table))
      names(table)[names(table) == "code"] <- "territoire"
    table
  })
  combined <- dplyr::bind_rows(canonical, tables)
  combined <- combined[!duplicated(as.character(combined$territoire)), , drop=FALSE]
  rownames(combined) <- NULL
  combined
}
