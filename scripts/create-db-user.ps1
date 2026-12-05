# One-time local setup: creates the "tharai" Postgres login + "tharai_fleet" database.
# Asks for the postgres superuser password (type it here; it is not stored).
# Everything printed is also written to scripts\create-db-user.log (no passwords are logged).
$psql = 'C:\Program Files\PostgreSQL\17\bin\psql.exe'
$sql = Join-Path $PSScriptRoot 'create-db-user.sql'
$log = Join-Path $PSScriptRoot 'create-db-user.log'
"=== $(Get-Date -Format s) ===" | Out-File $log -Encoding utf8

function Log($msg) { $msg | Out-File $log -Append -Encoding utf8 }

Write-Host 'Step 1: enter the password of the "postgres" superuser when asked.' -ForegroundColor Cyan
$out = & $psql -h 127.0.0.1 -p 5432 -U postgres -d postgres -v ON_ERROR_STOP=1 -f $sql 2>&1
$code = $LASTEXITCODE
$out | ForEach-Object { Write-Host $_; Log "$_" }
Log "setup exit code: $code"
if ($code -ne 0) {
  Write-Host "Setup FAILED (exit $code) - see the messages above." -ForegroundColor Red
  exit 1
}

Write-Host 'Step 2: checking that the tharai login works...' -ForegroundColor Cyan
$env:PGPASSWORD = 'tharai'
$check = & $psql -h 127.0.0.1 -p 5432 -U tharai -d tharai_fleet -w -t -c "select 'LOGIN_OK as ' || current_user" 2>&1
$code2 = $LASTEXITCODE
Remove-Item Env:PGPASSWORD
$check | ForEach-Object { Write-Host $_; Log "$_" }
Log "check exit code: $code2"
if ($code2 -eq 0) { Write-Host 'Database user ready.' -ForegroundColor Green } else { Write-Host 'The tharai login still fails - see above.' -ForegroundColor Red }
