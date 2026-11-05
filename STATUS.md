# 进度报告 / 交接

更新时间：2026-11-05 15:05（本会话上下文已满，用户准备开新对话；下面是给新对话的完整交接）

## 一句话
鱼缸（Windows DSH）和桌子（Mac）已打通；挂件、PDF 翻译、桥插件、claude-task 四个部件全部合并并在 Mac 验证；正在做"房间模式"和"真机 Windows 部署"，形象已用 AI 生成了符合用户要求的 Q 版鲸鱼娘 sprite，待接进挂件。

## 新对话第一件事
0. **尽量多用云对话（start_session target: cloud，仓库 XSGZLS711/desk-fish）干活**：用户的云对话额度几个小时后过期，先把能在云端做的都派到云端（写代码、写测试、写文档、CI 上验证的部分）；只有必须在 Mac 真机跑的（Electron 截图、BabelDOC、空白 DSH 自测、launchd）才在本地做。云端会话之前开过一次（PR #1）工作正常；云端不受本地 5 小时用量限制。
1. `cd ~/Projects/Large_Projects/desk-fish && git status`：Codex 可能留下了 apps/widget 的未提交改动（房间模式，见下）。
2. 让用户去 Windows 的 Claude 会话"Tailscale 端口转发 DSH 网页服务"放行跨会话消息——桥插件和 claude-task 在 Windows 的安装一直卡在这一步。
3. 把 `apps/widget/assets/sprites-v2/*.png`（大头 Q 版，用户要的）接进挂件，替换现在内嵌 SVG 画的人物；sprites/（第一版头小一点）留作备选。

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

## 进行中（本会话启动的后台任务，新对话看不到它们的通知）
- **Codex 房间模式**（在 main 工作树直接改 apps/widget，未提交）：房间场景、随机活动、收到消息拿手机看、点手机弹输入框发 /desk-fish/say、托盘切紧凑模式。它的沙盒里 Electron 会 SIGABRT，所以它没法自测；新对话要自己跑 `npm run smoke`、`--capture`、`--chat-demo` 验证，再提交到 feat/room 开 PR。
- ~~桥插件聊天数据~~ **已合并（PR #6，15:20）**：status 多了 `chat:{lastIncomingAt, latest}`，新路由 `GET /desk-fish/chat?limit=5`，say 前缀改成"回复写进聊天原文.md 的挂件块"，persona 片段在 docs/persona-chat-widget.md（部署 Windows 时要和 claude-task 那段一起追加到她的 persona.md）。68 个测试全绿。注意：挂件判断 `chat.latest` 是否更新时比较整条内容，不要只比 `at`。
- 两者的契约写在 PLAN.md 阶段 4。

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
- 挂件接 sprite（替换 SVG）；房间模式验证与合并；`/desk-fish/say` 挂件侧接线（Codex 在做）。
- Windows：桥插件、claude-task、persona 片段安装；`bridge.key` 落到 Mac `~/.desk-fish/bridge.key`。
- 挂件打包成 .app；鱼投话不经过 bili-whale 投递队列的并发问题。

## 怎么验收
1. `npm test` 全绿。
2. `cd apps/widget && npm start`（或 launchd 已在跑）→ 桌面挂件；托盘切状态；拖 PDF 翻译。
3. Windows 装好桥 + key 落 Mac 后，挂件显示鱼的真实状态；房间模式下给她发消息能看到拿手机和回复。
