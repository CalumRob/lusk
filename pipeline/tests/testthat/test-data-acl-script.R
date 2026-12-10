# Le script réel scripts/set-data-acl.ps1, exécuté de bout en bout sur une
# racine TEMPORAIRE via son paramètre de test -RacineData (#1381 follow-up).
# Le bug d'origine : `param()` n'était pas la première instruction du script,
# donc PowerShell le traitait comme une commande (« param : The term 'param'
# is not recognized ») et le script ne tournait jamais — un contrôle de
# parsing seul ne le voit pas (ParamBlock null malgré un fichier parsable).
# Ici on lance le VRAI script (apply, apply idempotent, -Remove) et on vérifie
# l'état réel des ACE. Windows uniquement ; aucun chemin réel n'est touché :
# -RacineData pointe toujours sur le dossier temporaire du test, et le
# teardown retire le Deny AVANT tout nettoyage.

test_that("set-data-acl.ps1 réel applique, ré-applique et retire le verrou sur une racine temporaire (#1381)", {
  skip_if_not(.Platform$OS.type == "windows", "ACL Windows uniquement")
  skip_if_not(nzchar(Sys.which("powershell")), "powershell introuvable")
  skip_if(identical(Sys.which("icacls"), ""), "icacls introuvable")

  racine <- tempfile("acl-script-1381-")
  raw <- file.path(racine, "raw")
  processed <- file.path(racine, "processed")
  dir.create(raw, recursive = TRUE)
  dir.create(processed, recursive = TRUE)

  on.exit({
    # Le teardown retire le Deny AVANT de supprimer l'arbre temporaire.
    for (chemin in c(raw, processed)) {
      system2("icacls", c(chemin, "/remove:d", "*S-1-1-0"),
              stdout = FALSE, stderr = FALSE)
    }
    unlink(racine, recursive = TRUE)
  }, add = TRUE)

  script <- normalizePath(
    file.path(pkgload::pkg_path(), "..", "scripts", "set-data-acl.ps1"),
    winslash = "/", mustWork = TRUE)
  lance_script <- function(remove = FALSE) {
    arguments <- c("-RacineData", shQuote(racine))
    if (remove) arguments <- c(arguments, "-Remove")
    sortie <- suppressWarnings(system2(
      "powershell",
      c("-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
        shQuote(script), arguments),
      stdout = TRUE, stderr = TRUE))
    statut <- attr(sortie, "status")
    if (is.null(statut)) statut <- 0L
    list(sortie = sortie, statut = statut)
  }

  # Compteur indépendant des ACE Everyone Deny (même définition que
  # Test-LockState dans le script) : nombre, droits et drapeaux d'héritage
  # par chemin. L'aide est écrite par le test ; son param() est en première
  # instruction, comme il se doit.
  aide <- tempfile(fileext = ".ps1")
  on.exit(unlink(aide), add = TRUE)
  writeLines(c(
    "param([string]$Paths)",
    "$ErrorActionPreference = 'Stop'",
    "foreach ($path in ($Paths -split ';')) {",
    "  Write-Output ('PATH|' + $path)",
    "  $regles = @((Get-Acl -LiteralPath $path).Access | Where-Object { $_.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Deny -and $_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value -eq 'S-1-1-0' })",
    "  foreach ($regle in $regles) { Write-Output ('RULE|' + [int]$regle.FileSystemRights + '|' + [string]$regle.InheritanceFlags) }",
    "  Write-Output ('COUNT|' + $regles.Count)",
    "}"
  ), aide)
  etat_acl <- function(chemins) {
    sortie <- suppressWarnings(system2(
      "powershell",
      c("-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
        shQuote(aide), "-Paths", shQuote(paste(chemins, collapse = ";"))),
      stdout = TRUE, stderr = TRUE))
    statut <- attr(sortie, "status")
    if (is.null(statut)) statut <- 0L
    expect_identical(statut, 0L, info = paste(sortie, collapse = "\n"))
    sections <- list()
    courant <- NULL
    for (ligne in sortie) {
      if (startsWith(ligne, "PATH|")) {
        courant <- sub("^PATH\\|", "", ligne)
        sections[[courant]] <- character()
      } else if (!is.null(courant)) {
        sections[[courant]] <- c(sections[[courant]], ligne)
      }
    }
    lapply(chemins, function(chemin) {
      lignes <- sections[[chemin]]
      compte <- grep("^COUNT\\|", lignes, value = TRUE)
      regles <- grep("^RULE\\|", lignes, value = TRUE)
      list(
        compte = if (length(compte) == 1L) {
          as.integer(sub("^COUNT\\|", "", compte))
        } else {
          NA_integer_
        },
        drapeaux = sub("^RULE\\|[^|]*\\|", "", regles),
        droits = as.integer(sub("^RULE\\|([^|]*)\\|.*$", "\\1", regles))
      )
    })
  }

  # --- Application du verrou (le script réel, sortie 0, vérification PASS) ---
  application <- lance_script()
  expect_identical(application$statut, 0L,
                   info = paste(application$sortie, collapse = "\n"))
  expect_true(any(grepl("PASS: .*-- inherited", application$sortie)))
  expect_true(any(grepl("PASS: .*-- folder", application$sortie)))

  etats <- etat_acl(c(raw, processed))
  # raw : exactement un Deny hérité (OI+CI), droits Delete + DeleteChild.
  expect_identical(etats[[1L]]$compte, 1L)
  expect_true(grepl("ObjectInherit", etats[[1L]]$drapeaux))
  expect_true(grepl("ContainerInherit", etats[[1L]]$drapeaux))
  expect_true(bitwAnd(etats[[1L]]$droits, 65536L) != 0L)  # Delete (0x10000)
  expect_true(bitwAnd(etats[[1L]]$droits, 64L) != 0L)      # DeleteSubdirectoriesAndFiles (0x40)
  # processed : exactement un Deny sur le dossier seul (aucun héritage).
  expect_identical(etats[[2L]]$compte, 1L)
  expect_identical(etats[[2L]]$drapeaux, "None")

  # Fichier créé dans raw APRÈS l'application : suppression refusée.
  sonde_raw <- file.path(raw, "sonde.txt")
  writeLines("contenu", sonde_raw)
  expect_false(suppressWarnings(file.remove(sonde_raw)))
  expect_true(file.exists(sonde_raw))
  # Fichier dans processed : supprimable (le Deny y est limité au dossier).
  sonde_processed <- file.path(processed, "sonde.txt")
  writeLines("contenu", sonde_processed)
  expect_true(file.remove(sonde_processed))

  # --- Ré-application : idempotente, toujours exactement un Deny ---
  reapplication <- lance_script()
  expect_identical(reapplication$statut, 0L,
                   info = paste(reapplication$sortie, collapse = "\n"))
  etats2 <- etat_acl(c(raw, processed))
  expect_identical(etats2[[1L]]$compte, 1L)
  expect_identical(etats2[[2L]]$compte, 1L)

  # --- Retrait du verrou : plus aucun Deny, la suppression redevient libre ---
  retrait <- lance_script(remove = TRUE)
  expect_identical(retrait$statut, 0L,
                   info = paste(retrait$sortie, collapse = "\n"))
  etats3 <- etat_acl(c(raw, processed))
  expect_identical(etats3[[1L]]$compte, 0L)
  expect_identical(etats3[[2L]]$compte, 0L)
  expect_true(file.remove(sonde_raw))
})
