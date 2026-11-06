# 桌面挂件（apps/widget）

挂件分两块：**挂件 = 紧凑版的她**（250×310 透明置顶小窗，只有人物、状态、气泡、说话），**房间 = 独立的分层动画场景**（点她打开一个普通窗口，她在夜景房间里走动、坐下、躺着看手机，见下文「房间场景」）。两边共用主进程推的状态。

挂件默认是紧凑模式；托盘还能切到「小屋模式」（旧的 420×320 蓝白 SVG 小屋）和「壁纸房间」（备选方案，把桌面壁纸换成夜景房间图、她贴在壁纸上）。位置、模式和房间窗口的大小位置保存在 `~/.desk-fish/widget.json`（`mode` 是 `compact` / `room` / `wallpaper`，`room` 字段是房间窗口的 `{ x, y, width, height }`），旧的 `{ x, y }` 文件仍能读取，未指定模式时默认紧凑。

人物是 AI 生成的 8 张 PNG sprite（`apps/widget/assets/sprites-v2/`，透明底，约 330×410），按状态换图；房间、气泡、zzz、角标、断线插头这些叠加层仍是 Inline SVG（内联矢量图）和 CSS animation（样式动画）。
房间、家具、气泡、zzz、角标、断线插头这些仍是 Inline SVG（内联矢量图）与 CSS animation（样式动画），没有远程图片或新增依赖。

![小屋模式各状态（Electron 截图）](img/widget-room.png)

上图是旧 SVG 小屋模式在 Mac 上 `npx electron . --capture=…` 的真实 Electron 截图拼图（2026-11-05）：待机、睡觉、看平板、写字、看书、坐床、拿手机、回话气泡、输入框、夜景、紧凑模式、递文件。旧的紧凑模式预览仍在 [widget-states.png](img/widget-states.png)。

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
npx electron . --mode=wallpaper                      # 壁纸房间模式启动（不改 widget.json 里记住的模式，但之后切模式会存）
npm run smoke -- --mode=wallpaper
npx electron . --capture=/tmp/shots --mode=wallpaper # 只截壁纸那组（+ 房间场景七张）
npx electron . --room-demo                           # 启动直接开房间窗口并自动演示（去窗边、回床、收到消息、回复、睡觉、书架、书桌、地毯）
```

- `--smoke` 等待角色和房间初始化后打印 `smoke ok`，10 秒未收到就失败退出。它还会藏着开一个房间窗口，等房间页的 `room:ready`（`hasScene` 必须为真且 `scene` 是 `v2`，即 `assets/room2/scene2.json` 读到并校验通过）。
- `--room-demo` 启动直接打开房间窗口（带 `?demo=1`），页面自己循环演示，不轮询桥、不存窗口位置。
- `--state=<state>` 锁定 idle / sleep / watch / translate / wait / happy / offline；在托盘的调试菜单中恢复自动。
- `--translate=<pdf>` 启动后直接翻译。`--skip-translation`、`DESK_FISH_SKIP_TRANSLATION=1` 和托盘里的离线翻译开关仍有效。
- `--chat-demo` 在启动 1.2 秒后模拟消息，3 秒后模拟回复，分别记录 `[chat-incoming]` 与 `[chat-reply]`。演示锁定 idle，不发送网络留言，也不覆盖保存的窗口偏好；正常状态轮询仍可运行。
- `--capture=<目录>` 强制小屋模式，通过真正的 `capturePage`（页面截图）生成各状态 PNG 后退出，不需要系统屏幕录制权限。它保留原七种状态、`idle-bubble`、`translate-writing`、`translate-done`、`sleep-wait`，增加 `idle-browse`、`idle-window`、`idle-bed`、`idle-stretch`、`phone-reading`、`chat-reply`、`chat-input`、`night` 和 `compact`，然后切到壁纸模式截 `wallpaper-idle`、`wallpaper-sleep`、`wallpaper-desk`、`wallpaper-phone`、`wallpaper-reply` 五张（窗口铺满主屏，壁纸图画在 `html` 背景上，只有截图时才这样），最后打开房间窗口截 `room-bed`、`room-desk`、`room-sleep`、`room-phone`、`room-reply`、`room-walking`（走到一半）六张。加 `--mode=wallpaper` 只截壁纸五张和房间六张。文件名为 `widget-<名称>.png`，截图不会覆盖保存的位置和模式。
- `--mode=room|compact|wallpaper` 指定启动模式，盖过 `widget.json` 里记住的；smoke 和 capture 也认。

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

- **尺寸**：紧凑模式人物高约 250 px；小屋模式 `#fish` 是 132×148.5 的占位（`lib/room.mjs` 的 `ANCHORS` 按它算），人物高约 150 px，贴底居中（`object-fit: contain`）。
- **换图**：直接覆盖 `assets/sprites-v2/<名字>.png`（保持透明底、人物贴底、比例接近 4:5）就行；改映射只动 `lib/sprites.mjs`，`test/sprites.test.mjs` 会检查每个状态都落到存在的文件。
  `assets/sprites/` 是头小一点的第一版，留作备选，没有接线。
- **去掉的动画**：眨眼、发饰摆动、手臂挥动、笔迹逐行出现这些只对 SVG 子元素有效的动画都没了；呼吸、走路起伏、递文件位移、看手机位移改成作用于整张图的 `transform`。
- **smoke**：`fish:ready` 要等 `idle.png` 解码完（或 3 秒超时）和 `anchors.json` 读完再发，`hasFish` 是 `naturalWidth > 0`，`hasRoom` 是 `#room-desk` 里有东西，`hasAnchors` 是锚点文件读到了；`--smoke` 前两者都要为真，`--smoke --mode=wallpaper` 还要第三个。

## 房间场景（apps/widget/room/）

![房间场景 v2（Mac 上 npx electron . --capture 的真实截图）](img/room2-scene.png)

上图是 Mac 上 `npx electron . --capture=/tmp/shots` 截的七张 `widget-room-*.png`（坐床沿待机、睡被窝、趴床玩手机、回复气泡、坐桌前、坐地毯看书、走廊上走），目标效果是 [room2-preview.png](img/room2-preview.png)（`python3 tools/compose-room2.py --each` 拼的）。

房间是一个**纯网页**（零依赖，不用打包）：`room/index.html` + `room/room.css` + `room/room.js`（ESM）+ `room/lib/scene.mjs`（纯函数，`test/scene.test.mjs` 直接测）。Electron 的房间窗口（`main.mjs` 的 `openRoom()`，普通窗口、有标题栏、可缩放、默认 960×640、关闭只是隐藏）和浏览器都能打开。

现在默认是 **v2 组件化**（旅かえる / 猫咪后院的做法）：同一画风的房间底图 + 一件件“空家具”组件 + “家具 + 她”的合成图，她坐到某件家具上时整块换掉那件家具，人和家具的互动是画出来的，不是贴上去的。布局全在 `assets/room2/scene2.json`。旧版 v1（一张写实夜景画 + 遮挡多边形 + 贴纸人物，`assets/room/scene.json`）还在，页面加 `?scene=v1` 切回去调试，见本节末尾。

### 层次（v2）

舞台固定 1536×1024（和 `shell.png` 一样），按窗口大小等比缩放（`transform: scale`，letterbox 是深色底）。

| 层 | 元素 | 做什么 |
|---|---|---|
| 底图 | `<img id="bg">` | `assets/room2/shell.png`：摆好家具的完整卧室 |
| 窗外的雨 | `#rain`（z 5） | `ambient.window.polygon` 里 48 条雨丝循环下落；在所有家具后面 |
| 物件 | `#things` 里每件家具一个 `.thing`，加上人物 `#actor` | 都用**底边中点** `--x`/`--y` 定位；z-index = 10 + 底边 y（y 越大越靠前），`flat: true` 的（地毯）固定 1 永远垫底。每件家具里两张 `<img class="layer">` 交替做 0.4 秒交叉淡入淡出（空家具 ↔ 合成图），`--s` 是缩放；人物也是两张 `<img>` 交替淡入淡出，高度 `--h` 随脚底 y 近大远小 |
| 过渡片 | `<video id="clip">`（z 1900） | 铺满舞台的整间房视频，平时透明；登记了 A → B 的过渡片时淡入播放，见下面「过渡片」 |
| 台灯 | `#lamp`（z 2001） | `ambient.lamp` 的 `radial-gradient` 光晕轻微呼吸；sleep/offline 熄灭，同时 `#stage.lamp-off` 把 `desk` 组件（含坐桌前的合成图）用 CSS filter 压暗 |
| 氛围 | `#night`、`#stage.offline` | sleep 整体叠 25% 暗蓝；offline 整体 `grayscale(1)` |
| 气泡 | `#bubble` | 人物头顶，走路时跟着人；坐进合成图时放在合成图顶上 |

组件图和空家具都盖在底图上同一个位置：空家具图和底图那件家具一模一样（所以换来换去家具不跳位），合成图和空家具同尺寸、同 bbox。`prefers-reduced-motion` 时关掉雨、呼吸、走路/坐下帧和所有淡入淡出。

### 合成图替换

锚点带 `composite` 时，那件家具和她是一张图：

- **到达**：沿走廊走到这个锚点的**站位**（支路末端；没有支路就是最近的走廊点。锚点自己的 `x,y` 是家具的底边中点，她不会走进床里）→ 在站位播 `sit-1..4`（8 fps）→ 家具淡入合成图（`compositeScale`）、人物同时淡出。
- **离开**：合成图淡出换回空家具，同时在站位淡入站姿（`sit-1`）→ 0.4 秒后再走。
- **同一件家具换姿势**（坐床沿 → 睡被窝 → 趴着玩手机，三个锚点站位相同）：不起身，两张合成图直接交叉淡入淡出。
- **happy / 递文件**：要单独画她的表情，先换回空家具、在站位显示 `happy` / `done`；之后状态让她留在这里就再坐回去。
- 不带 `composite` 的锚点（`window` / `bookshelf` / `front`）照 v1：走到锚点，坐姿（`sit-*` / `hug-*`）先播坐下帧再换成锚点的 `sprite`，离开倒放。

下一步做什么由 `scene.mjs` 的 `nextSeatAction(scene, { anchor, seated }, target, { hold })` 决定（`unseat` / `walk` / `seat` / `swap` / `none`），页面每做完一步再问一次；过渡期间状态变了不打断，做完按最新目的地继续。

### scene2.json 每个字段

坐标都是 `shell.png` 的像素。改完 `python3 tools/compose-room2.py --each /tmp/room2.png` 看一眼（需要 Pillow；不带 `--each` 画走廊和锚点），`npm test` 会校验（图都在、引用都对、走廊连通）。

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
| `walk.corridor` / `walk.spurs.<锚点>` | 地板走廊路点、从走廊到锚点（站位）的支路；支路第一个点必须正好是走廊上的点 |
| `ambient.window.polygon` / `ambient.lamp` | 下雨范围；台灯光晕中心和半径 |
| `animations`（可省略） | 走路/坐下帧；省略时用 `walk-1..4`（6 fps）和 `sit-1..4`（8 fps），`sit-1` 也是站姿 |
| `transitions`（可省略） | 过渡片登记表，见下面「过渡片」；现在是空数组 |

挂件用到的锚点名：`bed`（待机）、`sleep`、`desk`、`phone`，偶尔去的 `front` / `window` / `bookshelf` / `rug` 按场景里有哪些来（`roamTargets(scene)`）。

### 怎么加一件家具

1. 画两张同尺寸、同 bbox 的图放进 `assets/room2/`：空家具 `sofa-empty.png`（和底图那件家具一致）、她坐在上面的合成图 `sofa-sit.png`。
2. `scene2.json` 加一行组件：`{ "name": "sofa", "image": "sofa-empty", "x": …, "y": …, "scale": … }`。
3. 加一个锚点：`"sofa": { "component": "sofa", "composite": "sofa-sit", "x": …, "y": … }`，再在 `walk.spurs` 里给它一条从走廊到站位的支路。
4. `python3 tools/compose-room2.py --each` 看效果、`npm test` 校验；想让她闲着时也去，把名字加进 `scene.mjs` 的 `ROAM_TARGETS`。

### 过渡片（视频过渡）

“收到消息 → 手机亮 → 拿起来看 → 起身去电脑”这种连贯动作，用图片交叉淡入淡出拼出来很生硬。做法是：**停留用静态图，过渡用一段整间房的短视频**（AI 图生视频，首尾帧约束）。从锚点 A 去 B 时，如果 `scene2.json` 的 `transitions` 登记了 A → B 的片，就不走“起身 → 走路 → 坐下”，而是：

1. 底下所有家具保持 A 的静态画面，`#clip` 加载片子（等 `canplay`）；
2. 视频淡入 150ms 并播放（首帧就是 A 的画面，淡入看不出来）；
3. `ended` 时视频停在最后一帧，底下一步换成 B 的静态画面（坐进合成图、人物隐藏；B 是普通锚点就是她站在锚点上），这一步不做淡入淡出；
4. 视频淡出 150ms（尾帧就是 B 的画面），再按最新目的地继续。

播片期间状态变了不打断：片子播完再按最新目的地走（可能接着播下一段）。窗外的雨在播片期间提到视频上面继续下。

**不播片、走原流程的情况**：没登记这对锚点；她没“定格”在 A 的静态画面上（比如 happy 时站在床边，首帧对不上）；happy / 递文件；`prefers-reduced-motion`；`roomDemo.settle()` / 进场（一步到位）；视频 `error`、2 秒内没 `canplay`、`play()` 被拒（这段片这次会话里不再试，开发者工具里看 `roomDemo.failedClips()`）。播到一半出错或卡住（片长 + 2 秒还没 `ended`）就直接切到 B 的画面。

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

挂件没有 Dock 图标和菜单栏，开房间页的开发者工具最稳的办法是远程调试：Chrome 打开 `chrome://inspect`，在房间页下点 inspect。控制台里 `roomDemo.clip('bed', 'desk')`：她先一步到 `bed` 的静态画面，再播 `bed → desk` 的片，播完留在 `desk`（闲着时按“出去逛”待 10 分钟）。没登记会在控制台说一声并返回 `false`。`roomDemo.clipping()` 看正在播哪段、到了哪一步（`loading` / `playing` / `ending`），`roomDemo.settle()` 让正在播的片一步到位。`--capture` 截图前都会 `settle()`，不会截到视频帧。

没有真片子时可以用 ffmpeg 拿两张静态画面做个交叉淡入的假片试播放层，首尾帧天然对得上。静态画面是底图加合成图，按 `scene2.json` 的位置贴好，1536×1024。这条命令也是真片子转码时色彩标记的写法：

```bash
ffmpeg -loop 1 -t 2.5 -i bed.png -loop 1 -t 2.5 -i desk.png \
  -filter_complex "[0][1]xfade=transition=fade:duration=2:offset=0.5,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=iec61966-2-1:colorspace=bt709:range=tv" \
  -c:v libvpx-vp9 -b:v 4M -r 30 -an assets/room2/clips/bed-to-desk.webm
```

`-colorspace` / `-color_trc` 这类输出参数在 `-filter_complex` 后面不一定写进流里，用 `setparams` 写在滤镜链里最可靠。

### 走动

`room/lib/scene.mjs` 的 `planPath(scene, from, to)`：当前位置 → 最近的走廊/支路点（走到一半换目的地时把当前坐标投影到最近的线段上）→ 沿走廊（Dijkstra，图很小）→ 目标支路 → 站位。`walkPosition()` 按每秒 180 舞台像素匀速插值，高度随脚底 y 用 `depth` 实时变（近大远小），朝向看当前这段的水平方向（竖直段沿用上一段）；向左走 `scaleX(-1)`。页面用 `requestAnimationFrame` 每帧更新位置、z-index 和 `walk-1..4`（6 fps）。**状态变化不打断正在走的路，只改目的地**（从当前位置重新规划）。

### 行为

`behaviorStep()` 是纯状态机（`test/scene.test.mjs` 用注入的时钟和随机数测）：

| 情况 | 目的地 | v2 的样子 |
|---|---|---|
| idle / wait / offline | `bed`；每 2–5 分钟随机去 `front` / `window` / `bookshelf` / `rug` 之一（场景里有的）待 1–2 分钟再回床，不连续去同一处；刚回到 idle 重新计时 | 坐床沿 `bed-sit`；出门时 `hug-knees` / `stand-back-up` / `sit-read` / 坐地毯看书 `rug-read` |
| sleep | `sleep` | 睡被窝 `bed-sleep`，熄灯、书桌压暗、暗蓝 |
| watch / translate | `desk` | 坐椅子背对镜头 `desk-sit` |
| 收到消息（`fish:chat-incoming`） | `phone`，最多等 60 秒 | 趴床玩手机 `bed-phone` |
| 回复到了（`fish:chat-reply`） | 回当前状态的位置 | 头顶气泡 8 秒 |
| happy / 递文件（`fish:translate-done`） | 原地 | 站在家具旁 `happy` / `done`（2.6 秒） |

优先级：看手机 > sleep > desk > happy 原地 > 出去逛 > 床。

### 浏览器直接打开（演示）

没有 `window.fish` 时由查询串驱动：`?state=sleep`、`?bubble=你好`、`?demo=1`（自动循环：去窗边 → 回床 → 收到消息 → 回复 → 睡觉 → 书架 → 书桌 → 地毯）、`?scene=v1`（旧版）。Chrome 不允许 `file://` 页面加载 ES module 和 fetch，所以起个静态服务：

```bash
cd apps/widget && python3 -m http.server 8765
open 'http://localhost:8765/room/index.html?demo=1'
```

Electron 里 `npx electron . --room-demo` 等价（主进程不轮询、页面自己演示）。开发者工具里可用 `roomDemo.state('watch')`、`roomDemo.incoming()`、`roomDemo.reply('…')`、`roomDemo.roam('rug', 5000)`、`roomDemo.settle()`（立刻走完、过渡和过渡片一步到位）、`roomDemo.behavior()`、`roomDemo.seated()`、`roomDemo.things()`（每件家具当前显示哪张图）、`roomDemo.clip('bed', 'desk')` / `roomDemo.clipping()` / `roomDemo.failedClips()`（过渡片，见上面）。

### Electron 侧

- `openRoom()`：`BrowserWindow`（普通窗口，`minWidth` 320）加载 `room/index.html`，同一份 `preload.cjs`；关闭 `preventDefault` + `hide()`，退出时才真关；`resize` / `moved` 存进 `widget.json` 的 `room`。
- `send()` 同时推给挂件窗口和房间窗口（各自报过 ready 之后）：`fish:state`、`fish:bubble`、`fish:chat-incoming`、`fish:chat-reply`、`fish:writing-phase`、`fish:translate-done`。房间页报 `room:ready`（`{ hasScene, hasSprites, demo, scene: 'v2' }`）后主进程立刻再推一次状态。
- 点挂件里的她 → `fish:open-room` → `openRoom()`；托盘「打开房间」；「打开 DSH」留在托盘。
- 页面先 `fetch('../assets/room2/scene2.json')`（`?scene=v1` 时是 `../assets/room/scene.json`），不行再 `window.fish.sceneConfig(版本)` 让主进程读；主进程还顺便给各 sprite 目录的清单，页面预加载就不用逐个目录试。
- `--smoke` 要房间页报 `hasScene` 且 `scene` 是 `v2`；`--capture` 截七张 `widget-room-{bed,desk,sleep,phone,reply,walking,rug}.png`。

### 已知限制

- 单独画的她（走路、站姿、窗边/书架/抱膝）和合成图里的她比例不完全一致：合成图里坐着的她比站位上坐下帧的她略大，淡入合成图时能看出人变大一点；要调就改 `scene2.json` 的 `baseHeight` / `depth` 或合成图的 `compositeScale`。
- 走路帧、坐下帧只有一组（朝右），向左走是镜像；床上换姿势没有过渡帧，直接交叉淡入淡出（登记了过渡片的除外）。
- 过渡片是整段播完的：播放中状态变了要等它播完才动；片子不预加载（本地文件，`canplay` 很快），第一次播之前没有缓存。
- 房间窗口里暂时不能点手机说话、不能拖 PDF：用挂件或托盘。

### 旧版 v1（`?scene=v1`）

一张写实夜景画 `assets/room/wallpaper-night.png` + 人物 + 遮挡块：背景同一张图按 `occluders[].polygon` 裁一块（`clip-path`）盖在人物上面，只在 `over` 命中当前锚点或为 `*` 时显示。目标效果 [room-scene-preview.png](img/room-scene-preview.png)（`python3 tools/preview-scene.py --each`），云端 headless Chromium 截图 [room-scene-browser.jpg](img/room-scene-browser.jpg)。`scene.mjs` 的校验、走廊、行为函数对两种文件都能用（按有没有 `components` 分）。

| 层 | 元素 | 做什么 |
|---|---|---|
| 背景 | `<img id="bg">` | `wallpaper-night.png` 原图 |
| 人物 | `#actor` 里两张 `<img class="pose">` | 盒子就是脚底那个点（`--x`/`--y`），图从这个点向上长、`object-position: 50% 100%` 贴底居中、高度 `--h`；换姿势时两张图交替 0.4 秒交叉淡入淡出；走路帧和坐下帧直接换 src 不淡 |
| 遮挡 | `#occluders` 里每个 occluder 一个 `<div>` | 背景同一张图做 `background-image`、`clip-path: polygon(...)` 裁出家具那块盖在人物上面；只在 `over` 命中当前锚点或为 `*` 时显示，走路时只剩 `*` 的 |
| 环境 | `#ambient` | 窗玻璃多边形里 48 条雨丝循环下落（`clip-path` 限制在窗内）；台灯 `radial-gradient` 光晕轻微呼吸，sleep/offline 时熄灭并把画里的灯压暗；杯子上方三个小圆淡出上升 |
| 氛围 | `#night`、`#stage.offline` | sleep 整体叠 25% 暗蓝；offline 整体 `grayscale(1)` |
| 气泡 | `#bubble` | 头顶，走路时跟着人 |


| 字段 | 含义 | 调法 |
|---|---|---|
| `image` / `width` / `height` | 背景图和尺寸 | 换图要同步改尺寸、重标所有坐标 |
| `depth.floorFar` / `floorNear` / `far` / `near` | 近大远小：脚底 y 在 `floorFar` 处人物高度乘 `far`，在 `floorNear` 处乘 `near`，中间线性，外面夹住 | 窗边太小就把 `far` 调大 |
| `baseHeight` | 站在最近处的人物高度（像素） | 整体大小 |
| `anchors.<名>.x` / `y` | 脚底中点 | 她站哪 |
| `anchors.<名>.sprite` | 站在这里用哪张图（不带 .png），按 `sprites-room2` → `sprites-anim` → `sprites-v2` → `sprites-room` 找 | 换姿势 |
| `anchors.<名>.heightPx` | 固定高度，写了就不按 depth 算 | 躺姿、坐椅子这种和地板深度对不上的用它 |
| `anchors.<名>.flat` | 躺姿标记（现在只是说明用） | — |
| `anchors.<名>.flip` | `true` 时站定后水平翻转 | — |
| `walk.corridor` | 地板走廊的路点，所有走动沿它走 | 她穿家具了就加路点绕开 |
| `walk.spurs.<锚点>` | 从走廊某个点到锚点的支路；第一个点必须正好是走廊上的点 | 没有支路的锚点直接接最近的走廊点（`front`） |
| `occluders[].polygon` / `over` | 遮挡多边形、对哪些锚点生效（`*` 永远） | 椅背没挡住就调多边形 |
| `ambient.window.polygon` | 窗玻璃（下雨范围） | — |
| `ambient.lamp.x` / `y` / `radius` | 光晕中心和半径 | — |
| `ambient.mug.x` / `y` | 热气起点 | — |
| `animations.walk` / `sit` | 帧名、`fps`、`facing`（walk 朝右，向左走翻转） | 帧在 `assets/sprites-anim/`，同组帧要对齐到同一画布底部居中 |


## 小屋里的日常（旧的 SVG 小屋，托盘「小屋模式」）

- 房间有墙、地板、地毯、窗帘、床、书架、桌灯、书桌和放电话的小边桌。书桌复用原来的桌板、书本、纸张和笔形状，并放置平板。
- 白天窗外明亮，夜晚是深蓝天空、月亮和星星。本机时间 19:00–06:59 使用夜景，轮询时更新。睡眠时也切夜景并调暗房间。
- idle 时每隔 20–60 秒随机选择看书、看窗外、坐床沿晃腿或伸懒腰，避免连续重复同一动作。停留约 6.5 秒后回到房间前方。
- 角色在锚点之间用 Transform（几何变换）移动约 0.9 秒，行走时轻微上下起伏，向左走时翻转朝向；到达后恢复正面。
- sleep：横躺床上、盖被子、闭眼呼吸、显示 zzz。watch：坐在书桌前看平板。translate：坐在书桌前写字。happy：小幅跳跃和挥手。offline：房间与角色变灰、灯关闭、显示断线图标。
- wait 是独立头顶角标，可以叠加在睡眠、写字、阅读电话等动作上。
- 启用 Reduced motion（减少动态效果）时保留静态姿势并关闭行走和循环动画。

## 壁纸房间模式（备选）

> 2026-11-05 晚看过效果后决定改成上面的独立房间场景：壁纸模式换图 + 平移像贴纸，窗口永远置顶、家具没法遮挡她，融入感做不出来。这一节保留作备选，托盘里还能切。

参考视频里的效果：桌面壁纸就是一张夜晚蓝调的手绘房间（床、书桌、台灯、雨夜窗户），她小小地坐在壁纸的床上玩手机；给她发消息她就走过去拿起手机看，回复到了头顶冒气泡；也会走去书桌、窗边、书架。托盘「壁纸房间」切进去，「小屋模式」/「紧凑模式」切回来（窗口恢复原来的尺寸和位置）。

### 原理

- **壁纸**：`assets/room/wallpaper-night.png`（AI 生成，1536×1024）就是桌面壁纸本身，挂件不画房间。托盘「把房间设成壁纸」先把它复制到 `~/.desk-fish/wallpaper-night.png`（.app 升级后路径不会失效），再 `osascript -e 'tell application "System Events" to set picture of every desktop to "<绝对路径>"'`。只在你点菜单时设，不会自动改壁纸。
- **透明穿透窗**：壁纸模式下窗口铺满主显示器的整个 `screen.getPrimaryDisplay().bounds`（不是 workArea，壁纸是铺满全屏的），透明、无边框、置顶、所有桌面可见、不可拖。默认 `win.setIgnoreMouseEvents(true, { forward: true })`——鼠标事件穿透到下面的窗口和桌面，但 mousemove 仍转发给页面；渲染层在 `mousemove` 时判断指针是否落在人物 `#fish`、手机热区、输入框或正在显示的气泡上，是就 `fish:set-ignore-mouse(false)` 接住鼠标，离开就恢复穿透。所以点她能打开房间窗口、右键她有菜单、点热区弹输入框，其它地方照常点桌面图标。
- **锚点**：`assets/room/anchors.json` 记录人物在壁纸里各位置的归一化坐标。macOS 壁纸「填充屏幕」= 等比缩放到刚好盖住屏幕、居中、裁掉多的（CSS `background-size: cover`），`lib/wallpaper.mjs` 的 `mapAnchor(anchor, image, screen)` 按同样的算法把 0–1 坐标换算成屏幕逻辑像素的脚底中点和人物像素高度（Retina 的 2x 由系统处理，渲染层用 `window.innerWidth/innerHeight` 就是逻辑尺寸），`mapHotspot` 同理算热区矩形。渲染层把 `#fish` 的 `left/top` 用脚底中点和高度算出来，sprite `object-fit: contain; object-position: 50% 100%` 贴底居中。`display-metrics-changed`（换显示器、改分辨率）时主进程重新铺满并发 `fish:screen`，渲染层重算。

### anchors.json 字段

```json
{
  "image": "wallpaper-night.png", "width": 1536, "height": 1024,
  "anchors": { "bed": { "x": 0.21, "y": 0.8, "height": 0.26, "sprite": "sit-bed", "flip": false } },
  "hotspots": { "phone": { "x": 0.9, "y": 0.43, "w": 0.05, "h": 0.04 } },
  "style": { "comment": "压暗调色的建议值" }
}
```

| 字段 | 含义 |
|---|---|
| `width` / `height` | 壁纸图片的像素尺寸，映射用 |
| `anchors.<名>.x` / `y` | 人物**脚底中点**在图片里的位置，0–1 相对图片宽高 |
| `anchors.<名>.height` | 人物高度占图片高度的比例（近大远小：床 0.26、窗边 0.18） |
| `anchors.<名>.sprite` | 站在这里用哪张图（不带 `.png`），按 `assets/sprites-v2/` → `assets/sprites-room/` → `assets/sprites-room2/` 的顺序找，找不到就退回该状态的图、再退 `idle` |
| `anchors.<名>.flip` | `true` 时水平翻转（面朝左） |
| `hotspots.phone` | 书桌上的手机：左上角 `x`/`y` 和宽高 `w`/`h`（0–1），映射成透明按钮，最小 24×24 |

挂件用到的锚点名：`bed`（待机位，坐床玩手机）、`front`、`window`、`bookshelf`（idle 时偶尔去，约 6.5 秒后回床）、`sleep`（sleep 状态躺床）、`desk`（watch / translate，背影）、`phone`（收到消息走过去拿手机）。缺哪个就用 `bed` 代替。`lib/wallpaper.mjs` 的 `parseAnchorsConfig` 校验字段，不对会在主进程日志里报中文错误、smoke 失败。

### 行为

| 情况 | 位置 | 图 |
|---|---|---|
| idle / wait / offline | `bed`；每 20–60 秒随机去 `front` / `window` / `bookshelf` 之一，停 6.5 秒回床 | 锚点的 `sprite`（offline 变灰） |
| sleep | `sleep` | 锚点的 `sprite`（`sleep-bed`，躺着的图，不再靠旋转） |
| watch / translate | `desk` | 锚点的 `sprite`（`back`，背对屏幕坐书桌前） |
| 收到消息 | 走到 `phone` | 第一秒 `surprised`，之后 `phone` |
| 回复到了 | 放下手机回当前状态的位置 | 气泡在头顶（`max-width` 260、`z-index` 最高），走路时跟着滑过去 |
| happy / 递文件 | 原地不动 | `happy` / `done` |
| 走路 | — | `walk`（`assets/sprites-room/walk.png`，没有就 `idle`）；时长按距离算，每 100 逻辑像素约 300 ms、最长 2 秒；向左走水平翻转 |

优先级和 `spriteFor` 一致：递文件 > 刚收到消息 > 看手机 > 走路 > happy > 锚点的 sprite > 状态图（`lib/wallpaper.mjs` 的 `wallpaperSpriteFor`）。
人物压暗调色：`#sprite` 加 `filter: brightness(var(--tint-brightness)) saturate(var(--tint-saturate))`，再叠一层 `--tint-color` 的 `mix-blend-mode: soft-light`（用同一张图做遮罩，只盖人物）。四个变量在 `fish.css` 的 `:root`（默认 `.82` / `.9` / `#1b3a6b` / `1`），本地看图调。

### 怎么调锚点

1. 改 `assets/room/anchors.json`（坐标、高度、换图）。
2. `cd apps/widget && npx electron . --capture=/tmp/shots --mode=wallpaper`，看 `/tmp/shots/widget-wallpaper-*.png`：壁纸画在背景上，她在哪一眼看得出。
3. 满意了 `npm run smoke -- --mode=wallpaper` 再 `npm test`（`test/wallpaper.test.mjs` 会检查每个锚点的图在仓库里、都落在屏幕内）。

无家具版姿势图（`assets/sprites-room2/`）生成后，把对应锚点的 `sprite` 改成新图名即可，代码里没有写死图名。

### 怎么换壁纸

把新图放到 `assets/room/`，改 `anchors.json` 的 `image`、`width`、`height`，重新标锚点；`lib/wallpaper.mjs` 的 `WALLPAPER_FILE` 指向托盘「把房间设成壁纸」用的那张。壁纸图只认「填充屏幕」这种铺法，系统偏好里别选「拉伸」或「居中」。

### 已知限制

- 只铺主显示器；多屏时她只在主屏。
- 拖 PDF 到她身上在穿透状态下不一定能接到（拖拽开始时窗口还在穿透）：用托盘「翻译 PDF…」。
- `#fish` 的点击区域是一个正方形盒子（宽 = 人物高度），人物两侧有一点透明区也算在她身上。
- 气泡和输入框会往屏幕里收，不会出屏，但她贴着屏幕上沿时气泡可能压到头。
- 壁纸和锚点只在 Mac 真机验证过效果；云端只有 node:test 和 `node --check`。

## 跟她说话

点击右侧边桌的电话（壁纸模式是书桌上的手机热区），或选择托盘的「跟她说话…」，会打开窗口底部输入框（壁纸模式贴在她脚边）。输入框属于 No-drag region（不可拖动区域），可以正常输入、选字和点击。Enter 发送，中文输入法组合输入期间不提交；Esc 或 × 收起输入框。发送期间防止重复提交，失败时保留草稿并在气泡显示错误。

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

- 点角色（位移小于 4px）打开房间窗口；拖角色移动窗口，小屋的其他拖动区域也能挪动窗口。
- 右键或托盘打开菜单：显示/隐藏、跟她说话、打开房间、紧凑/小屋/壁纸模式、打开 DSH、翻译 PDF、立即刷新状态、调试和退出。
- 将 PDF 放到角色身上，或通过菜单选 PDF，调用 `packages/pdf-translate`。一次只翻一份。
- 翻译时隐藏站姿腿、显示坐姿、纸张和笔，手轻轻往返，笔迹逐行出现，阶段改变时换纸。渲染层不订阅 `fish:progress`，不显示进度条或数字；原有 `onProgress` 保留兼容。
- 真正成功时通过 `fish:translate-done` 起身，走到房间前方，再递出文件，同时显示「翻好了」，整个动作 2.6 秒。随后回 idle，下一次轮询恢复桥插件状态，并在 Finder 里选中结果。
- 翻译模块加载失败时仍用三秒假实现，明确提示「翻译模块还没接上」；假实现或失败不会递文件。错误以气泡显示。

## 文件与进程通信

`main.mjs` 管理窗口大小、模式和位置、托盘、桥请求、翻译、演示及截图。`preload.cjs` 在 Context isolation（上下文隔离）开启、Node integration（Node 集成）关闭的渲染层中提供受限接口。

新增的 IPC（进程间通信）接口为：

- 主 → 渲染：`fish:mode` / `onMode(cb)`、`fish:screen` / `onScreen(cb)`（壁纸模式的显示器逻辑尺寸）、`fish:chat-incoming` / `onChatIncoming(cb)`、`fish:chat-reply` / `onChatReply(cb)`、`fish:open-chat` / `onOpenChat(cb)`。订阅均可取消。
- 渲染 → 主：`fish:say` / `say(text)`，通过 `invoke` 返回 `{ ok, sessionId }` 或 `{ ok: false, error }`；`fish:wallpaper-config` / `wallpaperConfig()` 返回校验过的 `anchors.json` 和各 sprite 目录里有的图；`fish:set-ignore-mouse` / `setIgnoreMouse(bool)` 壁纸模式的点击穿透开关（其它模式主进程不理）；`fish:open-room` / `openRoom()` 打开房间窗口；`fish:scene-config` / `sceneConfig()` 返回校验过的 `scene.json` 和 sprite 清单；`room:ready` / `roomReady({ hasScene, hasSprites })` 房间页的握手。

原有的 `fish:state`、`fish:bubble`、`fish:progress`、`fish:writing-phase`、`fish:translate-done`、打开 DSH、放 PDF、菜单、调试和拖动接口保留。状态仍由调试锁定 > 本地翻译临时状态 > 桥轮询结果决定。

`lib/room.mjs` 不依赖 Electron，负责锚点选择、待机随机动作和间隔、朝向、消息时间戳判断及气泡截断；`lib/wallpaper.mjs` 负责壁纸模式的坐标映射、锚点→sprite、走路时长、模式名校验和设壁纸的 AppleScript；`room/lib/scene.mjs` 负责房间场景的 `scene.json` 校验、近大远小、路径规划、走动插值、遮挡可见性和行为状态机。`test/room.test.mjs`、`test/wallpaper.test.mjs`、`test/scene.test.mjs` 测试这些边界；`test/animation.test.mjs` 和 `test/scene.test.mjs` 使用 Test double（测试替身，在 `test/harness.mjs` 里：可控时钟、假 DOM、`BrowserWindow` 替身）执行实际主进程、挂件渲染层和房间页代码，覆盖翻译、消息生命周期、发送错误、模式持久化、尺寸、演示、房间窗口和多窗口推送。`lib/tray-icon.mjs` 保留原有托盘模板图标。

开发者工具里可调用 `showBubble('…')`、`hideBubble()`、`setFishState('sleep')`、`roomDemo.incoming()`、`roomDemo.reply({ fish: '收到啦' })`、`roomDemo.action('browse')`。

## 状态表

三种挂件模式和房间场景共用这张表。桥插件 `GET /desk-fish/status` 的响应经 `apps/widget/lib/state.mjs` 的 `mapStatus(json, prevNote)` 变成 `{ state, badge, bubble }`：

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

- 小屋/紧凑模式的透明窗口仍会拦截整个矩形的点击，点击穿透只在壁纸模式有。
- PDF 最稳妥的放置点是角色身上；家具区域是原生拖动区域，不保证能接到文件。
- 一次只翻一份，翻译不能取消。
- 打出来的 .app 没有签名、没有自定义图标：见「打包与登录自启」的已知问题。
- 只在 macOS 上试过；托盘图标是模板图。
- 房间里的随机小动作还没有专门的 sprite，先共用待机图；大头版房间姿势图已切好（`assets/sprites-room/`），壁纸模式按 `anchors.json` 用上了，房间模式还没接。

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
| `啾啾.app/Contents/Resources/app/` | `main.mjs`、`preload.cjs`、`index.html`、`fish.css`、`renderer.js`、`lib/`、`assets/`（含壁纸图和 `anchors.json`） |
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
