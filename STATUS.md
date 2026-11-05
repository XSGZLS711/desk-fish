# 进度报告 / 交接

更新时间：2026-11-05 17:00（编排会话，全自动模式）

## 一句话
**端到端全部打通**：鱼缸（Windows DSH + 桥插件 + claude-task + persona）和桌子（Mac 挂件 .app，壁纸房间模式）已经连上；17:00 从 Mac 挂件接口发的第一句话，鱼读了 inbox 文件、在 `聊天原文.md` 写了「挂件」块回复，挂件收到回复冒了气泡。Mac 经 ssh 全权操作 Windows，不再需要 Windows 上的 Claude 会话。

## 新对话第一件事
1. 看 `gh pr list` 有没有新 PR；`npm test`（138 项）。
2. Windows 侧一律 `ssh lushan-laptop '<PowerShell>'`（docs/windows-ssh.md）。那边仓库副本在 `C:\Users\zhanshen\desk-fish`（git archive 解压；更新：Mac 上 `git archive --format=tar -o /tmp/df.tar origin/main && scp /tmp/df.tar lushan-laptop:df.tar && ssh lushan-laptop 'tar -xf df.tar -C desk-fish; rm df.tar'`）。装/更新：`ssh lushan-laptop '$env:CLAUDE_BIN="<claude.exe>"; cd desk-fish; node windows\install.mjs'`。
3. **DSH 重启**：插件只在启动时加载。ssh 能 `taskkill /IM "DeepSeek Harness.exe" /T /F` 杀掉（正常退不掉，只能这样），但从 ssh 启动的 GUI 不会出现在用户桌面（计划任务注册被权限拦了），所以**重开要用户双击**。每次重启鱼都没正常收尾，攒着改。
4. 下一步可做：房间场景的手感微调（见「独立房间场景」）；要不要删掉 SVG 小屋和壁纸两种旧模式；`/say` 的并发（桥带 `mode:'queue'`，观察即可）。

## 今天打通的链路（2026-11-05）
| 环节 | 状态 |
|---|---|
| Mac ↔ Windows | Tailscale 直连；ssh 已通（`windows/enable-ssh.ps1`，OpenSSH 用 GitHub 的 Win32-OpenSSH MSI 装的，微软更新通道太慢）；Taildrop 可传文件 |
| 桥插件（Windows） | 装在 `%USERPROFILE%\.dsh\plugins\dsh-desk-fish-bridge`，profile desktop 已 link；**投递必须带 `mode:'queue'` + `requestId`**（和 bili-whale 一样），不带 mode 时 DSH 走 `agent.followup` 在鱼空闲时报 `prompt rejected`（session/agent-busy）——今天修的（428aa4e） |
| 防冒充 | `/say` 把原话写到 `%USERPROFILE%\.desk-fish\inbox\<id>.json`，会话里只给 id 和路径；persona 让她只认 inbox 里读到的文件；`/say` 每分钟 6 次限速（PR #13） |
| claude-task（Windows） | 装在 `%USERPROFILE%\.desk-fish\tools\`，doctor 全过；Windows 没有独立 Claude Code CLI，用的是 Claude 桌面版自带的 `%LOCALAPPDATA%\Claude-Data\claude_pzs8sxrjxfjjc\claude-code\<版本>\<hash>\claude.exe`（`CLAUDE_BIN`，路径随版本变）；research 已收紧权限（PR #12） |
| persona | 两段已追加（`<!-- desk-fish:persona-claude-task -->`、`<!-- desk-fish:persona-chat-widget -->` 标记，有备份 `persona.md.bak-20261105-162850`） |
| bridge.key | 已 scp 到 Mac `~/.desk-fish/bridge.key` |
| 挂件（Mac） | `~/Applications/啾啾.app`，launchd `com.lucian.desk-fish.widget.app`，壁纸模式（`~/.desk-fish/widget.json` mode=wallpaper），壁纸已设为 `~/.desk-fish/wallpaper-night.png` |
| 端到端 | 17:00 `/say` → `{ok:true,id}` → 她读文件 → `聊天原文.md`「挂件」块 → 挂件 `[chat-reply]`。第一次测试投了两封同样的话（旧重试循环也成功了一次），她答了一次 |

## 房间 v2：组件化（进行中，2026-11-05 晚）
- 用户看了 v1（写实画 + 遮挡 + 贴纸人物）觉得她和家具没互动。改成宠物空间的通行做法：同风格底图 + 盖在家具上的空家具图 + "家具 + 她"的合成图，她在哪件家具上就整块换成合成图。
- 机位反复试了六种（候选图 `docs/img/room-angles/`），**用户定稿 E：左前高俯视**。素材全部在 `apps/widget/assets/room2/`（shell.png 完整卧室底图；bed/desk/rug 的 -empty 与 bed-sit/bed-sleep/bed-phone/desk-sit/rug-read；床图按底图床四角透视变形过）；布局 `scene2.json`；拼图预览 `python3 tools/compose-room2.py --each`，效果 `docs/img/room2-preview.png`。
- 切图脚本 `tools/slice-sprite-sheet.py <表> <目录> <名字,...> [行数]`：洋红 chroma key，按内容找列边界，贴在一起的格会按最稀疏列切开。
- 代码改造在本地 Opus 会话 `feat/room2`（独立 worktree）里做：房间页读 scene2.json 做组件/合成图替换、沿走廊走、坐下过渡、雨/灯/熄灯，并本地跑 Electron 截图验收后开 PR。它中途收到过两次素材更新通知，最终素材是 4a01fb4。
- 合并 PR 后：`bash mac/install-widget.sh` 重装；挂件默认紧凑，点她开房间。

## 今天合并的 PR
#7 房间模式、#8 Windows 一键安装、#9 打包 .app、#10 sprite 形象、#11 壁纸房间模式、#12 claude-task 权限收紧、#13 桥 inbox 防冒充 + 限速、#14 独立房间场景 v1。CI 161 项全绿。

## 已完成并验证
| 部件 | 位置 | 状态 |
|---|---|---|
| 连接 | Tailscale + launchd `com.lucian.desk-fish.dsh-tunnel` | Mac `http://127.0.0.1:57544` 即 Windows 的 DSH，已登录（cookie 到 12-04）。用户关掉 Tailscale 后要 `open -a Tailscale` |
| dsh-remote-url | Windows 已装 | DSH 端口固定 57544 |
| claude-task | `tools/claude-task.mjs` | Mac 验证通过；Windows 安装待那边会话放行 |
| pdf-translate | `packages/pdf-translate` | 离线真跑通过；挂件已接上并真走过一次 |
| 桥插件 | `windows/dsh-desk-fish-bridge` | Mac 空白 DSH 验证通过；Windows 未装 |
| 挂件 | `apps/widget` | PR #3、#5、#7、#10 合并；`~/Applications/啾啾.app` 由 launchd `com.lucian.desk-fish.widget.app` 常驻（升级 = `bash mac/install-widget.sh`） |
| 本机联调 | 挂件 ↔ 本机临时桥 | state/角标/气泡全对（`DESK_FISH_DSH_URL=http://127.0.0.1:3998/`）|
| CI | 104 个测试 | `npm test` 全绿 |


## 形象（用户 15:00 的要求：以人为主体、头再大一点、再 Q 一点）
- 参考视频帧在用户上传目录（Q 版深蓝长卷发女仆、呆毛、鳍状头饰、围裙小鲸鱼）。
- 用 Figma 的 generate_image（gpt-image-2.5-sunburst）生成了三张表情表，Figma 文件 https://www.figma.com/design/l8ekXWKvFlH44h9Fi7PJI2 ：
  - `docs/img/sprite-sheet-1.png`：第一版 8 姿势（idle/sleep/watch/write/done/happy/phone/surprised）→ `apps/widget/assets/sprites/`
  - `docs/img/sprite-sheet-2-bighead.png`：大头版同 8 姿势 → `apps/widget/assets/sprites-v2/`（**用这套**）
  - `docs/img/sprite-sheet-room-poses.png`：房间用 8 姿势（走路/坐床/躺床睡/看书/伸懒腰/背影/挥手/喝茶），还没切、也还不是大头版，房间模式接 sprite 时按大头版风格重生成一张再切。
- 抠图方法：洋红背景 chroma key（脚本在本会话临时目录，逻辑很短：到 #FF00FF 的距离 40–100 做软 alpha + 去色溢，按 4x2 网格切、按内容 bbox 裁）。
- 用户不要进度条；翻译动画 = 坐桌写字 → 递文件。

## 用户问的 QQ 宠物复刻
2026-10 月出现的开源项目"QQ宠物单机复刻版(AI)"（github 上多个 fork，如 bianlius/qqpet），基于原客户端逆向、Ruffle 跑 Flash、GPL-3.0，可选 OpenAI 兼容的 AI 对话。可借鉴：饥饿/清洁/心情/健康四维养成和"打工、上学、旅游"这类有去有回的小事件（鱼的作息已有，可以把"今天看了几条视频、分享了几次"映射成这类状态）；"房间 + 家具"的空间感；死亡/重生机制不要。它的 Flash 资源有版权，只学玩法不拿素材。

## 还没做 / 可选
- 壁纸模式锚点与调色的肉眼微调；房间模式（SVG 小屋）是否保留。
- 房间姿势 sprite 接进 SVG 房间模式（壁纸模式已经在用 sprites-room2）。
- 一个可从 ssh 启动 DSH 到用户桌面的办法（计划任务注册被权限拦；可让用户自己在 Windows 建一个 `desk-fish-start-dsh` 计划任务，之后 `Start-ScheduledTask` 就能远程重开）。

## 怎么验收
1. `npm test` 全绿。
2. Mac 桌面：她坐在壁纸的床上，状态跟着鱼走（醒着彩色、离线灰）。
3. `K=$(cat ~/.desk-fish/bridge.key); curl -s -H "X-Desk-Fish-Key: $K" -H "Content-Type: application/json" -X POST -d '{"text":"在吗"}' http://127.0.0.1:57544/desk-fish/say` → `{ok:true,id}`；一两分钟内 `status.inbox.pending` 归零、`chat.latest.channel` 是「挂件」、挂件冒气泡。
