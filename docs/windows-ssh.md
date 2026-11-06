# 让 Mac 上的 Claude 直接操作 Windows（一次性设置）

目的：以后 Windows（鱼缸）上的事——装桥插件、装 claude-task、追加 persona、重启 DSH、把 `bridge.key` 拷到 Mac——都由 Mac 上的编排会话经 ssh 自己做，不再需要在 Windows 上开 Claude 会话、也不用你在那边点确认。

走 Tailscale 的内网（两台机器已经在同一个 tailnet 里：Mac `lushanmacbook-air`，Windows `lushan-laptop` 100.79.219.19），
用 Windows 自带的 OpenSSH Server，只认密钥、防火墙只对 Tailscale 网段放行，不开给局域网和公网。

## 一共三步

### 1. Mac：生成密钥（没有就生成，有就跳过）

```bash
ls ~/.ssh/id_ed25519.pub || ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N "" -C "desk-fish mac"
```

```bash
cat ~/.ssh/id_ed25519.pub
```

把打印出来的那一行（`ssh-ed25519 AAAA… desk-fish mac`）复制下来。

### 2. Windows：以管理员身份跑一次脚本

脚本在仓库里：[windows/enable-ssh.ps1](../windows/enable-ssh.ps1)。拿到 Windows 上的办法任选：
仓库已经 clone 的话 `git pull`；或者 Mac 上 `tailscale file cp windows/enable-ssh.ps1 lushan-laptop:`（Taildrop，文件会落在 Windows 的「下载」里）。

右键 PowerShell → 以管理员身份运行：

```powershell
Set-ExecutionPolicy -Scope Process Bypass -Force
cd <脚本所在目录>
.\enable-ssh.ps1 -PubKey "ssh-ed25519 AAAA… desk-fish mac"
```

它会装 OpenSSH Server、启动 sshd、放行 Tailscale 网段的 22 端口、默认 shell 改成 PowerShell、写入公钥并修 ACL、关掉密码登录，最后打印 Mac 侧要加的 `~/.ssh/config` 片段（含这台机器的用户名）。可以重复跑。

### 3. Mac：把脚本最后打印的那段加进 `~/.ssh/config`

```
Host lushan-laptop
  HostName 100.79.219.19
  User <脚本打印的用户名>
  IdentityFile ~/.ssh/id_ed25519
  StrictHostKeyChecking accept-new
```

验证：

```bash
ssh lushan-laptop 'echo ok; $env:USERPROFILE; node --version'
```

打出 `ok`、用户目录和 node 版本就通了。之后 Mac 上的 Claude 会话就能：

```bash
ssh lushan-laptop 'cd $env:USERPROFILE\desk-fish; git pull; node windows\install.mjs'
ssh lushan-laptop 'Get-Content $env:USERPROFILE\.desk-fish\bridge.key' > ~/.desk-fish/bridge.key
```

## 安全边界

- 只认密钥（`PasswordAuthentication no`）；密钥只在 Mac 的 `~/.ssh/id_ed25519`，不进仓库。
- 防火墙规则 `desk-fish-sshd-tailscale` 只放行 `100.64.0.0/10`（Tailscale 地址段）；系统默认那条对所有网段放行的 sshd 规则被脚本禁用。
- 关掉 Tailscale，ssh 就连不上；Tailscale 的 ACL 不变。
- 卸载：Windows 上 `Stop-Service sshd; Set-Service sshd -StartupType Disabled; Remove-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0`，再删 `%ProgramData%\ssh\administrators_authorized_keys` 里那一行。

## 常见问题

- **`Start-Service sshd` 说找不到服务**（2026-11-06 遇到过）：sshd 整个没了，不是停了。这台机器的 OpenSSH 是用 GitHub 的 Win32-OpenSSH MSI 装的（微软更新通道太慢），重装 MSI 就会把 `sshd` 服务注册回来，再跑一遍脚本恢复防火墙、公钥和默认 shell（脚本看到 sshd 服务已存在就不会去 Windows Update 下载）。管理员 PowerShell：
  ```powershell
  $msi = "$env:TEMP\OpenSSH-Win64.msi"
  Invoke-WebRequest https://github.com/PowerShell/Win32-OpenSSH/releases/download/10.4.0.0p1-Preview/OpenSSH-Win64-v10.4.0.0.msi -OutFile $msi
  Start-Process msiexec.exe -ArgumentList "/i `"$msi`" /qn" -Wait
  Get-Service sshd
  Set-ExecutionPolicy -Scope Process Bypass -Force
  & "$env:USERPROFILE\desk-fish\windows\enable-ssh.ps1" -PubKey "<Mac 的公钥那一行>"
  ```

- **密钥登录被拒（还是要密码 / Permission denied）**：十有八九是 `administrators_authorized_keys` 的 ACL 不对，重跑脚本会修；或者当前账户不在 Administrators 组，脚本会改用 `~\.ssh\authorized_keys`。
- **连不上 22**：Windows 上 `Get-Service sshd` 看是否在跑；`Get-NetFirewallRule -Name desk-fish-sshd-tailscale`；Mac 上 `tailscale status` 看 `lushan-laptop` 是否 active。
- **ssh 进去是 cmd 不是 PowerShell**：脚本第 3 步没生效，重跑；或者手动 `New-ItemProperty -Path HKLM:\SOFTWARE\OpenSSH -Name DefaultShell -Value C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe -PropertyType String -Force`。
