param([ValidateSet('baseline','candidate')][string]$Variant, [switch]$Final)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
$docker=Join-Path $env:LOCALAPPDATA 'Programs/DockerDesktop/resources/bin/docker.exe'
$image='bkimminich/juice-shop@sha256:7f7539921b046863f2fc48b84061f957e50b3aa4652ae0a62014a2fc25654d0b'
$options=@('run','--detach','--network','none','--cap-drop','ALL','--security-opt','no-new-privileges','--memory','4g','--cpus','2','--pids-limit','256')
if ($Variant -eq 'candidate') {
    $file=(Resolve-Path "$PSScriptRoot/login.candidate.js").Path
    $options+=@('--mount',"type=bind,source=$file,target=/juice-shop/build/routes/login.js,readonly")
}
$id=& $docker @options $image
try {
    $ready="fetch('http://127.0.0.1:3000').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
    $PSNativeCommandUseErrorActionPreference=$false
    for ($i=0;$i -lt 60;$i++) {
        & $docker exec $id /nodejs/bin/node -e $ready *> $null
        if ($LASTEXITCODE -eq 0) {break}
        Start-Sleep -Seconds 1
    }
    if ($i -eq 60) {throw 'Application readiness timed out'}
    $PSNativeCommandUseErrorActionPreference=$true
    if ($Final) {
        $observed = Get-Content -Raw "$PSScriptRoot/final-checks.cjs" | & $docker exec -i $id /nodejs/bin/node -
        $evidence = $observed | ConvertFrom-Json
        $info = (& $docker inspect $id | ConvertFrom-Json)[0]
        $evidence | Add-Member publishedPorts @($info.NetworkSettings.Ports.psobject.Properties | Where-Object Value | ForEach-Object Name)
        $evidence | Add-Member privileged $info.HostConfig.Privileged
        $evidence | Add-Member network $info.HostConfig.NetworkMode
        $evidence | ConvertTo-Json -Depth 8 | Set-Content "$PSScriptRoot/final-$Variant.json"
        return
    }
    $result=Get-Content -Raw "$PSScriptRoot/functional-checks.cjs" | & $docker exec -i $id /nodejs/bin/node -
    $result | ConvertFrom-Json | ConvertTo-Json | Set-Content "$PSScriptRoot/$Variant.json"
    $result
} finally { & $docker rm -f $id | Out-Null }
