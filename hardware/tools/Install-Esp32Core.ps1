param([string]$CoreVersion = '3.3.12')

$ErrorActionPreference = 'Stop'
$arduinoData = Join-Path $env:LOCALAPPDATA 'Arduino15'
$indexPath = Join-Path $arduinoData 'package_index.json'
$index = Get-Content -LiteralPath $indexPath -Raw | ConvertFrom-Json
$espPackage = $index.packages | Where-Object name -eq 'esp32' | Select-Object -First 1
$platform = $espPackage.platforms | Where-Object version -eq $CoreVersion | Select-Object -First 1
if (-not $platform) { throw "ESP32 core $CoreVersion is missing from the Arduino index." }

$archives = [System.Collections.Generic.List[object]]::new()
$archives.Add($platform)
foreach ($dependency in $platform.toolsDependencies) {
    $package = $index.packages | Where-Object name -eq $dependency.packager | Select-Object -First 1
    $tool = $package.tools | Where-Object { $_.name -eq $dependency.name -and $_.version -eq $dependency.version } | Select-Object -First 1
    if (-not $tool) { throw "Missing tool: $($dependency.packager):$($dependency.name)@$($dependency.version)" }
    $system = $tool.systems | Where-Object host -eq 'x86_64-mingw32' | Select-Object -First 1
    if (-not $system) { $system = $tool.systems | Where-Object host -eq 'i686-mingw32' | Select-Object -First 1 }
    if (-not $system) { throw "No Windows archive for $($dependency.name)" }
    $archives.Add($system)
}

$staging = Join-Path $arduinoData 'staging\packages'
New-Item -ItemType Directory -Path $staging -Force | Out-Null
foreach ($archive in $archives) {
    $destination = Join-Path $staging $archive.archiveFileName
    $expectedHash = ($archive.checksum -split ':', 2)[1].ToLowerInvariant()
    if (Test-Path -LiteralPath $destination) {
        $actualHash = (Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actualHash -eq $expectedHash) {
            Write-Output "Cached: $($archive.archiveFileName)"
            continue
        }
    }

    $url = $archive.url.Replace('https://github.com/espressif/', 'https://dl.espressif.com/github_assets/espressif/')
    $partial = "$destination.partial"
    Write-Output ("Downloading: {0} ({1:N1} MB)" -f $archive.archiveFileName, ([double]$archive.size / 1MB))
    & curl.exe --silent --show-error --fail --location --retry 3 --output $partial $url
    if ($LASTEXITCODE -ne 0) { throw "Download failed: $url" }
    $actualHash = (Get-FileHash -LiteralPath $partial -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($actualHash -ne $expectedHash) { throw "Checksum mismatch: $($archive.archiveFileName)" }
    Move-Item -LiteralPath $partial -Destination $destination -Force
}

$cli = Join-Path $env:LOCALAPPDATA 'Programs\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe'
& $cli core install "esp32:esp32@$CoreVersion"
if ($LASTEXITCODE -ne 0) { throw "Arduino CLI core install failed with exit code $LASTEXITCODE" }
