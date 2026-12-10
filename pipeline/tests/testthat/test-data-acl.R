# Protection ACL du cache (issue #1381) ------------------------------------------
# Le test de la protection ELLE-MÊME, sans jamais toucher aux vraies données :
# un dossier temporaire reçoit EXACTEMENT l'ACE que scripts/set-data-acl.ps1
# applique à data/raw — Everyone DENY (OI)(CI)(DE,DC) — puis le test vérifie
# les gestes réels des writers : création OK, suppression refusée, réécriture
# par troncature OK, move-in depuis un staging extérieur OK, rename par-dessus
# un existant refusé, suppression récursive bloquée. Le teardown retire le
# Deny AVANT tout nettoyage. Windows uniquement (icacls) ; dossier temporaire
# uniquement — aucun chemin réel n'est jamais passé à icacls ici.

test_that("le verrou hérité protège les fichiers contre la suppression (#1381)", {
  skip_if_not(.Platform$OS.type == "windows", "ACL Windows uniquement")
  skip_if(identical(Sys.which("icacls"), ""), "icacls introuvable")

  racine <- tempfile("acl-1381-")
  bloque <- file.path(racine, "raw")
  staging <- file.path(racine, "staging")
  dir.create(bloque, recursive = TRUE)
  dir.create(staging, recursive = TRUE)

  applique <- system2("icacls", c(bloque, "/deny", "*S-1-1-0:(OI)(CI)(DE,DC)"),
                      stdout = TRUE, stderr = TRUE)
  statut_applique <- attr(applique, "status")
  if (is.null(statut_applique)) statut_applique <- 0L
  on.exit({
    # Le teardown retire le Deny AVANT de supprimer l'arbre temporaire.
    system2("icacls", c(bloque, "/remove:d", "*S-1-1-0"),
            stdout = FALSE, stderr = FALSE)
    unlink(racine, recursive = TRUE)
  }, add = TRUE)
  expect_equal(statut_applique, 0L)

  # Création dans l'arbre verrouillé : OK.
  fichier <- file.path(bloque, "fichier.txt")
  writeLines("contenu", fichier)
  expect_true(file.exists(fichier))

  # Suppression du fichier : refusée, le fichier reste intact.
  expect_false(suppressWarnings(file.remove(fichier)))
  expect_true(file.exists(fichier))
  expect_identical(readLines(fichier), "contenu")

  # Réécriture par troncature (Write, pas Delete) : toujours possible.
  writeLines("autre", fichier)
  expect_identical(readLines(fichier), "autre")

  # Move-in d'un fichier NEUF depuis le staging extérieur : OK.
  neuf <- file.path(staging, "neuf.txt")
  writeLines("neuf", neuf)
  expect_true(file.rename(neuf, file.path(bloque, "neuf.txt")))
  expect_true(file.exists(file.path(bloque, "neuf.txt")))

  # Rename PAR-DESSUS un existant : refusé, les deux côtés intacts.
  doublon <- file.path(staging, "doublon.txt")
  writeLines("doublon", doublon)
  expect_false(suppressWarnings(file.rename(doublon, fichier)))
  expect_identical(readLines(fichier), "autre")
  expect_true(file.exists(doublon))

  # Suppression récursive de l'arbre verrouillé : bloquée, arbre présent.
  expect_equal(unlink(bloque, recursive = TRUE), 1L)
  expect_true(dir.exists(bloque))
  expect_true(file.exists(fichier))

  # Après retrait du Deny (/remove:d, la voie -Remove du script) : la
  # suppression redevient possible.
  retire <- system2("icacls", c(bloque, "/remove:d", "*S-1-1-0"),
                    stdout = TRUE, stderr = TRUE)
  statut_retire <- attr(retire, "status")
  if (is.null(statut_retire)) statut_retire <- 0L
  expect_equal(statut_retire, 0L)
  expect_true(file.remove(fichier))
})
