# 进度报告 / 交接

更新时间：2026-11-11 上午

## 2026-11-11：书桌那段录屏的三处跳变 + 全量巡检（feat/room-desk-fix，没推送、没开 PR）
用户发了一段夜里坐书桌、点台灯的录屏（`~/Desktop/录屏2026-11-10 18.20.26.mov`），说问题尤为严重。逐帧对到三处，又把 27 段片子都巡检了一遍。

**已经改好的**
- **按灯片**：原片只有去程，尾帧不是姿势图（下半身先淡掉、露出空椅子、再整个换回）。`kf-import --as lamp` 烘成「姿势 → 伸手 → 停 0.5 秒 → 收手」，开头愣着的 1.7 秒剪掉；`desk-lamp.webm` 重新导入（3.71 秒，1350 毫秒切灯）。动作本身用户说不用重画重拍。
- **台灯光晕**（用户说的「墙上白边动了一下」）：呼吸动画占着透明度，开关在一帧里弹出来 / 弹没。改成呼吸只动大小，开关 0.3 秒淡入淡出。
- **导入的帧率 bug**：即梦网页「下载」拿到的 mp4 是 24 帧放在 1/60 秒时间格上，平均帧率 24.12，`kf-import` 直接拿它重采样，2.5 秒以后每隔一帧是重复帧。加了 `steadyFps` 取整，11-08/09 导入的 13 段全部用原片重新导入（现在所有片子都是 24 帧 / 秒，逐帧变化量里没有隔帧为 0 的了）。
- **床沿 ⇄ 地毯**：她去书架拿 / 还书时走出了片子的框（框只取两头姿势的范围，从 x=490 起；书架在 x<300），画面里约 3 秒没有她。用户说资源库里的版本是对的、不用重拍——原片确实拍到了书架，是导入裁掉的。`kf-import` 加 `--region full|x,y,w,h`，两段用原片按整个窗口重新导入，她全程都在。
- **趴床玩手机循环时充电座上冒出手机**：姿势图带着「空充电座」那一小块，循环片的框盖不到床头柜，片子播着时姿势图整张藏起来、底图上的手机就露出来。房间页改成片子盖不住整张姿势图时只挖掉片子盖着的那块（`lib/scene.mjs` 的 `poseHole`）。
- **三段书桌片**（网页即梦、Seedance 2.0 mini，三段各 30 积分 + 床沿 → 书桌重拍两次各 30，240 → 90）：新书桌图做首尾帧，都已导入，首尾帧和姿势图对得上了（原来差 37，现在 < 5）。
  - 书桌循环（`vid/desk-to-desk/desk-loop-v2.mp4`）：打字 → 停下侧头想一下 → 接着打，合格。
  - 书桌 → 床沿（`desk-to-bed-v2-left-side.mp4`）：从椅子左边起身，椅子没动，干净。
  - 床沿 → 书桌拍了三版，**现在登记的是 v5，干净**：
    - v3（`bed-to-desk-v3-left-side.mp4`，写「走到椅子的右侧」）：从左边坐进去，椅子被挪到右边又挪回来。
    - v4（`bed-to-desk-v4-chair-turns.mp4`，写「走左边、椅子全程不动」）：椅子被转成侧面又转回来，脚从椅背下面穿过去。用户：「这一版直接就穿模了，把目前出现这些毛病都写到提示词里，严格控制。」
    - v5（`bed-to-desk-v5.mp4`）：提示词加了「椅子和穿模——以前出过的错一条都不许再犯」六条（`kfclip.py` 的 `DESK_RULES`，进出书桌的片子都带），动作按秒写，并且放开「把椅子直着拉开一小段、坐下后挪回原位」——椅子塞在桌前，一点不许动她坐不进去，模型才会乱挪乱转或者穿模。一次就出了：走到椅子旁伸手拉开椅子 → 从左边迈进去坐下 → 连人带椅挪回原位，逐帧看没有穿模、椅子没转、两手两脚。椅子是斜着往右后拉开的，不是严格直着往后。
  - 进出书桌走哪边：用户 11-11 说接受左边（书桌停留画面里她的腿垂在椅子左侧，模型顺着走左边）。

- **灯灭的画面**（用户看过图说「可以，接进去」）：ChatGPT 桌面版在 `shell.png` 上只把灯关掉（原图 `tools/clips/work/keyframes/inbox/lamp-off-v1.png`，和底图不用缩放平移就对齐），按台灯照得到的范围羽化成 `assets/room2/lamp-off.png`，登记在 `ambient.lamp.off`（rect [0, 0, 776, 687]）。舞台标 `lamp-off` 时 0.3 秒淡进来：老大点灯、睡觉、离线熄灯都用它。坐在书桌前的她身边那圈亮桌面（姿势图、原地片子）用 `--lamp-off-her` 跟着暗下来——先试的 `brightness + saturate` 发灰发棕、屏幕也暗了，改成褪暖色 + SVG 滤镜（红绿压得多、蓝压得少）。SVG 滤镜不能渐变，她身边那一圈是一下子变的，底图是 0.3 秒淡过去。无头 Chrome 里截过灯亮 / 灯灭 / 睡觉三张，点灯全过程也录过（灯灭 → 她摸黑伸手 → 按到那一刻灯亮 → 收手）。
- **播着别的片时关灯，灯自己亮回来**（用户装上后发现）：她在书桌前播循环 / 被戳片、或正往书桌坐时点关灯，按灯片没法播，原来走兜底「0.6 秒后直接切亮」。现在记下来（`room.js` 的 `lampPending`），等这段播完再播伸手按灯（`resumeLampPress`）；等的时候你自己又点亮了就作废，她伸手到一半你先点亮了也不会再按灭（`pressLamp` 的 `want`）；正起身离开书桌时关灯，灯就保持关着。
- **调试菜单能直接叫她去某处**（用户要的：控制她去窗边、去看书）：托盘 → 调试多一组单选「房间：她自己定去哪 / 去窗边 / 去地毯上看书 / 去书桌 / 回床沿」。主进程 `setRoomGo` 推 `room:go`，房间页 `forceGo` 把目的地钉在那个锚点（压过作息和出去逛，差事照办），房间没开会先开。「恢复自动（跟随 DSH）」也一并清掉。
- 11-11 中午这台 Mac 磁盘满过（只剩 100 MB，测试和打包都跑不动）：用户同意后删了 desk-fish 历次会话 scratchpad 里的临时文件，腾出 2.4 GB。别的项目的临时目录没动。
- **这个分支并进了 #43（feat/room-debug-sync，还没合进 main）**：用户按这个分支重装后发现开房间时挂件不藏了——那个功能在 #43 里，这个分支是从 main 拉的、没带。本地 `git merge origin/feat/room-debug-sync`，没有冲突。以后给这个分支开 PR 时，#43 先合，或者说明这里已经带着它。
- **去书架拿书：灯灭时她身边一圈光晕、灯亮时头顶被书架遮掉一角**（11-11 下午用户报的）。两处都是导入弄的，原片没毛病，没重拍：
  - 光晕：抠像把轮廓外扩 + 羽化 + 拖尾，这一圈里是片子里亮着灯的背景，灯灭时底下换成暗的就成了一圈暖色亮边。`herMatte` 加 `o.ring`（`MATTE_RING`）：身子外面这一圈按每个像素和背景的差给透明度，和背景一样的地方透明。`kf-import` 现在一律带着。量过：床沿 → 地毯抽 10 帧，带进成品的背景像素 57905 → 12892（22%），她身上的不透明度 0.991 → 0.980。（第一轮；发际线上的细亮边第二轮收掉了，见下。）
  - 头顶缺角：导入默认把左上角 16%×12% 当「AI生成」水印挖掉换回底图；这两段用了 `--region full` 以后那块正是书架，她伸手拿书时头伸进去就被挖掉。两段原片左上角都没有水印（看过），加了 `--watermark off` 不挖。
  - 只重导了床沿 ⇄ 地毯两段。**书桌几段（床沿 ⇄ 书桌等）是旧抠像导的，灯灭时椅子和桌沿边上也有一点暖色边，比这两段轻，还没重导**——等用户说要不要。
  - **第二轮（同一天，用户看完说还不干净：呆毛绕出来的那一小块、两条腿中间的缝、边缘）**：原因是抠像在半分辨率上比、还先模糊过，窄缝和小圈分不出来；边缘那一两个像素是她和亮背景混出来的颜色，透明度再低也是一道亮边。加了原分辨率的精修 `refineMatte`（`tools/clips/lib/matte.mjs` 的 `MATTE_FINE`，注释里写了每条规则和试过没用的做法）：
    - 边：从外面往里最多 6 步，像背景的收掉；紧挨着的 2 个像素解出透明度、颜色换成她自己的。
    - 缝和圈：像背景的像素连成片，够大、四周反差大、而且（通到外面 / 离外面只隔薄薄一层 / 里面 ≥ 40% 和背景一模一样）才收。光凭颜色分不开「腿缝里带影子的地板」和「她身上碰巧同色的头发、袖子」——只按颜色收的几版，头发上被挖出细缝，透出后面家具的线条。
    - 灯灭那张图盖到的地方（`ambient.lamp.off.rect`）收得狠一些，别处保守：别处片子的背景和房间一样，留着看不出来。
    - 留全检查分成两道：精修前 ≥ 97%（原来的，查把她当背景抠掉），精修后 ≥ 95%（`MIN_COVERAGE_FINE`；停留画面的轮廓是实心的，呆毛圈、腿缝在里面都算她）。两段：床沿 → 地毯 96.8% / 97.9%，地毯 → 床沿 98.0% / 96.6%。
    - 量过（床沿 → 地毯抽 10 帧，和最早那版比）：带进成品的背景像素 57905 → 7800（13%）。抽 8 个时刻放大看，她身上没有洞，书架前腿缝开了，边缘没有亮边。
    - **还剩的**：呆毛圈抽查 4 帧里 1 帧没抠掉（圈里正好是墙上画框的边，片子里背景有一两像素的晃动）；脚下的影子、她走过时地上变亮的一小片还是片子里亮灯时的样子（试过按「背景 × 倍数」收，会误伤她，只在灯灭那块贴着外沿的地方用）；成品从 3.9 MB 涨到 5.3 MB（透明通道的边更细）。
  - **第三轮（同一天，用户：「图扣的还是不干净，有什么别的办法吗」）**：和背景比颜色到头了（她身上同色的地方、缝里带影子的地板、被照亮的墙和地在颜色上重叠）。换成 **macOS 自带的主体分割 + 差**，用户看过 4 帧试验后同意接进导入流程：
    - `tools/clips/lib/subject-mask.swift`（Vision 的 `VNGenerateForegroundInstanceMaskRequest`）：rgb24 帧进、每帧一张标签图出；`tools/clips/lib/subject.mjs` 负责编译（`swiftc`，产物在 `tools/clips/work/bin/`，不进仓库）和调用。没下载任何东西。整段 241 帧约半分钟。
    - `pickSubject` 挑出哪个主体是她，`subjectMatte` 合成：模型说是她的照收，漏掉的手 / 呆毛靠「连着她、反差大」补回来，边缘解透明度、换成她自己的颜色。
    - 模型单帧会出三种错，都拿上一帧的她补救（不然那一帧退回旧抠法，影子光斑回来，闪一下）：把她和整块地毯圈成一个（床沿 → 地毯 12 帧、地毯 → 床沿 13 帧）；完全没认出她（4 帧、1 帧）；漏掉一大块头发（1 帧、5 帧）。导入时会报这三个数。
    - 只在 macOS 上有；别的系统或 `--subject off` 退回第二轮的 `refineMatte`。测试里模型结果是手画的 0/1 图，`swiftc` 和小工具用替身。
    - 核对：两段各抽 10 个时刻放大看，轮廓贴着她，身上没有洞，书架碎片、地上的光斑、大块影子没了；逐帧数不透明像素，相邻帧没有突变（补救之前第 45 帧头发丢一块，能抓到）；首尾帧对得上、没有跳切。留全：96.x 降到 95.5% / 98.3%、97.8% / 95.4%（**离 95% 的门槛很近**，换片子时可能要看 `matte-first.png`）。
    - **还剩的**：呆毛在个别帧整根丢、或者圈里那一小块没抠掉（模型认不出这么细的东西，要彻底解决得试动漫专用的分割模型，需要下载）；脚下留着贴着鞋的一小块影子；刚起身那几帧被子一角跟着她动过，被当成她带进来；模型没认出她的那几帧手里的书边缘偏虚。**书桌几段还是旧抠像，没重导。**
  - **书桌两段过渡片也按第三轮的抠法重导了**（用户点的「重导书桌几段」）：`bed-to-desk-v5.mp4`、`desk-to-bed-v2-left-side.mp4`，窗口 211,154,1268,713，加 `--moved keep --min-coverage 0.9`。为它们加了四样：
    - `--moved keep`（`subjectMatte` 的 `moved`）：拉开的椅子不是她，模型不圈，房间里的椅子又还在原地——和她不连着、但反差大的整片（≥ 150 像素）也从片子里留下。
    - 第 0 帧的「上一帧」= 起点停留画面里的她：书桌 → 床沿开头 27 帧她坐在椅背后面，模型认不出，原来这些帧退回旧抠法、第 27 帧跳一下。
    - `mergedMin`：模型圈的是桌子 / 地毯、只蹭到她的边时（和上一帧的她重合不到 70%），当成没认出她。没有这条时第 23–25 帧她的头被挖空、透出笔记本。
    - 精修后的留全只数停留画面里和空房间不一样的地方，外加 `--min-coverage`：书桌停留画面的轮廓是一大团（笔记本、椅子都在里面），而且那张图的笔记本屏幕和房间里的不一样，尾帧 93.7% 里少的那些是屏幕和椅背缝，不是她。
    - 地毯两段用最终代码又导了一遍（成品和代码对得上）；留全因为算法改了变成 97.2% / 99.3%、99.1% / 97.1%。四段逐帧数不透明像素没有突变（床沿 → 地毯第 49 帧 0.305 是她迈步，看过），首尾帧对得上、没有跳切。
    - **书桌上原地的三段没换**：打字循环导出来和原来几乎一样（原地循环本来就并上停留画面的整团轮廓，灯灭时靠房间页的 `--lamp-off-her` 滤镜压色），恢复成原来的文件；被戳、按台灯被留全检查拦下（85–89%：它们的关键帧轮廓也是一大团），没强行导。
    - **还剩的**：书桌 → 床沿她离开椅子那一下，地板上有一小块她的影子被 `--moved keep` 当成家具留下；开头那 27 帧是沿用上一帧抠的，桌面右上角偶尔带进几个小碎点；她的头在最左边那几帧贴着片子的左边界，有一条虚边（重导前就有）。
  - **11-12 凌晨用户录屏（`~/Desktop/录屏2026-11-12 00.09.52.mov`，灯灭着去书桌再回床沿）报了两处，都是导入的问题，原片没毛病，没重拍**：
    - **4–5 秒、12–13 秒笔记本和桌面亮一下**：片子头尾半秒向停留画面渐变（连透明度一起混），书桌那张停留画面的抠图是一大团、带着亮着灯的桌面和笔记本；灯灭时房间页只给停留画面和原地片压色（`--lamp-off-her`），过渡片不压。上一轮把片子抠干净以后这一下更显眼。改成书桌那一头只拉颜色、透明度照片子自己的（`mixColour`）；别的锚点照旧（巡检：首尾帧和停留画面的差，非书桌那头 0.0%，书桌那头 1.2–1.6%——那张抠图里的笔记本屏幕本来就和房间里的不一样）。
    - **路过墙上那幅画时头缺一角**：又是左上角水印框（和 11-11 书架那次同一个原因）——书桌两段没加 `--watermark off`，她站起来时头伸进去 28 帧。两段原片左上角都没有水印（看过）。顺手：导入现在会数「她进到被挖掉的那块」的帧数并报出来；两段同时改成 `--region full`（她的头也伸到了两头姿势范围的左边界外）。场景里这两段的 `rect` 从 332 起变成 212 起。
    - 顺带两处抠像改动（四段都重导了）：干净背景改成只取模型说不是主体的帧（`medianPlateMasked`——原来「和底图差得多就换成底图」把笔记本屏幕也换了，笔记本每帧都算「和背景不一样」，她一靠近就被连着带进来）；「反差大」只认成片的、不认一两个像素宽的细线（`MATTE_SUBJECT.thin`，家具的边）。
    - **还剩的**：书桌 → 床沿开头不到一秒，笔记本屏幕本身还取自片子（片子里屏幕画面在变），左边缘有一道很细的暖色线；灯灭时她到书桌 / 离开书桌的那一下，她自己会从不压色跳到压色（房间页的滤镜是一步切的，SVG 滤镜不能渐变）——这个没改，要改得动房间页。装好的挂件里没有亲眼看过灯灭的效果，只在合成图上看的（合成图不带房间页的压色）。
  - `--watermark off` 没有单独的测试（在 `kfImport` 主流程里）；收边、精修有（`tests/clips-kf.test.mjs`）。

**等用户定 / 还没做**
- **玩手机循环 4.08 秒处的硬跳**（眼睛闭 → 睁、腿换位置）：是即梦原片里就有的，重新导入没用。要么重拍（这段本来也该按「空充电座」的新停留画面重拍，首尾帧已备在 `vid/phone-to-phone/`），要么导入时在跳的地方混几帧。
- 11-11 中午用户说先装上看效果：Mac 挂件已按这个分支重装（三次，带关灯的修复和调试菜单的「房间：去…」）。没推送、没开 PR。

**这一轮踩到、下次直接用的**
- 即梦命令行（`jimeng-novel`）里 Seedance 2.0 mini 不支持首尾帧，网页版支持；用户要求走网页 mini。
- 网页流程今天照旧能跑：首尾帧模式 → hook `showOpenFilePicker` + 临时 input → `file_upload` → 点槽；换下一段前 `[class*=remove-button-container]` 把两张图都删掉；提示词点进输入框 ⌘A 再 `type`。下载用 `recv.mjs`（`fetch(video.currentSrc)` 成 blob 再 POST 到 127.0.0.1:8899），今天没再弹「允许本地网络」。
- ChatGPT 桌面版的包名现在是 `com.openai.codex`；贴图还是要全屏接管（⌘V），右键图片「复制图像」→ `clip-save.sh`。
- 巡检脚本在对话的临时目录里，没进仓库：无头录屏逐段录 + 直接比源片（首尾帧和姿势图的差、逐帧变化量找跳切和重复帧、姿势图有没有超出片子的框、她有没有走出框）。

## 新对话从这里接（2026-11-10 上午整理）
**现在的状态**
- `main` = PR #42（房间鼠标互动 + 第一批 11 段互动片 + 反应片烘成「姿势 → 高点 → 倒回姿势」），Mac 挂件和 Windows 桥都装的是这版。
- **PR #43（`feat/room-debug-sync`）开着、CI 绿，等用户合**：调试菜单锁定的状态同步到房间；房间开着时挂件自动藏起来。Mac 挂件已经从这个分支装了（合并后内容一样，不用重装）；Windows 不用动（没碰桥）。
- 测试 452 全过。即梦余额约 190 积分（会员号，每天回一点）。

**没验证到的**
- 反应片在 **Electron 里**真播的样子没亲眼抓到：无头 Chrome 录屏是好的（正放 → 停半秒 → 平滑倒回），Electron 里只确认了点她算戳、互动报到桥、没有片子加载失败。用户自己戳一下六处（床沿、睡觉、玩手机、书桌、地毯、窗边）看一眼最快。
- PR #43 的两条在 Electron 里也没实测（只有单元测试）：托盘「调试」切状态看房间跟不跟；开房间看挂件藏不藏、关房间回不回。
- Windows 实机的挂件 / 房间没看（Windows 上只有桥，挂件在 Mac）。

**还欠（按用户原来定的顺序）**
1. **9 段小动作**（`actions`，叫醒要用的那段叫 `bed-stretch`；关键帧 `stage/bed-stretch.png`、`bed-whale.png` 等已出）：约 270~405 积分，余额不够一次拍完，先列计划等用户点头。
2. **6 号窗边被戳**：现在是侧身回头，用户要「只转脖子」；要先在 ChatGPT 对话「6 窗边被戳」里重出关键帧，再拍一段（30 积分）。
3. **巡检表 → 重做 2~3 段旧片**（还没开始列）。
4. 反应片「三成只播一半」（`REACTION_HALF_SHARE`）要不要关，用户还没定；长期把「啾」换成她自己的 AI 声音。

**这一轮踩到、下次直接用的**
- 即梦拍片：5 秒片里动作只有 1 秒时模型会乱动（睡觉翻身前四版都翻整圈 / 回荡）；提示词把动作拖满 1~4 秒能减轻，实在不行**同一提示词点「重新生成」**，第五版就对了。逐帧算「每帧 vs 尾帧的距离」，单调下降才算一次到位。
- 即梦下载落不了盘：`node tools/clips/keyframes/recv.mjs <目录>`，页面里把 blob POST 到 `127.0.0.1:8899`，用户点一次「允许访问本地网络」。
- 反应片导入：`kf-import … --as reaction` 自动烘倒回那半；老片 `kf-rebake <锚点>`。本地预览用 `serve-room.mjs`（要 Range），录屏 `record-room.mjs`，戳之前等 `!roomDemo.clipping() && !roomDemo.walking()`。
- Windows 更新桥：这次 `reload-bridge.mjs` 热替换**没生效**（新路由 404），`node mac/dsh-restart.mjs` 重启才行；装完用 GET `/desk-fish/interact` 回「只支持 POST」判断新桥在不在。

## 2026-11-10 早上：睡觉被戳定稿；反应片改成烘好的「姿势 → 高点 → 倒回姿势」（feat/room-interact-code，PR #42）
- **睡觉被戳翻身**：即梦前四版都翻一整圈或中途回荡（5 秒片里只有 1 秒动作时模型会用空余时间乱翻；关键帧换成「侧卧朝床尾」、提示词拖满 1~4 秒都只是减轻）。用户用同一提示词点「重新生成」的第五版一个方向一次到位（逐帧 vs 尾帧距离从 1.75 秒起单调下降、3.5 秒到位），已导入：`sleep-poke.webm` 高点 3083 毫秒。原片 `tools/clips/work/keyframes/vid/sleep-to-sleep-poke/v5-regen.mp4`（v1~v4 也留着，便于对照）。
- **倒放的 bug（录屏发现）**：原来反应片只做到高点，房间页每 33 毫秒把 `currentTime` 往回拨一格当倒放。VP9 整段只有开头一个关键帧，每次 seek 都从头重解几十帧，82 次 seek 只完成 51 次、画面根本不刷新——她定在高点，最后啪一下跳回首帧。多打关键帧体积 3.4~12 倍，不取。改成 **导入时就把前半倒过来接在高点后面烘进片子**（`lib/media.mjs` 的 `mirrorFilter`，`kf-import --as reaction` 自动做；老片 `kf-rebake <锚点>` 原地重烘，六段都重烘了，0.5~1.2 MB），房间页正放到高点停半秒再顺着放完、靠 `ended` 收尾，只播一半时停完跳到镜像位置（`ms − end`）再放。无头录屏：正放 2.6 秒 → 停 0.5 秒 → 倒回 2.5 秒，每帧都在变。
- **即梦下载落不了盘**（Chrome 拦了该站的自动下载，`<a download>` 连用户手点都没文件）：新加 `tools/clips/keyframes/recv.mjs`，本机起个收文件的小服务，页面里把 fetch 到的 blob POST 过去；第一次会弹「允许访问本地网络」要用户点允许。
- 测试 450 全过（反应片那条改成「停完接着放」，新加「只播一半跳镜像位置」和 `mirrorFilter`）。还欠：9 段小动作（余额约 190）、6 号窗边被戳只转脖子、巡检表重做旧片。
- **PR #42 已合并、两边都装上了**：Mac `bash mac/install-widget.sh` 重装挂件；Windows 仓库副本更新、`install.mjs` 装桥 + 工具、`reload-bridge.mjs` 热替换这次**没生效**（`/desk-fish/interact` 还是 404/405 空响应），`node mac/dsh-restart.mjs` 重启后路由活了（GET 回「只支持 POST」，`/growth` 多了 `interactions`）。
- **调试菜单（用户提的两条）**：① 锁定状态时房间页不跟着变——有 life 时作息压过状态，现在锁定时 `fish:life` 推 `null`、房间只跟锁定的状态走，恢复自动再推回作息；② 房间窗口显示时挂件自动藏起来、关房间再回来（用户自己藏的不碰，`--smoke` / `--capture` 不动）。测试加了两条。

## 2026-11-10 凌晨：互动片第一批 11 段出完并登记（feat/room-interact-code，PR #42）
- **关键帧**：10 张用 ChatGPT 桌面 App 出（computer-use 全屏控制），全部基于现有停留画面局部修改；用户逐张审，7 张重做（娇羞 → 俏皮、三只手、只转头不转身、笔记本/鲸鱼抱枕被画没、符号擦坏耳朵）。玩手机那张床头柜手机的问题牵出 `phone.png` 停留画面本身床头柜上有手机：充电座那块改用 GPT 直接画的空座，`poses/phone.png` 重做。
- **即梦（会员号，740 → 290 积分）**：6 段被戳反应（姿势 → 高点）、按台灯 1 段、床沿 ⇄ 玩手机重拍（从充电座拿 / 放手机）、床沿 ⇄ 地毯重拍（10 秒，去书架拿书 / 还书，用户说书不该从围裙里掏）。床沿被戳、玩手机被戳各多点了一次提交（各多一份 -b，没用上）。
- **`kf-import` 加 `--as reaction|lamp|action`**（`to` 是关键帧名不是锚点）：登记进 `reactions.<锚点>`（`peakMs` 自动 = 「到位」那一帧，`settleIndex`）、`lamp`（`toggleMs`）、`actions.<锚点>[]`；`room-still.mjs` 新增 `registerReaction / registerAction / registerLamp`，按顶层字段找位置（`ambient.lamp`、`hotspots.lamp` 不会被误改）。按灯那张的轮廓只能是她（原来并进了台灯 + 笔记本那块，核对报「没留全 83%」）。
- **认片**：`tools/clips/keyframes/identify.py` 按首尾帧认出下载的 mp4 是哪段；`kfclip.py` 认识 10 个关键帧名。即梦坑：换比例要先删两张图（`[class*=remove-button-container]`）；上传槽位置随提示词长短漂；原片直接 fetch 页面 `<video>` 的 vlabvod 地址再自建 `<a download>`。
- **验证**：`npm test` 448 全过（互动测试里「没登记时用循环顶着」那些改用去掉 reactions / lamp 的裸场景，另加一条正式场景戳她播 `bed-poke.webm`）；无头 Chrome 里戳床沿播 `bed-poke`、点灯「看一眼」复用它。**Electron 里还没看**，等用户合 PR 后装 Windows。
- **还欠**：9 段小动作（预算约 270~405，积分剩 290，要等回积分或再充）；6 号窗边被戳现在是侧身回头（用户想要只转脖子，ChatGPT 那次没出图）；巡检表 → 重做 2~3 段旧片。

## 2026-11-09 晚：房间鼠标互动 + 动画优化的代码部分（feat/room-interact-code，PR 待用户合）
- **按 [docs/room-interaction-plan.md](docs/room-interaction-plan.md) 做了 A、B 两条线的全部代码**，片子一段都还没有，所有反应都先退回现有循环 / 姿势图顶着。细节见 [docs/widget.md「鼠标互动」](docs/widget.md#鼠标互动2026-11-09)、[docs/clips.md「登记格式」](docs/clips.md)、[docs/bridge-api.md `POST /desk-fish/interact`](docs/bridge-api.md)。
- **房间页**（`room.js` + 新的纯逻辑模块 `room/lib/interact.mjs`、音效 `room/lib/sound.mjs`）：
  - 命中按她当前姿势图的不透明像素（canvas 取透明通道，取不到退回矩形）；悬停 = 手型 + 1 像素柔光描边；左键 = 戳；**右键 = 成长条**（原来悬停 / 左键弹成长条取消了）。
  - 戳她：播 `reactions`（正放到 `peakMs` 停 0.5 秒再一格格倒放、0.8~1.2 变速、三成只播前半），没登记播循环；台词「嘿嘿」→「痒」→「别戳啦」，单日超 30 次换不耐烦的；播放中再点完全忽略；走路 / 过渡片中不理会；`wake` 处重播看手机 +「等下，在回你消息呢」。
  - 叫醒：睡着 10 秒内连戳 3 下（翻身播着的几下也算数），第三下走「睡觉 → 坐床沿」→ `bed-stretch`（有就播）→「……叫我干嘛」→ 坐 30 秒 → 躺回去。用「差事」（errand）这一层临时压过作息的目的地。
  - 家具（`scene2.json` 新字段 `hotspots`，已登记四件）：台灯开 / 关（状态机：作息 + 用户，作息切换收回用户设的；醒着看一眼 + 一句；在书桌干活时被关灯「黑着怎么干活」伸手按回来，有 `lamp` 片就在 `toggleMs` 那一刻切灯；睡着时被开灯 20~60 秒后演「开灯干嘛」——坐起、走到书桌按灭、回去睡，10 分钟内再开只翻身「……」）、床头柜手机亮 5 秒（时间 + 老大最近一条消息前 20 字，走新推送 `fish:chat-latest`）、笔记本屏幕放大 5 秒（`life.live.detail` 一句话 / 桌面）、窗户切雨声（只在下雨时）。亮屏是 CSS / SVG。
  - 音效 Web Audio 现场合成（啾 / 咔哒 / 叮 / 雨声），托盘「房间音效」开关记 `widget.json` 的 `sound.enabled`，默认开、0.3，睡着减半，窗口不在前台不出声。
  - 小动作：新字段 `actions`（每处多段，随机轮换不连播同一段，没登记照旧 `loops`），`LOOP_GAP_MS` 15~45 秒，`ROAM_DELAY_MS` 30~90 秒，加路过型事件（三成多的出门只去窗边站约 20 秒就回）。
- **主进程**：`room:interact` 攒着、去抖 3 秒 `POST /desk-fish/interact`，桥不在线每分钟重试、退出前写进 `widget.json` 的 `interact`；`fish:chat-latest`、`fish:room-sound` 两条新推送。
- **桥插件**：新路由 `POST /desk-fish/interact`（`lib/interact.js`）：按天记 `interact.json`，每天前 10 次计成长（`growth` 新计数 `interactions`，一次 2 经验，称号「第一次被老大戳」「老大的玩伴」），每天汇总一句写进她的小本本 `notebooks/房间互动.md`（一天一段，recall 翻得到），`/growth` 的 `recent` 也带这句。**Windows 上要重装桥插件并重启 DSH 才有**，在那之前挂件攒着不丢。
- **测试** 446 个全过（新加 `apps/widget/test/interact.test.mjs` 23 个、`tests/bridge-interact.test.mjs` 5 个；`cd apps/widget && npm test` 也能跑了）。无头 Chrome 里用 `roomDemo` 真跑过：透明角不算命中、身上算；戳 → 循环 + 气泡；右键 → 成长条；点灯 → 压暗 + 台词；手机 / 笔记本亮屏；窗户切雨声；在书桌被关灯 0.6 秒后按回来。截图在 `docs/img/room-interact/`。**Electron 里还没看**（云端 / 无头没法开窗口）。
- **还缺的片子**（主对话用即梦生成后按 docs/clips.md 的格式登记，代码不用改）：6 段被戳 `clips/<锚点>-poke.webm`（`reactions`，要登记 `peakMs`）、按台灯 `clips/desk-lamp.webm`（`lamp`，要登记 `toggleMs`）、9 段小动作（`actions`，叫醒要用的叫 `bed-stretch`）。
- **已知取舍**：反应片的「随机只播后半」没做（从中间开始播首帧对不上姿势图，会跳一下），改成全段 / 前半两种；手机在她手里（`wake`）时点床头柜没反应；来消息时差事（叫醒 / 开灯小剧情）作罢先顾消息。

## 2026-11-09：修了静止 / 播放的色差；睡着时来消息改成在床上拿手机看（feat/room-wake-phone）
- **用户的两条反馈**：① 静止状态和播放动画时有色差，很突兀；② 床头柜上就放着手机，睡着时收到消息应该睁眼拿起来看，是老大发的就打字回、放回去接着睡；要用电脑就放回手机走到电脑前。
- **色差查下来三个原因**（细节见 docs/clips.md「静止和播放时的色差」）：
  - 床沿 ⇄ 地毯两段整块不透明：即梦出的画面比窗口小，补的黑边让抠像把整个画面当成她。改成补边不算她（`validRect`）、大洞不填（`MATTE.maxHole`）。
  - 原地循环按轮廓外扩取视频，带了一圈视频版的房间。改成按差异抠。
  - 视频重画的她偏亮或偏暖：新加 `tools/clips/lib/her-color.mjs` 按她身上的统计往停留画面拉；头尾渐变 0.25 → 0.5 秒。
  - 16 段全部重导（书桌循环要 `--min-psnr 19`）。浏览器实测六个循环每帧色差都在 ±2 级以内（原来 9–10 级）。
- **新的第七处「睡醒看手机」（锚点 `wake`）**：
  - 停留画面：拿睡觉那张当底图，让即梦画她睁眼、一手搂鲸鱼一手举手机。第一版 4 张都是三只手（我挑图时漏看了，用户指出），用消除笔去掉一只。床头柜上的手机在 `room-nophone.png` 里去掉了，充电座保留。
  - 3 段片子：睡觉 → 拿手机，看手机循环（打字、笑一下），拿手机 → 坐床沿。拿手机 → 睡觉用倒放。都逐帧数过手，都是两只手。
  - 三只手的旧版留在 `vid/*/…-3hands.mp4` 和 `key/睡醒看手机-三只手.png`。
- **房间页逻辑**（`scene.mjs` 的 `WAKE` / `wakeDestination`）：
  - 来消息时目的地是睡觉 → 记 `wokeUp`，去 `wake`。拿着手机时循环片隔 0.6–2.5 秒就播。
  - 回话后气泡那 8 秒还拿着手机，之后回去睡。
  - 拿着手机满 8 秒（`WAKE_READ_MS`）且 `life.live` 是看视频 / 画图 / 调研 / 发东西 → 去书桌（wake → 床沿 → 书桌，两段接着播）。
  - 躺着看手机不开灯。醒着时来消息还是原来的趴床玩手机。
- **积分**：停留画面 12 + 消除笔 2 + 视频两轮 180 = 194，即梦剩 250。原片下载都经用户同意。
- **测试** 415 个全过，新加：
  - `apps/widget/test/wake.test.mjs`
  - `kf-scene.test.mjs` 里七处 + 整条「睡着收消息」流程
  - `tests/clips-kf.test.mjs` 里补边、大洞、调色
- **验证**：浏览器里两条流程都跑通，暂停在循环片中间截图核对过（播放中截图会出现半透明，是截图工具截透明视频的问题，页面上片子不透明度是 1）。**Electron 里还没看**。
- **还没做**：
  - 开 PR，等用户说合再合；合之前不重装挂件。
  - 她正在躺下的那 5 秒里来消息，会直接淡入拿手机的画面（没有片），少见，先不处理。

## 2026-11-08 22:00：首尾帧片子换成正式场景，挂件重装（feat/room-kf-default）
- #34 合并后用户说「没看到效果」：新片子只在预览场景，桌面上跑的又是打包好的 `~/Applications/啾啾.app`。用户说「换上并重装」。
- **`scene2.json` 换成首尾帧那套**：六处停留画面（床沿、睡觉、玩手机、书桌、地毯、窗边），床沿是中心；先去掉了自由走动（floor / spot）和没有画面的书架、前面两个锚点。作息和闲逛只会去这六处（闲逛：地毯、窗边；发呆按十分钟在地毯和窗边轮换）。`scene2-kf.json` 删了，`kf-import` 默认登记进 scene2.json。
- **旧的整套场景存成测试样本** `apps/widget/test/fixtures/scene2-classic.json`：走路、坐下、合成图、作息这些机制还在（熄灯时、没登记片子时照样用），52 个按旧场景写的测试改读样本；新加 `apps/widget/test/kf-scene.test.mjs` 测正式场景（六处都有姿势图和循环、床沿进出都有片、作息只去有的地方、房间页一开就坐在床沿、窗边 → 书桌经床沿）。`fake.mjs room` 加 `--scene`。测试 408 个全过。
- **修了「透明方框」**（用户装上后看到的）：① 姿势图和片子原来自带一块不透明的房间背景（矩形），盖住了房间页另外叠的窗外提亮、雨丝，窗户那里出现一个没提亮的方框；片子播放时窗外提亮层又被提到片子上面，会压到她头上。改成姿势图是只有她的 RGBA 抠像（`matte.mjs` 的 cutout：从停留画面和底图还原她的颜色和透明度），片子编成带透明通道的 VP9，登记时标 `alpha: true`；房间页播这种片子时，淡入完就把底下的她藏起来（hideUnder），窗外提亮和雨丝不再提到片子上面。② 刚打开房间时，旧的站立小人会淡出 0.4 秒，在她身上叠一个半透明影子：进场一步到位时连 CSS 过渡也关掉。用同版本 Electron 开房间页逐帧截图核对过，两处都没了。
- **熄灯也能播片了**：带透明通道的片子只有她，书桌是底下实时画的，熄灯不用再退回旧走路。

## 2026-11-08 21:00：14 段片子都做完了，房间页里能走一整圈（预览场景）
- **又生成了 12 段**（每段 30 积分，共 360，剩 404）：坐床沿 → 睡觉 / 玩手机，床 ⇄ 书桌、床 ⇄ 窗边，床沿 / 睡觉 / 玩手机 / 书桌 / 窗边 五个原地循环；外加「床沿 → 书桌」重做一次。
- **床沿 → 书桌第一版不能用**（用户看出来的）：她把椅子拉开后直接穿过椅子坐下。重做时提示词写清楚从椅子侧面绕进椅子和书桌之间再坐、身体不能穿过椅子和书桌，第二版是从椅子左侧侧身进去坐的，没穿模。第一版留在 `vid/bed-to-desk/bed-to-desk-v1.mp4`。
- **睡觉 / 玩手机 → 坐床沿用倒放**（`kf-import --reverse`），不另外生成。
- **全部登记在 `scene2-kf.json`**：10 段过渡 + 6 个原地循环 + 6 张姿势图。预览场景去掉了自由走动（floor）和没有姿势图的书架、前面两个锚点，免得混进旧 sprite。床沿是中心：两处之间没有直达片时，房间页先播回床沿那段再接下一段（`room.js` 的 advanceComposite，新测试 hub）。
- **房间页巡游录屏** `tools/clips/work/keyframes/vid/room-tour.mp4`（68 秒）。
- **修了「身子和床单叠在一起」**（用户在巡游录屏 39 秒、47 秒看出来的，是床沿 → 玩手机和它的倒放）：即梦原片没问题，是 kf-import 抠像拿整段视频的逐像素中位数当背景，她趴在床上超过一半的帧，中位数就是她，于是把她当背景抠掉、换成了空床。改成中位数和底图差太多的地方用底图（`matte.mjs` 的 fillPlate），并加了检查：首尾帧里她的身体核心至少留下 97%，否则不写进素材（这次查出来修之前床沿 → 玩手机首帧只留下 93%）。8 段走动 / 换姿势片全部重新导入，原地循环本来按停留画面的轮廓取，没受影响。测试 389 个全过。
- **下载片子**：资产页「视频」标签里挨个打开 → 拦截「下载」的 blob → 自己存成 jm-NN.mp4；再按首尾帧和各段的 first/last.png 比对自动认出是哪段（`vid/jm-map.json`）。资产页按生成时间倒序，旧片子也在里面，靠文件大小去重。
- **测试** 388 个全过（`life.test.mjs` 里「发呆时自己逛」偶尔会挂一次，是随机挑空地的概率测试，单独跑和再跑都过，跟这次无关）。
- **还没做**：① 把 scene2-kf.json 换成正式的 scene2.json（要决定书架、前面两个锚点怎么办：删掉，或者再做停留画面和片子），作息 / 状态逻辑里会去书架、前面、空地的地方也要跟着改；② 熄灯时片子盖着书桌那块就不播（现有逻辑），晚上去书桌会退回旧流程，要么熄灯版另做、要么放宽；③ Electron 里实际看一眼（录屏都是无头 Chrome）；④ 提交 / 开 PR。

## 2026-11-08 晚上：首尾帧片子接进房间页了（床沿 ⇄ 地毯 + 地毯读书循环），还剩 11 段要生成
- **三段片子已做好、在房间页里跑通**：坐床沿 → 地毯读书、地毯 → 坐床沿、地毯读书原地循环（三次都是限免，0 积分；现在 764 积分）。房间页录了一整圈（床沿 → 走到地毯 → 看书循环 → 起身走回床沿），在 `tools/clips/work/keyframes/vid/room-cycle.gif` / `.mp4`。
- **原片怎么下载**（用户同意下载即梦生成的片子）：页面里 hook `URL.createObjectURL` 截住「下载」准备好的 blob，再自己建 `<a download="xxx.mp4">` 用 `dispatchEvent(new MouseEvent('click'))` 点一下，直接存进 `~/Downloads`，没被「自动下载多个文件」拦。
- **新命令 `room.mjs kf-import`**（见 docs/clips.md「首尾帧 = 两张停留画面」）：对齐、核对首尾帧、调色、按视频自己的时间中位数背景抠出她（其余用清晰的底图，没有方框）、左上角水印换回底图、头尾向停留画面渐变、裁出姿势图、登记。小工具挪进了仓库 `tools/clips/keyframes/`（keyframe.py、stitch.py、kfclip.py、prompts.md、record-room.mjs、probe-room.mjs）；停留画面原图、轮廓、下载的原片还在 `tools/clips/work/keyframes/`（不进 git）。
- **先登记在预览场景 `assets/room2/scene2-kf.json`**，线上的 `scene2.json` 没动（床和地毯一换成新姿势图，别的锚点还是旧 sprite，走路也是旧的，混着不好看；片子齐了再整体换）。浏览器看 `room/index.html?scene=scene2-kf.json`。
- **房间页**：scene2.json 新字段 `loops`（原地循环片，坐在那个姿势里闲着时隔 20~60 秒播一遍）；`?scene=` 换场景预览。测试 387 个全过（新加 tests/clips-kf.test.mjs 和 clip.test.mjs 里两条 loops）。
- **修了一个测试会删真文件的坑**：`tests/clips-seq.test.mjs` 的端到端测试往真的素材目录写 `poses/bed.png`，测完直接删，把首尾帧的姿势图也删了；改成先备份同名文件、测完还原。
- **没提交**：改动都在 feat/room-roam 的工作区里（#34 还开着）。
- **下一步**：剩下 11 段——床上 2 段（坐床沿 → 睡觉、坐床沿 → 玩手机，可倒放）、走路 4 段（床 ⇄ 书桌、床 ⇄ 窗边）、原地循环 5 段（床沿、睡觉、玩手机、书桌、窗边）。会员每段 30 积分，约 330 积分（剩 764），**要用户点头再花**。`kfclip.py` 已经把这些组合的窗口、首尾帧、提示词都备好了（`vid/<from>-to-<to>/`）。都齐了以后：房间页改成按状态挑片子播（不再自由走动 / sprite 走路），把 scene2-kf.json 换成 scene2.json。

## 2026-11-08 傍晚：6 张停留画面做好了，等用户确认后生成视频
- **会员号上生成了 7 组（28 张，约 84 积分，剩 751）**：6 种姿势各 4 张，外加一组「抱着鲸鱼抱枕睡」。第一组睡觉 4 张都把床头的鲸鱼抱枕弄没了（她躺在抱枕的位置），接视频时抱枕会凭空消失，所以补了一组让她抱着抱枕睡（她躺在被子上面、穿着鞋，没盖被子）。
- **选了这 6 张**（候选编号是页面里拦到的顺序）：坐床沿 #2、睡觉 #25（抱鲸鱼）、玩手机 #8、书桌 #12、地毯 #16、窗边（重做）。备选：睡觉 #6（盖被子但没抱枕）、地毯 #18。
- **窗边重做了**：用户看了说「应该再往窗边走一走」，其它都挺好。原来 #23 站在地毯边上；改提示词让她紧贴窗下的护墙板站（书桌和床头柜之间），又生成 4 张（12 积分，剩 739），选 `cand/w05`：贴窗、个子跟原来差不多。同组 #4 更贴墙，但比原来还高一圈，站得更靠里反而更大，透视不对，没用。旧的留在 `key/窗边-旧.png`。抠好盖回空房间的成品在 `tools/clips/work/keyframes/key/*.png`（1536×1024），总览 `key/overview.jpg`，候选原图（缩到 1536×1024）在 `cand/`。
- **卡点解了：不用 Chrome 下载也能拿原图**。页面里 hook `URL.createObjectURL`（存 blob）和 `HTMLAnchorElement.prototype.click`（blob 链接不真点），点大图页的「下载」就把 2496×1664 原图截在内存里、不会存文件、也不会被「自动下载多个文件」拦。再把 blob 缩到 1536×1024 画到盖满页面的 canvas 上（DPR 2，一个 CSS 像素 = 2 个物理像素），用 zoom 分左右两块各 768×1024 截图（save_to_disk 存 PNG，1:1 不压缩），`stitch.py` 拼回来。第一次点下载会弹「AI 生成水印设置」，直接关掉就行（没开去水印，左上角「AI生成」字样在书架上，不在她身上，抠图不受影响）。
- **抠图脚本改进**：`keyframe.py` 原来只留最大连通块，窗边那张她的后背头发跟地板颜色接近，头和身子断开、头被丢了；现在够大的块（≥ 最大块 15%）也留下。6 张都放大看过接缝，看不出来。
- **视频那边看到的**：首尾帧模式默认 Seedance 2.0 mini、720P，每段 45 积分（首段限免）；比例只有 21:9 / 16:9 / 4:3 / 1:1 / 3:4 / 9:16，**没有 3:2**，我们的画面是 3:2，出来会被裁或加边，第一段先试一下看怎么处理。还有 Seedance 2.5「样片模式」（480P 先出样片，便宜）可以先试动作对不对。
- **第一段试出来了：坐床沿 → 地毯读书**（用户同意后用限免那次，0 积分；即梦弹「安全确认」，用户说替他点了确认）。首尾帧从两张停留画面裁 4:3 窗口（舞台 520,230 起 960×720），比例选「自动匹配」就按图出 4:3；Seedance 2.0 mini、720P、5 秒，出来 1112×834、5.1 秒、6.3 MB。动作：站起来 → 往左走 → 蹲下 → 侧坐 → 拿出书 → 定格，床、抱枕、地毯都没走样，书是从手里冒出来的（约 3.7–4.1 秒）。首尾帧、提示词、12 帧分解、10 帧/秒预览（从页面播放器抽帧截图拼的，不是原片）在 `tools/clips/work/keyframes/vid/bed-to-rug/`。左上角「AI生成」字样落在书桌笔筒那块，她不经过。生成完即梦新手任务又送了 25 积分（764）和 2 次 Seedance 2.0 mini 限免（14 天）；下一段显示 30 积分。
- **还差原片**：mp4 只在页面内存里，要存到本机得走 Chrome 下载（要用户同意；同一站点之前被拦过「自动下载多个文件」，可能还要用户在地址栏点允许）。拿到后还要写导入：现成的 `seq-import` 是「只给首帧」那套（按 seq.json 的 window / region），首尾帧这套要按 4:3 窗口位置贴回舞台，还没做。
- **下一步（要用户点头才花积分）**：按原计划 14 段——床上换姿势 2 段（坐床沿↔睡觉、坐床沿↔玩手机，可倒放）、走路 6 段（床↔书桌、床↔地毯、床↔窗边，来回各一段）、原地循环 6 段。全用 2.0 mini 约 13×45 ≈ 585 积分（够，剩 751）。建议先用限免那一次做「坐床沿 → 走到地毯坐下读书」这一段，看效果和比例问题再批量。

## 2026-11-08 下午：方向定了——房间动画全部用 AI 整段生成（进行中，交给新对话）
- **用户要的**（纠正了三次，记在记忆 room-animation-vision）：只给空房间 + 她的形象 + 要的动作，模型直接生成整段动画。「床上起身 → 走到地毯坐下读书」一整段直接生成：首帧 = 她在床上的停留画面，尾帧 = 她在地毯读书的停留画面。**不要**拼 4 帧走路图 + 家具前小片段；**不要**用各画各的合成图当首尾帧（床、枕头、被子每张都不一样）；**不要**所有片子都经过「站在房间中间」中转。
- **计划**：先用即梦生图做 6 张停留画面（坐床沿、睡觉、趴着玩手机、坐书桌、坐地毯读书、站窗边看外面），都用同一张空房间 + 她的三视图；拿到原图后只按她的轮廓抠出来盖回空房间（房间别处保证是原图）。用户确认后用「首尾帧」生成：床上换姿势 2 段（可倒放）、常用路线 6 段（床↔书桌、床↔地毯、床↔窗边，走路不能倒放）、原地循环 6 段。房间页改成按状态挑片子播，现在的自由走动 / 4 帧走路不再用。
- **做到哪了**：即梦会员开在用户用抖音登录的号上（基础会员，825 积分），已在 Chrome 里登好。免费号上试生成过一轮 6 种姿势，人物和房间都对，但那个号不用了，图作废。会员号上**还没生成**。提示词、参考图、抠图脚本在 `tools/clips/work/keyframes/`（prompts.md、room.png、character.png、keyframe.py，目录被 gitignore）。
- **卡点**：Chrome 拦了即梦的「自动下载多个文件」，要用户回到电脑前在地址栏点允许，不然下不了原图和视频（临时办法见记忆 jimeng-video-workflow）。
- **#34（feat/room-roam）还开着没合**：里面是自由走动、走路加减速和影子、待机改成偶尔东张西望、坐下 / 起身播过渡片、连续生成工具（seq-prep / seq-import）。新方向下自由走动和 sprite 走路会被生成的视频替换，合不合、留哪些由新对话和用户定（idle-look、地毯看书缺头顶的修复、坐姿高度修复值得留）。

## 2026-11-08 上午：房间里自由走动、走路更连贯；待机不再一直循环（feat/room-roam）
- **用户反馈**：要的是房间里她能自由走、动作连贯，前面只做了挂件动画；挂件待机 5 秒一直重复左看右看、眨眼，很怪。
- **房间改成在地板上自由走**：scene2.json 加 `floor.polygon`（能踩的地板，抠掉家具和会穿插、会被床整个盖住的地方），有它时 `planPath` 在地板网格上 A*、拉直、拐角圆弧，一眼能到的直线随机弯一点。她闲着时 60% 去地板上随便一个点（新锚点 `spot`）站 5–15 秒，逛完 75% 接着逛下一处；其余去地毯、窗边、书架、床前，偶尔回床上歇。作息说她在发呆时也这样自己逛（`lifeTarget` 返回 `FREE`），不再按十分钟在地毯和窗边之间换。
- **走路更连贯（不用新素材）**：起步加速、到站减速；远处走得慢、步子小（近大远小）；走路四帧按走过的距离换，脚步对得上位移；身体随步子起伏、微微摆动；转身有 0.24 秒过渡；脚下有影子。
- **修了一个闪烁**：无头 Chrome 录屏里她换走路帧、坐下帧时会消失十几帧（DOM 里一直在，是 `<img>` 换 src 后异步解码没画出来）。人物图加 `decoding="sync"` 后 20 秒录屏每帧都在。Electron 里没法录（显示器息屏时不出帧），装上以后要看一眼。
- **挂件待机**：`idle.webm` 改名 `idle-look.webm`，从一直循环改成闲着 1–3 分钟才东张西望一次，平时是静态图加呼吸。docs/clips.md 写了“待机别做成循环”。
- 素材还是 4 帧侧身走路，往屏幕里、往外走时也是侧身。想更顺要多画几帧（8 帧侧身、正面/背面走）或生成走路视频抠帧，要花钱（方舟画图按张计费，视频要会员/充值），等用户定。

## 2026-11-08 晚：啾啾能真去研究、部署 GitHub 项目了（claude-task 升级，分支 `feat/claude-task-deploy`）
用户问：啾啾评论区 @ 他推荐了个 GitHub 项目，他让她深入研究、想部署，她却什么都没做。查下来卡在四处：
1. **Windows 上 claude-task 从来没跑起来过**：没有 `claude-task.log`、没有方案。没设 `CLAUDE_BIN` 时 doctor 报「找不到 claude」；就算找到桌面版自带的 claude.exe，单独跑也报 `Not logged in`。
2. **触发条件太窄**：persona 只认「老大私信里说『装』」。评论区 @、说「研究 / 部署」都对不上，她就按 `一定要记住.md` 那条「没有老大点头不准自己动手」回一句「要老大点头」（10-28 评论区就是这样）。
3. **做不了部署**：只会把 skill clone 进 `~/.claude/skills`，app 类直接判「不适合装进 Claude Code」；调研只看网页，不看代码。
4. **没有后台**：部署要十几分钟，她来一条消息回一句，没法先交出去、做完再说。

用户定了「直接部署在 Windows 本机」（那台没有 Docker / WSL；有 RTX 3060）。改了：
- `claude-task`：自动找桌面版自带的、版本最新的 claude.exe；令牌放 `~/.desk-fish/claude.env`，`doctor --ping` 真调一次。调研分两步，推荐的 app 会 clone 到 `apps/<方案号>/`，让 Claude Code 只读地看代码，写出部署要点。`apply --go` 遇到 app 就在后台让 Claude Code 照方案部署、验收，常驻服务由 claude-task 起、连端口确认。新增 `apps / start / stop`。`research --bg` 和部署都在后台跑，做完写 `notices/`。Windows 上的后台进程经 WMI 起：DSH 和 sshd 的 job 管不到（在 ssh 里实测，node 的 detached 会被一起杀掉，WMI 起的会话结束后还活着）。
- 桥：每 20 秒看 `notices/`，往她会话里投一行只带 id 和路径的通知；`/status` 加 `jobs`、`notices.pending`。
- persona：私信、评论 @、挂件里，老大说研究、部署都算；老大亲口让研究就是点过头了；评论区先回「去研究了」，方案和结果走私信；新增「claude-task 做完时」一节。
- 权限都用真 claude 实测过：dontAsk 下只能读 cwd 里的文件；acceptEdits 下文件工具只能写 cwd；Bash 不受限制，部署时风险和主人自己动手一样，只在老大说「装」之后才有。
- 测试 377 项全过。Windows 上用临时目录实测过：找到 claude.exe、没登录提示、WMI 起服务 / 起后台调研、会话结束后都还活着、`stop` 能停。**没测到的**：DSH 里真跑一次（要先合并、安装）；WMI 起的窗口在桌面会话里是不是真的隐藏。
- **合并后要做**：① 用户在 Mac 上跑 `claude setup-token`，令牌写进 `~/.desk-fish/claude.env`，再 scp 到 Windows（见 docs/windows-install.md）。② `node windows\install.mjs` 更新 tools / persona，`reload-bridge.mjs` 热替换桥。③ `doctor --ping` 通了以后，在挂件上让她研究一个小项目，走一遍全流程。

## 2026-11-08 凌晨：方舟画图上线、第一段真动画 idle
- **方舟 key 好了**：Mac 和 Windows 的 `~/.desk-fish/image-api.env` 一样，两行 `GEMINI_API_KEY=` + `ARK_API_KEY=`。没 draw.json 时 `draw.mjs` 走方舟 Seedream 5.0 flash（带参考图、2048²、默认水印），Windows 上测试图通过，脸、发饰、女仆装都对。两个坑：用户编辑时把新 key 盖在了旧的 Gemini 行上（从 Windows 那份找回了 Gemini key）；控制台显示「已开通」后几分钟 API 才认，中间一直 `ModelNotOpen`。用 `{"model":"…"}` 空请求探测不花钱，回 `MissingParameter` 就是通了。
- **第一段真挂件动画 `assets/anim/idle.webm`**（待机循环 5 秒）：方舟视频模型开通要先充 200，改用**即梦网页版的免费限免次数**（Seedance 2.0 mini、首尾帧、720P、5 秒、0 积分）。编排会话通过 Chrome 扩展操作即梦：首尾帧上传框是 `showOpenFilePicker`，在页面里把它换成返回一个已经 `file_upload` 进临时 input 的文件。即梦的水印在左上和右下角，挂件裁切区外。import 首尾帧 SSIM 0.915 / 0.902、接缝 0.968；开发版挂件里确认在循环播（`roomDemo.anim()` playing idle、sprite 隐藏）。
- **修了抠像**：即梦中途把绿幕压暗（rgb(0, 251, 4) → rgb(3, 180, 3)），只按首帧采的绿算透明度，中间帧剩一层半透明暗底（import 报每帧"碰到画布四边"）。现在每帧按自己边上一圈采绿（`chromaKeyFrame`）。
- #32 已合并，Mac 挂件 00:41 重装，带 idle。顺手撤掉了方舟测试图误给她的称号「第一次画自己」：draw.log 那行改成 `kind:"test"`，growth.json 和挂件 widget.json 的基线也删了，养成回到 Lv.5「叼回 10 条好视频」。
- **`sleep` 睡觉循环**（01:00）：即梦新手任务送的限免做的，首尾帧 SSIM 0.911 / 0.901、接缝 0.972。她张嘴打小呼噜，「zzz」中间几帧变大，最右边一个 z 被画布切掉一点（import 报第 18–85 帧碰右边）。开发版挂件锁定 sleep 时确认在循环播。`sleep-in` 用了最后一次限免，提交后在即梦卡在 99% 十几分钟。
- **即梦限免用完了**：不开会员光有积分做不了视频（所有模型都弹「升级会员」），见 docs/clips.md。接下来的挂件动画（sleep-out、watch、write…）要么开即梦基础会员（首月 ¥33、725 积分），要么方舟充值 / 可灵会员。房间过渡片要整幅画面、无水印、高清，本来就得用付费模型。

## 2026-11-07：阶段 7 吸纳 DSH 社区项目——六条全部合并、装好（#24–#30）
上午在 GitHub 上看了 DSH 生态（官方仓库、awesome 列表、大肥鱼相关几十个仓库），挑出六条，写进 PLAN.md 阶段 7，派子对话并行做（J/K/M/N 云端，L/O 本地）。用户让编排会话合并 → 测试 → 装。
| | PR | 做了什么 | 装上之后 |
|---|---|---|---|
| J | #27 | 桥订阅 DSH `session/event`，`/desk-fish/status` 多一个 `fish.live`（在想 / 看视频 / 画图 / 调研 / 回话 / 发东西 / 等审批 / 出错），挂件和房间按它选表情、气泡、目的地 | ✓ 热替换上线；经 `/say` 发测试消息，她 10 秒回话，`fish.live` 记到了这一轮。她看视频、画图时的中间状态要等她自己醒来才看得到，**还没亲眼看到** |
| K | #24 | `draw.mjs` 新增方舟 `seedream`（带参考图），openai 后端有参考图先走 `/images/edits` | ✓ 装了；`doctor` 正常，还走 Gemini（402）。**等用户开方舟 key**：`~/.desk-fish/image-api.env` 加 `ARK_API_KEY=` 行 → scp 到 Windows，没 draw.json 时自动用 seedream。默认 `doubao-seedream-5-0-flash-260915`（4.0–5.0 lite 11-24 下线），方舟默认加水印 |
| L | #28 | `tools/clips/`：`room.mjs` / `anim.mjs` 的 prep（导出首尾帧 + 提示词）/ import（核对首尾帧、编 VP9、登记）；挂件按姿势找 `assets/anim/*.webm`，有就播、没有用 sprite | ✓ Mac 挂件重装；**还没有一条真片子**，用户要选视频模型（推荐豆包 Seedance，有首尾帧模式；备选可灵），步骤见 `docs/clips.md` |
| M | #26 | `tools/taste.mjs`（她自己改 `preferences.like`，24 小时 3 处、要理由、能撤销）、`tools/recall.mjs`（按原话翻聊天和日记）+ 两段 persona | ✓ 装了，persona 追加两段（备份 `persona.md.bak-20261107-174116`，9938 字）。真数据上 `taste show` 列对了 6 个搜索词，`recall find` 找得到当天的回话。她还没自己用过 |
| N | #25 | `docs/dsh-0.2.2.md`：**先不升 0.2.2**（接口没变但 rc 改动太大、schedule 存储升级不可回退）；`subagent_oar` 不替 claude-task；**rc.3 就能热替换插件** | 热替换 11-07 验证两次都成功 |
| O | #29 | `GET /desk-fish/growth`：从真实记录算等级、称号、最近回忆；房间悬停/点她出状态条，新等级/称号开心冒泡，同一个只庆祝一次（第一次只记基线） | ✓ 真数据 **Lv.5「叼回 10 条好视频」**：11 天、44 条视频、15 次分享、11 天日记、36 句回话、7 个称号；挂件已记基线 |
| | #30 | `install.mjs` 不认识的参数直接报错（这次把 `--dry-run` 写成 `--dry`，被静默忽略、真装了一遍——好在装的正是要装的）；新增 `windows/reload-bridge.mjs` | ✓ 用它热替换了 O 的桥 |

同时合了 #22（挂件回复改短——Windows 上早就在用这一版）和 #23（远程重启的 STATUS）。main 上 `npm test` 362 项全过、`npm run check`、挂件 smoke 都过。
- **更新桥不用重启 DSH 了**：`node windows\install.mjs` 覆盖文件后 `node windows\reload-bridge.mjs`（往 `profiles\desktop\cordis.patch.yml` 末尾追加一行带时间的注释，HMR 几秒内换上新桥）。验证看路由响应——DSH 没有常驻主机日志。新代码 import 失败时桥会离线、不会自动回旧版，修好再跑一次；不生效再 `node mac/dsh-restart.mjs`。
- **Mac 系统更新后 Tailscale 会停**：ssh 超时、挂件 offline 时先 `tailscale status`，停了就 `open -a Tailscale`，会自己连回。
- **口味搜索词的切法**：feed 不是"按 · 切第一段"，切不开的长词只取两个字（「养大肥鱼」搜「肥鱼」）。她现在的 10 条口味都把想搜的词放在了第一段，不受影响；`taste show` 显示的就是实际搜索词。
- 小瑕疵：growth 的 `since`（10-28，最早一条 whale-log）和称号「搬进老大的电脑」的时间（10-27，日记日期）差一天，不影响等级。

## 2026-11-06 傍晚：远程重启 DSH——已上线（#19 #20 #21 合并，17:28 真重启成功）
- **以后重启 DSH**：Mac 上 `node mac/dsh-restart.mjs`（`--force` 不等、`--status`、`--cancel`），不用再请用户双击。17:28 第一次真跑：等了一次确认 → 小脚本起 → DSH 正常退出 → 重新打开，**停了约 5 秒**，新进程在 session 1（用户桌面），status/life/restart 都 200，鱼的作息（下次 18:11 醒）没丢。Windows 上的 `%USERPROFILE%\.desk-fish\restart.log`：
  ```
  17:28:23 helper started, pid 25652
  17:28:24 restart requested: main pid 27988, exe ...\DeepSeek Harness.exe, grace 60s
  17:28:26 windows: 1
  17:28:26   Chrome_WidgetWin_1 '［身份］你是「啾啾」… — DeepSeek Harness'
  17:28:26 exited cleanly in 0s
  17:28:26 started DeepSeek Harness, pid 7932
  ```
  `exited cleanly` 表示 WM_ENDSESSION + WM_CLOSE 之后主进程自己退了（没走 60 秒后的硬杀）；DSH 空闲时收尾不到 1 秒，所以是 0s。没有新的 crash 报告。Desktop Host 那边有没有完整收尾，DSH 没留日志可查，按 DSH 源码这条路走的是 `finishQuit` → `backend.close()`。
- **为什么要这样**（拆了 Mac 上 DSH 的 app.asar）：关窗口 = 缩到托盘；退出会弹"有任务在跑"确认框；只有 Windows 发 `session-end` 时才不弹框、走完整收尾。ssh 在 session 0，给不了用户桌面的窗口发消息，从那启动的 GUI 也不在桌面上。桥插件在 Desktop Host 里（用户会话），由它来做：等 DSH 空下来（和 DSH 自己的 `hasDesktopActiveTasks` 同一套判断；拿不到服务就看鱼会话文件；有没回的挂件来信也等；连续两次空才动手），起 `lib/restart-dsh.ps1`。
- **#21 的坑**：第一版用 node 的 `detached` 起 PowerShell，那是 DETACHED_PROCESS（没控制台），Windows PowerShell 5 一行不跑、退出码 0，#20 上线后第一次重启（17:11）就没动静。改成普通子进程起 `-Detach`，它再 `Start-Process -WindowStyle Hidden` 起自己的副本（libuv 的 job 带 SILENT_BREAKAWAY_OK，孙子进程不在 job 里，DSH 退出时不被杀）。
- **还管不了**：DSH 完全没开（没有 Desktop Host）时远程打不开，还要人双击；要做得用户同意在 Windows 上注册一个交互运行的计划任务（11-06 编排会话想注册被自动模式拦了）。
- 自动模式下编排会话**不能自己合 PR**（Merge Without Review），要用户在对话里说"合并"。

## 2026-11-06 用户三条反馈 → 做了什么（未提交；Windows 侧已落地，12:10）
**落地记录（12:00–12:10）**：sshd 服务整个丢了，用户按 docs/windows-ssh.md 新加的常见问题重装回来（MSI 没生效，最后靠 System32 那份 `New-Service` 注册的，具体以用户那边为准）。ssh 通后：① Windows 的 persona 打了同一份三处补丁（备份 `persona.md.bak-20261106`），`persona-draw` 片段追加到末尾（备份 `…-120629`）；scheduler 每次醒来都重读 persona.md，**不用重启 DSH**。② `draw.mjs` + `draw-ref.png` 装到 `%USERPROFILE%\.desk-fish\tools\`，`image-api.env` 已 scp 过去；doctor 全绿；真调一次：Windows 能连 Google，返回 402 额度用完——**用户去 ai.studio 充值后她就能画了**，不用再动代码。顺手修了 Windows 上 fetch 后 `process.exit` 触发的 libuv 断言崩溃（改成设 exitCode）。③ 她之前自己画的椭圆鲸鱼在 `%USERPROFILE%\.dsh\whale-work\draw\{first-whale,whale-2}.py/png`。分享改不改走私信，用户还没定。
用户 11-06 上午说：① 她"画"的图是代码拼的椭圆鲸鱼，别人的大肥鱼生成图很好看；② 帖子和「爱的分享」老发不出去（审核）；③ 回复太长太具体，老报"几分几秒"。
- **ssh 断了**：11-06 起 `lushan-laptop:22` connection refused（sshd 没在跑；Tailscale 通、DSH 57544 通、桥 `/desk-fish/status` 正常）。要用户在 Windows 管理员 PowerShell 跑 `Start-Service sshd; Set-Service sshd -StartupType Automatic`。试过在 DSH 网页（内置浏览器已登录）开临时会话跑命令：「工作区内修改」模式下 DSH 给工作区 `G:\Documents\deepseek-harness\default-workspace` 申请写权限失败（Win32 5），任何命令都跑不了；而且 DSH 本身非管理员，Start-Service 也起不来。临时会话已归档。
- **③ 回复太长**：根因在 persona：「说话」只限私信 1–3 句，但「日记怎么写 → 给老大的信」要求"要有细节（时间点、台词、画面）"，而生物钟第 8 步推送的就是"给他的信"里的一段原文，所以推送满是 00:52/07:00 这种时间点；「我自己的评论」也写着"几分几秒"。改法已做成补丁（三处精确替换：说话加"80 字以内 + 推送同算"和"不报时间点"；给老大的信改成"三五句、一个细节、不列时间点"；自评去掉"几分几秒"），**已在 Mac 副本 `~/.bili-ai/persona.md` 上验证**（备份 `persona.md.bak-20261106`），Windows 的 `%USERPROFILE%\.bili-ai\persona.md` 等 ssh 回来再打同样的补丁。注意 Windows 那份比 Mac 副本多两节「配图」「公开日记（发动态）」和 `~/.bili-ai/tools/{stickers,comment-pic,dynamic-post}.mjs`（不是本仓库的东西，谁加的没查到），别拿 Mac 副本整个覆盖过去。
- **② 审核**：她的分享走 `share.via=comment`（评论区 @ 老大），从 11-02 起每条都 `state=17`（仅自己可见/审核中），11-06 09:44 那条 rpid=319321759825 也一样；带图评论和动态（公开日记）更容易被吞。账号 `lucian的小跟班` 只有 **Lv2**、3 粉，这种号发 @ + 分享类评论基本都被 B 站压审核，不是她的内容问题。两条路：改 `share.via=dm`（互关已成立、dm 能发，私信不过审核，但别人看不到）；或者把号养到 Lv3+（答题转正、实名、日常点赞投币）再回评论区。待用户选。
- **① 画图**：新增 `tools/draw.mjs` + `docs/draw.md` + persona 片段 `docs/persona-draw.md`；`windows/install.mjs` 的 task 步一并复制（含形象参考图 sprites-v2/idle.png → `~/.desk-fish/tools/draw-ref.png`）、persona 步追加第三段。两种后端：**gemini**（默认；Nano Banana `generateContent`，参考图 + 文字，key 复用 `~/.desk-fish/image-api.env` 的 GEMINI_API_KEY——Mac 上已有，另一会话的 `tools/gemini-edit.py` 在用）和 **openai 兼容** `/images/generations`（火山/智谱/SiliconFlow/OpenAI，纯文字）。写到 `~/.dsh/whale-work/draw/`，一天上限 6，日志 `~/.desk-fish/draw.log`。`tests/draw.test.mjs` 15 项（假接口在本进程里，子进程必须异步 spawn，spawnSync 会死锁）。Mac 上拿真 key 试画一张：请求到了 Google 但回 **HTTP 402「prepayment credits are depleted」**——用户的 Gemini 预付额度用完了，要去 ai.studio 充值；脚本正确退出码 5 并把原因打出来。**落地还差**：Gemini 充值（或换国内 openai 兼容后端填 draw.json）；Windows 能不能连 Google；`scp ~/.desk-fish/image-api.env lushan-laptop:.desk-fish/`；`node windows\install.mjs`；重启 DSH。

## 一句话
**端到端全部打通**：鱼缸（Windows DSH + 桥插件 + claude-task + persona）和桌子（Mac 挂件 .app，壁纸房间模式）已经连上；17:00 从 Mac 挂件接口发的第一句话，鱼读了 inbox 文件、在 `聊天原文.md` 写了「挂件」块回复，挂件收到回复冒了气泡。Mac 经 ssh 全权操作 Windows，不再需要 Windows 上的 Claude 会话。

## 新对话第一件事
1. 看 `gh pr list` 有没有新 PR；`npm test`（362 项）。ssh / 挂件连不上先看 Mac 的 Tailscale 开没开。
2. Windows 侧一律 `ssh lushan-laptop '<PowerShell>'`（docs/windows-ssh.md）。那边仓库副本在 `C:\Users\zhanshen\desk-fish`（git archive 解压；更新：Mac 上 `git archive --format=tar -o /tmp/df.tar origin/main && scp /tmp/df.tar lushan-laptop:df.tar && ssh lushan-laptop 'tar -xf df.tar -C desk-fish; rm df.tar'`）。装/更新：`ssh lushan-laptop '$env:CLAUDE_BIN="<claude.exe>"; cd desk-fish; node windows\install.mjs'`。
3. **更新桥**：先 `node windows\install.mjs --dry-run` 看要做什么，再真装，然后 `node windows\reload-bridge.mjs` 热替换（11-07 起，不用重启）。不生效才重启：`node mac/dsh-restart.mjs`（等空下来、正常退出、在用户桌面上重开，停 5 秒左右）。只有 DSH 完全没开时才要用户双击（ssh 启动的 GUI 不会出现在用户桌面）。
4. 下一步可做：等她自己醒来时看挂件说不说得出在干什么（fish.live）；用户开了方舟 key 就 scp `image-api.env` 并真画一张；用户选了视频模型就按 `docs/clips.md` 做第一段过渡片；`/say` 的并发（桥带 `mode:'queue'`，观察即可）。

## 今天打通的链路（2026-11-05）
| 环节 | 状态 |
|---|---|
| Mac ↔ Windows | Tailscale 直连；ssh 已通（`windows/enable-ssh.ps1`，OpenSSH 用 GitHub 的 Win32-OpenSSH MSI 装的，微软更新通道太慢）；Taildrop 可传文件 |
| 桥插件（Windows） | 装在 `%USERPROFILE%\.dsh\plugins\dsh-desk-fish-bridge`，profile desktop 已 link；**投递必须带 `mode:'queue'` + `requestId`**（和 bili-whale 一样），不带 mode 时 DSH 走 `agent.followup` 在鱼空闲时报 `prompt rejected`（session/agent-busy）——今天修的（428aa4e） |
| 防冒充 | `/say` 把原话写到 `%USERPROFILE%\.desk-fish\inbox\<id>.json`，会话里只给 id 和路径；persona 让她只认 inbox 里读到的文件；`/say` 每分钟 6 次限速（PR #13） |
| claude-task（Windows） | 装在 `%USERPROFILE%\.desk-fish\tools\`，doctor 全过；Windows 没有独立 Claude Code CLI，用的是 Claude 桌面版自带的 `%LOCALAPPDATA%\Claude-Data\claude_pzs8sxrjxfjjc\claude-code\<版本>\<hash>\claude.exe`（`CLAUDE_BIN`，路径随版本变）；research 已收紧权限（PR #12） |
| persona | 两段已追加（`<!-- desk-fish:persona-claude-task -->`、`<!-- desk-fish:persona-chat-widget -->` 标记，有备份 `persona.md.bak-20261105-162850`） |
| bridge.key | 已 scp 到 Mac `~/.desk-fish/bridge.key` |
| 挂件（Mac） | `~/Applications/啾啾.app`，launchd `com.lucian.desk-fish.widget.app`，壁纸模式（`~/.desk-fish/widget.json` mode=wallpaper），壁纸已设为 `~/.desk-fish/wallpaper-night.png` |
| 端到端 | 17:00 `/say` → `{ok:true,id}` → 她读文件 → `聊天原文.md`「挂件」块 → 挂件 `[chat-reply]`。第一次测试投了两封同样的话（旧重试循环也成功了一次），她答了一次 |

## 房间 v2：组件化（已合并 PR #15，2026-11-05 21:05）
- 用户看了 v1（写实画 + 遮挡 + 贴纸人物）觉得她和家具没互动。改成宠物空间的通行做法：同风格底图 + 盖在家具上的空家具图 + "家具 + 她"的合成图，她在哪件家具上就整块换成合成图。
- 机位反复试了六种（候选图 `docs/img/room-angles/`），**用户定稿 E：左前高俯视**。素材全部在 `apps/widget/assets/room2/`（shell.png 完整卧室底图；bed/desk/rug 的 -empty 与 bed-sit/bed-sleep/bed-phone/desk-sit/rug-read；床图按底图床四角透视变形过）；布局 `scene2.json`；拼图预览 `python3 tools/compose-room2.py --each`，效果 `docs/img/room2-preview.png`。
- 切图脚本 `tools/slice-sprite-sheet.py <表> <目录> <名字,...> [行数]`：洋红 chroma key，按内容找列边界，贴在一起的格会按最稀疏列切开。
- **代码（PR #15，77dd16e）**：`apps/widget/room/` 默认读 scene2.json。舞台 1536×1024 等比缩放；每件家具一个 `.thing`（两张 img 交叉淡入淡出 0.4s），人物按底边中点定位、z = 10 + 底边 y，地毯 `flat` 垫底，雨在家具后面。`scene.mjs` 的 `nextSeatAction` 状态机：到带 `composite` 的锚点先走到支路末端站位 → 播 sit-1..4 → 家具换合成图、人物淡出；离开反过来；床上 sit/sleep/phone 同站位直接互换；happy/递文件换回空家具站在旁边。`?scene=v1` 还能切回旧版，v1 用例全保留。`--capture` 房间图七张（多了 room-rug），`--smoke` 要求 `scene === 'v2'`。
- 验收（本地，21:05）：`npm test` 173 全过，`npm run smoke` 过，七张截图和 `room2-preview.png` 一致（拼图 `docs/img/room2-scene.png`）。已 `bash mac/install-widget.sh` 重装，挂件默认紧凑，点她开房间。
- **11-06 返工（37c4166）**：用户指出床/毯子/桌子的空家具图和底图不是同一件家具（当时是脱离底图单独生成再四角对齐的，等于又贴了一张床）。改为**拿底图改图**：在 ChatGPT（GPT Image，用户的 Plus；Figma 文生图不接参考图，Weave 免费只给 2 次，Gemini 预付额度为 0）上传底图 + 她的参考图，提示词"只加她、其余不动"，五张改图源在 `docs/img/room2-edits/`。`tools/cut-composite.py` 把改图和底图局部对齐、差分出她和被她压到的家具（整块床/桌/毯连她一起）、羽化裁切；`--union` 把同件家具的几张垫成同尺寸并生成**全透明的空图**（底图自己就是空家具）；`tools/apply-composites.py` 把包围盒写回 scene2.json。她的大小按用户要求取"上一版的 2/3"，`baseHeight` 280→440 让站立 sprite 同比例；window 站位 y 改 640。188 项测试、smoke、七张截图（`docs/img/room2-scene.png`）通过，挂件已重装。
- 以后再改姿势：桌面 `~/Desktop/desk-fish-改图/` 有底图、参考图和五段提示词，用 ChatGPT 出图 → `python3 tools/cut-composite.py <改图> <名字> --region <家具范围>` → `--union` → `python3 tools/apply-composites.py` → `python3 tools/compose-room2.py --each docs/img/room2-preview.png`。ChatGPT 桌面版可由 Mac 会话用 computer-use 全屏控制操作（粘贴图片要先 osascript 设剪贴板，再 cmd+v；下载走图片的分享按钮 → 下载）。
- 11-06 收尾：desk 站位挪到椅子右侧 (660,628)。坐床时星星抱枕"消失"查过了：GPT 画的她头正好挡在星星前面，是正常遮挡，不是丢了（试过在合成图上挖洞露底图，星星会盖到她脸上，已撤销）。坐下帧淡入时整块家具轻微变化是 GPT 重画那一块的固有现象，可接受。

## 11-06 下午：三条线并行合并（#17 → #18 → #16）
- **#17 清理旧模式**（3096c18）：删了 SVG 小屋、壁纸模式、房间 v1，挂件只剩紧凑窗口 + 房间 v2；`widget.json` 的旧 `mode` 当 compact。
- **#18 作息联动**（a3e972b）：桥插件 `GET /desk-fish/life`（clock 从 `%USERPROFILE%\.dsh\bili-whale.config.json` 的 `night.windows` 算；activity 用纯函数 `classifyText` 解析她的日志；weather 走 Open-Meteo，配置 `%USERPROFILE%\.desk-fish\weather.json`，已写 `{ "city": "Melbourne" }`，改了不用重启）。挂件每 60s 拉一次推 `fish:life`，房间按 `lifeTarget(life, state)` 决定位置/灯/雨/窗外亮度；六种粗状态优先级更高。**11-06 17:10 起已生效**（用户重开了 DSH）；验证：`K=$(cat ~/.desk-fish/bridge.key); curl -s -H "X-Desk-Fish-Key: $K" http://127.0.0.1:57544/desk-fish/life`。
- **#16 视频过渡层**（f45dd48）：`scene2.json` 新增 `transitions[]`（from/to/clip/ms），房间页 `<video id="clip">` 在家具之上、气泡之下；到登记了过渡片的目的地先播整间房的片、播完切 B 的静态图；加载失败/reduced-motion/熄灯时跳过走原流程；`roomDemo.clip('bed','desk')` 可试。**片子还没有一条**（`assets/room2/clips/` 空）——下一步由编排会话用 AI 图生视频做：首帧 = 当前静态图、尾帧 = 目标静态图，WebM VP9 1536×1024 无音轨，命名 `clips/<from>-to-<to>.webm`；用户还没选模型（Sora 免费/Kling/Veo），用户想要的第一段是"收到消息 → 手机亮 → 拿起看 → 决定去电脑还是直接回 → 放下手机"。
- 合并后主干 200 项测试、smoke 通过，挂件已重装。

## 今天合并的 PR
#7 房间模式、#8 Windows 一键安装、#9 打包 .app、#10 sprite 形象、#11 壁纸房间模式、#12 claude-task 权限收紧、#13 桥 inbox 防冒充 + 限速、#14 独立房间场景 v1、#15 组件化房间 v2、#16 视频过渡层、#17 清理旧模式、#18 作息联动、#19 画图（draw.mjs）、#20 远程重启 DSH、#21 远程重启修复。CI 223 项全绿。

## 已完成并验证
| 部件 | 位置 | 状态 |
|---|---|---|
| 连接 | Tailscale + launchd `com.lucian.desk-fish.dsh-tunnel` | Mac `http://127.0.0.1:57544` 即 Windows 的 DSH，已登录（cookie 到 12-04）。用户关掉 Tailscale 后要 `open -a Tailscale` |
| dsh-remote-url | Windows 已装 | DSH 端口固定 57544 |
| claude-task | `tools/claude-task.mjs` | Mac 验证通过；Windows 安装待那边会话放行 |
| pdf-translate | `packages/pdf-translate` | 离线真跑通过；挂件已接上并真走过一次 |
| 桥插件 | `windows/dsh-desk-fish-bridge` | Mac 空白 DSH 验证通过；Windows 未装 |
| 挂件 | `apps/widget` | PR #3、#5、#7、#10 合并；`~/Applications/啾啾.app` 由 launchd `com.lucian.desk-fish.widget.app` 常驻（升级 = `bash mac/install-widget.sh`） |
| 本机联调 | 挂件 ↔ 本机临时桥 | state/角标/气泡全对（`DESK_FISH_DSH_URL=http://127.0.0.1:3998/`）|
| CI | 104 个测试 | `npm test` 全绿 |


## 形象（用户 15:00 的要求：以人为主体、头再大一点、再 Q 一点）
- 参考视频帧在用户上传目录（Q 版深蓝长卷发女仆、呆毛、鳍状头饰、围裙小鲸鱼）。
- 用 Figma 的 generate_image（gpt-image-2.5-sunburst）生成了三张表情表，Figma 文件 https://www.figma.com/design/l8ekXWKvFlH44h9Fi7PJI2 ：
  - `docs/img/sprite-sheet-1.png`：第一版 8 姿势（idle/sleep/watch/write/done/happy/phone/surprised）→ `apps/widget/assets/sprites/`
  - `docs/img/sprite-sheet-2-bighead.png`：大头版同 8 姿势 → `apps/widget/assets/sprites-v2/`（**用这套**）
  - `docs/img/sprite-sheet-room-poses.png`：房间用 8 姿势（走路/坐床/躺床睡/看书/伸懒腰/背影/挥手/喝茶），还没切、也还不是大头版，房间模式接 sprite 时按大头版风格重生成一张再切。
- 抠图方法：洋红背景 chroma key（脚本在本会话临时目录，逻辑很短：到 #FF00FF 的距离 40–100 做软 alpha + 去色溢，按 4x2 网格切、按内容 bbox 裁）。
- 用户不要进度条；翻译动画 = 坐桌写字 → 递文件。

## 用户问的 QQ 宠物复刻
2026-10 月出现的开源项目"QQ宠物单机复刻版(AI)"（github 上多个 fork，如 bianlius/qqpet），基于原客户端逆向、Ruffle 跑 Flash、GPL-3.0，可选 OpenAI 兼容的 AI 对话。可借鉴：饥饿/清洁/心情/健康四维养成和"打工、上学、旅游"这类有去有回的小事件（鱼的作息已有，可以把"今天看了几条视频、分享了几次"映射成这类状态）；"房间 + 家具"的空间感；死亡/重生机制不要。它的 Flash 资源有版权，只学玩法不拿素材。

## 还没做 / 可选
- 房间 v2 剩的小问题（见上）；SVG 小屋、壁纸、房间 v1 三种旧模式是否删掉。
- 房间姿势 sprite 接进 SVG 房间模式（壁纸模式已经在用 sprites-room2）。
- DSH **完全没开**时的远程打开：`/desk-fish/restart` 管不了（没有 Desktop Host）。要用户同意在 Windows 上注册一个交互运行的计划任务 `desk-fish-start-dsh`（启动 DeepSeek Harness.exe），之后 ssh 里 `Start-ScheduledTask` 就能打开；11-06 编排会话想注册被自动模式拦了。

## 怎么验收
1. `npm test` 全绿。
2. Mac 桌面：紧凑挂件点她开房间，她坐在床沿；状态跟着鱼走（watch 去书桌、sleep 熄灯睡被窝、离线去色）。
3. `K=$(cat ~/.desk-fish/bridge.key); curl -s -H "X-Desk-Fish-Key: $K" -H "Content-Type: application/json" -X POST -d '{"text":"在吗"}' http://127.0.0.1:57544/desk-fish/say` → `{ok:true,id}`；一两分钟内 `status.inbox.pending` 归零、`chat.latest.channel` 是「挂件」、挂件冒气泡。
