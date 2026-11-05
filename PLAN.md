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

### 阶段 5：壁纸房间（2026-11-05 晚用户追加，参考视频）
用户看到的效果：桌面壁纸就是一张夜晚蓝调、手绘插画风的房间（床、书桌、台灯、雨夜窗户），她小小地坐在壁纸的床上玩手机；给她发消息她就举起手机看、然后回复；也会走去书桌。

**G. `feat/wallpaper-room` 挂件壁纸房间模式（apps/widget）**
- 第三种模式 `mode: 'wallpaper'`（`~/.desk-fish/widget.json`）：窗口铺满主显示器整个 `bounds`、透明、无边框、置顶、所有桌面可见、不可拖；默认 `setIgnoreMouseEvents(true, { forward: true })` 点击穿透，指针落在人物、手机热区、输入框、气泡上才接鼠标。切回房间/紧凑模式恢复原来的窗口尺寸和位置。
- 坐标映射放 `lib/wallpaper.mjs` 纯函数：`mapAnchor` / `mapHotspot` 按 macOS「填充屏幕」（等比缩放覆盖、居中裁切）把 `assets/room/anchors.json` 的归一化坐标换成屏幕逻辑坐标；壁纸模式不画 `#room` SVG。
- 行为：idle 待机位是床（坐床玩手机），偶尔去 front / window / bookshelf；sleep → `sleep`；watch / translate → `desk`（背影）；收到消息走到 `phone` 拿手机，回复到了头顶气泡（跟着人物）；happy / 递文件原地换图。走路用 transform 过渡，每 100 逻辑像素约 300 ms、最长 2 秒，向左走翻转。
- 每个锚点用哪张图由 `anchors.json` 的 `sprite` 决定（`sprites-v2` → `sprites-room` → `sprites-room2` 依次找，找不到退 idle），代码不写死图名；状态图优先级和 `spriteFor` 一致。人物压暗调色 `brightness(.82) saturate(.9)` + `#1b3a6b` soft-light，数值是 CSS 变量。
- 手机热区 `hotspots.phone` 映射成透明按钮，点它弹输入框（贴在人物旁）。
- 托盘：模式单选多一项「壁纸房间」；「把房间设成壁纸」先复制到 `~/.desk-fish/wallpaper-night.png` 再 `osascript` 设，只在用户点菜单时设。
- `display-metrics-changed` 时重算窗口和锚点。
- `--capture` 多截 `wallpaper-idle` / `wallpaper-sleep` / `wallpaper-desk` / `wallpaper-phone` / `wallpaper-reply`（截图时把壁纸画成背景）；`--smoke --mode=wallpaper` 能过。
- 验收：`npm test`、`npm run check` 全绿（`test/wallpaper.test.mjs` 覆盖映射、回退、持久化；`animation.test.mjs` 替身适配）；Mac 上 `npm run smoke -- --mode=wallpaper` 打印 `smoke ok`；`npx electron . --capture=/tmp/shots --mode=wallpaper` 五张图里她坐在床上、躺在床上、背对书桌、站在手机旁、头顶气泡；托盘设壁纸后肉眼看她坐在壁纸的床上；穿透生效（点桌面图标正常）、点她开 DSH、点手机弹输入框、拖 PDF 或托盘翻译仍可用。
- 之后：无家具版姿势图（`assets/sprites-room2/`）生成后只改 `anchors.json` 的 `sprite`。

### 阶段 6：独立房间场景（2026-11-05 晚，看过壁纸模式后改）
壁纸模式换图 + 平移像贴纸，而且壁纸窗口永远置顶、家具没法遮挡她，融入感做不出来。改成：**房间 = 独立的分层动画场景**（单独窗口，也能在浏览器打开），**挂件 = 紧凑版的她**（状态、气泡、说话，点一下打开房间），两边共用状态。

**H. `feat/room-scene`（apps/widget/room/ + main.mjs）**
- 场景页纯网页零依赖：`index.html` + `room.css` + `room.js` + `lib/scene.mjs`（纯函数）。读 `assets/room/scene.json`（素材和几何数据已定在 8d5f5f0）。
- 渲染层次：背景图 → 人物（两张 `<img>` 交叉淡入淡出）→ 每个 occluder 一个 `clip-path` 的背景裁块（只对 `over` 命中的锚点显示）→ 环境效果（窗里下雨、台灯呼吸、杯子热气；sleep 暗蓝、offline 灰）→ 气泡。
- 走动沿 `walk.corridor` + `spurs`，`requestAnimationFrame` 匀速 180 px/s，高度随 `depth` 实时变，`walk-1..4` 循环、向左翻转；到坐姿锚点先播 `sit-1..4`，离开倒放；状态变化不打断只改目的地。
- 行为：待机 `bed`，每 2–5 分钟去 `front`/`window`/`bookshelf` 待 1–2 分钟；sleep → `sleep`；watch/translate → `desk`；消息 → `phone` 趴着看，回复头顶气泡 8 秒；happy/递文件原地换图。
- Electron：`openRoom()` 普通可缩放窗口（960×640，位置存 `widget.json.room`，关闭只隐藏），`send()` 同时推两个窗口；挂件默认紧凑，点她开房间，托盘「打开房间」/「打开 DSH」；`--room-demo`、`--capture` 多六张 `room-*`、`--smoke` 要 `room:ready` 的 `hasScene`。
- 验收：`npm test`、`npm run check` 全绿（`test/scene.test.mjs`）；Mac 上 `npm run smoke` 打印 `smoke ok`；`npx electron . --room-demo` 看她起身、沿走廊走到窗边再回床、趴床看手机、回复冒气泡；`--capture` 六张房间图里椅背挡住坐桌的她、被子盖住躺着的她；浏览器 `python3 -m http.server` 开 `room/index.html?demo=1` 同样效果。

**I. `feat/room2`：v2 组件化（apps/widget/room/）**——v1 的“画 + 遮挡多边形 + 贴纸人物”看着她和家具没有互动，改成同画风底图 + 空家具组件 + “家具 + 她”合成图（素材和 `assets/room2/scene2.json` 定稿在 4a01fb4，机位 E）。
- 房间页默认读 `scene2.json`；`?scene=v1` 切回旧版，`scene.mjs` 的校验/走廊/行为对两种文件都能用。
- 渲染：底图 → 物件（家具组件 + 她，底边中点定位，按底边 y 排 z-index，`flat` 的地毯垫底）→ 环境（窗外雨在家具后、台灯光晕在上）→ 气泡。每件家具两张 `<img>` 交替 0.4 秒交叉淡入淡出。
- 合成图：她到带 `composite` 的锚点 → 走到站位（支路末端）→ 播 `sit-1..4` → 家具淡入合成图、人物隐藏；离开先换回空家具、站位淡入站姿再走；床上三个姿势直接互换；happy/递文件站在家具旁换表情。熄灯时书桌组件压暗。
- 行为照 v1，出门目的地按场景锚点表（v2 多了 `rug`）。
- 验收：`npm test`、`npm run check` 全绿（v2 用例：scene2.json 校验、z 排序、合成图替换状态机、v1 仍通过）；`npm run smoke` 要房间页报 `scene: 'v2'`；`--capture` 七张 `widget-room-*.png` 对照 `docs/img/room2-preview.png`：坐床沿、睡被窝、趴床玩手机、坐桌前、坐地毯看书、走廊上走（近大远小）；`--room-demo` 换图时没有闪白、家具不跳位。截图拼在 `docs/img/room2-scene.png`。

## 约定

- 分支 `feat/<部件>`、`chore/<事>`；PR 到 main；CI 绿了由编排会话合并（squash）。
- 不提交任何 token、cookie、密钥；`~/.desk-fish/bridge.key` 这类东西只在本机生成。
- Node 用 ESM、尽量零依赖（Electron 除外）；错误信息用中文，给人看的输出要短。
- 每个部件 PR 必须带 `docs/<部件>.md`：怎么跑、怎么测、依赖什么。
- 不碰 BabelDOC 仓库、不碰 Windows 上鱼的配置（bili-whale.config.json、persona.md 只追加）。
