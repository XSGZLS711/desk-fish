<#
.SYNOPSIS
  在这台 Windows（鱼缸）上开 OpenSSH Server，让 Mac（桌子）上的 Claude 能直接 ssh 过来干活。

.DESCRIPTION
  只需要跑一次，以管理员身份在 PowerShell 里：
    Set-ExecutionPolicy -Scope Process Bypass -Force
    .\enable-ssh.ps1 -PubKey "ssh-ed25519 AAAA… desk-fish mac"

  做的事（都可重复跑）：
    1. 安装系统自带的 OpenSSH.Server 功能（Windows 10 1809+ / 11 自带，不下载第三方）。
    2. sshd 服务设为自动启动并启动；防火墙放行 22 端口（只对 Tailscale 网段 100.64.0.0/10，不开给局域网和公网）。
    3. 默认 shell 改成 PowerShell（ssh 进来直接是 PowerShell，不是 cmd）。
    4. 把 Mac 的公钥写进 authorized_keys（管理员账户用 %ProgramData%\ssh\administrators_authorized_keys，
       普通账户用 ~\.ssh\authorized_keys），并修好 ACL（权限不对 sshd 会拒绝密钥登录）。
    5. 关闭密码登录（只认密钥）。
    6. 打印 Mac 那边要用的 ssh 命令。

  不碰 DSH、不碰鱼的任何配置。卸载：Remove-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0
#>
param(
  [Parameter(Mandatory = $true, HelpMessage = "Mac 上 ~/.ssh/id_ed25519.pub 的整行内容")]
  [string]$PubKey
)
$ErrorActionPreference = 'Stop'

function Step($msg) { Write-Host "==> $msg" -ForegroundColor Cyan }

if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Error "要用管理员身份运行（右键 PowerShell → 以管理员身份运行）"
}
if ($PubKey -notmatch '^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp\d+) [A-Za-z0-9+/=]+') {
  Write-Error "PubKey 看起来不像公钥：应该是 'ssh-ed25519 AAAA…' 这样的一整行（Mac 上 cat ~/.ssh/id_ed25519.pub）"
}

Step "1/6 安装 OpenSSH Server"
$cap = Get-WindowsCapability -Online | Where-Object Name -like 'OpenSSH.Server*'
if ($cap.State -ne 'Installed') { Add-WindowsCapability -Online -Name $cap.Name | Out-Null }
Write-Host "    $($cap.Name) 已安装"

Step "2/6 启动 sshd 并设为自动启动"
Set-Service -Name sshd -StartupType Automatic
Start-Service sshd
if (-not (Get-NetFirewallRule -Name 'desk-fish-sshd-tailscale' -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -Name 'desk-fish-sshd-tailscale' -DisplayName 'OpenSSH (desk-fish, Tailscale only)' `
    -Direction Inbound -Protocol TCP -LocalPort 22 -RemoteAddress 100.64.0.0/10 -Action Allow | Out-Null
}
# 系统自带的 "OpenSSH SSH Server (sshd)" 规则对所有网段放行，关掉它，只留上面那条
Get-NetFirewallRule -DisplayName 'OpenSSH SSH Server (sshd)' -ErrorAction SilentlyContinue | Disable-NetFirewallRule
Write-Host "    sshd 在跑；防火墙只对 Tailscale 网段放行 22"

Step "3/6 默认 shell 改成 PowerShell"
New-ItemProperty -Path 'HKLM:\SOFTWARE\OpenSSH' -Name DefaultShell `
  -Value (Get-Command powershell.exe).Source -PropertyType String -Force | Out-Null

Step "4/6 写入 Mac 的公钥"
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
# ACL：只允许 SYSTEM 和 Administrators（管理员文件）/ 当前用户（普通账户），否则 sshd 会忽略这个文件
icacls $authFile /inheritance:r | Out-Null
icacls $authFile /grant 'SYSTEM:F' | Out-Null
if ($isAdminUser) { icacls $authFile /grant 'Administrators:F' | Out-Null } else { icacls $authFile /grant "$($env:USERNAME):F" | Out-Null }
Write-Host "    公钥写在 $authFile（账户 $env:USERNAME$(if ($isAdminUser) { '，管理员' }))"

Step "5/6 只认密钥、不认密码"
$cfg = Join-Path $env:ProgramData 'ssh\sshd_config'
$lines = Get-Content $cfg
$lines = $lines | Where-Object { $_ -notmatch '^\s*#?\s*PasswordAuthentication\b' -and $_ -notmatch '^\s*#?\s*PubkeyAuthentication\b' }
$lines += 'PubkeyAuthentication yes'
$lines += 'PasswordAuthentication no'
Set-Content -Path $cfg -Value $lines
Restart-Service sshd

Step "6/6 完成"
$ts = $null
try { $ts = (& tailscale ip -4 2>$null | Select-Object -First 1) } catch {}
if (-not $ts) { try { $ts = (& "$env:ProgramFiles\Tailscale\tailscale.exe" ip -4 2>$null | Select-Object -First 1) } catch {} }
if (-not $ts) { $ts = '100.79.219.19' }
Write-Host ""
Write-Host "Mac 上现在可以：" -ForegroundColor Green
Write-Host "    ssh $env:USERNAME@$ts 'echo ok; `$env:USERPROFILE'"
Write-Host "把下面这段加进 Mac 的 ~/.ssh/config，以后就叫它 lushan-laptop：" -ForegroundColor Green
Write-Host "    Host lushan-laptop"
Write-Host "      HostName $ts"
Write-Host "      User $env:USERNAME"
Write-Host "      IdentityFile ~/.ssh/id_ed25519"
Write-Host "      StrictHostKeyChecking accept-new"
