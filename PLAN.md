# desk-fish 开发计划

最初的目标（2026-11-04 定下）：把养在 DeepSeek Harness 里的大肥鱼"啾啾"接到桌面上来，
它要有一张脸（桌面挂件，能看她在干什么）和几只手（PDF 双语翻译、B 站私信让她去调研并安装项目），
以后还能继续加能力。

## 定下的架构

- **鱼缸 = Windows**（lushan-laptop）：DSH 桌面版 + dsh-bili-whale，鱼只在这里活。端口固定 57544，经 Tailscale 暴露。
- **桌子 = Mac**：挂件、PDF 翻译（BabelDOC 在 `~/Projects/Large_Projects/BabelDOC`）、Claude Code。
- Mac 上 `127.0.0.1:57544` 由 launchd 服务 `com.lucian.desk-fish.dsh-tunnel` 转到 Windows 的 DSH。
  DSH 的信任栅栏只放行回环，登录 cookie 绑定 Host，所以 **Mac 侧一律通过 127.0.0.1:57544 访问**。
- 挂件和 Windows 之间的话都走 DSH 插件注册的 HTTP 路由（桥插件），不开新端口。

## 仓库布局

```
tools/claude-task.mjs          鱼的手：调研 + 安装 skill（已完成，已在 Mac 验证）
windows/dsh-remote-url/        DSH 插件：写出带 token 的登录地址（已部署到 Windows）
windows/dsh-desk-fish-bridge/  DSH 插件：/desk-fish/status、/say、/plans（待做）
mac/dsh-tunnel.py, mac/launchd 回环转发（已部署）
apps/widget/                   Electron 桌面挂件（待做）
packages/pdf-translate/        调 BabelDOC 的翻译模块 + CLI（待做）
docs/                          每个部件一份说明；persona 片段
STATUS.md                      给验收用的进度报告，每个阶段更新
```

## 阶段与验收标准

### 阶段 1：三个部件并行（各自分支，各自 PR）

**A. `feat/widget` 桌面挂件（apps/widget，Electron）**
- 透明、无边框、置顶、可拖动的小窗口，右键或托盘菜单：显示/隐藏、打开 DSH、退出。
- 鱼的形象用内嵌 SVG 画：蓝色小鲸鱼娘 + 女仆头饰/围裙，Q 版。状态：`idle`、`sleep`、`watch`、`translate`、`wait`、`happy`、`offline`，每个状态有简单 CSS 动画（呼吸、眨眼、zzz、嚼纸）。
- 气泡：显示一句话，几秒后淡出。
- 状态来源：每 20 秒 GET `http://127.0.0.1:57544/desk-fish/status`（桥插件给的 JSON，见 docs/bridge-api.md）；拿不到就显示 `offline`。
- 拖 PDF 到鱼身上：调用 `packages/pdf-translate` 的 API，期间显示 `translate` 和进度，完成后气泡提示并在 Finder 里显示结果。
- 点鱼：打开 `http://127.0.0.1:57544/`（默认浏览器）。
- 调试菜单可以手动切状态、发一句气泡。
- 验收：`npm start` 能在 Mac 上跑起来；状态切换可见；拖一个 PDF 能走完流程（可以用 `--skip-translation` 离线模式）。

**B. `feat/pdf` 翻译模块（packages/pdf-translate，Node ESM，无第三方依赖）**
- `translatePdf(file, { onProgress, skipTranslation })`：在 BabelDOC 仓库目录里跑
  `uv run --quiet babeldoc --config babeldoc.toml --no-mono --files <pdf> --output ~/Desktop ...`
  （照 `~/.opencode/bin/tpdf` 的做法，不要改 tpdf 本身），解析 stdout/stderr 里的进度，返回输出文件路径。
- CLI：`node translate.mjs <pdf> [--skip-translation]`。
- 验收：对一个小 PDF 用 `--skip-translation --openai-base-url http://127.0.0.1:1 --openai-api-key x` 跑通，产出双语 PDF。

**C. `feat/bridge` 桥插件（windows/dsh-desk-fish-bridge，DSH 插件）**
- 照 `windows/dsh-remote-url` 和 dsh-bili-whale 的写法（`export default { name, inject, apply(ctx) }`，`ctx.webServer.register`）。
- 路由（都要求请求头 `X-Desk-Fish-Key` 等于 `~/.desk-fish/bridge.key` 的内容；只放行回环 Host）：
  - `GET /desk-fish/status` → `{ fish: { name, state, lastActivity, nightWindow }, plans: [...待确认方案], dsh: { version, port } }`，数据来自 `~/.dsh/whale-log.jsonl` 末尾、`whale-night.json`、`whale-session.json`、`~/.desk-fish/plans/*.json`。
  - `POST /desk-fish/say` `{ text }` → 用 `ctx.sessionController.prompt` 投进 bili-whale 会话（会话 id 读 `~/.dsh/whale-session.json`），返回 `{ ok }`。
  - `GET /desk-fish/plans` → claude-task 的方案列表。
- 在 Mac 上用空白 `DSH_HOME` + bundled CLI（`/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh web --no-open --port 3998`）测试，造几份假的状态文件。
- 验收：curl 三个路由都按预期返回；写 docs/bridge-api.md。

**D. 云端：`chore/ci-docs-tests`**
- GitHub Actions：`node --check` 所有 .mjs/.js，`python3 -m py_compile` mac 脚本，`node --test` 跑 tests/。
- 给 `tools/claude-task.mjs` 写 node:test 用例：用 `CLAUDE_BIN` 指向一个假的 claude 脚本（输出固定 JSON）测 research，用临时目录测 apply。
- 补 docs/ARCHITECTURE.md（上面这套架构讲清楚，配 ASCII 图）。

### 阶段 2：集成
- 挂件接上 pdf-translate 和桥；端到端：拖 PDF → 翻译 → 气泡；状态轮询显示 offline/sleep/watch。
- 桥插件发给 Windows 会话安装（重启 DSH 一次）；Mac 上验证 status 路由有真实数据。

### 阶段 3：部署
- 挂件打包成 .app（electron-builder 或 electron-packager），登录自启。
- STATUS.md 写清楚：做了什么、怎么验收、已知问题、下一步。

### 阶段 4：房间（2026-11-05 下午用户追加）
用户看到的效果：给鱼一个房间，她平时在房间里活动；每次给她发消息，房间里的她拿起手机看消息，看完回复。

**E. `feat/bridge-chat` 桥插件加聊天数据**
- `GET /desk-fish/status` 增加 `chat: { lastIncomingAt, latest }`；新路由 `GET /desk-fish/chat?limit=5` → `{ ok, lastIncomingAt, exchanges }`。
- 数据来源：`~/.bili-ai/dm-await-state.json` 的 `lastIncoming`（秒）= 主人最近一条私信到达时间；`~/.bili-ai/notebooks/聊天原文.md` 的 `### 日期 时间[ / 时间] · 私信|评论（BV）|挂件` 块，每块一行 `老大原话：` 一行 `人家原话：`。
- `POST /desk-fish/say` 投进去的话改成要求她把回复写进 `聊天原文.md`（`· 挂件` 块）而不发 B 站私信；persona 片段同步说明。

**F. `feat/room` 挂件房间模式（Codex）**
- 窗口放大成一个小房间：床、书桌（平板、纸笔）、书架、窗户、放手机的小桌。她在房间里走动、做小动作；sleep 在床上、watch 在书桌看平板、translate 在书桌写字再走到前面递文件、offline 熄灯变灰。
- 消息：`chat.lastIncomingAt` 变化 → 走到手机旁拿起看（屏幕亮）；`chat.latest` 更新 → 放下手机，气泡显示她的回话。点手机弹出输入框，回车 → 主进程 `POST /desk-fish/say`，随即进入"看手机"等待回话。
- 托盘可切回紧凑模式（只有人没有房间）。
- 2026-11-06 已删：挂件只留紧凑模式，房间改由阶段 6 的独立窗口承担。

### 阶段 5：壁纸房间（2026-11-05 晚用户追加，参考视频）
用户看到的效果：桌面壁纸就是一张夜晚蓝调、手绘插画风的房间（床、书桌、台灯、雨夜窗户），她小小地坐在壁纸的床上玩手机；给她发消息她就举起手机看、然后回复；也会走去书桌。

**G. 挂件壁纸房间模式（PR #11，2026-11-06 已删）**
- 窗口铺满主显示器、点击穿透，她按锚点贴在桌面壁纸的夜景房间图上；托盘能把那张图设成桌面壁纸。看过效果觉得像贴纸、家具挡不住她，改成阶段 6 的独立房间场景。代码、壁纸图和锚点文件在 2026-11-06 删掉，细节见 git 历史。

### 阶段 6：独立房间场景（2026-11-05 晚，看过壁纸模式后改）
壁纸模式换图 + 平移像贴纸，而且壁纸窗口永远置顶、家具没法遮挡她，融入感做不出来。改成：**房间 = 独立的分层动画场景**（单独窗口，也能在浏览器打开），**挂件 = 紧凑版的她**（状态、气泡、说话，点一下打开房间），两边共用状态。

**H. `feat/room-scene`（apps/widget/room/ + main.mjs）**
- 场景页纯网页零依赖：`index.html` + `room.css` + `room.js` + `lib/scene.mjs`（纯函数）。读 `assets/room/scene.json`（素材和几何数据已定在 8d5f5f0）。
- 渲染层次：背景图 → 人物（两张 `<img>` 交叉淡入淡出）→ 每个 occluder 一个 `clip-path` 的背景裁块（只对 `over` 命中的锚点显示）→ 环境效果（窗里下雨、台灯呼吸、杯子热气；sleep 暗蓝、offline 灰）→ 气泡。
- 走动沿 `walk.corridor` + `spurs`，`requestAnimationFrame` 匀速 180 px/s，高度随 `depth` 实时变，`walk-1..4` 循环、向左翻转；到坐姿锚点先播 `sit-1..4`，离开倒放；状态变化不打断只改目的地。
- 行为：待机 `bed`，每 2–5 分钟去 `front`/`window`/`bookshelf` 待 1–2 分钟；sleep → `sleep`；watch/translate → `desk`；消息 → `phone` 趴着看，回复头顶气泡 8 秒；happy/递文件原地换图。
- Electron：`openRoom()` 普通可缩放窗口（960×640，位置存 `widget.json.room`，关闭只隐藏），`send()` 同时推两个窗口；挂件默认紧凑，点她开房间，托盘「打开房间」/「打开 DSH」；`--room-demo`、`--capture` 多六张 `room-*`、`--smoke` 要 `room:ready` 的 `hasScene`。
- 2026-11-06 已删：v1 的场景文件、遮挡多边形、`?scene=v1` 和 `tools/preview-scene.py`，房间只读下面 I 的 `scene2.json`。
- 验收：`npm test`、`npm run check` 全绿（`test/scene.test.mjs`）；Mac 上 `npm run smoke` 打印 `smoke ok`；`npx electron . --room-demo` 看她起身、沿走廊走到窗边再回床、趴床看手机、回复冒气泡；`--capture` 六张房间图里椅背挡住坐桌的她、被子盖住躺着的她；浏览器 `python3 -m http.server` 开 `room/index.html?demo=1` 同样效果。

**I. `feat/room2`：v2 组件化（apps/widget/room/）**——v1 的“画 + 遮挡多边形 + 贴纸人物”看着她和家具没有互动，改成同画风底图 + 空家具组件 + “家具 + 她”合成图（素材和 `assets/room2/scene2.json` 定稿在 4a01fb4，机位 E）。
- 房间页读 `scene2.json`（原先还能 `?scene=v1` 切回旧版，2026-11-06 删了）。
- 渲染：底图 → 物件（家具组件 + 她，底边中点定位，按底边 y 排 z-index，`flat` 的地毯垫底）→ 环境（窗外雨在家具后、台灯光晕在上）→ 气泡。每件家具两张 `<img>` 交替 0.4 秒交叉淡入淡出。
- 合成图：她到带 `composite` 的锚点 → 走到站位（支路末端）→ 播 `sit-1..4` → 家具淡入合成图、人物隐藏；离开先换回空家具、站位淡入站姿再走；床上三个姿势直接互换；happy/递文件站在家具旁换表情。熄灯时书桌组件压暗。
- 行为照 v1，出门目的地按场景锚点表（v2 多了 `rug`）。
- 验收：`npm test`、`npm run check` 全绿（v2 用例：scene2.json 校验、z 排序、合成图替换状态机、v1 仍通过）；`npm run smoke` 要房间页报 `scene: 'v2'`；`--capture` 七张 `widget-room-*.png` 对照 `docs/img/room2-preview.png`：坐床沿、睡被窝、趴床玩手机、坐桌前、坐地毯看书、走廊上走（近大远小）；`--room-demo` 换图时没有闪白、家具不跳位。截图拼在 `docs/img/room2-scene.png`。

### 阶段 7：吸纳 DSH 社区项目（2026-11-07 用户追加；当天全部合并装好：J #27、K #24、L #28、M #26、N #25、O #29，外加 #30 安装脚本拒收错参数 + reload-bridge.mjs，结果见 STATUS.md）
11-07 在 GitHub 上看了 DSH 生态（官方仓库、awesome 列表、大肥鱼相关的几十个仓库），挑出对我们有用的五条，并行做；第六条等第一条合并再做。
共同规矩：各自分支、各自 PR、带测试和文档；**MIT 的可以改写借用并在文件头注明出处，许可证不明的只学做法不抄代码**；PR 只开不合（用户合）；没合的不往 Windows 上装；PLAN.md / STATUS.md 只由编排会话改；下面每条列的文件归那一条，别的分支不碰。

**J. `feat/live-status` 桥实时状态**（参考 [PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet) 的 `src/host/plugin/session-watch.ts`，MIT）
- 现在 `lib/state.js` 的 `deriveState` 是猜的：whale-log.jsonl 最后一行 10 分钟内、note 含"看"就算 watching。改成桥订阅 `ctx.on('session/event')`，只看鱼的会话，把工具调用折叠成 `fish.live`：在想 / 在看视频（video_*、bili debrief）/ 在画图（draw.mjs）/ 在调研（claude-task）/ 在写回复（聊天原文.md）/ 在发评论私信 / 出错，带一句具体的话和开始时间。DSH 没这个事件就静默退回旧逻辑。
- 挂件 `lib/state.mjs` 优先用新鲜的 `fish.live` 选状态和气泡；房间按它挑目的地（看视频、画图去书桌，回复去拿手机）。只用现有表情，不加新画面（画面归 L）。
- 文件：`windows/dsh-desk-fish-bridge/lib/{index.js,state.js,live.js}`、`apps/widget/{main.mjs,lib/state.mjs,lib/room.mjs,room/lib/scene.mjs}`、`docs/bridge-api.md`（只动 status 一节，#23 也改这份）、`docs/widget.md`、对应测试。
- 验收：`npm test` 全绿，含用 DSH 真实事件形状做的 fixture；合并后编排会话装到 Windows、`node mac/dsh-restart.mjs` 重启，挂件在她看视频时说出在看什么。

**K. `feat/draw-seedream` 画图带参考图走国内接口**（参考 [wzc520pyfm/gen-ai-pose-image](https://github.com/wzc520pyfm/gen-ai-pose-image) 的接口做法，许可证不明只学做法）
- Gemini 预付额度用完（402）后只剩 openai 后端，而它只走 `/images/generations`、纯文字。加：火山方舟 Seedream（`doubao-seedream-*`）带 `draw-ref.png` 参考图；OpenAI 兼容接口优先走 `/images/edits` 带参考图，不支持时退回纯文字并打印说明。
- 文件：`tools/draw.mjs`、`tests/draw.test.mjs`、`docs/draw.md`。
- 验收：假接口测到两种请求的形状和退路；`doctor` 显示参考图张数；真画一张要用户给方舟 key。

**L. `feat/clips` 动画素材链**（参考 dsh-pet 的 `prompts/`、`scripts/` 和 MAKE-YOUR-OWN-PET.md，MIT）
- 房间过渡片：每对 A → B 导出首帧 / 尾帧静态图和一份提示词（第一段是"收到消息 → 手机亮 → 拿起看 → 决定去电脑还是直接回 → 放下手机"）；拿到 AI 视频后一条命令裁切归一、核对首尾帧和静态图对不对得上、编码成 1536×1024 无音轨 VP9 WebM、登记进 `scene2.json` 的 `transitions[]`（播放层 #16 已有）。
- 紧凑挂件动起来：绿幕 10 秒动作提示词（首尾帧标准站姿、循环段首尾帧相同、睡觉拆入睡 / 循环 / 醒来三段）→ 抠像 → VP9-alpha WebM；渲染层按状态有动画就播、没有就用 sprite，reduced-motion 也用 sprite。
- 不生成真视频（用户还没选视频模型），用 ffmpeg 合成的假片子测通。
- 文件：`tools/clips/`、`docs/clips.md`、`apps/widget/{renderer.js,index.html,fish.css,lib/sprites.mjs}`、`apps/widget/scripts/dist.mjs`（新素材目录要打进 .app 的话）、对应测试。不碰 `main.mjs` 和 `room/`。

**M. `feat/fish-tools` 鱼的两个新工具：口味自调 + 翻旧账**
- 口味自调（借 [nullifyi/dsh-bili-pod](https://github.com/nullifyi/dsh-bili-pod) 的机制，MIT）：`tools/taste.mjs`，她自己改 `bili-whale.config.json` 的 `preferences.like`（前 6 个当搜索词），每天最多 3 处、必须写理由、改前备份、留日志、能撤销。这是"不碰鱼的配置"这条规矩唯一的例外，只许动这一个字段，ARCHITECTURE.md 安全边界里写明。
- 翻旧账（借 [chenkezhen480/dsh-world](https://github.com/chenkezhen480/dsh-world) 的 memory_find / memory_read 思路，MIT）：`tools/recall.mjs`，在聊天原文、两本日记、notebooks 里按原话找，一次 8 条、每条约 200 字，能翻页、能读上下文。只读。
- 文件：`tools/{taste,recall}.mjs`、`docs/persona-{taste,recall}.md`、`windows/install.mjs`、`docs/windows-install.md`、`docs/ARCHITECTURE.md`、对应测试。不碰 `docs/persona-chat-widget.md`（#22 在改）。

**N. `docs/dsh-022` 升不升 DSH 0.2.2 的调研**（只读，出一份报告）
- 0.2.2-rc.1 有插件热更新（失败回滚）和实验性 `subagent_oar`（把任务交给本机 Claude CLI）。查 0.2.1-rc.3 → 0.2.2 对插件接口的改动（Cordis 核心升到 4.0.0-rc.11），逐个判断我们的桥、dsh-remote-url、bili-whale 0.4.6、dsh-video-storyboard 0.6.8 会不会坏；热更新管不管我们这种 `file:` 装法；claude-task 的 research 换 `subagent_oar` 值不值。
- 文件：`docs/dsh-0.2.2.md`。不动 Windows、不启动 Mac 上的 DSH。

**O. 养成（等 J 合并或叠在 J 的分支上再开）**（参考 [vlln/whale-girl](https://github.com/vlln/whale-girl) 的 `docs/state-machine.md` 和资历等级，MIT）
- 桥从她的真实生活算成长：来了几天、看了几条、分享几次、写了几篇日记、回了老大几句、画了几张、装了几个 skill → 资历等级、称号、最近的回忆；房间悬停看状态条，升级、得称号时开心冒气泡。和 STATUS 里"QQ 宠物四维养成"那条是同一件事。

### 阶段 8：她的人生更稳 + 第二个入口（2026-11-09 用户选的；生态调研见 [docs/community-2026-11-09.md](docs/community-2026-11-09.md)）
11-09 再扫一遍 GitHub 上的养鱼 / 桌宠生态（二十来个仓库，上游 bili-whale 10-25 后没动、改版在动；dsh-pet 每天发版、它的素材规格成了事实标准；桌宠开始用 ACP 接 CLI agent；dsh-fish-memory 成了主流记忆插件；生态默认目标 DSH 0.2.2）。列了四条备选线：A 动画做完整、B 她的人生更稳、C 第二个入口、D 和 Claude 的接口。用户先选 B 里的备份包和 C 的手机页，派云端各自开分支、开 PR；动画（A）另开会话改，改之前先把现状审一遍（[docs/animation-review-2026-11-09.md](docs/animation-review-2026-11-09.md)），等用户看完提意见再定方向。
规矩同阶段 7：各自分支、各自 PR、带测试和文档；MIT 的改写注明出处、许可证不明的只学做法；PR 只开不合（用户合）；没合的不往 Windows 上装；PLAN / STATUS 只由编排会话改。

**P. `feat/backup` 备份包**（云会话；参考 [juicy-kinoko/dayufish](https://github.com/juicy-kinoko/dayufish) 可携带记忆包的思路、[HaireXe-d/HaireXe-dsh-bili-whale](https://github.com/HaireXe-d/HaireXe-dsh-bili-whale)（MIT）的「白名单拷贝、恢复不覆盖」，都只学做法）
- `tools/backup.mjs`：把 `~/.bili-ai`（persona、小本本、账本）、`~/.dsh`（两本日记、日志、作息、脱敏过的配置、debrief 文字）、`~/.desk-fish`（养成、方案、口味日志）按白名单打成一个 zip（自己写 zip，零依赖）；`credentials.json`、`*.key`、`*.env`、名字像凭据的一律排除，配置 JSON 里 cookie / token 类字段脱敏，排除和脱敏都记进 manifest。`pack`（默认 `$DESK_FISH_HOME/backups/啾啾-日期.zip`，留最近 14 份）/ `list` / `verify` / `restore`（默认演练，`--go` 只写不存在的、永远不覆盖）/ `send`（Taildrop 到 Mac）/ `schedule`（Windows 计划任务，默认只打印）/ `doctor`。
- 接 `windows/install.mjs` 的 TOOLS、`docs/backup.md`、README 表、ARCHITECTURE 第 5 节。
- 验收：`npm test` 全绿（含中文文件名往返、zip 里 grep 不到秘密、verify 能查出篡改、restore 不覆盖）；合并后编排会话装到 Windows 跑 `doctor`、`pack`，Taildrop 一份到 Mac。

**Q. `feat/phone` 手机页**（云会话；参考 [regrevia/pocket-harness](https://github.com/regrevia/pocket-harness) 只学做法，不做 APK）
- 桥的 Host 校验从「只回环」放宽到自己的 tailnet（100.64.0.0/10、fd7a:115c:a1e0::/48、`*.ts.net`、本机名），仍挡 DNS rebinding，真防线还是 key。
- `GET /desk-fish/phone` 及静态文件不查 key（页面没秘密）、逐个 exact 注册；API 路由照旧查 key。页面零依赖：key 从 `#k=` 进 localStorage、她的图（取图规则和挂件一致，`lib/phone-view.js` 纯函数）、一句她在干嘛、作息天气、养成一行、最近 8 次来回、发话；轮询 status 15 秒 / chat 30 秒 / life、growth 60 秒，页面不可见时停。底部输入区给以后的录音键留位置。
- `mac/phone-link.mjs` 打印带 key 的链接（提醒别发聊天软件）；`windows/dsh-desk-fish-bridge/scripts/phone-dev.mjs` 本地假数据预览。
- 验收：`npm test` 全绿（isTrustedHost 表、静态路由、API 在 tailnet Host 下带 key 200）；编排会话在 Mac 浏览器里用 phone-dev 过目；合并后装桥、`reload-bridge.mjs`、手机经 Tailscale 打开。

**R. 挂件让位**（本会话，[#38](https://github.com/XSGZLS711/desk-fish/pull/38)）：房间显示出来挂件藏起来，关掉房间再出来；托盘手动显示过就不再替用户做主。合并后 `bash mac/install-widget.sh` 重装。

**S. 动画重做**（另开会话；计划在 [docs/animation-plan.md](docs/animation-plan.md)，用户 11-09 对 [animation-review](docs/animation-review-2026-11-09.md) 的意见：① 常驻微动——同意；② **不要任何枢纽**，任意两处直达各生成一段；③ 互动片 / 自由活动绿幕片分开——有道理、放后面；④ 挂件和房间形象有点差异挺好、不统一）
- 五批：直达过渡片 8 段（240 积分，现有 250 够）→ 直达片 14 段（420）→ 常驻微动循环 7 段 + 房间页 ambient 循环代码（210）→ 挂件 watch / write / sleep-in / sleep-out / 重做 idle-look、sleep（180）→ 自由活动绿幕片 4 段 + 代码（120）。合计 39 段约 1170 积分，第二批起要补积分（会员月补 725、积分包、或切火山方舟 API）。
- 每批：`kfclip.py` 备首尾帧 → 预览图 + 提示词 + 积分给用户看 → 点头再生成 → `kf-import` → 浏览器 + Electron 过目 → PR 等用户合。挑图数手。
- 顺手不花积分的：走动片导入丢掉离她太远的碎片、收暗边；熄灯时台灯和屏幕也灭；躺下一半来消息等片播完再切。

长期（用户 11-09 定）：越来越仿真的电子宠物——跟她打视频 / 语音电话、给她发语音她回语音、房间里的生活不止预设几个动作。一步步来；手机页是以后语音 / 视频的入口。

## 约定

- 分支 `feat/<部件>`、`chore/<事>`；PR 到 main；CI 绿了由编排会话合并（squash）。
- 不提交任何 token、cookie、密钥；`~/.desk-fish/bridge.key` 这类东西只在本机生成。
- Node 用 ESM、尽量零依赖（Electron 除外）；错误信息用中文，给人看的输出要短。
- 每个部件 PR 必须带 `docs/<部件>.md`：怎么跑、怎么测、依赖什么。
- 不碰 BabelDOC 仓库、不碰 Windows 上鱼的配置（bili-whale.config.json、persona.md 只追加）。
