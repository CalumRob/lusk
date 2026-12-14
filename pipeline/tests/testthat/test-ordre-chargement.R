# test-ordre-chargement ---------------------------------------------------------
# Règle d'ordre de chargement (revue #1439, ajout owner 2026-12-14) : le code
# de premier niveau de pipeline/R ne définit que des fonctions et des
# constantes littérales autonomes ; tout objet dérivé d'un objet défini dans
# un autre fichier est une fonction calculée à l'appel (précédent :
# sources_registre()). Le chargement du paquet est alphabétique et ne doit
# jamais compter : un renommage de fichier (P1–P6) ne doit pas casser le
# chargement. Ce test source CHAQUE fichier seul, dans un environnement frais
# dont le parent est baseenv() (plus les rares liaisons des imports du
# namespace, copiées telles quelles) : une référence DIRECTE de premier niveau
# à l'objet d'un autre fichier y échoue en nommant le fichier et le symbole.
# Limites connues (revue #1439, sondées par mutants) : un repli gardé par
# exists(), un échec avalé par tryCatch, ou une lecture via
# get(envir = asNamespace(...)) dans le namespace déjà chargé ÉCHAPPENT à ce
# test — formes délibérées qu'aucun code de premier niveau ne pratique
# aujourd'hui et que la règle interdit d'écrire au chargement.
# La règle est aussi écrite dans AGENTS.md (section R pipeline).

test_that("chaque fichier de pipeline/R se charge seul, sans objet d'un autre fichier", {
  racine <- pkgload::pkg_path()
  fichiers <- sort(list.files(file.path(racine, "R"), pattern = "\\.R$",
                              full.names = TRUE))
  expect_true(length(fichiers) >= 50L)

  imports <- parent.env(asNamespace("lusk"))
  noms_imports <- ls(imports, all.names = TRUE)

  echecs <- character(0)
  for (fichier in fichiers) {
    env <- new.env(parent = baseenv())
    for (nom in noms_imports) {
      assign(nom, get(nom, envir = imports), envir = env)
    }
    erreur <- tryCatch({
      sys.source(fichier, envir = env)
      NULL
    }, error = function(e) conditionMessage(e))
    if (!is.null(erreur)) {
      echecs <- c(echecs, paste0(basename(fichier), " : ", erreur))
    }
  }

  expect_true(length(echecs) == 0L,
              info = paste0("chargement isolé en échec —\n",
                            paste(echecs, collapse = "\n")))
})
