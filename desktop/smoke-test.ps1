# Installs the built app on this PC, checks that its window loads, then uninstalls it. Used by CI.
$ErrorActionPreference = 'Stop'
$setup = (Get-Item release/IPTV-Player-Setup-*.exe).FullName
$app = "$env:LOCALAPPDATA\Programs\IPTV Player"
$data = "$env:APPDATA\IPTV Player"
if ((Test-Path $app) -or (Test-Path $data)) { throw 'IPTV Player is already on this PC; refusing to touch it.' }

function Wait-For([string]$what, [scriptblock]$test) {
  foreach ($i in 1..60) {
    try { $r = & $test; if ($r) { Write-Host "ok: $what"; return $r } } catch {}
    Start-Sleep -Milliseconds 500
  }
  throw "Timed out: $what"
}

Start-Process $setup '/S' -Wait
Wait-For 'app installed' { Test-Path "$app\IPTV Player.exe" } | Out-Null
$author = (Get-Content package.json | ConvertFrom-Json).author
$entry = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' | Where-Object DisplayName -eq 'IPTV Player'
if ($entry.Publisher -ne $author) { throw "Wrong publisher in Installed apps: $($entry.Publisher)" }
foreach ($f in $setup, "$app\IPTV Player.exe") {
  $company = (Get-Item $f).VersionInfo.CompanyName
  if ("$company".Trim() -ne $author) { throw "Wrong company name in ${f}: $company" }
}
Write-Host "ok: publisher is $author"

$clock = [Diagnostics.Stopwatch]::StartNew()
Start-Process "$app\IPTV Player.exe" '--remote-debugging-port=9333'
$page = Wait-For 'window shows the app' {
  (Invoke-RestMethod http://127.0.0.1:9333/json) | Where-Object { $_.type -eq 'page' -and $_.url -like '*/accounts' -and $_.title -eq 'IPTV Player' }
}
Write-Host "Loaded $($page.url) after $($clock.ElapsedMilliseconds) ms"
Wait-For 'visible window' { Get-Process 'IPTV Player' | Where-Object { $_.MainWindowTitle -eq 'IPTV Player' } } | Out-Null
$status = (Invoke-WebRequest "$(([uri]$page.url).GetLeftPart('Authority'))/api/accounts" -SkipHttpErrorCheck).StatusCode
if ($status -ne 401) { throw "Another program could read the local server: $status" }

Get-Process 'IPTV Player' | Where-Object MainWindowHandle -ne 0 | ForEach-Object { $_.CloseMainWindow() | Out-Null }
Wait-For 'app closes fully' { -not (Get-Process 'IPTV Player' -ErrorAction SilentlyContinue) } | Out-Null
if (-not (Test-Path "$data\data\iptv.db")) { throw 'No data was saved.' }

Start-Process "$app\Uninstall IPTV Player.exe" '/S' -Wait
Wait-For 'uninstall removes the app' { -not (Test-Path $app) } | Out-Null
if (-not (Test-Path "$data\data\iptv.db")) { throw 'Uninstall removed data that should be kept.' }

Start-Process $setup '/S' -Wait
Wait-For 'reinstalled' { Test-Path "$app\Uninstall IPTV Player.exe" } | Out-Null
Start-Process "$app\Uninstall IPTV Player.exe" '/S --delete-app-data' -Wait
Wait-For 'uninstall with data removal' { -not (Test-Path $app) -and -not (Test-Path $data) } | Out-Null
$links = Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu", ([Environment]::GetFolderPath('Desktop')) -Recurse -Filter 'IPTV Player*.lnk'
if ($links) { throw "Shortcuts left behind: $links" }
Write-Host 'ok: nothing left behind'
