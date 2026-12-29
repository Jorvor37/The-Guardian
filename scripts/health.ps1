$ErrorActionPreference = 'Stop'
$port = if ($env:PORT) { $env:PORT } else { '4311' }
Invoke-RestMethod -Uri "http://127.0.0.1:$port/api/health" -TimeoutSec 3 | Format-List

