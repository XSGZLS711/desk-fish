# 桌面挂件（apps/widget）

啾啾在 Mac 桌面上的脸：一个透明、无边框、置顶的 250×310 小窗口，画着以人类少女为主体的 Q 版鲸鱼娘。
肤色脸庞、蓝色头发、独立躯干、双手、裙装和双腿构成完整人形，穿女仆裙和白围裙；鲸鱼元素只点缀在鲸尾发饰、鳍形侧发和淡蓝脸颊。全部使用 Inline SVG（内联矢量图）和 CSS animation（样式动画），没有外部图片。
它每 20 秒向桥插件要一次状态，换表情、弹气泡；把 PDF 拖到她身上就调 `packages/pdf-translate` 翻译。

![各状态静态预览](img/widget-states.png)

当前拼图为静态 SVG 预览，不是 Electron 截图。此次受限环境中 Electron 在启动前收到 `SIGABRT`，真实动画与桌面集成仍需在可启动 Electron 的环境中验收。

## 安装

```bash
cd apps/widget
npm install          # 只装 Electron 33（约 100MB），apps/widget/node_modules 已被 .gitignore 忽略
```

桥插件的钥匙放在 `~/.desk-fish/bridge.key`（和 Windows 上同一个值，手抄过来，不进仓库）。没有这个文件时请求不带
`X-Desk-Fish-Key`，桥插件会拒绝，挂件显示 `offline`。

## 运行

| 命令 | 作用 |
|---|---|
| `npm start` | 正常启动。Dock 里没有图标，只在菜单栏有一个小鲸鱼托盘图标 |
| `npm run smoke` | 冒烟：渲染层画好少女并发 `fish:ready` 就打印 `smoke ok` 退出 0；10 秒没来打印 `smoke timeout` 退出 1 |
| `npx electron . --state=sleep` | 启动后锁定某个状态（调试/截图用；托盘 → 调试 → 恢复自动 可以解锁） |
| `npx electron . --translate=/path/a.pdf` | 启动后直接翻这个文件，和拖进来一样 |
| `npx electron . --skip-translation` | 翻译时传 `skipTranslation: true`（离线演练；也可以设 `DESK_FISH_SKIP_TRANSLATION=1`，或在托盘调试菜单里勾） |
| `npx electron . --capture=/tmp/shots` | 用 `capturePage` 把每个状态截成 PNG 后退出（不需要系统的屏幕录制权限）；当前文档拼图的静态来源见图下注记 |

只允许一只啾啾：第二次 `npm start` 会让已经在跑的那只冒一句"我已经在桌上啦"然后自己退出（`--smoke` / `--capture` 不受限）。

### 交互

- **点鱼**（按下到松开位移 < 4px）：用默认浏览器打开 `http://127.0.0.1:57544/`（DSH 网页）。
- **拖鱼**：按住鱼拖动就挪窗口；鱼周围的空白处是原生拖动区域，也能拖。位置记在 `~/.desk-fish/widget.json`，换了显示器找不到位置就回到右下角。
- **右键鱼 / 点菜单栏图标**：状态行、显示/隐藏、打开 DSH、翻译 PDF…（文件选择框）、立即刷新状态、调试（切到每个状态、发测试气泡、离线翻译开关、开发者工具）、退出。
- **拖 PDF 到鱼身上**：鱼发光表示接住了；松手开始翻译，状态切到 `translate`（坐在小桌板前写译稿），完成后站起递出文件、气泡"翻好了"，并在 Finder 里选中结果；失败时气泡显示错误。
  `packages/pdf-translate` 还没合并（`import` 失败或没导出 `translatePdf`）时用内置假实现：3 秒模拟写字后返回原文件，气泡"翻译模块还没接上"，不打开 Finder。
- **点气泡**：立刻收起。

## 翻译动画

- `translate`：收起站姿腿，显示坐姿腿、小桌板、纸张、笔和纸叠。右手与笔做轻微往返动作，纸上三行笔迹依次出现，再开始下一张。
- 翻译期间完全没有 Progress bar（进度条）、百分比或进度数字。`renderer.js` 不订阅 `fish:progress`；原有 `onProgress` 方法保留，兼容原来的 IPC contract（进程间通信约定）。主进程把阶段变化单独变成仅含 `stage` 的 `fish:writing-phase`，只用于换纸动作。
- 真正成功后，主进程先切换 `happy`，再通过新增的 `fish:translate-done` 触发起身和向右递文件动作，同时发送"翻好了"气泡。伸手后停留约 1.7 秒，整个动作 2.6 秒后回到 `idle`，下一次轮询恢复桥插件状态。文件使用 SVG 纸张与勾号，不展示进度。
- 失败或加载到假翻译实现时，不播放成功递文件。翻译中开始新任务仍会提示等待；递文件期间接到新任务会取消旧动作和旧状态计时器。
- `wait` 可以叠在睡眠、写字、递文件等状态之上。系统启用 Reduced motion（减少动态效果）时保留静态姿势，停用循环运动。
- `--capture` 保留全部七种状态，另截图 `idle-bubble`、`translate-writing`、`translate-done` 和 `sleep-wait`。它使用真正的 Electron `capturePage`，可在本机重新生成截图；当前文档拼图标明了静态预览来源。

### 验证

在仓库根目录运行 `node --test apps/widget/test/animation.test.mjs tests/widget-state.test.mjs`：14 项通过。新增测试使用 Test double（测试替身）验证主进程到渲染层的写字阶段、完成气泡、递文件停留、回到待机、新任务取消旧计时器、失败不递文件和新增事件的取消订阅。它们不验证真实 Electron 渲染。

此次在 `apps/widget` 实际尝试了以下三条命令，均因 Electron 启动前 `SIGABRT` 而退出，未得到 `smoke ok`、真正截图或真实翻译完成日志：

```bash
npm run smoke
npx electron . --capture=/tmp/whale-shots
npx electron . --translate=/Users/lucian/Projects/Large_Projects/desk-fish/tests/fixtures/sample-en.pdf --skip-translation
```

## 状态表

桥插件 `GET /desk-fish/status` 的响应经 `apps/widget/lib/state.mjs` 的 `mapStatus(json, prevNote)` 变成 `{ state, badge, bubble }`：

| 条件 | 挂件状态 | 样子 |
|---|---|---|
| 拿不到（连不上、超时 5 秒、非 2xx、不是 JSON）、`ok !== true`、没有 `fish` 对象 | `offline` | 整体变灰、闭眼、左上角断线插头 |
| `fish.state === 'sleep'` | `sleep` | 闭眼、慢呼吸、zzz 往上飘 |
| `fish.state` 是 `watching` 或 `busy` | `watch` | 抱着小屏幕、眼睛往下看、屏幕闪 |
| `fish.state === 'awake'`（以及不认识的状态） | `idle` | 轻微呼吸、定时眨眼、鲸尾发饰轻摆 |
| `plans` 里有 `status: 'pending'` | 叠加 `wait` | 头顶红色"!"角标一跳一跳 |
| `fish.lastLog.note` 和上次弹过的不同（首尾空白不算） | 弹气泡 | 少女上方的白色气泡，6 秒后淡出 |
| 主进程：翻译中 | `translate` | 坐着在桌板上的纸张写字，笔和手往返移动，逐行出现文字，旁边放一叠纸 |
| 调试菜单切到开心 | `happy` | 眯眼笑、小幅跃动、挥手、小星星 |
| 主进程：翻译成功 | `happy` + 临时递文件姿势 | 起身、向窗口外侧递文件、气泡"翻好了"；2.6 秒后回到 `idle`，下一次轮询恢复 DSH 状态 |

优先级：调试菜单锁定的状态 > 主进程临时状态（translate / happy / 短暂 idle）> 轮询结果。`offline` 的原因（例如 `HTTP 404（桥插件没装？）`、
`连不上 127.0.0.1:57544（转发没开？）`）显示在托盘状态行和悬停提示里；睡觉时还会显示 `night.nextWakeText`。
排查 offline 的顺序见 [ARCHITECTURE.md](ARCHITECTURE.md) 的"转发断了"一节。

## IPC 通道

渲染层只能通过 `preload.cjs` 暴露的 `window.fish` 和主进程说话（`contextIsolation: true`、`nodeIntegration: false`）。

| 通道 | 方向 | 载荷 | `window.fish` 方法 | 说明 |
|---|---|---|---|---|
| `fish:state` | 主 → 渲染 | `{ state, badge }` | `onState(cb)` | `state` ∈ idle/sleep/watch/translate/wait/happy/offline；`badge` 为 true 时叠加 wait |
| `fish:progress` | 主 → 渲染 | `{ stage, percent, message }` 或 `null` | `onProgress(cb)` | 保留兼容通道，角色渲染层不订阅、不展示数字或进度 |
| `fish:writing-phase` | 主 → 渲染 | `{ stage }` | `onWritingPhase(cb)` | 只在阶段名改变时轻轻换纸；不传百分比或进度文案 |
| `fish:translate-done` | 主 → 渲染 | — | `onTranslateDone(cb)` | 成功后触发起身递文件，持续约 2.6 秒 |
| `fish:bubble` | 主 → 渲染 | `{ text, ms }` | `onBubble(cb)` | 渲染层 `showBubble(text, ms)` |
| `fish:open-dsh` | 渲染 → 主 | — | `openDsh()` | `shell.openExternal('http://127.0.0.1:57544/')` |
| `fish:drop-pdf` | 渲染 → 主 | 文件绝对路径 | `dropPdf(path)` | 路径来自 `pathForFile(file)`（`webUtils.getPathForFile`） |
| `fish:set-state` | 渲染 → 主 | 状态名或 `null` | `setState(s)` | 调试锁定；`null` 恢复自动 |
| `fish:ready` | 渲染 → 主 | `{ hasFish }` | `ready(info)` | DOMContentLoaded 后发；主进程推一次状态并开始轮询；smoke 靠它 |
| `fish:menu` | 渲染 → 主 | — | `showMenu()` | 右键弹出和托盘一样的菜单 |
| `fish:drag-start` / `fish:drag-move` / `fish:drag-end` | 渲染 → 主 | — | `dragStart()` / `dragMove()` / `dragEnd()` | 鱼身上手动拖窗口：主进程按光标位移挪窗口，结束时记位置 |

开发者工具（托盘 → 调试 → 打开开发者工具）里可以直接调 `showBubble('…')`、`hideBubble()`、`setFishState('sleep')`。
直接用浏览器打开 `index.html?state=watch&badge=1&bubble=你好` 也能预览样子（没有 `window.fish` 时用空实现）。加 `?state=happy&done=1&bubble=翻好了` 可预览递文件。

## 文件

| 文件 | 作用 |
|---|---|
| `main.mjs` | 主进程：窗口、托盘、轮询、翻译、IPC、smoke/capture |
| `preload.cjs` | `window.fish` 桥 |
| `index.html` / `fish.css` / `renderer.js` | 内嵌 SVG 的少女、各状态 CSS 动画、写字/递文件、气泡、点击/拖动/放文件 |
| `lib/state.mjs` | `mapStatus` 纯函数（测试：`tests/widget-state.test.mjs`） |
| `test/animation.test.mjs` | 动画事件与计时器的自动化测试（无需 Electron 运行环境） |
| `lib/tray-icon.mjs` | 代码画的 16pt 托盘模板图标（BGRA 像素） |
| `lib/translator-path.mjs` | 翻译模块路径解析纯函数：打包后优先 `vendor/pdf-translate/`，仓库里回退到 `../../packages/pdf-translate/`（测试：`test/translator-path.test.mjs`） |
| `scripts/dist.mjs` | 打包脚本：复制翻译模块进 `vendor/`，调 `@electron/packager` 打出 `dist/啾啾-darwin-<arch>/啾啾.app` |

## 打包与登录自启

挂件可以打成独立的 macOS `.app`（不签名、不做 dmg），装进 `~/Applications/`，由 launchd 登录自启。不装包时在仓库里 `npm start` 的玩法不变。

### 打包

```bash
cd apps/widget
npm install                     # Electron 33 + @electron/packager（都是 devDependency，CI 不装）
npm run dist                    # 当前机器的架构；Apple Silicon 就是 arm64
npm run dist -- --arch=x64      # 或 --arch=arm64
open "dist/啾啾-darwin-arm64/啾啾.app"   # 试跑：菜单栏出现小鲸鱼托盘图标、桌面出现啾啾，Dock 里没有图标
```

`scripts/dist.mjs` 做两件事：

1. 把 `packages/pdf-translate/`（`index.mjs`、`translate.mjs`、`babeldoc_events.py`）复制到 `apps/widget/vendor/pdf-translate/`（已 `.gitignore`）。
   `main.mjs` 用 `lib/translator-path.mjs` 找翻译模块：`vendor/pdf-translate/index.mjs` 存在就用它（打包后），否则回退到 `../../packages/pdf-translate/index.mjs`（仓库里跑）。
2. 调 `@electron/packager` 打到 `dist/啾啾-darwin-<arch>/啾啾.app`：`name` 啾啾、`appBundleId` `com.lucian.desk-fish.widget`、`asar: false`（翻译模块要 spawn 包里的 `babeldoc_events.py`，文件得真实存在）、
   `Info.plist` 加 `LSUIElement=true`（没有 Dock 图标）；`test/`、`scripts/`、`dist/`、`node_modules/`、`*.md`、`package-lock.json` 不进包。

包里的布局：

| 包内路径 | 内容 |
|---|---|
| `啾啾.app/Contents/MacOS/啾啾` | 可执行文件（launchd 指向这里） |
| `啾啾.app/Contents/Resources/app/` | `main.mjs`、`preload.cjs`、`index.html`、`fish.css`、`renderer.js`、`lib/`、`assets/` |
| `啾啾.app/Contents/Resources/app/vendor/pdf-translate/` | 翻译模块副本 |

**BabelDOC 不进包**：翻译模块仍然是到本机 `~/Projects/Large_Projects/BabelDOC` 仓库里 `uv run babeldoc`（见 [pdf-translate.md](pdf-translate.md)），
`BABELDOC_DIR` / `UV_BIN` 环境变量照旧。launchd 的 plist 给的 `PATH` 含 `/opt/homebrew/bin`，所以 `uv` 要能在那里找到。

### 装成登录自启

```bash
bash mac/install-widget.sh            # 打包 + 安装 + 拉起
bash mac/install-widget.sh --no-dist  # 跳过打包，用 dist/ 里已有的 .app
launchctl list | grep desk-fish       # 应看到 com.lucian.desk-fish.widget.app（和转发 com.lucian.desk-fish.dsh-tunnel）
tail -f ~/.desk-fish/logs/widget.log
```

脚本做的事（可重复运行，每次整个替换）：

| 步骤 | 结果 |
|---|---|
| `npm run dist`（没装依赖会先 `npm install`） | `apps/widget/dist/啾啾-darwin-<arch>/啾啾.app` |
| 停掉旧的仓库模式服务 `com.lucian.desk-fish.widget`（在跑的话） | 它的 plist 改名为 `~/Library/LaunchAgents/com.lucian.desk-fish.widget.plist.disabled`，不再开机启动 |
| 停掉在跑的 `com.lucian.desk-fish.widget.app` 和手动打开的啾啾 | 替换 .app 前先退出 |
| `ditto` 复制 .app | `~/Applications/啾啾.app` |
| 复制 `mac/launchd/com.lucian.desk-fish.widget.app.plist`（`/Users/lucian` 换成当前 `$HOME`） | `~/Library/LaunchAgents/com.lucian.desk-fish.widget.app.plist`：RunAtLoad、KeepAlive（SuccessfulExit=false，自己点"退出"不会被拉起来；崩了会），日志 `~/.desk-fish/logs/widget.log` |
| `launchctl bootstrap gui/$UID …` | 立刻启动，以后登录自动启动 |

卸载：

```bash
bash mac/uninstall-widget.sh   # bootout、删 plist、删 ~/Applications/啾啾.app；不动 ~/.desk-fish/ 和仓库里的 dist/
```

要回到仓库模式（直接跑 `node_modules` 里的 Electron）：卸载后把 `.plist.disabled` 改回 `.plist` 再 `launchctl bootstrap`，卸载脚本会打印这条命令。

### 已知问题

- **没有签名、没有公证**。自己在本机打的包直接 `open` 没问题；如果 .app 是从别处拷来的（带 `com.apple.quarantine` 属性），第一次打开会被 Gatekeeper 拦：右键 → 打开，或者 `xattr -dr com.apple.quarantine ~/Applications/啾啾.app`（安装脚本已经顺手做了）。
- **图标是 Electron 默认的**：仓库里没有 `.icns`（`assets/sprites*/` 是 PNG）。想要自定义图标，把 `apps/widget/assets/icon.icns` 放进去再 `npm run dist` 就会被用上（从 PNG 做 icns：`iconutil -c icns <name>.iconset`）。
- **云端（Linux）能跨平台打出 darwin 包但跑不了**，托盘、窗口、launchd 的真实验证要在 Mac 上做。
- 升级 = 重新 `bash mac/install-widget.sh`（窗口位置、钥匙都在 `~/.desk-fish/`，不受影响）。

## 已知限制

- **只在 macOS 上试过**。托盘图标是模板图（跟着菜单栏深浅色走），别的平台没验证。
- **系统截屏要权限**：没给终端"屏幕录制"权限时 `screencapture` 只得到黑图，看样子请用 `--capture`。
- **窗口的透明空白处也会挡住下面的点击**（250×310 的整个矩形都属于挂件）；没做 `setIgnoreMouseEvents` 点击穿透。
- **PDF 请丢在鱼身上**：鱼周围的空白处是原生拖动区域（`-webkit-app-region: drag`），那里放下文件不保证能收到 drop 事件。
- 一次只翻一份；翻译中再拖会提示"上一份还没写完"。翻译过程不能取消（取决于 `translatePdf` 有没有提供取消）。
- 第一次轮询成功时会把桥插件最近一条 note 弹一次（`prevNote` 只存在内存里，重启挂件会再弹一次）。
- 轮询只读 `/desk-fish/status`；`/desk-fish/say`（从桌面给鱼说话）还没接。
- **.app 没有签名、没有自定义图标**：见下面「打包与登录自启」的已知问题。
