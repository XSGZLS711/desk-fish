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

## 约定

- 分支 `feat/<部件>`、`chore/<事>`；PR 到 main；CI 绿了由编排会话合并（squash）。
- 不提交任何 token、cookie、密钥；`~/.desk-fish/bridge.key` 这类东西只在本机生成。
- Node 用 ESM、尽量零依赖（Electron 除外）；错误信息用中文，给人看的输出要短。
- 每个部件 PR 必须带 `docs/<部件>.md`：怎么跑、怎么测、依赖什么。
- 不碰 BabelDOC 仓库、不碰 Windows 上鱼的配置（bili-whale.config.json、persona.md 只追加）。
