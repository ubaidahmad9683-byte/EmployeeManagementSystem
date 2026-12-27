param(
  [Parameter(Mandatory = $true)]
  [string]$BackupDirectory
)

$requiredVariables = @("MYSQL_HOST", "MYSQL_PORT", "MYSQL_DATABASE", "MYSQL_USER", "MYSQL_PWD")
foreach ($name in $requiredVariables) {
  if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name))) {
    throw "Required environment variable $name is not set."
  }
}

if (-not (Test-Path -LiteralPath $BackupDirectory -PathType Container)) {
  throw "Backup directory does not exist: $BackupDirectory"
}

$dumpCommand = Get-Command mysqldump.exe -ErrorAction SilentlyContinue
if (-not $dumpCommand) {
  throw "mysqldump.exe was not found on PATH."
}

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$outputPath = Join-Path (Resolve-Path -LiteralPath $BackupDirectory).Path "$($env:MYSQL_DATABASE)-$stamp.sql"
if (Test-Path -LiteralPath $outputPath) {
  throw "Refusing to overwrite existing backup: $outputPath"
}

& $dumpCommand.Source `
  --host=$env:MYSQL_HOST `
  --port=$env:MYSQL_PORT `
  --user=$env:MYSQL_USER `
  --single-transaction `
  --routines `
  --triggers `
  --events `
  --hex-blob `
  --databases $env:MYSQL_DATABASE `
  "--result-file=$outputPath"

if ($LASTEXITCODE -ne 0) {
  throw "mysqldump failed with exit code $LASTEXITCODE. Inspect the partial backup before retrying: $outputPath"
}

Write-Output "Database backup created: $outputPath"
