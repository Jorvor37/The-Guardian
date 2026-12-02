$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$data = Join-Path $root '.guardian-data'
$server = Join-Path $root 'server.mjs'
$pidFile = Join-Path $data 'guardian.pid'
if (-not (Test-Path -LiteralPath $pidFile)) {
    Write-Output 'No Guardian PID file was found.'
    exit 0
}
$guardianProcessId = [int](Get-Content -LiteralPath $pidFile -Raw)
$process = Get-CimInstance Win32_Process -Filter "ProcessId = $guardianProcessId" -ErrorAction SilentlyContinue
if (-not $process) {
    Remove-Item -LiteralPath $pidFile -Force
    Write-Output 'The recorded Guardian process is already stopped.'
    exit 0
}
if ($process.CommandLine -notlike "*$server*") {
    throw "PID $guardianProcessId is not running this Guardian server; left it untouched."
}
$node = (Get-Command node -ErrorAction Stop).Source
& $node -e "process.kill($guardianProcessId, 'SIGTERM')"
Wait-Process -Id $guardianProcessId -Timeout 10 -ErrorAction SilentlyContinue
if (Get-Process -Id $guardianProcessId -ErrorAction SilentlyContinue) {
    throw "Guardian PID $guardianProcessId did not exit after graceful stop; left PID file in place."
}
Remove-Item -LiteralPath $pidFile -Force
Write-Output "Stopped The Guardian process $guardianProcessId."
