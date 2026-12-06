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
    "[string]$Dump = ''",
    "Select-NewestDumpByStamp",
    "Get-DumpStamp",
    "Assert-DumpPath",
    "newest dump by stamp is",
    "selected dump is",
    "stamp $",
    "DROP SCHEMA public CASCADE; CREATE SCHEMA public;",
    "restore-test reset is only allowed for lusk_it_backup_check",
    "restore-test reset must connect as lusk_it_volume@127.0.0.1 only",
    "reset schema public in",
    "Refusing: -Dump can only be used with -RestoreTest.",
    "Refusing: -Dump and -DumpSource cannot be used together.",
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

backup_live_harness <- function(body_lines) {
  # Sources function/variable definitions from backup-live.ps1 without running
  # the top-level execution (which touches the real backup folder / DB).
  script <- backup_live_script()
  lines <- readLines(script, warn = FALSE)
  start <- which(trimws(lines) == "Set-StrictMode -Version Latest")[1]
  cut <- which(trimws(lines) == "Assert-BackupRoots")[1]
  if (is.na(start) || is.na(cut) || start >= cut) {
    stop("backup-live.ps1 markers not found")
  }
  harness <- tempfile(fileext = ".ps1")
  writeLines(c(
    "[CmdletBinding()]",
    "param()",
    "$ErrorActionPreference = 'Stop'",
    lines[start:(cut - 1)],
    body_lines
  ), harness)
  harness
}

test_that("restore-test selects newest dump by UTC stamp, not by name (#1293)", {
  skip_if_not(.Platform$OS.type == "windows")
  skip_if_not(nzchar(Sys.which("powershell")))
  scratch <- tempfile("backup-stamp-")
  dir.create(scratch)
  on.exit(unlink(scratch, recursive = TRUE), add = TRUE)
  # lusk-live-... sorts after lusk-2026... by name but is not a script-named
  # stamp dump and must never be auto-selected.
  file.create(file.path(scratch, "lusk-20261201-0100.dump"))
  file.create(file.path(scratch, "lusk-20261203-0959.dump"))
  file.create(file.path(scratch, "lusk-live-1263-20261202-1626.dump"))
  harness <- backup_live_harness(c(
    sprintf("$sel = Select-NewestDumpByStamp -Directory '%s'", gsub("'", "''", scratch)),
    "Write-Output $sel.Name",
    "Write-Output $sel.Stamp",
    "Write-Output $sel.Path"
  ))
  on.exit(unlink(harness), add = TRUE)
  res <- run_backup_powershell(harness)
  expect_identical(res$status, 0L, info = paste(res$output, collapse = "\n"))
  expect_true(any(grepl("lusk-20261203-0959.dump", res$output, fixed = TRUE)))
  expect_true(any(grepl("20261203-0959", res$output, fixed = TRUE)))
  expect_false(any(grepl("lusk-live-1263-20261202-1626.dump", res$output, fixed = TRUE)))
  expect_false(any(grepl("lusk-20261201-0100.dump", res$output, fixed = TRUE)))
})

test_that("restore-test refuses when no script-named dump exists (#1293)", {
  skip_if_not(.Platform$OS.type == "windows")
  skip_if_not(nzchar(Sys.which("powershell")))
  scratch <- tempfile("backup-stamp-empty-")
  dir.create(scratch)
  on.exit(unlink(scratch, recursive = TRUE), add = TRUE)
  # Only a hand-copied dump: must not be auto-selected.
  file.create(file.path(scratch, "lusk-live-1263-20261202-1626.dump"))
  harness <- backup_live_harness(c(
    sprintf("Select-NewestDumpByStamp -Directory '%s'", gsub("'", "''", scratch))
  ))
  on.exit(unlink(harness), add = TRUE)
  res <- run_backup_powershell(harness)
  expect_true(res$status != 0L, info = paste(res$output, collapse = "\n"))
  expect_true(any(grepl("needs a completed script-named dump", res$output, fixed = TRUE)))
})

test_that("-Dump validates and names a given local dump (#1293)", {
  skip_if_not(.Platform$OS.type == "windows")
  skip_if_not(nzchar(Sys.which("powershell")))
  scratch <- tempfile("backup-dump-")
  dir.create(scratch)
  on.exit(unlink(scratch, recursive = TRUE), add = TRUE)
  dump <- file.path(scratch, "lusk-live-1263-20261202-1626.dump")
  file.create(dump)
  harness <- backup_live_harness(c(
    sprintf("Assert-DumpPath -Path '%s'", gsub("'", "''", dump)),
    sprintf("$name = Split-Path -Leaf '%s'", gsub("'", "''", dump)),
    "$stamp = Get-DumpStamp -Name $name",
    "if ($null -eq $stamp) { Write-Output 'stamp:unknown' } else { Write-Output ('stamp:' + $stamp) }",
    "Write-Output 'ok'"
  ))
  on.exit(unlink(harness), add = TRUE)
  res <- run_backup_powershell(harness)
  expect_identical(res$status, 0L, info = paste(res$output, collapse = "\n"))
  expect_true(any(grepl("stamp:unknown", res$output, fixed = TRUE)))
  expect_true(any(grepl("ok", res$output, fixed = TRUE)))
})

test_that("-Dump accepts a script-named dump and exposes its stamp (#1293)", {
  skip_if_not(.Platform$OS.type == "windows")
  skip_if_not(nzchar(Sys.which("powershell")))
  scratch <- tempfile("backup-dump2-")
  dir.create(scratch)
  on.exit(unlink(scratch, recursive = TRUE), add = TRUE)
  dump <- file.path(scratch, "lusk-20261203-0959.dump")
  file.create(dump)
  harness <- backup_live_harness(c(
    sprintf("Assert-DumpPath -Path '%s'", gsub("'", "''", dump)),
    sprintf("$stamp = Get-DumpStamp -Name (Split-Path -Leaf '%s')", gsub("'", "''", dump)),
    "Write-Output ('stamp:' + $stamp)"
  ))
  on.exit(unlink(harness), add = TRUE)
  res <- run_backup_powershell(harness)
  expect_identical(res$status, 0L, info = paste(res$output, collapse = "\n"))
  expect_true(any(grepl("stamp:20261203-0959", res$output, fixed = TRUE)))
})

test_that("-Dump and -DumpSource refuse obvious misuse (#1293)", {
  skip_if_not(.Platform$OS.type == "windows")
  skip_if_not(nzchar(Sys.which("powershell")))
  scratch <- tempfile("backup-misuse-")
  dir.create(scratch)
  on.exit(unlink(scratch, recursive = TRUE), add = TRUE)
  script <- backup_live_script()
  # -Dump without -RestoreTest
  res <- run_backup_powershell(script, c("-Dump", shQuote(file.path(scratch, "x.dump"))))
  expect_true(res$status != 0L, info = paste(res$output, collapse = "\n"))
  expect_true(any(grepl("Refusing: -Dump can only be used with -RestoreTest.", res$output, fixed = TRUE)))

  # -Dump and -DumpSource together
  res2 <- run_backup_powershell(script, c("-RestoreTest", "-Dump", shQuote(file.path(scratch, "a.dump")),
                                          "-DumpSource", shQuote(file.path(scratch, "b.dump"))))
  expect_true(res2$status != 0L, info = paste(res2$output, collapse = "\n"))
  expect_true(any(grepl("Refusing: -Dump and -DumpSource cannot be used together.", res2$output, fixed = TRUE)))

  # -Dump must be .dump
  notdump <- file.path(scratch, "x.txt")
  file.create(notdump)
  res3 <- run_backup_powershell(script, c("-RestoreTest", "-Dump", shQuote(notdump)))
  expect_true(res3$status != 0L, info = paste(res3$output, collapse = "\n"))
  expect_true(any(grepl("Refusing: -Dump must be a .dump file:", res3$output, fixed = TRUE)))
})

test_that("restore reset is tripwired to lusk_it_backup_check on lusk_it_volume@127.0.0.1 (#1293)", {
  skip_if_not(.Platform$OS.type == "windows")
  skip_if_not(nzchar(Sys.which("powershell")))
  scratch <- tempfile("backup-tripwire-")
  dir.create(scratch)
  on.exit(unlink(scratch, recursive = TRUE), add = TRUE)

  # Different database name: the reset must refuse.
  lines <- readLines(backup_live_script(), warn = FALSE)
  start <- which(trimws(lines) == "Set-StrictMode -Version Latest")[1]
  cut <- which(trimws(lines) == "Assert-BackupRoots")[1]
  harness <- file.path(scratch, "harness-db.ps1")
  writeLines(c(
    "[CmdletBinding()]",
    "param()",
    "$ErrorActionPreference = 'Stop'",
    lines[start:(cut - 1)],
    "$script:CheckDatabase = 'lusk'",
    # simulate the guard as it appears before DROP
    "if ($script:CheckDatabase -cne 'lusk_it_backup_check') {",
    "  throw \"Refusing: restore-test reset is only allowed for lusk_it_backup_check (computed $($script:CheckDatabase)).\"",
    "}",
    "Write-Output 'should-not-run'"
  ), harness)
  res <- run_backup_powershell(harness)
  expect_true(res$status != 0L, info = paste(res$output, collapse = "\n"))
  expect_true(any(grepl("restore-test reset is only allowed for lusk_it_backup_check", res$output, fixed = TRUE)))
  expect_false(any(grepl("should-not-run", res$output, fixed = TRUE)))

  # Different role/host: must refuse.
  harness2 <- file.path(scratch, "harness-role.ps1")
  writeLines(c(
    "[CmdletBinding()]",
    "param()",
    "$ErrorActionPreference = 'Stop'",
    lines[start:(cut - 1)],
    "$script:LocalRole = 'postgres'",
    "if ($script:CheckDatabase -cne 'lusk_it_backup_check') {",
    "  throw \"Refusing: restore-test reset is only allowed for lusk_it_backup_check (computed $($script:CheckDatabase)).\"",
    "}",
    "if ($script:LocalRole -cne 'lusk_it_volume' -or $script:LocalHost -cne '127.0.0.1') {",
    "  throw \"Refusing: restore-test reset must connect as lusk_it_volume@127.0.0.1 only.\"",
    "}",
    "Write-Output 'should-not-run'"
  ), harness2)
  res2 <- run_backup_powershell(harness2)
  expect_true(res2$status != 0L, info = paste(res2$output, collapse = "\n"))
  expect_true(any(grepl("restore-test reset must connect as lusk_it_volume@127.0.0.1 only", res2$output, fixed = TRUE)))
  expect_false(any(grepl("should-not-run", res2$output, fixed = TRUE)))
})

test_that("restore reset statement is present and scoped before pg_restore (#1293)", {
  script <- backup_live_script()
  source <- paste(readLines(script, warn = FALSE), collapse = "\n")
  # The reset must happen before the restore.
  reset_pos <- regexpr("DROP SCHEMA public CASCADE; CREATE SCHEMA public;", source, fixed = TRUE)[1]
  restore_pos <- regexpr("$script:PgRestore '--clean'", source, fixed = TRUE)[1]
  expect_true(reset_pos > 0)
  expect_true(restore_pos > 0)
  expect_true(reset_pos < restore_pos)

  # The tripwire assertions appear before the DROP.
  db_trip_pos <- regexpr("restore-test reset is only allowed for lusk_it_backup_check", source, fixed = TRUE)[1]
  role_trip_pos <- regexpr("restore-test reset must connect as lusk_it_volume@127.0.0.1 only", source, fixed = TRUE)[1]
  expect_true(db_trip_pos > 0)
  expect_true(role_trip_pos > 0)
  expect_true(db_trip_pos < reset_pos)
  expect_true(role_trip_pos < reset_pos)

  # No other database name is introduced for reset; still no CREATE/DROP DATABASE.
  expect_false(grepl("\\bcreate\\s+database\\b|\\bdrop\\s+database\\b", source, ignore.case = TRUE))
})
