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
# What it does, in order (all paths absolute; any working directory works):
#   1. Removes the ACL lock itself (calls set-data-acl.ps1 -Remove).
#   2. Unlocked probe: create + delete a probe file inside data\raw.
#   3. Moves data\raw\extracted -> data\extracted (contents move when the
#      destination already exists; existing files are NEVER overwritten --
#      conflicts are reported and left in place for a manual decision).
#   4. Moves the old digest sidecars (raw\.digests\*.json,
#      raw\source-digests.json) to data\.digests-cache\ -- only if present,
#      same no-overwrite rule -- then removes the then-empty raw\.digests.
#   5. Re-applies the lock (set-data-acl.ps1, includes its verification).
#   6. Locked probe: a new file in data\raw must REFUSE deletion (BLOCKED).
#      The probe file itself then stays in raw until the next unlock window.
#
# Usage : powershell -File E:\Lusk\scripts\migrate-data-layout-1381.ps1
# Exit code 0 = migrated (or already migrated) and verified; 1 = conflicts
# were skipped and/or a probe/verification failed (reported on stdout).
$ErrorActionPreference = 'Stop'

$racineData = "E:\Lusk\pipeline\data"
$raw = "$racineData\raw"
$extraitSrc = "$raw\extracted"
$extraitDest = "$racineData\extracted"
$digestsSrc = "$raw\.digests"
$digestsDest = "$racineData\.digests-cache"
$scriptVerrou = Join-Path $PSScriptRoot 'set-data-acl.ps1'

$conflits = @()

function Invoke-Verrou($arguments) {
  & powershell -NoProfile -File $scriptVerrou @arguments
  if ($LASTEXITCODE -ne 0) {
    throw "set-data-acl.ps1 failed (exit $LASTEXITCODE): $($arguments -join ' ')"
  }
}

Write-Output "Step 1/6: removing the ACL lock (set-data-acl.ps1 -Remove)..."
Invoke-Verrou @('-Remove')

Write-Output "Step 2/6: unlocked probe (create + delete inside data\raw)..."
$sondeLibre = "$raw\__acl_probe_unlocked.txt"
New-Item -ItemType File -Path $sondeLibre -Force | Out-Null
Remove-Item -LiteralPath $sondeLibre -Force
if (Test-Path -LiteralPath $sondeLibre) {
  throw "Unlocked probe FAILED: $sondeLibre could not be deleted with the lock removed."
}
Write-Output "PASS: probe created and deleted with the lock removed."

Write-Output "Step 3/6: moving extractions raw\extracted -> data\extracted..."
if (Test-Path -LiteralPath $extraitSrc) {
  if (-not (Test-Path -LiteralPath $extraitDest)) {
    Move-Item -LiteralPath $extraitSrc -Destination $extraitDest
    Write-Output "moved folder: $extraitSrc -> $extraitDest"
  } else {
    Write-Output "destination exists ($extraitDest): moving CONTENTS, no overwrite."
    $fichiers = @(Get-ChildItem -LiteralPath $extraitSrc -Recurse -File)
    foreach ($f in $fichiers) {
      $rel = $f.FullName.Substring($extraitSrc.Length).TrimStart('\')
      $dest = Join-Path $extraitDest $rel
      if (Test-Path -LiteralPath $dest) {
        $conflits += "extracted\$rel"
        Write-Output "CONFLICT (skipped, still in raw\extracted): $rel"
        continue
      }
      $destDir = Split-Path -Parent $dest
      if (-not (Test-Path -LiteralPath $destDir)) {
        New-Item -ItemType Directory -Path $destDir -Force | Out-Null
      }
      Move-Item -LiteralPath $f.FullName -Destination $dest
    }
    if ($conflits.Count -eq 0) {
      # Only (now empty) directories remain under the source.
      Remove-Item -LiteralPath $extraitSrc -Recurse -Force
      Write-Output "moved contents and removed empty $extraitSrc"
    } else {
      Write-Output "left in place (conflicts above): $extraitSrc"
    }
  }
} else {
  Write-Output "nothing to move: $extraitSrc absent (already migrated)."
}

Write-Output "Step 4/6: moving digest sidecars into data\.digests-cache\..."
if (-not (Test-Path -LiteralPath $digestsDest)) {
  New-Item -ItemType Directory -Path $digestsDest -Force | Out-Null
}
$sidecars = @()
if (Test-Path -LiteralPath $digestsSrc) {
  $sidecars += @(Get-ChildItem -LiteralPath $digestsSrc -File -Filter *.json)
}
$agregatSrc = "$raw\source-digests.json"
if (Test-Path -LiteralPath $agregatSrc) {
  $sidecars += @(Get-Item -LiteralPath $agregatSrc)
}
foreach ($f in $sidecars) {
  $dest = Join-Path $digestsDest $f.Name
  if (Test-Path -LiteralPath $dest) {
    $conflits += $f.Name
    Write-Output "CONFLICT (skipped, no overwrite): $($f.FullName) -> $dest"
    continue
  }
  Move-Item -LiteralPath $f.FullName -Destination $dest
  Write-Output "moved sidecar: $($f.Name)"
}
if ((Test-Path -LiteralPath $digestsSrc) -and
    @((Get-ChildItem -LiteralPath $digestsSrc -Force)).Count -eq 0) {
  Remove-Item -LiteralPath $digestsSrc -Force
  Write-Output "removed empty old sidecar folder: $digestsSrc"
}

Write-Output "Step 5/6: re-applying the ACL lock (set-data-acl.ps1)..."
Invoke-Verrou @()

Write-Output "Step 6/6: locked probe (deletion inside data\raw must be BLOCKED)..."
$sondeVerrouillee = "$raw\__acl_probe.txt"
New-Item -ItemType File -Path $sondeVerrouillee -Force | Out-Null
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

if ($conflits.Count -gt 0) {
  Write-Output "Migration finished WITH CONFLICTS/FAILURES ($($conflits.Count)):"
  $conflits | ForEach-Object { Write-Output "  - $_" }
  Write-Output "Resolve them manually, then re-run this script (idempotent)."
  exit 1
}
Write-Output "Migration complete and verified. The pipeline may run again."
exit 0
