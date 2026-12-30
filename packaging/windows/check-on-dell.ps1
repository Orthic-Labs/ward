# Read-only checks of an installed Ward on Windows 11. Run in PowerShell as the person who installed Ward:
#   powershell -NoProfile -ExecutionPolicy Bypass -File packaging\windows\check-on-dell.ps1
# It only reads, except that it asks the provider to unregister and expects a refusal. A build from before the refusal
# would unregister; run --register in the install folder afterwards if that happens.
param([string]$InstallDir = "$env:LOCALAPPDATA\Ward")
$ErrorActionPreference = 'Stop'
$failed = 0
function Check([string]$what, [bool]$ok, [string]$actual) {
    if (!$ok) { $script:failed++ }
    Write-Output ("{0}  {1}  ({2})" -f $(if ($ok) { 'pass' } else { 'FAIL' }), $what, $actual)
}

$os = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$build = [version]("10.0.{0}.{1}" -f $os.CurrentBuildNumber, $os.UBR)
Check 'Windows has the passkey plugin API (10.0.26100.6725 or later)' ($build -ge [version]'10.0.26100.6725') "$build"

$provider = Join-Path $InstallDir 'ward-passkey-provider.exe'
foreach ($exe in $provider, (Join-Path $InstallDir 'ward-engine.exe')) {
    if (!(Test-Path $exe)) { Check "installed: $exe" $false 'missing'; continue }
    $signature = Get-AuthenticodeSignature $exe
    Check "signed: $exe" ($signature.Status -eq 'Valid') "$($signature.Status): $($signature.SignerCertificate.Subject)"
}

if (!(Test-Path $provider)) {
    Write-Output "$failed failed; nothing else can be checked without $provider"
    exit $failed
}

[xml]$manifest = Get-Content (Join-Path $PSScriptRoot 'AppxManifest.xml')
$subject = (Get-AuthenticodeSignature $provider).SignerCertificate.Subject
Check 'manifest Publisher is the signing subject' ($subject -ceq $manifest.Package.Identity.Publisher) $subject
$package = Get-AppxPackage -Name 'OrthicLabs.Ward'
Check 'identity package registered' ($null -ne $package -and $package.Status -eq 'Ok') "$($package.PackageFullName) $($package.Status)"
Check 'no provider command on PATH' ($null -eq (Get-Command 'ward-passkey-provider' -ErrorAction SilentlyContinue)) 'Get-Command'

# Microsoft's reference pages name WebAuthnPlugin.dll; rightkit-passkeys loads webauthn.dll. Say which exports them.
Add-Type -Namespace Ward -Name Native -MemberDefinition @'
[DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern System.IntPtr LoadLibraryExW(string name, System.IntPtr file, uint flags);
[DllImport("kernel32.dll", CharSet = CharSet.Ansi)] public static extern System.IntPtr GetProcAddress(System.IntPtr module, string name);
'@
foreach ($dll in 'webauthn.dll', 'webauthnplugin.dll') {
    $module = [Ward.Native]::LoadLibraryExW($dll, [IntPtr]::Zero, 0x800)
    foreach ($name in 'WebAuthNPluginAddAuthenticator', 'WebAuthNPluginPerformUserVerification', 'WebAuthNPluginAuthenticatorAddCredentials') {
        $there = $module -ne [IntPtr]::Zero -and [Ward.Native]::GetProcAddress($module, $name) -ne [IntPtr]::Zero
        Write-Output "info  $dll exports ${name}: $there"
    }
}

function Provider([string[]]$arguments) {
    $out = New-TemporaryFile
    $run = Start-Process $provider -ArgumentList $arguments -Wait -PassThru -RedirectStandardOutput $out
    $text = (Get-Content $out -Raw)
    Remove-Item $out
    [pscustomobject]@{ Code = $run.ExitCode; Text = "$text".Trim() }
}
$before = Provider '--status', '--json'
Check 'provider answers its status' ($before.Code -eq 0) "exit $($before.Code) $($before.Text)"
$refused = Provider '--unregister', '--json'
Check '--unregister is refused' ($refused.Code -eq 1 -and $refused.Text -match 'unregister_refused') "exit $($refused.Code) $($refused.Text)"
$after = Provider '--status', '--json'
Check 'status unchanged after the refusal' ($after.Text -eq $before.Text) $after.Text

Write-Output "$failed failed"
exit $failed
