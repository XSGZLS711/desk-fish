# 在 Mac 上自测桥插件（dsh-desk-fish-bridge）

开发桥时用。**真要装到 Windows、把钥匙带到 Mac，看 [windows-install.md](windows-install.md)。** 接口说明见 [bridge-api.md](bridge-api.md)。插件零依赖，只有 `package.json`、`cordis.patch.yml`、`lib/`。

## 用空白 DSH 自测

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
