# 进度报告 / 交接

更新时间：2026-11-05 15:45（编排会话，全自动模式）

## 一句话
四个部件全部合并并在 Mac 验证；房间模式（PR #7）、sprite 形象（#10）、Windows 一键安装（#8）、打包 .app 与登录自启（#9）今天全部合并；挂件现在以 `~/Applications/啾啾.app` 由 launchd 常驻。正在做"壁纸房间模式"（用户给了参考视频：房间是桌面壁纸，她坐在壁纸的床上玩手机），壁纸和姿势 sprite 已入库，云会话在改挂件。

## 新对话第一件事
1. `gh pr list`：看两个安全加固 PR（`fix/claude-task-perms`、`fix/bridge-inbox`，云会话卡片由用户点开）到哪了；合并后经 ssh 在 Windows 重装桥插件 + 装 claude-task + 追加 persona（`node windows\install.mjs`），只重启 DSH 一次。
2. Windows 侧一律走 `ssh lushan-laptop '<PowerShell>'`（docs/windows-ssh.md，已通）。更新那边的仓库副本：Mac 上 `git archive --format=tar -o /tmp/df.tar origin/main && scp /tmp/df.tar lushan-laptop:df.tar && ssh lushan-laptop 'tar -xf df.tar -C desk-fish; rm df.tar'`。
3. 壁纸模式合并后要本地微调 `apps/widget/assets/room/anchors.json`（位置、高度、调色），改完 `--capture` 看图。

## 今天合并的（全部在 Mac 验证过）
| PR | 内容 | 验证 |
|---|---|---|
| #7 feat/room | 房间模式：小屋、随机活动、拿手机看消息与回话、点手机投话、紧凑/房间切换；回复判断比整条 `latest`（块标题只到分钟）并给 60 秒宽限；启动不重演旧消息 | smoke、21 张截图、测试 |
| #8 chore/windows-install | `windows/install.mjs` 一键装桥插件 + claude-task + 追加 persona（幂等、备份、dry-run）；`docs/windows-install.md` | 13 个测试、临时目录 dry-run；真 Windows 还没跑 |
| #9 chore/package-app | `npm run dist` 打 `啾啾.app`（翻译模块 vendor 进包）；`mac/install-widget.sh` 装到 `~/Applications` + launchd `com.lucian.desk-fish.widget.app`；旧的仓库模式 plist 改名 `.disabled` | 本机打包、安装、服务在跑 |
| #10 feat/sprites | 人物换成 `assets/sprites-v2` 大头 Q 版 PNG，`lib/sprites.mjs` 状态→图映射 | smoke、截图 docs/img/widget-room.png、104 个测试 |

## Windows 侧现状（2026-11-05 16:00，Windows 会话回报）
- 桥插件已从 ec9bb8b 原样装到 `%USERPROFILE%\.dsh\plugins\dsh-desk-fish-bridge`，DSH 已重启，本机带 key 请求 status 返回 200（fish.state=awake、night.window 13:30–17:00、chat.latest 是 11-04 的私信）。Mac 经隧道请求回 401 = 桥在跑、Mac 没 key。
- **ssh 已通**（16:12）：Mac `ssh lushan-laptop`（Windows 用户 zhanshen，OpenSSH 用 GitHub 的 MSI 装的，微软更新通道太慢）。`bridge.key` 已 scp 到 Mac `~/.desk-fish/bridge.key`，status 回 200，挂件显示真实状态（state=idle）。仓库 main 已 `git archive` 解压到 Windows `C:\Users\zhanshen\desk-fish`（不是 git clone，更新时重新传 tar）；`node windows\install.mjs --dry-run` 在那边演练正常。
- claude-task 和两段 persona **没装**：审查发现 research 同时放行 Read + Bash(curl:*) 而输入是不可信字幕，有外泄风险。已提议云会话 `fix/claude-task-perms` 收紧后再装。
- 审查意见：桥的 Host 回环校验可伪造、真正防线是 key，/say 要限速；persona 的"括号前缀=老大说的"可被 B 站陌生人冒充。已提议云会话 `fix/bridge-inbox`（inbox 随机 id + 限速），合并后重装插件一次。
- **DSH 在 Windows 上正常退不掉，只能 `taskkill /T /F`，每次重启 bili-whale 都没正常收尾——尽量少重启**，把要改的攒一起。

## 壁纸房间模式（阶段 5，已合并 PR #11）
- 已在 Mac 验证：坐床沿待机、侧躺睡、书桌背影、趴床举手机看消息（lie-phone）、回复气泡在头顶；`~/.desk-fish/widget.json` 的 mode 已设 wallpaper，`啾啾.app` 重装后以壁纸模式运行。
- 调锚点：改 `apps/widget/assets/room/anchors.json` → `cd apps/widget && npx electron . --capture=/tmp/shots --mode=wallpaper` 看图。
- 参考视频：夜晚蓝调插画房间当壁纸，她小小地趴在床上玩手机，发消息就举起手机看、回复；也去书桌。
- 已入库（main）：`apps/widget/assets/room/wallpaper-night.png`（AI 生成 1536×1024）、`anchors.json`（床/睡/手机/书桌/窗/书架/地毯 7 个锚点，归一化坐标 + 高度 + 用哪张图 + 手机热区 + 调色建议）、`assets/sprites-room2/`（无家具坐/躺姿势 8 张：sit-edge、lie-sleep、sit-back、sit-phone、sit-read、stand-back-up、hug-knees、lie-phone）、`assets/sprites-room/`（带家具的房间姿势 8 张，备用）、预览 `docs/img/wallpaper-anchors-preview.png`。
- 云会话 `feat/wallpaper-room`（15:30 派出）：第三种模式——全屏透明点击穿透窗口，按 anchors.json 把她放到壁纸里的家具上走动；托盘「把房间设成壁纸」（osascript）；`--capture`/`--smoke` 支持 `--mode=wallpaper`；文档 + PLAN 阶段 5。
- 生图：Figma generate_image（gpt-image-2.5-sunburst），文件 https://www.figma.com/design/l8ekXWKvFlH44h9Fi7PJI2 ；切图脚本 `tools/slice-sprite-sheet.py`（洋红 chroma key，按内容找列边界）。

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

## 还没做
- 壁纸房间 PR 的本地验收与合并（见"新对话第一件事"）。
- Windows：跑 `windows/install.mjs`；`bridge.key` 落到 Mac。
- 房间模式（SVG 小屋）里的随机小动作还没用 `sprites-room` 的姿势图；壁纸模式做完后看要不要保留 SVG 小屋。
- 鱼投话不经过 bili-whale 投递队列的并发问题：dsh-bili-whale 源码不在仓库也不在 Mac，要在 Windows 上看了再改。

## 怎么验收
1. `npm test` 全绿。
2. `cd apps/widget && npm start`（或 launchd 已在跑）→ 桌面挂件；托盘切状态；拖 PDF 翻译。
3. Windows 装好桥 + key 落 Mac 后，挂件显示鱼的真实状态；房间模式下给她发消息能看到拿手机和回复。
