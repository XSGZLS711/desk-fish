# 桌面挂件（apps/widget）

2026-12-16 更新。正式挂件默认使用三维啾啾。[查看实机结果和 68 秒回放](jiujiu-live-widget.md)。轻点头部回应，点身体打开小屋。右键或菜单栏选「桌面形象 → 经典原画」可切回原版。选择保存在 `widget.json` 的 `appearance` 字段中，只有经典原画会写入 `classic`。启用系统「减少动态效果」或三维加载失败时保留原画。

挂件分两块：**挂件 = 紧凑版的她**（250×310 透明置顶小窗，只有人物、状态、气泡、说话），**房间 = 独立的分层动画场景**（点身体打开一个普通窗口，她在夜景房间里走动、坐下、躺着看手机，见下文「房间场景」）。两边共用主进程推的状态。

挂件只有紧凑模式。挂件窗口的位置、房间窗口的大小位置、庆祝过的等级和称号、房间音效开关、还没报给桥的互动保存在 `~/.desk-fish/widget.json`（`{ x, y, room: { x, y, width, height }, growth: { level, titles }, sound: { enabled }, interact?: { poke: 3, … } }`，`growth` 见下文「养成状态条」，`sound` / `interact` 见「鼠标互动」）。
旧版本还在里面写过 `mode` 字段（紧凑、SVG 小屋、壁纸三种模式的名字）：2026-11-06 删掉小屋模式、壁纸模式和房间 v1 之后，读到任何 `mode` 都当紧凑模式，下次保存时不再写这个字段；只有 `{ x, y }` 的更老的文件照样能读。

经典原画使用 8 张 PNG sprite（透明角色图）（`apps/widget/assets/sprites-v2/`，透明底，约 330×410），按状态换图；气泡、zzz、角标、断线插头这些叠加层是 Inline SVG（内联矢量图）和 CSS animation（样式动画），没有远程图片或新增依赖。

![紧凑挂件各状态（Electron 截图）](img/widget-states.png)

上图是 Mac 上 `npx electron . --capture=…` 截的紧凑挂件 `widget-*.png` 拼图：七种状态、写字换纸、递文件、睡觉带角标、气泡、回话、输入框。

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
npx electron . --room-demo                           # 启动直接开房间窗口并自动演示（去窗边、回床、收到消息、回复、睡觉、书架、书桌、地毯）
```

- `--smoke` 等挂件的 sprite 解码完（`fish:ready` 的 `hasFish`）后藏着开一个房间窗口，等房间页的 `room:ready`（`hasScene` 必须为真且 `scene` 是 `v2`，即 `assets/room2/scene2.json` 读到并校验通过），都过了打印 `smoke ok`；10 秒未收到就失败退出。
- `--room-demo` 启动直接打开房间窗口（带 `?demo=1`），页面自己循环演示，不轮询桥、不存窗口位置。
- `--state=<state>` 锁定 idle / sleep / watch / translate / wait / happy / offline；在托盘的调试菜单中恢复自动。
- `--translate=<pdf>` 启动后直接翻译。`--skip-translation`、`DESK_FISH_SKIP_TRANSLATION=1` 和托盘里的离线翻译开关仍有效。
- `--chat-demo` 在启动 1.2 秒后模拟消息，3 秒后模拟回复，分别记录 `[chat-incoming]` 与 `[chat-reply]`。演示锁定 idle，不发送网络留言，也不覆盖保存的窗口偏好；正常状态轮询仍可运行。
- `--capture=<目录>` 通过真正的 `capturePage`（页面截图）生成 PNG 后退出，不需要系统屏幕录制权限。先截挂件：七种状态、`idle-bubble`、`translate-writing`、`translate-done`、`sleep-wait`、`chat-reply`、`chat-input`；再打开房间窗口截 `room-bed`、`room-desk`、`room-sleep`、`room-phone`、`room-reply`、`room-walking`（走到一半）、`room-rug`、`room-morning`、`room-rain-off`，最后 `room-growth`（假的成长数据，状态条亮着）。文件名为 `widget-<名称>.png`，截图不会覆盖保存的位置。

正常启动仍只允许一个实例；再次启动会提示已有啾啾。smoke、capture、chat-demo 独立运行。

桥插件默认地址为 `http://127.0.0.1:57544/`。测试时可用 `DESK_FISH_DSH_URL` 指向本机测试桥。钥匙从 `~/.desk-fish/bridge.key` 读取，不进入渲染层或日志。状态请求在钥匙存在时携带 `X-Desk-Fish-Key`；发送留言必须有钥匙。

## 经典原画与后备显示

人物是 `index.html` 里唯一的一张 `<img id="sprite">`，`renderer.js` 在状态、递文件、看手机、刚收到消息这几个量变化时调 `refreshSprite()`，
按 `lib/sprites.mjs` 的纯函数 `spriteFor({ state, handoff, surprised, reading })` 换 `src`（路径相对 `index.html`）。启动时预加载全部 8 张，切换不闪白。

| 情况 | 图 | 叠加的 CSS/SVG |
|---|---|---|
| `idle` | `idle.png` | 呼吸（底部为轴的小幅 `scaleY`） |
| `sleep` | `sleep.png` | 慢呼吸、zzz |
| `watch` | `watch.png` | 呼吸 |
| `translate` | `write.png` | 换纸阶段（`fish:writing-phase`）轻轻顿一下；图里自带桌子 |
| 翻译完成递文件（`body.handoff`） | `done.png` | 从右侧轻轻滑进来、停住、2.3 秒后淡出 |
| `happy` | `happy.png` | 小幅跃动、小星星 |
| `offline` | `idle.png` | `#sprite.gray`（灰度 + 半透明）、断线插头 |
| `wait` | 底图照旧 | 头顶红色"!"角标 |
| 看手机（`body.reading`） | `phone.png` | 从右下拿起来的小位移 |
| 刚收到消息的第一秒（`fish:chat-incoming` 刚到） | `surprised.png` | 轻轻一跳；`SURPRISED_MS = 1000` |

优先级：递文件 > 刚收到消息 > 看手机 > 状态。

- **尺寸**：`#fish` 240×270，人物高约 250 px，贴底居中（`object-fit: contain`）。
- **换图**：直接覆盖 `assets/sprites-v2/<名字>.png`（保持透明底、人物贴底、比例接近 4:5）就行；改映射只动 `lib/sprites.mjs`，`test/sprites.test.mjs` 会检查每个状态都落到存在的文件。
  头小一点的第一版已删，原图还在 `docs/img/sprite-sheet-1.png`。
- **动画**：呼吸、递文件位移、看手机位移都作用于整张图的 `transform`。
- **smoke**：`fish:ready` 要等 `idle.png` 解码完（或 3 秒超时）再发，`hasFish` 是 `naturalWidth > 0`，`--smoke` 要它为真。

## 房间场景（apps/widget/room/）

![房间场景 v2（Mac 上 npx electron . --capture 的真实截图）](img/room2-scene.png)

上图是 Mac 上 `npx electron . --capture=/tmp/shots` 截的七张 `widget-room-*.png`（坐床沿待机、睡被窝、趴床玩手机、回复气泡、坐桌前、坐地毯看书、走到一半），目标效果是 [room2-preview.png](img/room2-preview.png)（`python3 tools/compose-room2.py --each` 拼的）。

房间是一个**纯网页**（零依赖，不用打包）：`room/index.html` + `room/room.css` + `room/room.js`（ESM）+ `room/lib/scene.mjs`（纯函数，`test/scene.test.mjs` 直接测）。Electron 的房间窗口（`main.mjs` 的 `openRoom()`，普通窗口、有标题栏、可缩放、默认 960×640、关闭只是隐藏）和浏览器都能打开。

场景是 **v2 组件化**（旅かえる / 猫咪后院的做法）：同一画风的房间底图 + 一件件“空家具”组件 + “家具 + 她”的合成图，她坐到某件家具上时整块换掉那件家具，人和家具的互动是画出来的，不是贴上去的。布局全在 `assets/room2/scene2.json`。旧版 v1（写实夜景画 + 遮挡多边形 + 贴纸人物）已在 2026-11-06 删掉，见 git 历史。

### 层次

舞台固定 1536×1024（和 `shell.png` 一样），按窗口大小等比缩放（`transform: scale`，letterbox 是深色底）。

| 层 | 元素 | 做什么 |
|---|---|---|
| 底图 | `<img id="bg">` | `assets/room2/shell.png`：摆好家具的完整卧室 |
| 窗外的雨 | `#rain`（z 5） | `ambient.window.polygon` 里 48 条雨丝循环下落；在所有家具后面 |
| 物件 | `#things` 里每件家具一个 `.thing`，加上人物 `#actor` | 都用**底边中点** `--x`/`--y` 定位；z-index = 10 + 底边 y（y 越大越靠前），`flat: true` 的（地毯）固定 1 永远垫底。每件家具里两张 `<img class="layer">` 交替做 0.4 秒交叉淡入淡出（空家具 ↔ 合成图），`--s` 是缩放；人物也是两张 `<img>` 交替淡入淡出，高度 `--h` 随脚底 y 近大远小 |
| 过渡片 | `<video id="clip">`（z 1900） | 铺满舞台的整间房视频，平时透明；登记了 A → B 的过渡片时淡入播放，见下面「过渡片」 |
| 台灯 | `#lamp`（z 2001）、`#lampoff`（z 1） | `ambient.lamp` 的 `radial-gradient` 光晕轻微呼吸（只动大小）。灯灭（睡觉 / 离线 / 老大点了灯）时舞台标 `lamp-off`：光晕淡出；`ambient.lamp.off` 登记的那张「灯灭了」的图（`{ image, rect }`，底图里的灯是亮着画的，所以要另一张图盖上去）淡进来，都是 0.3 秒；坐在书桌前的她身边带着一圈亮桌面（`pose-desk` 姿势图、在书桌原地播的片子 `data-clip-desk="1"`），用 `--lamp-off-her`（褪暖色 + `index.html` 里的 SVG 滤镜 `#lamp-off-tint`，红绿压得多、蓝压得少）跟着暗下来。没登记 `off` 就只收光晕 |
| 氛围 | `#night`、`#stage.offline` | sleep 整体叠 25% 暗蓝；offline 整体 `grayscale(1)` |
| 气泡 | `#bubble` | 人物头顶，走路时跟着人；坐进合成图时放在合成图顶上 |

组件图和空家具都盖在底图上同一个位置：空家具图和底图那件家具一模一样（所以换来换去家具不跳位），合成图和空家具同尺寸、同 bbox。`prefers-reduced-motion` 时关掉雨、呼吸、走路/坐下帧和所有淡入淡出。

### 合成图替换

锚点带 `composite` 时，那件家具和她是一张图：

- **到达**：走到这个锚点的**站位**（支路末端；没有支路就是最近的走廊点。锚点自己的 `x,y` 是家具的底边中点，她不会走进床里）→ 在站位播 `sit-1..4`（8 fps）→ 家具淡入合成图（`compositeScale`）、人物同时淡出。
- **离开**：合成图淡出换回空家具，同时在站位淡入站姿（`sit-1`）→ 0.4 秒后再走。
- **同一件家具换姿势**（坐床沿 → 睡被窝 → 趴着玩手机，三个锚点站位相同）：不起身，两张合成图直接交叉淡入淡出。
- **happy / 递文件**：要单独画她的表情，先换回空家具、在站位显示 `happy` / `done`；之后状态让她留在这里就再坐回去。
- 不带 `composite` 的锚点（`window` / `bookshelf` / `front`）单独画她：走到锚点，坐姿（`sit-*` / `hug-*`）先播坐下帧再换成锚点的 `sprite`，离开倒放。

下一步做什么由 `scene.mjs` 的 `nextSeatAction(scene, { anchor, seated }, target, { hold })` 决定（`unseat` / `walk` / `seat` / `swap` / `none`），页面每做完一步再问一次；过渡期间状态变了不打断，做完按最新目的地继续。

### scene2.json 每个字段

坐标都是 `shell.png` 的像素。改完 `python3 tools/compose-room2.py --each /tmp/room2.png` 看一眼（需要 Pillow；不带 `--each` 画走廊和锚点），`npm test` 会校验（图都在、引用都对、走廊连通、每个站位都在地板上、任意两个锚点之间的路线不出地板）。

| 字段 | 含义 |
|---|---|
| `shell` / `width` / `height` | 底图文件名（在 `assets/room2/`）和尺寸 |
| `depth.floorFar` / `floorNear` / `far` / `near`、`baseHeight` | 近大远小：单独画她时，脚底 y 在 `floorFar` 处高度 = `baseHeight × far`，在 `floorNear` 处 = `baseHeight × near`，中间线性 |
| `components[].name` / `image` | 组件名（锚点用它引用）、空家具图名（`assets/room2/<image>.png`） |
| `components[].x` / `y` / `scale` | 底边中点和缩放（图原始尺寸 × scale） |
| `components[].flat` | `true` 时永远垫底（地毯），不按 y 排 |
| `anchors.<名>.component` / `composite` / `compositeScale` | 她在这里时把哪件组件换成哪张合成图、按多少缩放（省略时跟组件的 scale） |
| `anchors.<名>.x` / `y` | 合成图锚点：家具的底边中点（说明用，渲染按组件位置）；普通锚点：她的脚底 |
| `anchors.<名>.sprite` / `flip` / `heightPx` | 普通锚点：站在这里用哪张图（按 `sprites-room2` → `sprites-anim` → `sprites-v2` → `sprites-room` 找）、是否翻转、固定高度 |
| `floor.polygon` | 能自由走动的地板（脚底能踩到的范围）：去掉家具挡着的地方，也去掉她站进去会和底图里画死的家具穿插、或者被组件整个盖住的地方（床左前方）。有它时走路在这里面寻路，场景多一个锚点 `spot`（自由走动的临时目的地，名字留给它用） |
| `walk.corridor` / `walk.spurs.<锚点>` | 地板走廊路点、从走廊到锚点（站位）的支路；支路第一个点必须正好是走廊上的点。有 `floor` 时走廊只剩“站位在哪”的作用（合成图锚点的站位 = 支路末端），路线按地板寻 |
| `ambient.window.polygon` / `ambient.lamp` | 下雨范围；台灯光晕中心和半径，`ambient.lamp.off`（可省略）= 灯灭时盖在底图上的图和它在舞台上的位置 `{ image, rect }` |
| `animations`（可省略） | 走路/坐下帧；省略时用 `walk-1..4`（6 fps）和 `sit-1..4`（8 fps），`sit-1` 也是站姿 |
| `transitions`（可省略） | 过渡片登记表，见下面「过渡片」 |
| `poses`（可省略） | 首尾帧片子两头的姿势图 `{ <锚点>: { image, rect } }`，见 [clips.md](clips.md)「首尾帧」 |
| `loops`（可省略） | 原地循环片 `{ <锚点>: { clip, ms, rect?, alpha? } }`：坐在这个姿势里闲着时隔 15~45 秒播一遍（`LOOP_GAP_MS`）。登记了 `actions` 的锚点不用它 |
| `actions`（可省略） | 每处的小动作 `{ <锚点>: [ { clip, ms, rect?, alpha?, name? }, … ] }`，和 `loops` 同形但是数组：随机轮换、不连播同一段；`name` 省略就是文件名（`clips/bed-stretch.webm` → `bed-stretch`，叫醒后按这个名字找），同一处不能重名 |
| `reactions`（可省略） | 被戳的反应片 `{ <锚点>: { clip, ms, rect?, alpha?, peakMs } }`：片子是导入时烘好的「姿势 → 高点 → 倒回姿势」，`peakMs` 是高点那一帧；房间页正放到高点停半秒再接着顺放到片尾（三成只播前半：停完跳到镜像位置 `ms − end` 再放），不一格格往回拨 currentTime（那样每步都从关键帧重解，慢机器上会定住再跳回）。没登记的锚点被戳时播 `loops` / `actions` 顶着 |
| 片子条目的 `off`、`poses.<锚点>.off`（可省略） | 灯灭版：片子的 `off` 是灯灭着开始播时改用的 .webm（`lamp` 还有 `toOff` = 灯亮着开始按、按灭）；姿势图的 `off` 是灯灭时她在这儿的图。用了灯灭版就不上压暗滤镜、不做色调渐变；没登记的照旧 |
| `lamp`（可省略） | 她坐在书桌前伸手按台灯的片 `{ clip, ms, rect?, alpha?, toggleMs, anchor? }`：`toggleMs` 是手碰到灯那一帧，那一刻切灯；`anchor` 默认 `desk`。没登记就只换灯状态 |
| `hotspots`（可省略） | 家具的点击区域 `{ lamp \| phone \| laptop \| window: { rect: [x, y, 宽, 高] } \| { polygon: [[x, y], …] } }`，只认这四个名字，坐标是舞台像素，见下面「鼠标互动」 |

挂件用到的锚点名：`bed`（待机）、`sleep`、`desk`、`phone`，偶尔去的 `front` / `window` / `bookshelf` / `rug` 按场景里有哪些来（`roamTargets(scene)`），有 `floor` 时再加 `spot`（地板上随便一个点）。

### 怎么加一件家具

1. 画两张同尺寸、同 bbox 的图放进 `assets/room2/`：空家具 `sofa-empty.png`（和底图那件家具一致）、她坐在上面的合成图 `sofa-sit.png`。
2. `scene2.json` 加一行组件：`{ "name": "sofa", "image": "sofa-empty", "x": …, "y": …, "scale": … }`。
3. 加一个锚点：`"sofa": { "component": "sofa", "composite": "sofa-sit", "x": …, "y": … }`，再在 `walk.spurs` 里给它一条从走廊到站位的支路（末端就是站位，要在 `floor.polygon` 里）；家具挡住的那块地从 `floor.polygon` 里抠掉。
4. `python3 tools/compose-room2.py --each` 看效果、`npm test` 校验；想让她闲着时也去，把名字加进 `scene.mjs` 的 `ROAM_TARGETS`。

### 过渡片（视频过渡）

“收到消息 → 手机亮 → 拿起来看 → 起身去电脑”这种连贯动作，用图片交叉淡入淡出拼出来很生硬。做法是：**停留用静态图，过渡用一段整间房的短视频**（AI 图生视频，首尾帧约束）。从锚点 A 去 B 时，如果 `scene2.json` 的 `transitions` 登记了 A → B 的片，就不走“起身 → 走路 → 坐下”，而是：

1. 底下所有家具保持 A 的静态画面，`#clip` 加载片子（等 `canplay`）；
2. 视频淡入 150ms 并播放（首帧就是 A 的画面，淡入看不出来）；
3. `ended` 时视频停在最后一帧，底下一步换成 B 的静态画面（坐进合成图、人物隐藏；B 是普通锚点就是她站在锚点上），这一步不做淡入淡出；
4. 视频淡出 150ms（尾帧就是 B 的画面），再按最新目的地继续。

播片期间状态变了不打断：片子播完再按最新目的地走（可能接着播下一段）。目的地不管是状态、出去逛还是 life（作息）定的都一样：去的地方登记了片就播片，没登记就走原流程。窗外的雨丝和晴天窗玻璃提亮层（`#sky`）在播片期间提到视频上面继续盖着。

**不播片、走原流程的情况**：没登记这对锚点；熄灯时（sleep / offline / 作息睡觉：静态的书桌被 CSS 压暗，片子是亮着灯画的，首尾帧对不上）；她没“定格”在 A 的静态画面上（比如 happy 时站在床边，首帧对不上）；happy / 递文件；`prefers-reduced-motion`；`roomDemo.settle()` / 进场（一步到位）；视频 `error`、2 秒内没 `canplay`、`play()` 被拒（这段片这次会话里不再试，开发者工具里看 `roomDemo.failedClips()`）。播到一半出错或卡住（片长 + 2 秒还没 `ended`）就直接切到 B 的画面。

`transitions` 每项：

```json
{ "from": "bed", "to": "desk", "clip": "clips/bed-to-desk.webm", "ms": 6000, "holdFrom": true, "via": "phone" }
```

| 字段 | 含义 |
|---|---|
| `from` / `to` | 锚点名；可以写 `"*"` 通配（不能两头都是 `*`、不能相同）。查找顺序：精确匹配 > `from: "*"` > `to: "*"`。同一对锚点只能登记一次 |
| `clip` | 视频文件，相对 `assets/room2/`，必须是 `.webm`、不能 `..` 跳出去；约定放 `clips/<from>-to-<to>.webm` |
| `ms` | 片长（毫秒）；播放超过 `ms` + 2 秒还没结束就当播完 |
| `holdFrom`（默认 `true`） | 播放期间底下保持 A 的画面；`false` 时淡入完底下就换成 B（片子中途出问题直接露出 B） |
| `via`（可选） | 片子里经过的中间动作（比如 `phone`：拿起手机看了一眼），只做记录 |

`npm test` 会校验字段、锚点引用，并检查登记的每个 `clip` 文件都在（`sceneClips` / `missingClips`，和组件图的检查一样）。

**片子规格**：

- 首帧必须和 A 的静态画面一致、尾帧必须和 B 的静态画面一致（同一张底图 + 同样的家具/合成图、同样的机位和光线，不能有推拉摇移）。静态画面就是 `--capture` 截出来的那几张（去掉气泡），或 `python3 tools/compose-room2.py --each` 拼出来的单张。
- WebM，VP9，1536×1024（和 `shell.png` 一样，页面用 `object-fit: fill` 铺满舞台），无音轨；建议 4–8 秒、24–30 fps，尾帧最好停一两帧再结束。
- **必须带色彩标记**：BT.709 矩阵和原色、sRGB 传递函数、limited range（`colorspace=bt709`、`color_primaries=bt709`、`color_trc=iec61966-2-1`、`range=tv`）。不带标记的 VP9 在 Electron 里比 PNG 亮一截（实测整体亮约 10 级灰度），淡入淡出时能看出明暗跳一下；带上之后首尾帧和静态图对得上（只剩压缩噪声）。用 `ffprobe -show_entries stream=color_space,color_transfer,color_primaries,color_range` 检查，四项都不能是 `unknown`。
- 截图里的雨、台灯光晕、睡觉的暗蓝层是 CSS 叠上去的，片子里不要画。

**怎么试**：把片子放进 `assets/room2/clips/`，在 `scene2.json` 的 `transitions` 登记，然后

```bash
cd apps/widget && npx electron . --room-demo --remote-debugging-port=9222
```

不开开发者工具也能让她挪地方：托盘 → 调试 →「房间：去窗边 / 去地毯上看书 / 去书桌 / 回床沿」（主进程推 `room:go`，房间页 `forceGo`，控制台里是 `roomDemo.go('window')`）。她走过去并一直留在那儿，压过作息、状态和自己出去逛，差事（被叫醒、起床按灯）照办；选「房间：她自己定去哪」或「恢复自动（跟随 DSH）」交还给作息。只记在内存里，重启挂件就没了。

挂件没有 Dock 图标和菜单栏，开房间页的开发者工具最稳的办法是远程调试：Chrome 打开 `chrome://inspect`，在房间页下点 inspect。控制台里 `roomDemo.clip('bed', 'desk')`：她先一步到 `bed` 的静态画面，再播 `bed → desk` 的片，播完留在 `desk`（闲着时按“出去逛”待 10 分钟；收到了 life 时按作息去该去的地方，`--room-demo` 的一天演示就是这样）。没登记、或者正熄着灯，会在控制台说一声并返回 `false`。`--room-demo` 一开始演示的是半夜睡觉（熄灯），先 `roomDemo.life(null)`、`roomDemo.state('idle')` 再试；演示脚本 12 秒后会推新的 life，在那之前或之后的白天时段试都行。`roomDemo.clipping()` 看正在播哪段、到了哪一步（`loading` / `playing` / `ending`），`roomDemo.settle()` 让正在播的片一步到位。`--capture` 截图前都会 `settle()`，不会截到视频帧。

没有真片子时可以用 ffmpeg 拿两张静态画面做个交叉淡入的假片试播放层，首尾帧天然对得上。静态画面是底图加合成图，按 `scene2.json` 的位置贴好，1536×1024。这条命令也是真片子转码时色彩标记的写法：

```bash
ffmpeg -loop 1 -t 2.5 -i bed.png -loop 1 -t 2.5 -i desk.png \
  -filter_complex "[0][1]xfade=transition=fade:duration=2:offset=0.5,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=iec61966-2-1:colorspace=bt709:range=tv" \
  -c:v libvpx-vp9 -b:v 4M -r 30 -an assets/room2/clips/bed-to-desk.webm
```

`-colorspace` / `-color_trc` 这类输出参数在 `-filter_complex` 后面不一定写进流里，用 `setparams` 写在滤镜链里最可靠。

### 走动

`room/lib/scene.mjs` 的 `planPath(scene, from, to, random)`：

- **有 `floor`（现在的场景）**：`planFloorPath`。一眼能走到（直线整段在地板里）就走直线，传了 `random` 时中点往旁边挪一点（`BEND`，长度的 5–12%）改成一道弧，人不会像尺子画的那样走；走不到就在 16 像素的地板网格上 A*（格子离地板边缘至少 22 像素），拉直，拐角换成圆弧（半径最多 90，切出地板就缩小）。起点或终点不在地板里（走到一半、站在边上）时先直线走进来。
- **没有 `floor`（旧场景）**：当前位置 → 最近的走廊/支路点（走到一半换目的地时把当前坐标投影到最近的线段上）→ 沿走廊（Dijkstra）→ 目标支路 → 站位。

页面按 `walkMotion()` 走：**起步加速、到站减速**（梯形速度，各 0.32 秒），中间每秒 180 像素；**远处走得慢**（一段路按“屏幕长度 ÷ depth”算实际距离，所以远处屏幕上走得慢、步子小）。高度随脚底 y 用 `depth` 实时变，朝向看当前这段的水平方向（水平分量不到三成的段沿用原来的朝向，不会上下走时来回翻）。`walk-1..4` 按走过的距离换（每 30 像素一帧，近大远小换算过），脚步和位移对得上；身体随步子上下起伏（`--bob`，身高的 1.4%）、微微摆动（`--tilt`，±1.4°），加速减速时跟着变小；转身时 `--facing`（`@property` 注册成数字）有 0.24 秒过渡，像转了个身；脚下有一团跟着身高缩放的影子。人物 `<img>` 是 `decoding="sync"`：换走路帧时不会有一帧空白（异步解码时 Chromium 偶尔会空几帧，录屏能看到她一闪一闪）。`prefers-reduced-motion` 时不起伏。**状态变化不打断正在走的路，只改目的地**（从当前位置重新规划）。

### 自由走动

有 `floor` 时她闲着会自己在房间里逛：

- 出门时 60% 去地板上随便一个点（`spot`：`randomSpot` 挑，离边缘够远、离她至少 220 像素），站 5–15 秒；其余去地毯、窗边、书架、床前这些有事可做的地方，待 40–100 秒。
- 逛完一处 75% 接着逛下一处，不然回床上歇 30–90 秒再出门。
- 目的地一直是 `spot` 时靠 `behavior.spotId` 区分“又一块空地”：页面挑个新点、把 `spot` 挪过去（`withSpot`），从她真正站的地方走过去；走到一半又换了空地就从当前位置改道，不会瞬移。
- 开发者工具里 `roomDemo.wander()` 马上去一块空地。

### 行为

`behaviorStep()` 是纯状态机（`test/scene.test.mjs` 用注入的时钟和随机数测）：

| 情况 | 目的地 | 样子 |
|---|---|---|
| idle / wait / offline | `bed` 歇 30–90 秒（`ROAM_DELAY_MS`，2026-11-09 从 45 秒–2 分钟改短），然后出门逛（见上面「自由走动」；没有 `floor` 时只去 `front` / `window` / `bookshelf` / `rug`，待 40–100 秒再回床），不连续去同一处；三成多的出门只是「路过」：去窗边站约 20 秒就回（`PASSBY_SHARE` / `PASSBY_STAY_MS`，`behavior.passby`）；刚回到 idle 重新计时 | 坐床沿 `bed-sit`；空地上站着 `sit-1`；出门时 `hug-knees` / `stand-back-up` / `sit-read` / 坐地毯看书 `rug-read` |
| sleep | `sleep` | 睡被窝 `bed-sleep`，熄灯、书桌压暗、暗蓝 |
| watch / translate | `desk` | 坐椅子背对镜头 `desk-sit` |
| 收到消息（`fish:chat-incoming`） | `phone`，最多等 60 秒 | 趴床玩手机 `bed-phone` |
| 回复到了（`fish:chat-reply`） | 回当前状态的位置 | 头顶气泡 8 秒 |
| happy / 递文件（`fish:translate-done`） | 原地 | 站在家具旁 `happy` / `done`（2.6 秒） |

优先级：看手机 > sleep > desk > happy 原地 > 出去逛 > 床。

### 跟着她的生活走（`fish:life`）

主进程每 60 秒拉一次桥插件的 `GET /desk-fish/life`（作息、在做什么、天气，格式见 [bridge-api.md](bridge-api.md)），`normalizeLife` 后推给房间页 `fish:life`；拿不到（Windows 上还没重启 DSH 时是 404、离线）就推 `null`，房间照上表只跟状态走。托盘第二行显示一句摘要（「白天 · 在看视频 · 晴」）。

房间页每走一步状态机，就用 `scene.mjs` 的 `lifeTarget(life, state)`（纯函数，`test/life.test.mjs` 里是表）改目的地：

| 情况 | 目的地 | v2 的样子 |
|---|---|---|
| 短期状态 watch / translate | `desk` | 照旧，**盖过 life** |
| 看手机等回复（收到消息到回复/60 秒） | `phone` | 照旧，盖过 life（半夜来消息也会起来看，开灯） |
| happy / 递文件、offline | 不管 | 照旧（happy 原地就是 life 定的那个地方） |
| 此刻在看视频 / 画图 / 调研 / 发东西（`life.live`，见下） | `desk` | 坐书桌，盖过作息（她在干活就开着灯） |
| 此刻在回话（`life.live.phase === 'replying'`） | `phone` | 趴床玩手机 |
| 作息 `sleep` | `sleep` | 睡被窝、熄灯、暗蓝 |
| 在发动态 / 回评论 / 写日记 | `desk` | 坐书桌 |
| 在看视频 | `phone` | 趴床玩手机 |
| 作息 `morning`，没在干别的 | 起床后 15 分钟内 `bed`，之后 `desk` | 坐床沿，坐够了自己去书桌 |
| 其它（发呆） | 有 `floor`：`FREE`，不改目的地，她自己逛（同上表 idle）；没有 `floor`：`rug` ↔ `window`，从 `activity.since` 起每 10 分钟换一次（v1 没有地毯就只有窗边） | 在房间里走走停停 / 地毯看书 / 站窗边看外面 |

- 状态里的 `sleep`（桥插件的意思是"不在醒来窗口里"）和 `wait`（角标）**不覆盖** life：有 life 时睡不睡看作息。作息说她醒着在发呆（`FREE`）时，行为状态机按 `idle` 走（`behaviorState`），她才会出门逛。
- 随机出门被 life 盖过；"坐够了"和"该换地方了"由 `lifeWakeAt` 定时，不用等下一次推送。
- 墙上时间按 `life.at` + 收到以后经过的时间算，每次推送校准（Mac 睡醒后主进程马上重拉）。
- `life.live`：主进程把 status 里还算数的 `fish.live`（见「状态表」下面那节）并进 life 一起推，`at` 换成那次 status 的 `at`；live 换了活、过期了才重推（空闲时约 5 秒一次，思考、浏览、回复和发帖时约 1 秒一次）。
  thinking / working / waiting / error 不在这里定目的地（thinking、working 已经是挂件状态 `watch` → 书桌）。live 过期的时刻由 `lifeWakeAt` 定时，不用等推送。
  没有 life（旧桥插件、拉不到）时不单独推 live，房间只跟挂件状态走。
- 灯和窗外（`lifeAmbience`）：她要去床上睡才熄灯；`weather.kind` 是 `rain` 才有雨丝，`clear` / `cloudy` 关雨，`unknown` 照旧下雨；晴天早上/白天窗外提亮（`#sky`：壳子图按 `scene2.json` 的 `ambient.sky` 窗玻璃多边形裁出来、`brightness(1.75)`），晴天晚上亮一点点，睡着不提亮。壳子底图本身画了雨，关掉的只是动画雨丝。

### 养成状态条（`fish:growth`）

![房间里的养成状态条（Mac 上 npx electron . --capture 的 widget-room-growth.png，假数据）](img/room-growth.png)

她的成长只来自她真实做过的事：主进程每 5 分钟拉一次桥插件的 `GET /desk-fish/growth`（等级、称号、进度、来了几天 / 看了几条 / 分享几次 / 日记几天 / 回了几句 / 画了几张 / 装了几个 skill / 改过几次口味、最近的回忆，怎么数见 [bridge-api.md](bridge-api.md)「GET /desk-fish/growth」），`lib/room.mjs` 的 `normalizeGrowth` 规整后推给房间页 `fish:growth`。没有喂食、清洁、生病，也不会倒退。拿不到（Windows 上还没重启 DSH 时是 404、离线）就推 `null`，房间不显示状态条。

- **什么时候出来**：**右键她**（站着的人物，或者她坐进去的那件家具；命中按姿势图的不透明像素，见下面「鼠标互动」），显示 8 秒。指针停在状态条上不收，离开 1.2 秒后收起；点状态条收起。2026-11-09 起悬停、左键都不再出状态条（悬停只有手型 + 描边，左键是戳她）。
- **内容**（舞台底部居中，只用 `textContent` 填，桥那边来的字不当 HTML）：第一行 `Lv.4` + 「称号」（还没有就是「刚搬进来」）+ 「还差 71 升级」；一条进度条（`progress`）；计数里不是 0 的按固定顺序、最多 6 项（`growthCountsText`：「来了 11 天 · 看了 37 条 · …」）；「最近：」+ 最近一条回忆（日记或聊天里她的话，桥那边已经截短、抹掉路径）。
- **庆祝**：主进程拿到成长后用 `growthNews(growth, 记录)` 比 `widget.json` 的 `growth`（`{ level, titles: [称号 id] }`）：等级比记着的高、或者有没记过的称号，就让她**开心一下**——`happy` 3 秒 + 气泡一句（`celebrationText`：「人家升到 Lv.5 啦！」「拿到新称号「第一次画自己」啦！」「升到 Lv.6 啦，还拿到「看满 100 条」！」），挂件和房间两个窗口都看得到；推给房间页的那份带 `celebrate: { text }`，状态条亮 6 秒、金边弹两下（同一句只亮一次）。然后把新的等级和称号并进记录写回 `widget.json`：**同一个里程碑只庆祝一次**，重启挂件也不会再来。
  - 第一次（`widget.json` 里还没有 `growth`）只把现在的记下来，**不庆祝**——不然一装上她会把以前拿到的都庆祝一遍。
  - 正在翻译、调试菜单锁定了状态、已经在开心（刚递完译稿）时先不庆祝、也不记，下一轮（5 分钟后）再说。
  - 记录只往上合并（等级取大、称号取并集）。
- 托盘第三行显示一句「Lv.4「陪老大一周」 · 还差 71 升级」。紧凑挂件这次不加养成显示（只有庆祝时的 happy 和气泡，用的是现有的样子）。
- `widget.json` 每次保存（挪挂件、改房间大小、记庆祝）都把 `x` / `y` / `room` / `growth` 一起写。
- 演示：浏览器直接打开（没有 `window.fish`）或 `?demo=1` 时用 `sampleGrowth` 的假数据；`?demo=1` 开头状态条亮 5 秒，睡醒（44.6 秒）时升一级：开心、气泡、状态条金边，每演示一轮升一级。开发者工具里 `roomDemo.growth(sampleGrowth数据)`、`roomDemo.currentGrowth()`、`roomDemo.growthBar(true/false)`（一直显示 / 收起，截图用）、`roomDemo.celebrate()`。

### 鼠标互动（2026-11-09）

计划和共识见 [room-interaction-plan.md](room-interaction-plan.md)。纯逻辑在 `room/lib/interact.mjs`（戳的计数、叫醒、反应片播法、台灯状态机、差事、亮屏文字、命中）和 `room/lib/sound.mjs`（音效），`test/interact.test.mjs` 直接测；`room.js` 只负责接指针事件、播片、画亮屏。硬约束：她不是实时骨骼动画，**所有反应都是提前做好的片子 + 气泡**，没有片子时一律退回现有循环 / 姿势图，功能照样能用。

![戳她：没有被戳片时播循环顶着，气泡「嘿嘿」](img/room-interact/poke.png)

- **命中**：`room.js` 在 `#stage` 上接 `pointermove` / `click` / `contextmenu`，把页面坐标换成舞台坐标（舞台是 `transform: scale`，按它在页面上的框换算），自己判断指到了什么：她 > 家具 > 没有。她按**当前姿势图的不透明像素**判断（第一次用到时把那张 `poses/<锚点>.png` 画到 canvas 取透明通道，缓存；取不到像素就退回矩形），家具按 `scene2.json` 的 `hotspots`。走路 / 过渡片播放中点她不理会、光标不变手型。元素本身都不接指针事件。
- **悬停**：手型光标 + 她身上 1 像素柔光描边（`#stage.hover-her` 下 `drop-shadow`，沿着透明通道就是她的轮廓）；指到家具的点击区域也是手型（`#stage.hover-spot`，`data-hover` 是哪件）。
- **左键她 = 戳**：播这一处的被戳片（`reactions`）——正放到 `peakMs` 停 0.5 秒再一格一格把 `currentTime` 拨回 0（Chromium 不支持负的 `playbackRate`），速度 0.8~1.2 随机，三成的机会只播前半（到一半就回去）；没登记就播 `actions` / `loops` 顶着。气泡按连戳次数「嘿嘿」→「痒」→「别戳啦」（两下相隔不到 8 秒算一串），单日超过 30 次换成不耐烦的（轮着说，不扣成长）。**反应片播放中再点完全忽略**：不计数、不换台词、不重播。躺着看手机（`wake`）时戳她：重播看手机的循环 +「等下，在回你消息呢」。
- **叫醒**：睡着时 10 秒内连戳 3 下才醒。前两下播睡觉处的被戳片（翻身拉被子；没有就睡觉循环）+「唔……」，翻身播着的那几下也算数（不重播）；第三下收掉片子走现有「睡觉 → 坐床沿」，到床沿播小动作 `bed-stretch`（`actions.bed` 里叫这个名字的，没有就跳过）、气泡「……叫我干嘛」、坐约 30 秒、「坐床沿 → 睡觉」躺回去，然后作息接管。这是一桩「差事」（`wakeErrand`）：一串临时压过作息的目的地，`room.js` 的 `step()` 用它覆盖 `behavior.destination`，到一处办完一步的事（说一句 / 小动作 / 按灯 / 坐一会）再去下一处；来消息时差事作罢。
- **右键她**：成长状态条 8 秒（见上一节）。
- **点家具**（`hotspots`，正式场景：台灯 `[332, 232, 86, 125]`、床头柜上的手机 `[838, 305, 60, 75]`、笔记本 `[420, 255, 150, 125]`、窗户用下雨的那块玻璃）：

  | 东西 | 反应 |
  |---|---|
  | 台灯 | 开 / 关：现有光晕 + 书桌压暗（`#stage.lamp-off`），「咔哒」。灯的状态机在 `interact.mjs`（`createLamp` / `lampRoutine` / `lampUserToggle` / `lampPress` / `lampTick`）：作息定的（睡觉 / 离线熄灯）+ 用户点的，**作息一切换（她入睡 / 醒来）用户设的就失效**——她在别处时你设的灯保持到下一次作息切换 |
  | 床头柜上的手机 | 亮 5 秒：时间 + 老大最近一条消息的前 20 字（主进程把 status 的 `chat.latest` 推成 `fish:chat-latest`；没有消息只显示时间），轻「叮」。她躺着看手机时手机在她手里，这块不响应 |
  | 笔记本 | 屏幕放大 5 秒：她当前任务的一句话（`life.live.detail` > 状态 watch「在忙呢」/ translate「在写译稿」），闲着显示一张「桌面」（CSS + 内联 SVG 的小鲸鱼壁纸）。无声 |
  | 窗户 | 切换窗外雨声（循环的滤波噪声），只在下雨（`data-rain="on"`）时有；天晴了雨声自动停 |
  | 书架、床、脚凳 | 这轮不做 |

  亮屏卡片是 `#phone-screen` / `#laptop-screen`（CSS / SVG 画，不用 AI 图），只在房间里显示，不进聊天记录。

  ![点床头柜手机：时间 + 老大最近一条消息；她看一眼](img/room-interact/phone-screen.png)
  ![点笔记本：她当前任务的一句话](img/room-interact/laptop-task.png)

- **她对你动家具的反应**：醒着时你开 / 关灯、点手机：播这一处的被戳片「看一眼」（没有就循环）+ 一句（`LAMP_LINES` / `PHONE_LINES`）。**她在书桌干活时你关灯**：气泡「黑着怎么干活」，伸手把灯按回来——有 `scene2.json` 的 `lamp` 片就播它、在 `toggleMs` 那一刻切灯，没有就等 0.6 秒直接亮。
- **「开灯干嘛」小剧情**（她睡着时你点亮台灯）：等 20~60 秒（随机）→ 现有「睡觉 → 坐床沿」→ 气泡「开灯干嘛？」→「床沿 → 书桌」→ 按灭（`lamp` 片 / 等一下）→「书桌 → 床沿」→「床沿 → 睡觉」。也是一桩差事（`lampErrand`）。10 分钟内再开灯她不起来：播翻身那段 + 气泡「……」，灯留着亮到她自然醒（作息切换时收回）；10 分钟后再开才重新演一遍。等着的时候你把灯关掉，小剧情取消。

  ![在书桌干活时被关灯：「黑着怎么干活」，马上按回来](img/room-interact/desk-lamp-off.png)

- **音效**（`room/lib/sound.mjs`，Web Audio 现场合成，零素材）：戳她「啾」（正弦上滑）、台灯「咔哒」（她自己按也响）、手机「叮」、窗户的雨声（循环低通噪声）。托盘菜单「房间音效」开关（`fish:room-sound`，记在 `widget.json` 的 `sound.enabled`，默认开），音量约 0.3，她睡着的作息时段减半，房间窗口不在前台（`blur` / `visibilitychange`）不出声；`prefers-reduced-motion` 不影响声音。AudioContext 在第一次点击里懒建（自动播放策略）。
- **留痕**：每次互动房间页调 `window.fish.interact(kind)`（`room:interact`），主进程攒着、去抖 3 秒后 `POST /desk-fish/interact`（见 [bridge-api.md](bridge-api.md)）；桥不在线就留着每分钟重试，退出前写进 `widget.json` 的 `interact`。桥那边每天前 10 次各计一点成长、每天汇总一句写进她的小本本。
- **动画优化**（B 线）：`LOOP_GAP_MS` 15~45 秒；`actions` 每处多段小动作随机轮换、不连播同一段，没登记照旧 `loops`；`ROAM_DELAY_MS` 30~90 秒；路过型事件见「行为」。
- **开发者工具**：`roomDemo.click(x, y)` / `rightClick(x, y)` / `hover(x, y)`（舞台坐标；`hovering()` 看现在指着什么，`at(x, y)` 看那一点是什么，`her()` 看她的命中框）、`roomDemo.poke()`、`roomDemo.tap('lamp' | 'phone' | 'laptop' | 'window')`、`roomDemo.lamp()` / `pokes()` / `errand()`、`roomDemo.sound(true/false)`、`roomDemo.chatLatest({ owner: '…' })`、`roomDemo.focused(false)`。无头验证用 `tools/clips/keyframes/probe-room.mjs` 调这些接口（见 [clips.md](clips.md)）。
- **还缺的片子**（代码都接好了，没有时退回循环）：6 段被戳 `clips/<锚点>-poke.webm`（`reactions`）、按台灯 `clips/desk-lamp.webm`（`lamp`）、9 段小动作（`actions`，含叫醒要的 `bed-stretch`），登记格式见 [clips.md](clips.md)。

### 浏览器直接打开（演示）

没有 `window.fish` 时由查询串驱动：`?state=sleep`、`?bubble=你好`、`?demo=1`（自动循环：去窗边 → 回床 → 收到消息 → 回复 → 睡觉 → 书架 → 书桌 → 地毯；然后按一天作息走一遍：下雨夜里睡觉 → 起床坐床沿、窗外亮 → 书桌 → 趴床看视频 → 地毯发呆 → 下雨了去窗边 → 晚上回评论 → 睡觉，每段约 12 秒，用 `sampleLife` 造的 life 走真实的推送路径）。Chrome 不允许 `file://` 页面加载 ES module 和 fetch，所以起个静态服务：

```bash
node tools/clips/keyframes/serve-room.mjs apps/widget 8765   # 带 Range 的静态服务器；python http.server 不支持 Range，webm 不能 seek，反应片「只播一半」要跳的镜像位置会跳不过去
open 'http://localhost:8765/room/index.html?demo=1'
```

Electron 里 `npx electron . --room-demo` 等价（主进程不轮询、页面自己演示）。开发者工具里可用 `roomDemo.state('watch')`、`roomDemo.incoming()`、`roomDemo.reply('…')`、`roomDemo.roam('rug', 5000)`、`roomDemo.settle()`（立刻走完、过渡和过渡片一步到位）、`roomDemo.behavior()`、`roomDemo.seated()`、`roomDemo.things()`（每件家具当前显示哪张图）、`roomDemo.sampleLife({ phase: 'morning', weather: 'clear', wakeAgoMs: 60000 })`、`roomDemo.life(null)`、`roomDemo.lifeTarget()`、`roomDemo.currentLife()`、`roomDemo.clip('bed', 'desk')` / `roomDemo.clipping()` / `roomDemo.failedClips()`（过渡片，见上面）。

### Electron 侧

- `openRoom()`：`BrowserWindow`（普通窗口，`minWidth` 320）加载 `room/index.html`，同一份 `preload.cjs`；关闭 `preventDefault` + `hide()`，退出时才真关；`resize` / `moved` 存进 `widget.json` 的 `room`。
- `send()` 同时推给挂件窗口和房间窗口（各自报过 ready 之后）：`fish:state`、`fish:bubble`、`fish:chat-incoming`、`fish:chat-reply`、`fish:writing-phase`、`fish:translate-done`、`fish:life`、`fish:growth`（`preload.cjs` 的 `onGrowth`，只有房间页订阅）、`fish:chat-latest`（老大最近一条消息，变了才推）、`fish:room-sound`（托盘音效开关）。房间页报 `room:ready`（`{ hasScene, hasSprites, demo, scene: 'v2' }`）后主进程立刻再推一次状态、音效开关、最近消息、成长和 life。房间页的互动走 `room:interact`（`window.fish.interact(kind)`）。
- 点挂件里的她 → `fish:open-room` → `openRoom()`；托盘「打开房间」；「打开 DSH」留在托盘。
- 页面先 `fetch('../assets/room2/scene2.json')`，不行再 `window.fish.sceneConfig()` 让主进程读；主进程还顺便给各 sprite 目录的清单，页面预加载就不用逐个目录试。
- `--smoke` 要房间页报 `hasScene` 且 `scene` 是 `v2`；`--capture` 截十张 `widget-room-{bed,desk,sleep,phone,reply,walking,rug,morning,rain-off,growth}.png`（morning、rain-off 推 `sampleLife`：早上刚起床坐床沿、晴天窗外亮；白天多云在窗边发呆、没有雨丝；growth 推 `sampleGrowth` 并让状态条一直亮着）。

### 已知限制

- 单独画的她（走路、站姿、窗边/书架/抱膝）和合成图里的她比例不完全一致：合成图里坐着的她比站位上坐下帧的她略大，淡入合成图时能看出人变大一点；要调就改 `scene2.json` 的 `baseHeight` / `depth` 或合成图的 `compositeScale`。
- 走路帧、坐下帧只有一组（朝右），向左走是镜像；床上换姿势没有过渡帧，直接交叉淡入淡出（登记了过渡片的除外）。
- 过渡片是整段播完的：播放中状态变了要等它播完才动；片子不预加载（本地文件，`canplay` 很快），第一次播之前没有缓存。
- 房间窗口里暂时不能点手机说话、不能拖 PDF：用挂件或托盘。

## 跟她说话

选择托盘或右键菜单的「跟她说话…」，挂件窗口底部会弹出输入框。输入框属于 No-drag region（不可拖动区域），可以正常输入、选字和点击。Enter 发送，中文输入法组合输入期间不提交；Esc 或 × 收起输入框。发送期间防止重复提交，失败时保留草稿并在气泡显示错误。

发送路径：`renderer.js` → `window.fish.say(text)` → `ipcMain.handle('fish:say')` → `POST /desk-fish/say`，请求体为 `{ text }`。主进程验证文本类型、空白和 2000 字符上限，携带钥匙；HTTP 错误、`ok: false`、无效响应、超时或网络错误都返回错误提示。

收到 `{ ok: true, sessionId }` 后，主进程立即发 `fish:chat-incoming`。经典原画先惊讶一秒、再低头看手机。三维啾啾沿用同一次状态读取，读信后查资料可暂时收起手机，写回信后才笑，房间里她走去趴在床上玩手机，直到回复到达或满 60 秒。成功发送后的下一次状态轮询不会重复启动同一阅读动作。

桥插件带 `fish.live` 时，她**开始回话**（`phase: 'replying'`：读挂件来信 `inbox/<id>.json`、写 `聊天原文.md`）也会接上这段看手机：没在演看手机就发一次 `fish:chat-incoming`，同一次回话（同一个 `since`）只接一次；正在演（刚发出去、或 B 站私信刚到）就不重复。她的回复照旧从下面的 `chat.latest` 来。

主进程空闲时每 5 秒读取 `GET /desk-fish/status`。在思考、浏览、回复或发帖时改为每秒一次，挂件留言发送成功后也会主动刷新。继续用 `lib/state.mjs` 的 `mapStatus` 映射既有状态，并消费可选的 `chat` 字段：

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

- 轻点三维啾啾的头部让她回应，点身体或经典原画打开房间。移动超过 4 像素算拖动，也可拖动窗口里的空白处。
- 右键或托盘打开菜单：显示/隐藏、跟她说话、打开房间、打开 DSH、翻译 PDF、立即刷新状态、调试和退出。
- 房间窗口显示着的时候挂件自动藏起来（她在房间里，桌上就不再站一个），关掉房间（其实是藏起来）再回来；自己点过「隐藏啾啾」藏掉的不碰，房间开着时点「显示啾啾」也能提前叫回来（2026-11-10）。
- 将 PDF 放到角色身上，或通过菜单选 PDF，调用 `packages/pdf-translate`。一次只翻一份。
- 翻译时换成 `write.png`（坐在小桌前写字），阶段改变时轻轻顿一下。渲染层不订阅 `fish:progress`，不显示进度条或数字；原有 `onProgress` 保留兼容。
- 真正成功时通过 `fish:translate-done` 换成 `done.png` 递出文件，同时显示「翻好了」，整个动作 2.6 秒。随后回 idle，下一次轮询恢复桥插件状态，并在 Finder 里选中结果。
- 翻译模块加载失败时仍用三秒假实现，明确提示「翻译模块还没接上」；假实现或失败不会递文件。错误以气泡显示。

## 文件与进程通信

`main.mjs` 管理窗口大小和位置、托盘、桥请求、翻译、演示及截图。`preload.cjs` 在 Context isolation（上下文隔离）开启、Node integration（Node 集成）关闭的渲染层中提供受限接口。

新增的 IPC（进程间通信）接口为：

- 主 → 渲染：`fish:chat-incoming` / `onChatIncoming(cb)`、`fish:chat-reply` / `onChatReply(cb)`、`fish:open-chat` / `onOpenChat(cb)`。订阅均可取消。
- 渲染 → 主：`fish:say` / `say(text)`，通过 `invoke` 返回 `{ ok, sessionId }` 或 `{ ok: false, error }`；`fish:open-room` / `openRoom()` 打开房间窗口；`fish:scene-config` / `sceneConfig()` 返回校验过的 `scene2.json` 和 sprite 清单；`room:ready` / `roomReady({ hasScene, hasSprites })` 房间页的握手；`room:interact` / `interact(kind)` 房间里的一次互动（主进程去抖后上报桥插件）。
- 主 → 房间页（2026-11-09）：`fish:chat-latest` / `onChatLatest(cb)` 老大最近一条消息 `{ at, owner, fish }` 或 `null`；`fish:room-sound` / `onRoomSound(cb)` 音效开关 `{ enabled }`。

原有的 `fish:state`、`fish:bubble`、`fish:progress`、`fish:writing-phase`、`fish:translate-done`、打开 DSH、放 PDF、菜单、调试和拖动接口保留。状态仍由调试锁定 > 本地翻译临时状态 > 桥轮询结果决定。

`lib/room.mjs` 不依赖 Electron，负责消息时间戳判断、气泡截断、不重复的随机挑选（房间页的出门目的地用它）、`fish.live` 的规整、新鲜度（`normalizeLive` / `activeLive`），以及养成的规整、状态条文字和「同一个里程碑只庆祝一次」（`normalizeGrowth` / `growthNews` / `celebrationText`）；`room/lib/scene.mjs` 负责房间场景的 `scene2.json` 校验、近大远小、路径规划、走动插值、合成图替换和行为状态机。`test/room.test.mjs`、`test/sprites.test.mjs`、`test/scene.test.mjs` 测试这些边界；`test/animation.test.mjs` 和 `test/scene.test.mjs` 使用 Test double（测试替身，在 `test/harness.mjs` 里：可控时钟、假 DOM、`BrowserWindow` 替身）执行实际主进程、挂件渲染层和房间页代码，覆盖翻译、消息生命周期、发送错误、`widget.json` 兼容、演示、房间窗口和多窗口推送；`test/live.test.mjs` 覆盖 `fish.live`（轮询、气泡去重、接上看手机、推给房间页、房间往哪走）。`test/growth.test.mjs` 覆盖养成（轮询、第一次只记不庆祝、同一个只庆祝一次、重启后不重复、状态条的内容和显示收起、演示）。`lib/tray-icon.mjs` 保留原有托盘模板图标。

开发者工具里可调用 `showBubble('…')`、`hideBubble()`、`setFishState('sleep')`、`roomDemo.incoming()`、`roomDemo.reply({ fish: '收到啦' })`。

## 状态表

挂件和房间场景共用这张表。桥插件 `GET /desk-fish/status` 的响应经 `apps/widget/lib/state.mjs` 的 `mapStatus(json, prevNote, { seenLive })` 变成 `{ state, badge, bubble }`：

| 条件 | 挂件状态 | 样子 |
|---|---|---|
| 拿不到（连不上、超时 5 秒、非 2xx、不是 JSON）、`ok !== true`、没有 `fish` 对象 | `offline` | 整体变灰、左上角断线插头 |
| `fish.live` 还算数、不是 `idle`（下一节）：thinking / working / watching / drawing / researching / posting | `watch` | 抱着平板（**盖过** `fish.state`，`sleep` 也一样） |
| `fish.live` 是 replying | `idle` | 看手机由 `fish:chat-incoming` 接上（见「跟她说话」） |
| `fish.live` 是 waiting | `idle` + 角标 | 头顶"!"：在等你批准 / 回答 |
| `fish.live` 是 error | `idle` | 气泡说一句「这一轮出错了」 |
| `fish.state === 'sleep'` | `sleep` | 闭眼、慢呼吸、zzz 往上飘 |
| `fish.state` 是 `watching` 或 `busy` | `watch` | 抱着平板 |
| `fish.state === 'awake'`（以及不认识的状态） | `idle` | 站着微笑、轻微呼吸 |
| `plans` 里有 `status: 'pending'` | 叠加 `wait` | 头顶红色"!"角标一跳一跳 |
| `fish.lastLog.note` 和上次弹过的不同（首尾空白不算） | 弹气泡 | 少女上方的白色气泡，6 秒后淡出 |
| 主进程：翻译中 | `translate` | 坐在小桌前写字，换纸阶段轻轻顿一下 |
| 调试菜单切到开心 | `happy` | 举手欢呼、小幅跃动、小星星 |
| 主进程：翻译成功 | `happy` + 临时递文件姿势 | 举着打勾的译稿递出来、气泡"翻好了"；2.6 秒后回到 `idle`，下一次轮询恢复 DSH 状态 |

### 她此刻在干什么（`fish.live`）

新的桥插件订阅 DSH 的会话事件，在 status 里多给一个 `fish.live = { phase, tool, detail, since, at }`（格式见 [bridge-api.md](bridge-api.md#fishlive实时状态)）。
`fish.state` 是看日志猜的（日志 10 分钟内 → busy / watching），`live` 是她这一刻真在干的活，所以新鲜的时候优先用它：

- **新不新鲜**（`lib/room.mjs` 的 `activeLive`，主进程和房间页共用）：`idle`（回合结束）不算，交给 `fish.state`；thinking / error 要最后一条事件在 2 分钟内；跑工具和等你的阶段（DSH 跑工具时不发事件，调研、看视频、画图都要几分钟）认 30 分钟。主进程拿 status 自己的 `at` 比（两边都是 Windows 的钟），Mac 的钟快慢不影响。
- **表情**：上表。只用现有的表情和画面。她在干活就不显示睡觉（半夜被老大私信叫醒回话也算醒着）；回合一结束（`idle`）或 live 过期，`sleep` 照旧。
- **气泡**：`detail`，只在 watching / drawing / researching / posting / waiting / error 时弹（「在看 BV1o1xC6DEAa」「在画：趴在书桌上睡着」「在调研：帮我装个 PDF 技能」），thinking / working 太碎不弹，replying 交给看手机和回复气泡。10 分钟内弹过的同一句不再弹（主进程记最近 8 句）；看手机时不插 live 的气泡（这次压下去的也算弹过了，免得过后补一句旧的）。
- **日志的 note**：live 用着的时候不弹，主进程也先不记它看过；她忙完（`idle`）再弹收工那句。
- **托盘**：状态行下面多一句「现在：在看 BV1o1xC6DEAa」（没有 detail 就是「在想事情」这类）。
- **房间**：live 并进 `fish:life` 推给房间页，看视频 / 画图 / 调研 / 发东西去书桌，回话去拿手机（见「跟着她的生活走」）。
- 旧桥插件没有 `live`、订阅不上（status 里没有这个字段）时一切照旧。

优先级：调试菜单锁定的状态 > 主进程临时状态（translate / happy / 短暂 idle）> 轮询结果。锁定时房间页也只跟锁定的状态走（`fish:life` 推 `null`，不然作息会压过它：白天锁成 sleep 她还坐在书桌前）；恢复自动时把作息推回去（2026-11-10）。`offline` 的原因（例如 `HTTP 404（桥插件没装？）`、
`连不上 127.0.0.1:57544（转发没开？）`）显示在托盘状态行和悬停提示里；睡觉时还会显示 `night.nextWakeText`。
排查 offline 的顺序见 [ARCHITECTURE.md](ARCHITECTURE.md) 的"转发断了"一节。

## 验证（2026-11-06，Mac 真机）

- 仓库根目录 `npm test`：145 项通过（删掉 SVG 小屋、壁纸、房间 v1 的用例之后；之前是 173 项）；`npm run check` 通过。
- `cd apps/widget && npm run smoke` → `smoke ok`（托盘有、房间读到 `assets/room2/scene2.json`、翻译模块已接上）。
- `npx electron . --capture=<目录>` 产出 13 张挂件图（拼图见本文开头）和 7 张 `widget-room-*.png`；房间七张逐张和 [room2-scene.png](img/room2-scene.png) 对过，只有走到一半那张因为截图时刻不同略有差别。
- 还没验证：接真实桥（Windows 上的桥插件）时发送与回复的联动、`--chat-demo` 之外的真实回话。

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

打出哪种包由三维素材决定。素材在私有仓，还原办法见 [ASSETS.md](ASSETS.md)。

| 四个运行模型（`docs/blender/tripo/` 三个、`room3d/scene/room.glb`） | 结果 |
|---|---|
| 都在 | 三维版。打完逐个核对，包里少一个就报错 |
| 都没有（公开检出） | 开头和结尾各警告一次，打只用经典原画的版本：没有三维啾啾和立体小屋入口，其余功能照常 |
| 只有一部分 | 报错退出并列出缺的文件，不打降级的包 |

`scripts/dist.mjs` 做两件事：

1. 把 `packages/pdf-translate/`（`index.mjs`、`translate.mjs`、`babeldoc_events.py`）复制到 `apps/widget/vendor/pdf-translate/`（已 `.gitignore`）。
   `main.mjs` 用 `lib/translator-path.mjs` 找翻译模块：`vendor/pdf-translate/index.mjs` 存在就用它（打包后），否则回退到 `../../packages/pdf-translate/index.mjs`（仓库里跑）。
2. 调 `@electron/packager` 打到 `dist/啾啾-darwin-<arch>/啾啾.app`：`name` 啾啾、`appBundleId` `com.lucian.desk-fish.widget`、`asar: false`（翻译模块要 spawn 包里的 `babeldoc_events.py`，文件得真实存在）、
   `Info.plist` 加 `LSUIElement=true`（没有 Dock 图标）；`test/`、`scripts/`、`dist/`、`node_modules/`、`*.md`、`package-lock.json` 不进包。

包里的布局：

| 包内路径 | 内容 |
|---|---|
| `啾啾.app/Contents/MacOS/啾啾` | 可执行文件（launchd 指向这里） |
| `啾啾.app/Contents/Resources/app/` | `main.mjs`、`preload.cjs`、`index.html`、`fish.css`、`renderer.js`、`lib/`、`room/`、`assets/`（sprite 和房间场景素材） |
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

**已经装着三维版时**，别在没有素材的检出里直接跑安装脚本：它会打出经典原画版并替换掉现有的 .app。先还原素材。选过的形象存在 `~/.desk-fish/widget.json`，换回三维版后照旧生效。

脚本做的事（可重复运行，每次整个替换）：

| 步骤 | 结果 |
|---|---|
| `npm run dist`（没装依赖会先 `npm install`） | `apps/widget/dist/啾啾-darwin-<arch>/啾啾.app` |
| 停掉旧的仓库模式服务 `com.lucian.desk-fish.widget`（在跑的话） | 它的 plist 改名为 `~/Library/LaunchAgents/com.lucian.desk-fish.widget.plist.disabled`，不再开机启动 |
| 停掉在跑的 `com.lucian.desk-fish.widget.app` 和手动打开的啾啾 | 替换 .app 前先退出 |
| `ditto` 复制 .app | `~/Applications/啾啾.app` |
| 复制 `mac/launchd/com.lucian.desk-fish.widget.app.plist`（把模板中的用户目录换成当前 `$HOME`） | `~/Library/LaunchAgents/com.lucian.desk-fish.widget.app.plist`：RunAtLoad、KeepAlive（SuccessfulExit=false，自己点"退出"不会被拉起来；崩了会），日志 `~/.desk-fish/logs/widget.log` |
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
