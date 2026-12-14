# agregats_dpe ------------------------------------------------------------------
# Le bloc DPE de l'ancien bundle habitat (issue #1424 S7 P2) : les DPE étendus
# à tous leurs territoires (`etendre_points`, fichier partagé), puis poids
# bruts A-G / F+G / total par territoire, joints sur le squelette canonique.
# La cible `agregats_dpe` (entrée `dpe` de registre_agregats(),
# ressources_registre.R) via construire_agregats_dpe. La table des vintages
# `vintages_table_dpe` garde son calcul réel (le repli DPE sur le cache,
# `vintages_dpe` ci-dessous). Les définitions de ressources v2 vivent dans
# ressources_dpe.R.

# agreger_dpe_par_territoire --------------------------------------------------
# Les DPE (une ligne par logement-équivalent, `poids`, #16) étendus à tous
# leurs territoires, puis les POIDS BRUTS par étiquette A–G (`dpe_poids_*`),
# leur somme F+G (`dpe_fg_n`, #1356 PR2) et le total (`dpe_n` — la somme des
# poids, le nombre d'équivalents-logements). #1361 PR3 : l'intermédiaire ne
# porte plus les parts v1 (`part`, `part_fg`, `dpe_share_*`) ni leur
# suppression (n < 30) — seuls les poids bruts voyagent, jamais supprimés ;
# la suppression vit dans le Statut de Cellule des builders de ressources
# (ressources_dpe.R), et la part elle-même se dérive côté app des
# Composantes (F + G sur le total, A + B + C de même). Un territoire sans
# DPE reçoit n = 0 et des poids 0 (une absence est une observation de zéro).
agreger_dpe_par_territoire <- function(dpe, communes) {
  longs <- etendre_points(dpe, communes, "code_insee_ban")

  totaux <- longs %>%
    dplyr::group_by(territoire) %>%
    dplyr::summarise(n = sum(poids), .groups = "drop")
  parts <- longs %>%
    dplyr::group_by(territoire, etiquette_dpe) %>%
    dplyr::summarise(p = sum(poids), .groups = "drop")

  codes <- sort(unique(c(totaux$territoire, communes$code,
                         communes$epci, communes$departement, "53")))

  # les poids bruts par niveau : les étiquettes manquantes d'un territoire
  # (aucun DPE F, etc.) comptent 0 — l'ordre des colonnes suit la
  # complétion A–G, jamais un tri deviné. Ce sont les numérateurs
  # composables de distribution_dpe.
  poids <- parts %>%
    tidyr::complete(
      territoire = codes, etiquette_dpe = c("A", "B", "C", "D", "E", "F", "G"),
      fill = list(p = 0)
    ) %>%
    tidyr::pivot_wider(
      id_cols = "territoire",
      names_from = etiquette_dpe,
      values_from = p,
      names_prefix = "dpe_poids_"
    )

  # F+G : la somme des deux queues, depuis les poids bruts (le numérateur
  # composable de part_passoires).
  fg <- poids %>%
    dplyr::transmute(
      territoire,
      dpe_fg_n = dpe_poids_F + dpe_poids_G
    )

  # un territoire sans DPE reçoit n = 0 (une absence est une observation
  # de zéro)
  tibble::tibble(territoire = codes) %>%
    dplyr::left_join(totaux, by = "territoire") %>%
    dplyr::left_join(poids, by = "territoire") %>%
    dplyr::left_join(fg, by = "territoire") %>%
    dplyr::mutate(n = dplyr::coalesce(n, 0L)) %>%
    dplyr::rename(code = territoire, dpe_n = n)
}

# construire_agregats_dpe --------------------------------------------------------
# Une ligne par territoire du squelette canonique fourni + les colonnes DPE
# (poids A-G, dpe_fg_n, dpe_n) jointes par code. Issue #1424 S7 P2 : le
# référentiel des communes de l'extension vient des lignes `commune` du
# squelette canonique (code/epci/departement) — voir agregats_prix_dvf.R.
construire_agregats_dpe <- function(dpe, squelette) {
  communes <- squelette[squelette$type == "commune", , drop = FALSE]
  dplyr::left_join(
    squelette,
    agreger_dpe_par_territoire(dpe, communes),
    by = "code"
  )
}
