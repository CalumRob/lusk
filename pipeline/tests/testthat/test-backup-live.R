# scripts/backup-live.ps1 (#1267): every live operation ends with a copy of the
# live database on the PC. The script deletes nothing, the backup folder and
# restore-test database are pinned, and the dump is checked with pg_restore.

backup_live_script <- function() {
  file.path(pkgload::pkg_path(), "..", "scripts", "backup-live.ps1")
}

run_backup_powershell <- function(path, arguments = character()) {
  sortie <- suppressWarnings(system2("powershell", c("-NoProfile",
    "-ExecutionPolicy", "Bypass", "-File", shQuote(path), arguments),
    stdout = TRUE, stderr = TRUE))
  status <- attr(sortie, "status")
  if (is.null(status)) status <- 0L
  list(status = status, output = sortie)
}

test_that("backup-live.ps1 is pinned to the PC backup folder and check database", {
  path <- backup_live_script()
  expect_true(file.exists(path))
  source <- paste(readLines(path, warn = FALSE), collapse = "\n")

  for (token in c(
    "$script:BackupDir = 'E:\\Backups\\lusk'",
    "$script:CheckDatabase = 'lusk_it_backup_check'",
    "$script:IdentityFile = Join-Path $HOME '.ssh\\lusk_backup'",
    "$script:PgRestore = 'E:\\Program Files\\PostgreSQL\\18\\bin\\pg_restore.exe'",
    "calum@calum-pi",
    "'--', $PiTarget",
    "^[A-Za-z0-9._][A-Za-z0-9._@:-]*$",
    "'--list'",
    "'--clean'",
    "'--if-exists'",
    "'--no-owner'",
    "'--no-privileges'",
    "current_database()",
    "'-w'",
    "'-h', $script:LocalHost",
    "'-p', $script:LocalPort",
    "'-U', $script:LocalRole",
    "'-d', $script:CheckDatabase",
    "SetEnvironmentVariable('PGPASSFILE', $null, 'Process')",
    "resource_publication",
    "territory_reference",
    "cellule_",
    "$finalPath.partial",
    "Move-Item -LiteralPath $partialPath",
    "Start-Process -FilePath $ssh.Source",
    "-DumpSource",
    "Add-Content -LiteralPath $script:LogPath",
    "Get-FileHash",
    "sha256"
  )) {
    expect_match(source, token, fixed = TRUE, info = token)
  }

  for (forbidden in c("Remove-Item", "Clear-Content", "Invoke-Expression",
                      "iex", "cmd /c", "powershell -Command",
                      "Set-Content", "Out-File", "[IO.File]::Delete")) {
    expect_false(grepl(forbidden, source, fixed = TRUE), info = forbidden)
  }
  expect_false(grepl("\\brmdir?\\b|\\bdel\\b|\\brm\\b", source, ignore.case = TRUE))
  # The database is created once by the owner; the script never creates/drops it.
  expect_false(grepl("\\bcreatedb\\b|\\bdropdb\\b", source, ignore.case = TRUE))
  expect_false(grepl("\\bcreate\\s+database\\b|\\bdrop\\s+database\\b", source,
                     ignore.case = TRUE))
  # libpq reads the default passfile; the script never does and holds no password.
  expect_false(grepl("PGPASSWORD", source, fixed = TRUE))
  expect_false(grepl("pgpass\\.conf", source, ignore.case = TRUE))
  expect_false(grepl("APPDATA", source, fixed = TRUE))
  # Never overwrite a completed dump/partial file.
  expect_false(grepl("(Move-Item|Copy-Item)[^\\r\\n]*-Force", source,
                     ignore.case = TRUE))
  # The key is a constant, not a parameter.
  param_block <- regmatches(source, regexpr("(?s)param\\(.*?\\)", source,
                                            perl = TRUE))
  expect_length(param_block, 1L)
  expect_false(grepl("IdentityFile", param_block, fixed = TRUE))
})

test_that("backup-live.ps1 parses under Windows PowerShell 5.1", {
  skip_if_not(.Platform$OS.type == "windows")
  skip_if_not(nzchar(Sys.which("powershell")))
  path <- backup_live_script()
  harness <- tempfile(fileext = ".ps1")
  on.exit(unlink(harness), add = TRUE)
  writeLines(c(
    "$ErrorActionPreference = 'Stop'",
    sprintf("$tokens = $null; $errors = $null; [void][System.Management.Automation.Language.Parser]::ParseFile('%s', [ref]$tokens, [ref]$errors)",
            path),
    "if ($errors.Count) { throw ($errors | Out-String) }",
    "'parsed'"
  ), harness)
  parsed <- run_backup_powershell(harness)
  expect_identical(parsed$status, 0L,
                   info = paste(parsed$output, collapse = "\n"))
  expect_true(any(grepl("parsed", parsed$output, fixed = TRUE)))
})

test_that("an edited backup folder is refused before anything is written", {
  skip_if_not(.Platform$OS.type == "windows")
  skip_if_not(nzchar(Sys.which("powershell")))
  scratch <- tempfile("backup-live-")
  dir.create(scratch)
  on.exit(unlink(scratch, recursive = TRUE), add = TRUE)
  original <- readLines(backup_live_script(), warn = FALSE)
  edited <- sub("$script:BackupDir = 'E:\\Backups\\lusk'",
                "$script:BackupDir = 'E:\\Temp\\wrong-backup-live'",
                original, fixed = TRUE)
  expect_true(any(edited != original))
  edited_script <- file.path(scratch, "backup-live.ps1")
  writeLines(edited, edited_script)
  result <- run_backup_powershell(edited_script, c(
    "-DumpSource", shQuote(file.path(scratch, "missing.dump"))))
  expect_true(result$status != 0L,
              info = paste(result$output, collapse = "\n"))
  expect_true(any(grepl("Refusing: backup folder must be E:\\Backups\\lusk",
                        result$output, fixed = TRUE)))
})
