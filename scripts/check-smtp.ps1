<#
.SYNOPSIS
  Talk to the SMTP provider directly, with Supabase taken out of the loop.

.DESCRIPTION
  `check-auth-email.ps1` proves whether the whole pipeline works. When it fails with
  "Error sending email change email", Supabase has told you everything it knows: it
  handed the message to the SMTP server and the SMTP server said no. It does not pass
  the provider's reason back, and the Supabase log service does not always render.

  This connects to the SMTP server itself and sends one message, so the provider's own
  refusal comes back verbatim. That string is the answer — every remaining cause looks
  identical until you read it:

    535 Authentication failed          wrong SMTP login or key. On Brevo the username
                                       is the SMTP login (9xxxxxx@smtp-brevo.com), NOT
                                       your account email, and the password is an SMTP
                                       key from SMTP & API -> SMTP, NOT your password.
    "not activated" / "not authorized" the provider has not enabled the account for
                                       sending yet. Nothing in config will fix it.
    550 sender not valid / unverified  the From address is not a verified sender. Note
                                       most providers refuse free webmail domains
                                       (gmail.com, yahoo.com) as a From address at all.
    timeout / no route                 wrong host or port, or the network blocks 587.

  The password is read as a SecureString and is never echoed, never written to disk,
  and never leaves this process. Run it in your own terminal.

.EXAMPLE
  ./scripts/check-smtp.ps1
  ./scripts/check-smtp.ps1 -SmtpHost smtp-relay.brevo.com -Port 587
#>
param(
    [string]$SmtpHost = 'smtp-relay.brevo.com',
    [int]$Port = 587,
    [string]$Username,
    [string]$Sender,
    [string]$To
)

if (-not $Username) { $Username = Read-Host 'SMTP username (Brevo: the 9xxxxxx@smtp-brevo.com login)' }
$secure = Read-Host 'SMTP key / password' -AsSecureString
if (-not $Sender)   { $Sender   = Read-Host 'Sender ("From") address — must be verified with the provider' }
if (-not $To)       { $To       = Read-Host 'Send the test to' }

$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}

Write-Host ''
Write-Host "Connecting to $SmtpHost`:$Port as $Username" -ForegroundColor Cyan
Write-Host "  From: $Sender"
Write-Host "  To:   $To"
Write-Host ''

$client = New-Object System.Net.Mail.SmtpClient($SmtpHost, $Port)
$client.EnableSsl = $true          # STARTTLS on 587
$client.Timeout = 20000
$client.DeliveryMethod = [System.Net.Mail.SmtpDeliveryMethod]::Network
$client.UseDefaultCredentials = $false
$client.Credentials = New-Object System.Net.NetworkCredential($Username, $plain)

$msg = New-Object System.Net.Mail.MailMessage
$msg.From = New-Object System.Net.Mail.MailAddress($Sender, 'Talan')
$msg.To.Add($To)
$msg.Subject = 'Talan SMTP check'
$msg.Body = "If this arrived, the SMTP credentials and sender are both good, and the problem is on the Supabase side instead."

try {
    $client.Send($msg)
    Write-Host 'SENT.' -ForegroundColor Green
    Write-Host "Check $To. The credentials and the sender address are both fine."
    Write-Host 'If Supabase still fails, the mismatch is in what you typed into its SMTP'
    Write-Host 'form — compare every field against what you just used here.'
    exit 0
} catch {
    $ex = $_.Exception
    Write-Host 'REFUSED.' -ForegroundColor Red
    Write-Host ''
    if ($ex -is [System.Net.Mail.SmtpException]) {
        Write-Host "  StatusCode: $($ex.StatusCode)" -ForegroundColor Yellow
    }
    Write-Host "  $($ex.Message)" -ForegroundColor Yellow
    $inner = $ex.InnerException
    while ($inner) {
        Write-Host "  inner: $($inner.Message)" -ForegroundColor Yellow
        $inner = $inner.InnerException
    }

    Write-Host ''
    $all = "$($ex.Message) $($ex.InnerException.Message)"
    if ($all -match '5\.7\.8|Authentication|authentic') {
        Write-Host '  -> The credentials were rejected. On Brevo, the username is the SMTP'
        Write-Host '     login shown on SMTP & API -> SMTP (looks like 9xxxxxx@smtp-brevo.com),'
        Write-Host '     not your account email, and the password is an SMTP key, not your'
        Write-Host '     account password.'
    } elseif ($all -match 'not activated|not yet|not authorized|unauthorized') {
        Write-Host '  -> The account is not enabled for sending yet. No config change fixes'
        Write-Host '     this; it has to be activated on the provider side.'
    } elseif ($all -match 'sender|From|not valid|unverified') {
        Write-Host '  -> The From address is not accepted. Verify it with the provider, and'
        Write-Host '     remember most providers refuse gmail.com as a From address entirely.'
    } elseif ($all -match 'timed out|timeout|unreachable|No such host') {
        Write-Host "  -> Could not reach $SmtpHost`:$Port. Check the host and port, or a"
        Write-Host '     firewall blocking outbound 587.'
    }
    Write-Host ''
    exit 1
} finally {
    $msg.Dispose()
    $client.Dispose()
}
