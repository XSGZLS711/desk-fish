# 桌面挂件（apps/widget）

啾啾默认住在一个 420×320 的蓝白小屋里。窗口透明、无边框、置顶，可以拖动；托盘可切换回原来的 250×310 紧凑模式。位置和模式保存在 `~/.desk-fish/widget.json`，旧的 `{ x, y }` 文件仍能读取，未指定模式时默认房间。

人物是 AI 生成的 8 张 PNG sprite（`apps/widget/assets/sprites-v2/`，透明底，约 330×410），按状态换图；房间、气泡、zzz、角标、断线插头这些叠加层仍是 Inline SVG（内联矢量图）和 CSS animation（样式动画）。
房间、家具、气泡、zzz、角标、断线插头这些仍是 Inline SVG（内联矢量图）与 CSS animation（样式动画），没有远程图片或新增依赖。

![房间模式各状态（Electron 截图）](img/widget-room.png)

上图是 Mac 上 `npx electron . --capture=…` 的真实 Electron 截图拼图（2026-11-05）：待机、睡觉、看平板、写字、看书、坐床、拿手机、回话气泡、输入框、夜景、紧凑模式、递文件。旧的紧凑模式预览仍在 [widget-states.png](img/widget-states.png)。

## 运行

```bash
cd apps/widget
npm install
npm start
npm run smoke
npx electron . --state=sleep
npx electron . --chat-demo
npx electron . --capture=/tmp/room-shots
npx electron . --translate=/path/a.pdf --skip-translation
```

- `--smoke` 等待角色和房间初始化后打印 `smoke ok`，10 秒未收到就失败退出。
- `--state=<state>` 锁定 idle / sleep / watch / translate / wait / happy / offline；在托盘的调试菜单中恢复自动。
- `--translate=<pdf>` 启动后直接翻译。`--skip-translation`、`DESK_FISH_SKIP_TRANSLATION=1` 和托盘里的离线翻译开关仍有效。
- `--chat-demo` 在启动 1.2 秒后模拟消息，3 秒后模拟回复，分别记录 `[chat-incoming]` 与 `[chat-reply]`。演示锁定 idle，不发送网络留言，也不覆盖保存的窗口偏好；正常状态轮询仍可运行。
- `--capture=<目录>` 强制房间模式，通过真正的 `capturePage`（页面截图）生成各状态 PNG 后退出，不需要系统屏幕录制权限。它保留原七种状态、`idle-bubble`、`translate-writing`、`translate-done`、`sleep-wait`，增加 `idle-browse`、`idle-window`、`idle-bed`、`idle-stretch`、`phone-reading`、`chat-reply`、`chat-input`、`night` 和 `compact`。文件名为 `widget-<名称>.png`，截图不会覆盖保存的位置和模式。

正常启动仍只允许一个实例；再次启动会提示已有啾啾。smoke、capture、chat-demo 独立运行。

桥插件默认地址为 `http://127.0.0.1:57544/`。测试时可用 `DESK_FISH_DSH_URL` 指向本机测试桥。钥匙从 `~/.desk-fish/bridge.key` 读取，不进入渲染层或日志。状态请求在钥匙存在时携带 `X-Desk-Fish-Key`；发送留言必须有钥匙。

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
| 房间小动作 browse / window / bed / stretch | `idle.png` | 只换位置。大头版房间姿势图已切好在 `assets/sprites-room/`（walk、sit-bed、sleep-bed、read、stretch、back、wave、tea；原图 `docs/img/sprite-sheet-room-poses-bighead.png`），还没接：接时在 `spriteFor` 里按 `action` 加分支 |

优先级：递文件 > 刚收到消息 > 看手机 > 走路 > 状态。

- **尺寸**：紧凑模式人物高约 250 px；房间模式 `#fish` 是 132×148.5 的占位（`lib/room.mjs` 的 `ANCHORS` 按它算），人物高约 150 px，贴底居中（`object-fit: contain`）。
- **换图**：直接覆盖 `assets/sprites-v2/<名字>.png`（保持透明底、人物贴底、比例接近 4:5）就行；改映射只动 `lib/sprites.mjs`，`test/sprites.test.mjs` 会检查每个状态都落到存在的文件。
  `assets/sprites/` 是头小一点的第一版，留作备选，没有接线。
- **去掉的动画**：眨眼、发饰摆动、手臂挥动、笔迹逐行出现这些只对 SVG 子元素有效的动画都没了；呼吸、走路起伏、递文件位移、看手机位移改成作用于整张图的 `transform`。
- **smoke**：`fish:ready` 要等 `idle.png` 解码完（或 3 秒超时）再发，`hasFish` 是 `naturalWidth > 0`，`hasRoom` 是 `#room-desk` 里有东西；`--smoke` 两者都要为真。

## 小屋里的日常

- 房间有墙、地板、地毯、窗帘、床、书架、桌灯、书桌和放电话的小边桌。书桌复用原来的桌板、书本、纸张和笔形状，并放置平板。
- 白天窗外明亮，夜晚是深蓝天空、月亮和星星。本机时间 19:00–06:59 使用夜景，轮询时更新。睡眠时也切夜景并调暗房间。
- idle 时每隔 20–60 秒随机选择看书、看窗外、坐床沿晃腿或伸懒腰，避免连续重复同一动作。停留约 6.5 秒后回到房间前方。
- 角色在锚点之间用 Transform（几何变换）移动约 0.9 秒，行走时轻微上下起伏，向左走时翻转朝向；到达后恢复正面。
- sleep：横躺床上、盖被子、闭眼呼吸、显示 zzz。watch：坐在书桌前看平板。translate：坐在书桌前写字。happy：小幅跳跃和挥手。offline：房间与角色变灰、灯关闭、显示断线图标。
- wait 是独立头顶角标，可以叠加在睡眠、写字、阅读电话等动作上。
- 启用 Reduced motion（减少动态效果）时保留静态姿势并关闭行走和循环动画。

## 跟她说话

点击右侧边桌的电话，或选择托盘的「跟她说话…」，会打开窗口底部输入框。输入框属于 No-drag region（不可拖动区域），可以正常输入、选字和点击。Enter 发送，中文输入法组合输入期间不提交；Esc 或 × 收起输入框。发送期间防止重复提交，失败时保留草稿并在气泡显示错误。

发送路径：`renderer.js` → `window.fish.say(text)` → `ipcMain.handle('fish:say')` → `POST /desk-fish/say`，请求体为 `{ text }`。主进程验证文本类型、空白和 2000 字符上限，携带钥匙；HTTP 错误、`ok: false`、无效响应、超时或网络错误都返回错误提示。

收到 `{ ok: true, sessionId }` 后，主进程立即发 `fish:chat-incoming`。她走到边桌，拿起电话、屏幕亮起、低头阅读，直到回复到达或满 60 秒。成功发送后的下一次状态轮询不会重复启动同一阅读动作。

主进程每 5 秒读取 `GET /desk-fish/status`，继续用 `lib/state.mjs` 的 `mapStatus` 映射既有状态，并消费可选的 `chat` 字段：

```json
{
  "chat": {
    "lastIncomingAt": "2026-11-05T04:00:01.000Z",
    "latest": {
      "at": "2026-11-05T04:00:04.000Z",
      "channel": "挂件",
      "bv": null,
      "owner": "你好",
      "fish": "收到啦！"
    }
  }
}
```

- 启动后第一次拿到 `chat` 只记住，不把启动前的旧消息、旧回复演一遍。
- 之后 `lastIncomingAt` 比上次见过的新时发 `fish:chat-incoming`。
- 有非空回复且 `latest` 整条内容（`at` + `owner` + `fish`）和上次不同时发 `fish:chat-reply`，放下电话并恢复当前状态的位置。只比 `at` 不够：`聊天原文.md` 的块标题只到分钟，同一分钟里的两次回复 `at` 相同。
- 比较回复时间和私信到达时间（`lastIncomingAt`，秒精度）时给 1 分钟宽限（`CHAT_CLOCK_SLACK_MS`）：回复块写着 21:30 而私信 21:30:45 到，也算这次的回复。宽限之外的旧回复不会结束这次阅读。
- 回复气泡持续 8 秒，超过 60 个 Unicode code point（Unicode 码点）时取前 60 个并追加 `…`，不会切开单个 emoji 的 UTF-16 surrogate pair（代理对）。
- 去重只在内存里；缺失、空值或无效时间戳不会触发消息动作，兼容尚未增加 chat 字段的桥。
- 本挂件不需要额外读取 `GET /desk-fish/chat?limit=5`。当前只处理 status 里的最新交流，不提供历史聊天列表；多条消息落在同一轮询间隔内时只表现最新一条。

## 原有交互与翻译

- 点角色（位移小于 4px）打开 DSH；拖角色移动窗口，房间的其他拖动区域也能挪动窗口。
- 右键或托盘打开菜单：显示/隐藏、跟她说话、房间/紧凑模式、打开 DSH、翻译 PDF、立即刷新状态、调试和退出。
- 将 PDF 放到角色身上，或通过菜单选 PDF，调用 `packages/pdf-translate`。一次只翻一份。
- 翻译时隐藏站姿腿、显示坐姿、纸张和笔，手轻轻往返，笔迹逐行出现，阶段改变时换纸。渲染层不订阅 `fish:progress`，不显示进度条或数字；原有 `onProgress` 保留兼容。
- 真正成功时通过 `fish:translate-done` 起身，走到房间前方，再递出文件，同时显示「翻好了」，整个动作 2.6 秒。随后回 idle，下一次轮询恢复桥插件状态，并在 Finder 里选中结果。
- 翻译模块加载失败时仍用三秒假实现，明确提示「翻译模块还没接上」；假实现或失败不会递文件。错误以气泡显示。

## 文件与进程通信

`main.mjs` 管理窗口大小、模式和位置、托盘、桥请求、翻译、演示及截图。`preload.cjs` 在 Context isolation（上下文隔离）开启、Node integration（Node 集成）关闭的渲染层中提供受限接口。

新增的 IPC（进程间通信）接口为：

- 主 → 渲染：`fish:mode` / `onMode(cb)`、`fish:chat-incoming` / `onChatIncoming(cb)`、`fish:chat-reply` / `onChatReply(cb)`、`fish:open-chat` / `onOpenChat(cb)`。订阅均可取消。
- 渲染 → 主：`fish:say` / `say(text)`，通过 `invoke` 返回 `{ ok, sessionId }` 或 `{ ok: false, error }`。

原有的 `fish:state`、`fish:bubble`、`fish:progress`、`fish:writing-phase`、`fish:translate-done`、打开 DSH、放 PDF、菜单、调试和拖动接口保留。状态仍由调试锁定 > 本地翻译临时状态 > 桥轮询结果决定。

`lib/room.mjs` 不依赖 Electron，负责锚点选择、待机随机动作和间隔、朝向、消息时间戳判断及气泡截断。`test/room.test.mjs` 测试这些边界；`test/animation.test.mjs` 使用 Test double（测试替身）和可控时钟执行实际主进程与渲染层代码，覆盖翻译、消息生命周期、发送错误、模式持久化、尺寸和演示。`lib/tray-icon.mjs` 保留原有托盘模板图标。

开发者工具里可调用 `showBubble('…')`、`hideBubble()`、`setFishState('sleep')`、`roomDemo.incoming()`、`roomDemo.reply({ fish: '收到啦' })`、`roomDemo.action('browse')`。

## 状态表

房间模式和紧凑模式共用这张表。桥插件 `GET /desk-fish/status` 的响应经 `apps/widget/lib/state.mjs` 的 `mapStatus(json, prevNote)` 变成 `{ state, badge, bubble }`：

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

## 验证（2026-11-05，Mac 真机）

- 仓库根目录 `npm test`：78 项通过（含 `test/room.test.mjs`、扩展后的 `test/animation.test.mjs`）。
- `cd apps/widget && npm run smoke` → `smoke ok`（托盘有、翻译模块已接上）。
- `npx electron . --capture=<目录>` 产出全部 21 张截图，拼图见上。
- 还没验证：接真实桥（Windows 上桥插件还没装）时发送与回复的联动、`--chat-demo` 之外的真实回话。

## 已知限制

- 透明窗口仍会拦截整个 420×320 矩形的点击，没有点击穿透（`setIgnoreMouseEvents`）。
- PDF 最稳妥的放置点是角色身上；家具区域是原生拖动区域，不保证能接到文件。
- 一次只翻一份，翻译不能取消。
- 打出来的 .app 没有签名、没有自定义图标：见「打包与登录自启」的已知问题。
- 只在 macOS 上试过；托盘图标是模板图。
- 房间里的随机小动作还没有专门的 sprite，先共用待机图；大头版房间姿势图已生成（见「形象」），待接入。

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
