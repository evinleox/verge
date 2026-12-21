$ErrorActionPreference = "Stop"

Write-Host "============================================" -ForegroundColor Red
Write-Host "  VERGE — One-Command Deployment Installer  "
Write-Host "============================================" -ForegroundColor Red

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Write-Error "Docker is required. Please install Docker Desktop first."
    exit 1
}

Write-Host ""
Write-Host "Select access mode:"
Write-Host "  1) Intranet IP (HTTP, e.g. http://192.168.1.50:3000)"
Write-Host "  2) Extranet Domain (Automatic HTTPS via Let's Encrypt)"
$mode = Read-Host "Choice [1]"
if ([string]::IsNullOrWhiteSpace($mode)) { $mode = "1" }

$bytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$jwtSecret = -join ($bytes | ForEach-Object { $_.ToString("x2") })

if ($mode -eq "2") {
    $domain = Read-Host "Enter your HTTPS domain (e.g. review.company.com)"
    $vergeSite = $domain
    $httpPort = "80"
    $httpsPort = "443"
    $publicUrl = "https://$domain"
} else {
    $hostIp = Read-Host "Enter server IP or hostname [localhost]"
    if ([string]::IsNullOrWhiteSpace($hostIp)) { $hostIp = "localhost" }
    $httpPort = Read-Host "Enter HTTP port [3000]"
    if ([string]::IsNullOrWhiteSpace($httpPort)) { $httpPort = "3000" }
    $vergeSite = ":80"
    $httpsPort = "8443"
    $publicUrl = "http://${hostIp}:${httpPort}"
}

@"
VERGE_SITE=$vergeSite
VERGE_HTTP_PORT=$httpPort
VERGE_HTTPS_PORT=$httpsPort
PUBLIC_URL=$publicUrl
JWT_SECRET=$jwtSecret
ADMIN_INITIAL_PASSWORD=
SMTP_HOST=mailpit
SMTP_PORT=1025
SMTP_USER=
SMTP_PASS=
SMTP_FROM=no-reply@company.com
SMTP_TLS=false
SMTP_TEST_RECIPIENT=
"@ | Set-Content -Path ".env" -Encoding UTF8

Write-Host ""
Write-Host "Generated .env -> $publicUrl" -ForegroundColor Green
Write-Host "Starting VERGE stack..."
docker compose up -d --build

Write-Host ""
Write-Host "VERGE is running at: $publicUrl" -ForegroundColor Green
Write-Host "Check first-boot random admin password with: docker compose logs backend"
