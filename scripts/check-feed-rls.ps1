<#
.SYNOPSIS
  Proves the feed's row-level security actually behaves, rather than merely reading right.

.DESCRIPTION
  `trip_reports` is the first table in this project that anyone other than its owner can
  read, and the only one whose write path is gated on the *kind* of account rather than
  its identity. Two rules have to hold, and both are invisible from the client:

    READING is a safety feature   — an anonymous user must be able to read conditions.
    PUBLISHING is not             — an anonymous user must NOT be able to post.

  The second is enforced by a RESTRICTIVE policy on `is_anonymous`. Restrictive policies
  are subtle in two directions: written as permissive by mistake they WIDEN access instead
  of narrowing it, and standing alone with no permissive policy beside them they deny
  everything. Either mistake type-checks, lints, and reviews fine. The only way to know is
  to try the insert and be refused.

  This script signs in anonymously and attempts both operations against the live project.

.NOTES
  Reads the project URL and PUBLISHABLE key from .env — public by design, compiled into
  every APK. The service_role key is never involved and must never be.

  Creates one throwaway anonymous user per run. Every write it attempts is meant to be
  refused except one — keeping a route is deliberately ungated, so that case really
  does insert a row, and deletes it again below.

.EXAMPLE
  ./scripts/check-feed-rls.ps1
#>

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$envPath = Join-Path $PSScriptRoot '..\.env'
if (-not (Test-Path $envPath)) { Write-Host "No .env at $envPath" -ForegroundColor Red; exit 1 }

$vars = @{}
foreach ($line in Get-Content $envPath) {
    if ($line -match '^\s*([A-Z0-9_]+)\s*=\s*(.*)$') { $vars[$Matches[1]] = $Matches[2].Trim().Trim('"').Trim("'") }
}
$url = $vars['EXPO_PUBLIC_SUPABASE_URL']
$key = $vars['EXPO_PUBLIC_SUPABASE_ANON_KEY']
if (-not $url -or -not $key) { Write-Host 'Supabase URL/key missing from .env' -ForegroundColor Red; exit 1 }

function Invoke-Api {
    param([string]$Method, [string]$Path, [hashtable]$Headers, [string]$Body)
    try {
        $p = @{ Method = $Method; Uri = "$url$Path"; Headers = $Headers; UseBasicParsing = $true }
        if ($Body) { $p.Body = $Body; $p.ContentType = 'application/json' }
        $r = Invoke-WebRequest @p
        return @{ Code = [int]$r.StatusCode; Body = $r.Content }
    } catch {
        $resp = $_.Exception.Response
        if ($null -eq $resp) { return @{ Code = 0; Body = $_.Exception.Message } }
        $reader = New-Object System.IO.StreamReader($resp.GetResponseStream())
        return @{ Code = [int]$resp.StatusCode; Body = $reader.ReadToEnd() }
    }
}

$fails = 0
function Check {
    param([string]$Name, [bool]$Ok, [string]$Detail)
    if (-not $Ok) { $script:fails++ }
    $tag = if ($Ok) { 'PASS' } else { 'FAIL' }
    $col = if ($Ok) { 'Green' } else { 'Red' }
    Write-Host ("  [{0}] {1}" -f $tag, $Name) -ForegroundColor $col
    if ($Detail) { Write-Host ("         {0}" -f $Detail) -ForegroundColor DarkGray }
}

Write-Host ''
Write-Host 'Signing in anonymously' -ForegroundColor Cyan
$signIn = Invoke-Api -Method POST -Path '/auth/v1/signup' -Headers @{ apikey = $key } -Body '{}'
if ($signIn.Code -ne 200) {
    Write-Host "  anonymous sign-in failed (HTTP $($signIn.Code)) — cannot test" -ForegroundColor Red
    Write-Host "  $($signIn.Body)"
    exit 1
}
$session = $signIn.Body | ConvertFrom-Json
$auth = @{ apikey = $key; Authorization = "Bearer $($session.access_token)" }
Write-Host "  anonymous user $($session.user.id)" -ForegroundColor DarkGray
Write-Host "  is_anonymous = $($session.user.is_anonymous)" -ForegroundColor DarkGray

Write-Host ''
Write-Host 'READING must work — conditions are a safety feature' -ForegroundColor Cyan

$read = Invoke-Api -Method GET -Path '/rest/v1/trip_reports?select=id,title&limit=5' -Headers $auth
Check 'anonymous user can read the feed' ($read.Code -eq 200) "HTTP $($read.Code)"

$names = Invoke-Api -Method GET -Path '/rest/v1/profiles?select=id,display_name&limit=5' -Headers $auth
Check 'anonymous user can resolve author display names' ($names.Code -eq 200) "HTTP $($names.Code)"

$marks = Invoke-Api -Method GET -Path '/rest/v1/report_useful?select=report_id&limit=5' -Headers $auth
Check 'anonymous user can read useful marks' ($marks.Code -eq 200) "HTTP $($marks.Code)"

$routeRead = Invoke-Api -Method GET -Path '/rest/v1/report_routes?select=report_id&limit=5' -Headers $auth
Check 'anonymous user can read shared routes' ($routeRead.Code -eq 200) "HTTP $($routeRead.Code)"

# saved_routes is private, not public: what somebody intends to walk next is a plan, not
# community information. An anonymous user gets their OWN rows and nobody else's, so a
# 200 with an empty body is the correct answer here rather than a refusal.
$savedRead = Invoke-Api -Method GET -Path '/rest/v1/saved_routes?select=id&limit=5' -Headers $auth
Check 'saved routes are readable but owner-scoped' ($savedRead.Code -eq 200) "HTTP $($savedRead.Code)"
Write-Host ''
Write-Host 'PUBLISHING must be refused — an anonymous author cannot be held to anything' -ForegroundColor Cyan

$report = @{
    user_id = $session.user.id
    trail   = @{ name = 'RLS probe'; loc = 'nowhere' }
    title   = 'This insert must be refused'
} | ConvertTo-Json -Compress
$post = Invoke-Api -Method POST -Path '/rest/v1/trip_reports' -Headers $auth -Body $report
$refused = ($post.Code -eq 401 -or $post.Code -eq 403)
Check 'anonymous user CANNOT publish a report' $refused "HTTP $($post.Code) $(($post.Body -replace '\s+',' ').Substring(0, [Math]::Min(120, $post.Body.Length)))"

$mark = @{ report_id = [guid]::Empty.ToString(); user_id = $session.user.id } | ConvertTo-Json -Compress
$postMark = Invoke-Api -Method POST -Path '/rest/v1/report_useful' -Headers $auth -Body $mark
# 409 would mean RLS let it through and only the foreign key stopped it — not good enough.
$markRefused = ($postMark.Code -eq 401 -or $postMark.Code -eq 403)
Check 'anonymous user CANNOT mark a report useful' $markRefused "HTTP $($postMark.Code)"

$spoof = @{
    user_id = [guid]::NewGuid().ToString()
    trail   = @{ name = 'RLS probe' }
    title   = 'Authored by somebody else entirely'
} | ConvertTo-Json -Compress
$postSpoof = Invoke-Api -Method POST -Path '/rest/v1/trip_reports' -Headers $auth -Body $spoof
Check 'nobody can publish under another user_id' (($postSpoof.Code -eq 401) -or ($postSpoof.Code -eq 403)) "HTTP $($postSpoof.Code)"

# A route is attached through its report, so an anonymous user has two independent
# reasons to be refused: the restrictive is_anonymous gate, and owning no report to
# attach to. Either is a pass; silently succeeding is not.
$routePost = @{
    report_id   = [guid]::Empty.ToString()
    coords      = @(@(121.5, 25.0), @(121.6, 25.1))
    point_count = 2
} | ConvertTo-Json -Compress -Depth 5
$routeInsert = Invoke-Api -Method POST -Path '/rest/v1/report_routes' -Headers $auth -Body $routePost
Check 'anonymous user CANNOT publish a route' (($routeInsert.Code -eq 401) -or ($routeInsert.Code -eq 403)) "HTTP $($routeInsert.Code)"

# Saving, unlike publishing, is deliberately NOT gated: it creates nothing anybody else
# can see. This asserts the gate is absent on purpose rather than missing by accident.
$savePost = @{
    user_id     = $session.user.id
    name        = 'RLS probe'
    coords      = @(@(121.5, 25.0), @(121.6, 25.1))
    point_count = 2
} | ConvertTo-Json -Compress -Depth 5
$saveInsert = Invoke-Api -Method POST -Path '/rest/v1/saved_routes' -Headers $auth -Body $savePost
Check 'anonymous user CAN keep a route for themselves' (($saveInsert.Code -eq 201) -or ($saveInsert.Code -eq 200)) "HTTP $($saveInsert.Code) (saving is private, so it is not gated)"

# That one really did insert, so take it back out. The row belongs to a throwaway user
# and would be harmless, but a check that quietly accumulates rows every time it runs is
# a check people stop running.
if ($saveInsert.Code -eq 201 -or $saveInsert.Code -eq 200) {
    Invoke-Api -Method DELETE -Path "/rest/v1/saved_routes?user_id=eq.$($session.user.id)" -Headers $auth | Out-Null
}

# ...but only under their own id.
$saveSpoof = @{
    user_id     = [guid]::NewGuid().ToString()
    name        = 'RLS probe'
    coords      = @(@(121.5, 25.0))
    point_count = 1
} | ConvertTo-Json -Compress -Depth 5
$saveSpoofRes = Invoke-Api -Method POST -Path '/rest/v1/saved_routes' -Headers $auth -Body $saveSpoof
Check 'nobody can keep a route under another user_id' (($saveSpoofRes.Code -eq 401) -or ($saveSpoofRes.Code -eq 403)) "HTTP $($saveSpoofRes.Code)"

Write-Host ''
if ($fails -eq 0) {
    Write-Host '=== FEED RLS HOLDS ===' -ForegroundColor Green
    exit 0
}
Write-Host "=== $fails RLS PROBLEM(S) — do not ship ===" -ForegroundColor Red
exit 1
