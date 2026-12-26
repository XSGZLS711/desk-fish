# 桌面挂件（apps/widget）

2026-12-25 更新。桌面上只有三维啾啾，没有 2D 画面可以退回。她看得见你的鼠标，能摸头、能拎起来。[查看实机结果和 68 秒回放](jiujiu-live-widget.md)。轻点头部回应，点身体打开房间。

挂件分两块：**挂件 = 紧凑版的她**（250×310 透明置顶小窗，只有人物、状态、气泡、说话），**房间 = [灯塔画室](jiujiu-room3d.md)**（点身体打开一个普通窗口，她在灯塔里走动、写译稿、看手机，见下文「房间」）。两边共用主进程推的状态。

挂件只有紧凑模式。挂件窗口的位置、房间窗口的大小位置、庆祝过的等级和称号、你答过的方案、房间音效开关、还没报给桥的互动保存在 `~/.desk-fish/widget.json`（`{ x, y, room: { x, y, width, height }, growth: { level, titles }, readPlans?: [id], sound: { enabled }, interact?: { poke: 3, … } }`，`growth` 见下文「养成状态条」，`readPlans` 见「她有事等你」，`sound` / `interact` 见「戳她、灯和笔记本」）。
旧版本还在里面写过 `mode`（紧凑、SVG 小屋、壁纸三种模式）和 `appearance`（换回 2D 原画）。读到什么值都不管，下次保存时不再写；只有 `{ x, y }` 的更老的文件照样能读。

气泡、角标、断线插头是盖在三维画面上的 HTML 和内联 SVG（矢量图）。zzz、星星这些漫画符号画在三维画面里。没有远程图片或新增依赖。

## 运行

```bash
cd apps/widget
npm install
npm start
npm run smoke
npx electron . --state=sleep
npx electron . --chat-demo
npx electron . --capture=/tmp/shots
npx electron . --translate=/path/a.pdf --skip-translation
```

- `--smoke` 等挂件和藏着的房间窗口都报就绪，有三维素材时再等桌面画出第一帧，都过了打印 `smoke ok`，10 秒未收到就失败退出。没有素材的检出只查页面能不能加载，日志里写明素材全不全。画室的首帧另用 `npm run preview-room -- --smoke` 检查。
- `--state=<state>` 锁定 idle / sleep / watch / translate / wait / happy / offline；在托盘的调试菜单中恢复自动。
- `--translate=<pdf>` 启动后直接翻译。`--skip-translation`、`DESK_FISH_SKIP_TRANSLATION=1` 和托盘里的离线翻译开关仍有效。
- `--chat-demo` 在启动 1.2 秒后模拟消息，3 秒后模拟回复，分别记录 `[chat-incoming]` 与 `[chat-reply]`。演示锁定 idle，不发送网络留言，也不覆盖保存的窗口偏好；正常状态轮询仍可运行。
- `--capture=<目录>` 通过真正的 `capturePage`（页面截图）生成 PNG 后退出，不需要系统屏幕录制权限。等三维画出第一帧后先截挂件：七种状态、`idle-bubble`、`translate-done`、`sleep-wait`、`chat-reply`、`chat-input`；再打开房间窗口截 `room` 和 `room-growth`（假的成长数据，状态条亮着），没有房间模型时跳过这两张。文件名为 `widget-<名称>.png`，截图不会覆盖保存的位置。

正常启动仍只允许一个实例；再次启动会提示已有啾啾。smoke、capture、chat-demo 独立运行。

桥插件默认地址为 `http://127.0.0.1:57544/`。测试时可用 `DESK_FISH_DSH_URL` 指向本机测试桥。钥匙从 `~/.desk-fish/bridge.key` 读取，不进入渲染层或日志。状态请求在钥匙存在时携带 `X-Desk-Fish-Key`；发送留言必须有钥匙。

## 三维画面怎么出来、断了怎么办

她只画在 `index.html` 的 `<canvas id="desk">` 里，由 `desktop3d/embed.mjs` 管载入、暂停和重来。动作见[桌边预览](../apps/widget/desktop3d/README.md)。

| 情况 | 桌面上看到什么 |
|---|---|
| 刚打开，还没画出第一帧 | 先空着，角标和插头也不出来，画好了一起出现 |
| 藏起不到 30 秒又出来 | 原样接着动 |
| 藏起满 30 秒（点她进房间、点「隐藏啾啾」、电脑睡眠），模型已经释放 | 留着她上一帧（`<canvas id="still">`，每 10 秒抄一次），新画面好了再换上 |
| 显卡重置等原因画面中断 | 同样留着上一帧，1、5、15、60 秒后各重试一次，以后每分钟一次。菜单里写「三维画面中断了，正在重试」。稳住一分钟后重新从 1 秒算起 |
| 一次都没画出来过 | 显示「三维画面没打开，过一会儿再试」，照上面的间隔重试 |

- **减少动态效果**：系统开着时，隔两秒换一张站定的画面，换道具的过程不画。
- **断线**（`offline`）：画面变灰，左上角出现断线插头。**有事等你**（`wait`）：头顶红色「!」，点它她会说是什么事（[见下文](#她有事等你)）。

以前三维没画好时会露出 2D 原画，2026-12-23 按用户的要求整个拿掉。原画和两段动画留在 [img/classic/](img/classic) 作资料。

## 房间（apps/widget/room/、room3d/ 和 prototypes/lighthouse/）

房间就是灯塔画室。她跟着什么走、怎么玩、怎么验收见 [jiujiu-room3d.md](jiujiu-room3d.md)，这里只写它怎么接到挂件上。更早的 2D 房间（分层贴图加过渡片）和矩形立体小屋都在 2026-12-22 删除，代码在 git 历史里。

| 文件 | 做什么 |
|---|---|
| `room/index.html`、`room/room.css` | 画布、气泡、成长条、笔记本屏幕、分享列表，以及让画室代码能在页面里直接载入的 import map |
| `room/room.js` | 接主进程推来的状态、作息、成长和活动，管气泡、笔记本、音效和分享列表，决定灯和天色 |
| `room/lib/interact.mjs`、`room/lib/sound.mjs` | 戳的计数和叫醒、笔记本文字，用 Web Audio 现场合成的音效 |
| `room3d/controller.mjs` | 载入、停住、释放和重试，把活动、作息、灯和天色递给画室 |
| `prototypes/lighthouse/main.mjs` | 画室本身：三维场景、动作、走动、镜头、点选和画面上的按钮 |
| `lib/life.mjs` | 作息数据的规整，和「她现在是不是在睡」 |

### 窗口

- `openRoom()` 打开普通窗口（默认 960×640，`minWidth` 320）加载 `room/index.html`，和挂件用同一份 `preload.cjs`。关闭只是隐藏，退出时才真关。大小和位置存进 `widget.json` 的 `room`。
- 点挂件里的她或托盘「打开房间」都会打开它，「打开 DSH」留在托盘。
- 画室随窗口打开自动载入，窗口藏满 30 秒后释放。模型读取失败或绘图环境丢失时显示「小屋暂时打不开。」和「重试」，挂件和气泡照常。公开检出没有房间模型，窗口里会写明「这个版本没有带小屋的三维素材。」，不再有平面房间可退。
- 房间页就绪后报 `room:ready`，主进程随即推一次状态、音效开关、活动、成长和作息。

### 她的作息（`fish:life`）

主进程每 60 秒拉一次桥插件的 `GET /desk-fish/life`（作息、在做什么、天气，格式见 [bridge-api.md](bridge-api.md)），`normalizeLife` 后推给房间页。拿不到（旧桥插件、离线）就推 `null`，房间只跟状态走。托盘第二行显示一句摘要（「白天 · 在看视频 · 晴」）。

- **她在不在睡**由 `isAsleep(life, state)` 判断：有作息时以作息为准，状态里的 `sleep` 只表示「不在醒来窗口里」。正在翻译、看东西、看留言、开心、离线，或有新鲜的实时活动，都算醒着。
- 她睡着或离线时星星灯和床头灯熄灭。空闲时去哪儿由画室的[自主生活](../prototypes/lighthouse/activity/routine.mjs)决定，正在做的事由[活动同步](jiujiu-room3d.md#她跟着真的在做的事走)决定。
- 墙上时间按 `life.at` 加收到以后经过的时间算，每次推送校准。
- 窗外跟着作息和天气换：睡觉的时段是月夜，醒着下雨是听雨，其余是夕照。你手动换过的保留到下一次变化。

### 养成状态条（`fish:growth`）

她的成长只来自她真实做过的事：主进程每 5 分钟拉一次桥插件的 `GET /desk-fish/growth`（怎么数见 [bridge-api.md](bridge-api.md)「GET /desk-fish/growth」），`lib/room.mjs` 的 `normalizeGrowth` 规整后推给房间页。没有喂食、清洁、生病，也不会倒退。拿不到就推 `null`，房间不显示状态条。

- **什么时候出来**：**右键她**，显示 8 秒。指针停在状态条上不收，离开 1.2 秒后收起，点状态条收起。还没有成长数据时提示「还没有读到她的成长记录。」。
- **内容**（底部居中，只用 `textContent` 填，桥那边来的字不当 HTML）：`Lv.4`、「称号」（还没有就是「刚搬进来」）和「还差 71 升级」，一条进度条，最多 6 项不是 0 的计数（`growthCountsText`），以及最近一条回忆。
- **庆祝**：主进程拿到成长后用 `growthNews(growth, 记录)` 比 `widget.json` 的 `growth`（`{ level, titles: [称号 id] }`）。等级变高或有没记过的称号时，她开心 3 秒并冒一句气泡（`celebrationText`），挂件和房间两个窗口都看得到。推给房间页的那份带 `celebrate: { text }`，状态条亮 6 秒、金边弹两下。然后把新的等级和称号写回 `widget.json`，**同一个里程碑只庆祝一次**，重启挂件也不会再来。
  - 第一次（`widget.json` 里还没有 `growth`）只把现在的记下来，**不庆祝**。
  - 正在翻译、调试菜单锁定了状态、已经在开心时先不庆祝、也不记，下一轮再说。
  - 记录只往上合并（等级取大、称号取并集）。
- 托盘第三行显示一句「Lv.4「陪老大一周」 · 还差 71 升级」。

### 戳她、灯和笔记本

- **左键她 = 戳**：她歪一下头再复原，脚下不动，走着时也不停步。闲着时还会招招手。气泡按连戳次数「嘿嘿」→「痒」→「别戳啦」（两下相隔不到 8 秒算一串），单日超过 30 次换成不耐烦的，不扣成长。她在看留言或写回复时说「等下，在回你消息呢」。
- **叫醒**：睡着时 10 秒内连戳 3 下才醒。前两下「唔……」不睁眼，第三下「……叫我干嘛」，起床陪你至少 30 秒，再回去睡。
- **灯**：星星灯和床头灯默认跟作息走，你按过的保留到下一次作息切换（她入睡或醒来）。她闲着时走过去自己按、自己拉，手用上力灯才变，「咔哒」也在那一刻响。她睡着、坐着或正忙时灯直接变，开灯不会叫醒她。
- **笔记本**：画桌上那台。屏幕放大 5 秒，显示她当前任务的一句话（`life.live.detail`，其次是状态），闲着显示壁纸。
- **气泡**：挂在她头顶上跟着走。画室每画一帧报一次头顶在窗口里的位置，`room.css` 负责不让它出窗口。
- **音效**：戳她「啾」、按灯「咔哒」，零素材。托盘「房间音效」开关记在 `widget.json` 的 `sound.enabled`，默认开。她睡着时音量减半，窗口不在前台不出声。
- **留痕**：每次互动调 `window.fish.interact(kind)`（`poke` / `lamp` / `laptop`），主进程攒着、去抖 3 秒后 `POST /desk-fish/interact`（见 [bridge-api.md](bridge-api.md)）。桥不在线就留着每分钟重试，退出前写进 `widget.json` 的 `interact`。

2D 房间里点床头柜手机、点窗户听雨声、调试菜单「房间：去…」没有搬过来，画室下雨时也没有雨声。房间窗口里也不能点手机说话或拖 PDF，用挂件或托盘。

## 跟她说话

选择托盘或右键菜单的「跟她说话…」，挂件窗口底部会弹出输入框。输入框属于 No-drag region（不可拖动区域），可以正常输入、选字和点击。Enter 发送，中文输入法组合输入期间不提交；Esc 或 × 收起输入框。发送期间防止重复提交，失败时保留草稿并在气泡显示错误。

发送路径：`renderer.js` → `window.fish.say(text)` → `ipcMain.handle('fish:say')` → `POST /desk-fish/say`，请求体为 `{ text }`。主进程验证文本类型、空白和 2000 字符上限，携带钥匙；HTTP 错误、`ok: false`、无效响应、超时或网络错误都返回错误提示。

收到 `{ ok: true, sessionId }` 后，主进程立即发 `fish:chat-incoming`，挂件收起正显示的气泡，画室里她拿起手机读信。桌面上的三维啾啾沿用同一次状态读取，读信后查资料可暂时收起手机，写回信后才笑。满 60 秒还没回复就收起。成功发送后的下一次状态轮询不会重复启动同一阅读动作。

桥插件带 `fish.live` 时，她**开始回话**（`phase: 'replying'`：读挂件来信 `inbox/<id>.json`、写 `聊天原文.md`）也会接上这段看手机：没在演看手机就发一次 `fish:chat-incoming`，同一次回话（同一个 `since`）只接一次；正在演（刚发出去、或 B 站私信刚到）就不重复。她的回复照旧从下面的 `chat.latest` 来。

主进程空闲时每 5 秒读取 `GET /desk-fish/status`。在思考、浏览、回复或发帖时改为每秒一次，等你批准或回答时两秒一次，挂件留言发送成功后也会主动刷新。继续用 `lib/state.mjs` 的 `mapStatus` 映射既有状态，并消费可选的 `chat` 字段：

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
- 有非空回复且 `latest` 整条内容（`at` + `owner` + `fish`）和上次不同时发 `fish:chat-reply`，放下手机，恢复当前状态的样子（房间里回到当前状态的位置）。只比 `at` 不够：`聊天原文.md` 的块标题只到分钟，同一分钟里的两次回复 `at` 相同。
- 比较回复时间和私信到达时间（`lastIncomingAt`，秒精度）时给 1 分钟宽限（`CHAT_CLOCK_SLACK_MS`）：回复块写着 21:30 而私信 21:30:45 到，也算这次的回复。宽限之外的旧回复不会结束这次阅读。
- 回复气泡持续 8 秒，超过 60 个 Unicode code point（Unicode 码点）时取前 60 个并追加 `…`，不会切开单个 emoji 的 UTF-16 surrogate pair（代理对）。
- 去重只在内存里；缺失、空值或无效时间戳不会触发消息动作，兼容尚未增加 chat 字段的桥。
- 本挂件不需要额外读取 `GET /desk-fish/chat?limit=5`。当前只处理 status 里的最新交流，不提供历史聊天列表；多条消息落在同一轮询间隔内时只表现最新一条。

## 原有交互与翻译

- 轻点三维啾啾的头部让她回应，点身体打开房间。移动超过 4 像素算拖动，也可拖动窗口里的空白处。按住她拖，她会被拎起来荡着走，松手落地。拖空白处只挪窗口。
- 鼠标在她旁边动她会看，在头上来回摸她会眯起眼睛，见[她怎么留意你](../apps/widget/desktop3d/README.md#她怎么留意你)。
- 右键或托盘打开菜单：显示/隐藏、跟她说话、打开房间、打开 DSH、翻译 PDF、立即刷新状态、调试和退出。
- 房间窗口显示着的时候挂件自动藏起来（她在房间里，桌上就不再站一个），关掉房间（其实是藏起来）再回来；自己点过「隐藏啾啾」藏掉的不碰，房间开着时点「显示啾啾」也能提前叫回来（2026-11-10）。
- 将 PDF 放到角色身上，或通过菜单选 PDF，调用 `packages/pdf-translate`。一次只翻一份。
- 翻译时她坐到小桌前写字。渲染层不订阅 `fish:progress`，不显示进度条或数字；原有 `onProgress` 保留兼容。
- 真正成功时她双手递出译稿，同时显示「翻好了」，并在 Finder 里选中结果。2.6 秒后主进程回 idle，递稿的动作会演完，下一次轮询恢复桥插件状态。
- 翻译模块加载失败时仍用三秒假实现，明确提示「翻译模块还没接上」；假实现或失败不会递文件。错误以气泡显示。

### 她看得见鼠标

主进程隔一会儿问一次系统鼠标在屏幕上哪儿（`lib/pointer.mjs`），换算成离窗口左上角多远，推给挂件页。只有这一个位置，不看点了什么、在用哪个程序，不记下来，也不发给桥。

- 离窗口中心 700 像素以外当作看不见。她只理会离脸三百来像素以内的动静。
- 鼠标正在附近动时每秒问 25 次，平常每秒 6 次，10 秒没动就每秒 2 次。位置没变不推。
- 她藏起来、电脑睡眠、退出以及 `--smoke`、`--capture` 时不问。

## 文件与进程通信

`main.mjs` 管理窗口大小和位置、托盘、桥请求、翻译、演示及截图。`preload.cjs` 在 Context isolation（上下文隔离）开启、Node integration（Node 集成）关闭的渲染层中提供受限接口。

新增的 IPC（进程间通信）接口为：

- 主 → 渲染：`fish:chat-incoming` / `onChatIncoming(cb)`、`fish:chat-reply` / `onChatReply(cb)`、`fish:open-chat` / `onOpenChat(cb)`、`fish:pointer` / `onPointer(cb)` 鼠标在窗口里的位置 `{ x, y }`，窗口外面也算，看不见时是 `null`。订阅均可取消。
- 渲染 → 主：`fish:say` / `say(text)`，通过 `invoke` 返回 `{ ok, sessionId }` 或 `{ ok: false, error }`；`fish:open-room` / `openRoom()` 打开房间窗口；`fish:room-config` / `roomConfig()` 返回 `{ packaged, has3d }`（是不是打包版、有没有房间模型）；`room:ready` / `roomReady()` 房间页的握手；`room:interact` / `interact(kind)` 房间里的一次互动（主进程去抖后上报桥插件）；`fish:answer` / `answer(id, button)` 点了她等你的哪件事的第几个按钮。
- 主 → 房间页：`room:activity` / `onRoomActivity(cb)` 当前活动（只有状态、阶段和编号）；`fish:life` / `onLife(cb)` 作息；`fish:growth` / `onGrowth(cb)` 成长；`fish:room-sound` / `onRoomSound(cb)` 音效开关 `{ enabled }`。

原有的 `fish:state`、`fish:bubble`、`fish:progress`、`fish:translate-done`（只有房间页用）、打开 DSH、放 PDF、菜单、调试和拖动接口保留。状态仍由调试锁定 > 本地翻译临时状态 > 桥轮询结果决定。

`lib/room.mjs` 不依赖 Electron，负责消息时间戳判断、气泡截断、`fish.live` 的规整、新鲜度（`normalizeLive` / `activeLive`），以及养成的规整、状态条文字和「同一个里程碑只庆祝一次」（`normalizeGrowth` / `growthNews` / `celebrationText`）；`lib/life.mjs` 负责作息的规整和睡没睡的判断；`lib/ask.mjs` 决定她有事等你时说什么，`lib/bubble.mjs` 是两个窗口共用的气泡，一起由 `test/ask.test.mjs` 测。`test/room.test.mjs`、`test/life.test.mjs`、`test/interact.test.mjs` 测试这些边界；`test/animation.test.mjs` 和 `test/room3d-*.test.mjs` 使用 Test double（测试替身，在 `test/harness.mjs` 里：可控时钟、假 DOM、`BrowserWindow` 替身）执行实际主进程、挂件渲染层和房间页代码，覆盖翻译、消息生命周期、发送错误、`widget.json` 兼容、演示、房间窗口和多窗口推送；`test/live.test.mjs` 覆盖 `fish.live`（轮询、气泡去重、接上看手机、推给房间页）。`test/growth.test.mjs` 覆盖养成（轮询、第一次只记不庆祝、同一个只庆祝一次、重启后不重复、状态条的内容和显示收起）。`lib/tray-icon.mjs` 保留原有托盘模板图标。

开发者工具里可调用 `showBubble('…')`、`hideBubble()`、`setFishState('sleep')`。

## 状态表

挂件用这张表，房间按[活动同步](jiujiu-room3d.md#她跟着真的在做的事走)选动作。桥插件 `GET /desk-fish/status` 的响应经 `apps/widget/lib/state.mjs` 的 `mapStatus(json, prevNote, { seenLive, read })` 变成 `{ state, badge, bubble, ask? }`：

| 条件 | 挂件状态 | 样子 |
|---|---|---|
| 拿不到（连不上、超时 5 秒、非 2xx、不是 JSON）、`ok !== true`、没有 `fish` 对象 | `offline` | 整体变灰、左上角断线插头 |
| `fish.live` 还算数、不是 `idle`（下一节）：thinking / working / watching / drawing / researching / posting | `watch` | 抱着平板（**盖过** `fish.state`，`sleep` 也一样） |
| `fish.live` 是 replying | `idle` | 看手机由 `fish:chat-incoming` 接上（见「跟她说话」） |
| `fish.live` 是 waiting | `idle` + `ask` | 托腮摊手，头顶挂着一句话和一个按钮：在等你批准 / 回答 |
| `fish.live` 是 error | `idle` | 气泡说一句「这一轮出错了」 |
| `fish.state === 'sleep'` | `sleep` | 抱着小鲸鱼睡、zzz 往上飘 |
| `fish.state` 是 `watching` 或 `busy` | `watch` | 抱着平板 |
| `fish.state === 'awake'`（以及不认识的状态） | `idle` | 站着，偶尔换条腿、看看旁边 |
| `plans` 里有 `status: 'pending'`，你还没点过 | 叠加 `ask` | 头顶红色"!"，刚冒出来时跳几下。醒着时先说一遍 |
| `fish.lastLog.note` 和上次弹过的不同（首尾空白不算） | 弹气泡 | 少女上方的白色气泡，6 秒后淡出 |
| 主进程：翻译中 | `translate` | 坐在小桌前写字 |
| 调试菜单切到开心 | `happy` | 举手欢呼 |
| 主进程：翻译成功 | `happy` | 双手递出译稿、气泡"翻好了"；2.6 秒后回到 `idle`，下一次轮询恢复 DSH 状态 |

### 她此刻在干什么（`fish.live`）

新的桥插件订阅 DSH 的会话事件，在 status 里多给一个 `fish.live = { phase, tool, detail, since, at, want? }`（格式见 [bridge-api.md](bridge-api.md#fishlive实时状态)）。
`fish.state` 是看日志猜的（日志 10 分钟内 → busy / watching），`live` 是她这一刻真在干的活，所以新鲜的时候优先用它：

- **新不新鲜**（`lib/room.mjs` 的 `activeLive`，主进程和房间页共用）：`idle`（回合结束）不算，交给 `fish.state`；thinking / error 要最后一条事件在 2 分钟内；跑工具的阶段（DSH 跑工具时不发事件，调研、看视频、画图都要几分钟）认 30 分钟；等你批准或回答时你不点她就一直停着，认一整天。主进程拿 status 自己的 `at` 比（两边都是 Windows 的钟），Mac 的钟快慢不影响。
- **表情**：上表。只用现有的表情和画面。她在干活就不显示睡觉（半夜被老大私信叫醒回话也算醒着）；回合一结束（`idle`）或 live 过期，`sleep` 照旧。
- **气泡**：`detail`，只在 watching / drawing / researching / posting / error 时弹（「在看 BV1o1xC6DEAa」「在画：趴在书桌上睡着」「在调研：帮我装个 PDF 技能」），thinking / working 太碎不弹，replying 交给看手机和回复气泡，waiting 说的是下一节那句。10 分钟内弹过的同一句不再弹（主进程记最近 8 句）；看手机时不插 live 的气泡（这次压下去的也算弹过了，免得过后补一句旧的）。
- **日志的 note**：live 用着的时候不弹，主进程也先不记它看过；她忙完（`idle`）再弹收工那句。
- **托盘**：状态行下面多一句「现在：在看 BV1o1xC6DEAa」（没有 detail 就是「在想事情」这类）。等你批准、回答时换成那句话，点它和点按钮一样。有方案待确认时再多一行「待确认的方案」，每份下面是气泡上那几个按钮。
- **房间**：live 并进 `fish:life` 推给房间页，用来判断她醒没醒，也给笔记本屏幕提供文字（见「她的作息」）。
- 旧桥插件没有 `live`、订阅不上（status 里没有这个字段）时一切照旧。

### 她有事等你

头顶亮起「!」，或者她托着腮摊手，都是有事等你。是什么事、去哪儿点，由她自己说（`lib/ask.mjs`），不用去猜。

| 什么事 | 她说 | 按钮 |
|---|---|---|
| DSH 停下来等你批准 | 老大，我想给你回话，等你点头～ | 去 DSH 点「允许一次」 |
| 她在 DSH 里问了问题 | 老大，有件事想问你～ | 去 DSH 回答我 |
| 有方案等你说装不装 | 「CyberChef」查好啦，要装吗？占 Windows 1.6 GB | 装、不装、先放着 |
| 方案里是插件、MCP 这类 | 「claude-mem」查好啦，要你自己装～Claude Code 的持久记忆插件 | 复制步骤、不装、先放着 |
| 查完没有值得装的 | 「python-audio-separator」查过啦，没有值得装的～ | 知道了 |

- **想做什么**照 `live.want` 说（「改 日记.md」「去网上查：番茄钟」）。旧桥没有这个字段，就照工具名说一句笼统的，比如「改一个文件」。
- **等你批准、回答**：气泡一直挂着，直到你在 DSH 里点了。她的回复或别的话插进来，说完再换回这句。按钮打开 DSH 的网页，气泡接着告诉你找左边标着「待审批」或「待回答」的那个会话。网页要登录过才打得开，打不开就去 Windows 的 DSH 窗口里点。挂件自己不能替你批准。
- **方案**一次只问一份，新的先问，答完再问下一份。
  - 醒着时自己说一遍，12 秒后收起，留着「!」。点「!」再说，留一分钟。鼠标停在气泡上时不收，写给你的完整总结在悬停提示里。
  - 点「装」或「不装」，她收到的是「装，方案 20261108-4546」，照人设里的规矩去办，结果由她自己回。名字是从网上查来的，不放进去，免得她当成你说的话。没送到会说为什么，「!」还亮着。
  - 一份里推荐了几样就一起说，按钮是「都装」，只想装其中一样就打字告诉她。插件和 MCP `claude-task` 不动手装，只写了步骤，所以按钮是「复制步骤」，整段放进剪贴板，贴给 Claude Code 照着装。两种凑在一份里时，点「都装」，她装她能装的，剩下的步骤一起放进剪贴板。
  - 没有值得装的，点「知道了」她收到的是「不装，方案 …」，把那份划掉。
  - 点「先放着」就不再问，菜单「待确认的方案」里随时能答。答过和先放着的记在 `readPlans`。
  - 是什么、占多大、怎么装要从 `GET /desk-fish/plans` 读，来了新方案才读一次。没读到就先只说名字，英文的说明不念。
- 点气泡上的字只是收起来，「!」留着，点它再说一遍。
- 刚换上的话半秒内点了不算，免得连点两下，第二下替下一份作了答。
- 气泡挂着时「!」收起来，她缩到刚好站在气泡下面（最大 82%），字再多也挡不住呆毛。
- 等你批准时她托腮摊手问一遍，约 8 秒，然后照平常站 20 到 40 秒再问，不会一直招手。
- 房间里也挂着批准和提问那两句，方案只在桌面上问。

优先级：调试菜单锁定的状态 > 主进程临时状态（translate / happy / 短暂 idle）> 轮询结果。锁定时房间页也只跟锁定的状态走（`fish:life` 推 `null`，不然作息会压过它：白天锁成 sleep 她还醒着）；恢复自动时把作息推回去（2026-11-10）。`offline` 的原因（例如 `HTTP 404（桥插件没装？）`、
`连不上 127.0.0.1:57544（转发没开？）`）显示在托盘状态行和悬停提示里；睡觉时还会显示 `night.nextWakeText`。
排查 offline 的顺序见 [ARCHITECTURE.md](ARCHITECTURE.md) 的"转发断了"一节。

## 已知限制

- 挂件的透明窗口会拦截整个 250×310 矩形的点击。
- PDF 最稳妥的放置点是角色身上；窗口里的空白处是原生拖动区域，不保证能接到文件。
- 一次只翻一份，翻译不能取消。
- 打出来的 .app 没有签名、没有自定义图标：见「打包与登录自启」的已知问题。
- 只在 macOS 上试过；托盘图标是模板图。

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

打包要用到私有仓里的三维素材，还原办法见 [ASSETS.md](ASSETS.md)。运行时用 14 件（清单在 `lib/models.mjs`：`docs/blender/tripo/` 三个模型，`prototypes/lighthouse/` 八个模型、两张贴图和一份倒影数据），缺一件就报错退出并列出缺的文件，打完再逐个核对包里都在。

`scripts/dist.mjs` 做三件事：

1. 把 `packages/pdf-translate/`（`index.mjs`、`translate.mjs`）复制到 `apps/widget/vendor/pdf-translate/`（已 `.gitignore`）。
   `main.mjs` 用 `lib/translator-path.mjs` 找翻译模块：`vendor/pdf-translate/index.mjs` 存在就用它（打包后），否则回退到 `../../packages/pdf-translate/index.mjs`（仓库里跑）。
2. 调 `@electron/packager` 打到 `dist/啾啾-darwin-<arch>/啾啾.app`：`name` 啾啾、`appBundleId` `com.lucian.desk-fish.widget`、`asar: false`（打完要逐个核对包里的文件）、
   `Info.plist` 加 `LSUIElement=true`（没有 Dock 图标）；`test/`、`scripts/`、`dist/`、`node_modules/`、`*.md`、`package-lock.json` 不进包。
3. 放进运行素材和灯塔画室的代码。画室在挂件目录外面，脚本从 `prototypes/lighthouse/main.mjs` 顺着 `import` 找，测试、造型脚本和单页构建不进包。

包里的布局：

| 包内路径 | 内容 |
|---|---|
| `啾啾.app/Contents/MacOS/啾啾` | 可执行文件（launchd 指向这里） |
| `啾啾.app/Contents/Resources/app/` | `main.mjs`、`preload.cjs`、`index.html`、`fish.css`、`renderer.js`、`lib/`、`room/`、`room3d/`、`desktop3d/`（动作、三维画面和模型）、`hands/` |
| `啾啾.app/Contents/Resources/app/lighthouse/` | 灯塔画室的代码、十个模型、贴图和倒影数据 |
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

没有素材的检出打不了包，安装脚本会在这一步停下，不动现有的 .app。

脚本做的事（可重复运行，每次整个替换）：

| 步骤 | 结果 |
|---|---|
| `npm run dist`（没装依赖会先 `npm install`） | `apps/widget/dist/啾啾-darwin-<arch>/啾啾.app` |
| 停掉旧的仓库模式服务 `com.lucian.desk-fish.widget`（在跑的话） | 它的 plist 改名为 `~/Library/LaunchAgents/com.lucian.desk-fish.widget.plist.disabled`，不再开机启动 |
| 停掉在跑的 `com.lucian.desk-fish.widget.app` 和手动打开的啾啾 | 替换 .app 前先退出 |
| `ditto` 复制 .app | `~/Applications/啾啾.app` |
| 复制 `mac/launchd/com.lucian.desk-fish.widget.app.plist`（把模板中的用户目录换成当前 `$HOME`） | `~/Library/LaunchAgents/com.lucian.desk-fish.widget.app.plist`：RunAtLoad、KeepAlive（SuccessfulExit=false，自己点"退出"不会被拉起来；崩了会）、ProcessType=Interactive（不写的话系统把她当后台任务，[动作会卡](jiujiu-live-widget.md#长期运行与资源占用)），日志 `~/.desk-fish/logs/widget.log` |
| `launchctl bootstrap gui/$UID …` | 立刻启动，以后登录自动启动 |

卸载：

```bash
bash mac/uninstall-widget.sh   # bootout、删 plist、删 ~/Applications/啾啾.app；不动 ~/.desk-fish/ 和仓库里的 dist/
```

要回到仓库模式（直接跑 `node_modules` 里的 Electron）：卸载后把 `.plist.disabled` 改回 `.plist` 再 `launchctl bootstrap`，卸载脚本会打印这条命令。

### 已知问题

- **没有签名、没有公证**。自己在本机打的包直接 `open` 没问题；如果 .app 是从别处拷来的（带 `com.apple.quarantine` 属性），第一次打开会被 Gatekeeper 拦：右键 → 打开，或者 `xattr -dr com.apple.quarantine ~/Applications/啾啾.app`（安装脚本已经顺手做了）。
- **图标是 Electron 默认的**：仓库里没有 `.icns`。想要自定义图标，把 `apps/widget/assets/icon.icns` 放进去再 `npm run dist` 就会被用上（从 PNG 做 icns：`iconutil -c icns <name>.iconset`）。
- **云端（Linux）能跨平台打出 darwin 包但跑不了**，托盘、窗口、launchd 的真实验证要在 Mac 上做。
- 升级 = 重新 `bash mac/install-widget.sh`（窗口位置、钥匙都在 `~/.desk-fish/`，不受影响）。
