$ErrorActionPreference = 'Stop'
$env:PSModulePath = "$PSHOME\Modules;$env:PSModulePath"
Import-Module Microsoft.PowerShell.Utility
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
if (!(Test-Path -LiteralPath 'release\Moye.exe')) { throw 'Run npm run desktop first.' }

$archive = '.cache\wixbin.zip'
$hash = 'E1864FCA96756322EAA1D8AC64BB9EC2CA83ADCD25B2DA08126CAB8AD9C681F2'
if (!(Test-Path -LiteralPath $archive) -or (Get-FileHash -LiteralPath $archive).Hash -ne $hash) {
    $uri = 'https://api.nuget.org/v3-flatcontainer/wixsharp.wix.bin/3.14.1/wixsharp.wix.bin.3.14.1.nupkg'
    Invoke-WebRequest -UseBasicParsing -Uri $uri -OutFile $archive
    if ((Get-FileHash -LiteralPath $archive).Hash -ne $hash) { throw 'WiX checksum mismatch' }
}
$bin = '.cache\wixbin\tools\bin'
if (!(Test-Path -LiteralPath "$bin\light.exe")) {
    Expand-Archive -LiteralPath $archive -DestinationPath .cache\wixbin -Force
}
$version = (Get-Content -Raw -Encoding UTF8 -LiteralPath package.json | ConvertFrom-Json).version
if ((Get-Item -LiteralPath release\Moye.exe).VersionInfo.FileVersion -ne "$version.0") {
    throw 'Installer and executable versions differ'
}
& "$bin\candle.exe" -nologo -arch x64 "-dVersion=$version" -out .cache\Moye.wixobj desktop\Moye.wxs
if ($LASTEXITCODE) { throw 'Installer compilation failed' }
# ICE91 only flags per-user paths for per-machine deployments. This MSI is exclusively per-user.
& "$bin\light.exe" -nologo -ext WixUIExtension -cultures:zh-cn -sice:ICE91 -spdb -out release\Moye-Setup-x64.msi .cache\Moye.wixobj
if ($LASTEXITCODE) { throw 'Installer linking failed' }
$lines = foreach ($asset in 'Moye-Setup-x64.msi','Moye.exe') {
    $digest = (Get-FileHash -LiteralPath "release\$asset").Hash.ToLowerInvariant()
    "$digest  $asset"
}
$lines | Set-Content -LiteralPath release\SHA256SUMS.txt -Encoding ascii
$lines
