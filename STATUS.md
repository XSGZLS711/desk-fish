# desk-fish 现状

更新于 2026-12-29 03:45（UTC）。只写现在，规则见 [AGENTS.md](AGENTS.md)。这份只由协调者改，其他人把建议的那一行写进 PR 说明。以前的进度在 [docs/archive/](docs/archive/)。

## 1. 各环境的实际版本

| 环境 | 现在的版本 | 怎么退回 |
| --- | --- | --- |
| main | `7046b80`（#78，耳朵、脸和发色照视频重做） | |
| Mac 正式版 | `7046b80`，12-29 03:35 装，启动正常 | 上一版 `830621f`，在 Mac 的 `~/.desk-fish/backups/widget-20261229-before-face/`。更早的在同一个文件夹 |
| Windows 的桥 | `adbb661`（#65），12-25 装。比 main 少 `lib/live.js` 的 `want` 和 `tools/claude-task.mjs` 的 12 行 | `.desk-fish\backups\bridge-20261225-before-pr65\` |
| Windows 的 DSH | 0.2.1-rc.5 | |
| Windows 的 bili-whale | 1.1.0，12-25 从 0.4.6 换上 | `.desk-fish\backups\dsh-profile-20261225-before-1.1.0\`，要联网重装依赖，没试过。新攒的记忆旧版读不了 |
| BabelDOC | `custom` 分支 `1d4c08b`，Mac 上是同一版 | |
| 私有素材仓 | main 的 `3a2943a`，配 `d6d41a6` 到现在的 main | `f21eccf` 和更早的代码要配 `46eab59`，混用打不开房间 |

- 以后装到 Mac 的提交都要包含 `d8399b0`，不然桌面上的肤色又会变重。
- Windows 那几行来自 12-25 的安装记录，没有现场重查。
- 还没有打过任何版本标签。用户同意过给好的版本打，等他们说正式版没问题再打第一个。

## 2. 进行中

| 任务（线程名） | PR 和分支 | 占用的文件 |
| --- | --- | --- |
| 让软垫坐上去有反馈：坐下那几秒算得快一些，画面不变 | `claude/project-thread-quriwb`，还没推，草稿 PR 快开了。要用户点头才合 | `prototypes/lighthouse/` 的 main；motion/ 的 plump、support、upholstery、bearing、index；motion/life/ 的 gown、cushion、palms、ribbons；可能动 portrait/ 的 shoes、foot |
| 和 GPT 协作实现种菜玩法：灯塔岛上的菜地，第一期 | #77，`claude/project-thread-vc85ta`。等用户试玩后说合不合 | `apps/widget/` 的 main、preload、lib/garden、lib/garden-store、lib/models、room/room.js、room3d/controller；`prototypes/lighthouse/` 的 README、garden/、build、camera、layout、main、ui、controls.css；`assets.manifest.json`、`docs/garden.md` |
| 让啾啾的刘海自然动起来：在 Mac 上量 `7046b80` 的快慢 | 不改仓库 | 量的时候 Mac 上别打包、别跑重活 |

- 上面两份都改 `prototypes/lighthouse/main.mjs`，后合的先并一次 main，两边的内容都留。
- 合 #77 之前，要先把私有仓同名分支 `9d717c3`（13 件菜地模型）合进私有仓 main，不然打不了包。用户只同意过推上去，合并要再问。
- #77 有存档，按规矩要加一份独立复核，并请用户看差异。

## 3. 可以领的任务

领之前告诉协调者，由协调者移到「进行中」。任务 1、2 现在就能做，3 到 5 各有条件。

**1. 让 claude-task 的测试在云端容器里也能过**（适合 GPT）
- 目标：`npm run test:public` 在云端容器里全过。现在只有「app 在后台部署、启动、验收」这条失败：第二次停掉以后没等进程退干净，就断言它没在跑。
- 起点：最新 main。只改 `tests/claude-task.test.mjs`。不改 `tools/claude-task.mjs`，不放宽或跳过断言。
- 验收：在同样的容器里改前失败、改后连跑 5 次都过，CI 也过。
- 不要私有素材。能和所有任务并行。

**2. 写明配套的 BabelDOC 版本**（适合 GPT）
- 目标：文档写清本项目配哪个提交。版本太旧时，报错里直接说要更新到哪一版。
- 起点：最新 main。可改 `packages/pdf-translate/`、`docs/pdf-translate.md`、`tests/pdf-translate.test.mjs`。不改 BabelDOC 仓库，不打标签，不改挂件。
- 验收：用假的旧版 BabelDOC 跑测试，能看到带提交号的报错。`npm run check` 和 `npm run test:public` 通过。
- 不要私有素材。能和所有任务并行。真实翻译要等接口有额度，不算在内。

**3. 把 main 上的桥装到 Windows，再核对一条私信**（适合 Claude，要远程）
- 目标：桥和 `claude-task.mjs` 换成 main 的版本，并弄清她的私信回复有没有真的发出去。
- 起点：最新 main，不改仓库代码。不动鱼的配置、记忆和默认权限。
- 条件：Windows 先要在线；用户先说可以，再请用户发一条私信。动手前备份旧桥，步骤见 [windows-install](docs/windows-install.md)。
- 验收：装好的文件和 main 逐个对上，挂件能收到她在等什么，私信有发送回执或用户在手机上看到。
- 不要私有素材。能和所有任务并行。

**4. 量灯塔画室的耗电和长时间运行**（适合 Claude，要用 Mac）
- 目标：给现在的正式版留一份基准，等坐下提速那份装上后再比。
- 起点：Mac 上已安装的 `7046b80`。只量，不改代码，不换正式版。
- 条件：刘海那条线程在 Mac 上量完以后再开始。量的时候 Mac 上不能同时打包、安装或跑别的重活。
- 验收：分别量站着、走动、睡着、窗口藏起来四种情况，写清时长、次数、典型值和最差值，另跑一次两小时以上看内存涨不涨。结果写进[房间说明](docs/jiujiu-room3d.md#验证)的「验证」。
- 不要私有素材。能和任务 1、2、3 并行。

**5. 晚上让她自己拉灯再上床**（适合 Claude，Opus 5.6，effort 开到 max）
- 目标：灯跟着作息熄灭时，她先走过去亲手拉灯，灯在手用上力时才变，然后上床。现在是灯自己灭。
- 起点：坐下提速那份和 #77 都有结果以后的 main。
- 可改 `prototypes/lighthouse/activity/`、`prototypes/lighthouse/motion/life/`、`lantern-state.mjs` 和对应测试。不改桌面挂件、头发和模型文件。
- 验收：走过去、拉灯、上床和半路叫停，逐帧查过穿模，出正常速度的片子给用户看。完整 `npm test` 通过。
- 要私有素材。和任务 1 到 4 能并行，不能和别的画室动作任务并行。

## 4. 等用户决定或验收

- 菜地试玩版在 Mac 的「下载」里「种菜试玩」文件夹，玩过以后说合并还是要改。
- 已装到 Mac、还没说用着怎么样的：会动的新头发（#73）、新耳朵和脸（#78）、坐上去有反馈的软垫和不穿模的坐下上床（#75）、看明信片和拉灯（#72）、感叹号里一份一份问方案（#67）。
- Mac 清磁盘：旧 Whisper 模型、旧壁纸视频、旧备份、几份旧的打包文件夹和测速文件夹。等用户逐项同意，12-28 装完剩 11 GB。
- 手机页还做不做。#40 已关，分支 `feat/phone` 留着；要做就从新 main 重做，并单独做安全复核。
- 用 Tripo 做好的 63 件模型，除了菜地用的 13 件，其余要不要进私有仓、先放哪些进房间。
- 私有仓里不再用的 `room.glb`、`rigs/`、`eyes.glb`、`fringe.glb` 要不要删。下次生成素材清单前必须先删。
- 感叹号里剩下的 4 份方案，用户选了先不装。
- 给 BabelDOC 打标签、让 CI 真跑一次翻译，提过，没有定。
- 语音、旅行、小世界，还没有选哪个先做。

## 5. 已知问题和没验证的

没验证的：
- 换到 bili-whale 1.1.0 和 #65 的桥以后，私信能不能真的发出去。
- 真实翻译、把 PDF 拖给她、超过 15 页的长 PDF。接口没有额度，只用替身测过。
- 连着真桥点「装」和「不装」。
- 画室的耗电和长时间运行。
- bili-whale 退回 0.4.6。
- 换 1.1.0 后后台多花多少余额。答应过告诉用户，还没查到结果。
- 灯塔样屋早期的累计改动，没有做过整体的独立复核。

已知问题：
- Windows 到 12-29 03:36 已经约 7 小时没上线，这期间她收不到鱼的消息，房间里没有状态条。开机联网后应该会自己恢复。
- Mac 发热或开着别的重程序时，坐下那几秒会掉到每秒 20 到 50 张，正在改快。机器凉着时每秒 59 到 60 张。
- 新头发让打开变慢：桌面 0.65 秒变 1.11 秒，画室 1.65 秒变 2.11 秒。
- 地毯踩上去还没有反馈。
- 桌面上她抱着鲸鱼睡觉时还穿着鞋。
- 她等批准时，`/status` 是对的，`/life` 还显示空闲，因为它只读日志。对挂件的影响没查过。
- 她在挂件上回的话没进长期记忆，只记了用户的话。
- DSH 完全没开时，没法从 Mac 远程打开。
- Windows 的 Wi-Fi 会掉线，她就不说话了，原因没查。余额用完也会这样。
- B 站小号的评论分享在 11 月被审核压过，之后没再确认。
