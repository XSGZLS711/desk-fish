# 啾啾桌面动画 · 01–18 与换场记录

> 本页部分素材存放在私有仓库。请先按[资源说明](ASSETS.md)在本地还原，再打开关联文件。

2026-12-16 更新。已用一封真实留言验证从睡眠到回信的过程，并接入 Mac 正式挂件。[真实时序回放](img/jiujiu-desktop/live/replay.mp4) · [接入记录与未验证项](jiujiu-live-widget.md)。以下各轮的结果按当时状态留档。

2026-12-16。新增[从评论区到书桌，1 分 25 秒](img/jiujiu-desktop/activities/index.html)。翻评论、写草稿、写评论有了各自的手势，14–17 接入明确的活动信号。见[动作时间、桌面点按与复核记录](jiujiu-activities.md)。目前为独立预览，模拟状态已检查，尚待用户试看和真实活动核对。

2026-12-16。用户对第三版整体观感给出了肯定，尚未逐段验收。独立预览新增[主动分享视频的两种反应](img/jiujiu-desktop/sharing/index.html)，第 10 秒起看轻点和等待的区别。[分享记录](jiujiu-sharing.md)和上一段[刷视频时收到留言](img/jiujiu-desktop/chat/index.html)的[对话记录](jiujiu-conversation.md)分别说明了联动条件和复核范围。两段互动尚待用户验收。

[01:21 收信对照](img/jiujiu-desktop/v3/ring-pair.mp4) · [全片和七段对照](img/jiujiu-desktop/v3/index.html) · [第三版逐段复核](jiujiu-motion-v3.md) · [第二版](jiujiu-motion-v2.md) · [首版反馈](jiujiu-motion-review.md)。下文保留首版制作和本机检查记录，手势、视线与表情变化以最新复看为准。水面和纸船仍是试验方案。另见[动作规划](jiujiu-desktop-plan.md)和[运行说明](../apps/widget/desktop3d/README.md)。

## 保留的方向

- 想要像 QQ 宠物那样的陪伴感。啾啾已经在 DeepSeek 里刷 B 站、回复和分享，桌面表现她正在做的事。保留真实作息、翻译和看视频的联动。
- [坐姿原画](../apps/widget/assets/sprites-anim/sit-4.png)和[看平板](../apps/widget/assets/sprites-v2/watch.png)作参考。两侧灰蓝色的鳍就是耳朵，只留这一对。下移耳朵的三稿已否决。保留[恢复后的刘海](img/jiujiu-expression/fringe-restored.png)和[抬头回应](img/jiujiu-expression/response.mp4)的表情方向。
- 保持温馨、柔和、有体积的手绘感。眼睛自然，笑容与眉眼同步。玩偶有短绒，床垫受压后回弹，避免强塑料光和过重阴影。当前桌面使用 Three.js（三维图形库）驱动[站姿模型](blender/tripo/standing/README.md)，直接在桌面尺寸判断效果。

## 首版留档

[打开本地看片页](img/jiujiu-desktop/index.html) · [啾啾的一天，2 分 42 秒](img/jiujiu-desktop/day.mp4) · [从熟睡到收工，23 秒](img/jiujiu-desktop/shore.mp4) · [犯困和睡醒，22 秒](img/jiujiu-desktop/dream.mp4) · [反向换场，21 秒](img/jiujiu-desktop/reverse.mp4)

默认按桌边中号 257 × 310 显示。点右侧动作跳转，再放大或逐帧看。四个文件均用桌边预览的角色、镜头和动作时钟连续渲染，背景铺了浅米色，分辨率 514 × 620，每秒 30 帧。起居短片把熟睡缩短了，第 9 秒轻触，第 12 秒唤醒。实际作息不变。

双击[启动啾啾.command](../apps/widget/desktop3d/启动啾啾.command)，在啾啾身上右键选「连看 01–18」。单选任意编号会退出连播，选「跟随啾啾」恢复已有同步。也可以用 `npm --prefix apps/widget run preview3d -- --preview=showcase` 从头看。只试播动画，不会执行任务、确认操作或发送消息。

![完整样片，按编号从左到右，每行六段](img/jiujiu-desktop/day.png)

## 连播时间和参考

用户要求每段有自己的动作，过渡也要单独设计，尤其留意手和穿插。下列起点以[完整版](img/jiujiu-desktop/day.mp4)为准，包含前一个动作交给下一个动作的时间。每行可对照上图同编号定帧。[透明桌边实测](img/jiujiu-desktop/window18.png)是运行中抓取的窗口画面，包含中途手动切换，顺序与样片不同。

| 编号、动作和参考 | 起点（秒） | 动作和衔接 · 主对话复看 |
| --- | ---: | --- |
| 01 [发呆](../apps/widget/assets/sprites-v2/idle.png) | 0 | 眼睛先望远，脑袋才跟着偏过去。脚尖摆过几次。结尾第 151 秒回到空手坐姿，约第 160 秒轻拍裙边。 |
| 02 [犯困](img/jiujiu-desktop/gesture-tail.png) | 5 | 晃脚停下，垫子浮起，鲸鱼游过来。先揉眼再掩嘴，手掌没有整个攥紧。 |
| 03 [熟睡](../apps/widget/assets/sprites-room/sleep-bed.png) | 16.6 | 睡稳后呼吸连续，怀里的鲸鱼随手臂贴紧。尾根在抱紧时藏在鳍后，出水能分出两瓣。 |
| 04 [伸懒腰](../apps/widget/assets/sprites-room/stretch.png) | 19 | 先揉一下眼，鲸鱼搁到腿上再展开双臂。摸过鬓发后收手，肩膀跟着松下来。 |
| 05 [接文件](../apps/widget/assets/sprites-room/read.png) | 28 | 鲸鱼离开，垫子回弹。一脚先让开水花，再迎桌，从纸堆拿起折页看一眼，点头铺好。 |
| 06 [翻译](img/jiujiu-desktop/translate.mp4) | 38 | 沿用接好的稿纸，按三行书写。第二行后抬腕想一想，复核时看回原稿。 |
| 07 [递稿](../apps/widget/assets/sprites-v2/done.png) | 51.8 | 放笔，托起有完成标记的稿子，向前递。离桌先收纸和手，再推桌。推桌时原稿、译稿分别查过。 |
| 08 [刷视频](../apps/widget/assets/sprites-v2/watch.png) | 58 | 收桌后给纸船让路，平板越过膝盖落到手里。先绕开边框再划屏，另一手一直托住。 |
| 09 [看字幕](img/jiujiu-tablet-study.png) | 65 | 停脚，双手把平板捧近，眼睛读完一行再换行。抬起平板时白围裙连成一片。 |
| 10 [分享](img/jiujiu-desktop/day.png) | 70 | 看你一眼，再转腕展示平板正面的夕照和帆船。等一下，笑着把屏幕收回。视频只是本地示意。 |
| 11 [回应](img/jiujiu-expression/response.mp4) | 76 | 演一次轻触后的抬眼、歪头笑和回看。实际点按仍可触发回应，换场中以鳍耳回应。 |
| 12 [收信](../apps/widget/assets/sprites-v2/phone.png) | 81 | 平板入水，右侧连起两圈涟漪。左手先让过围裙，手机打旋浮起。鳍耳动过才单手举起。 |
| 13 [回信](img/jiujiu-desktop/hands.png) | 88 | 右手从膝边绕过机身，与左手一起托住。两拇指轮流点两组，中间停下来读。 |
| 14 [查资料](blender/tripo/props/README.md) | 94 | 手机落水，双膝放平。小电脑合着盖靠近，开盖后敲键、滑动触控板、对照两处内容。右侧留出能看见手的角度。 |
| 15 [日记](../apps/widget/assets/sprites-v2/write.png) | 106 | 两手先撤，电脑合盖滑走。书桌回来，换暖色日记页和红笔，写到一半闭眼想起高兴的事。 |
| 16 [画画](img/jiujiu-desktop/cloth.png) | 122 | 同一张桌上翻出白纸，勾轮廓、鳍、笑眼和水花。先停笔再举给你看，约第 133 秒能看清整只鲸鱼。 |
| 17 [等确认](blender/tripo/gestures/index.webp) | 136 | 放下画纸，收好桌子后轻甩鞋尖。托着脸等一会，另一手翻掌，轻勾手指。 |
| 18 [庆祝](../apps/widget/assets/sprites-v2/happy.png) | 146 | 先收肩，双手一前一后举起来，眯眼笑着挥手。收回胸前，再慢慢搭回膝盖。 |

![收信、左右拇指点屏、敲键、触控板与合盖](img/jiujiu-desktop/hands.png)

上排为单手握持和两个拇指各自落下的时刻。下排为按键、触控板及合盖。为看清屏幕内侧和被遮住的指尖，中间四个检查镜头暂时隐藏头发和身体，保留实际手臂、袖口和道具。桌面版使用完整角色。

![上排是接手时，下排是本轮，依次为犯困揉眼、掩嘴、睡醒揉眼、伸懒腰](img/jiujiu-desktop/gesture-tail.png)

上排为接手时重新录下的画面，下排为本轮同一时刻。依次看 2.17、4.10、14.47、16.47 秒，最后一格留意鲸尾和腿之间的轮廓。更早的[起居样片](img/jiujiu-desktop/soft-bedtime.mp4)、[换场样片](img/jiujiu-desktop/tide.mp4)、[抱枕布面](img/jiujiu-desktop/cloth.png)和[鬓发对照](img/jiujiu-desktop/stretch.png)保留供回看。

## 起居和双向换场细看 · 2026-12-16

用户提出揉眼时攥拳很怪、手臂与鬓发或鲸鱼容易穿插、鲸尾有时多出一截，以及换场像在等道具缩放。手势和鲸尾分别由子代理并行处理。主对话负责换场、取舍、把动作接起来并检查完整样片。以下是本地复看记录，**用户尚未验收这版，包括纸船**。

| 动作和参考 | 对应样片 | 改动与主对话复看 |
| --- | --- | --- |
| 02 犯困 · [坐姿](../apps/widget/assets/sprites-anim/sit-4.png) | [起居](img/jiujiu-desktop/dream.mp4) 1.4–5.8 秒 | 先闭眼，手背朝外，指腹轻扫眼角，第二下更小。手离开眼角后绕过鼻尖再掩嘴。放下时手腕没有突然翻面。 |
| 03 抱鲸鱼 · [睡姿](../apps/widget/assets/sprites-room/sleep-bed.png) | 起居 7.5–12 秒、16.5 秒，换场 3.0–3.7 秒、18–19.5 秒 | 旧版躯干末端会从转动的尾鳍旁露出。现在尾根包住末端，两瓣共用一块布面。在怀里侧收，离开手指再展开。抱紧时手会挡住一部分尾巴，舒展和入水时能分出两瓣。 |
| 04 睡醒 · [伸懒腰](../apps/widget/assets/sprites-room/stretch.png) | 起居 13.5–20.8 秒 | 醒来的揉眼更短。鲸鱼先落在腿上，双手错开伸展。理完鬓发沿脸颊外侧落手，抱回时让开鲸鱼额头。 |
| 03 → 06 或 08 · [起身和收脚](img/jiujiu-desktop/shore.png) | [换场](img/jiujiu-desktop/shore.mp4) 1–6.6 秒，[反向](img/jiujiu-desktop/reverse.mp4) 1–5.9 秒 | 啾啾目送鲸鱼从画面左边入水，软垫回弹翘起。鲸尾带起水花，她先后收脚，发梢跟着落稳。去书桌先靠近再取笔，去看视频则伸手接平板。 |
| 06 → 08 · [执笔](img/jiujiu-desktop/translate.mp4)和[看平板](../apps/widget/assets/sprites-v2/watch.png) | 换场 9–12.75 秒 | 铅笔先插回笔座，另一手离开稿纸，推桌后桌腿、桌面、笔依次沉下。试让纸船随浪划过，视线跟过去，收脚笑一下再接平板。纸船是否抢戏留给用户判断。 |
| 08 → 06 | 反向 8–11.75 秒 | 手指沿边框分开，平板先向前送过膝盖再倾斜入水，啾啾探身迎桌。检查了接平板和收平板时的裙摆、膝盖和指尖。 |
| 06 或 08 → 03 | 换场 16–21 秒，反向 14–19.6 秒 | 回去睡觉时浪小一些，她眯眼慢慢收腿。软垫先浮上来，鲸鱼从画面右边跃回怀里，她低头抱住，再合眼。 |

## 小物件怎么建模

用户先提出让 Tripo AI 建模、再手工精修，随后明确要求以后新建模型都按这一流程。沿用[站姿模型的流程](blender/tripo/standing/README.md#h35-四视图站姿)，本轮用 Tripo AI 私有生成了手机和小电脑，合计消耗 150 积分，之后在 Blender（三维制作软件）里拆件、减面、分色和对齐。详见[道具原稿、用量和 Blender 启动排查](blender/tripo/props/README.md)。另存了[30 个姿势与指形](blender/tripo/gestures/README.md)，便于局部调整手指。

小鲸鱼这次保留原有抱枕，修改尾根和受压动作，保留短绒和手掌接触。桌子、笔座、铅笔、稿纸、平板、软垫也沿用原有模型。日记和小鲸鱼画稿直接画在原有本子上。

## 检查范围

- [起居和换场实窗](img/jiujiu-desktop/window.png)、[扩展后的桌边实窗](img/jiujiu-desktop/window18.png)。运行中号 257 × 310 透明窗口，前 60 帧测得每秒 30 帧。实窗长测中途有多次手动选段。平板、分享和收信在围裙修正后又单独跑了一次。隐藏窗口验证首帧、暂停恢复、模拟作息、翻译信号过期、改目标和恢复自动。
- 四段成片共 6,840 帧，228 秒。用本地看片页依次常速播放到结尾，播放器均报告零掉帧。主对话按半秒取样复看，再加密检查手指、尾根和膝前交接。复测了换片、放大、半速、按章节跳转和逐帧。Electron（桌面运行环境）加载视频时控制台曾输出 `Unsupported pixel format: -1`，实际四条均能播放。FFmpeg（音视频工具）另行完整解码四条 H.264 视频，像素格式均为 yuv420p，未报解码错误。
- [换场和手势测试](../apps/widget/test/desktop3d-passage.test.mjs)检查指节、鬓发、抱枕、平板、稿纸和六个方向的交接。[鲸尾测试](../apps/widget/test/desktop3d-whale.test.mjs)检查尾根、两瓣轮廓和遮挡。固定视角下检查模型布面，允许短绒接触。没有覆盖任意视角、每种中断时机或长时间功耗。活动由本机模拟，未连接真实 Windows 或操作 B 站。
- [连播与切换](../apps/widget/test/desktop3d-collection.test.mjs)按固定时钟检查 18 × 18 组选择和重播，逐项看是否到达目标。另对不同道具的交接中点测全身骨骼。[平板测试](../apps/widget/test/desktop3d-viewing.test.mjs)从膝上方投射六条射线，确认深色裙布始终在围裙下方。[手机和小电脑](../apps/widget/test/desktop3d-devices.test.mjs)检查屏幕、键面、屏盖、底座与手指。设备开合和快速换场另以每秒 60 帧抽查。
- 独立复核发现 07 → 08 推桌时双手碰纸、11 → 12 左手碰围裙、14 滑触控板中途切到 13 时右肘跳动。已抬高双手、调整指尖撤离顺序。两次触控板中断复测的肘部最大相邻帧位移由 0.434、0.394 降至 0.273、0.275 个模型单位。固定镜头下复核通过。桌面摄像机看不到完整的手机屏面和键盘，近景是另设的检查角度。
- 桌边 73 项通过。全仓 `npm test` 603 项通过，失败、取消、跳过均为 0。测试用临时目录、已有 BabelDOC 本地环境及字体，关闭依赖同步。`npm run check` 退出码 0，另查 34 个桌边脚本与测试、2 个姿势库脚本、1 个启动脚本。12 个已跟踪的 Python 文件和 3 个道具、姿势库脚本编译通过。根目录没有单独的 build（构建）、typecheck（类型检查）或 lint（静态检查）命令。

<details>
<summary>本轮检查的终端输出节选</summary>

```text
道具和姿势库检查通过
ℹ tests 73
ℹ suites 0
ℹ pass 73
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1279.163167

> desk-fish@0.1.0 check
> for f in $(git ls-files '*.mjs' '*.js' | grep -v node_modules); do node --check "$f" || exit 1; done

npm run check exit 0
ℹ tests 603
ℹ suites 0
ℹ pass 603
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 30225.812416

桌边预览首帧通过
[啾啾] 前 60 帧绘制速度 30 帧/秒 窗口可见 true
day { elapsed: 161955, dropped: 0, count: 324, end: '4859' }
shore { elapsed: 22967, dropped: 0, count: 46, end: '689' }
dream { elapsed: 21959, dropped: 0, count: 44, end: '659' }
reverse { elapsed: 20958, dropped: 0, count: 42, end: '629' }
四段正速播放、半速、放大、逐帧和全部动作跳转通过
```

其中 `count` 是每半秒一次的取样数，`end` 从第 0 帧开始计数。最后一次调整只影响触控板操作被打断的路径，连播中操作结束才离开电脑。该路径另用中断测试复查。
</details>

## 本轮文件

- [桌面预览](../apps/widget/desktop3d/)中的 `routine.mjs`、`player.mjs`、`renderer.mjs` 管理选段、连播、模型加载。动作和手势在 `motion.mjs`、`pose.mjs`、`quiet.mjs`、`sleep.mjs`、`translation.mjs`、`pages.mjs`、`viewing.mjs`、`devices.mjs`。换场在 `passage.mjs`、`surf.mjs`、`tide.mjs`、`boat.mjs`。
- [桌边测试](../apps/widget/test/)本轮涉及 `desktop3d-{passage,whale,quiet,pages,viewing,devices,collection}.test.mjs`。模型、处理脚本、检查入口和姿势库见 [props](blender/tripo/props/README.md)、[background.sh](blender/tripo/background.sh)、[gestures](blender/tripo/gestures/README.md)。
- [样片及图集](img/jiujiu-desktop/)包含本地看片页、四段视频和手势、鲸尾、换场、实窗参考。同步更新[桌边运行说明](../apps/widget/desktop3d/README.md)、[规划](jiujiu-desktop-plan.md)与本文。保留原有未提交工作，未替换正式挂件。改动风险为 Medium（中等），主要涉及播放和交接。

## 后续记录

沿用这一主对话和本地工作区。先看上面的参考和用户取舍，保留原有未提交工作。以后每次按动作追加参考、反馈、主对话复看结果和用户是否认可。已打开的旧窗口要退出并重新启动才能看到新代码。

| 日期 / 动作编号 | 参考与样片 | 用户反馈 | 本轮改动 | 主对话复看 | 用户取舍与下一步 |
| --- | --- | --- | --- | --- | --- |
| 12-16 接手 / 02、03、04、06、08 | 旧起居、旧换场 | 揉眼、鲸尾、过渡都要改 | 纸船已试做，手和尾巴尚未整合 | 重新录下接手画面 | 未确认纸船 |
| 12-16 本轮 / 02、03、04 | [手势和鲸尾对照](img/jiujiu-desktop/gesture-tail.png) | 手指太紧，关注穿插与尾巴多出一截 | 轻擦眼角、调整手臂路径、共用尾根 | 已看完整起居及进出水面 | 待用户看手势和尾巴 |
| 12-16 本轮 / 03、06、08 | [换场](img/jiujiu-desktop/shore.mp4)、[反向](img/jiujiu-desktop/reverse.mp4) | 道具来去机械，提议考虑 Tripo AI | 给起身、回床、去写字和让纸船分别安排动作 | 六个方向已看，修正平板挡裙边 | 待用户看节奏和纸船 |
| 12-16 扩展 / 01–18 | [连播](img/jiujiu-desktop/day.mp4)、[设备近景](img/jiujiu-desktop/hands.png) | 做完所有动作，单独设计换场，新模型先用 Tripo AI，重点查手与穿插 | 新增手机、电脑，完成其余动作、连播与切换 | 已按固定镜头连看并用实窗切换，二次修正围裙，补查中途合盖 | 本地复核通过，未获用户验收 |
| 12-16 Blender | [排查记录](blender/tripo/props/README.md)、[指形与上身姿势](blender/tripo/gestures/index.webp) | 调查异常退出，利用现有插件 | 先检查 Metal 设备，保留原安装及用户偏好，制作可追加的姿势库 | 后台生成和独立回读通过 | 只针对本次可复现的启动崩溃 |
| 12-16 用户看片 / 05–08 | [原片取帧](img/jiujiu-desktop/day-review-1216.png) | 32–36 秒取纸手怪、54 秒右手穿笔、55 秒展示、60 秒双手和 63 秒左手上滑不自然 | 仅诊断 | 确认握笔和收桌都穿杆，纸变形、双手缺支撑，划屏时肘抬过肩 | [手与道具方案](jiujiu-motion-review.md)，待修 |
| 12-16 用户看片 / 15、16、全片 | [原片](img/jiujiu-desktop/day.mp4) | 113–114 秒本子斜着写，画鲸鱼时手臂和纸朝外。全片表情僵、经常低头、轻飘像塑料片 | 仅诊断 | 确认日记封底悬空、绘制和展示共用倾角，量过整段头部和眼神 | [先做平放书写和绘画样段，再扩展到整片](jiujiu-motion-review.md)，待修 |
