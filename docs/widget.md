# 桌面挂件（apps/widget）

啾啾在 Mac 桌面上的脸：一个透明、无边框、置顶的 220×260 小窗口，画着 Q 版蓝色小鲸鱼娘（女仆头饰 + 白围裙）。
它每 20 秒向桥插件要一次状态，换表情、弹气泡；把 PDF 拖到她身上就调 `packages/pdf-translate` 翻译。

![各状态截图](img/widget-states.png)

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
| `npm run smoke` | 冒烟：渲染层画好鱼并发 `fish:ready` 就打印 `smoke ok` 退出 0；10 秒没来打印 `smoke timeout` 退出 1 |
| `npx electron . --state=sleep` | 启动后锁定某个状态（调试/截图用；托盘 → 调试 → 恢复自动 可以解锁） |
| `npx electron . --translate=/path/a.pdf` | 启动后直接翻这个文件，和拖进来一样 |
| `npx electron . --skip-translation` | 翻译时传 `skipTranslation: true`（离线演练；也可以设 `DESK_FISH_SKIP_TRANSLATION=1`，或在托盘调试菜单里勾） |
| `npx electron . --capture=/tmp/shots` | 用 `capturePage` 把每个状态截成 PNG 后退出（不需要系统的屏幕录制权限）。上面那张图就是这么来的 |

只允许一只啾啾：第二次 `npm start` 会让已经在跑的那只冒一句"我已经在桌上啦"然后自己退出（`--smoke` / `--capture` 不受限）。

### 交互

- **点鱼**（按下到松开位移 < 4px）：用默认浏览器打开 `http://127.0.0.1:57544/`（DSH 网页）。
- **拖鱼**：按住鱼拖动就挪窗口；鱼周围的空白处是原生拖动区域，也能拖。位置记在 `~/.desk-fish/widget.json`，换了显示器找不到位置就回到右下角。
- **右键鱼 / 点菜单栏图标**：状态行、显示/隐藏、打开 DSH、翻译 PDF…（文件选择框）、立即刷新状态、调试（切到每个状态、发测试气泡、离线翻译开关、开发者工具）、退出。
- **拖 PDF 到鱼身上**：鱼发光表示接住了；松手开始翻译，状态切到 `translate`（嚼纸 + 进度条），完成后气泡"翻好了"并在 Finder 里选中结果；失败时气泡显示错误。
  `packages/pdf-translate` 还没合并（`import` 失败或没导出 `translatePdf`）时用内置假实现：3 秒假进度后返回原文件，气泡"翻译模块还没接上"，不打开 Finder。
- **点气泡**：立刻收起。

## 状态表

桥插件 `GET /desk-fish/status` 的响应经 `apps/widget/lib/state.mjs` 的 `mapStatus(json, prevNote)` 变成 `{ state, badge, bubble }`：

| 条件 | 挂件状态 | 样子 |
|---|---|---|
| 拿不到（连不上、超时 5 秒、非 2xx、不是 JSON）、`ok !== true`、没有 `fish` 对象 | `offline` | 整体变灰、闭眼、左上角断线插头 |
| `fish.state === 'sleep'` | `sleep` | 闭眼、慢呼吸、zzz 往上飘 |
| `fish.state` 是 `watching` 或 `busy` | `watch` | 抱着小屏幕、眼睛往下看、屏幕闪 |
| `fish.state === 'awake'`（以及不认识的状态） | `idle` | 呼吸起伏、定时眨眼、尾巴轻摆 |
| `plans` 里有 `status: 'pending'` | 叠加 `wait` | 头顶红色"!"角标一跳一跳 |
| `fish.lastLog.note` 和上次弹过的不同（首尾空白不算） | 弹气泡 | 鱼上方的白色气泡，6 秒后淡出 |
| 主进程：翻译中 | `translate` | 嘴里嚼着一张 PDF、腮帮子鼓、底部进度条 |
| 主进程：翻译完成后 4 秒 | `happy` | 眯眼笑、蹦、尾巴猛摇、小星星 |

优先级：调试菜单锁定的状态 > 主进程临时状态（translate / happy）> 轮询结果。`offline` 的原因（例如 `HTTP 404（桥插件没装？）`、
`连不上 127.0.0.1:57544（转发没开？）`）显示在托盘状态行和悬停提示里；睡觉时还会显示 `night.nextWakeText`。
排查 offline 的顺序见 [ARCHITECTURE.md](ARCHITECTURE.md) 的"转发断了"一节。

## IPC 通道

渲染层只能通过 `preload.cjs` 暴露的 `window.fish` 和主进程说话（`contextIsolation: true`、`nodeIntegration: false`）。

| 通道 | 方向 | 载荷 | `window.fish` 方法 | 说明 |
|---|---|---|---|---|
| `fish:state` | 主 → 渲染 | `{ state, badge }` | `onState(cb)` | `state` ∈ idle/sleep/watch/translate/wait/happy/offline；`badge` 为 true 时叠加 wait |
| `fish:progress` | 主 → 渲染 | `{ stage, percent, message }` 或 `null` | `onProgress(cb)` | `percent` 为 0–100 或 null（不定进度）；`null` 表示结束 |
| `fish:bubble` | 主 → 渲染 | `{ text, ms }` | `onBubble(cb)` | 渲染层 `showBubble(text, ms)` |
| `fish:open-dsh` | 渲染 → 主 | — | `openDsh()` | `shell.openExternal('http://127.0.0.1:57544/')` |
| `fish:drop-pdf` | 渲染 → 主 | 文件绝对路径 | `dropPdf(path)` | 路径来自 `pathForFile(file)`（`webUtils.getPathForFile`） |
| `fish:set-state` | 渲染 → 主 | 状态名或 `null` | `setState(s)` | 调试锁定；`null` 恢复自动 |
| `fish:ready` | 渲染 → 主 | `{ hasFish }` | `ready(info)` | DOMContentLoaded 后发；主进程推一次状态并开始轮询；smoke 靠它 |
| `fish:menu` | 渲染 → 主 | — | `showMenu()` | 右键弹出和托盘一样的菜单 |
| `fish:drag-start` / `fish:drag-move` / `fish:drag-end` | 渲染 → 主 | — | `dragStart()` / `dragMove()` / `dragEnd()` | 鱼身上手动拖窗口：主进程按光标位移挪窗口，结束时记位置 |

开发者工具（托盘 → 调试 → 打开开发者工具）里可以直接调 `showBubble('…')`、`hideBubble()`、`setFishState('sleep')`。
直接用浏览器打开 `index.html?state=watch&badge=1&bubble=你好&percent=40` 也能预览样子（没有 `window.fish` 时用空实现）。

## 文件

| 文件 | 作用 |
|---|---|
| `main.mjs` | 主进程：窗口、托盘、轮询、翻译、IPC、smoke/capture |
| `preload.cjs` | `window.fish` 桥 |
| `index.html` / `fish.css` / `renderer.js` | 内嵌 SVG 的鱼、各状态 CSS 动画、气泡、进度条、点击/拖动/放文件 |
| `lib/state.mjs` | `mapStatus` 纯函数（测试：`tests/widget-state.test.mjs`） |
| `lib/tray-icon.mjs` | 代码画的 16pt 托盘模板图标（BGRA 像素） |

## 已知限制

- **只在 macOS 上试过**。托盘图标是模板图（跟着菜单栏深浅色走），别的平台没验证。
- **系统截屏要权限**：没给终端"屏幕录制"权限时 `screencapture` 只得到黑图，看样子请用 `--capture`。
- **窗口的透明空白处也会挡住下面的点击**（220×260 的整个矩形都属于挂件）；没做 `setIgnoreMouseEvents` 点击穿透。
- **PDF 请丢在鱼身上**：鱼周围的空白处是原生拖动区域（`-webkit-app-region: drag`），那里放下文件不保证能收到 drop 事件。
- **翻译模块按相对路径加载**（`../../packages/pdf-translate/index.mjs`），只适用于在仓库里跑；阶段 3 打包成 .app 时要改成打进包里或用绝对路径。
- 一次只翻一份；翻译中再拖会提示"上一份还没嚼完"。翻译过程不能取消（取决于 `translatePdf` 有没有提供取消）。
- 第一次轮询成功时会把桥插件最近一条 note 弹一次（`prevNote` 只存在内存里，重启挂件会再弹一次）。
- 轮询只读 `/desk-fish/status`；`/desk-fish/say`（从桌面给鱼说话）还没接。
- 还没打包、没做登录自启（阶段 3）。
