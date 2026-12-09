# graphe_cron ------------------------------------------------------------------
# Le seam d'entrée du build cron : il invoque le graphe targets et signale
# l'échec par son retour (TRUE = run propre, FALSE = au moins une cible en
# échec). L'appelant traduit le retour en code de sortie.
# L'écriture du rapport de run dans le home v1 est retirée avec la publication
# statique (#1354) : le rapport n'a plus de cible.
executer_graphe_cron <- function() {
  targets::tar_make(callr_function = NULL)
  erreurs <- targets::tar_errored()
  invisible(length(erreurs) == 0)
}
