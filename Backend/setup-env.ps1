$ErrorActionPreference = "Stop"

$dbPassword = Read-Host "Enter MySQL erp_app password" -AsSecureString
$dbPasswordPlain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR(
  [Runtime.InteropServices.Marshal]::SecureStringToBSTR($dbPassword)
)

if ([string]::IsNullOrWhiteSpace($dbPasswordPlain)) {
  throw "Database password cannot be empty."
}

$jwtBytes = New-Object byte[] 48
[Security.Cryptography.RandomNumberGenerator]::Fill($jwtBytes)
$jwtSecret = [Convert]::ToBase64String($jwtBytes)

@"
NODE_ENV=development
PORT=8080
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3303
MYSQL_DATABASE=erp
MYSQL_USER=erp_app
MYSQL_PASSWORD=$dbPasswordPlain
MYSQL_CONNECTION_LIMIT=10
JWT_SECRET=$jwtSecret
JWT_EXPIRES_MINUTES=30
CORS_ORIGINS=http://localhost:4200
"@ | Set-Content -LiteralPath ".env" -Encoding UTF8

Write-Host "Created .env locally. Database password was not displayed."
