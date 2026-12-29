# 啾啾的小屋 · 灯塔画室

2026-12-22 起，挂件的房间就是[灯塔画室](../prototypes/lighthouse/README.md)。点啾啾的身体，或在菜单栏选「打开房间」就能进去。原来的矩形立体小屋已经删除，它的玩法、试演、机位和验收记录在 git 历史里，看 `b534e58` 的同名文件。

> 本页部分素材存放在私有仓库。请先按[资源说明](ASSETS.md)在本地还原，再打开关联文件。

## 她跟着真的在做的事走

| 已有活动 | 在画室里 | 何时切换 |
| --- | --- | --- |
| 翻译 PDF（便携式文档） | 到画桌坐下，从笔座取笔，在面前的稿纸本子上一行行写译稿。隔几行看一眼左手边的原稿，卡住了抬头想一想，写满就换页。完成后写完手上这一行，把稿子转过来双手举给你看，再推到写好的那一摞上 | 在菜单栏点「翻译 PDF…」并选择文件。打开房间时已经在翻，她就已经在写，省去接稿 |
| 新留言和回复 | 先[把手机拿到手里](#平板和手机放在哪)，站在屋子中间读信、打字、等待，再抬眼回应 | 只有对应的非空回复写进记录才显示「已写下回复」。读信后去查视频时先收起手机 |
| 视频、字幕和评论 | 先去把平板拿来，再挑视频、看视频、读字幕、翻评论、写草稿或评论。看久了会[换地方](#看视频时换着地方看) | 按已有工具状态区分。写评论的动作不能证明已发送 |
| 新分享 | 把平板转向你 | 只认明确标记、时间有效、视频编号和原话齐全的新分享。普通聊天里的链接不会触发 |
| 睡觉 | 坐到床边脱了鞋，上床把被子拉到腿上，拢起头发靠到枕头上，再把被子盖好，屋里熄灯，窗外是月夜。[睡着以后](#睡着以后)会翻身、做小梦，头上飘着 z。鞋留在床边，起身再穿上 | 有作息时以作息为准，桥说的休眠也可能只是白天发呆 |

左上角写着她在忙什么，闲着和睡着时不写。断线、等待确认或调试锁定时写「等候同步」，相关动作收起来。她闲着时照画室原来的样子自己过日子，去窗边看书、摸小鲸或画画。

[活动同步](../apps/widget/room3d/activity.mjs)复用挂件已有的状态读取和[桌边判定规则](../apps/widget/desktop3d/follow.mjs)。发给动作层的只有状态、阶段和编号，不含聊天正文、视频编号或文档路径。稿纸上只画[示意笔迹](../prototypes/lighthouse/motion/seat/draft.mjs)，不展示文档内容，写到哪一行也不代表进度。[手机和平板动作](../apps/widget/room3d/social.mjs)不会发消息、写评论或重发分享。

### 你的点选和她的正事

- **译稿、来信和分享先做完。** 这时点别的去处，她会说「等她把这份译稿写完吧」「等她回完消息吧」或「她正要给你看呢」。灯、天色和镜头随时能动。
- **看视频和睡觉给你让路。** 点了别处她先过去，等你的事做完、她站稳 6 秒，再接着看或去睡。
- 你拖动过镜头，或者正在塔外、俯看时，她自己去忙不会把镜头拉回来。

规则在 [duty.mjs](../prototypes/lighthouse/activity/duty.mjs)。

### 平板和手机放在哪

平板和手机是屋里的真东西，不会凭空出现。它们平时靠在画桌靠海那头的两只小木架上，要用时她走过去拿，用完再放下。

- **去拿**：看视频前先去拿平板，读信前先去拿手机。手机揣在身上时，站定了从围裙正中的小兜里掏。东西上次搁在哪，她就去哪儿找。
- **带着走**：平板用左手抱在胸前，手机横着揣进小兜。揣手机要停一下，低头放好再走。要写译稿、看书、摸小鲸时先把手里的放下。上床前先把床沿的收走。
- **小兜**：原来的模型没有兜。开门时照着围裙的曲面缝上一只，围裙上的小鲸鱼跟着绣到兜面上。手机在里面时兜面微微鼓着，手伸进去会撑开。抱着平板走时，平板下沿挨着它，走快了就跟着斜一点，所以抱着平板不小跑。
- **丢三落四**：看完以后，平板大约一半的时候放回木架，其余随手搁在床沿，或者画桌靠门那头。手机多半揣回小兜，偶尔放回木架，也会随手一搁。
- **早上收拾**：每天早上五点以后第一次闲下来，她把没在原位的都放回木架，说一句「先把东西放回原处」。时间跟着电脑走。中午以后才第一次打开房间，当天就算收拾过了。
- 打开房间时她已经在看视频，平板就在手里。东西放在哪一直记到退出挂件，再打开时都在木架上。

你点地板让她走走，或者跟她打招呼，她就一直带在手上，闲下来再去放。

### 桌上的稿纸

画桌上一直摆着一本稿纸、两张原稿和画着鲸鱼的那张画，开始翻译时不会凭空多出几张纸来。闲着时她在稿纸上画一颗四芒星，有译稿时就在同一页上写。

- **没写完的那一页留着**：她被叫走，或者翻译取消了，字都还在本子上。回来还是同一份就接着写，换了一份才先把旧的那页翻过去。
- **写好的收成一摞**：放在桌子里侧，画和笔记本中间，摞到六张厚就不再长高。
- 关掉房间再打开，桌上还是原来的样子。退出挂件才重新开始。

### 看视频时换着地方看

拿到平板后，她先站着看 36 秒，再捧着平板慢慢绕屋子走一圈，然后去飘窗坐 96 秒，偶尔抬头望海。起来站一会儿、再走一圈，最后上床躺着看两分钟，从头轮起。时长从她到了、拿稳平板才开始数，中途被叫走就停表。推开门时她可能正站着、坐着或躺着，由这件事的编号决定。

- **来信、分享和译稿**照样先做。她起身回屋子中间或去画桌，来信和译稿先把平板放下，做完再去拿来接着看。
- **两段视频之间**空不到 25 秒，她坐着、躺着不起来。
- **躺着看到睡觉时间**，她两手搂着平板就地睡着，不翻身，也不拉被子。你点「上床睡觉」也一样。她坐在飘窗看视频时点「窗边读书」，她先起身把平板放下，再回来拿书。

坐下和躺下的那一下，平板由左手举着，让开膝盖和被子，右手去撑、去拉被子。坐好以后才两手捧到眼前。

路线和时长在 [roam.mjs](../prototypes/lighthouse/activity/roam.mjs)。

### 什么时候递回译稿

进度到 100% 不会单独触发递稿。以下两个条件都满足时才递稿。

- [挂件主进程](../apps/widget/main.mjs)确认本次任务成功返回一个新建或改写的文件。检查文件身份、修改时间、读取前后一致性，以及 PDF 文件头、结尾和交叉引用表或流。原稿及指向原稿的软硬链接、未更新的旧稿和检查不通过的文件都不会触发递稿。这些检查不能保证整份文档完整或译文准确。
- 画室收到**同一任务编号**的完成信号，并且她已经坐稳、写完第一行。先完成的任务会等她写到这里，同一任务只递一次。取消、失败、跳过翻译或旧任务迟到的回报都不触发递稿。跳过翻译仍可显示有效的处理结果。

若翻译在房间隐藏或系统休眠期间完成，恢复后不会补演递稿。动画暂停、换镜头和关窗都不会暂停实际翻译。

## 表情

- **和桌面挂件是同一张脸**。眼睛、眉毛、嘴和肤色都是同一套画法。桌面上描了一圈边，衬着什么壁纸都看得清，脸上只淡淡收一点色；屋里不描边，她照着屋里的光有明有暗，脸上的影子也跟着灯走。头转到一边时，远处那道眉毛整道隐到刘海后面，不会只露出一小块。
- **脸是圆的**。刘海的影子落在额头上，眼窝浅浅凹进去，两颊和下巴往里收，下巴的影子落在脖子上。屋里的影子往灯的对面落，她一转身、一开灯、天一黑就跟着换。
- **做每件事都有自己的一张脸**。招手时先挑一下眉认出你，再笑弯了眼，有时朝你眨一只眼。摸小鲸时舒服得眯起来，嘴抿成小猫那样。灯一亮先晃了眼，睁开才高兴。写译稿时压着眉头，卡住了就歪着嘴想词，递稿时看着你笑。手机上收到回复，先一愣，马上笑开。被叫醒时先睁一只眼看看，另一只舍不得睁开。
- **戳她**，她先一惊，瞪你一眼，又笑起来。
- **没事做的时候**，眉毛和嘴角隔几秒自己动一下，眼珠隔一两秒轻轻跳一下。站久了会听听动静、想点什么，每一轮不一样。
- **看你的时候**，眼珠对着镜头。镜头绕到她背后，她不会硬扭过去看。

## 睡着以后

- **三种睡姿轮着来**：仰着，右手搭在肚子的被面上；朝屋里侧着，两只手都塞在被窝里；摊开手脚，右手甩到枕头边，左脚从被边伸到外面。过一阵脚有点凉，她把被子拽回来，再缩回被窝。
- **头一回翻身**在睡着后约 7 到 11 秒，头两分钟翻五次左右，越睡越沉，十分钟以后两分钟翻一次。每一觉的时间都不一样。
- **头上飘的 z** 就是桌面上她睡觉时的那一套，盖好被子、合上眼以后一个接一个冒出来，一翻身就散，翻好了再从头冒。
- **小梦**一次六七秒。梦到开心的，闭着的眼睛弯起来，脸红红地笑；梦到不开心的，皱着眉瘪着嘴，嘴唇一抖一抖。头两个一个开心、一个不开心，往后平均一分钟一个多，开心的多些。
- **侧着、摊着时被叫醒**，她先翻回仰面再坐起来，最多慢七秒。抱着平板睡着的不翻身，只飘 z。

## 戳她、成长和陈设

- **左键点她**，她会歪一下头，冒一句「嘿嘿」。连着戳，台词会变成「痒」「别戳啦」。气泡挂在她头顶上跟着走。这不会改她的去处，也不打断翻译和回信。
- **睡着时 10 秒内连戳三下**才会醒。前两下只嘟囔「唔……」，不睁眼。醒来至少陪你 30 秒，再回去睡。
- **右键点她**看成长条，8 秒后收起。规则见[挂件说明](widget.md#养成状态条fishgrowth)。
- **画桌上的笔记本**放大显示约 5 秒，有任务时显示任务文字，闲时显示壁纸。「更多陈设」里的「看看笔记本」也行。
- **星星灯和床头灯**跟着作息一起亮灭，你按过的保留到下一次作息切换。她闲着时你点灯，她走过去动手：星星灯是伸出食指按灯座上的铜帽，床头灯是捏住床头柱前那颗小木球往下拉，手真的用上力灯才变。她睡着了、坐着看书或者正忙着，灯直接变，不叫她过来，也不会叫醒她。点灯和点笔记本都记成互动，计入成长。
- **看明信片**：点墙上的明信片，或者柜子上信匣里插着的那张。她走到柜子前，先看看墙上那张，从匣子里抽出明信片来看，抬头找找墙上哪张画着一样的，低头再细看一遍，举起来和墙上那张比一比，放回匣子。闲着时她自己也会去看。
- **窗外**在她睡觉的时段是月夜，醒着遇到下雨是听雨，其余时候是夕照。你在左上角换过的保留到外面下一次变化。
- **左上角「分享」**打开[原有的分享列表](jiujiu-live-widget.md#在小屋书桌找回分享)。展开时画面停住，收起后继续。点选卡片才打开原视频，不会重发。

走姿、黄铜灯和光鲸、岛外看灯塔、快捷键等画室自己的玩法，看右上角「玩法」或[样屋说明](../prototypes/lighthouse/README.md)。

## 离线试看

在 Mac 上双击项目根目录的[打开啾啾小屋.command](../打开啾啾小屋.command)，保留终端窗口。它只用本地资源，不连接账号、不读聊天，关掉房间即可结束。需要挂件已装好 Electron（桌面运行环境）。

```sh
npm --prefix apps/widget run preview-room -- --activity=translate
```

`--activity` 可以是 `sleep`、`translate`、`message`、`write`、`view`、`share` 等，推开门时她已经在做这件事。不加就是她自己过日子。开着的时候也能在开发者工具里换，例如 `roomDemo.setActivity({ activity: 'message', id: 2 })`，`id` 每次换一个新的。只检查首帧时用 `-- --smoke`。

## 载入、停住和重试

- **窗口可见时才加载**，加载时显示「正在布置小屋…」。藏起来或盖着分享面板时停止绘制，藏满 30 秒释放三维资源。重新打开时读取最新活动，她从正在忙的那一刻开始。你选的走姿、「自主生活」开关、灯和天色，还有平板和手机放在哪、桌上的稿纸写到哪，都照旧，退出挂件后恢复默认。
- **帧率**：走动、做动作、坐下和起身时每秒最多 60 帧，停下以后再照这样画一秒半，等头发和裙子停住。闲站着、暂停，以及睡觉或捧平板超过 14 秒后，每秒最多约 30 帧，睡着翻身、把平板收起来的那几秒照旧 60 帧。绘制面积限制在约 210 万像素，放大窗口不会一直变慢。
- **减少动态效果**：系统启用后默认暂停，停在她正在做的事上，可主动继续。
- **打不开时**：模型读取失败，或显卡中途收回画面，都会显示「小屋暂时打不开。」，点「重试」重新载入。气泡、成长条和分享列表不受影响。没有[私有素材](ASSETS.md)的版本会写明「这个版本没有带小屋的三维素材。」，不提供重试。

## 代码怎么分

| 位置 | 管什么 |
| --- | --- |
| [prototypes/lighthouse/](../prototypes/lighthouse/README.md) | 画室本身。模型、走动、动作、镜头、点选和按钮。[main.mjs](../prototypes/lighthouse/main.mjs) 的 `start(assets, host)` 同时给单页样屋和挂件用，不传 `host` 就是单页的行为 |
| [depth-first.mjs](../apps/widget/desktop3d/depth-first.mjs) | 每帧先画一遍远近，再算颜色，被挡住的地方不白算光。不能直接画到开着抗锯齿的画布上，会闪；桌面挂件画在自己开的底子上（[steady-edges.mjs](../apps/widget/desktop3d/steady-edges.mjs)）。往屋里加的东西如果在顶点着色器里挪位置，又不带骨骼，要设 `customDepthMaterial`，影子和这一遍才不会画错 |
| [still-shadow.mjs](../prototypes/lighthouse/still-shadow.mjs) | 影子。不动的东西只画一次，存成底图，每帧只重画会动的。太阳那张有四百多万个点，只重拷会动的东西上一帧待过的那一块。往屋里加会改顶点的东西，要让它的 `boundingSphere` 一直包得住自己，不然影子会缺一块。带骨骼的，顶点最多伸到骨头围成的框外面 25 厘米 |
| [optics.mjs](../prototypes/lighthouse/optics.mjs) | 画完以后收一点角落里的暗影，加一点光晕，再用三维引擎自带的 SMAA 把发梢和窗棂上的锯齿磨平。它只磨得到看得见的边，地板缝这种比一个像素还细的线，有的地方还是断断续续。不要改成让显卡每个像素多看几处（`samples`）：她头发上的三角面太碎，在 Mac 上一张要多花四十毫秒 |
| [room3d/controller.mjs](../apps/widget/room3d/controller.mjs) | 什么时候载入、停住、释放和重试，把活动、作息、灯和天色递进去 |
| [room3d/activity.mjs](../apps/widget/room3d/activity.mjs)、[social.mjs](../apps/widget/room3d/social.mjs)、[walk-style.mjs](../apps/widget/room3d/walk-style.mjs) | 当下该做哪件事，手机和平板的姿势，闲逛时用哪种走姿 |
| [room/](../apps/widget/room/room.js) | 房间页。气泡、成长条、笔记本、音效和分享列表 |
| [lib/models.mjs](../apps/widget/lib/models.mjs) | 运行时要用的私有素材清单，共 14 件。主进程和[打包脚本](../apps/widget/scripts/dist.mjs)共用 |

画室的代码留在 `prototypes/lighthouse/`，打包时复制到应用的 `lighthouse/`。打包脚本从入口顺着 `import` 找要带的文件，新增模块不用登记。模块里的 `three` 和 `@desk/` 由 [room/index.html](../apps/widget/room/index.html) 的 import map（模块对照表）指到挂件自带的 Three.js 和挂件目录。改了这张表，要同时更新同一页内容安全策略里的 SHA-256，[测试](../apps/widget/test/room.test.mjs)会核对。

## 改动作和陈设

- **写译稿**的节奏、每行长短、抬笔和举稿时间在 [draft.mjs](../prototypes/lighthouse/motion/seat/draft.mjs)，几张纸和笔座摆在哪在 [papers.mjs](../prototypes/lighthouse/art/workbench/papers.mjs)。她手短，右手伸直只到桌沿往里十来厘米，要写字的地方只能在那一条里。挪了东西跑 [papers.test.mjs](../prototypes/lighthouse/evidence/papers.test.mjs)，它用真桌子和真手查纸有没有叠着、伸出桌沿，写字时碰不碰笔座。
- **看明信片、拉床头灯、按星星灯**都照真人演的动作来，取自微软 Rocketbox（[出处和许可](../README.md#三维版与素材)）。前两样各是从头到尾的一整段，按星星灯用的是看明信片那一趟里伸手和收手的两段。换算好的数据在 [takes.mjs](../prototypes/lighthouse/motion/life/takes.mjs)，脚本没有放进仓库。三段各写一个文件：[postcard.mjs](../prototypes/lighthouse/motion/life/postcard.mjs)、[pull.mjs](../prototypes/lighthouse/motion/life/pull.mjs)、[press.mjs](../prototypes/lighthouse/motion/life/press.mjs)。文件开头的 `knots` 定屋里的第几秒对应真人那一段的第几秒，想快想慢改这一行。东西先定好这一刻在哪，手再跟着它走，灯等手用上力的那一刻（`fires`）才变。身子和胳膊怎么照着真人来、长发甩过来时手怎么让开在 [act.mjs](../prototypes/lighthouse/motion/life/act.mjs)，半路叫停时手怎么慢下来、从哪一秒接着收回去在 [clock.mjs](../prototypes/lighthouse/motion/life/clock.mjs)。
- **她碰的那几样东西**：拉绳、滑轮和松手以后怎么晃在 [cord.mjs](../prototypes/lighthouse/motion/studio/cord.mjs)，信匣、明信片和背面的字在 [mail.mjs](../prototypes/lighthouse/art/studio/mail.mjs)，铜帽在 [objects.mjs](../prototypes/lighthouse/activity/objects.mjs)。她站哪、弯多少腰在 [places.mjs](../prototypes/lighthouse/activity/places.mjs) 的 `within`。挪了东西或改了动作跑两组测试：[clock.test.mjs](../prototypes/lighthouse/motion/life/clock.test.mjs) 不用模型，查快慢顺不顺、半路叫停会不会跳一下；[touch.test.mjs](../prototypes/lighthouse/evidence/touch.test.mjs) 用真模型，查明信片是不是捏住了才离开匣子、小木球和铜帽是不是只跟着手指走。
- **手机和平板**拿到手以后怎么举、怎么收在 [device.mjs](../prototypes/lighthouse/motion/device.mjs)，戳她的反应在 [poke.mjs](../prototypes/lighthouse/motion/life/poke.mjs)。
- **坐着、躺着看平板**的身子和被子在 [window.mjs](../prototypes/lighthouse/motion/life/window.mjs) 的 `windowView` 和 [bed.mjs](../prototypes/lighthouse/motion/life/bed.mjs) 的 `view`。平板放哪由里面的 `desk` 定，`tilt` 是放平多少，`lift` 是抬高，`out` 是离身子多远。手从撑着的地方送到平板边上走 [arms.mjs](../prototypes/lighthouse/motion/life/arms.mjs) 的 `handover`。改完跑 [roam.test.mjs](../prototypes/lighthouse/evidence/gait/roam.test.mjs)，它查平板拿没拿稳、手臂绷没绷直、有没有穿衣服和被子、半路叫走时关节跳不跳。
- **走路和小跑**分四处。落脚点、步长和身子起伏在 [walk.mjs](../prototypes/lighthouse/motion/walk.mjs)，脚跟先着地再滚到前掌在 [stride.mjs](../prototypes/lighthouse/motion/stride.mjs)，手臂在 [arms.mjs](../prototypes/lighthouse/motion/life/arms.mjs)，胯、肩和裙摆在 [index.mjs](../prototypes/lighthouse/motion/index.mjs)。捧着平板走用 `amble`，步子小，身子放稳。手臂摆动的节奏在 [gait.mjs](../prototypes/lighthouse/motion/gait.mjs)，取自 Quaternius 的 [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html)（CC0），她的短臂和大裙摆另定了平均位置。
- **头比桌面上小半成**，大小是 [head.mjs](../prototypes/lighthouse/portrait/head.mjs) 的 `SMALL`。身子和桌面挂件是同一个，可是挂件的镜头平着看、没有远近，屋里的镜头凑得近，又从上往下看，头就显得大。用户看过装好的两边以后说「挂件看起来还好，但是房间里的他看起来头身比有点奇怪」，在三种大小里挑了这一种，所以只缩屋里的，挂件不动。缩的是头那根骨头，头发、耳朵、头箍都跟着小。改了它，先[重算枕头](../prototypes/lighthouse/motion/studio/pillow/build/README.md)，再[重算躺着的头发](../prototypes/lighthouse/portrait/hair/lying/build/README.md)。头发离身子也跟着变远变近，长发躲胳膊的那几个胶囊（[obstacles.mjs](../prototypes/lighthouse/portrait/hair/obstacles.mjs) 的 `parts`）要看够不够粗。然后跑 [head.test.mjs](../prototypes/lighthouse/evidence/head.test.mjs)，它量站在屋里时头和身子的比例和挂件差多少。
- **头发**分两部分。刘海、鬓角和呆毛是人物模型自带的，和桌面挂件一样，怎么动见下一条。披在背后和身侧的长发也是挂件那一头，接上了会摆的骨头，脑后多两条细辫和一只蝴蝶结，单独放在 `hair.glb`，代码在 [portrait/hair/](../prototypes/lighthouse/portrait/hair/index.mjs)。软硬、轻重和走动时的风是 [springs.mjs](../prototypes/lighthouse/portrait/hair/springs.mjs) 开头的几行数，由开源的 [three-vrm](https://github.com/pixiv/three-vrm) 弹簧骨（MIT）推动。发型在挂件的 [hair.mjs](../apps/widget/desktop3d/hair.mjs) 里改，改完用[做头发的脚本](../prototypes/lighthouse/portrait/hair/build/README.md)重做一遍模型，两边才还是同一头。
- **刘海和两鬓**自己会动，和桌面挂件是同一份 [dangle.mjs](../apps/widget/desktop3d/dangle.mjs)，一共三十四绺，多软、甩多开、平时漂多少是它开头 `KINDS` 里的几行数（[各管什么](../apps/widget/desktop3d/README.md)）。弹簧在头的坐标里算：头匀速带着它走时一点不弯，快慢一变才甩起来，所以走路时一步一颠，不会一直往后飘；一绺里往下每一节又在上一节的坐标里算，不然上一节的晃动一节一节放大，梢头会整个翻过去。头走得多快照身子的大小算，屋里的头小半成，也不会甩得更开。改发型只改 [haircut.mjs](../apps/widget/desktop3d/haircut.mjs)。肩上的两绺平时搭在泡泡袖前头，手和胳膊从胸前过、人躺下去时，梢头收回肩窝里给它们让开，收多少写在那两绺的 `give` 里，离多近开始收是 `dangle.mjs` 的 `NIGH`。躺下以后几乎不再自己漂，右边的鬓角拨到耳后、搭在枕头上，怎么拨过去在 [temples.mjs](../prototypes/lighthouse/portrait/temples.mjs)，每一绺在枕头上朝哪边躺、垫多高是 [drape.mjs](../prototypes/lighthouse/portrait/drape.mjs) 开头 `ways` 里的一行数，动了枕头或躺下的姿势要重新看一遍。她的手伸到鬓角后面，或者脸边就是柜门的时候，动作里把 `a.steady` 写成一，鬓角就先稳住，手指、门板才碰不到它。改了以后站着、转头、走路、低头看书、侧着睡都凑近看一遍，再跑 [bangs.test.mjs](../prototypes/lighthouse/evidence/bangs.test.mjs)，它查头发有没有戳进皮肤、忽然弹开。
- **头皮**在 [scalp.mjs](../prototypes/lighthouse/portrait/scalp.mjs)。她的脑袋是空壳，躺下时鬓角拨到耳后，从太阳穴的缝里会看穿到窗外，所以贴着里面垫了一层最暗的发色。两眼背后的那一片画成皮肤，不然眯眼时眼角的细缝里会露出一个黑点。耳朵往下的后半边到 `FLOOR` 就收平，因为头发拢起来、往后靠时会一直贴到脖子上，再往下垫就会从后脑勺顶出来。改了头发或脸的网格，从右后方看一眼那条缝，从背后看一眼拢头发，再凑近看一眼眯眼。
- **两边脸颊**靠下、贴着鬓角的那一条，模型底下没有皮肤，站着时头发正好挡住，太阳穴也只做到发梢底下。躺下时鬓角搭到枕头上、起身时鬓角甩开，就露出一道豁口。[cheek.mjs](../apps/widget/desktop3d/cheek.mjs) 照豁口两边的脸补上一块，和脸用同一种材质，桌面挂件也用它。豁口在哪几格，写在它开头的 `gap`、`temple` 和 `corner` 里，左右一样。补到哪里为止看发际，发际从耳朵前面斜着往上到太阳穴，写在同一处的 `hairline` 里，`living-light.mjs` 照着它把再往上的涂成头发底下的深色。
- **颜色**跟桌面挂件用同一套颜料，在 [paint.mjs](../apps/widget/desktop3d/paint.mjs)，改了两边都变。头发照视频里的大肥鱼，是清亮的蓝，从肩膀起褪成天蓝，从多高褪到多低在 `tressDye`：往红里多一点就发紫、发灰，垂在身后的里层要比前面的发束深。改发色时和视频并排看，别只看数。她身上的颜色画好就不再过房间的色调曲线：[optics.mjs](../prototypes/lighthouse/optics.mjs) 给家具调明暗的那条曲线会把她的皮肤压黄、裙子压紫，所以画她的材质在透明度里写一个记号，后期认出来就绕开。往她身上加新东西，要在 [finish.mjs](../prototypes/lighthouse/motion/finish.mjs) 里给它归一类，不归类的按扣子、珠子画。
- **她身上的光**在 [living-light.mjs](../prototypes/lighthouse/living-light.mjs)，明暗和冷暖都听屋里的灯和天色，照不到的地方就暗下去。她和家具才像在同一个屋子里，所以不描边，也不画固定的亮点。布和裙子往灯的颜色上偏四成，皮肤只偏一成多，不然傍晚发黄、夜里发灰。脸的肤色最浅，夜里、雨天的冷光掺一点就发灰，所以脸上只掺暖的光。脸和手脚照不到光时也留四成多的亮，不会黑成一团。
- **脸上的影子**在 [facelight.mjs](../apps/widget/desktop3d/facelight.mjs)。脸怎么圆、哪里有起伏，画室和桌面挂件是同一份，深浅各写各的：画室是 `faceLight` 和 `faceInk`，挂件是 `roundly`，淡得多，因为用户嫌过深的那一版肤色太重。脸的网格是一粒一粒的碎面，照着它打光，眼角和鼻翼会脏，所以照动画的画法来：把脸当成一颗圆球，眼窝、鼻子、脸颊和嘴唇底下各垫一点起伏，朝着灯的亮，背着灯的暗。刘海的影子照刘海自己的轮廓，载入时量一遍，再往灯的对面错开一截；刘海甩开了，影子照各处挪开多少跟着挪（`driftMap`）。太阳直照到脸上时，刘海还会落下一道真的影子，边由 [finish.mjs](../prototypes/lighthouse/motion/finish.mjs) 的 `SOFTEST` 化开；调小了，额头上就是几道灰印，像脏了。错开的做法取自游戏里给动漫脸打光的 [URPSimpleGenshinShaders](https://github.com/NoiRC256/URPSimpleGenshinShaders)。从亮到暗四档颜色在 `faceInk`，最亮就是受光的肤色，暗处是暖的珊瑚色，往灰里、黄里偏都显脏。各处暗到几成在 `faceLight`。屋里每一刻从哪边来的光照到她脸上最多，由 [lamp.mjs](../prototypes/lighthouse/portrait/lamp.mjs) 把每盏灯合起来算，慢零点几秒跟上，不然她转身时影子会跳一下。改了以后睁眼、闭眼、大笑、转头、躺下都凑近看一遍：闭着的眼皮上不能有褶，显老；发梢的影子不能一道一道落在眼皮上，像脏了，嫌清楚就把 `REACH` 放大。
- **头发上勾的线**和桌面挂件是同一份，照[立绘](img/jiujiu-tablet-look.png)的画法来：大片的发束是平的，上头只勾几条两头收尖的线，背着光的那一边落一小片影子。脸是平涂加几条线，头发一条线也不勾，就是光滑的塑料片；一根根发丝全画出来，又像照片，和脸不是一支笔。**改的时候头和脸要一起看**。开挂件、进房间时，[comb.mjs](../apps/widget/desktop3d/comb.mjs) 从网格上量出每一处的头发往哪边走，再顺着它隔一段立一根桩。[strands.mjs](../apps/widget/desktop3d/strands.mjs) 拿桩的位置去查一小块噪点，从发根到发梢查到的是同一处，长发上的线就是这块噪点的等高线，头发怎么弯、怎么甩都跟着，在画面上小了自己淡下去，不会闪。刘海和两鬓分好了绺，每一绺在 `within` 里另勾四笔，横着在哪、多长、多粗抄成了 `PENS` 那张表，不要改回在着色器里现掷：同一个式子换一块显卡，算出来就不一样，线会挪地方。长发上的线有多密、多粗是 `strokes` 里的那几个数，线和影子有多深是 `strandInk` 里的 .57 和 .27。头顶上只有从分缝往两边弯下来的两道勾得重（`PARTED`），别的线到了头顶都只留淡淡一点（`FAINT`）：线一多，圆圆的头顶看着就是一排竖条。模型不用改，换了发型会自己重新量。骨头带着转的不用管；在着色器里另外把头发弯过去的地方，走向 `strandWay` 要跟着重算，照 [nook.mjs](../prototypes/lighthouse/portrait/hair/nook.mjs) 和 [lying.mjs](../prototypes/lighthouse/portrait/hair/lying.mjs) 里那样，顺着它走一小步看落到哪里。
- **头发蓬起来的样子和里外几层**在 [fluff.mjs](../apps/widget/desktop3d/fluff.mjs)，两边同一份。整头往外鼓出最多两厘米，头发才不是贴着头皮扣着的一顶帽子，鼓多少是 `puff` 里的 .10。发带、发辫、蝴蝶结和鳍耳压着的地方不鼓，离它们还有一截就慢慢伏下去，伏得急了会裂开一道缝，露出底下的白布。脖子边上的也不鼓，躺下、低头时会从脖子前面戳出来。耳朵后面的几绺（`BEHIND`）贴着耳根，躺下前她两手伸到脖子后面拢头发，指尖就从它们边上擦过去，一鼓就插进去了，所以垂下来的那一截不鼓；发根照样鼓，不然比前面的几绺矮下去，头一转，中间就漏出发带的白。头箍跟前的最后再由 [headband.mjs](../apps/widget/desktop3d/headband.mjs) 的 `settle` 压到箍底下，头顶两侧才圆，不鼓出角。顺便给每一处记下前面挡着多少头发，压在里头的画得深，几层才分得开。开挂件、进房间时算一次。躺下、坐飘窗时头发怎么让开，手怎么绕过鬓角，都是照没蓬起来的样子算的，想让它鼓得更多，就要把这几处重新看一遍。手和头发要一格一格地查，[brace.test.mjs](../prototypes/lighthouse/evidence/brace.test.mjs) 每隔 0.05 秒才看一眼，一闪而过的会漏。
- **头发上的反光**用的是游戏里画头发常用的那一套（[Scheuermann，ATI，2004](https://web.engr.oregonstate.edu/~mjb/cs557/Projects/Papers/HairRendering.pdf)）：反光横在发丝上，表面一层窄一点、亮一点，透进去的一层宽、带着发色。表面那一层只留最亮的几笔，一笔笔错开（`strandGleam`、`strandTilt`），看着是画上去的，不连成一条带子。画室里每盏灯照过来都算一遍，在 [gloss.mjs](../prototypes/lighthouse/portrait/gloss.mjs)，所以她一转头、灯一开关、天一黑，亮的地方就跟着换。多亮、什么颜色在 living-light.mjs 的 `hair`，`over` 那一行的 .30 管头顶，.36 管垂下来的长发。头顶正中那一小片亮蓝是照视频画上去的，两边同一笔（`strandPatch`，颜色是 `tressGlint`）：挂件上正对着镜头，画室里往灯和镜头那边偏一点，屋里暗它也暗。它只能是小小一片，宽了又是一条亮带。挂件在 [lighting.mjs](../apps/widget/desktop3d/lighting.mjs) 的 `hair`，灯和镜头都不动，她一转头亮处就挪。头顶和刘海都照整个头的弧来找反光、找边：照网格的朝向找，一绺一绺各亮各的，两片刘海的接缝也会亮出一条白印。看着像塑料，不外乎五样：反光发白，边太硬，大片光滑一条线也没有，长发上一块一块地亮，每一绺的边勾着亮线。**先按真实大小看，再放大看**：挂件的窗口在 Mac 上是 500×620 像素，画室平时头宽一百多像素，凑近了好看的，缩到这么小可能就糊成一片光滑的面。改了以后转一圈、走一段看看：亮处要一直留在有灯的那一侧，不能连成一条横着的亮带，站远了不能一粒一粒地闪。
- **一绺一绺的立体感**在 [relief.mjs](../prototypes/lighthouse/portrait/relief.mjs)。进房间时从网格上量出哪里鼓、哪里是缝，鼓的地方亮，缝里深，不用在模型上画。换了发型会自己重新量。凑近了看到一道道生硬的暗印，多半是那里的顶点挤成一堆，把 `CLOSE` 放大一点。贴着某一绺的边冒出一块方的亮斑，要么是那一片的边没抹匀，加大 `RIM`；要么是头发往里卷的地方反光断得太急，让 gloss.mjs 里 `strandLight` 的 `lit` 淡得更慢。原来的眉毛抹平以后还剩些碎片贴在刘海上，自己量不准，缝和朝向照补它们的那几个顶点来（[unbrow.mjs](../apps/widget/desktop3d/unbrow.mjs) 的 `filled`），不然会露出几粒深色的碎点。
- **两只耳朵**长什么样、怎么跟着心情抬起和垂下，和桌面挂件是同一份 [ears.mjs](../apps/widget/desktop3d/ears.mjs)（[怎么改](../apps/widget/desktop3d/README.md#照着视频改的耳朵和脸)）。只管屋里的在 [portrait/ears.mjs](../prototypes/lighthouse/portrait/ears.mjs)，都是给身边的东西让开：躺下前两手绕到脖子后面拢头发时抬起来（`DODGE`），仰着睡时右耳摊在枕头上（`SPREAD`），侧过去时往后折平，床头灯的拉绳从耳边过时先往后折（`CORD`）。坐在飘窗上往后靠时，右耳跟头发一起让开靠垫，在 [nook.mjs](../prototypes/lighthouse/portrait/hair/nook.mjs)。
- **呆毛**比原来长出去一截，弯腰、探身时会往后一甩再弹回来，不碰脸前面的床帘和藤叶，甩多少是 [reach.mjs](../prototypes/lighthouse/motion/life/reach.mjs) 的 `trailing`。上床探身拉被子时什么时候甩，在 [bed.mjs](../prototypes/lighthouse/motion/life/bed.mjs)。三个角度要一起改：甩得太正会从头箍里穿过去。挪了床帘、藤叶或者改了弯腰，跑 [ears.test.mjs](../prototypes/lighthouse/evidence/ears.test.mjs) 和 [touch.test.mjs](../prototypes/lighthouse/evidence/touch.test.mjs)。
- **鳍耳和皮鞋**上的光点是灯照出来的，不是画的，要散一点，太利就像塑料壳。滑多少在 [finish.mjs](../prototypes/lighthouse/motion/finish.mjs)。
- **站着、走着时头发碰到身子和家具**：她的身子、画桌、床、坐垫和墙在 [obstacles.mjs](../prototypes/lighthouse/portrait/hair/obstacles.mjs)，家具的位置多半是写在里面的数，挪了要一起改。画桌的桌沿是弯的，按每一列头发正对着的那一段算。新加的东西要挂在她身上，有一样没处挂，弹簧骨就不再刷新，整组都留在原地。碰到床、坐垫这些能搁住头发的，整列怎么一起让开在 [drape.mjs](../prototypes/lighthouse/portrait/hair/drape.mjs)。
- **坐在飘窗上时**头发还是那一副，靠垫、窗子和坐垫怎么让在 [nook.mjs](../prototypes/lighthouse/portrait/hair/nook.mjs)。整头连同发辫、蝴蝶结当一块来挪，挪多少只看在哪里，不能一绺一绺各让各的，发梢会互相穿过去。同一套算法在着色器和脚本里各有一份，要一起改。靠垫、坐垫的高低存在 `hair.glb` 里，挪了它们要重做一遍模型。
- **上床、睡着、起床时的头发**还是平时那一副，从她走到床边转过身起就不再由弹簧骨推，照事先算好的样子放，在 [lying.mjs](../prototypes/lighthouse/portrait/hair/lying.mjs)。她先坐着把头发拢到脖子后面，托着往后靠，搭在枕头上沿外面，手的动作在 [cradle.mjs](../prototypes/lighthouse/motion/life/cradle.mjs)。改了发型、脖子高低、床和枕头，或者从走到床边到起床站起来的任何动作，都要[重算一遍](../prototypes/lighthouse/portrait/hair/lying/build/README.md)，云端大约一分钟，忘了测试会报。
- **躺下、起床时的胳膊**。躺下时手什么时候松开头发、怎么抽出来、落在哪，是 [cradle.mjs](../prototypes/lighthouse/motion/life/cradle.mjs) 开头的 `HELD` 和 `LAID`。起床时两手撑在床上哪里、第几秒按住、第几秒松开，是 [brace.mjs](../prototypes/lighthouse/motion/life/brace.mjs) 的 `STOPS`，中间去推被子的那一段在 [bed.mjs](../prototypes/lighthouse/motion/life/bed.mjs) 的 `shove`。先后快慢照真人起床的动捕（[卡内基梅隆大学动作捕捉库](http://mocap.cs.cmu.edu/)第 140 号第 3 段）。右手搭在被面上时的高低由 [fold.mjs](../prototypes/lighthouse/motion/life/fold.mjs) 照最低的那根手指调，所以手势要先调到五根手指都贴着，不然一根陷进去，整只手就跟着被抬起来，离开时还会抖一下。改完跑 [brace.test.mjs](../prototypes/lighthouse/evidence/brace.test.mjs)，它查手和小臂有没有穿进自己的袖子、头发、衣服和被子，手有没有按住床，手腕折没折，然后依次重算被子、枕头、头发。
- 改完头发跑四组测试。[motion/hair.test.mjs](../prototypes/lighthouse/motion/hair.test.mjs)、[motion/nook.test.mjs](../prototypes/lighthouse/motion/nook.test.mjs) 和 [motion/lying.test.mjs](../prototypes/lighthouse/motion/lying.test.mjs) 不用模型，查静止、转身、走路和落地时身子有没有跟着她走，靠着飘窗会不会陷进去、跳一下，一整夜和半路叫醒时接得顺不顺。[evidence/hair.test.mjs](../prototypes/lighthouse/evidence/hair.test.mjs) 用真模型查站着是不是和挂件一样，走跑坐躺有没有陷进身子，看得见的发面有没有切进桌子、靠垫、枕头和床单，头顶有没有离开头，后脑勺有没有露出头皮，会不会突然弹开、翻面，存着的头发和现在的动作对不对得上。好不好看要看画面，和挂件并排看。
- **给她身上哪一块多带一样数，先数一数**。显卡一个顶点最多收十六样，头发已经带到十五样：位置、朝向、哪几根骨头带着走，再加上头发的走向、第几绺、藏得多深。超过十六，那一块就整个画不出来，窗口却照样打得开，量位置的测试也都过。所以裙子的网只接到布上，不接到头发上（[cushion.mjs](../prototypes/lighthouse/motion/life/cushion.mjs) 的 `install`）。[vertex.test.mjs](../prototypes/lighthouse/evidence/vertex.test.mjs) 数着每一块带了几样，它不开显卡，改完着色器还是要把房间打开看一眼。
- **手指怎么弯、怎么握东西**在 [apps/widget/hands/](../apps/widget/hands/shapes.mjs) 的手势表里，和桌面版共用，用[调手势的页面](blender/tripo/hands/README.md)改。
- **垂在两侧的手**也在 [arms.mjs](../prototypes/lighthouse/motion/life/arms.mjs)，`restHands` 管站着时两手放在哪和那几个小动作，`swingArms` 管走路和小跑。站着时手挨着裙边，跟着胯一起转。胳膊垂下或往后摆时，腰后的飘带和裙侧会让开，在 [ribbon.mjs](../prototypes/lighthouse/motion/life/ribbon.mjs)。
- 改完姿势跑四组测试。[stride.test.mjs](../prototypes/lighthouse/evidence/gait/stride.test.mjs) 查步子迈多大、脚跟先着地、身子不顿、改道时手不猛甩，[skirt.test.mjs](../prototypes/lighthouse/evidence/gait/skirt.test.mjs) 查走路和弯腰时腿有没有从裙子里钻出来，[arms.test.mjs](../prototypes/lighthouse/evidence/arms.test.mjs) 查两手离身子多远、有没有穿裙子，[wrist.test.mjs](../prototypes/lighthouse/evidence/wrist.test.mjs) 查摸小鲸、举稿子、翻绘本时手腕有没有折过头。数字只能防倒退，自然不自然要连着看画面。
- **平板和手机什么时候去拿、放到哪**在 [belongings.mjs](../prototypes/lighthouse/activity/belongings.mjs)，机会有多大、几点开始收拾都是文件开头的数。
- **屋里能放东西的地方**在 [places.mjs](../prototypes/lighthouse/activity/places.mjs)，一处写一段：东西的位置和朝向，她站多远，弯腰弯多少。两只小木架照着这里的位置搭，在 [stands.mjs](../prototypes/lighthouse/studio/stands.mjs)。床单是鼓的，搁在床沿的东西用 `tilt` 照布面放斜。加了新的一处，[模型测试](../prototypes/lighthouse/art/verify/assembly.test.mjs)会查东西有没有悬空或陷进家具。
- **拿、放、掏和揣**的快慢在 [handling.mjs](../prototypes/lighthouse/motion/handling.mjs)，弯腰在 [reach.mjs](../prototypes/lighthouse/motion/life/reach.mjs)。东西始终是同一件，先定它在哪，手再按它身上的握点跟过去。坐下和躺下时平板怎么让开，由飘窗和床的 `roomy`（怀里放得下）、`spare`（右手腾得开）和 `desk` 里的 `cup`、`elbows`（手腕和胳膊肘）定。改完跑 [handling.test.mjs](../prototypes/lighthouse/evidence/handling.test.mjs)，它查东西是不是等手捏住才动、放得准不准、一路上手腕歪没歪。
- **围裙上的小兜**在 [pouch.mjs](../prototypes/lighthouse/portrait/pouch.mjs)：兜口在哪、多宽多深、鼓多高都是开头几个数，针脚和影子照同样的数画。她坐下、躺下时裙子会按层重新叠过，小兜的 `loft` 记着每一点要比围裙高多少，缝边不动，往里才松开。改了裙子、坐姿或步态，跑 [pouch.test.mjs](../prototypes/lighthouse/evidence/pouch.test.mjs)，它查小鲸鱼有没有被围裙盖住、兜边有没有翘起来。
- **弯腰时的裙腰**在 [neck.mjs](../prototypes/lighthouse/motion/life/neck.mjs) 的 `fitNeck`。原模型的腿一直伸进裙腰里，整条跟着大腿转，她一弯腰就从侧后方顶出来，所以大腿根慢慢交给胯，再收细一半，腰带侧面补的两小片也跟着胯走。
- **弯腰时的围裙**在 [apron.mjs](../prototypes/lighthouse/portrait/apron.mjs)。原模型的围裙整片跟着胯走，弯腰时会贴到腿上，底下的蓝裙从花边里顶出来，所以多接了一根骨头，让它照样往下垂。从家具跟前退开的那半步，[walk.mjs](../prototypes/lighthouse/motion/walk.mjs) 让身子先往后让，围裙才不会荡到平板上。抱着平板走时，[device.mjs](../prototypes/lighthouse/motion/device.mjs) 的 `against` 照小兜过来的快慢让平板提前斜开。改了这几处或步态，也跑 [handling.test.mjs](../prototypes/lighthouse/evidence/handling.test.mjs)，它查蓝裙有没有露到围裙外面、布有没有从平板里穿过去。
- **坐下、起身时的裙子**当一块真的布来算，在 [gown.mjs](../prototypes/lighthouse/motion/life/gown.mjs)。绕身织一张 48 格乘 14 格的网，照 [Ten Minute Physics](https://github.com/matthias-research/pages/tree/master/tenMinutePhysics) 第 14 课每一帧现算（[MIT 许可](../prototypes/lighthouse/motion/studio/quilt/build/LICENSE)）：腰上缝住，自己往下垂，碰到腿、垫子和手就让开，落在垫子上就朝外摊。蓝裙、内衬、花边、围裙和小兜都记着自己在网上哪一格、离网多高，着色器和脚本读的是同一张网，所以几层布不会互相穿过去。布有多重、多容易折、滑得多快是它的 `tuning`，垫子的边沿在哪是 [cushion.mjs](../prototypes/lighthouse/motion/life/cushion.mjs) 开头的 `NOOK`、`BED`、`LAPS`，人往后躺时慢慢交还给下面那一条。布搭在垫子边上最容易抖：一碰一离，被推开的那一下变成速度，又弹回去。所以被推开的布不带速度，每一格往上下左右四格的快慢上靠（`even`），该摊在哪、算垫子里头还是外头要过了线才改主意，搭在床沿外的毯子两边又窄又斜，照斜的推（`probe`）；裙边竖着要硬（`stiff`），花边才不翻上来，横着要软（`round`），两膝之间才垂得下去。坐稳以后先慢慢落定，两秒后整条连飘带都不再算，腿挪了、手碰着裙子了再接着算。两个膝盖一高一低，裙子前片会从腿中间撕开，所以抬腿、放腿都要两条一起走，上床在 [bed.mjs](../prototypes/lighthouse/motion/life/bed.mjs) 的 `landing`，下床在 [rising.mjs](../prototypes/lighthouse/motion/life/rising.mjs) 的 `turnOut`；脚也要停在床尾叠着的被子前头，不往里伸。模型的腿在大腿根敞着口，由 [drawers.mjs](../prototypes/lighthouse/portrait/drawers.mjs) 织的打底裤遮住。腰后的飘带搭在裙子外面，在 [ribbons.mjs](../prototypes/lighthouse/motion/life/ribbons.mjs)。胳膊蹭过来时它往身后让，往哪边让会忽然改主意，所以限住每秒最多转九弧度（`SPIN`），不然一格里就翻了个面。改了坐姿、腿走的路或裙子，跑 [sit.test.mjs](../prototypes/lighthouse/evidence/sit.test.mjs)，它从三个方向看过去，该在里头的有没有露到外头，还数裙子上每一处半秒里来回折返几次、飘带有没有忽然甩一下，这两样要连着放才看得出来；再跑 [hem.test.mjs](../prototypes/lighthouse/evidence/hem.test.mjs)，它查裙边有没有自己往上掀，弯腰脱鞋时腿根和缝在里面的白花边有没有从外面冒出来。测试过了也要换几个角度凑近看一遍。
- **盖着被子时的衣服**也在 [cushion.mjs](../prototypes/lighthouse/motion/life/cushion.mjs)。躺下以后裙子和围裙软下来，顺着腿铺开，两边垂到床单上，腿面有多高由 `overLeg` 算。摊在床单上的裙边由 `bedding` 照床单的起伏托着。改了被子、躺姿或裙子，跑 [quilt.test.mjs](../prototypes/lighthouse/evidence/quilt.test.mjs)，它查躺下、翻身和起身时腿有没有从围裙里冒出来、领结有没有陷进衬衫、被子有没有从腿和鞋里穿过去、裙边有没有陷进床单。
- **腰带、肩带和袖窿**。围裙连着腰带和肩带是一整块，裙摆怎么垂、怎么托在膝盖上，只管腰带往下，腰带往上照旧跟着身子（`cushion.mjs` 里那一行 `mix`，着色器和脚本各一份）。以前没分开，坐在床上膝盖一拱，腰带就往上掀 15 厘米，在身侧断开，往后靠时肩带又陷进衣身 20 厘米。衣身两边的袖窿原来是敞着的，胳膊一抬，袖子和衣身之间就露出里面的白衬衣，[armholes.mjs](../prototypes/lighthouse/portrait/armholes.mjs) 照着边补上了一片；胳膊的皮肤只做到袖口里面一点，也在这里往袖子里接长一截。[rest.test.mjs](../prototypes/lighthouse/evidence/rest.test.mjs) 最后一条查这几样。
- **被子**先坐着从床尾拉到腿上，躺稳了再拉到胸口，跟着她翻身，起身时推回去，每一刻的样子都是照她真实的身子用布料模拟事先算好的，存在 [shape.mjs](../prototypes/lighthouse/motion/studio/quilt/shape.mjs)，[quilt.mjs](../prototypes/lighthouse/motion/studio/quilt.mjs) 按动作的进度取出来。布料的解法移植自 [Ten Minute Physics](https://github.com/matthias-research/pages/tree/master/tenMinutePhysics) 第 14、15 课（[MIT 许可](../prototypes/lighthouse/motion/studio/quilt/build/LICENSE)）。手捏着被子的哪里、什么时候松，写在 [plans.mjs](../prototypes/lighthouse/motion/studio/quilt/build/plans.mjs)。改了床、裙子，躺下、翻身或起身的动作，要还原私有素材后重算：`node prototypes/lighthouse/motion/studio/quilt/build/bake.mjs`，云端约两分钟。手要捏着被头，所以动作也会问被子在哪，重算一遍动作跟着变一点，再算又会不一样，算不到头。差一点布就会叠成另外的样子，所以每次重算都先存到别处，测试都过、褶子顺眼才换上，换上就停。然后头发要照新被子[重算一遍](../prototypes/lighthouse/portrait/hair/lying/build/README.md)。被子一米长，叠起来搁在床尾立柱和她的脚中间，拉开、翻身时都不能碰到立柱。
- **睡着以后**隔多久翻身、每种睡姿手脚放在哪、什么时候做梦，都在 [asleep.mjs](../prototypes/lighthouse/motion/life/asleep.mjs) 里，开头是三种睡姿，接着是四趟翻身和每种睡姿待多久。翻身时胯、胸、头各自先后转到几成，量自真人睡着翻身的动捕：[卡内基梅隆大学动作捕捉库](http://mocap.cs.cmu.edu/)第 111 号第 21 段，用的是 Bruce Hahne 转成 BVH 的[那一份](https://github.com/una-dinosauria/cmu-mocap)。右手搭在肚子上的样子是 [bed.mjs](../prototypes/lighthouse/motion/life/bed.mjs) 的 `onBelly`，做梦时笑几成、愁几成也在 `bed.mjs`，画成什么样归下一条的脸管。z 从哪里冒、飘多高在 [snooze.mjs](../prototypes/lighthouse/activity/snooze.mjs)，图案取自桌面版的 [marks.mjs](../apps/widget/desktop3d/marks.mjs)。改完跑 [asleep.test.mjs](../prototypes/lighthouse/evidence/asleep.test.mjs)，它查翻身和半路叫醒时有没有哪里突然一抽、手脚该在被子里还是外面、左胳膊肘有没有从被子里立起来、手缩回被窝时有没有从被面中间透出来、手和被头有没有蹭到脸、表情和 z 来得去得自不自然。改了睡姿或翻身的快慢，依次重算被子、枕头、头发。
- **表情**分两处。做到哪一下是什么表情在 [mien.mjs](../prototypes/lighthouse/motion/life/mien.mjs)，一段写成「哪个表情、从第几秒起、停几秒、做几成、多快做出来、多久收回去」，后三样可以不写。脸本身和桌面挂件是同一张：每个表情长什么样在 [express.mjs](../apps/widget/desktop3d/express.mjs)，嘴和眉毛怎么画在 [features.mjs](../apps/widget/desktop3d/features.mjs)，眼珠和眼皮在 [face.mjs](../apps/widget/desktop3d/face.mjs)，改了两边都变。只管屋里的在 [portrait/face.mjs](../prototypes/lighthouse/portrait/face.mjs)，载入时抹平模型上原来雕着的眉毛，合上脸上几个针眼大的破洞（和桌面挂件同一份，[pinholes.mjs](../apps/widget/desktop3d/pinholes.mjs)），再把动作里的表情交给那张脸。没事时眼睛看哪儿、嘴角怎么动在 [attend.mjs](../prototypes/lighthouse/motion/life/attend.mjs)。改完跑两组测试：[mien.test.mjs](../prototypes/lighthouse/motion/life/mien.test.mjs) 不用模型，查每件事的表情有没有做出来、会不会忽然跳一下；[face.test.mjs](../prototypes/lighthouse/evidence/face.test.mjs) 用真模型查脸上的破洞补没补上，挂件那张脸和屋里的光接没接好，影子有没有跟着灯换边、转身时跳不跳，招手、看书、睡觉时表情会不会跳。
- **脖子**在 [neck.mjs](../apps/widget/desktop3d/neck.mjs)，头抬高多少是开头的 `RISE`，挂件和画室一样多。模型里的脖子只到领口，所以往下接了一圈，插进衣服里。改了以后看看低头、仰头和躺下时露不露缝，手还够不够得着脸和鬓角。
- **脱鞋和穿鞋**的快慢和脚怎么抽出来在 [life/shoes.mjs](../prototypes/lighthouse/motion/life/shoes.mjs)，起身时倒着放一遍。原模型的鞋和脚长在一起，[portrait/shoes.mjs](../prototypes/lighthouse/portrait/shoes.mjs) 给每只鞋另接一根骨头，照鞋口那道棱把画上去的白袜子剪掉，补上包边、里子和鞋垫，鞋就有了真的开口。长袜在脚踝剪齐，由 [foot.mjs](../prototypes/lighthouse/portrait/foot.mjs) 接着织到脚尖。脚在鞋里时，袜子每一帧都收在里子以内，出了鞋口才撑开。脱下的鞋留在她坐下时的两个脚印上。改完跑 [rest.test.mjs](../prototypes/lighthouse/evidence/rest.test.mjs)，它查鞋在地上有没有自己挪、穿回去时跳不跳，还有躺稳了身子离床单多远；袜子有没有从鞋里穿出来，`sit.test.mjs` 会查。
- **枕头**有多软另外算。头枕下去哪里凹、两边怎么鼓起来托着脸，是照她的动作用软填充离线算好的，在 [pillow.mjs](../prototypes/lighthouse/motion/studio/pillow.mjs) 里照动作的进度放出来。改了床、枕头，或者躺下、翻身、起床的动作，要[重算一遍](../prototypes/lighthouse/motion/studio/pillow/build/README.md)，排在被子后面、头发前面，云端一分多钟。忘了 [pillow.test.mjs](../prototypes/lighthouse/evidence/pillow.test.mjs) 会报，它查脸和手有没有穿过枕头，枕头凹没凹、鼓没鼓，人走了有没有还原。右鬓角搭在枕头上最多铺到哪里，是 [cushion.mjs](../prototypes/lighthouse/motion/life/cushion.mjs) 开头的 `EDGE`。
- **床垫和坐垫有多软**分四处。她身上哪几截压着垫子在 [bearing.mjs](../prototypes/lighthouse/motion/bearing.mjs)，照真实骨架取，翻身、呼吸时坑会跟着变，不用另外写压多深。紧挨着身子的坑有多大、坑边鼓多高在 [support.mjs](../prototypes/lighthouse/motion/support.mjs)，着色器里也有同一份，要一起改。四周跟着塌、跟着颠的一大片在 [springy.mjs](../prototypes/lighthouse/motion/springy.mjs)：垫面上铺一张两厘米一格的网，照 [Ten Minute Physics](https://github.com/matthias-research/pages/tree/master/tenMinutePhysics) 第 20 课的高度场水面每一帧现算（[MIT 许可](../prototypes/lighthouse/motion/studio/quilt/build/LICENSE)），衣服的着色器读的是同一张。软硬是它的 `plots`，飘窗、床、画凳各一行：`sway` 颠得多快，`calm` 几下停住，`wide` 往外牵多远，`keep` 是人走了以后慢慢才回来的占几成、回来要几秒。布面怎么动，床单、毯子和靠垫在 [upholstery.mjs](../prototypes/lighthouse/motion/upholstery.mjs)，飘窗的垫子和画凳的圆垫在 [plump.mjs](../prototypes/lighthouse/motion/plump.mjs)，坑里的暗影也在这两处。没人坐时鼓多高是 `springy.mjs` 的 `PUFF` 和 `round`。
- **坐下时那一颠**是她身上的，不是垫子推的。`support.mjs` 的 `plop` 让她碰着垫子以后像坐在弹簧上，先压到底，再弹起来，颠两下停住，头晚一点跟着点一下；弹多高、颠多快是同一处的 `spring`，几时碰着写在 `window.mjs`、`bed.mjs` 和 `seat/move.mjs` 的 `touchdown`。垫子照她真正压到哪里跟着起伏。底下的硬板有多高量过，改了弹的高低要看看胯有没有碰着它。搁在垫子上的靠垫、画册、枕头用 `plump.mjs` 的 `ride` 跟着沉、跟着歪，床上的玩偶跟着晃在 [nudge.mjs](../prototypes/lighthouse/motion/nudge.mjs)。小鲸鱼按下去压多扁在 [plush.mjs](../prototypes/lighthouse/art/plush.mjs) 开头。改完跑 [soft.test.mjs](../prototypes/lighthouse/evidence/soft.test.mjs)，它查坐下去有没有压到底再弹起来、四周跟没跟着塌、会不会碰着硬板、人走了鼓不鼓得回来；裙子另跑 `sit.test.mjs` 和 `hem.test.mjs`。手按着垫子时手掌怎么放平，在 [palms.mjs](../prototypes/lighthouse/motion/life/palms.mjs)。只动了床沿的坐法，头发也要重算一遍，被子和枕头不用；只动腿走的路，三样都不用。
- **镜头**在 [camera.mjs](../prototypes/lighthouse/camera.mjs) 的 `presets`，`device` 是看手机和平板时的近景，`closeUps` 是看明信片、碰灯时的近景，跟着她手上的事走。
- **陈设和鲸鱼**用 Blender 分区重建，见[样屋说明](../prototypes/lighthouse/README.md#blender-建模)。软墩上的鲸鱼是[蓝鲸版](../prototypes/lighthouse/blue-whale/README.md)。

旧小屋的 [Blender 工程](blender/jiujiu-room.blend)、[建屋脚本](../tools/room3d.py)和[道具脚本](../tools/room3d-props.py)留作资料，挂件不再使用它们的产物。

## 验证

```sh
npm --prefix apps/widget test
node --test "prototypes/lighthouse/**/*.test.mjs"
(cd prototypes/lighthouse && sh evidence/check.sh)
```

根目录的 `npm test` 已包含前两项。第三项多跑接触、软墩和眼睛的几何检查。

2026-12-22 在云端 Linux 容器里用软件渲染看过两种形态，状态都来自替身，没有连接真实账号：

- **打包后的应用**：用 `npm run dist` 打出 arm64 应用，再把里面的代码和素材放进同版本的 Linux Electron 33.4.11 打开。看过进屋、捧平板看视频、翻译到一半进屋、递稿、夜里睡着、成长条、笔记本、戳她，以及 960 到 320 像素宽的窗口。
- **源码目录**：另看过接稿到递稿、来信和回信、分享、捧平板、睡觉和叫醒，以及藏起窗口 31 秒后重开。

2026-12-23 装到了 Mac 上，也在那台 Mac（M4）上量过画一帧要多久。画面 1814×1157，桌面挂件同时在跑，每项量两遍，单位是毫秒，16.6 以下就是 60 帧：

| 她在做什么 | 直接画 | 先画远近 |
| --- | --- | --- |
| 站着 | 19.4 | 10.4 |
| 近看 | 19.4 | 9.6 |
| 走着 | 19.1 | 10.4 |
| 窗边看书 | 15.7 | 9.4 |
| 睡着 | 21.9 | 10.7 |
| 写译稿 | 24.9 | 10.9 |

真的打开画室，让她走一圈、小跑一圈，屏幕每次刷新都画上了，稳 60 帧。歇着时按设计是 30 帧（[pace.mjs](../prototypes/lighthouse/pace.mjs)）。量的时候锁着屏，没有人在用电脑。

耗电和长时间运行还没有量过。上表是 2026-12-23 量的，睡着时那一项有约 10 毫秒花在脚本里。

2026-12-28 头发拆成会动的一绺一绺、改成勾线的画法以后，在同一台 Mac 上和当时装着的那一版（`d6d41a6`）比着量了一回画一帧要多久。窗口一直藏着，机器闲着，单位还是毫秒：

| 她在做什么 | 原来 | 现在 |
| --- | --- | --- |
| 站着 | 10.1 | 11.9 |
| 近看 | 9.1 | 11.0 |
| 滚轮推到最近 | 7.9 | 9.7 |
| 走着 | 10.0 | 11.9 |
| 窗边看书 | 9.3 | 11.1 |
| 睡着 | 8.9 | 10.7 |
| 写译稿 | 10.4 | 12.1 |
| 桌面挂件，站着 | 5.0 | 3.9 |

画室每帧多不到两毫秒，花在头发的线、反光和最后磨边上。桌面反而省了，是因为它也先画远近，直接画要 9.2。这样画在开着抗锯齿的画布上，隔几秒会闪一下，2026-12-29 改成先画在自己开的底子上再合过去：在 Mac 上连着画，一张 2.6 毫秒，直接画 5.2，灰色、彩色各录 40 秒都没有闪。从打开到画出第一帧，桌面从 0.65 秒变成 1.11 秒，画室从 1.65 秒变成 2.11 秒，多出来的都在准备头发：铺发片、量走向、算蓬松，只在打开时算一次。

2026-12-29 并进软垫那一份（#75）以后，又在这台 Mac 上照每秒 60 张真的放了一遍，坐飘窗、上床、起床各两回，约 3590 张。当时装着的 `e85b1d8` 掉了 11 张，头发这一版（`94e187c`）掉了 47 张。拆开量，头发和她几乎不花显卡，多出来的主要是最后磨边那三遍，约 0.8 毫秒。接着省了两处，画面一个点也不差：太阳的影子底图不再整张重拷，磨边时找出来的那张边改成一个点两个字节，合起来每张省约 1 毫秒。省完以后又数了一遍，机器凉着、没人用：这一版掉 22 张和 19 张，`e85b1d8` 掉 10 张和 7 张，都是每秒 59 到 60 张，剩下的多在上床拉被子那几秒。桌面画一张 4.0 毫秒，换之前 5.6。

2026-12-26 床垫变软、被子和头发换成事先算好的、睡着会翻身以后，在同一台云端机器上接连量了新旧两版每一帧的脚本耗时，取中间那一帧。画面不算在内，机器忙闲不同，数会差出一半，所以只看新旧之比，单位是毫秒：

| 她在做什么 | 原来 | 现在 |
| --- | --- | --- |
| 坐到床沿 | 4 | 4 |
| 把腿挪上床 | 4 | 9 |
| 拉被子 | 16 | 拉到腿上 10，拉到胸口 7 |
| 拢头发、往后靠 | 没有 | 7 |
| 睡着 | 12 | 5 |
| 睡着翻身 | 没有 | 11 |
| 坐上飘窗、挪腿 | 7 | 11 到 15 |
| 在飘窗上坐稳以后 | 1.0 | 1.2 |

垫子软了以后，她一挪身子就要重算几万个点，所以[改布面的地方](../prototypes/lighthouse/motion/upholstery.mjs)有几处省法：碰不到垫子的手脚怎么动都不重算；针织毯和两只靠垫的线很密，先在两厘米一格的网上算，再照着插值；床单只在她坐得到、躺得到的地方细分。头发每一帧只算一张四百格的小图，两万八千多个点怎么弯由显卡算。再改这里，先在云端量一遍，中间那一帧别超过 16.6。

2026-12-28 垫子有了弹性，裙子当真的布来算，鞋和袜子也重做了，再量了一遍，新旧两版接连跑，单位是毫秒：

| 她在做什么 | 原来 | 现在 |
| --- | --- | --- |
| 坐到床沿 | 5 | 11 |
| 转身上床 | 7 | 10 |
| 躺下、盖被子 | 7 | 10 |
| 睡着 | 3 | 5 |
| 坐上飘窗 | 12 | 12 |
| 在飘窗上往里挪 | 14 | 13 |
| 在飘窗上坐稳以后 | 0.7 | 0.8 |
| 坐上画凳 | 0.3 | 5 |
| 在画凳上坐稳以后 | 0.3 | 0.9 |
| 平时走路 | 0.2 | 1.6 |

多出来的大半是裙子。飘窗没有变慢，是因为垫子省了：十一万个点不再一个一个问身子在哪，先在两厘米一格的网上算好每处矮多少、朝哪边斜，每个点照四个角插值，布的朝向也从坡度直接转过来（[plump.mjs](../prototypes/lighthouse/motion/plump.mjs)）。坐稳以后裙子和飘带落定，不再算。走路多出来的是脚踝那一圈袜子，鞋里头看不见的不算。每一段里慢的那一成都在 15 以内，偶尔有一帧二十几，新旧都有。打开房间以后头一回坐下，刚弯腰那几帧要三十几毫秒，碰着床沿那一帧也是，坐过一回就没有了。

2026-12-29 又把坐下那几秒改快了一遍。那台 Mac 没有风扇，热着、开着别的程序时，坐飘窗只有每秒 20 到 50 张，卡在脚本上。画面没有变：她的骨头、头发、裙子每一帧和原来一样，垫面和靠垫最多差 0.3 毫米。新旧两版在云端同时跑，单位是毫秒，每一栏都是几轮的中间值。「头一回」是打开房间以后第一次坐下，那一段里最慢的一帧：

| 她在做什么 | 原来 | 现在 | 头一回，原来 | 头一回，现在 |
| --- | --- | --- | --- | --- |
| 坐上飘窗 | 11.5 | 8.6 | 42 | 30 |
| 在飘窗上脱鞋、往里挪 | 12.5 | 9.3 | 18 | 16 |
| 在飘窗上坐稳以后 | 4.6 | 4.8 | 9 | 7 |
| 坐到床沿 | 11.3 | 11.1 | 91 | 47 |
| 脱鞋、转身上床 | 12.8 | 11.6 | 23 | 25 |
| 躺下、盖被子 | 9.1 | 8.8 | 27 | 19 |
| 坐上画凳 | 5.9 | 5.3 | 49 | 30 |
| 在画凳上坐稳以后 | 3.0 | 2.9 | 8 | 6 |

坐稳以后比 12-28 那张表多出来的三四毫秒是会动的头发。床省得少，两版忙闲一浮动就差一成，只能说没有变慢。省在这几处，以后改这里别改回去：

- **垫面只铺变了的几格**，也只把改过的那一段送去显卡（`plump.mjs`）。载入时把顶点照网格的次序重排，同一格的挨在一起。和每一帧从头铺一遍差不到 0.3 毫米，`soft.test.mjs` 查着，超过半毫米就不过。
- **裙子的一小步拆成几个小函数**（`gown.mjs` 的 `little` 和它叫的几个）。引擎是一个函数一个函数编译的，头一回走到没见过的分支，整个函数作废重来；写成一整个的话，每次打开房间头一回坐下，有二十多帧每帧要多花十来毫秒。
- **靠垫、针织毯哪些线会动，只圈一次**，趁没人坐的时候圈（`upholstery.mjs`）。
- **手上要量的点先挑好**（`palms.mjs`）：她刚走到飘窗边、手还高着的时候，一帧挑一只手。
- **同一堆身子要问上千个点时**用 `support.mjs` 的 `denting` 和 `presser`，要用的数先备好；一块一块问的先用 `aim` 去掉够不着这一块的几截。算出来的和一个点一个点问 `dent` 一样。

同一天在那台 Mac（M4，插着电）上也量了，画面 1814×1157。机器凉着、只算脚本，坐上飘窗每帧从 6.2 毫秒降到 4.0，最慢的一帧从 26 降到 14；上床躺下从 5.4 降到 5.0，最慢的一帧从 17 降到 12；别的没有变。再故意开着八个空转的程序照真的播放，一趟该来约 3590 张。机器热起来以后，原来掉 1274、2059 张，现在前后两趟平均掉 922、1653 张，少了两到三成，可还是只有每秒三十来张：这时脚本一帧要 24 毫秒，得再快三分之一才够 60 张。平时用不会这么忙。
