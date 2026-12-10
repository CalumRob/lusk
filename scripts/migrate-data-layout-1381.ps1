# migrate-data-layout-1381.ps1 ---------------------------------------------------
# One-time layout migration for #1381 (owner-run ONLY, never by agents).
#
# RUN THIS **BEFORE** THE NEXT PIPELINE RUN after #1381 merges. Why the order
# matters: the new code reads extractions from data\extracted\ (beside the
# cache), but OCS GE has no R extractor -- a pipeline run before this
# migration stops loudly at the documented manual-extraction step
# (pipeline/R/theme_milieux.R, extraire_gpkg_ocsge) and may CREATE an empty
# data\extracted\ first, after which a plain `Move-Item raw\extracted
# data\extracted` would NEST raw\extracted inside it. This script handles
# both cases (whole-folder move, or contents move with conflict reporting)
# and is idempotent: re-running it after a completed migration is a no-op
# besides the lock remove / re-apply cycle and the probes.
#
# Failure safety: the lock is removed by this script itself (step 1), so the
# moves (steps 2-4) run inside try/finally -- the lock is ALWAYS re-applied
# and verified (step 5), even when a move fails (e.g. a file locked by QGIS).
# On failure the script reports what was done and what was not, then exits
# non-zero AFTER re-locking. If re-locking itself fails, that is printed
# loudly as the first line of the failure output.
#
# What it does, in order (all paths absolute; any working directory works):
#   1. Removes the ACL lock itself (calls set-data-acl.ps1 -Remove).
#   2. Unlocked probe: create + delete a probe file inside data\raw
#      (a leftover probe from an interrupted run is removed first).
#   3. Moves data\raw\extracted -> data\extracted (contents move when the
#      destination already exists; existing files are NEVER overwritten --
#      conflicts are reported and left in place. Source directories are
#      removed only when verified empty, bottom-up; the source tree is
#      NEVER deleted recursively.)
#   4. Moves the old digest sidecars (raw\.digests\*.json,
#      raw\source-digests.json) to data\.digests-cache\ -- only if present,
#      same no-overwrite rule -- then removes the then-empty raw\.digests.
#   5. Re-applies the lock (set-data-acl.ps1, includes its verification).
#      ALWAYS runs when step 1 ran, even after a failed step above.
#   6. Locked probe: a probe file in data\raw must REFUSE deletion (BLOCKED).
#      An existing probe file (left by a previous run, undeletable under the
#      lock) is REUSED, not recreated; it stays in raw until the next unlock.
#
# Preview first with -DryRun: prints every planned move/remove and changes
# NOTHING (in particular it does not touch the lock):
#
#   powershell -File E:\Lusk\scripts\migrate-data-layout-1381.ps1 -DryRun
#
# Testing: -RacineData <temp-data-dir> makes the script run the moves/probes
# against a throwaway tree AND pass the same root to set-data-acl.ps1, so the
# lock steps (remove, re-apply, locked BLOCKED probe) are exercised on the
# temp tree exactly as in production -- no ACL outside it is ever touched.
# The override exists ONLY for testing -- production runs use the default
# E:\Lusk\pipeline\data. -DryRun still touches nothing (no lock change).
#
# Usage : powershell -File E:\Lusk\scripts\migrate-data-layout-1381.ps1 [-DryRun] [-RacineData <dir>]
# Exit code 0 = migrated (or already migrated) and verified (or clean
# dry-run preview); 1 = conflicts skipped and/or a step/probe failed.
param(
  [string]$RacineData = "E:\Lusk\pipeline\data",
  [switch]$DryRun
)
$ErrorActionPreference = 'Stop'

# Explicit -RacineData = test mode: every step, lock steps included, runs
# against the override tree only (set-data-acl.ps1 receives the same root).
# -DryRun is the only mode that never touches the lock.
$modeTest = $PSBoundParameters.ContainsKey('RacineData')
$verrouActif = (-not $DryRun)

$raw = "$RacineData\raw"
$extraitSrc = "$raw\extracted"
$extraitDest = "$RacineData\extracted"
$digestsSrc = "$raw\.digests"
$digestsDest = "$RacineData\.digests-cache"
$scriptVerrou = Join-Path $PSScriptRoot 'set-data-acl.ps1'

$conflits = @()
$fait = @()
$echec = $null
$echecRelock = $null
$etape = "initialisation"

function Invoke-Verrou($arguments) {
  $argsVerrou = @($arguments)
  if ($modeTest) { $argsVerrou += @('-RacineData', $RacineData) }
  & powershell -NoProfile -File $scriptVerrou @argsVerrou
  if ($LASTEXITCODE -ne 0) {
    throw "set-data-acl.ps1 failed (exit $LASTEXITCODE): $($argsVerrou -join ' ')"
  }
}

# No-overwrite move: $true when moved (or, in dry-run, would move);
# $false on conflict (recorded in $conflits, source left in place).
function Move-NoOverwrite($src, $dest, $label) {
  if (Test-Path -LiteralPath $dest) {
    $script:conflits += $label
    if ($DryRun) {
      Write-Output "DRY-RUN CONFLICT (would skip, no overwrite): $src -> $dest"
    } else {
      Write-Output "CONFLICT (skipped, no overwrite): $src -> $dest"
    }
    return $false
  }
  if ($DryRun) {
    Write-Output "DRY-RUN: would move $src -> $dest"
    return $true
  }
  $destDir = Split-Path -Parent $dest
  if (-not (Test-Path -LiteralPath $destDir)) {
    New-Item -ItemType Directory -Path $destDir -Force | Out-Null
  }
  Move-Item -LiteralPath $src -Destination $dest
  $script:fait += "moved $label"
  return $true
}

# Removes EMPTY directories bottom-up only (never -Recurse): a directory is
# removed only when a -Force listing proves it empty. Anything left behind
# (files that could not move) keeps its tree in place.
function Remove-EmptyDirs($root) {
  if (-not (Test-Path -LiteralPath $root)) { return }
  $dirs = @(Get-ChildItem -LiteralPath $root -Recurse -Force -Directory |
    Sort-Object -Property { $_.FullName.Length } -Descending)
  foreach ($d in $dirs) {
    if (@(Get-ChildItem -LiteralPath $d.FullName -Force).Count -eq 0) {
      if ($DryRun) {
        Write-Output "DRY-RUN: would remove empty dir $($d.FullName)"
      } else {
        Remove-Item -LiteralPath $d.FullName -Force
      }
    }
  }
  if (@(Get-ChildItem -LiteralPath $root -Force).Count -eq 0) {
    if ($DryRun) {
      Write-Output "DRY-RUN: would remove empty dir $root"
    } else {
      Remove-Item -LiteralPath $root -Force
      $script:fait += "removed empty source dir $root"
    }
  }
}

if ($DryRun) {
  Write-Output "DRY-RUN mode: nothing will be touched, the lock stays as is."
  if ($modeTest) { Write-Output "DRY-RUN + -RacineData override (test tree)." }
} elseif ($modeTest) {
  Write-Output "Step 1/6: removing the ACL lock on the override tree (set-data-acl.ps1 -Remove -RacineData)..."
  Invoke-Verrou @('-Remove')
  $fait += "lock removed on the override tree by this script"
} else {
  Write-Output "Step 1/6: removing the ACL lock (set-data-acl.ps1 -Remove)..."
  Invoke-Verrou @('-Remove')
  $fait += "lock removed by this script"
}

try {
  $etape = "unlocked probe (step 2)"
  Write-Output "Step 2/6: unlocked probe (create + delete inside data\raw)..."
  $sondeLibre = "$raw\__acl_probe_unlocked.txt"
  if (Test-Path -LiteralPath $sondeLibre) {
    # Leftover from an interrupted run: remove it first (we are unlocked).
    if ($DryRun) {
      Write-Output "DRY-RUN: would remove leftover unlocked probe $sondeLibre"
    } else {
      Remove-Item -LiteralPath $sondeLibre -Force
    }
  }
  if ($DryRun) {
    Write-Output "DRY-RUN: would create and delete $sondeLibre"
  } else {
    New-Item -ItemType File -Path $sondeLibre -Force | Out-Null
    Remove-Item -LiteralPath $sondeLibre -Force
    if (Test-Path -LiteralPath $sondeLibre) {
      throw "Unlocked probe FAILED: $sondeLibre could not be deleted with the lock removed."
    }
    Write-Output "PASS: probe created and deleted with the lock removed."
    $fait += "unlocked probe passed"
  }

  $etape = "extraction move (step 3)"
  Write-Output "Step 3/6: moving extractions raw\extracted -> data\extracted..."
  if (Test-Path -LiteralPath $extraitSrc) {
    if (-not (Test-Path -LiteralPath $extraitDest)) {
      if ($DryRun) {
        Write-Output "DRY-RUN: would move folder $extraitSrc -> $extraitDest"
      } else {
        Move-Item -LiteralPath $extraitSrc -Destination $extraitDest
        $fait += "moved folder extracted -> data\extracted"
        Write-Output "moved folder: $extraitSrc -> $extraitDest"
      }
    } else {
      Write-Output "destination exists ($extraitDest): moving CONTENTS, no overwrite."
      $fichiers = @(Get-ChildItem -LiteralPath $extraitSrc -Recurse -Force -File)
      foreach ($f in $fichiers) {
        $rel = $f.FullName.Substring($extraitSrc.Length).TrimStart('\')
        $dest = Join-Path $extraitDest $rel
        [void](Move-NoOverwrite $f.FullName $dest "extracted\$rel")
      }
      if ($DryRun) {
        # Preview only: the source still holds its files, so the emptiness
        # checks below correctly plan no removal (unless already empty).
        Remove-EmptyDirs $extraitSrc
      } else {
        $restants = @(Get-ChildItem -LiteralPath $extraitSrc -Recurse -Force -File)
        # Prune only VERIFIED-empty dirs (bottom-up); a remaining file keeps
        # its tree in place and is reported below -- never a recursive delete.
        Remove-EmptyDirs $extraitSrc
        if ($restants.Count -eq 0) {
          Write-Output "moved contents; empty source dirs removed bottom-up."
        } else {
          foreach ($r in $restants) {
            $rel = $r.FullName.Substring($extraitSrc.Length).TrimStart('\')
            if ($conflits -notcontains "extracted\$rel") {
              $conflits += "extracted\$rel (not moved)"
            }
          }
          Write-Output "files remain in $extraitSrc (conflicts above): source tree left in place."
        }
      }
    }
  } else {
    Write-Output "nothing to move: $extraitSrc absent (already migrated)."
  }

  $etape = "digest sidecar move (step 4)"
  Write-Output "Step 4/6: moving digest sidecars into data\.digests-cache\..."
  if (-not (Test-Path -LiteralPath $digestsDest)) {
    if ($DryRun) {
      Write-Output "DRY-RUN: would create dir $digestsDest"
    } else {
      New-Item -ItemType Directory -Path $digestsDest -Force | Out-Null
    }
  }
  $sidecars = @()
  if (Test-Path -LiteralPath $digestsSrc) {
    $sidecars += @(Get-ChildItem -LiteralPath $digestsSrc -Force -File -Filter *.json)
  }
  $agregatSrc = "$raw\source-digests.json"
  if (Test-Path -LiteralPath $agregatSrc) {
    $sidecars += @(Get-Item -LiteralPath $agregatSrc)
  }
  foreach ($f in $sidecars) {
    $dest = Join-Path $digestsDest $f.Name
    [void](Move-NoOverwrite $f.FullName $dest $f.Name)
  }
  if ($DryRun) {
    Write-Output "DRY-RUN: would remove $digestsSrc only if empty after the moves above."
  } elseif ((Test-Path -LiteralPath $digestsSrc) -and
      @((Get-ChildItem -LiteralPath $digestsSrc -Force)).Count -eq 0) {
    Remove-Item -LiteralPath $digestsSrc -Force
    $fait += "removed empty old sidecar folder $digestsSrc"
    Write-Output "removed empty old sidecar folder: $digestsSrc"
  }
} catch {
  $echec = $_
  Write-Output "STEP FAILED ($etape): $($_.Exception.Message)"
}

# Step 5 ALWAYS re-applies the lock when step 1 removed it (try/finally
# contract) -- a failed move must never leave the cache unlocked.
if ($verrouActif) {
  Write-Output "Step 5/6: re-applying the ACL lock (set-data-acl.ps1)..."
  try {
    Invoke-Verrou @()
    $fait += "lock re-applied and verified"
  } catch {
    $echecRelock = $_
    Write-Output "!!! RE-LOCK FAILED -- THE DATA CACHE IS CURRENTLY UNLOCKED: $($_.Exception.Message) !!!"
  }
} elseif ($DryRun) {
  Write-Output "DRY-RUN: would re-apply the lock (set-data-acl.ps1) here -- skipped, nothing touched."
}

# Step 6: locked probe -- only meaningful with a real lock applied.
if ($verrouActif) {
  Write-Output "Step 6/6: locked probe (deletion inside data\raw must be BLOCKED)..."
  $sondeVerrouillee = "$raw\__acl_probe.txt"
  if (-not (Test-Path -LiteralPath $sondeVerrouillee)) {
    New-Item -ItemType File -Path $sondeVerrouillee -Force | Out-Null
  } else {
    Write-Output "probe file already present (previous run): reusing it, not recreating."
  }
  $bloque = $false
  try {
    Remove-Item -LiteralPath $sondeVerrouillee -Force -ErrorAction Stop
  } catch {
    $bloque = $true
  }
  if ($bloque -and (Test-Path -LiteralPath $sondeVerrouillee)) {
    Write-Output "PASS: BLOCKED -- probe deletion refused under the lock."
    Write-Output "NOTE: $sondeVerrouillee stays in data\raw until the next unlock window (by design)."
  } else {
    Write-Output "FAIL: probe was deleted under the lock -- protection is NOT active."
    $conflits += "__acl_probe.txt was deletable under the lock"
  }
} elseif ($DryRun) {
  Write-Output "DRY-RUN: would run the locked BLOCKED probe here -- skipped, nothing touched."
}

if ($DryRun) {
  Write-Output "DRY-RUN complete: nothing was touched (no moves, no lock change)."
  if ($conflits.Count -gt 0) {
    Write-Output "Dry-run conflicts that a real run would skip ($($conflits.Count)):"
    $conflits | ForEach-Object { Write-Output "  - $_" }
  }
  exit 0
}

if ($null -ne $echecRelock) {
  Write-Output "!!! RE-LOCK FAILED -- THE DATA CACHE IS CURRENTLY UNLOCKED: $($echecRelock.Exception.Message) !!!"
  if ($modeTest) {
    Write-Output "Re-apply it NOW by hand: powershell -File E:\Lusk\scripts\set-data-acl.ps1 -RacineData $RacineData"
  } else {
    Write-Output "Re-apply it NOW by hand: powershell -File E:\Lusk\scripts\set-data-acl.ps1"
  }
  if ($null -ne $echec) {
    Write-Output "Also failed during $etape : $($echec.Exception.Message)"
  }
  Write-Output "Done so far:"
  $fait | ForEach-Object { Write-Output "  - $_" }
  exit 1
}

if ($null -ne $echec) {
  Write-Output "Migration FAILED during $etape : $($echec.Exception.Message)"
  Write-Output "The lock was re-applied before this report (see step 5)."
  Write-Output "Done so far:"
  $fait | ForEach-Object { Write-Output "  - $_" }
  Write-Output "Not done: $etape and any later steps. Fix the cause, then re-run this script (idempotent)."
  exit 1
}

if ($conflits.Count -gt 0) {
  Write-Output "Migration finished WITH CONFLICTS/FAILURES ($($conflits.Count)):"
  $conflits | ForEach-Object { Write-Output "  - $_" }
  Write-Output "Resolve them manually, then re-run this script (idempotent)."
  exit 1
}
Write-Output "Migration complete and verified. The pipeline may run again."
exit 0
