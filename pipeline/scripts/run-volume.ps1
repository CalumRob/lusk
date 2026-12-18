# Volume-experiment runner (#1253). The ONLY way to run a volume/performance
# experiment on PostgreSQL: the local owner-PC database lusk_it_volume.
# The target is HARD-CODED (no parameter or environment variable can change it);
# the Pi's shared server is never named or reached.
# One run = one vol_<epoch>_<hex> schema, always dropped in a finally (there is
# no -Keep). The schema is the only store: the script NEVER deletes a file or
# folder, and its only writes are small receipts under
# E:\Temp\opencode\volume-receipts (existing receipts are never deleted).
# The experiment is a FILE, never a command string: -Script must be an existing
# .R or .py under pipeline/, api/ or E:\Temp\opencode\volume-probe\, and it runs
# through the call operator with -ScriptArgs and nothing else.
#   powershell -NoProfile -File pipeline/scripts/run-volume.ps1 -SelfCheck
#   powershell -NoProfile -File pipeline/scripts/run-volume.ps1 -Script e:\Temp\opencode\volume-probe\probe.py -ScriptArgs a,b
[CmdletBinding()]
param(
  [string]$Script = '',
  [string[]]$ScriptArgs = @(),
  [switch]$SelfCheck
)
$ErrorActionPreference = 'Stop'
$RunnerVersion = '1.0.0'
. (Join-Path $PSScriptRoot 'heavy-test-lock.ps1')

# The only target volume experiments may use (the tripwire below refuses any edit).
$script:VolumeTarget = [ordered]@{
  Host     = '127.0.0.1'
  Port     = 5432
  Database = 'lusk_it_volume'
  User     = 'lusk_it_volume'
}
$script:VolumeDsnCanonical = 'postgresql://lusk_it_volume@127.0.0.1:5432/lusk_it_volume'

$receiptDir = 'E:\Temp\opencode\volume-receipts'
$minFreeBytes = 20GB
$maxDatabaseBytes = 5GB
$growthWarnBytes = 200MB

function Get-VolumeDsn {
  'postgresql://{0}@{1}:{2}/{3}' -f $script:VolumeTarget.User, $script:VolumeTarget.Host,
    $script:VolumeTarget.Port, $script:VolumeTarget.Database
}

function Assert-VolumeTarget {
  $dsn = Get-VolumeDsn
  if ($dsn -cne $script:VolumeDsnCanonical) {
    throw "Refusing: volume experiments target only $($script:VolumeDsnCanonical) (this script computes $dsn)."
  }
}

function Get-DiskFreeBytes {
  try { (New-Object System.IO.DriveInfo 'E').AvailableFreeSpace }
  catch { throw "Refusing: cannot read E: free space ($($_.Exception.Message))." }
}

function Clear-VolumeEnvironment {
  # No inherited DSN, libpq or test/publish variable may reach an experiment.
  $keys = @([Environment]::GetEnvironmentVariables('Process').Keys)
  foreach ($key in $keys) {
    if ($key -eq 'DATABASE_URL' -or $key -eq 'PUBLISH_DATABASE_URL' -or
        $key -like 'PG*' -or $key -like 'LUSK_TEST_*' -or
        $key -like 'LUSK_SCALAR_TEST_*' -or $key -like 'LUSK_PUBLISH_*' -or
        $key -like 'LUSK_VOLUME_*') {
      [Environment]::SetEnvironmentVariable($key, $null, 'Process')
    }
  }
}

function Set-VolumePassfile {
  # libpq's default passfile only, and it must hold nothing but lusk_it_* entries.
  if (-not $env:APPDATA) { throw 'Refusing: APPDATA is not set; cannot find the default passfile.' }
  $pass = Join-Path $env:APPDATA 'PostgreSQL\pgpass.conf'
  if (-not (Test-Path -LiteralPath $pass -PathType Leaf)) {
    throw "Refusing: libpq default passfile not found at $pass."
  }
  $databases = Get-Content -LiteralPath $pass |
    Where-Object { $_ -and $_ -notmatch '^\s*#' } |
    ForEach-Object { ($_ -split ':')[2] }
  if (@($databases | Where-Object { $_ -notlike 'lusk_it_*' }).Count -gt 0) {
    throw 'Refusing: the default passfile holds a non-test entry. Stop and report to the orchestrator.'
  }
  $env:PGPASSFILE = $pass
}

function Assert-VolumeScript {
  param([Parameter(Mandatory = $true)][string]$Path)
  try { $full = (Resolve-Path -LiteralPath $Path -ErrorAction Stop).Path }
  catch { throw "Refusing: volume script not found: $Path." }
  if (-not (Test-Path -LiteralPath $full -PathType Leaf)) {
    throw "Refusing: volume script is not a file: $full."
  }
  $extension = [IO.Path]::GetExtension($full).ToLowerInvariant()
  if ($extension -notin @('.r', '.py')) {
    throw "Refusing: volume script must be a .R or .py file (got '$extension'): $full."
  }
  $component = $full
  while ($true) {
    $item = Get-Item -LiteralPath $component -Force -ErrorAction SilentlyContinue
    if ($item -and (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)) {
      throw "Refusing: volume script path contains a reparse point at $component."
    }
    $parent = Split-Path -Parent $component
    if (-not $parent -or $parent -eq $component) { break }
    $component = $parent
  }
  $allowed = $false
  foreach ($root in $scriptRoots) {
    $trimmed = $root.TrimEnd('\')
    if ($full.Equals($trimmed, [StringComparison]::OrdinalIgnoreCase) -or
        $full.StartsWith($trimmed + '\', [StringComparison]::OrdinalIgnoreCase)) {
      $allowed = $true
      break
    }
  }
  if (-not $allowed) {
    throw "Refusing: volume script must live under pipeline/, api/ or E:\Temp\opencode\volume-probe\ (got $full)."
  }
  $full
}

$python = (Get-Command python -CommandType Application -ErrorAction SilentlyContinue |
  Select-Object -First 1)
$schemaHelper = Join-Path $PSScriptRoot 'volume-schema.py'

function Test-RenvLockChanged {
  # AGENTS.md renv exception: a branch that changes renv.lock runs WITHOUT
  # RENV_PATHS_LIBRARY (its own copied worktree library is used). Compare the
  # merge base to HEAD (committed branch changes) plus uncommitted changes; on
  # ANY git failure return $true (skip the override = safe side) with a warning.
  param([Parameter(Mandatory = $true)][string]$Repository)
  $lock = 'pipeline/renv.lock'
  try {
    $ErrorActionPreference = 'Continue'
    $mergeBase = @(& git -C $Repository merge-base HEAD origin/main 2>$null |
      Select-Object -First 1)
    $mergeBaseCode = $LASTEXITCODE
    $base = if ($mergeBase.Count -gt 0) { [string]$mergeBase[0] } else { '' }
    if ($mergeBaseCode -ne 0 -or -not $base.Trim()) {
      Write-Warning 'volume runner: cannot resolve merge base for renv.lock check; skipping RENV_PATHS_LIBRARY override.'
      return $true
    }

    $committed = @(& git -C $Repository diff --name-only $base -- $lock 2>$null)
    $committedCode = $LASTEXITCODE
    $unstaged = @(& git -C $Repository diff --name-only -- $lock 2>$null)
    $unstagedCode = $LASTEXITCODE
    $staged = @(& git -C $Repository diff --name-only --cached -- $lock 2>$null)
    $stagedCode = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = 'Stop'
  }

  if ($committedCode -ne 0 -or $unstagedCode -ne 0 -or $stagedCode -ne 0) {
    Write-Warning 'volume runner: git diff failed for renv.lock check; skipping RENV_PATHS_LIBRARY override.'
    return $true
  }

  $changed = @($committed) + @($unstaged) + @($staged) |
    Where-Object { $_ -and $_.Trim() }
  return ($changed.Count -gt 0)
}

function Invoke-VolumeSchema {
  param([Parameter(Mandatory = $true)][string[]]$Arguments)
  # Scope RENV_PATHS_LIBRARY to this helper call only (the Python helper runs
  # Rscript scripts/publication_v2.R install-schema for `build`): restored after.
  $previousRenv = $env:RENV_PATHS_LIBRARY
  if ($Arguments.Count -gt 0 -and $Arguments[0] -eq 'build' -and
      -not $previousRenv -and -not (Test-RenvLockChanged -Repository $repo)) {
    $env:RENV_PATHS_LIBRARY = Join-Path $env:LOCALAPPDATA 'R\cache\R\renv\library\pipeline-fc1859c3'
  }
  try {
    try {
      $ErrorActionPreference = 'Continue'
      $output = & $python.Source $schemaHelper @Arguments 2>&1
      $code = $LASTEXITCODE
    } finally {
      $ErrorActionPreference = 'Stop'
    }
  } finally {
    [Environment]::SetEnvironmentVariable('RENV_PATHS_LIBRARY', $previousRenv, 'Process')
  }
  $text = (@($output) | ForEach-Object { "$_" }) -join "`n"
  if ($code -ne 0) { throw "volume schema helper failed: $text" }
  try { $text | ConvertFrom-Json }
  catch { throw "volume schema helper returned no JSON: $text" }
}

# `powershell -File` delivers `-ScriptArgs a,b` as one token; split it so the
# documented form behaves like the array an in-process caller passes.
if ($ScriptArgs.Count -eq 1 -and $ScriptArgs[0].Contains(',')) {
  $ScriptArgs = @($ScriptArgs[0] -split ',')
}

if ($SelfCheck) {
  if ($Script -or $ScriptArgs.Count -gt 0) {
    throw 'Refusing: -SelfCheck takes no -Script or -ScriptArgs.'
  }
} elseif (-not $Script) {
  throw 'Refusing: pass -SelfCheck or -Script <existing .R or .py file> [-ScriptArgs ...].'
}
Assert-VolumeTarget
Clear-VolumeEnvironment
Set-VolumePassfile
$env:PYTHONDONTWRITEBYTECODE = '1'

if (-not $python) {
  throw 'Refusing: python (with psycopg) is required on PATH for volume experiments.'
}
$freeStart = Get-DiskFreeBytes
if ($freeStart -lt $minFreeBytes) {
  throw ('Refusing: E: has only {0:N1} GB free; volume experiments need at least {1:N0} GB.' -f
    ($freeStart / 1GB), ($minFreeBytes / 1GB))
}

$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$scriptRoots = @(
  (Join-Path $repo 'pipeline'),
  (Join-Path $repo 'api'),
  'E:\Temp\opencode\volume-probe'
)
$head = 'unknown'
$dirty = $null
try {
  $head = [string](@(& git -C $repo rev-parse HEAD 2>$null) | Select-Object -First 1)
  $dirty = (@(& git -C $repo status --porcelain 2>$null).Count -gt 0)
} catch { }

$volumeScript = ''
$scriptHash = ''
$runtime = ''
if (-not $SelfCheck) {
  $volumeScript = Assert-VolumeScript -Path $Script
  $scriptHash = (Get-FileHash -LiteralPath $volumeScript -Algorithm SHA256).Hash
  $runtime = if ([IO.Path]::GetExtension($volumeScript).ToLowerInvariant() -eq '.r') {
    'Rscript'
  } else {
    'python'
  }
  if ($runtime -eq 'Rscript' -and
      -not (Get-Command Rscript -CommandType Application -ErrorAction SilentlyContinue)) {
    throw 'Refusing: Rscript is not on PATH.'
  }
}

$epoch = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
$token = [Guid]::NewGuid().ToString('N').Substring(0, 8)
$runId = '{0}-{1}' -f $epoch, $token
$schema = 'vol_{0}_{1}' -f $epoch, $token
if (-not (Test-Path -LiteralPath $receiptDir)) {
  New-Item -ItemType Directory -Path $receiptDir -Force | Out-Null
}
$receiptPath = Join-Path $receiptDir "volume-$runId.receipt.json"

$mutex = New-Object System.Threading.Mutex($false, $script:HeavyTestMutexName)
$acquired = $false
$startedAt = (Get-Date).ToUniversalTime().ToString('o')
$endedAt = ''
$buildAttempted = $false
$schemaBuilt = $false
$dropped = $false
$dropWarning = ''
$sweptSchemas = @()
$pgVersion = ''
$dbSizeStart = $null
$dbSizeAfterBuild = $null
$dbSizeDuring = $null
$dbSizeEnd = $null
$freeEnd = $null
$scriptExitCode = 0
$sizeGuardBreached = $false
$runError = ''
$exitCode = 1

function Write-VolumeSizeGuard {
  param([long]$Bytes, [string]$CheckPoint)
  if ($Bytes -gt $maxDatabaseBytes) {
    $script:sizeGuardBreached = $true
    $line = ('VOLUME SIZE GUARD BREACHED ({0}): pg_database_size(lusk_it_volume) is {1:N0} MB, limit {2:N0} MB. The schema is still dropped; investigate.' -f
      $CheckPoint, ($Bytes / 1MB), ($maxDatabaseBytes / 1MB))
    Write-Output $line
    Write-Warning $line
  }
}

try {
  $null = Enter-HeavyTestLock -Mutex $mutex -TimeoutSeconds 3600
  $acquired = $true
  Write-Output "Heavy-run lock acquired: $($script:HeavyTestMutexName)"
  $startedAt = (Get-Date).ToUniversalTime().ToString('o')

  $env:LUSK_VOLUME_DSN = Get-VolumeDsn
  $env:LUSK_VOLUME_SCHEMA = $schema

  $buildAttempted = $true
  $built = Invoke-VolumeSchema -Arguments @('build', '--name', $schema)
  $schemaBuilt = $true
  $pgVersion = [string]$built.postgres_version
  $dbSizeStart = [long]$built.database_size_bytes_before
  $dbSizeAfterBuild = [long]$built.database_size_bytes
  $dbSizeDuring = $dbSizeAfterBuild
  $sweptSchemas = @($built.swept_schemas)
  Write-Output ('PostgreSQL {0} | {1}@{2}:{3}/{4}' -f $pgVersion, $script:VolumeTarget.User,
    $script:VolumeTarget.Host, $script:VolumeTarget.Port, $script:VolumeTarget.Database)
  if ($sweptSchemas.Count) { Write-Output "Swept schemas: $($sweptSchemas -join ', ')" }
  else { Write-Output 'Swept schemas: none' }
  Write-Output "Schema built: $schema"
  Write-VolumeSizeGuard -Bytes $dbSizeAfterBuild -CheckPoint 'after build'

  if (-not $SelfCheck) {
    Write-Output ('Running: {0} {1} {2}' -f $runtime, $volumeScript, ($ScriptArgs -join ' ')).TrimEnd()
    if ($runtime -eq 'Rscript') {
      # R runs from pipeline/ so the project .Rprofile activates renv; the
      # library resolves to the main checkout's per AGENTS.md (a branch that
      # changes renv.lock runs WITHOUT this override).
      if (-not $env:RENV_PATHS_LIBRARY -and -not (Test-RenvLockChanged -Repository $repo)) {
        $env:RENV_PATHS_LIBRARY = Join-Path $env:LOCALAPPDATA 'R\cache\R\renv\library\pipeline-fc1859c3'
      }
      Push-Location (Join-Path $repo 'pipeline')
      try {
        try {
          $ErrorActionPreference = 'Continue'
          & Rscript $volumeScript @ScriptArgs
          $scriptExitCode = if ($null -eq $LASTEXITCODE) { 1 } else { [int]$LASTEXITCODE }
        } finally {
          $ErrorActionPreference = 'Stop'
        }
      } finally { Pop-Location }
    } else {
      Push-Location $repo
      try {
        try {
          $ErrorActionPreference = 'Continue'
          & $python.Source $volumeScript @ScriptArgs
          $scriptExitCode = if ($null -eq $LASTEXITCODE) { 1 } else { [int]$LASTEXITCODE }
        } finally {
          $ErrorActionPreference = 'Stop'
        }
      } finally { Pop-Location }
    }
    if ($scriptExitCode -ne 0) { $runError = "Script exited with code $scriptExitCode." }
  }
} catch {
  $runError = $_.Exception.Message
  Write-Output "VOLUME RUN ERROR: $runError"
} finally {
  # The command's peak size is checked even when it failed.
  if ($schemaBuilt -and -not $SelfCheck) {
    try {
      $dbSizeDuring = [long](Invoke-VolumeSchema -Arguments @('size')).database_size_bytes
    } catch {
      $dropWarning = "after-command size check failed: $($_.Exception.Message)"
    }
    Write-VolumeSizeGuard -Bytes $dbSizeDuring -CheckPoint 'after the command'
  }
  # Always drop the run schema: volume data never survives on E:, no -Keep.
  if ($buildAttempted) {
    try {
      $null = Invoke-VolumeSchema -Arguments @('drop', '--name', $schema)
      $dropped = $true
      Write-Output "Schema dropped: $schema"
    } catch {
      $dropWarning = $_.Exception.Message
      Write-Output "VOLUME CLEANUP ERROR: $dropWarning"
    }
  }
  if ($schemaBuilt -or $dropped) {
    try { $dbSizeEnd = [long](Invoke-VolumeSchema -Arguments @('size')).database_size_bytes }
    catch { $dropWarning = "$dropWarning size check failed: $($_.Exception.Message)" }
  }
  if ($null -ne $dbSizeEnd) {
    Write-VolumeSizeGuard -Bytes $dbSizeEnd -CheckPoint 'after cleanup'
  }
  try { $freeEnd = Get-DiskFreeBytes } catch { }

  if ($null -ne $dbSizeStart -and $null -ne $dbSizeEnd -and
      ($dbSizeEnd - $dbSizeStart) -gt $growthWarnBytes) {
    $line = ('VOLUME WARNING: lusk_it_volume is {0:N1} MB above its start size after cleanup ({1:N1} MB -> {2:N1} MB).' -f
      (($dbSizeEnd - $dbSizeStart) / 1MB), ($dbSizeStart / 1MB), ($dbSizeEnd / 1MB))
    Write-Output $line
    Write-Warning $line
  }
  if ($null -ne $freeStart -and $null -ne $freeEnd -and
      ($freeStart - $freeEnd) -gt $growthWarnBytes) {
    Write-Warning ('E: lost {0:N1} MB during this run; volume data may remain in the database.' -f
      (($freeStart - $freeEnd) / 1MB))
  }

  $succeeded = ($runError -eq '' -and -not $sizeGuardBreached -and
    $dropWarning -eq '' -and $dropped)
  $exitCode = if ($runError -and $scriptExitCode -ne 0) { $scriptExitCode }
    elseif ($runError -or -not $succeeded) { 1 }
    elseif ($scriptExitCode -ne 0) { $scriptExitCode }
    else { 0 }
  $endedAt = (Get-Date).ToUniversalTime().ToString('o')

  $receipt = [ordered]@{
    runner                 = 'run-volume.ps1'
    runner_version         = $RunnerVersion
    self_check             = [bool]$SelfCheck
    head                   = [string]$head
    dirty                  = $dirty
    script                 = $volumeScript
    script_sha256          = $scriptHash
    script_args            = @($ScriptArgs)
    runtime                = $runtime
    started_at_utc         = $startedAt
    ended_at_utc           = $endedAt
    schema                 = $schema
    schema_built           = $schemaBuilt
    dropped                = $dropped
    swept_schemas          = @($sweptSchemas)
    postgres_version       = $pgVersion
    database_size_bytes_start       = $dbSizeStart
    database_size_bytes_after_build = $dbSizeAfterBuild
    database_size_bytes_peak        = $dbSizeDuring
    database_size_bytes_end         = $dbSizeEnd
    disk_free_bytes_start  = $freeStart
    disk_free_bytes_end    = $freeEnd
    size_guard_breached    = $sizeGuardBreached
    exit_code              = $exitCode
    succeeded              = $succeeded
    error                  = $runError
    cleanup_error          = $dropWarning
  }
  try {
    $receipt | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $receiptPath -Encoding UTF8
    Write-Output "Volume receipt: $receiptPath"
  } catch {
    Write-Output "VOLUME RECEIPT ERROR: $($_.Exception.Message)"
    $exitCode = 1
  } finally {
    if ($acquired) { Exit-HeavyTestLock -Mutex $mutex } else { $mutex.Dispose() }
  }
}
exit $exitCode
