param([switch]$SkipBuild)

$ErrorActionPreference = 'Stop'
$project = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$arduino = Join-Path $env:LOCALAPPDATA 'Programs\Arduino IDE\resources\app\lib\backend\resources\arduino-cli.exe'
$wokwi = Join-Path $env:USERPROFILE '.wokwi\bin\wokwi-cli.exe'

if (-not (Test-Path -LiteralPath $wokwi)) { throw "Wokwi CLI was not found at $wokwi" }
if (-not $SkipBuild -and -not (Test-Path -LiteralPath $arduino)) {
    throw "Arduino CLI was not found at $arduino"
}

$env:WOKWI_CLI_TOKEN = [Environment]::GetEnvironmentVariable('WOKWI_CLI_TOKEN', 'User')
if (-not $env:WOKWI_CLI_TOKEN) { throw 'WOKWI_CLI_TOKEN is not set as a Windows user environment variable.' }

Push-Location $project
try {
    if (-not $SkipBuild) {
        & $arduino compile --fqbn esp32:esp32:nodemcu-32s --output-dir build firmware/TalanRelay
        if ($LASTEXITCODE -ne 0) { throw 'ESP32 firmware build failed.' }
        # Simulation-only build: Wokwi cannot emulate Bluetooth Classic.
        & $arduino compile --fqbn esp32:esp32:nodemcu-32s --build-property 'compiler.cpp.extra_flags=-DTALAN_WOKWI' --output-dir build/wokwi firmware/TalanRelay
        if ($LASTEXITCODE -ne 0) { throw 'ESP32 Wokwi firmware build failed.' }
        $chipSource = Join-Path $project 'chips\e220.chip.c'
        $chipBinary = Join-Path $project 'chips\e220.chip.wasm'
        if (-not (Test-Path -LiteralPath $chipBinary) -or
            (Get-Item -LiteralPath $chipBinary).LastWriteTimeUtc -lt (Get-Item -LiteralPath $chipSource).LastWriteTimeUtc) {
            & $wokwi chip compile chips/e220.chip.c -o chips/e220.chip.wasm
            if ($LASTEXITCODE -ne 0) { throw 'E220 simulation chip build failed.' }
        }
    }
    & $wokwi lint --offline .
    if ($LASTEXITCODE -ne 0) { throw 'Wokwi diagram validation failed.' }
    python tools/wokwi-mcp-check.py
    if ($LASTEXITCODE -ne 0) { throw 'Wokwi MCP routing check failed.' }
} finally {
    Pop-Location
}
