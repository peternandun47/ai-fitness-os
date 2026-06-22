# Setup local PostgreSQL for AI Fitness OS
# Usage:
#   $env:POSTGRES_ADMIN_PASSWORD = "your_postgres_password"
#   .\scripts\setup-local-postgres.ps1

param(
  [string]$PostgresPassword = $env:POSTGRES_ADMIN_PASSWORD,
  [string]$PostgresUser = "postgres",
  [string]$DbHost = "localhost",
  [int]$DbPort = 5432
)

$ErrorActionPreference = "Stop"

$psql = "C:\Program Files\PostgreSQL\17\bin\psql.exe"
if (-not (Test-Path $psql)) {
  $found = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($found) { $psql = $found.FullName } else { throw "psql not found. Install PostgreSQL or add it to PATH." }
}

if (-not $PostgresPassword) {
  throw "Set POSTGRES_ADMIN_PASSWORD to your local postgres superuser password, then re-run this script."
}

function Invoke-Psql {
  param(
    [string]$User,
    [string]$Password,
    [string]$Database,
    [string[]]$ExtraArgs
  )
  $env:PGPASSWORD = $Password
  $output = & $psql -U $User -h $DbHost -p $DbPort -d $Database -w @ExtraArgs 2>&1
  if ($LASTEXITCODE -ne 0) {
    throw "psql failed (exit $LASTEXITCODE): $output"
  }
  return $output
}

Write-Host "Creating fitness user..."
Invoke-Psql -User $PostgresUser -Password $PostgresPassword -Database postgres -ExtraArgs @(
  "-v", "ON_ERROR_STOP=1",
  "-c", @"
DO `$`$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'fitness') THEN
    CREATE USER fitness WITH PASSWORD 'fitness';
  ELSE
    ALTER USER fitness WITH PASSWORD 'fitness';
  END IF;
END
`$`$;
"@
) | Out-Null

Write-Host "Checking if database exists..."
$dbCheck = Invoke-Psql -User $PostgresUser -Password $PostgresPassword -Database postgres -ExtraArgs @(
  "-tAc", "SELECT 1 FROM pg_database WHERE datname = 'ai_fitness_os'"
)
$dbExists = if ($null -eq $dbCheck) { "" } else { ("$dbCheck").Trim() }

if ($dbExists -ne "1") {
  Write-Host "Creating database ai_fitness_os..."
  Invoke-Psql -User $PostgresUser -Password $PostgresPassword -Database postgres -ExtraArgs @(
    "-c", "CREATE DATABASE ai_fitness_os OWNER fitness;"
  ) | Out-Null
} else {
  Write-Host "Database ai_fitness_os already exists."
}

Invoke-Psql -User $PostgresUser -Password $PostgresPassword -Database postgres -ExtraArgs @(
  "-c", "GRANT ALL PRIVILEGES ON DATABASE ai_fitness_os TO fitness;"
) | Out-Null

Write-Host "Granting schema privileges..."
Invoke-Psql -User $PostgresUser -Password $PostgresPassword -Database ai_fitness_os -ExtraArgs @(
  "-c", "GRANT ALL ON SCHEMA public TO fitness;"
) | Out-Null
Invoke-Psql -User $PostgresUser -Password $PostgresPassword -Database ai_fitness_os -ExtraArgs @(
  "-c", "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO fitness;"
) | Out-Null
Invoke-Psql -User $PostgresUser -Password $PostgresPassword -Database ai_fitness_os -ExtraArgs @(
  "-c", "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO fitness;"
) | Out-Null

Write-Host "Verifying fitness user connection..."
Invoke-Psql -User fitness -Password fitness -Database ai_fitness_os -ExtraArgs @(
  "-c", "SELECT 'connected' AS status;"
) | Out-Null
Write-Host "Connection OK."

$root = Split-Path $PSScriptRoot -Parent
Set-Location $root

if (-not (Test-Path "backend\.env")) {
  Copy-Item "backend\.env.example" "backend\.env"
  Write-Host "Created backend\.env"
}

Write-Host "Running migrations..."
npm run db:migrate
if ($LASTEXITCODE -ne 0) { throw "Migrations failed." }

Write-Host "Seeding database..."
npm run db:seed
if ($LASTEXITCODE -ne 0) { throw "Seed failed." }

Write-Host ""
Write-Host "Done! Local PostgreSQL is ready."
Write-Host "  DATABASE_URL=postgresql://fitness:fitness@localhost:5432/ai_fitness_os"
Write-Host "  Start API: npm run dev"
