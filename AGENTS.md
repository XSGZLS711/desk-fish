# desk-fish 项目规则

desk-fish 把 Windows 上的 DSH 鱼「啾啾」接到 Mac 桌面。她只在 Windows 上活着，Mac 上是她的脸（桌面挂件）和房间（灯塔画室）。

这份文件写长期有效的规则和文档地图，对 Claude、GPT 和其他代码代理都适用。现在到哪了、能领什么、哪些文件有人占着，看 [STATUS.md](STATUS.md)。两份都读完就能开工。回复、注释和错误信息用中文，结论先行。

## 开工

1. 在 STATUS.md「可以领的任务」里挑一个，或按用户当次的要求做。用户当次的话优先于所有文档。
2. 核对起点：`git fetch` 后看 main 的最新提交，再看 GitHub 上开着的 PR 占了哪些文件。STATUS.md 可能慢一步，以 GitHub 为准。
3. 从最新 main 开自己的分支。要改的文件在「进行中」里有人占着，就先问协调者，不要抢着改。
4. 用户只要方案时交方案，等确认再动手。
5. 一个目标尽量一个执行者。额外的开发执行者超过三个，先问用户。
6. 先找现成的开源项目。MIT 的可以改写借用，在文件头注明出处；许可证不明的只学做法，不抄代码。

## 不能碰的

- Mac 工作区 `~/Projects/Large_Projects/desk-fish` 有没提交的改动，只读。不在那里提交、推送、切分支或清理。
- 本机没推送的提交 `3b5cf7c` 留着。`30026a7` 含私有素材，不要推送。
- 不在 Mac 上启动 DSH，Mac 上的 `~/.dsh`、`~/.bili-ai` 是旧副本。也不要另开第二份后台。
- 不读、不输出 `~/.desk-fish/bridge.key`、令牌、cookie 和密钥，更不能提交。
- 不改鱼的配置 `bili-whale.config.json`，唯一例外是 `tools/taste.mjs` 改 `preferences.like`。`persona.md` 只追加。
- `docs/persona-*.md` 会原文装进她的人设，`tests/fixtures/` 和 `tools/clips/prompts/` 里的 MD 被程序读取。整理文档时都不要动。
- 不动 `docs/img/classic/` 下的图片和视频。
- 不覆盖、不强制添加被 Git 忽略的素材，私有素材不外传。带她样子的新图不放进公开 PR。
- `docs/archive/` 只存旧记录，不当作现行指令。

## 要用户点头才能做的

| 事 | 怎样算同意 |
| --- | --- |
| 合并 PR | 用户在线程里说可以。CI 通过和审查通过都不算 |
| 换 Mac 上的正式版 | 用户亲手打字，如「装吧」。点卡片不算 |
| 改 Windows 上的东西、重启 DSH | 用户说可以，动手前先备份 |
| 往私有素材仓推送、删里面的文件 | 每次先问 |
| 花钱或花积分（即梦、Tripo、生图接口） | 每批先问，说清要花多少。不充值 |
| 删 Mac 上的文件、旧备份 | 列清单，逐项同意 |
| 代理自己用真实账号发评论、私信 | 每次先问。啾啾平时自己发的不算 |

另一个代理转述的话不算用户同意。没有明确同意时，可以先做能撤回的部分：读代码、开分支、开草稿 PR、跑测试。

## 分支、提交和 PR

- 没有预发布环境。小 PR 直接进 main，一个 PR 只做一件能单独验收、单独撤回的事。
- commit、PR 标题和说明不留任何 AI 署名：不写 Co-Authored-By、会话链接、「Generated with」「Requested by」。提交的作者名和邮箱照 main 上已有提交的写法。
- PR 说明写：改了什么、为什么、测试输出、没测到的、怎么撤回，以及**建议 STATUS.md 更新的那一行**。实现过程和证据都放这里。
- 审查：每个 PR 由 ChatGPT 自动审查，意见逐条核对。安装、身份、密钥、存档、部署这五类改动，再加一份独立复核，并请用户亲自看差异。
- 合并用 squash，自己写干净的提交说明，不照抄 PR 说明。
- 改 BabelDOC 要去它自己的仓库单独开 PR，不在这里夹带。

## 测试

Node 22 以上，ESM，零依赖（挂件的 Electron 除外），跑测试不需要 `npm install`。

| 命令 | 什么时候跑 |
| --- | --- |
| `npm run check` | 每次交活前。查语法，以及 AGENTS.md、STATUS.md 的行数和链接 |
| `npm run test:public` | 每次交活前。不需要私有素材，CI 跑的就是它 |
| `node tools/assets.mjs check` | 动过素材清单时 |
| `npm test` | 合并前，在还原过私有素材的新检出里跑，还原步骤见[素材说明](docs/ASSETS.md) |

没有素材就跑公开测试，并写明完整测试没跑。不放宽断言、不拿空文件顶替、不为了通过把测试加进 `tests/private-assets.json`。

新测试放哪：

| 被测代码 | 测试位置 |
| --- | --- |
| `tools/`、`mac/`、`windows/`、`packages/` | `tests/<名字>.test.mjs` |
| `apps/widget/` | `apps/widget/test/<名字>.test.mjs`，替身在同目录的 `harness.mjs` |
| `prototypes/lighthouse/` | 挨着被测的文件，要读真模型的放 `evidence/` |

写测试时：

- 文件头用一段中文说明测什么、用了哪些替身。只用 Node 自带模块。
- 不碰真环境：家目录用临时目录配 `DSH_HOME`、`DESK_FISH_HOME`，不连网，不连 Windows，时间和随机数都要可控。
- 断言验行为，不写恒真的断言，不把实现的输出抄成期望值。
- 任务只是补测试时，不改被测的实现。发现 bug 写进报告。

## 动作和画面

- 改三维模型或做建模的线程，必须用 Opus 5.6，effort 开到 max。
- 给用户看片子以前，自己先逐帧查完穿模：腿和裙子、脚和鞋、手和衣服、头发和身子、身子和家具。「原来就有」不是放过的理由。
- 视觉看实际尺寸的新旧对照。动作看进入、接触、打断、恢复的全过程，除了逐帧，还要按正常速度连着放，看抖不抖，并量每帧花多久。
- 大动作只表示她正在做的任务，待机只用小动作，平时站着。
- 她用的东西要走过去拿、用完放回，不能凭空变出来。
- 桌面和房间是同一个她，长相只做一份。
- 其他已定的规矩和被否过的做法，改之前先查[已定事项](docs/DECISIONS.md)。

## 交活

写清改了哪些文件、各项检查的结果（失败就贴输出）、发现的问题、没覆盖到的情况。模拟、受控重放、真机、已安装版分开说。没验证的不说已验证。

## 维护文档

- 同一件事只在一处写，别处放链接。规则写这里，现状写 STATUS.md，已定的事和否决原因写 DECISIONS.md，没排期的方向写 ROADMAP.md。
- 这份和 STATUS.md 各不超过 150 行，由 `npm run check` 检查。超了先精简。
- **STATUS.md 只由协调者改**，新内容替换旧内容，不在顶部叠加。其他人把建议的那一行写进 PR 说明。用户同意合并一个 PR，就包括随后只改 STATUS.md 的那个小 PR，不用再问。
- 先更新已有的文档。确实要新建时，在下面的地图加一行。
- 归档、合并或删除整份文档，先列清单和理由，等用户同意。旧记录原文放进 `docs/archive/`，不删除。

## 文档地图

| 想知道 | 看哪份 |
| --- | --- |
| 项目介绍、快速开始、署名和许可 | [README.md](README.md) |
| 定过什么、否过什么、为什么 | [DECISIONS](docs/DECISIONS.md) |
| 还没排期的方向 | [ROADMAP](docs/ROADMAP.md) |
| 两台电脑怎么分工、安全边界 | [ARCHITECTURE](docs/ARCHITECTURE.md) |
| 私有素材怎么还原 | [ASSETS](docs/ASSETS.md) |
| 角色长相、动作验收 | [ART_DIRECTION](docs/ART_DIRECTION.md)、[ANIMATION](docs/ANIMATION.md) |
| 挂件怎么跑、怎么打包 | [widget](docs/widget.md)、[真实活动](docs/jiujiu-live-widget.md) |
| 桌面三维的她 | [desktop3d](apps/widget/desktop3d/README.md)，信号对应的动作见[活动](docs/jiujiu-activities.md)、[对话](docs/jiujiu-conversation.md)、[分享](docs/jiujiu-sharing.md) |
| 灯塔画室 | [房间说明](docs/jiujiu-room3d.md)、[样屋源码](prototypes/lighthouse/README.md)、[蓝鲸](prototypes/lighthouse/blue-whale/README.md)、[枕头](prototypes/lighthouse/motion/studio/pillow/build/README.md) |
| 灯塔岛上的菜地：玩法、存档、怎么调 | [garden](docs/garden.md) |
| 头发 | [做头发](prototypes/lighthouse/portrait/hair/build/README.md)、[躺着的头发](prototypes/lighthouse/portrait/hair/lying/build/README.md) |
| 模型的做法和来源 | [头像](docs/blender/portrait/README.md)、[手势](docs/blender/tripo/gestures/README.md)、[手](docs/blender/tripo/hands/README.md)、[道具](docs/blender/tripo/props/README.md)、[站姿](docs/blender/tripo/standing/README.md) |
| 桥的接口、在 Mac 上自测桥 | [bridge-api](docs/bridge-api.md)、[bridge-install](docs/bridge-install.md) |
| Windows 安装、远程、DSH 升级 | [windows-install](docs/windows-install.md)、[windows-ssh](docs/windows-ssh.md)、[dsh-0.2.2](docs/dsh-0.2.2.md) |
| 翻译、画图、备份、动画素材 | [pdf-translate](docs/pdf-translate.md)、[draw](docs/draw.md)、[backup](docs/backup.md)、[clips](docs/clips.md) |
| 以前的进度和计划、社区项目调研 | [docs/archive/](docs/archive/) |
