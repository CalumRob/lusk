# run-volume.ps1 is the only way to run volume experiments (#1253): the local
# lusk_it_volume database only, one vol_* schema dropped in a finally, no
# -Keep, and the script deletes no file or folder.

volume_runner <- function() {
  file.path(pkgload::pkg_path(), "scripts", "run-volume.ps1")
}

run_powershell <- function(path, arguments = character()) {
  sortie <- suppressWarnings(system2("powershell", c("-NoProfile",
    "-ExecutionPolicy", "Bypass", "-File", shQuote(path), arguments),
    stdout = TRUE, stderr = TRUE))
  status <- attr(sortie, "status")
  if (is.null(status)) status <- 0L
  list(status = status, output = sortie)
}

test_that("the volume runner targets only the local volume database", {
  runner <- volume_runner()
  source <- paste(readLines(runner, warn = FALSE), collapse = "\n")
  for (token in c("postgresql://lusk_it_volume@127.0.0.1:5432/lusk_it_volume",
                  "LUSK_VOLUME_DSN", "LUSK_VOLUME_SCHEMA",
                  "E:\\Temp\\opencode\\volume-receipts",
                  "E:\\Temp\\opencode\\volume-probe",
                  "HeavyTestMutexName", "20GB", "5GB", "200MB",
                  "$env:PYTHONDONTWRITEBYTECODE = '1'",
                  "Assert-VolumeScript", "script_sha256", "RENV_PATHS_LIBRARY",
                  "& Rscript $volumeScript @ScriptArgs",
                  "& $python.Source $volumeScript @ScriptArgs",
                  "Refusing: the default passfile holds a non-test entry"))
    expect_match(source, token, fixed = TRUE, info = token)
  for (forbidden in c("192.168.1.120", "lusk_it_contract", "lusk_rehearsal",
                      "LUSK_VOLUME_WORKDIR", "Remove-Item", "$Keep",
                      "Invoke-Expression", "cmd /c", "powershell -Command"))
    expect_false(grepl(forbidden, source, fixed = TRUE), info = forbidden)
  expect_false(grepl("\\biex\\b", source, ignore.case = TRUE))
  expect_false(grepl("volume-work", source, fixed = TRUE))

  skip_if_not(.Platform$OS.type == "windows")
  skip_if_not(nzchar(Sys.which("powershell")))
  harness <- tempfile(fileext = ".ps1")
  on.exit(unlink(harness), add = TRUE)
  writeLines(c(
    "$ErrorActionPreference = 'Stop'",
    sprintf("$tokens = $null; $errors = $null; [void][System.Management.Automation.Language.Parser]::ParseFile('%s', [ref]$tokens, [ref]$errors)",
            runner),
    "if ($errors.Count) { throw ($errors | Out-String) }",
    "'parsed'"
  ), harness)
  parsed <- run_powershell(harness)
  expect_identical(parsed$status, 0L, info = paste(parsed$output, collapse = "\n"))
  expect_true(any(grepl("parsed", parsed$output, fixed = TRUE)))
})

test_that("a volume runner edited to another target refuses before connecting", {
  skip_if_not(.Platform$OS.type == "windows")
  skip_if_not(nzchar(Sys.which("powershell")))
  scratch_dir <- tempfile("volume-scratch-")
  dir.create(scratch_dir)
  on.exit(unlink(c(scratch, scratch_dir), recursive = TRUE), add = TRUE)
  scratch <- file.path(scratch_dir, "run-volume.ps1")
  file.copy(file.path(pkgload::pkg_path(), "scripts", "heavy-test-lock.ps1"),
            scratch_dir, overwrite = TRUE)
  lines <- readLines(volume_runner(), warn = FALSE)
  edited <- sub("Host     = '127.0.0.1'", "Host     = '192.168.1.120'", lines,
                fixed = TRUE)
  expect_true(any(edited != lines))
  writeLines(edited, scratch)
  # No passfile either: reaching it would prove the target guard was bypassed.
  appdata <- tempfile("volume-appdata-")
  dir.create(appdata)
  on.exit(unlink(appdata, recursive = TRUE), add = TRUE)
  withr::local_envvar(APPDATA = appdata)
  remonte <- run_powershell(scratch, "-SelfCheck")
  expect_true(remonte$status != 0L, info = paste(remonte$output, collapse = "\n"))
  expect_true(any(grepl("Refusing: volume experiments target only",
                        remonte$output, fixed = TRUE)))
  expect_false(any(grepl("passfile", remonte$output, ignore.case = TRUE)))
  expect_false(any(grepl("Heavy-run lock acquired", remonte$output, fixed = TRUE)))
})

test_that("a passfile with a non-test entry is refused before any database work", {
  skip_if_not(.Platform$OS.type == "windows")
  skip_if_not(nzchar(Sys.which("powershell")))
  appdata <- tempfile("volume-appdata-")
  dir.create(file.path(appdata, "PostgreSQL"), recursive = TRUE)
  on.exit(unlink(appdata, recursive = TRUE), add = TRUE)
  writeLines("127.0.0.1:5432:lusk:lusk_publisher:secret",
             file.path(appdata, "PostgreSQL", "pgpass.conf"))
  withr::local_envvar(APPDATA = appdata)
  refus <- run_powershell(volume_runner(), "-SelfCheck")
  expect_true(refus$status != 0L, info = paste(refus$output, collapse = "\n"))
  expect_true(any(grepl("Refusing: the default passfile holds a non-test entry",
                        refus$output, fixed = TRUE)))
  expect_false(any(grepl("Heavy-run lock acquired", refus$output, fixed = TRUE)))
})

test_that("the volume runner takes exactly one of -SelfCheck or -Script", {
  skip_if_not(.Platform$OS.type == "windows")
  skip_if_not(nzchar(Sys.which("powershell")))
  cases <- list(
    list(arguments = character(),
         message = "Refusing: pass -SelfCheck or -Script"),
    list(arguments = c("-SelfCheck", "-Script", "probe.py"),
         message = "Refusing: -SelfCheck takes no -Script"),
    list(arguments = c("-ScriptArgs", "x"),
         message = "Refusing: pass -SelfCheck or -Script"))
  for (case in cases) {
    refus <- run_powershell(volume_runner(), case$arguments)
    expect_true(refus$status != 0L, info = paste(refus$output, collapse = "\n"))
    expect_true(any(grepl(case$message, refus$output, fixed = TRUE)),
                info = case$message)
  }
})

test_that("the volume runner refuses a script it may not execute", {
  skip_if_not(.Platform$OS.type == "windows")
  skip_if_not(nzchar(Sys.which("powershell")))
  appdata <- tempfile("volume-appdata-")
  dir.create(file.path(appdata, "PostgreSQL"), recursive = TRUE)
  on.exit(unlink(appdata, recursive = TRUE), add = TRUE)
  writeLines("127.0.0.1:5432:lusk_it_volume:lusk_it_volume:x",
             file.path(appdata, "PostgreSQL", "pgpass.conf"))
  withr::local_envvar(APPDATA = appdata)
  repo <- normalizePath(file.path(pkgload::pkg_path(), ".."), winslash = "/",
                        mustWork = TRUE)
  refused <- function(path) {
    run <- run_powershell(volume_runner(), c("-Script", shQuote(path)))
    expect_true(run$status != 0L, info = paste(run$output, collapse = "\n"))
    expect_false(any(grepl("Heavy-run lock acquired", run$output, fixed = TRUE)))
    run$output
  }

  ps1 <- refused(file.path(repo, "pipeline", "scripts", "run-heavy-r.ps1"))
  expect_true(any(grepl("Refusing: volume script must be a .R or .py file",
                        ps1, fixed = TRUE)),
              info = paste(ps1, collapse = "\n"))

  probe_dir <- "E:/Temp/opencode/volume-probe"
  if (dir.exists(probe_dir)) {
    bat <- file.path(probe_dir, paste0("refusal-", paste(sample(c(letters, 0:9), 10, TRUE),
                                                         collapse = ""), ".bat"))
    on.exit(unlink(bat), add = TRUE)
    writeLines("@echo off", bat)
    bat_out <- refused(bat)
    expect_true(any(grepl("Refusing: volume script must be a .R or .py file",
                          bat_out, fixed = TRUE)))
  }

  outside <- tempfile(fileext = ".py")
  on.exit(unlink(outside), add = TRUE)
  writeLines("print('must not run')", outside)
  roots <- normalizePath(c(file.path(repo, "pipeline"), file.path(repo, "api"),
                           probe_dir), winslash = "/", mustWork = FALSE)
  outside_full <- normalizePath(outside, winslash = "/", mustWork = TRUE)
  skip_if(any(startsWith(tolower(outside_full), tolower(paste0(roots, "/")))),
          "tempdir lies under an allowed volume-script root")
  outside_out <- refused(outside)
  expect_true(any(grepl("Refusing: volume script must live under pipeline/, api/",
                        outside_out, fixed = TRUE)))
})
