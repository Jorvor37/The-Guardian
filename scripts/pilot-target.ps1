param([ValidateSet('start', 'stop', 'status')][string]$Action = 'status')

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$compose = Join-Path $root 'deployment\juice-shop-pilot.compose.yml'
$dockerCommand = Get-Command docker -ErrorAction SilentlyContinue
$docker = if ($dockerCommand) { $dockerCommand.Source } else { Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\resources\bin\docker.exe' }
if (-not (Test-Path -LiteralPath $docker)) { throw 'Docker Desktop CLI is unavailable. Install and start Docker Desktop first.' }
$dockerBin = Split-Path -Parent $docker
if (($env:PATH -split ';') -notcontains $dockerBin) { $env:PATH = "$dockerBin;$env:PATH" }

if ($Action -eq 'start') {
    & $docker compose -f $compose up --detach
    if ($LASTEXITCODE -ne 0) { throw "Docker Compose failed to start the pinned target (exit $LASTEXITCODE)." }
    $probe = "fetch('http://127.0.0.1:3000').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        & $docker compose -f $compose exec -T target /nodejs/bin/node -e $probe *> $null
        if ($LASTEXITCODE -eq 0) {
            Write-Output 'Pinned Juice Shop is responding only on the internal Docker network.'
            exit 0
        }
        Start-Sleep -Seconds 1
    }
    & $docker compose -f $compose logs --tail 50 target
    throw 'Pinned target did not become ready within 60 seconds.'
}

if ($Action -eq 'stop') {
    & $docker compose -f $compose down --remove-orphans
    if ($LASTEXITCODE -ne 0) { throw "Docker Compose failed to stop the pilot target (exit $LASTEXITCODE)." }
    exit 0
}

& $docker compose -f $compose ps
if ($LASTEXITCODE -ne 0) { throw "Docker Compose status failed (exit $LASTEXITCODE)." }
