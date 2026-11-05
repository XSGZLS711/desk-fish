<#
.SYNOPSIS
  Enable the built-in OpenSSH Server on this Windows box (the fish tank) so the Mac (the desk)
  can ssh in over Tailscale and do the desk-fish setup without any clicking here.

.DESCRIPTION
  Run ONCE in an elevated PowerShell (Run as administrator):
    Set-ExecutionPolicy -Scope Process Bypass -Force
    .\enable-ssh.ps1 -PubKey "ssh-ed25519 AAAA... desk-fish mac"

  What it does (safe to re-run):
    1. Install the OpenSSH.Server capability (ships with Windows 10 1809+ / 11; nothing third-party).
    2. Start sshd, set it to Automatic; firewall rule for port 22 limited to the Tailscale range 100.64.0.0/10.
    3. Make PowerShell the default shell for ssh sessions.
    4. Append the Mac public key to authorized_keys (administrators_authorized_keys for admin accounts)
       and fix the ACL (sshd ignores the file when the ACL is wrong).
    5. Disable password authentication (keys only).
    6. Print the ssh command and the ~/.ssh/config block for the Mac.

  Does not touch DSH or the fish config. Uninstall: Remove-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0
  This file is intentionally ASCII-only: Windows PowerShell 5 mis-parses non-ASCII scripts without a BOM.
#>
param(
  [Parameter(Mandatory = $true, HelpMessage = "The whole line of ~/.ssh/id_ed25519.pub on the Mac")]
  [string]$PubKey
)
$ErrorActionPreference = 'Stop'

function Step($msg) { Write-Host "==> $msg" -ForegroundColor Cyan }

if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Error "Run this in an elevated PowerShell (Run as administrator)"
}
if ($PubKey -notmatch '^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp\d+) [A-Za-z0-9+/=]+') {
  Write-Error "PubKey does not look like a public key: expected one line like 'ssh-ed25519 AAAA...' (cat ~/.ssh/id_ed25519.pub on the Mac)"
}

Step "1/6 Install OpenSSH Server"
if (Get-Service sshd -ErrorAction SilentlyContinue) {
  # Already present (Windows capability or the winget package Microsoft.OpenSSH.Beta): skip the slow download.
  Write-Host "    sshd service already exists, skipping the download"
} else {
  $cap = Get-WindowsCapability -Online | Where-Object Name -like 'OpenSSH.Server*'
  if ($cap.State -ne 'Installed') {
    Write-Host "    downloading from Windows Update (can be slow; alternative: winget install --id Microsoft.OpenSSH.Beta -e, then re-run)"
    Add-WindowsCapability -Online -Name $cap.Name | Out-Null
  }
  Write-Host "    $($cap.Name) installed"
}

Step "2/6 Start sshd (Automatic)"
Set-Service -Name sshd -StartupType Automatic
Start-Service sshd
if (-not (Get-NetFirewallRule -Name 'desk-fish-sshd-tailscale' -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -Name 'desk-fish-sshd-tailscale' -DisplayName 'OpenSSH (desk-fish, Tailscale only)' `
    -Direction Inbound -Protocol TCP -LocalPort 22 -RemoteAddress 100.64.0.0/10 -Action Allow | Out-Null
}
# The stock "OpenSSH SSH Server (sshd)" rule allows every network; disable it and keep only the Tailscale one
Get-NetFirewallRule -DisplayName 'OpenSSH SSH Server (sshd)' -ErrorAction SilentlyContinue | Disable-NetFirewallRule
Write-Host "    sshd running; firewall allows port 22 from the Tailscale range only"

Step "3/6 Default shell -> PowerShell"
New-ItemProperty -Path 'HKLM:\SOFTWARE\OpenSSH' -Name DefaultShell `
  -Value (Get-Command powershell.exe).Source -PropertyType String -Force | Out-Null

Step "4/6 Install the Mac public key"
$isAdminUser = (Get-LocalGroupMember -Group Administrators -ErrorAction SilentlyContinue | Where-Object { $_.Name -like "*\$env:USERNAME" }) -ne $null
if ($isAdminUser) {
  $authFile = Join-Path $env:ProgramData 'ssh\administrators_authorized_keys'
} else {
  $sshDir = Join-Path $env:USERPROFILE '.ssh'
  New-Item -ItemType Directory -Force -Path $sshDir | Out-Null
  $authFile = Join-Path $sshDir 'authorized_keys'
}
$existing = if (Test-Path $authFile) { Get-Content $authFile } else { @() }
if ($existing -notcontains $PubKey) { Add-Content -Path $authFile -Value $PubKey }
# ACL: only SYSTEM + Administrators (admin file) / the current user (normal account), otherwise sshd ignores the file
icacls $authFile /inheritance:r | Out-Null
icacls $authFile /grant 'SYSTEM:F' | Out-Null
if ($isAdminUser) { icacls $authFile /grant 'Administrators:F' | Out-Null } else { icacls $authFile /grant "$($env:USERNAME):F" | Out-Null }
Write-Host "    key written to $authFile (account $env:USERNAME$(if ($isAdminUser) { ', administrator' }))"

Step "5/6 Keys only, no passwords"
$cfg = Join-Path $env:ProgramData 'ssh\sshd_config'
$lines = Get-Content $cfg
$lines = $lines | Where-Object { $_ -notmatch '^\s*#?\s*PasswordAuthentication\b' -and $_ -notmatch '^\s*#?\s*PubkeyAuthentication\b' }
$lines += 'PubkeyAuthentication yes'
$lines += 'PasswordAuthentication no'
Set-Content -Path $cfg -Value $lines
Restart-Service sshd

Step "6/6 Done"
$ts = $null
try { $ts = (& tailscale ip -4 2>$null | Select-Object -First 1) } catch {}
if (-not $ts) { try { $ts = (& "$env:ProgramFiles\Tailscale\tailscale.exe" ip -4 2>$null | Select-Object -First 1) } catch {} }
if (-not $ts) { $ts = '100.79.219.19' }
Write-Host ""
Write-Host "On the Mac you can now run:" -ForegroundColor Green
Write-Host "    ssh $env:USERNAME@$ts 'echo ok; `$env:USERPROFILE'"
Write-Host "Add this to ~/.ssh/config on the Mac (then it is just: ssh lushan-laptop):" -ForegroundColor Green
Write-Host "    Host lushan-laptop"
Write-Host "      HostName $ts"
Write-Host "      User $env:USERNAME"
Write-Host "      IdentityFile ~/.ssh/id_ed25519"
Write-Host "      StrictHostKeyChecking accept-new"
