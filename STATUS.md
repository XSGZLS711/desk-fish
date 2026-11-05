# 进度报告 / 交接

更新时间：2026-11-05 15:20（编排会话；云对话额度几小时后过期，所以派了三个云会话）

## 一句话
鱼缸（Windows DSH）和桌子（Mac）已打通；挂件、PDF 翻译、桥插件、claude-task 全部合并并在 Mac 验证；房间模式已在 Mac 真机验证并开 PR #7；sprite 接入、Windows 一键安装、打包 .app 三件事派到云端在做。

## 新对话第一件事
1. `git status`、`gh pr list`：看 PR #7（feat/room）、以及云会话开的 PR（feat/sprites、chore/windows-install、chore/package-app）各自到哪了。
   - **#7 合并请用 merge commit 不要 squash**（`gh pr merge 7 --merge`）：feat/sprites 是基于 feat/room 开的，squash 会让它 rebase 时冲突。
   - feat/sprites 的 PR 要等 #7 合并后再合；合并前必须在 Mac 本地 `cd apps/widget && npm run smoke` + `npx electron . --capture=/tmp/shots` 看图（云端没 Electron，sprite 效果没人看过）。
   - chore/package-app 的 PR 云端打不了包，本地要 `cd apps/widget && npm install && npm run dist` 再 `bash mac/install-widget.sh` 验证。
2. 让用户去 Windows 的 Claude 会话"Tailscale 端口转发 DSH 网页服务"放行跨会话消息——桥插件和 claude-task 在 Windows 的安装一直卡在这一步；chore/windows-install 合并后 Windows 上只需 `node windows\install.mjs`。
3. 房间姿势 sprite（走路/坐床/躺床睡/看书/伸懒腰/背影/挥手/喝茶）还没有大头版：用 Figma generate_image 按 `docs/img/sprite-sheet-2-bighead.png` 的风格重生成一张再切（见下"形象"）。这步只能本地做。

## 云会话（2026-11-05 15:10 派出，仓库 XSGZLS711/desk-fish；它们结束不会通知编排会话，自己看 PR）
| 分支 | 任务 | 本地要做的验证 |
|---|---|---|
| `feat/sprites`（基于 feat/room） | 人物从内嵌 SVG 换成 `assets/sprites-v2/*.png`；`lib/sprites.mjs` 状态→图映射；房间小动作先共用 idle 图 | smoke、capture 看图 |
| `chore/windows-install` | `windows/install.mjs` 一键装桥插件 + claude-task + 追加 persona（幂等、备份、dry-run）；`docs/windows-install.md` | 在 Windows 跑一次 |
| `chore/package-app` | `@electron/packager` 打 `啾啾.app`；翻译模块 vendor 进包；`mac/install-widget.sh` + 新 launchd plist 登录自启 | `npm run dist`、装到 ~/Applications、launchctl |

## 已完成并验证
| 部件 | 位置 | 状态 |
|---|---|---|
| 连接 | Tailscale + launchd `com.lucian.desk-fish.dsh-tunnel` | Mac `http://127.0.0.1:57544` 即 Windows 的 DSH，已登录（cookie 到 12-04）。用户关掉 Tailscale 后要 `open -a Tailscale` |
| dsh-remote-url | Windows 已装 | DSH 端口固定 57544 |
| claude-task | `tools/claude-task.mjs` | Mac 验证通过；Windows 安装待那边会话放行 |
| pdf-translate | `packages/pdf-translate` | 离线真跑通过；挂件已接上并真走过一次 |
| 桥插件 | `windows/dsh-desk-fish-bridge` | Mac 空白 DSH 验证通过；Windows 未装 |
| 挂件 | `apps/widget` | PR #3、#5 合并；launchd `com.lucian.desk-fish.widget` 常驻，现在桌面上跑的是 SVG 版鲸鱼娘（Codex 画的）|
| 本机联调 | 挂件 ↔ 本机临时桥 | state/角标/气泡全对（`DESK_FISH_DSH_URL=http://127.0.0.1:3998/`）|
| CI | 55 个测试 | `npm test` 全绿 |

## 房间模式（PR #7，feat/room，已在 Mac 真机验证）
- Codex 写的；本会话跑了 `npm run smoke`（ok）、`--capture` 21 张图（docs/img/widget-room.png 是真实截图拼图）、78 个测试全绿。
- 本会话补的修正：`chat.latest` 是否更新改比整条内容（`replyKey` = at+owner+fish，因为聊天原文.md 块标题只到分钟）；回复时间和 `lastIncomingAt` 比较给 60 秒宽限；启动后第一次拿到 chat 只记录不演旧消息。
- 还没验证：接真实桥（Windows 桥插件没装）时的发送→回复联动。
- 桥插件聊天数据（PR #6）已合并：status 多了 `chat:{lastIncomingAt, latest}`，`GET /desk-fish/chat?limit=5`；persona 片段在 docs/persona-chat-widget.md。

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
- 合并 #7；验收并合并三个云会话的 PR（见上表）。
- Windows：跑 `windows/install.mjs`；`bridge.key` 落到 Mac `~/.desk-fish/bridge.key`；然后挂件才能显示鱼的真实状态。
- 房间姿势的大头版 sprite（本地 Figma 生成）。
- 鱼投话不经过 bili-whale 投递队列的并发问题：dsh-bili-whale 的源码不在这个仓库、Mac 上也没有，要在 Windows 上看了它的队列实现才能改。

## 怎么验收
1. `npm test` 全绿。
2. `cd apps/widget && npm start`（或 launchd 已在跑）→ 桌面挂件；托盘切状态；拖 PDF 翻译。
3. Windows 装好桥 + key 落 Mac 后，挂件显示鱼的真实状态；房间模式下给她发消息能看到拿手机和回复。
