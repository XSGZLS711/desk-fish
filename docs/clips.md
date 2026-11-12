# 动画素材链（tools/clips/）

两条链，都是“AI 图生视频拍片 → 一条命令处理到位”：

| | 房间过渡片 | 挂件动画 |
|---|---|---|
| 是什么 | 整间房的短片：她从锚点 A 到 B（例如“收到消息 → 看手机 → 去电脑”） | 紧凑挂件上她自己的动作：待机呼吸、入睡/睡觉/醒来、伸懒腰… |
| 给模型的首尾帧 | 整间房静态画面（1536×1024，或补黑边的 16:9） | 16:9 绿幕图，她按挂件上的样子站在中间 |
| 成品 | `apps/widget/assets/room2/clips/<A>-to-<B>.webm`：VP9、1536×1024、无音轨，登记进 `scene2.json` 的 `transitions` | `apps/widget/assets/anim/<名>.webm`：VP9 带透明通道、480×600、无音轨；有文件就播，不用登记 |
| 命令 | `node tools/clips/room.mjs` | `node tools/clips/anim.mjs` |

只要 Node 22 和带 libvpx 的 ffmpeg（Mac：`brew install ffmpeg`；不在 PATH 上就设 `FFMPEG=/path/to/ffmpeg`），不要 numpy、Pillow。
命令都在仓库根目录敲；中间产物（首尾帧图、提示词、对比图）放 `tools/clips/work/`，不进 git。

## 先选视频模型

要的是**图生视频的“首尾帧”模式**：传一张首帧图、一张尾帧图、一段提示词，模型生成从首帧动到尾帧的片子。还要：能出 16:9（或按图的比例出）、720p 以上、4~10 秒；音轨不要也行（会被去掉）。

- **推荐：豆包视频生成 Seedance（火山方舟）**。首尾帧模式是现成的（Seedance 1.0 pro / lite-i2v、1.5 pro 都有，2~12 秒），[dsh-pet](https://github.com/PC2005-cloud/dsh-pet) 的素材就是豆包做的；生图已经在用火山方舟的话，同一个账号同一把 key。
- **备选：可灵（Kling）**。图生视频接口带 `image_tail`（尾帧），画风稳。
- **不花钱：即梦网页版（jimeng.jianying.com）**。2026-11-08 的 `idle` 就是这么做的：视频生成 →「首尾帧」，即梦 Seedance 2.0 mini、720P、5 秒，用新号送的限免次数，0 积分。**限免用完以后，不开会员光有积分做不了视频**：Seedance 2.0 mini / 2.5 / 2.5 样片、Wan 3.0 都弹「升级会员即可解锁」（Seedance 1.0 系列在首尾帧模式下是灰的）。新手礼包里做完「图片生成」任务（Seedream 5.0 Lite 画一张，3 积分）会再送 2 次 Seedance 2.0 mini 限免（14 天有效），`sleep` 和 `sleep-in` 就是用这两次做的。再要做就得开会员：基础会员首月 ¥33（之后 ¥69/月），每月 725 积分，一段 30~45 积分。下载时问去不去水印，保持默认（留水印）就行：水印在左上角（「AI生成」）和右下角（「即梦AI」），**挂件动画只取画面中间那块（宽 32.5%~67.5%、高 7%~85%），会被裁掉**；房间过渡片用整幅画面，水印会露出来、720P 也偏糊，那个还是用上面两个。生成时会弹「安全确认」（声明素材是自己的或已获授权），要用户点头。
- 别的模型（Vidu、海螺、Veo、Runway…）只要有首尾帧也能用，链子不挑模型。

具体的模型 ID、首尾帧字段名、价格以官方文档为准。一段 5~10 秒、720p 的片子按次计费，先拿一两段试水。方舟的视频模型开通时可能要求先充值（2026-11-08 Seedance 2.5 要 200 元起），所以挂件动画先用即梦。

## 房间：首尾帧 = 两张停留画面（2026-11-08 起的做法）

用户要的是：只给空房间 + 她 + 要的动作，A 处停留画面 → B 处停留画面整段直接生成，不拼 sprite、不经过中间画面。

1. **停留画面**（即梦生图，Seedream 5.0 Lite、3:2、2K）：参考图 = 空房间（`shell.png`）+ 她的三视图，提示词在 `tools/clips/keyframes/prompts.md`。原图拿回来后 `tools/clips/keyframes/stitch.py`（浏览器里分两块截的拼回 1536×1024）→ `keyframe.py`（对齐空房间，只按她的轮廓抠出来盖回去，房间别处全是原图）。成品和轮廓放 `tools/clips/work/keyframes/key/`，英文名的一份放 `stage/<锚点>.png`、`stage/<锚点>-mask.png`（不进 git，要 numpy + Pillow）。
2. **上传素材**：`python3 tools/clips/keyframes/kfclip.py <from> <to>` 按两张图里她的范围裁一块窗口（比例从 16:9 / 4:3 / 1:1 / 3:4 / 9:16 挑面积最小的，左上角给即梦的「AI生成」字样留位置），写 `vid/<from>-to-<to>/` 的 first.png、last.png、prompt.txt、clip.json。from = to 就是原地循环。
3. **生成**：即梦「视频生成 → 首尾帧」，比例「自动匹配」（按图出），Seedance 2.0 mini、720P、5 秒，提示词贴 prompt.txt。原片下载办法见 `STATUS.md`（不用 Chrome 的多文件下载）。
4. **导入**：

```bash
node tools/clips/room.mjs kf-import <下载的.mp4> bed rug --keys tools/clips/work/keyframes/stage --window 520,230,960,720
node tools/clips/room.mjs kf-import <下载的.mp4> rug rug --keys tools/clips/work/keyframes/stage --window 490,426,507,507   # 原地循环
node tools/clips/room.mjs kf-import <下载的.mp4> bed rug --keys tools/clips/work/keyframes/stage --window 100,150,1408,792 --region full --watermark off   # 她中途会走到「两头姿势的范围」外面去（去书架拿书）：--region full 留整个窗口，或 --region x,y,w,h；不加的话走出去的那几秒画面里没有她；--watermark off：原片左上角没有「AI生成」字样（会员下载的）时加，不然那块会换回底图——她去书架时头正好伸进去，头顶会缺一角
node tools/clips/room.mjs kf-import <下载的.mp4> bed desk --keys tools/clips/work/keyframes/stage --window 211,154,1268,713 --region full --watermark off --moved 446,373,156,241 --min-coverage 0.85   # 进出书桌（desk bed 同理，--min-coverage 0.8）：椅子会被拉开，--moved 后面是椅子平时待的那一块（底图像素）；她站起来时头伸到两头姿势的范围外面、也伸进左上角，所以留整个窗口、不挖水印角
```

抠像分三步：① 在半分辨率上和片子自己的干净背景比，定出她大概在哪（`herMatte`，粗轮廓）；② macOS 自带的主体分割（`tools/clips/lib/subject-mask.swift`，照片里长按抠图的那个模型，第一次用时 `swiftc` 编到 `tools/clips/work/bin/`）逐帧认「哪里是她」；③ 两者合起来（`subjectMatte`）：模型说是她的地方照收（她身上碰巧和背景同色的地方也留着），腿缝、影子、被片子照亮的墙和地不要，边缘换成她自己的颜色。模型要认两遍：整幅画面一遍，再把她那一块裁出来（上一帧的她四周留 40 像素）单独认一遍（`subjectLabelsAt`）——她在整幅画面里太小，举起来的手臂、呆毛第一遍会漏，裁出来就认全了；两遍并起来（`joinSubjects`），只有一遍说是她的一片要有证据（和背景反差大、又不像影子）才留。靠「和她连着、和背景反差大」补回来的只到模型轮廓外 6 个像素（`reach`），像影子的不补：原来不限范围，书架上被片子画变形的相框、柜子上和脚下的影子一帧连得上一帧连不上，就是她身边一块一块地闪。导完先报「n 帧两遍都认出了她；m 帧剔掉了模型多圈进来的背景」。导完会报「主体分割：n / 总帧数 帧用上了」，括号里是三种靠上一帧补救的帧数：模型把她和地毯之类圈在一起、模型没认出她、模型漏了一块。原片左上角没有「AI生成」字样（会员下载的都没有）却没加 `--watermark off`、她又进到了那块，导入会报「有 n 帧她进到了左上角水印那块」——那几帧她缺一角，加上重导。有主体分割时片子自己的干净背景只取「模型说不是主体」的帧（`medianPlateMasked`）。每帧是单独抠的，边界会一帧进一帧出地跳，所以出片前拿前后各两帧取中位数稳一下（`steadyWeight`）：细碎的边照中位数走；成片的变化（5 个像素以上宽）多半是手脚在动，只在那里这一帧就是背景（或者只是背景暗了一些的影子）时才压掉、不是背景时才补上——第一版不分粗细，走路时后面那条腿被当成「冒出来一帧」整条压掉。头尾半秒向停留画面渐变（连透明度一起混，最后一帧就是停留画面的抠图）；灯灭时到书桌 / 离开书桌的那一段由房间页按播放进度把片子压暗 / 放亮（`lib/interact.mjs` 的 `clipTintAt`），导入不管。片子一开头模型就认不出她时（坐在书桌前、椅背挡着），拿起点停留画面里的她当第 0 帧的「上一帧」。片子里家具会动（进出书桌要拉开椅子）加 `--moved x,y,w,h`（家具平时待的那一块，底图像素；也可以写 `keep`，不限范围，那样影子也可能被留下）：框里和背景不一样的都从片子里取，包括椅子挪走以后露出来的地板——不取的话房间里那把椅子还露着半截，和片子里拉开的椅子叠成两把。框里的背景用片子里「椅子在原位」那一头的 12 帧（整段的中位数在那里一半是椅子一半是地板）。别的系统、没装 Xcode 命令行工具，或者加 `--subject off`，退回只按差精修（`refineMatte`：收掉轮廓外多出来的一圈、腿缝和呆毛绕出来的小圈，灯灭那张图盖到的地方收得狠一些）——那样她身边会留着影子和光斑。接着报「她的身子留下了：首帧 x%、尾帧 y%（精修前 …）」：精修前不到 97% 或精修后不到 95% 不写成品（后一个只数停留画面里和空房间不一样的地方；`--min-coverage 0.9` 可以调低——书桌那张停留画面的笔记本屏幕和房间里的不一样，算不到她头上），看 `tools/clips/work/kf-<名字>/matte-first.png`（红 = 停留画面里是她、却没留下的地方）。


kf-import：对齐 → 核对首帧、尾帧（两头都是我们给的停留画面）→ 调色（视频里的房间整体偏暗，按背景的均值、标准差对齐）→ **按差异抠她**：视频自己逐像素的时间中位数当干净背景，每帧只取和它明显不一样的地方（她、影子），其余一律用清晰的底图（视频偏糊，整块贴上去会看出一个发雾的方框）。她在一处待了一半以上的帧（比如最后一直趴在床上），中位数在那里就是她，会把她当背景抠掉（身子和床单叠在一起），所以中位数和底图差太多的地方改用底图；导入时还会核对首帧、尾帧里她的轮廓（往里收 12 像素的身体核心）至少留下 97%，不够就报错、不写进素材目录，对比图在 `tools/clips/work/kf-<from>-to-<to>/matte-first.png` / `matte-mid.png` / `matte-last.png`（白 = 用视频，红 = 是她却没留下），干净背景在 `plate.png`；原地循环也一样按差异抠（她一直在，中位数和底图差太多的地方整块换成底图、算成她），再并上停留画面的轮廓 → 左上角水印那块透明 → **把她的颜色往停留画面上拉**（见下）→ 头尾各 0.5 秒向停留画面渐变 → **带透明通道的 VP9**（只有她，别处透明，房间和窗外提亮、雨丝这些效果从底下透上来；不带透明通道的话，片子和姿势图里那块房间会盖住这些效果，看起来像个方框）→ 两头的停留画面做成只有她的 RGBA 姿势图 `poses/<锚点>.png` → 登记 `transitions` + `poses`（循环登记进 `loops`）。

**静止和播放时的色差（2026-11-09 修的）**：用户看到坐着不动时和播片时颜色不一样、很突兀。查下来三个原因，都在导入时处理：
- **即梦出的画面比窗口略小**（四边各差十来像素，对齐时 `cropFilter` 补黑边）：补的黑边和背景对不上，一整圈都被当成「她」，抠像填洞时把圈里的整个画面都填成了她——床沿 ⇄ 地毯两段整块 960×720 都是视频里的房间（偏糊偏色），播放时整块换色。现在 `validRect` 算出视频真正盖到的地方，补边不算她；`cleanBlobs` 只填不超过画面 1/4 的洞（`MATTE.maxHole`）。导入日志有「视频比窗口略小：左 … 像素是补的边」。
- **原地循环原来按轮廓外扩 20 像素取视频**：她身边一圈床单、家具是视频里的版本，循环一播一圈颜色就跳。现在和走动片一样按差异抠，只留她。
- **视频重画的她本身颜色不一样**（书桌那段整体亮约 9 级、睡觉那段偏暖），房间的调色管不到她。`lib/her-color.mjs` 按她身上像素的均值、标准差算校正：走动片开头按 A 的轮廓量、结尾按 B 量、中间平滑插值；原地循环每帧量再平滑。日志有「她的颜色：开头 … 结尾 …」。增益夹在 0.88–1.14（视频比停留画面糊，标准差偏小，不夹会把对比度拉过头）。
修完在浏览器里量：六个原地循环每一帧和姿势图的平均色差都在 ±2 级以内（原来中段 9–10 级）。色彩标记（BT.709 / sRGB / limited）本来就对，首帧和 PNG 只差 1 级以内。

**默认登记进 `assets/room2/scene2.json`**（2026-11-08 起房间就是这套片子）。想先试不动线上的，加 `--scene apps/widget/assets/room2/scene2-<名字>.json`（没有就从 scene2.json 复制一份），浏览器看 `room/index.html?scene=scene2-<名字>.json`。开发者工具 `roomDemo.clip('bed', 'rug')`、`roomDemo.loop()`。无头录屏：`node tools/clips/keyframes/record-room.mjs <url> <秒> <输出目录> '<JS>'`；一步步调接口：`probe-room.mjs`。

**停留画面里有要被她拿走的东西**（比如床头柜上的手机）：她拿着它的那张停留画面里，原来的位置要是空的，轮廓（`-mask.png`）也要盖住那一块，姿势图才会把底图上的东西盖掉。2026-11-09 的「睡醒看手机」是这样做的：空房间先去掉手机（`tools/clips/work/keyframes/room-nophone.png`，手机那块换成即梦消除笔结果里的墙和柜面、充电座保留），用它当 `keyframe.py` 的底图，再把那一块并进轮廓。挑候选图时**数一下手**：那一轮 4 张都是「举手机的一只 + 搂鲸鱼的两只」，三只手，用消除笔去掉一只再用；提示词也加了「全程只有两只手」。

床上换姿势这种可以倒放的，导入时加 `--reverse`，倒放一份登记成 to → from（走路别倒放，会倒着走）。生成时她容易穿过椅子 / 书桌：提示词写清楚从哪一侧绕进去，再加一句「身体任何部分都不能穿过椅子、椅背和书桌」。

`loops`（scene2.json 字段）：`{ <锚点>: { clip, ms, rect, alpha } }`，她坐在这个锚点的姿势图里、目的地就是这里时，隔 15~45 秒（随机，`LOOP_GAP_MS`，2026-11-09 从 20~60 秒改短）播一遍；目的地一变、开始走、熄灯时片子盖着书桌就不播。

### 登记格式：反应片、小动作、按灯片、点击区域（2026-11-09，鼠标互动）

房间页的鼠标互动（[widget.md「鼠标互动」](widget.md#鼠标互动2026-11-09)、[room-interaction-plan.md](room-interaction-plan.md)）又加了几类片子，都和 `loops` 同形（`{ clip, ms, rect, alpha }`，带透明通道、按差异抠、只留她，和原地循环一样用 `kf-import` 那套导），只是多几个字段。**代码先于片子**：这些字段一个都不登记时，戳她 / 她看一眼 / 小动作都退回 `loops`，按灯只换灯的状态。

| 字段 | 形状 | 片子 | 说明 |
|---|---|---|---|
| `reactions` | `{ <锚点>: { clip, ms, rect, alpha, peakMs } }` | `clips/<锚点>-poke.webm`（6 段：bed、sleep、phone、desk、rug、window） | 「姿势 → 高点 → 倒回姿势」：高点 = 转头看向镜头那一帧，`peakMs` 是它在片子里的时刻；倒回那半是导入时把前半倒过来烘进片子的（`ms` ≈ 2 × `peakMs`），不用另拍回程。房间页正放到 `peakMs` 停 0.5 秒再接着顺放到片尾，速度 0.8~1.2 随机、三成只播前半（停完跳到镜像位置再放）。首帧必须是这一处的姿势图（和 `loops` 一样）；即梦只要做到高点，后面不用 |
| `actions` | `{ <锚点>: [ { clip, ms, rect, alpha, name? }, … ] }` | `clips/<锚点>-<动作>.webm`（9 段：床沿 `bed-stretch` 伸懒腰揉眼睛、`bed-leg` 晃腿、`bed-whale` 捏鲸鱼；书桌转椅子、伸懒腰；睡觉蹬被子；玩手机笑出声翻面；地毯翻页；窗边 `window-touch` 摸玻璃） | 每处多段小动作，房间页随机轮换、不连播同一段，有 `actions` 的锚点不再播 `loops`。首帧 = 尾帧 = 姿势图（和循环一样）。`name` 省略就是文件名；叫醒后播的是 `actions.bed` 里叫 `bed-stretch` 的那段 |
| `lamp` | `{ clip, ms, rect, alpha, toggleMs, anchor? }` | `clips/desk-lamp.webm` | 她坐在书桌前伸手按台灯再收回（首帧 = 尾帧 = 书桌姿势图），按一下就是开 / 关、同一段两用。即梦拍的原片只有去程，导入时烘成「姿势 → 伸手按灯 → 停 0.5 秒 → 收手」（`lib/media.mjs` 的 `pressPlan`：开头她愣着不动的那段剪掉，接缝往姿势图混 0.25 秒；回程是去程倒放）。`toggleMs` 是手碰到灯的那一帧（导入时看着登记），房间页在那一刻切光晕（0.3 秒淡入淡出）；`anchor` 默认 `desk` |
| `hotspots` | `{ lamp \| phone \| laptop \| window: { rect: [x, y, 宽, 高] } \| { polygon } }` | — | 家具的点击区域（舞台像素），不是片子；正式场景已登记 |

关键帧（ChatGPT 出图 → `keyframe.py` 对齐抠像）放 `tools/clips/work/keyframes/stage/`：`<锚点>-poke.png`、`desk-lamp.png`、`bed-stretch.png`、`bed-whale.png`、`window-touch.png`，各带 `-mask.png`，全部基于现有停留画面做局部修改。`kf-import` 暂时还是按 `loops` 登记（from = to），这几类要手动挪到对应字段并补 `peakMs` / `toggleMs` / `name`；`npm test` 会校验字段、锚点、片子文件都在。

无头验证（Chrome）：`node tools/clips/keyframes/probe-room.mjs 'http://127.0.0.1:8765/room/index.html' '[[0,"roomDemo.click(1186,566)"],[2000,"roomDemo.clipping()"],[0,"roomDemo.tap(\\"lamp\\")"]]'`（先 `node tools/clips/keyframes/serve-room.mjs apps/widget 8765`；别用 python 的 http.server，它不支持 Range，webm 不能 seek，反应片「只播一半」要跳的镜像位置会跳不过去），`roomDemo` 的互动接口见 widget.md。

### 被戳反应、按台灯、小动作（2026-11-10）

同一条 `kf-import`，`to` 换成关键帧名（`stage/<名>.png` + `-mask.png`，ChatGPT 出的图经 `keyframe.py` 抠回空房间），加 `--as`：

```bash
node tools/clips/room.mjs kf-import <mp4> bed bed-poke --keys tools/clips/work/keyframes/stage --window 870,260,609,609 --as reaction      # → clips/bed-poke.webm，登记 reactions.bed（peakMs 自动找「到位」那一帧，--peak <秒> 可指定）
node tools/clips/room.mjs kf-import <mp4> desk desk-lamp --keys … --window 258,154,425,425 --as lamp --start 1.7 --toggle 1.35         # → clips/desk-lamp.webm，登记 lamp。--start = 原片第几秒开始动（不给就自己找，容易把打字的小动作也算进去，最好逐帧看了再给）、--hold = 手按在灯上停几秒（默认 0.5）、--toggle = 烘好的片子里第几秒切灯（默认手到位那一帧）
node tools/clips/room.mjs kf-import <mp4> bed bed-stretch --keys … --window … --as action [--name stretch]                               # → clips/bed-stretch.webm，登记进 actions.bed[]
```

片子烘成 姿势 → 高点 → 倒回姿势（高点之后原片剩下的不要，前半倒过来接上；2026-11-10 起这么做——之前只到高点、让房间页一格格往回拨 currentTime，VP9 只有开头一个关键帧，每次 seek 都从头重解，机器一慢画面就定住、最后跳回首帧；老片用 `kf-rebake <锚点>` 重烘），房间页正放到 peakMs 停半秒再顺着放完，所以不用 `--reverse`；`to` 不是锚点，不写 `poses/<to>.png`。「到位」= 每帧和最后一帧的距离降到编码噪声地板之后的第一帧（`settleIndex`）。
按灯那张关键帧的轮廓要**只有她**（手臂伸到台灯上那块按肤色留）：轮廓里要是把台灯、笔记本也算进去，视频里那块不动，核对会报「抠像没把她留全」。
拍片前的首尾帧和提示词：`python3 tools/clips/keyframes/kfclip.py bed bed-poke`（kfclip 认识这 10 个关键帧名）；下载回来的 mp4 用 `python3 tools/clips/keyframes/identify.py <目录> --pairs a,b,…` 按首尾帧认出是哪段。
即梦操作上的坑：换不同比例的首尾帧要先把两张都删掉（`[class*=remove-button-container]`）再传；上传槽的位置随提示词长短上下漂，按文字「首帧」「尾帧」找；原片从页面 `<video>` 的 `vlabvod` 地址 fetch 成 blob 再自建 `<a download>`，不用点页面的下载按钮；Chrome 把这个站的下载拦了、什么都落不了盘时（11-10 早上遇到，用户手点下载也没文件），本机 `node tools/clips/keyframes/recv.mjs <目录>` 起个收文件的小服务，页面里把 blob `fetch('http://127.0.0.1:8899/up?name=xx.mp4', { method: 'POST', body: blob })` 过去，第一次 Chrome 弹「允许访问本地网络」要用户点允许。

### 不精抠和灯灭版（2026-11-12）

走动的片子逐帧精抠总有闪和带进来的东西，现在的做法：

- **亮灯版不精抠**：`kf-import … --matte loose[:半径]`（默认 28 像素）。粗轮廓往外放一圈再模糊成软边，她和这一圈都用片子的画面；不跑主体分割。会动的椅子照旧给 `--moved x,y,w,h`。只重导片子时加 `--no-register`（不改 scene2.json）。
- **灯灭版**：`kf-import … --keys <灯灭的停留画面目录> --matte loose --lamp off`。底图换成灯灭的房间，成品存成 `<名>.off.webm`，不写姿势图、不登记；在 scene2.json 那段片子上手写 `"off":"clips/<名>.off.webm"`。灯灭的停留画面在 `tools/clips/work/keyframes/stage-off/`（床沿、地毯 = 灯灭的房间 + 原姿势图；书桌 = 只把被台灯照暖的木头压暗）。
- **灯灭版原片怎么拍**：即梦 `--ref 动作=<亮灯版原片> --ref 关灯首帧=… --ref 关灯尾帧=…`（参考视频不能和首尾帧参数混用）。只给首尾帧的话动作会变、会重新穿椅子。
- **`--align x,y,w[,h]`**：手动给取景（窗口在视频里从哪起、多宽、多高，视频像素；x 为负写 `--align=-…`）。照参考视频重拍的片子房间竖着比横着扁 1.6%~2%，必须给 h，否则背景对不齐、大半个房间被留在片子里。量法：特征点匹配原片几帧和灯灭的房间，拟合各轴独立的比例和平移。
- **导入后必查**：每帧 alpha 不透明占比（走动的片子 10%~40%），铺纯色底看留下了什么，首尾帧和姿势图的差。
- **书桌前原地的片子**：`python3 tools/clips/relight.py <亮灯版.webm> <输出.webm> --rect x,y,w,h --lit <亮灯停留画面> --off <灯灭停留画面> [--toggle-ms 1350 --dir off-on|on-off]`，不重拍。和亮灯停留画面一样的地方换成灯灭的颜色，被照暖的木头按比例压暗，她在动的地方不动。

## 房间：连续生成（只给首帧）

2026-11-08 用户指出：床的三张合成图（坐床沿、睡觉、趴着玩手机）是连床带人各画各的，枕头、抱枕、被子的位置都不一样，拿它们当首尾帧，模型只能在两张对不上的床之间硬变。改成**一张空房间 + 她一个角色**：

- 每段的**首帧**是我们拼的：空房间底图 + 她正面站在锚点的站位上（`<锚点>.stand`），或者上一段生成出来的姿势。
- **只给首帧，不给尾帧**，模型自己把动作做完；**最后一帧**就是她在那里的静态画面，存成 `assets/room2/poses/<锚点>.png`，登记进 scene2.json 的 `poses`（房间页展开成一件 `pose-<锚点>` 组件，原来的合成图 / sprite 不再用）。
- **连着做**：坐床沿那段的最后一帧，就是「躺下」「趴着玩手机」的首帧（`seq-prep bed sleep`），一定接得上。
- 只留她动作的那一块（`region`），边缘 36 像素渐变进空房间，房间别处永远是同一张底图。
- 上传给模型的是按动作范围裁出来的一块（`window`），比例从 16:9 / 4:3 / 1:1 / 3:4 / 9:16 里挑面积最小的，放大到 720P 再传：生成出来比整间房清楚。
- 起身 / 坐起来不用另外生成：倒放。

```bash
node tools/clips/room.mjs seq-prep bed.stand bed        # → tools/clips/work/seq-bed.stand-to-bed/：first-upload.png（传这张）、prompt.md、seq.json
# 即梦：视频生成 → 只传首帧（图生视频）→ 比例选 seq.json 里的 aspect → 720P、5 秒 → 提示词贴 prompt.md
node tools/clips/room.mjs seq-import <下载的.mp4> bed.stand bed --speed 1.2
node tools/clips/room.mjs seq-prep bed sleep            # 首帧是上一段的最后一帧
```

seq-import：对齐（模型可能轻微缩放平移）→ 核对首帧（SSIM / PSNR，尾帧不核对）→ 每帧只留动作那一块、边缘渐变进底图、开头 0.25 秒向首帧静态画面渐变 → VP9（crf 24）+ 倒放 → `poses/<to>.png`（和透明的 `-empty.png`）→ 登记 `transitions`（两段，带 `rect`）和 `poses`。生成的结尾要定住约 1 秒，最后一帧才稳。

## 房间过渡片（首尾帧，旧做法）

### 用户拿到视频之前

```bash
node tools/clips/room.mjs list                 # 有哪些锚点、已登记哪些、哪些组合写了专门的提示词
node tools/clips/room.mjs prep bed desk        # 导出这一对的首尾帧图和提示词
```

`prep` 写到 `tools/clips/work/bed-to-desk/`：

| 文件 | 干嘛用 |
|---|---|
| `first.png` / `last.png` | 首帧 = 她定在 `bed` 的整间房、尾帧 = 定在 `desk` 的，1536×1024（3:2），和房间页的静态图一样 |
| `first-16x9.png` / `last-16x9.png` | 同样的画面左右补黑边成 1824×1026（严格 16:9），模型只能出 16:9 时传这两张 |
| `prompt.md` | 提示词：通用规则（机位锁死、只有她在动、首尾帧一致、不加特效……）+ 两头的姿势 + 按秒分解的动作 |

把首帧图、尾帧图、`prompt.md` 的内容交给模型的首尾帧模式，下载 mp4。

### 用户拿到视频之后

```bash
node tools/clips/room.mjs import ~/Downloads/bed-desk.mp4 bed desk --via phone
```

它依次做：

1. **对齐**：在视频首帧里找房间在哪（16:9 带黑边、轻微缩放平移都认得，先粗后细，最后到亚像素），按这个位置裁出来、缩放到 1536×1024，帧率超过 30 的降到 30。
2. **核对首尾帧**：首帧和 `bed` 的静态画面、尾帧和 `desk` 的，用 ffmpeg 的 `ssim` / `psnr` 各比两次——整个画面（机位、家具变没变）和她那一块（姿势对不对），缩到一半再比（比的是画面，不是清晰度）。默认 SSIM ≥ 0.85 且 PSNR ≥ 20 dB 才过。不过就报错、说清哪一帧哪一块、给分数，并在 `tools/clips/work/bed-to-desk/check-first.png` / `check-last.png` 留一张左右并排的对比图（左静态画面、右视频），不编码、不登记。
3. **编码**：头尾各 0.25 秒向静态画面渐变（首帧、尾帧和房间页的静态图严丝合缝，接缝看不出来），VP9、无音轨、带 BT.709 / sRGB / limited range 色彩标记（不带的话 Electron 里比 PNG 亮一截）。编完再解一遍核对首尾帧和规格。
4. **登记**：写进 `apps/widget/assets/room2/scene2.json` 的 `transitions`（只改这一段，别的原样不动；同一对已有就替换），`ms` 按实际帧数算。

然后看效果：

```bash
cd apps/widget && npx electron . --room-demo --remote-debugging-port=9222
```

Chrome 打开 `chrome://inspect` → 房间页 inspect → 控制台 `roomDemo.life(null); roomDemo.state('idle'); roomDemo.clip('bed', 'desk')`（播放层怎么工作、什么时候不播片，见 [widget.md「过渡片」](widget.md#过渡片视频过渡)）。满意了把 `.webm` 和 `scene2.json` 一起提交（`npm test` 会查登记的片子都在）。

不要了：`node tools/clips/room.mjs remove bed desk`（取消登记并删片子；`--keep-file` 只取消登记）。

### import 的选项

| 选项 | 默认 | 说明 |
|---|---|---|
| `--via <锚点>` | — | 记一笔片子里经过了什么（例如 `phone`），只做记录 |
| `--min-ssim` / `--min-psnr` | 0.85 / 20 | 首尾帧核对的门槛；确实只差一点（比如模型把光线调了一点）可以放宽 |
| `--ease <秒>` | 0.25 | 头尾向静态画面渐变多久；0 = 不渐变 |
| `--fast` | — | 快速编码（试效果用，画质差一点） |
| `--no-register` | — | 只出片子不登记 |
| `--scene` / `--out` / `--work` | 仓库里的 | 换场景文件、成品路径、工作目录（测试用） |

`import` 只认具体的锚点：`*` 通配的片子首帧对不上每一个锚点，要用就自己在 `scene2.json` 里登记。另外 `room.mjs still <锚点> <out.png> [--16x9]` 可以只导出一张静态画面。

### 写好了提示词的组合

`tools/clips/prompts/room.md` 里有：`bed → desk`、`bed → phone`、`phone → bed`、`desk → bed`、`bed → sleep`、`sleep → bed`；别的组合用「其它组合」那段通用模板（`prep` 会提醒），最好照着补一段。

第一段就是“收到消息 → 手机亮 → 拿起看 → 决定去电脑还是直接回 → 放下手机”，按“决定”拆成两支：

- `bed → desk`（`--via phone`）：床头柜充电座上的手机亮 → 拿起来看 → 决定去电脑回 → 放回充电座 → 起身去书桌坐下。
- `bed → phone`：口袋里的手机震 → 掏出来看 → 决定直接回 → 趴到床上打字。尾帧图里床头柜上的手机还在，所以这一支用口袋里的手机。房间里收到消息时她就是去 `phone`，这一段最常播。

## 挂件动画

### 名字

名字、首尾帧约定都在 `apps/widget/lib/sprites.mjs`（`animSpec` / `animPlan`），`node tools/clips/anim.mjs list` 列出全部和有没有文件。

| 名字 | 种类 | 首帧 → 尾帧 | 什么时候播 |
|---|---|---|---|
| `idle`、`sleep`、`watch`、`write`、`phone`、`happy`、`done`、`surprised` | 循环 | 这个姿势的图 → 同一张 | 停在这个姿势时一直播（首尾两帧要完全相同） |
| `sleep-in`、`watch-in`、`write-in` | 进场 | `idle` → 这个姿势 | 从 idle 进这个姿势时先播一次 |
| `sleep-out`、`watch-out`、`write-out` | 退场 | 这个姿势 → `idle` | 从这个姿势回 idle 时先播一次 |
| `idle-stretch`、`idle-yawn`、`idle-curtsy`、`idle-bubbles`、`idle-look` | 小动作 | `idle` → `idle` | 闲着（idle 状态）时每 1~3 分钟随机来一个 |

**待机别做成循环。** 2026-11-08 第一段 idle 是 5 秒的东张西望、眨眼，做成 `idle.webm` 一直循环，看起来就是她每 5 秒重复同一套动作，很怪。现在仓库里这段改名成 `idle-look.webm`（小动作）：站着不动时是静态图加 CSS 呼吸，隔 1~3 分钟才东张西望一次。以后待机的动作都做成 `idle-<动作>` 小动作；`idle` 循环只适合几乎看不出在动的东西（头发轻轻飘）。

睡觉是三段接力：`sleep-in`（入睡）→ `sleep`（循环）→ `sleep-out`（醒来），入睡尾帧 = 循环首帧 = 醒来首帧 = `sleep.png`。
sleep ↔ watch 这种两个都有进退场的，会先退场回 idle 再进场。递文件、惊讶、看手机、happy 是一下子的事，不播进退场。

### 用户拿到视频之前

```bash
node tools/clips/anim.mjs prep idle-look    # 待机小动作（东张西望）；别做 idle 循环，见上
node tools/clips/anim.mjs prep sleep-in     # 睡觉三段：sleep-in、sleep、sleep-out 各 prep 一次
```

写到 `tools/clips/work/anim-<名>/`：`first.png` / `last.png` 是 1920×1080 的纯绿幕（#00FF00）图，她按挂件上的样子站在中间偏下（脚底约 84%、头顶约 21%）——**传给模型当首帧、尾帧**（循环段两张一样）；`first-ref.png` / `last-ref.png` 是挂件上的样子（透明底，核对用）；`prompt.md` 是提示词：绿幕、人物锁死不许平移、安全区、道具“无 → 有 → 无”、按秒分解（规则改写自 dsh-pet）。

### 用户拿到视频之后

```bash
node tools/clips/anim.mjs import ~/Downloads/idle.mp4 idle
cd apps/widget && npm start                  # 看效果；--state=sleep 之类可以锁定状态
```

`import` 依次做：

1. **查绿幕**：视频要是 16:9；首帧四周一圈要九成以上是绿的，顺便采到绿幕的实际颜色。
2. **抠像**：按 HSV 判“是不是绿的”（只认绿色色相 + 足够饱和/明度，蓝头发、白围裙不会被误抠），绿的再按“绿超出多少”算透明度（边上是半透明的软边，不是锯齿），半透明像素减掉背景绿还原颜色，残留的绿边去掉。“背景绿”**每一帧按这一帧边上一圈重新采**：即梦生成到一半会把绿幕从 rgb(0, 251, 4) 压暗到 rgb(3, 180, 3)，只用首帧的颜色算，中间的帧会剩一层半透明的暗底（症状：import 报她几乎每帧都“碰到了画布四边”）。
3. **对齐**：首帧里她的身高、脚底、水平中位数和首帧图一比，差得明显（大小差 2%、偏 3 像素以上）就挪裁切框；再拿整张图找亚像素上最像的位置，明显更像才挪。差太多（大小差 25%、偏 80 像素以上）直接报错：那是生成得不对。
4. **核对首尾帧**：抠完垫灰底，只比她那一块，SSIM ≥ 0.85、PSNR ≥ 20 dB；不过就报错并留 `check-first.png` / `check-last.png`（左姿势图、右视频）。循环段还会打印首尾帧接缝的分数。
5. **编码**：头尾各 0.25 秒向姿势图渐变（首帧、尾帧和 sprite 一模一样，循环接缝也就没了），VP9 带透明通道（yuva420p、`alpha_mode=1`）、480×600、无音轨、带色彩标记。编完解一遍，确认透明通道真的在、首尾帧对得上。她碰到画布边（会被挂件切掉）的帧号会提示出来。
6. 放到 `apps/widget/assets/anim/<名>.webm`。不用登记，挂件有文件就播。

选项：`--min-ssim` / `--min-psnr` / `--ease` / `--fast` / `--out` / `--work` 同上；`--hue 60-175` 调“绿”的色相范围（绿幕偏黄或偏青时）。不要了：`node tools/clips/anim.mjs remove idle`。

### 挂件怎么播

`index.html` 里 `<img id="sprite">` 上面盖一个 `<video id="anim" muted>`，同一个框（视频画布是人物那块 240×250 再往上多 50px，480×600 是它的两倍，举手、跳起来不出画）。`renderer.js`：

- 换姿势时按 `animPlan` 排几段：每段先把 sprite 换成**这一段首帧的姿势图**（预加载过，不闪），视频真出画面（`playing`）了才显示视频、藏 sprite——首帧就是那张图，看不出接缝；一次性段播完停在尾帧，sprite 换成尾帧的姿势再接下一段。
- 一次性段播到一半状态变了：直接切到新姿势（不播退场/进场）。
- 没有文件、2 秒没 `canplay`、`play()` 被拒的名字这次会话里不再试，就用 sprite（不会刷错误）；一次性段卡住（片长 + 2 秒还没 `ended`）当播完。
- 减少动态效果（`prefers-reduced-motion`）时不播，只用 sprite；offline 时视频和 sprite 一样变灰。
- 视频显示时 sprite 的 CSS 呼吸/跃动停（视频自己会动）；递文件、拿手机、惊讶、换纸这些位移作用在 `#whale` 上，视频跟着一起动。
- 开发者工具：`roomDemo.anim()` 看要去哪、停在哪、正在播哪段、哪些没文件；`roomDemo.idleAction('stretch')` 马上来一个小动作。

## 不花钱先试一遍

`tools/clips/fake.mjs` 用 ffmpeg 造“像模型给的”假片子（H.264 + 静音音轨），整条链能跑通再去花钱：

```bash
node tools/clips/fake.mjs room bed desk /tmp/bed-desk.mp4 --shift 12,-6 --zoom 1.02   # 静态画面淡入淡出，故意偏一点
node tools/clips/room.mjs import /tmp/bed-desk.mp4 bed desk --via phone --fast
node tools/clips/fake.mjs room bed desk /tmp/wrong.mp4 --end window                     # 尾帧错了：import 会报“尾帧对不上 desk”
node tools/clips/fake.mjs anim idle /tmp/idle.mp4                                       # 绿幕：她跳一下、橙色方块飞过
node tools/clips/anim.mjs import /tmp/idle.mp4 idle --fast
```

`fake.mjs anim` 加 `--calm` 不跳也没方块（和姿势图一模一样），用来看动画和 sprite 对不对得齐。**假片子和它的登记别提交**：试完 `node tools/clips/room.mjs remove bed desk`、`node tools/clips/anim.mjs remove idle`（或 `git checkout apps/widget/assets/room2/scene2.json` 再删文件）。`tests/clips.test.mjs` 在有 ffmpeg 时也是这样各跑一遍（在临时目录里，不碰仓库；`DESK_FISH_SKIP_FFMPEG_TESTS=1` 跳过）。

![假动画在挂件里播（Electron 截图）](img/widget-anim.png)

上图是 Mac 上用假动画跑挂件截的：idle 循环 → 入睡 → 睡觉循环 → 醒来 → 回到 idle → 伸懒腰小动作 → 翻译（没有 write 动画，回到 sprite）。橙色方块只在假片子里有。

## 打包

`assets/` 整个进 .app，所以 `assets/anim/*.webm` 和 `assets/room2/clips/*.webm` 自动带上。`apps/widget/scripts/dist.mjs` 打包时报一下各有几段、打完核对包里一个不少；误放进 `assets/` 的源视频（mp4/mov）和没编完的 `*.part.webm` 不进包。大小参考：假片子挂件动画 4 秒约 0.5 MB、房间过渡片 4 秒约 0.7 MB，真片子 10 秒大概几 MB。

## 文件

| 文件 | 做什么 |
|---|---|
| `tools/clips/room.mjs` | 房间过渡片：list / prep / still / import / remove |
| `tools/clips/anim.mjs` | 挂件动画：list / prep / import / remove |
| `tools/clips/fake.mjs` | 造假片子 |
| `tools/clips/prompts/room.md`、`widget.md` | 提示词（`##` 一段一个组合/动画；`>` 开头的是给人看的备注，不进提示词） |
| `tools/clips/lib/media.mjs` | 找 ffmpeg、探测、按帧流式读写、SSIM/PSNR、VP9 参数 |
| `tools/clips/lib/frames.mjs` | 像素：抠像、对齐搜索、透明区域边界、混合 |
| `tools/clips/lib/room-still.mjs` | 房间静态画面（用 `room/lib/scene.mjs` 的规则叠图）、`scene2.json` 登记 |
| `tools/clips/lib/anim-canvas.mjs` | 挂件动画画布在绿幕图里的位置、裁切框纠正、解码滤镜 |
| `tools/clips/lib/prompts.mjs` | 拼提示词 |
| `apps/widget/lib/sprites.mjs` | 动画名、首尾帧约定、`animPlan`、画布尺寸 |
| `tests/clips.test.mjs`、`apps/widget/test/anim.test.mjs` | 测试 |

## 出处

改写自 [PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet)（MIT）：`MAKE-YOUR-OWN-PET.md` 的整条流程，`prompts/桌面宠物 10 秒动作提示词.md` 和 `prompts/睡觉动作提示词.md` 的规矩（绿幕、人物锁死、安全边距、首尾帧、睡觉三段接力、道具无 → 有 → 无），`scripts/chroma_step02.py` 的 HSV 色相抠像，`normalize_step03.py` 的对齐做法（按身高缩放、脚底和水平中位数对齐），`check_alpha.py` 的透明通道检查。他们的脚本是 Python + numpy；这里用 Node 重写（仓库的规矩是零依赖），没有跑他们的脚本。`encode_thumbs.py`、`encode_hevc_alpha.sh` 是给 Safari 转 HEVC 的，Electron 是 Chromium、直接播 VP9 透明通道，用不上。

## 已知限制

- 现在的 8 张 sprite 是从品红底抠出来的，边上有一圈品红；动画首尾帧渐变到 sprite，所以首尾那一下也带着这圈。要彻底干净得重抠 sprite。
- 抠像假设她是不透明的：半透明的特效（泡泡、zzz）能抠出来，但颜色会偏一点。
- sprite 有 CSS 呼吸（纵向最多 1.5%），换成视频那一下呼吸停了，头顶可能差一两个像素。
- 首尾帧核对用的是整体相似度：模型把她的表情改得很小（比如眨了一下眼）也可能过关，交给头尾渐变去兜。
