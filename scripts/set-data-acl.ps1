# set-data-acl.ps1 -------------------------------------------------------------
# Protects the download cache against accidental deletion (the safety net
# behind the no-junction rule for worktrees, #1381). OWNER-RUN ONLY, from the
# main checkout: every path below is absolute (E:\Lusk\...), so running this
# script from a worktree still targets the main checkout's data -- never run
# it from a worker session.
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
# the maintenance, re-apply:
#
#   powershell -File scripts/set-data-acl.ps1 -Remove
#   ( ... maintenance ... )
#   powershell -File scripts/set-data-acl.ps1
#
# Usage : powershell -File scripts/set-data-acl.ps1 [-Remove]
# Exit code is non-zero when the final verification fails.
param([switch]$Remove)

$racine = "E:\Lusk\pipeline\data"
$raw = "$racine\raw"
$processed = "$racine\processed"
$everyone = "*S-1-1-0"   # Everyone (language-independent SID)

function Get-EveryoneDenyRule($path) {
  (Get-Acl -LiteralPath $path).Access | Where-Object {
    $_.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Deny -and
    $_.IdentityReference.Translate([System.Security.Principal.SecurityIdentifier]).Value -eq 'S-1-1-0'
  } | Select-Object -First 1
}

# $attendu: 'inherited' (OI+CI on the ACE), 'folder' (InheritanceFlags None),
# or 'none' (no Everyone Deny rule at all).
function Test-Inheritance($path, $attendu) {
  $regle = Get-EveryoneDenyRule $path
  if ($attendu -eq 'none') { return $null -eq $regle }
  if ($null -eq $regle) { return $false }
  $flags = [string]$regle.InheritanceFlags
  if ($attendu -eq 'inherited') {
    return ($flags -match 'ObjectInherit') -and ($flags -match 'ContainerInherit')
  }
  return $flags -eq 'None'
}

function Show-Verification($attenduRaw, $attenduProcessed) {
  $echec = $false
  if (Test-Inheritance $raw $attenduRaw) {
    Write-Output "PASS: $raw -- $attenduRaw"
  } else {
    Write-Output "FAIL: $raw -- expected '$attenduRaw' (see icacls below)"
    $echec = $true
  }
  if (Test-Inheritance $processed $attenduProcessed) {
    Write-Output "PASS: $processed -- $attenduProcessed"
  } else {
    Write-Output "FAIL: $processed -- expected '$attenduProcessed' (see icacls below)"
    $echec = $true
  }
  Write-Output "ACL on $raw :"
  icacls $raw
  Write-Output "ACL on $processed :"
  icacls $processed
  if ($echec) { exit 1 }
}

if ($Remove) {
  foreach ($c in @($raw, $processed)) {
    if (Test-Path -LiteralPath $c) {
      icacls $c /remove:d $everyone | Out-Null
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
icacls $raw /remove:d $everyone | Out-Null
icacls $raw /deny "$everyone`:(OI)(CI)(DE,DC)" | Out-Null
Write-Output "lock applied (inherited, files included): $raw"

icacls $processed /remove:d $everyone | Out-Null
icacls $processed /deny "$everyone`:(DE,DC)" | Out-Null
Write-Output "lock applied (folder only): $processed"

Write-Output "Verification (inheritance flags):"
Show-Verification 'inherited' 'folder'
exit 0
