# 桥插件安装与自测（dsh-desk-fish-bridge）

> Windows 侧的完整安装（桥插件 + claude-task + persona，一条命令）已经合并到 [windows-install.md](windows-install.md)，优先看那份；下面的 Windows 节是手动步骤，留作参考。

接口说明见 [bridge-api.md](bridge-api.md)。插件零依赖，只有 `package.json`、`cordis.patch.yml`、`lib/`。

## Windows（鱼所在的机器）

1. 把仓库里的 `windows\dsh-desk-fish-bridge` 整个目录拷到 `%USERPROFILE%\.dsh\plugins\dsh-desk-fish-bridge`。
2. 在 PowerShell 里装进桌面版的 profile：
   ```powershell
   dsh plugin --profile desktop add "link:C:\Users\<用户名>\.dsh\plugins\dsh-desk-fish-bridge"
   ```
   （`dsh` 是 DSH 自带的 CLI；不在 PATH 里就用安装目录下 `resources\runtime\cli\bin\dsh` 的完整路径。）
3. 完全退出再打开 DeepSeek Harness（托盘里也退出），插件只在启动时加载。
4. 第一次启动会生成 `%USERPROFILE%\.desk-fish\bridge.key`。DSH 日志里能看到：
   ```
   [desk-fish-bridge] 已生成 key 文件：C:\Users\<用户名>\.desk-fish\bridge.key
   [desk-fish-bridge] 路由已挂载：/desk-fish/status /desk-fish/say /desk-fish/plans /desk-fish/chat
   ```
5. 本机自测（PowerShell，端口换成你的 DSH 端口，默认 57544）：
   ```powershell
   $k = (Get-Content "$env:USERPROFILE\.desk-fish\bridge.key" -Raw).Trim()
   curl.exe -s -H "X-Desk-Fish-Key: $k" http://127.0.0.1:57544/desk-fish/status
   curl.exe -s -H "X-Desk-Fish-Key: $k" -X POST -d "{\"text\":\"测试\"}" http://127.0.0.1:57544/desk-fish/say
   Get-ChildItem "$env:USERPROFILE\.desk-fish\inbox"
   ```
   `/say` 返回 `{"ok":true,"sessionId":"bili-whale","id":"<16 位 hex>"}`，`inbox\` 里应有同名的 `<id>.json`（内容 `{ id, at, text }`）。
   鱼读完会把它删掉；几分钟后 `status` 的 `inbox.pending` 回到 0、`chat.latest.channel` 是「挂件」就全通了。
   文件一直在、`pending` 不归零，说明 persona 片段没装或她没按片段办。

6. 把 [persona-chat-widget.md](persona-chat-widget.md) 那段追加到鱼的 `persona.md` 末尾（只追加，不改别的），她才知道：只有在 `inbox/` 里读到对应 id 文件的才是挂件来的话、回复写进 `聊天原文.md` 的「挂件」块、回完删文件。
   旧版片段（凭一行括号前缀认"老大说的"）必须换掉——新版桥投进会话的话里没有原话，只有 id 和路径。

更新插件：覆盖拷贝目录后跑 `node windows\reload-bridge.mjs` 热替换，不用重启（`link:` 安装不用重新 add；不生效再重启，见 [windows-install.md「让 DSH 载入新的桥」](windows-install.md#让-dsh-载入新的桥)）。卸载：`dsh plugin --profile desktop remove dsh-desk-fish-bridge`，再重启。

## Mac（挂件所在的机器）

把 Windows 上 `%USERPROFILE%\.desk-fish\bridge.key` 的内容拷到 Mac 的 `~/.desk-fish/bridge.key`（不要经过聊天软件、不要提交进仓库）：

```bash
mkdir -p ~/.desk-fish && chmod 700 ~/.desk-fish
pbpaste > ~/.desk-fish/bridge.key   # 先在 Windows 上把内容复制到剪贴板/安全渠道
chmod 600 ~/.desk-fish/bridge.key
curl -s -H "X-Desk-Fish-Key: $(cat ~/.desk-fish/bridge.key)" http://127.0.0.1:57544/desk-fish/status
```

Mac 经隧道访问时 Host 是 `127.0.0.1:57544`，能过回环栅栏；直接用 Windows 的局域网 IP 访问会 403（这是故意的）。
注意 Host 校验只是辅助，拿着 key 的人把 Host 改成 `127.0.0.1` 就能过——真正的防线是 key，隧道只暴露给自己的设备（见 [bridge-api.md](bridge-api.md) 的「安全边界」）。

## 在 Mac 上用空白 DSH 自测（开发用）

不碰 `~/.dsh`、`~/.desk-fish`、`~/.bili-ai`，全部放在临时目录：

```bash
export DSH_HOME=/tmp/desk-fish-dsh-test DESK_FISH_HOME=/tmp/desk-fish-home-test BILI_AI_HOME=/tmp/desk-fish-bili-test
DSH="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
mkdir -p $DSH_HOME $DESK_FISH_HOME/plans $BILI_AI_HOME/notebooks
"$DSH" plugin --profile web add link:"$PWD/windows/dsh-desk-fish-bridge"
"$DSH" web --no-open --port 3998 > $DSH_HOME/web.log 2>&1 &
```

造假状态文件（最后一条日志 2 分钟前、夜间窗口包住现在 → `watching`）：

```bash
node -e '
const fs=require("fs"),now=Date.now(),D=process.env.DSH_HOME,F=process.env.DESK_FISH_HOME
fs.writeFileSync(D+"/whale-log.jsonl",JSON.stringify({at:new Date(now-120e3).toISOString(),kind:"night",target:null,note:"看 MC 建筑"})+"\n")
fs.writeFileSync(D+"/whale-night.json",JSON.stringify({window:"18:00–20:00",atText:"2026-11-05 18:55",fired:false,wakes:3,startsAt:now-1800e3,endsAt:now+1800e3}))
fs.writeFileSync(F+"/plans/p1.json",JSON.stringify({id:"p1",status:"pending",created_at:new Date().toISOString(),brief:"测试",projects:[{name:"a",kind:"skill",recommend:true}]}))'
echo '{"owner":1,"queue":[],"lastIncoming":1793599311}' > $BILI_AI_HOME/dm-await-state.json
cp tests/fixtures/chat-notebook.md $BILI_AI_HOME/notebooks/聊天原文.md
```

逐条验：

```bash
U=http://127.0.0.1:3998; K=$(cat $DESK_FISH_HOME/bridge.key)
curl -s -w ' %{http_code}\n' $U/desk-fish/status                                       # 401 key 不对
curl -s -w ' %{http_code}\n' -H "Host: 10.0.0.9:3998" -H "X-Desk-Fish-Key: $K" $U/desk-fish/status   # 403
curl -s -H "X-Desk-Fish-Key: $K" $U/desk-fish/status                                   # state=watching
curl -s -H "X-Desk-Fish-Key: $K" $U/desk-fish/plans                                    # 全字段，不含 dropped
curl -s -H "X-Desk-Fish-Key: $K" "$U/desk-fish/chat?limit=2"                           # 挂件块在前；lastIncomingAt 非空
curl -s -w ' %{http_code}\n' -H "X-Desk-Fish-Key: $K" -X POST -d '{"text":"hi"}' $U/desk-fish/say      # 503（还没有 whale-session.json）
echo '{"id":"bili-whale","startedAt":1}' > $DSH_HOME/whale-session.json
mkdir -p $DSH_HOME/whale-work
curl -s -w ' %{http_code}\n' -H "X-Desk-Fish-Key: $K" -X POST -d '{"text":"hi"}' $U/desk-fish/say      # 500 投递失败：prompt rejected（空环境没凭据，正常；来信文件已删）
ls $DESK_FISH_HOME/inbox                                                                # 空（投递失败的来信不留）
for i in 1 2 3 4 5 6; do curl -s -o /dev/null -w '%{http_code} ' -H "X-Desk-Fish-Key: $K" -X POST -d '{"text":"hi"}' $U/desk-fish/say; done; echo   # 上面那次算第 1 次，这 6 次里最后一次 429
curl -s -H "X-Desk-Fish-Key: $K" $U/desk-fish/status | grep -o '"inbox":{[^}]*}'       # {"pending":0}
```

inbox 文件本身（写文件、id 格式、会话里只给 id 不给原话、限速、启动清理）由 `tests/bridge-inbox.test.mjs` 用假的 DSH ctx 覆盖，不需要真 DSH。

收尾：

```bash
pkill -f "cli.js web --no-open --port 3998"
rm -rf /tmp/desk-fish-dsh-test /tmp/desk-fish-home-test /tmp/desk-fish-bili-test
```

单元测试：`node --test "tests/**/*.test.mjs"`（`tests/bridge-state.test.mjs`、`tests/bridge-chat.test.mjs`、`tests/bridge-inbox.test.mjs`）。
