# One-command launcher for the full UniVote Crypto local presentation stack
# Starts: (1) Data generation if missing, (2) Hardhat node, (3) Contract deploy,
#         (4) Authority & Relayer API (port 3001), (5) React Vite UI (port 5173)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

Write-Host "=== UniVote Crypto - Starting Full Demo Stack ===" -ForegroundColor Cyan

# 1. Ensure dataset exists
if (-not (Test-Path "$Root\data\election-public.json") -or -not (Test-Path "$Root\data\authority-secrets.json")) {
    Write-Host "[1/5] Generating virtual 5-year dataset, Merkle trees, and RSA-2048 keys..." -ForegroundColor Yellow
    node scripts/generate-data.js
} else {
    Write-Host "[1/5] Existing dataset found in data/." -ForegroundColor Green
}

# 2. Compile smart contract
Write-Host "[2/5] Compiling Solidity contract..." -ForegroundColor Yellow
& npx.cmd hardhat compile

# 3. Start local Hardhat node in a new window if port 8545 is not listening
$port8545 = Test-NetConnection -ComputerName 127.0.0.1 -Port 8545 -WarningAction SilentlyContinue
if (-not $port8545.TcpTestSucceeded) {
    Write-Host "[3/5] Launching local Hardhat blockchain node on :8545..." -ForegroundColor Yellow
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$Root'; npx.cmd hardhat node"
    Start-Sleep -Seconds 4
} else {
    Write-Host "[3/5] Hardhat node already running on :8545." -ForegroundColor Green
}

# 4. Deploy contract
Write-Host "[4/5] Deploying UniversityElection.sol to localhost..." -ForegroundColor Yellow
& npx.cmd hardhat run scripts/deploy.js --network localhost

# 5. Start Authority API and React Frontend in separate windows
Write-Host "[5/5] Launching Authority API (:3001) and React Frontend (:5173)..." -ForegroundColor Yellow
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$Root'; node server/authority.js"
Start-Sleep -Seconds 2
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$Root\frontend'; npm.cmd run dev"

Write-Host ""
Write-Host "All services started!" -ForegroundColor Green
Write-Host "  Web App:       http://localhost:5173" -ForegroundColor White
Write-Host "  Authority API: http://127.0.0.1:3001/api/health" -ForegroundColor White
Write-Host "  Hardhat RPC:   http://127.0.0.1:8545" -ForegroundColor White
