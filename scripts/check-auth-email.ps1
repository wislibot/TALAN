<#
.SYNOPSIS
  Does the account-upgrade email pipeline actually work? Answers in two seconds.

.DESCRIPTION
  Reproduces exactly what app/account.tsx does when somebody taps "Send me a code":

      supabase.auth.signInAnonymously()    ->  POST /auth/v1/signup
      supabase.auth.updateUser({ email })  ->  PUT  /auth/v1/user

  and prints the real HTTP status and error body.

  This exists because a RELEASE build cannot tell you any of that. The client's own
  `trace()` calls are stripped behind `__DEV__`, so every server-side failure — manual
  linking switched off, SMTP misconfigured, rate limit — reaches the phone as the same
  short sentence. Debugging that by rebuilding the APK and re-tapping is a five-minute
  loop; this is a two-second one.

  The failures it distinguishes, all of which look identical on the device:

    HTTP 200                          everything works; a real email was just sent
    500 / "Error sending ..."         SMTP. The provider refused. Check its own logs:
                                      no entry at all means the credentials never
                                      authenticated; a rejected entry means the sender
                                      address is not verified or is a domain the
                                      provider will not send from.
    422 / "manual linking is disabled"  Authentication -> Sign In / Providers
    429 / rate limit                  too many recent sends; wait
    401 / no session                  anonymous sign-in itself failed

.NOTES
  Reads the project URL and the PUBLISHABLE key from .env. That key is public by design
  — it is compiled into every APK — so nothing secret is read or printed here. The
  service_role key is never involved and must never be.

  Each run creates one throwaway anonymous user in auth.users. Harmless, but it does
  mean the user count climbs by one per run.

.EXAMPLE
  ./scripts/check-auth-email.ps1 you@example.com
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$Email
)

# PowerShell 5.1 still negotiates TLS 1.0 by default against some hosts.
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$envPath = Join-Path $PSScriptRoot '..\.env'
if (-not (Test-Path $envPath)) {
    Write-Host "No .env found at $envPath" -ForegroundColor Red
    exit 1
}

$vars = @{}
foreach ($line in Get-Content $envPath) {
    if ($line -match '^\s*([A-Z0-9_]+)\s*=\s*(.*)$') {
        $vars[$Matches[1]] = $Matches[2].Trim().Trim('"').Trim("'")
    }
}

$url = $vars['EXPO_PUBLIC_SUPABASE_URL']
$key = $vars['EXPO_PUBLIC_SUPABASE_ANON_KEY']
if (-not $url -or -not $key) {
    Write-Host 'EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY missing from .env' -ForegroundColor Red
    exit 1
}

# Invoke-RestMethod throws on any non-2xx, and the body — which is the only part worth
# reading — lives on the exception rather than in the thrown message.
function Invoke-Auth {
    param([string]$Method, [string]$Path, [hashtable]$Headers, [string]$Body)
    try {
        $r = Invoke-WebRequest -Method $Method -Uri "$url$Path" -Headers $Headers `
            -ContentType 'application/json' -Body $Body -UseBasicParsing
        return @{ Code = [int]$r.StatusCode; Body = $r.Content }
    } catch {
        $resp = $_.Exception.Response
        if ($null -eq $resp) { return @{ Code = 0; Body = $_.Exception.Message } }
        $reader = New-Object System.IO.StreamReader($resp.GetResponseStream())
        return @{ Code = [int]$resp.StatusCode; Body = $reader.ReadToEnd() }
    }
}

Write-Host ''
Write-Host '1. anonymous sign-in  (what ensureSession does)' -ForegroundColor Cyan
$signIn = Invoke-Auth -Method 'POST' -Path '/auth/v1/signup' -Headers @{ apikey = $key } -Body '{}'
Write-Host "   HTTP $($signIn.Code)"

if ($signIn.Code -ne 200) {
    Write-Host '   anonymous sign-in failed — nothing downstream can work.' -ForegroundColor Red
    Write-Host "   $($signIn.Body)"
    exit 1
}

$session = $signIn.Body | ConvertFrom-Json
$token = $session.access_token
Write-Host "   ok, throwaway user $($session.user.id)" -ForegroundColor DarkGray

Write-Host ''
Write-Host '2. updateUser({ email })  (what "Send me a code" does)' -ForegroundColor Cyan
$body = @{ email = $Email } | ConvertTo-Json -Compress
$upd = Invoke-Auth -Method 'PUT' -Path '/auth/v1/user' `
    -Headers @{ apikey = $key; Authorization = "Bearer $token" } -Body $body

Write-Host "   HTTP $($upd.Code)"
$parsed = $null
try { $parsed = $upd.Body | ConvertFrom-Json } catch { }

if ($upd.Code -eq 200) {
    Write-Host ''
    Write-Host "   SENT. Check the inbox for $Email." -ForegroundColor Green
    Write-Host '   The email pipeline works end to end — SMTP, sender, template, all of it.' -ForegroundColor Green
    exit 0
}

$msg = ''
if ($parsed) {
    foreach ($k in 'msg', 'message', 'error_description', 'error') {
        if ($parsed.PSObject.Properties.Name -contains $k -and $parsed.$k) { $msg = [string]$parsed.$k; break }
    }
    foreach ($k in 'error_code', 'code') {
        if ($parsed.PSObject.Properties.Name -contains $k) { Write-Host "   $k`: $($parsed.$k)" }
    }
}
if (-not $msg) { $msg = $upd.Body }
Write-Host "   message: $msg" -ForegroundColor Yellow

Write-Host ''
if ($upd.Code -eq 500 -or $msg -match 'Error sending') {
    Write-Host '   DIAGNOSIS: SMTP. The server accepted the request and could not send.' -ForegroundColor Yellow
    Write-Host '   Nothing is wrong with the address, the app, or the email template.'
    Write-Host '   Open your SMTP provider''s own transactional log:'
    Write-Host '     - no entry at all      -> the credentials never authenticated, or the'
    Write-Host '                               account is not yet activated for sending'
    Write-Host '     - entry, but rejected  -> the sender address is unverified, or is a'
    Write-Host '                               domain the provider refuses to send from'
    Write-Host '                               (gmail.com and similar are commonly blocked)'
} elseif ($upd.Code -eq 422 -and $msg -match 'manual linking') {
    Write-Host '   DIAGNOSIS: manual linking is disabled.' -ForegroundColor Yellow
    Write-Host '   Authentication -> Sign In / Providers -> Allow manual linking'
} elseif ($upd.Code -eq 429 -or $msg -match 'rate limit') {
    Write-Host '   DIAGNOSIS: rate limited. Wait, then retry.' -ForegroundColor Yellow
    Write-Host '   Default SMTP allows 2/hour; a fresh custom SMTP starts at 30/hour.'
} elseif ($msg -match 'already|exists') {
    Write-Host '   DIAGNOSIS: that address already has an account.' -ForegroundColor Yellow
    Write-Host '   Not a fault — the app offers "sign in instead" for this case.'
} else {
    Write-Host '   Unrecognised failure. The message above is the server''s own words.' -ForegroundColor Yellow
}
Write-Host ''
exit 1
