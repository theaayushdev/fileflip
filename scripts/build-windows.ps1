# Run on a Windows x64 release host with a code-signing certificate in the user store.
param([Parameter(Mandatory)][ValidatePattern('^[0-9A-Fa-f]{40}$')][string]$Thumbprint)
$ErrorActionPreference = 'Stop'
function Invoke-ReleaseTool([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed" }
}
$root = Split-Path $PSScriptRoot -Parent
$stage = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
$version = (Get-Content "$root/package.json" -Raw | ConvertFrom-Json).version
$node = (Get-Command node.exe).Source
$installer = "$root/dist/fileflip-$version-x64.exe"
New-Item -ItemType Directory $stage | Out-Null
try {
    foreach ($entry in 'src','bin','package.json','package-lock.json','PRIVACY.md','SECURITY.md','README.md','LICENSE') {
        Copy-Item -LiteralPath "$root/$entry" -Destination $stage -Recurse
    }
    Copy-Item $node "$stage/node.exe"
    Copy-Item "$(Split-Path $node)/LICENSE" "$stage/NODE-LICENSE"
    Push-Location $stage
    try {
        Invoke-ReleaseTool 'npm.cmd' @('ci','--omit=dev')
        Invoke-ReleaseTool $node @('-e',"require('electron')")
    } finally { Pop-Location }
    Invoke-ReleaseTool 'ISCC.exe' @("/DVersion=$version","/DStage=$stage","$PSScriptRoot/windows.iss")
    Invoke-ReleaseTool 'signtool.exe' @('sign','/sha1',$Thumbprint,'/fd','SHA256','/tr','http://timestamp.digicert.com','/td','SHA256',$installer)
    Invoke-ReleaseTool 'signtool.exe' @('verify','/pa',$installer)
    $signature = Get-AuthenticodeSignature -LiteralPath $installer
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Thumbprint -ne $Thumbprint) {
        throw 'Unexpected installer signature'
    }
} finally { Remove-Item -LiteralPath $stage -Recurse -Force }
