param([ValidateSet('baseline')][string]$Mode = 'baseline')

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$compose = Join-Path $root 'deployment\juice-shop-pilot.compose.yml'
$caseScript = (Resolve-Path (Join-Path $root 'tests\cases\login-sqli.mjs')).Path
$image = 'bkimminich/juice-shop@sha256:7f7539921b046863f2fc48b84061f957e50b3aa4652ae0a62014a2fc25654d0b'
$dockerCommand = Get-Command docker -ErrorAction SilentlyContinue
$docker = if ($dockerCommand) { $dockerCommand.Source } else { Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\resources\bin\docker.exe' }
if (-not (Test-Path -LiteralPath $docker)) { throw 'Docker Desktop CLI is unavailable.' }
$dockerBin = Split-Path -Parent $docker
if (($env:PATH -split ';') -notcontains $dockerBin) { $env:PATH = "$dockerBin;$env:PATH" }

$target = & $docker compose -f $compose ps --status running -q target
if ($LASTEXITCODE -ne 0 -or -not $target) { throw 'Start the pinned pilot target before running its case check.' }

$network = 'guardian-juice-shop-pilot_target'
$mount = "type=bind,source=$caseScript,target=/guardian/login-sqli.mjs,readonly"
& $docker run --pull=never --rm --network $network --read-only --cap-drop ALL `
  --security-opt no-new-privileges:true --pids-limit 64 --memory 256m --cpus 0.5 --user 1000:1000 `
  --mount $mount --entrypoint /nodejs/bin/node $image /guardian/login-sqli.mjs $Mode
if ($LASTEXITCODE -ne 0) { throw "The $Mode SQL injection case check failed (exit $LASTEXITCODE)." }
