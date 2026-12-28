# Installs the Microsoft Store package on this PC with a throwaway certificate, opens it, removes it. Used by CI.
$ErrorActionPreference = 'Stop'
$package = (Get-Item release/store/Microsoft-Store-upload-*.appx).FullName
$copy = "$env:RUNNER_TEMP\store-test.appx"
Copy-Item $package $copy -Force

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($package)
$reader = [IO.StreamReader]::new($zip.GetEntry('AppxManifest.xml').Open())
[xml]$manifest = $reader.ReadToEnd()
$reader.Dispose(); $zip.Dispose()
$id = $manifest.Package.Identity
if ($id.Version -notmatch '^[1-9]\d*\.\d+\.\d+\.0$') { throw "The Store does not accept version $($id.Version)" }
Write-Host "ok: package $($id.Name) $($id.Version)"

$kit = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\*\x64\signtool.exe" | Sort-Object FullName | Select-Object -Last 1
$cert = New-SelfSignedCertificate -Type Custom -Subject $id.Publisher -KeyUsage DigitalSignature -CertStoreLocation Cert:\CurrentUser\My `
  -TextExtension '2.5.29.37={text}1.3.6.1.5.5.7.3.3', '2.5.29.19={text}'
Export-Certificate -Cert $cert -FilePath "$env:RUNNER_TEMP\test.cer" | Out-Null
Import-Certificate -FilePath "$env:RUNNER_TEMP\test.cer" -CertStoreLocation Cert:\LocalMachine\TrustedPeople | Out-Null
& $kit.FullName sign /fd SHA256 /sha1 $cert.Thumbprint $copy | Out-Null
if ($LASTEXITCODE) { throw 'Could not sign the test copy.' }

function Wait-For([string]$what, [scriptblock]$test) {
  foreach ($i in 1..80) {
    try { $r = & $test; if ($r) { Write-Host "ok: $what"; return $r } } catch {}
    Start-Sleep -Milliseconds 500
  }
  throw "Timed out: $what"
}

# In Windows PowerShell, because the package commands are unreliable in PowerShell 7.
powershell -NoProfile -Command "Add-AppxPackage '$copy'"
if ($LASTEXITCODE) { throw 'The Store package did not install.' }
$installed = powershell -NoProfile -Command "(Get-AppxPackage '$($id.Name)').PackageFamilyName"
if (-not $installed) { throw 'The Store package is not installed.' }
Write-Host 'ok: Store package installed'

$name = (Get-Content desktop/store.json | ConvertFrom-Json).name
Start-Process "shell:AppsFolder\$installed!$($manifest.Package.Applications.Application.Id)"
Wait-For 'Store app window' { Get-Process 'IPTV Player' | Where-Object { $_.MainWindowTitle -eq $name } } | Out-Null
Wait-For 'Store app server' { (Invoke-RestMethod http://127.0.0.1:47831/api/health).ok } | Out-Null
$data = "$env:LOCALAPPDATA\Packages\$installed"
Wait-For 'Store app keeps its data in its own package folder' { Get-ChildItem $data -Recurse -Filter iptv.db } | Out-Null

Get-Process 'IPTV Player' | Where-Object MainWindowHandle -ne 0 | ForEach-Object { $_.CloseMainWindow() | Out-Null }
Wait-For 'Store app closes fully' { -not (Get-Process 'IPTV Player' -ErrorAction SilentlyContinue) } | Out-Null
powershell -NoProfile -Command "Get-AppxPackage '$($id.Name)' | Remove-AppxPackage"
Wait-For 'Store app and its data are removed' { -not (Test-Path $data) -and -not (Test-Path "$env:APPDATA\IPTV Player Store Edition") } | Out-Null

# Microsoft's own pre-check. Informational: the Store runs it again.
$appcert = "${env:ProgramFiles(x86)}\Windows Kits\10\App Certification Kit\appcert.exe"
if (Test-Path $appcert) {
  $report = "$env:RUNNER_TEMP\wack.xml"
  $check = Start-Process $appcert "test -appxpackagepath `"$copy`" -reportoutputpath `"$report`"" -PassThru -WindowStyle Hidden
  if (-not $check.WaitForExit(480000)) { $check.Kill(); Write-Host 'Certification Kit: did not finish in time' }
  elseif (Test-Path $report) {
    [xml]$x = Get-Content $report
    Write-Host "Certification Kit overall: $($x.REPORT.OVERALL_RESULT)"
    $x.SelectNodes('//TEST') | ForEach-Object {
      $result = $_.RESULT.InnerText
      if ($result -ne 'PASS') {
        Write-Host "Certification Kit ${result}: $($_.NAME) (optional: $($_.OPTIONAL))"
        $_.SelectNodes('MESSAGES/MESSAGE') | Select-Object -First 4 | ForEach-Object { Write-Host "Certification Kit detail: $($_.TEXT)" }
      }
    }
  } else { Write-Host 'Certification Kit: no report' }
} else { Write-Host 'Certification Kit: not on this machine' }
exit 0
