# ParamBlock des scripts PowerShell du dépôt (#1381 follow-up).
# Le bug d'origine : dans scripts/set-data-acl.ps1, $ErrorActionPreference
# précédait param(...) — qui n'est donc pas la première instruction et a été
# parsé comme une COMMANDE nommée « param » (ParamBlock null), si bien que le
# script échouait à l'exécution alors qu'un simple contrôle de parsing
# passait. Ce test parse CHAQUE .ps1 de scripts/ et pipeline/scripts/ avec le
# parseur PowerShell et exige, pour tout script qui déclare un param() de
# niveau script (param en tête de ligne, ou commande « param » au niveau
# script), un ParamBlock non null.
#
# Les param() de FONCTION (modules dot-sourcés comme heavy-test-lock.ps1)
# ne sont pas des ParamBlock de script et ne déclenchent pas l'exigence.
# Windows uniquement (powershell requis pour le parseur).

test_that("chaque param() de script a un ParamBlock non null (#1381)", {
  skip_if_not(.Platform$OS.type == "windows", "Windows uniquement")
  skip_if_not(nzchar(Sys.which("powershell")), "powershell introuvable")

  racine_repo <- normalizePath(file.path(pkgload::pkg_path(), ".."),
                               winslash = "/", mustWork = TRUE)
  fichiers <- sort(c(
    list.files(file.path(racine_repo, "scripts"),
               pattern = "\\.ps1$", full.names = TRUE),
    list.files(file.path(racine_repo, "pipeline", "scripts"),
               pattern = "\\.ps1$", full.names = TRUE)
  ))
  expect_true(length(fichiers) >= 2L)
  expect_true(any(grepl("set-data-acl\\.ps1$", fichiers)))

  harnais <- tempfile(fileext = ".ps1")
  on.exit(unlink(harnais), add = TRUE)
  writeLines(c(
    "$ErrorActionPreference = 'Stop'",
    sprintf("$files = @(%s)", paste0("'", fichiers, "'", collapse = ", ")),
    "foreach ($file in $files) {",
    "  $tokens = $null; $errors = $null",
    "  $ast = [System.Management.Automation.Language.Parser]::ParseFile($file, [ref]$tokens, [ref]$errors)",
    "  if ($errors.Count) { throw \"parse errors in $file : $($errors | Out-String)\" }",
    "  $texte = Get-Content -LiteralPath $file -Raw",
    "  $declareParam = $texte -match '(?m)^param\\s*\\('",
    "  $commandesParam = @($ast.FindAll({ param($noeud) $noeud -is [System.Management.Automation.Language.CommandAst] -and $noeud.CommandName -eq 'param' }, $true))",
    "  if (($declareParam -or $commandesParam.Count -gt 0) -and $null -eq $ast.ParamBlock) { throw \"param( declared but ParamBlock is null (param must be the first statement): $file\" }",
    "  Write-Output ('PARAMBLOCK OK ' + [IO.Path]::GetFileName($file))",
    "}",
    "'paramblock-checked'"
  ), harnais)

  sortie <- suppressWarnings(system2(
    "powershell",
    c("-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
      shQuote(harnais)),
    stdout = TRUE, stderr = TRUE))
  statut <- attr(sortie, "status")
  if (is.null(statut)) statut <- 0L
  expect_identical(statut, 0L, info = paste(sortie, collapse = "\n"))
  expect_identical(sum(grepl("^PARAMBLOCK OK ", sortie)),
                   length(fichiers))
  expect_true(any(grepl("paramblock-checked", sortie, fixed = TRUE)))
})
