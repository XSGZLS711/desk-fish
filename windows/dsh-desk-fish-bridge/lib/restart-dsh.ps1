# desk-fish: restart DeepSeek Harness on the user's desktop.
# Started (detached, hidden) by the dsh-desk-fish-bridge plugin from inside the Desktop Host, so it runs
# in the user's interactive session -- unlike anything started over ssh.
#
#   1. Send WM_QUERYENDSESSION + WM_ENDSESSION (lParam ENDSESSION_CLOSEAPP, like Restart Manager does)
#      and then WM_CLOSE to the DSH windows. After "session-end" DSH no longer hides to the tray on close
#      and quits without the "tasks are running" prompt, shutting the Desktop Host down cleanly.
#   2. Wait up to GraceSec for the main process to exit; only then force-kill it and its children.
#   3. Start DeepSeek Harness.exe again (the window shows up on the desktop).
#
# Keep this file pure ASCII: Windows PowerShell 5 reads BOM-less files as the ANSI code page.
param(
  [Parameter(Mandatory = $true)][int]$MainPid,
  [Parameter(Mandatory = $true)][string]$Exe,
  [string]$Log = "",
  [int]$GraceSec = 60,
  [int]$DelaySec = 2,
  [switch]$DryRun,
  [switch]$Detach
)
$ErrorActionPreference = 'Continue'

function Say([string]$msg) {
  $line = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss') + ' ' + $msg
  if ($Log) { try { Add-Content -LiteralPath $Log -Value $line -Encoding UTF8 } catch {} }
  Write-Output $line
}

# -Detach: start a hidden copy of this script as a separate process and return at once.
# The bridge cannot start us "detached" (DETACHED_PROCESS = no console, and Windows PowerShell 5 then
# exits 0 without running the script). A plain child of the Desktop Host sits in its job object and dies
# with it, but a process started by that child is not in the job, so it survives DSH quitting.
if ($Detach) {
  $quote = { param($s) '"' + $s + '"' }
  $argList = @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden',
    '-File', (& $quote $PSCommandPath), '-MainPid', $MainPid, '-Exe', (& $quote $Exe), '-GraceSec', $GraceSec, '-DelaySec', $DelaySec)
  if ($Log) { $argList += @('-Log', (& $quote $Log)) }
  if ($DryRun) { $argList += '-DryRun' }
  try {
    $p = Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList $argList -WindowStyle Hidden -PassThru
    Say "helper started, pid $($p.Id)"
    exit 0
  } catch {
    Say "could not start the helper: $($_.Exception.Message)"
    exit 1
  }
}

Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class DeskFishWin {
  public delegate bool EnumProc(IntPtr hwnd, IntPtr lparam);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr lparam);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr hwnd, StringBuilder buf, int max);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder buf, int max);
  [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr hwnd, uint msg, IntPtr wparam, IntPtr lparam, uint flags, uint timeoutMs, out IntPtr result);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr wparam, IntPtr lparam);
  public static string Describe(IntPtr hwnd) {
    StringBuilder cls = new StringBuilder(256);
    StringBuilder title = new StringBuilder(512);
    GetClassName(hwnd, cls, 256);
    GetWindowText(hwnd, title, 512);
    return cls.ToString() + " '" + title.ToString() + "'";
  }
  // Top-level Electron windows (class Chrome_WidgetWin_*) of the process that have a title.
  public static List<IntPtr> Windows(uint pid) {
    List<IntPtr> found = new List<IntPtr>();
    EnumWindows(delegate (IntPtr hwnd, IntPtr lparam) {
      uint owner;
      GetWindowThreadProcessId(hwnd, out owner);
      if (owner != pid) return true;
      StringBuilder cls = new StringBuilder(256);
      StringBuilder title = new StringBuilder(512);
      GetClassName(hwnd, cls, 256);
      GetWindowText(hwnd, title, 512);
      if (cls.ToString().StartsWith("Chrome_WidgetWin_") && title.Length > 0) found.Add(hwnd);
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
"@

$WM_CLOSE = 0x0010
$WM_QUERYENDSESSION = 0x0011
$WM_ENDSESSION = 0x0016
$ENDSESSION_CLOSEAPP = [IntPtr]1
$SMTO_ABORTIFHUNG = 2

Say "restart requested: main pid $MainPid, exe $Exe, grace ${GraceSec}s$(if ($DryRun) { ' (dry run)' })"
if (-not (Test-Path -LiteralPath $Exe)) { Say "exe not found, nothing done"; exit 2 }
Start-Sleep -Seconds $DelaySec

$main = Get-Process -Id $MainPid -ErrorAction SilentlyContinue
if ($main -and $main.ProcessName -ne 'DeepSeek Harness') {
  Say "pid $MainPid is $($main.ProcessName), not DeepSeek Harness; nothing done"
  exit 2
}

if ($main) {
  $wins = [DeskFishWin]::Windows([uint32]$MainPid)
  Say "windows: $($wins.Count)"
  foreach ($h in $wins) { Say "  $([DeskFishWin]::Describe($h))" }
  if ($DryRun) { Say "dry run: stop here"; exit 0 }
  $r = [IntPtr]::Zero
  foreach ($h in $wins) {
    [void][DeskFishWin]::SendMessageTimeout($h, $WM_QUERYENDSESSION, [IntPtr]::Zero, $ENDSESSION_CLOSEAPP, $SMTO_ABORTIFHUNG, 5000, [ref]$r)
    [void][DeskFishWin]::SendMessageTimeout($h, $WM_ENDSESSION, [IntPtr]1, $ENDSESSION_CLOSEAPP, $SMTO_ABORTIFHUNG, 5000, [ref]$r)
  }
  foreach ($h in $wins) { [void][DeskFishWin]::PostMessage($h, $WM_CLOSE, [IntPtr]::Zero, [IntPtr]::Zero) }
  $started = Get-Date
  if ($main.WaitForExit($GraceSec * 1000)) {
    Say ("exited cleanly in {0:N0}s" -f ((Get-Date) - $started).TotalSeconds)
  } else {
    Say "still running after ${GraceSec}s: force kill"
    $kids = @(Get-CimInstance Win32_Process -Filter "ParentProcessId=$MainPid" -ErrorAction SilentlyContinue | Where-Object { $_.ProcessId -ne $PID })
    Stop-Process -Id $MainPid -Force -ErrorAction SilentlyContinue
    foreach ($k in $kids) { Stop-Process -Id $k.ProcessId -Force -ErrorAction SilentlyContinue }
  }
} else {
  Say "main process already gone"
  if ($DryRun) { exit 0 }
}

# The single-instance lock is released only when every DSH process is gone.
$deadline = (Get-Date).AddSeconds(20)
while ((Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue) -and ((Get-Date) -lt $deadline)) { Start-Sleep -Milliseconds 500 }
$left = @(Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue)
if ($left.Count -gt 0) { Say "warning: $($left.Count) DeepSeek Harness process(es) still around" }

# Variables of the Desktop Host must not leak into the new app (ELECTRON_RUN_AS_NODE would start it as plain node).
Get-ChildItem Env: | Where-Object { $_.Name -like 'ELECTRON_*' -or $_.Name -in @('NODE_OPTIONS', 'NODE_CHANNEL_FD', 'NODE_CHANNEL_SERIALIZATION_MODE', 'NODE_UNIQUE_ID') } |
  ForEach-Object { Remove-Item -LiteralPath ("Env:" + $_.Name) -ErrorAction SilentlyContinue }

try {
  $p = Start-Process -FilePath $Exe -WorkingDirectory (Split-Path -Parent $Exe) -PassThru
  Say "started DeepSeek Harness, pid $($p.Id)"
} catch {
  Say "start failed: $($_.Exception.Message)"
  exit 1
}
