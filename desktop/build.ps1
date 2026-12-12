param([switch] $Smoke)
$ErrorActionPreference = 'Stop'
$env:PSModulePath = "$PSHOME\Modules;$env:PSModulePath"
Import-Module Microsoft.PowerShell.Utility
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
$version = '1.0.3650.58'
$hash = '911A472128C82AC8BAA0C486C23342CC9DD6E7DC50D754E676726642CA065C60'
$cache = (New-Item -Force -ItemType Directory -Path .cache).FullName
$release = (New-Item -Force -ItemType Directory -Path release).FullName
$zip = Join-Path $cache 'webview.zip'
if (!(Test-Path -LiteralPath $zip) -or (Get-FileHash -LiteralPath $zip).Hash -ne $hash) {
    $uri = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg"
    Invoke-WebRequest -UseBasicParsing -Uri $uri -OutFile $zip
    if ((Get-FileHash -LiteralPath $zip).Hash -ne $hash) { throw 'WebView2 package verification failed' }
}
$sdk = Join-Path $cache 'WebView2'
if (!(Test-Path -LiteralPath "$sdk/lib/net462/Microsoft.Web.WebView2.Core.dll")) {
    Expand-Archive -LiteralPath $zip -DestinationPath $sdk -Force
}
$stage = (New-Item -ItemType Directory -Path "$cache/bundle-$([guid]::NewGuid().ToString('N'))").FullName
Copy-Item -LiteralPath dist -Destination "$stage/www" -Recurse
foreach ($file in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll') {
    Copy-Item -LiteralPath "$sdk/lib/net462/$file" -Destination $stage
}
Copy-Item -LiteralPath "$sdk/runtimes/win-x64/native/WebView2Loader.dll" -Destination $stage
Copy-Item -LiteralPath "$sdk/LICENSE.txt","$sdk/NOTICE.txt" -Destination $stage
node desktop\assets.mjs $stage
if ($LASTEXITCODE) { throw 'Asset generation failed' }

Add-Type -AssemblyName System.IO.Compression.FileSystem
$payload = Join-Path $cache 'payload.zip'
if (Test-Path -LiteralPath $payload) { Remove-Item -LiteralPath $payload }
[IO.Compression.ZipFile]::CreateFromDirectory($stage, $payload)
$compiler = "$env:WINDIR/Microsoft.NET/Framework64/v4.0.30319/csc.exe"
$exe = if ($Smoke) { "$cache/Moye.Test.exe" } else { "$release/Moye.exe" }
$flags = @('/nologo','/codepage:65001','/target:winexe','/platform:x64','/optimize+',
    "/out:$exe","/resource:$payload,bundle",'/win32icon:.cache\moye.ico','/win32manifest:desktop\app.manifest',
    '/r:System.IO.Compression.dll','/r:System.IO.Compression.FileSystem.dll','/r:System.Security.dll',
    '/r:System.Web.Extensions.dll','/r:System.Windows.Forms.dll','/r:System.Drawing.dll',
    "/r:$stage\Microsoft.Web.WebView2.Core.dll","/r:$stage\Microsoft.Web.WebView2.WinForms.dll")
if ($Smoke) { $flags += '/define:SMOKE'; $flags += 'desktop\Smoke.cs' }
& $compiler @flags desktop\Program.cs desktop\Files.cs
if ($LASTEXITCODE) { throw 'Native build failed' }
if ([IO.Path]::GetDirectoryName($stage) -eq $cache -and [IO.Path]::GetFileName($stage) -match '^bundle-[0-9a-f]{32}$') {
    Remove-Item -LiteralPath $stage -Recurse -Force
}
Write-Output "$exe ($((Get-Item -LiteralPath $exe).Length) bytes)"
if ($Smoke) {
    $testDir = (New-Item -ItemType Directory -Path "$cache/test-$([guid]::NewGuid().ToString('N'))").FullName
    $process = Start-Process -FilePath $exe -WindowStyle Hidden -WorkingDirectory $testDir -PassThru
    if (!$process.WaitForExit(35000)) { $process.Kill(); throw "Smoke test timed out in $testDir" }
    Get-Content -LiteralPath "$testDir/result.txt" -Encoding UTF8
    if ($process.ExitCode) { throw 'Desktop smoke test failed' }
}
