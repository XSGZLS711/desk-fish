# 桌面挂件（apps/widget）

啾啾在 Mac 桌面上的脸：一个透明、无边框、置顶的小窗口（房间模式 420×320 的小屋，紧凑模式 250×310 只有人物），画着以人类少女为主体的大头 Q 版鲸鱼娘女仆。
人物是 AI 生成的 8 张 PNG sprite（`apps/widget/assets/sprites-v2/`，透明底，约 330×410），按状态换图；房间、气泡、zzz、角标、断线插头这些叠加层仍是 Inline SVG（内联矢量图）和 CSS animation（样式动画）。
它每 5 秒向桥插件要一次状态，换表情、弹气泡；把 PDF 拖到她身上就调 `packages/pdf-translate` 翻译。

![房间模式各状态（SVG 人物时期的 Electron 截图）](img/widget-room.png)

上图是房间模式合并前用 `--capture` 截的，人物还是旧的内嵌 SVG；换成 sprite 后的截图待本地 Mac 重新生成（`npx electron . --capture=/tmp/shots`）。

## 形象（sprite）

人物是 `index.html` 里唯一的一张 `<img id="sprite">`，`renderer.js` 在状态、递文件、看手机、刚收到消息、走路这几个量变化时调 `refreshSprite()`，
按 `lib/sprites.mjs` 的纯函数 `spriteFor({ state, handoff, surprised, reading, walking })` 换 `src`（路径相对 `index.html`）。启动时预加载全部 8 张，切换不闪白。

| 情况 | 图 | 叠加的 CSS/SVG |
|---|---|---|
| `idle` | `idle.png` | 呼吸（底部为轴的小幅 `scaleY`） |
| `sleep` | `sleep.png` | 慢呼吸、zzz；房间里躺床靠旋转人物容器（`#whale-wrap`），锚点不动 |
| `watch` | `watch.png` | 呼吸 |
| `translate` | `write.png` | 换纸阶段（`fish:writing-phase`）轻轻顿一下；图里自带桌子，房间里写字时隐藏房间书桌 |
| 翻译完成递文件（`body.handoff`） | `done.png` | 从右侧轻轻滑进来、停住、2.3 秒后淡出 |
| `happy` | `happy.png` | 小幅跃动、小星星 |
| `offline` | `idle.png` | `#sprite.gray`（灰度 + 半透明）、断线插头 |
| `wait` | 底图照旧 | 头顶红色"!"角标 |
| 看手机（`body.reading`） | `phone.png` | 从右下拿起来的小位移 |
| 刚收到消息的第一秒（`fish:chat-incoming` 刚到、还在走向手机） | `surprised.png` | 轻轻一跳；`SURPRISED_MS = 1000`，略长于走路的 900 ms |
| 走路（`body.walking`） | `idle.png` | 上下起伏 |
| 房间小动作 browse / window / bed / stretch | `idle.png` | 只换位置；房间姿势图还没生成（`docs/img/sprite-sheet-room-poses.png` 是草稿），生成后在 `spriteFor` 里按 `action` 加分支 |

优先级：递文件 > 刚收到消息 > 看手机 > 走路 > 状态。

- **尺寸**：紧凑模式人物高约 250 px；房间模式 `#fish` 是 132×148.5 的占位（`lib/room.mjs` 的 `ANCHORS` 按它算），人物高约 150 px，贴底居中（`object-fit: contain`）。
- **换图**：直接覆盖 `assets/sprites-v2/<名字>.png`（保持透明底、人物贴底、比例接近 4:5）就行；改映射只动 `lib/sprites.mjs`，`test/sprites.test.mjs` 会检查每个状态都落到存在的文件。
  `assets/sprites/` 是头小一点的第一版，留作备选，没有接线。
- **去掉的动画**：眨眼、发饰摆动、手臂挥动、笔迹逐行出现这些只对 SVG 子元素有效的动画都没了；呼吸、走路起伏、递文件位移、看手机位移改成作用于整张图的 `transform`。
- **smoke**：`fish:ready` 要等 `idle.png` 解码完（或 3 秒超时）再发，`hasFish` 是 `naturalWidth > 0`，`hasRoom` 是 `#room-desk` 里有东西；`--smoke` 两者都要为真。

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
| `npm run smoke` | 冒烟：渲染层把人物 sprite 加载出来并发 `fish:ready` 就打印 `smoke ok` 退出 0；10 秒没来打印 `smoke timeout` 退出 1 |
| `npx electron . --state=sleep` | 启动后锁定某个状态（调试/截图用；托盘 → 调试 → 恢复自动 可以解锁） |
| `npx electron . --translate=/path/a.pdf` | 启动后直接翻这个文件，和拖进来一样 |
| `npx electron . --skip-translation` | 翻译时传 `skipTranslation: true`（离线演练；也可以设 `DESK_FISH_SKIP_TRANSLATION=1`，或在托盘调试菜单里勾） |
| `npx electron . --capture=/tmp/shots` | 用 `capturePage` 把每个状态截成 PNG 后退出（不需要系统的屏幕录制权限）；当前文档拼图的静态来源见图下注记 |

只允许一只啾啾：第二次 `npm start` 会让已经在跑的那只冒一句"我已经在桌上啦"然后自己退出（`--smoke` / `--capture` 不受限）。

### 交互

- **点鱼**（按下到松开位移 < 4px）：用默认浏览器打开 `http://127.0.0.1:57544/`（DSH 网页）。
- **拖鱼**：按住鱼拖动就挪窗口；鱼周围的空白处是原生拖动区域，也能拖。位置记在 `~/.desk-fish/widget.json`，换了显示器找不到位置就回到右下角。
- **右键鱼 / 点菜单栏图标**：状态行、显示/隐藏、打开 DSH、翻译 PDF…（文件选择框）、立即刷新状态、调试（切到每个状态、发测试气泡、离线翻译开关、开发者工具）、退出。
- **拖 PDF 到鱼身上**：鱼发光表示接住了；松手开始翻译，状态切到 `translate`（`write.png`，坐在小桌前写译稿），完成后换成 `done.png` 递出打勾的文件、气泡"翻好了"，并在 Finder 里选中结果；失败时气泡显示错误。
  `packages/pdf-translate` 还没合并（`import` 失败或没导出 `translatePdf`）时用内置假实现：3 秒模拟写字后返回原文件，气泡"翻译模块还没接上"，不打开 Finder。
- **点气泡**：立刻收起。

## 翻译动画

- `translate`：`write.png`（坐在自己的小桌前写字，桌上有纸叠）。房间模式下她走到书桌位，房间书桌暂时隐藏，免得和图里的桌子叠在一起。
- 翻译期间完全没有 Progress bar（进度条）、百分比或进度数字。`renderer.js` 不订阅 `fish:progress`；原有 `onProgress` 方法保留，兼容原来的 IPC contract（进程间通信约定）。主进程把阶段变化单独变成仅含 `stage` 的 `fish:writing-phase`，只用于换纸动作。
- 真正成功后，主进程先切换 `happy`，再通过 `fish:translate-done` 触发递文件：换成 `done.png`（举着打勾的译稿），从右侧轻轻滑进来停住，同时发送"翻好了"气泡。整个动作 2.6 秒后回到 `idle`，下一次轮询恢复桥插件状态。不展示进度。
- 失败或加载到假翻译实现时，不播放成功递文件。翻译中开始新任务仍会提示等待；递文件期间接到新任务会取消旧动作和旧状态计时器。
- `wait` 可以叠在睡眠、写字、递文件等状态之上。系统启用 Reduced motion（减少动态效果）时保留静态图，停用循环运动。
- `--capture` 保留全部七种状态，另截图 `idle-bubble`、`translate-writing`、`translate-done` 和 `sleep-wait`。它使用真正的 Electron `capturePage`，可在本机重新生成截图；当前文档拼图标明了静态预览来源。

### 验证

在仓库根目录运行 `npm test`（含 `apps/widget/test/*.test.mjs` 和 `tests/widget-state.test.mjs`）。`test/animation.test.mjs` 用 Test double（测试替身）跑真实的 `renderer.js` 和 `main.mjs`，验证写字阶段、完成气泡、递文件停留、回到待机、新任务取消旧计时器、失败不递文件、看手机/回话、模式切换，以及每种情况下 `<img id="sprite">` 的 `src`、offline 的灰度标记、`fish:ready` 等图加载完再发；`test/sprites.test.mjs` 检查映射本身。它们不验证真实 Electron 渲染，视觉效果要在 Mac 上用 `npm run smoke` 和 `--capture` 看。

sprite 接线是在没有 Electron 的云端做的，只过了 `npm test` 和 `npm run check`；换图后的样子要在 Mac 上跑这三条看：

```bash
npm run smoke
npx electron . --capture=/tmp/whale-shots
npx electron . --translate=../../tests/fixtures/sample-en.pdf --skip-translation
```

## 状态表

桥插件 `GET /desk-fish/status` 的响应经 `apps/widget/lib/state.mjs` 的 `mapStatus(json, prevNote)` 变成 `{ state, badge, bubble }`：

| 条件 | 挂件状态 | 样子 |
|---|---|---|
| 拿不到（连不上、超时 5 秒、非 2xx、不是 JSON）、`ok !== true`、没有 `fish` 对象 | `offline` | `idle.png` 变灰、左上角断线插头、房间变暗 |
| `fish.state === 'sleep'` | `sleep` | `sleep.png` 闭眼、慢呼吸、zzz 往上飘；房间里躺到床上盖被子 |
| `fish.state` 是 `watching` 或 `busy` | `watch` | `watch.png` 抱着平板，站在书桌位 |
| `fish.state === 'awake'`（以及不认识的状态） | `idle` | `idle.png` 轻微呼吸；房间里隔 20–60 秒随机走去书架/窗边/床边 |
| `plans` 里有 `status: 'pending'` | 叠加 `wait` | 头顶红色"!"角标一跳一跳 |
| `fish.lastLog.note` 和上次弹过的不同（首尾空白不算） | 弹气泡 | 少女上方的白色气泡，6 秒后淡出 |
| 主进程：翻译中 | `translate` | `write.png` 坐在小桌前写字，换纸阶段轻轻顿一下 |
| 调试菜单切到开心 | `happy` | `happy.png` 举手欢呼、小幅跃动、小星星 |
| 主进程：翻译成功 | `happy` + 临时递文件姿势 | `done.png` 举着打勾的译稿从右侧滑进来、气泡"翻好了"；2.6 秒后回到 `idle`，下一次轮询恢复 DSH 状态 |
| 桥插件 `chat.lastIncomingAt` 更新 / 本机发送成功 | 叠加看手机 | 第一秒 `surprised.png`，走到电话旁换 `phone.png`；回复到了弹气泡 8 秒，最多看 60 秒 |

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
| `fish:ready` | 渲染 → 主 | `{ hasFish, hasRoom }` | `ready(info)` | DOMContentLoaded 且 `idle.png` 解码完后发；主进程推一次状态并开始轮询；smoke 靠它 |
| `fish:menu` | 渲染 → 主 | — | `showMenu()` | 右键弹出和托盘一样的菜单 |
| `fish:drag-start` / `fish:drag-move` / `fish:drag-end` | 渲染 → 主 | — | `dragStart()` / `dragMove()` / `dragEnd()` | 鱼身上手动拖窗口：主进程按光标位移挪窗口，结束时记位置 |

开发者工具（托盘 → 调试 → 打开开发者工具）里可以直接调 `showBubble('…')`、`hideBubble()`、`setFishState('sleep')`。
直接用浏览器打开 `index.html?state=watch&badge=1&bubble=你好` 也能预览样子（没有 `window.fish` 时用空实现）。加 `?state=happy&done=1&bubble=翻好了` 可预览递文件。

## 文件

| 文件 | 作用 |
|---|---|
| `main.mjs` | 主进程：窗口、托盘、轮询、翻译、IPC、smoke/capture |
| `preload.cjs` | `window.fish` 桥 |
| `index.html` / `fish.css` / `renderer.js` | 房间 SVG、一张人物 sprite `<img>` 和叠加层、各状态 CSS 动画、换图/递文件/看手机、气泡、点击/拖动/放文件 |
| `assets/sprites-v2/*.png` | 人物的 8 张图（idle/sleep/watch/write/done/happy/phone/surprised）；`assets/sprites/` 是备选的小头版，未接线 |
| `lib/sprites.mjs` | 状态 → 图的纯函数映射（测试：`test/sprites.test.mjs`） |
| `lib/room.mjs` | 房间锚点、随机小动作、看手机/回话的时间判断（测试：`test/room.test.mjs`） |
| `lib/state.mjs` | `mapStatus` 纯函数（测试：`tests/widget-state.test.mjs`） |
| `test/animation.test.mjs` | 动画事件、计时器与换图的自动化测试（无需 Electron 运行环境） |
| `lib/tray-icon.mjs` | 代码画的 16pt 托盘模板图标（BGRA 像素） |

## 已知限制

- **只在 macOS 上试过**。托盘图标是模板图（跟着菜单栏深浅色走），别的平台没验证。
- **系统截屏要权限**：没给终端"屏幕录制"权限时 `screencapture` 只得到黑图，看样子请用 `--capture`。
- **窗口的透明空白处也会挡住下面的点击**（250×310 的整个矩形都属于挂件）；没做 `setIgnoreMouseEvents` 点击穿透。
- **PDF 请丢在鱼身上**：鱼周围的空白处是原生拖动区域（`-webkit-app-region: drag`），那里放下文件不保证能收到 drop 事件。
- **翻译模块按相对路径加载**（`../../packages/pdf-translate/index.mjs`），只适用于在仓库里跑；阶段 3 打包成 .app 时要改成打进包里或用绝对路径。
- 一次只翻一份；翻译中再拖会提示"上一份还没写完"。翻译过程不能取消（取决于 `translatePdf` 有没有提供取消）。
- 第一次轮询成功时会把桥插件最近一条 note 弹一次（`prevNote` 只存在内存里，重启挂件会再弹一次）。
- 轮询只读 `/desk-fish/status`；`/desk-fish/say`（从桌面给鱼说话）还没接。
- 还没打包、没做登录自启（阶段 3）。
