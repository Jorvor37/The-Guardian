$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$data = Join-Path $root '.guardian-data'
$server = Join-Path $root 'server.mjs'
New-Item -ItemType Directory -Force -Path $data | Out-Null
$pidFile = Join-Path $data 'guardian.pid'
if (Test-Path -LiteralPath $pidFile) {
    $oldId = [int](Get-Content -LiteralPath $pidFile -Raw)
    $old = Get-CimInstance Win32_Process -Filter "ProcessId = $oldId" -ErrorAction SilentlyContinue
    if ($old -and $old.CommandLine -like "*$server*") {
        Write-Output "The Guardian is already running with PID $oldId."
        exit 0
    }
    Remove-Item -LiteralPath $pidFile -Force
}
$node = (Get-Command node -ErrorAction Stop).Source
$dockerBin = Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\resources\bin'
if ((Test-Path -LiteralPath (Join-Path $dockerBin 'docker.exe') -PathType Leaf) -and ($env:PATH -split ';') -notcontains $dockerBin) {
    $env:PATH = "$dockerBin;$env:PATH"
}
$stdout = Join-Path $data 'guardian.out.log'
$stderr = Join-Path $data 'guardian.err.log'
$nodeArgs = @('--experimental-sqlite', ('"{0}"' -f $server))
$process = Start-Process -FilePath $node -ArgumentList $nodeArgs -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput $stdout -RedirectStandardError $stderr
Set-Content -LiteralPath $pidFile -Value $process.Id -NoNewline
Write-Output "Started The Guardian with PID $($process.Id). Check it with .\scripts\health.ps1."
