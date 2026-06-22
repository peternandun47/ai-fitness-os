# Reset PostgreSQL superuser password on Windows (PostgreSQL 17)
# MUST run PowerShell as Administrator
#
# Usage:
#   .\scripts\reset-postgres-password.ps1 -NewPassword "YourNewPassword123"

param(
  [Parameter(Mandatory = $true)]
  [string]$NewPassword,
  [string]$ServiceName = "postgresql-x64-17",
  [string]$DataDir = "C:\Program Files\PostgreSQL\17\data"
)

$ErrorActionPreference = "Stop"

$pgHba = Join-Path $DataDir "pg_hba.conf"
$psql = "C:\Program Files\PostgreSQL\17\bin\psql.exe"

if (-not (Test-Path $pgHba)) {
  throw "pg_hba.conf not found at $pgHba. Adjust -DataDir if PostgreSQL is installed elsewhere."
}

# Require admin (needed to edit Program Files + restart service)
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
  throw "Run PowerShell as Administrator, then run this script again."
}

$backup = "$pgHba.backup-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
Copy-Item $pgHba $backup
Write-Host "Backed up pg_hba.conf to $backup"

$content = Get-Content $pgHba -Raw
$trustContent = $content -replace 'scram-sha-256', 'trust'
Set-Content -Path $pgHba -Value $trustContent -NoNewline

Write-Host "Restarting PostgreSQL service ($ServiceName)..."
Restart-Service $ServiceName -Force
Start-Sleep -Seconds 3

Write-Host "Setting new postgres password..."
& $psql -U postgres -h localhost -d postgres -c "ALTER USER postgres WITH PASSWORD '$NewPassword';"

Write-Host "Restoring secure authentication (scram-sha-256)..."
Set-Content -Path $pgHba -Value $content -NoNewline

Write-Host "Restarting PostgreSQL again..."
Restart-Service $ServiceName -Force
Start-Sleep -Seconds 2

# Verify
$env:PGPASSWORD = $NewPassword
& $psql -U postgres -h localhost -d postgres -c "SELECT 'Password reset successful' AS status;"

Write-Host ""
Write-Host "Done. New postgres password is set."
Write-Host "Next, run app setup:"
Write-Host '  $env:POSTGRES_ADMIN_PASSWORD = "YourNewPassword123"'
Write-Host '  .\scripts\setup-local-postgres.ps1'
