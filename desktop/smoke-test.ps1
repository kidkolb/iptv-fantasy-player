# Installs the built app on this PC, checks that its window loads, then uninstalls it. Used by CI.
$ErrorActionPreference = 'Stop'
$setup = (Get-Item release/IPTV-Player-Setup-*.exe).FullName
$newer = (Get-Item release-next/IPTV-Player-Setup-99.0.0.exe -ErrorAction SilentlyContinue).FullName # To test updating.
$app = "$env:LOCALAPPDATA\Programs\IPTV Player"
$data = "$env:APPDATA\IPTV Player"
if ((Test-Path $app) -or (Test-Path $data)) { throw 'IPTV Player is already on this PC; refusing to touch it.' }

function Wait-For([string]$what, [scriptblock]$test) {
  foreach ($i in 1..60) {
    try { $r = & $test; if ($r) { Write-Host "ok: $what"; return $r } } catch {}
    Start-Sleep -Milliseconds 500
  }
  Write-Host "Running:"
  Get-CimInstance Win32_Process | Where-Object { $_.Name -like 'IPTV*' } | ForEach-Object { Write-Host "  $($_.ProcessId) from $($_.ParentProcessId): $($_.CommandLine)" }
  Get-Process 'IPTV*' -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | ForEach-Object { Write-Host "  window of $($_.Id): $($_.MainWindowTitle)" }
  try { (Invoke-RestMethod http://127.0.0.1:9333/json) | ForEach-Object { Write-Host "  page: $($_.type) $($_.url)" } } catch { Write-Host "  no debug port: $_" }
  Get-ChildItem $app, $data -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "  $($_.FullName) $($_.LastWriteTime)" }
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
  (Invoke-RestMethod http://127.0.0.1:9333/json) | Where-Object { $_.type -eq 'page' -and $_.url -like '*/settings' -and $_.title -eq 'IPTV Player' }
}
Write-Host "Loaded $($page.url) after $($clock.ElapsedMilliseconds) ms"
Wait-For 'visible window' { Get-Process 'IPTV Player' | Where-Object { $_.MainWindowTitle -eq 'IPTV Player' } } | Out-Null
$status = (Invoke-WebRequest "$(([uri]$page.url).GetLeftPart('Authority'))/api/accounts" -SkipHttpErrorCheck).StatusCode
if ($status -ne 401) { throw "Another program could read the local server: $status" }

function Close-App {
  Get-Process 'IPTV Player' | Where-Object MainWindowHandle -ne 0 | ForEach-Object { $_.CloseMainWindow() | Out-Null }
  Wait-For 'app closes fully' { -not (Get-Process 'IPTV Player' -ErrorAction SilentlyContinue) } | Out-Null
}
Close-App

if ($newer) {
  $folder = Split-Path $newer
  @{ tag_name = 'v99.0.0'; assets = @(@{
    name = Split-Path $newer -Leaf; size = (Get-Item $newer).Length
    digest = 'sha256:' + (Get-FileHash $newer -Algorithm SHA256).Hash.ToLower()
    browser_download_url = "http://127.0.0.1:8092/$(Split-Path $newer -Leaf)"
  }) } | ConvertTo-Json -Depth 5 | Set-Content "$folder/latest.json"
  $files = Start-Process python '-m', 'http.server', '8092', '--bind', '127.0.0.1', '--directory', "`"$folder`"" -PassThru -WindowStyle Hidden
  try {
    Wait-For 'newer version is served' { (Invoke-RestMethod http://127.0.0.1:8092/latest.json).tag_name -eq 'v99.0.0' } | Out-Null
    $env:IPTV_PLAYER_TEST_UPDATE = 'http://127.0.0.1:8092/latest.json'
    Start-Process "$app\IPTV Player.exe" '--remote-debugging-port=9333'
    Wait-For 'app opens again' { (Invoke-RestMethod http://127.0.0.1:9333/json) | Where-Object { $_.type -eq 'page' -and $_.url -like '*/settings' } } | Out-Null
    node desktop/update-test.ts
    if ($LASTEXITCODE) { throw 'The update could not be started.' }
    Wait-For 'update installed' { (Get-Item "$app\IPTV Player.exe").VersionInfo.ProductVersion -like '99.0.0*' } | Out-Null
    Wait-For 'new version opens by itself' { Get-Process 'IPTV Player' | Where-Object { $_.MainWindowTitle -eq 'IPTV Player' } } | Out-Null
    Close-App
    Wait-For 'installer finished' { -not (Get-Process 'IPTV-Player-Setup*' -ErrorAction SilentlyContinue) } | Out-Null
    Start-Process "$app\IPTV Player.exe" '--remote-debugging-port=9333'
    Wait-For 'account kept after the update' { (Invoke-RestMethod http://127.0.0.1:9333/json) | Where-Object { $_.type -eq 'page' -and $_.url -like '*/a/*/live' } } | Out-Null
    Close-App
  } finally {
    Stop-Process $files -ErrorAction SilentlyContinue
    $env:IPTV_PLAYER_TEST_UPDATE = $null
  }
}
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
