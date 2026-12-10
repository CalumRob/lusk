# helper-garde-v2 -----------------------------------------------------------------
# La garde locale des tests v2 en base (palier 2 + palier lent volume), en UN
# seul endroit : hôte ∈ {127.0.0.1, localhost} ET base `lusk_it_*`, sinon
# refus dur. Le code de production n'a AUCUNE garde de ce type (le publish
# vivant de l'owner vise lusk_v2). Aucune valeur de mot de passe ici : la
# connexion passe par libpq et le passfile de test par défaut de l'owner —
# ce code ne positionne jamais PGPASSFILE (les agents ne le pointent jamais
# sur pgpass-prod.conf).

v2_garde_locale <- function() {
  testthat::skip_if_not(identical(Sys.getenv("LUSK_V2_TEST_DB"), "1"),
                        "LUSK_V2_TEST_DB=1 requis (base locale lusk_it_v2)")
  hote <- Sys.getenv("LUSK_V2_HOST", "127.0.0.1")
  base <- Sys.getenv("LUSK_V2_DB", "lusk_it_v2")
  if (!hote %in% c("127.0.0.1", "localhost") || !grepl("^lusk_it_", base)) {
    stop("Refus tests v2 locaux : hôte local et base lusk_it_* requis, reçu ",
         hote, "/", base, call. = FALSE)
  }
  Sys.setenv(LUSK_V2_HOST = hote,
             LUSK_V2_PORT = Sys.getenv("LUSK_V2_PORT", "5432"),
             LUSK_V2_DB = base,
             LUSK_V2_USER = Sys.getenv("LUSK_V2_USER", "lusk_it_v2"))
  invisible(TRUE)
}

v2_connexion_test <- function(schema) {
  Sys.setenv(LUSK_V2_SCHEMA = schema)
  connexion_v2()
}
