# set-data-acl.ps1 -------------------------------------------------------------
# Protects the download cache against accidental deletion (the safety net
# behind the no-junction rule for worktrees, #1381). OWNER-RUN ONLY, from the
# main checkout: by default every path below is absolute (E:\Lusk\...), so
# running this script from a worktree still targets the main checkout's
# data -- never run it (without the test override below) from a worker
# session.
#
# What is actually enforced:
#   data\raw        Everyone DENY (DE,DC) INHERITED (OI)(CI) -- the ACE lands
#                   on the folder AND on every file inside it, so a recursive
#                   delete that follows a junction fails at the first file
#                   instead of wiping ~14 GB. Truncate-overwrite still works
#                   (it needs Write, not Delete): this is protection against
#                   DELETION, not immutability.
#   data\processed  Everyone DENY (DE,DC) on the FOLDER ONLY (no inheritance)
#                   -- a recursive delete fails on the folder itself; files
#                   inside stay deletable (regenerable from raw, accepted).
#   data\.staging-<pid>, data\.digests-cache, data\extracted and
#   data\formes_communes stay OUTSIDE the lock by design (runtime sidecars
#   and derived/rebuildable content, #1381).
#
# Deliberate replacement (corrupt cache file, pinned-source drift): writers
# stop LOUDLY under the lock and name this procedure -- remove the lock, do
# the maintenance, re-apply. Path (works from any directory):
#
#   powershell -File E:\Lusk\scripts\set-data-acl.ps1 -Remove
#   ( ... maintenance ... )
#   powershell -File E:\Lusk\scripts\set-data-acl.ps1
#
# Testing: -RacineData <temp-data-dir> makes the script apply/remove the lock
# against a throwaway tree (raw/ and processed/ under it) instead of the real
# data. The override exists ONLY for testing -- production runs use the
# default E:\Lusk\pipeline\data (no -RacineData).
#
# Usage : powershell -File E:\Lusk\scripts\set-data-acl.ps1 [-Remove] [-RacineData <dir>]
# Exit code is non-zero when any icacls call fails or when the final
# verification (ALL Everyone Deny ACEs checked: count, Delete+DeleteChild
# rights, inheritance flags) fails.
param(
  [switch]$Remove,
  [string]$RacineData = "E:\Lusk\pipeline\data"
)
$ErrorActionPreference = 'Stop'

$racine = $RacineData
$raw = "$racine\raw"
$processed = "$racine\processed"
$everyone = "*S-1-1-0"   # Everyone (language-independent SID)

function Invoke-Icacls($arguments) {
  & icacls @arguments | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw "icacls failed (exit $LASTEXITCODE): icacls $($arguments -join ' ')"
  }
}

function Show-Icacls($path) {
  & icacls $path
  if ($LASTEXITCODE -ne 0) {
    throw "icacls failed (exit $LASTEXITCODE): icacls $path"
  }
}

function Get-EveryoneDenyRules($path) {
  @((Get-Acl -LiteralPath $path).Access | Where-Object {
    $_.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Deny -and
    $_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value -eq 'S-1-1-0'
  })
}

# $attendu: 'inherited' (exactly one ACE, OI+CI), 'folder' (exactly one ACE,
# InheritanceFlags None), or 'none' (no Everyone Deny ACE at all). Both locked
# states require the Delete AND DeleteChild rights on the ACE; any duplicate
# or unexpected ACE fails the check.
function Test-LockState($path, $attendu) {
  $regles = Get-EveryoneDenyRules $path
  if ($attendu -eq 'none') { return $regles.Count -eq 0 }
  if ($regles.Count -ne 1) { return $false }
  $droits = [int]$regles[0].FileSystemRights
  $aDelete = ($droits -band [int][System.Security.AccessControl.FileSystemRights]::Delete) -ne 0
  $aDeleteChild = ($droits -band [int][System.Security.AccessControl.FileSystemRights]::DeleteSubdirectoriesAndFiles) -ne 0
  if (-not ($aDelete -and $aDeleteChild)) { return $false }
  $flags = [string]$regles[0].InheritanceFlags
  if ($attendu -eq 'inherited') {
    return ($flags -match 'ObjectInherit') -and ($flags -match 'ContainerInherit')
  }
  return $flags -eq 'None'
}

function Show-Verification($attenduRaw, $attenduProcessed) {
  $echec = $false
  if (Test-LockState $raw $attenduRaw) {
    Write-Output "PASS: $raw -- $attenduRaw"
  } else {
    Write-Output "FAIL: $raw -- expected exactly one Everyone Deny ACE, Delete+DeleteChild, '$attenduRaw' (see icacls below)"
    $echec = $true
  }
  if (Test-LockState $processed $attenduProcessed) {
    Write-Output "PASS: $processed -- $attenduProcessed"
  } else {
    Write-Output "FAIL: $processed -- expected exactly one Everyone Deny ACE, Delete+DeleteChild, '$attenduProcessed' (see icacls below)"
    $echec = $true
  }
  Write-Output "ACL on $raw :"
  Show-Icacls $raw
  Write-Output "ACL on $processed :"
  Show-Icacls $processed
  if ($echec) { exit 1 }
}

if ($Remove) {
  foreach ($c in @($raw, $processed)) {
    if (Test-Path -LiteralPath $c) {
      Invoke-Icacls @($c, '/remove:d', $everyone)
      Write-Output "lock removed: $c"
    }
  }
  Show-Verification 'none' 'none'
  exit 0
}

foreach ($c in @($raw, $processed)) {
  if (-not (Test-Path -LiteralPath $c)) {
    New-Item -ItemType Directory -Path $c -Force | Out-Null
  }
}

# Idempotent apply: strip every existing Everyone Deny first (this also
# UPGRADES the pre-#1381 folder-only ACE on raw), then deny.
Invoke-Icacls @($raw, '/remove:d', $everyone)
Invoke-Icacls @($raw, '/deny', "$everyone`:(OI)(CI)(DE,DC)")
Write-Output "lock applied (inherited, files included): $raw"

Invoke-Icacls @($processed, '/remove:d', $everyone)
Invoke-Icacls @($processed, '/deny', "$everyone`:(DE,DC)")
Write-Output "lock applied (folder only): $processed"

Write-Output "Verification (ACE count, rights, inheritance flags):"
Show-Verification 'inherited' 'folder'
exit 0
