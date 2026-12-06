# Backup the live Lusk database to the PC (#1267).
#
# Run at the END of every live operation (apply, adopt, migration, manual fix).
# The live database changes only then, so a backup is a photograph of the live
# state, not a timer.
#
# How it works:
#   * ssh reaches the Pi with the dedicated key $HOME\.ssh\lusk_backup. The
#     matching authorized_keys entry forces exactly
#     `sudo /usr/bin/docker exec lusk-db-postgres-1 pg_dump -U postgres -Fc -d lusk`
#     (use the Pi's `command -v docker` path in both the forced command and
#     sudoers), so ssh never opens a shell on the Pi and the key cannot do
#     anything else.
#   * stdout is streamed straight into E:\Backups\lusk\lusk-<UTC>.dump.partial
#     (binary-safe, through Start-Process redirection) and renamed only when the
#     dump is complete and non-empty. A failed run leaves the .partial file for
#     inspection.
#   * each completed dump gets a sha256 + size line in backups.log and a
#     `pg_restore --list` check. The script reports the folder size and the
#     oldest dumps; it deletes nothing, ever (no retention here).
#   * -RestoreTest (on demand) restores the newest dump into the EXISTING local
#     database lusk_it_backup_check with --clean --if-exists --no-owner
#     --no-privileges and reports per-table row counts. It never creates or
#     drops a database, and never touches lusk_it_volume; if lusk_it_backup_check
#     is missing it refuses with the owner's one-time setup step.
#
# Test seam: -DumpSource <existing local .dump file> uses a local file instead
# of ssh. It is TEST ONLY, is loudly announced, and can only name an existing
# local file (never a host, never a UNC path). It is not part of the operator
# flow.
#
# Usage (repo root, owner's PC):
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/backup-live.ps1
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/backup-live.ps1 -RestoreTest
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/backup-live.ps1 -PiTarget calum@calum-pi
[CmdletBinding()]
param(
  [string]$PiTarget = 'calum@calum-pi',
  [switch]$RestoreTest,
  [string]$DumpSource = '',
  [string]$Dump = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# HARD-CODED on purpose: no parameter or environment variable may move these.
# Assert-BackupRoots is the tripwire that refuses an edited script.
$script:BackupDir = 'E:\Backups\lusk'
$script:LogPath = Join-Path $script:BackupDir 'backups.log'
$script:IdentityFile = Join-Path $HOME '.ssh\lusk_backup'
$script:CheckDatabase = 'lusk_it_backup_check'
$script:LocalHost = '127.0.0.1'
$script:LocalPort = '5432'
$script:LocalRole = 'lusk_it_volume'
$script:PgBin = 'E:\Program Files\PostgreSQL\18\bin'
$script:PgRestore = 'E:\Program Files\PostgreSQL\18\bin\pg_restore.exe'
$script:Psql = Join-Path $script:PgBin 'psql.exe'
$script:UtcStampFormat = 'yyyyMMdd-HHmm'

function Assert-BackupRoots {
  if ($script:BackupDir -cne 'E:\Backups\lusk') {
    throw "Refusing: backup folder must be E:\Backups\lusk (computed $($script:BackupDir))."
  }
  if ($script:IdentityFile -cne (Join-Path $HOME '.ssh\lusk_backup')) {
    throw "Refusing: backup key must be $HOME\.ssh\lusk_backup (computed $($script:IdentityFile))."
  }
  if ($script:CheckDatabase -cne 'lusk_it_backup_check') {
    throw "Refusing: restore-test database must be lusk_it_backup_check (computed $($script:CheckDatabase))."
  }
  if ($script:PgRestore -cne 'E:\Program Files\PostgreSQL\18\bin\pg_restore.exe') {
    throw 'Refusing: pg_restore must be E:\Program Files\PostgreSQL\18\bin\pg_restore.exe.'
  }
}

function Assert-PiTarget {
  param([Parameter(Mandatory = $true)][string]$Target)
  if ($Target -notmatch '^[A-Za-z0-9._][A-Za-z0-9._@:-]*$') {
    throw "Refusing: invalid Pi target '$Target' (expected host or user@host, never a leading option)."
  }
}

function Assert-IdentityFile {
  param([Parameter(Mandatory = $true)][string]$Path)
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
    throw "Refusing: dedicated backup key not found at $Path. Run the one-time setup in api/migrations/README.md."
  }
}

function Assert-TestDumpSource {
  param([Parameter(Mandatory = $true)][string]$Path)
  if ($Path -match '^\\\\' -or $Path -match '^[A-Za-z][A-Za-z0-9+.-]*://') {
    throw "Refusing: -DumpSource is TEST ONLY and must be a local file, not a remote/UNC path: $Path."
  }
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
    throw "Refusing: -DumpSource is TEST ONLY and must be an existing local .dump file: $Path."
  }
  if ([IO.Path]::GetExtension($Path).ToLowerInvariant() -ne '.dump') {
    throw "Refusing: -DumpSource is TEST ONLY and must be a .dump file: $Path."
  }
}

function Assert-DumpPath {
  param([Parameter(Mandatory = $true)][string]$Path)
  if ($Path -match '^\\\\' -or $Path -match '^[A-Za-z][A-Za-z0-9+.-]*://') {
    throw "Refusing: -Dump must be a local file, not a remote/UNC path: $Path."
  }
  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
    throw "Refusing: -Dump must be an existing local .dump file: $Path."
  }
  if ([IO.Path]::GetExtension($Path).ToLowerInvariant() -ne '.dump') {
    throw "Refusing: -Dump must be a .dump file: $Path."
  }
}

function Get-DumpStamp {
  param([Parameter(Mandatory = $true)][string]$Name)
  if ($Name -match '^lusk-(\d{8}-\d{4})\.dump$') { return $Matches[1] }
  return $null
}

function Select-NewestDumpByStamp {
  param([Parameter(Mandatory = $true)][string]$Directory)
  $candidates = @(
    Get-ChildItem -LiteralPath $Directory -Filter 'lusk-*.dump' -File |
      ForEach-Object {
        $stamp = Get-DumpStamp -Name $_.Name
        if ($null -ne $stamp) {
          [pscustomobject]@{ Path = $_.FullName; Name = $_.Name; Stamp = $stamp }
        }
      } | Sort-Object Stamp -Descending
  )
  if ($candidates.Count -eq 0) {
    throw "Refusing: -RestoreTest needs a completed script-named dump (lusk-<yyyyMMdd-HHmm>.dump) in $Directory; none found."
  }
  $candidates[0]
}

function Clear-PgPassfileOverride {
  # Let libpq use its default passfile. The script never reads or parses it,
  # and never holds a password.
  [Environment]::SetEnvironmentVariable('PGPASSFILE', $null, 'Process')
}

function Get-LocalArguments {
  @(
    '-w',
    '-h', $script:LocalHost,
    '-p', $script:LocalPort,
    '-U', $script:LocalRole,
    '-d', $script:CheckDatabase
  )
}

function Get-ArchiveTables {
  param([string[]]$Lines)
  $tables = New-Object System.Collections.Generic.List[object]
  foreach ($line in $Lines) {
    $parts = ([string]$line).Trim() -split '\s+'
    $index = [Array]::IndexOf($parts, 'TABLE')
    if ($index -ge 0 -and $parts.Count -ge ($index + 3) -and
        $parts[$index + 1] -ne 'DATA' -and $parts[$index + 1] -ne 'ATTACH') {
      $tables.Add([pscustomobject]@{
        Schema = $parts[$index + 1]
        Name   = $parts[$index + 2]
      })
    }
  }
  return $tables
}

function Get-CoreTables {
  param([object[]]$Tables)
  @($Tables | Where-Object {
    $_.Name -eq 'resource_publication' -or
    $_.Name -eq 'territory_reference' -or
    $_.Name -like 'cellule_*'
  })
}

function Test-DumpToc {
  param([Parameter(Mandatory = $true)][string]$DumpPath)
  try {
    $ErrorActionPreference = 'Continue'
    $list = @(& $script:PgRestore '--list' $DumpPath 2>&1)
    $code = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = 'Stop'
  }
  if ($code -ne 0) {
    throw "pg_restore --list failed (exit $code) for $DumpPath. The dump is kept for inspection."
  }
  $tables = @(Get-ArchiveTables -Lines $list)
  $names = @($tables | ForEach-Object { $_.Name })
  $missing = @()
  foreach ($required in @('resource_publication', 'territory_reference')) {
    if ($names -notcontains $required) { $missing += $required }
  }
  if ($missing.Count -gt 0) {
    throw ("pg_restore --list succeeded but the dump is missing core table(s): {0}. The dump is kept for inspection." -f
      ($missing -join ', '))
  }
  $cellules = @($tables | Where-Object { $_.Name -like 'cellule_*' } | ForEach-Object { $_.Name } | Sort-Object -Unique)
  [pscustomobject]@{
    Tables    = $tables
    Cellules  = $cellules
    RawOutput = $list
  }
}

function Invoke-DumpAcquisition {
  param([Parameter(Mandatory = $true)][string]$PartialPath)
  if ($DumpSource) {
    Assert-TestDumpSource -Path $DumpSource
    Write-Warning "TEST ONLY: using local dump source $DumpSource; ssh and the Pi are not used."
    Copy-Item -LiteralPath $DumpSource -Destination $PartialPath
    (Get-Item -LiteralPath $PartialPath).LastWriteTime = (Get-Date)
    return 'local test dump (ssh not used)'
  }

  Assert-PiTarget -Target $PiTarget
  Assert-IdentityFile -Path $script:IdentityFile
  $ssh = Get-Command ssh -CommandType Application -ErrorAction SilentlyContinue |
    Select-Object -First 1
  if (-not $ssh) { throw 'Refusing: ssh is not on PATH.' }

  # No remote command: the authorized_keys forced command produces the dump.
  # Start-Process (not the pipeline) keeps the stream byte-for-byte intact.
  $sshArgs = @(
    '-i', "`"$script:IdentityFile`"",
    '-o', 'BatchMode=yes',
    '-o', 'IdentitiesOnly=yes',
    '-o', 'RequestTTY=no',
    '-o', 'ConnectTimeout=20',
    '-o', 'ServerAliveInterval=15',
    '--', $PiTarget
  )
  $stderrPath = Join-Path $script:BackupDir 'backup-live.stderr.log'
  $process = Start-Process -FilePath $ssh.Source -ArgumentList $sshArgs `
    -NoNewWindow -Wait -PassThru `
    -RedirectStandardOutput $PartialPath -RedirectStandardError $stderrPath
  if ($process.ExitCode -ne 0) {
    $detail = ''
    if (Test-Path -LiteralPath $stderrPath -PathType Leaf) {
      $detail = (Get-Content -LiteralPath $stderrPath -Raw -ErrorAction SilentlyContinue)
    }
    throw ("ssh dump failed with exit code {0}. The .partial file is kept for inspection. {1}" -f
      $process.ExitCode, $detail).Trim()
  }
  return "ssh $PiTarget (forced pg_dump command)"
}

function Write-DumpLog {
  param(
    [Parameter(Mandatory = $true)][string]$DumpPath,
    [Parameter(Mandatory = $true)][string]$Hash,
    [Parameter(Mandatory = $true)][long]$Bytes,
    [Parameter(Mandatory = $true)][string]$Source
  )
  $line = '{0}  {1}  bytes={2}  sha256={3}  source={4}' -f
    ((Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')),
    (Split-Path -Leaf $DumpPath), $Bytes, $Hash, $Source
  Add-Content -LiteralPath $script:LogPath -Value $line -Encoding ASCII
  Write-Output "Logged: $line"
}

function Write-BackupReport {
  $dumps = @(Get-ChildItem -LiteralPath $script:BackupDir -Filter 'lusk-*.dump' -File |
    Sort-Object Name)
  if ($dumps.Count -eq 0) {
    Write-Output "Backup folder: $($script:BackupDir) (no completed dumps)"
    return
  }
  $total = ($dumps | Measure-Object -Property Length -Sum).Sum
  Write-Output ('Backup folder: {0} - {1} dump(s), {2:N2} GB total' -f
    $script:BackupDir, $dumps.Count, ($total / 1GB))
  Write-Output 'Oldest dumps (the owner prunes; this script deletes nothing):'
  foreach ($dump in ($dumps | Select-Object -First 5)) {
    $ageDays = ((Get-Date) - $dump.LastWriteTime).TotalDays
    Write-Output ('  {0}  {1:N2} GB  {2:N1} days old' -f
      $dump.Name, ($dump.Length / 1GB), $ageDays)
  }
}

function Invoke-RestoreTest {
  param(
    [Parameter(Mandatory = $true)][string]$DumpPath,
    [Parameter(Mandatory = $true)][object[]]$CoreTables
  )
  Write-Output "RestoreTest: restoring $DumpPath into $($script:CheckDatabase) (local only)"
  foreach ($tool in @($script:Psql, $script:PgRestore)) {
    if (-not (Test-Path -LiteralPath $tool -PathType Leaf)) {
      throw "Refusing: PostgreSQL tool not found at $tool."
    }
  }
  Clear-PgPassfileOverride
  $conn = Get-LocalArguments
  # The database is created once by the owner, owned by lusk_it_volume.
    # This script never creates or drops a database; it refuses if it is absent.
    try {
      $ErrorActionPreference = 'Continue'
      $checkOut = @(& $script:Psql @conn '-tA' '-v' 'ON_ERROR_STOP=1' '-c' 'SELECT current_database()' 2>&1)
      $checkCode = $LASTEXITCODE
    } finally {
      $ErrorActionPreference = 'Stop'
    }
    if ($checkCode -ne 0) {
      throw ("Refusing: local database $($script:CheckDatabase) does not exist or is not reachable. " +
        'Create it ONCE as postgres, owned by lusk_it_volume, and add its lusk_it_* ' +
        'passfile line; the exact commands are in api/migrations/README.md section ' +
        '"Live database backup to the PC (#1267)". ' +
        (($checkOut | ForEach-Object { "$_" }) -join ' '))
    }
    $current = @($checkOut | Where-Object { "$_" -match '\S' } | ForEach-Object { "$_".Trim() })
    $currentDatabase = if ($current.Count -gt 0) { $current[-1] } else { '' }
    if ($currentDatabase -ne $script:CheckDatabase) {
      throw ("Refusing: connected to database '$currentDatabase', expected $($script:CheckDatabase); " +
        'no restore was attempted.')
    }

    # lusk_it_backup_check is a scratch copy: reset its public schema before
    # restoring so a non-empty database (e.g. a previous rehearsal) cannot block
    # --clean. The reset is tripwired to this database/role/host only.
    if ($script:CheckDatabase -cne 'lusk_it_backup_check') {
      throw "Refusing: restore-test reset is only allowed for lusk_it_backup_check (computed $($script:CheckDatabase))."
    }
    if ($script:LocalRole -cne 'lusk_it_volume' -or $script:LocalHost -cne '127.0.0.1') {
      throw "Refusing: restore-test reset must connect as lusk_it_volume@127.0.0.1 only."
    }
    try {
      $ErrorActionPreference = 'Continue'
      $resetOut = @(& $script:Psql @conn '-tA' '-v' 'ON_ERROR_STOP=1' '-c' 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;' 2>&1)
      $resetCode = $LASTEXITCODE
    } finally {
      $ErrorActionPreference = 'Stop'
    }
    if ($resetCode -ne 0) {
      throw ("Refusing/failed: could not reset schema public in {0} before restore: {1}" -f
        $script:CheckDatabase, (($resetOut | ForEach-Object { "$_" }) -join ' '))
    }
    Write-Output "RestoreTest: reset schema public in $($script:CheckDatabase) (scratch database only)"

    try {
      $ErrorActionPreference = 'Continue'
      $restoreOut = @(& $script:PgRestore '--clean' '--if-exists' '--no-owner' '--no-privileges' '--exit-on-error' @conn $DumpPath 2>&1)
      $restoreCode = $LASTEXITCODE
    } finally {
      $ErrorActionPreference = 'Stop'
    }
    if ($restoreCode -ne 0) {
      throw ("pg_restore failed (exit {0}) into {1}: {2}" -f
        $restoreCode, $script:CheckDatabase, (($restoreOut | ForEach-Object { "$_" }) -join ' '))
    }
    Write-Output "RestoreTest: restore exit 0 into $($script:CheckDatabase)"

    $failed = @()
    foreach ($table in $CoreTables) {
      $schema = ([string]$table.Schema).Replace('"', '""')
      $name = ([string]$table.Name).Replace('"', '""')
      $sql = 'SELECT count(*) FROM "{0}"."{1}"' -f $schema, $name
      try {
        $ErrorActionPreference = 'Continue'
        $countOut = @(& $script:Psql @conn '-tA' '-v' 'ON_ERROR_STOP=1' '-c' $sql 2>&1)
        $countCode = $LASTEXITCODE
      } finally {
        $ErrorActionPreference = 'Stop'
      }
      $count = $null
      if ($countCode -eq 0) {
        $numeric = @($countOut | Where-Object { "$_" -match '^\s*\d+\s*$' })
        if ($numeric.Count -gt 0) { $count = [long]("$($numeric[-1])".Trim()) }
      }
      if ($null -eq $count) {
        $failed += $table.Name
        Write-Output ('  {0}.{1}: COUNT FAILED' -f $table.Schema, $table.Name)
      } else {
        Write-Output ('  {0}.{1}: {2} row(s)' -f $table.Schema, $table.Name, $count)
        if ($count -le 0) { $failed += $table.Name }
      }
    }
    if ($failed.Count -gt 0) {
      throw ("RestoreTest: core table(s) empty or uncountable in {0}: {1}. The restored database is kept for inspection." -f
        $script:CheckDatabase, ($failed -join ', '))
    }
    Write-Output "RestoreTest: all core tables non-empty in $($script:CheckDatabase); database left in place for inspection."
}

Assert-BackupRoots
if ($Dump -and -not $RestoreTest) {
  throw 'Refusing: -Dump can only be used with -RestoreTest.'
}
if ($Dump -and $DumpSource) {
  throw 'Refusing: -Dump and -DumpSource cannot be used together.'
}
if (-not (Test-Path -LiteralPath $script:BackupDir)) {
  New-Item -ItemType Directory -Path $script:BackupDir -Force | Out-Null
}

# -RestoreTest alone restores the newest COMPLETED dump; it takes no new dump.
# With -Dump, a given local dump is restored instead of auto-selecting.
# With -DumpSource, the local test dump is acquired first and then restored.
if ($RestoreTest -and -not $DumpSource) {
  if ($Dump) {
    Assert-DumpPath -Path $Dump
    $finalPath = (Resolve-Path -LiteralPath $Dump).Path
    $dumpStamp = Get-DumpStamp -Name (Split-Path -Leaf $finalPath)
    $stampLabel = if ($null -ne $dumpStamp) { $dumpStamp } else { 'unknown (not a script-named dump)' }
    Write-Output "RestoreTest: selected dump is $finalPath (stamp $stampLabel)"
  } else {
    $selected = Select-NewestDumpByStamp -Directory $script:BackupDir
    $finalPath = $selected.Path
    Write-Output "RestoreTest: newest dump by stamp is $finalPath (stamp $($selected.Stamp))"
  }
  $toc = Test-DumpToc -DumpPath $finalPath
  Write-Output "pg_restore --list: exit 0 for $finalPath"
  Write-Output 'Core tables present: resource_publication, territory_reference'
  if ($toc.Cellules.Count -gt 0) {
    Write-Output ("Cellule store tables present: {0}" -f ($toc.Cellules -join ', '))
  } else {
    Write-Output 'Cellule store tables present: none (pre-050 dump)'
  }
  Write-BackupReport
  $core = @(Get-CoreTables -Tables $toc.Tables)
  Invoke-RestoreTest -DumpPath $finalPath -CoreTables $core
  exit 0
}

$stamp = (Get-Date).ToUniversalTime().ToString($script:UtcStampFormat)
$finalPath = Join-Path $script:BackupDir "lusk-$stamp.dump"
$partialPath = "$finalPath.partial"
if (Test-Path -LiteralPath $finalPath) {
  throw "Refusing: $finalPath already exists. Wait a minute or inspect the existing dump; nothing is overwritten."
}
if (Test-Path -LiteralPath $partialPath) {
  throw "Refusing: $partialPath exists from an earlier failed run. Inspect it; nothing is deleted."
}

$source = Invoke-DumpAcquisition -PartialPath $partialPath
$partial = Get-Item -LiteralPath $partialPath
if ($partial.Length -le 0) {
  throw "Refusing: the dump stream is empty; $partialPath is kept for inspection."
}
Move-Item -LiteralPath $partialPath -Destination $finalPath

$hash = (Get-FileHash -LiteralPath $finalPath -Algorithm SHA256).Hash
$bytes = (Get-Item -LiteralPath $finalPath).Length
Write-DumpLog -DumpPath $finalPath -Hash $hash -Bytes $bytes -Source $source

$toc = Test-DumpToc -DumpPath $finalPath
Write-Output "pg_restore --list: exit 0 for $finalPath"
Write-Output 'Core tables present: resource_publication, territory_reference'
if ($toc.Cellules.Count -gt 0) {
  Write-Output ("Cellule store tables present: {0}" -f ($toc.Cellules -join ', '))
} else {
  Write-Output 'Cellule store tables present: none (pre-050 dump)'
}

Write-BackupReport

if ($RestoreTest) {
  $core = @(Get-CoreTables -Tables $toc.Tables)
  Invoke-RestoreTest -DumpPath $finalPath -CoreTables $core
}

exit 0
