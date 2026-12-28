# desk-fish

把 DeepSeek Harness 里那条鱼（啾啾，dsh-bili-whale）接到桌面上来：一张脸、两只手。

**接手啾啾项目**请先看[项目记忆](docs/PROJECT_MEMORY.md)，了解桌面陪伴的方向、灯塔样屋各版差异、待验证项和协作约定。参阅[路线图](docs/ROADMAP.md)、[美术方向](docs/ART_DIRECTION.md)、[动作验收](docs/ANIMATION.md)和[已定事项](docs/DECISIONS.md)。

鱼只在 Windows 上跑，Mac 是桌子。整体怎么分工、为什么 Mac 必须经回环转发访问、各部件谁调谁，见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)；阶段目标和验收标准见 [PLAN.md](PLAN.md)，进度见 [STATUS.md](STATUS.md)。

![desk-fish 架构图：Mac 桌子经回环转发和 Tailscale 连到 Windows 鱼缸里的 DSH](docs/img/architecture-dark.png)

## 三维版与素材

- [桌边预览](apps/widget/desktop3d/README.md)、[房间](docs/jiujiu-room3d.md)和[灯塔样屋](prototypes/lighthouse/README.md)分别说明运行方式和验证范围。挂件的房间就是灯塔样屋，它也能在本地单独构建成一页网页。
- 角色原型「溟月」出自 @上善无形，女仆鲸鱼娘设计出自 @ZipZipPipe。基于 [dsh-pet](https://github.com/PC2005-cloud/dsh-pet#许可) 的角色衍生美术，包括啾啾的三维模型及其渲染，沿用 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) 署名、非商业性使用和相同方式共享的约定。详见[站姿模型与调整记录](docs/blender/tripo/standing/README.md#素材与署名)、[道具来源](docs/blender/tripo/props/README.md)和 [Three.js 的 MIT 许可](apps/widget/spike3d/vendor/LICENSE-three.txt)。
- 啾啾手指弯曲的比例参考 [handy-work](https://www.npmjs.com/package/handy-work)（MIT，Ada Rose Cannon）。手的做法、出处和调手势的页面见[啾啾的手](docs/blender/tripo/hands/README.md)。
- 桌面上长发和裙摆的晃动，灯塔画室里长发的摆动，还有两边的刘海，都用 [three-vrm](https://github.com/pixiv/three-vrm) 的弹簧骨（[MIT 许可](apps/widget/spike3d/vendor/LICENSE-three-vrm.txt)）。
- 灯塔画室里磨平锯齿用 Three.js 自带的 SMAA，原作是 [iryoku/smaa](https://github.com/iryoku/smaa)（[MIT 许可](apps/widget/spike3d/vendor/LICENSE-smaa.txt)）。
- 灯塔画室里被子怎么拉、怎么落，是拿 Matthias Müller 的 [Ten Minute Physics](https://github.com/matthias-research/pages/tree/master/tenMinutePhysics) 布料解法事先算好的（[MIT 许可](prototypes/lighthouse/motion/studio/quilt/build/LICENSE)），[怎么重算](docs/jiujiu-room3d.md#改动作和陈设)。飘窗、床沿和画凳的垫子坐下去怎么塌、怎么弹，用的是同一套课里的高度场水面；她坐下时裙子怎么搭在腿上，用的是同一套课里的布。
- 她在灯塔画室里躺下、睡着、起床时头发怎么弯，也是事先算好的，细杆的拉伸和弯扭两条约束移植自 [PositionBasedDynamics](https://github.com/InteractiveComputerGraphics/PositionBasedDynamics)（[MIT 许可](prototypes/lighthouse/portrait/hair/lying/build/LICENSE)），[怎么重算](prototypes/lighthouse/portrait/hair/lying/build/README.md)。
- 她在灯塔画室里睡着翻身时，胯、胸、头转动的先后和快慢量自卡内基梅隆大学的动作捕捉库（The data used in this project was obtained from [mocap.cs.cmu.edu](http://mocap.cs.cmu.edu/). The database was created with funding from NSF EIA-0196217.），BVH 文件由 Bruce Hahne 转换。
- 她身边的漫画符号里，星星、爱心、问号、音符和灯泡的外形来自 [Fluent Emoji](https://github.com/microsoft/fluentui-emoji)（[MIT](apps/widget/desktop3d/LICENSE-fluent-emoji.txt)，Microsoft），颜色和描边照经典原画重新上过。
- 她在桌面上怎么站、伸懒腰、打哈欠，在灯塔画室里看明信片、拉灯绳、按灯，这些动作是真人演的，取自微软 [Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) 的动作捕捉（[MIT](apps/widget/desktop3d/LICENSE-rocketbox.txt)），换算到她的身材上，有改动。垂手量自 TK256 的 [VRM Viewer](https://github.com/tk256ailab/vrm-viewer)（[MIT](apps/widget/desktop3d/LICENSE-vrm-viewer.txt)），叠手量自 not-elm 的 [Desktop Homunculus](https://github.com/not-elm/desktop_homunculus)（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)）。
- 她在桌面上和灯塔画室里的表情、眼神也用了现成的做法：表情的配方和节奏取自 [TalkingHead](https://github.com/met4citizen/TalkingHead)（[MIT](apps/widget/desktop3d/LICENSE-talkinghead.txt)），眼珠隔多久跳一下取自 [AIRI](https://github.com/moeru-ai/airi)（[MIT](apps/widget/desktop3d/LICENSE-airi.txt)），转头怎么起步和收住取自 [pixi-live2d-display](https://github.com/guansss/pixi-live2d-display)（[MIT](apps/widget/desktop3d/LICENSE-pixi-live2d-display.txt)）。
- 公开仓保留代码和资源清单，三维运行素材另存于私有仓 `desk-fish-assets`。原始下载仅保留在本地。请先看[素材还原与公开验证](docs/ASSETS.md)。

## 现状（2026-11-04）

| 东西 | 放哪 | 作用 | 文档 |
|---|---|---|---|
| `windows/dsh-remote-url/` | Windows 的 DSH 插件 | 启动时把带 token 的网页登录地址写到 `~/.dsh/web-url.txt` | 源码头部注释、`cordis.patch.yml` |
| `mac/dsh-tunnel.py` + `mac/launchd/` | Mac，launchd 常驻 | 把 Mac 的 `127.0.0.1:57544` 转到 Windows 的 DSH（经 Tailscale） | [ARCHITECTURE.md 第 3 节](docs/ARCHITECTURE.md#3-为什么必须回环转发) |
| `mac/dsh-restart.mjs` | Mac，需要时跑 | 远程重启 Windows 上的 DSH：等她空下来，正常退出再在 Windows 桌面上打开（经桥的 `/desk-fish/restart`） | [bridge-api.md「远程重启」](docs/bridge-api.md#远程重启desk-fishrestart) |
| `windows/install.mjs` | Windows，仓库根目录跑一次 | 一条命令装好桥插件、claude-task、persona 片段 | [windows-install.md](docs/windows-install.md) |
| `tools/claude-task.mjs` | Windows（鱼的手） | 主人私信 / 评论区 @ / 挂件说"帮我研究、部署 X 项目"，鱼交给 Claude Code 在后台调研（要部署的会读代码），主人回"装"再装 skill 或把 app 部署到 Windows 上、跑起来；做完由桥通知她 | [windows-install.md](docs/windows-install.md) |
| `tools/draw.mjs` | Windows（鱼的手） | 鱼要配图时调生图模型画她自己（Gemini 参考图模式，或任何 OpenAI 兼容接口），不再用代码拼椭圆；key 在 `~/.desk-fish/image-api.env` 或 `draw.json` | [draw.md](docs/draw.md) |
| `tools/taste.mjs` | Windows（鱼的手） | 她自己调口味：只改 bili-whale 配置里的 `preferences.like`（本项目唯一会写鱼配置的地方），`show` 标出哪 6 个在当搜索词；24 小时最多改 3 处、必须写理由，有备份、有日志、能撤回 | [persona-taste.md](docs/persona-taste.md)、[ARCHITECTURE.md 第 6 节](docs/ARCHITECTURE.md#6-安全边界) |
| `tools/recall.mjs` | Windows（鱼的手） | 翻旧账：在聊天原文、两本日记、小本本里按原话找（几个词同时出现、不分全半角），带文件、行号、日期标题，再按行号读前后文；只读 | [persona-recall.md](docs/persona-recall.md) |
| `tools/backup.mjs` | Windows（每天的计划任务，或手动） | 她的人生能打包带走：把 `~/.bili-ai`、`~/.dsh`、`~/.desk-fish` 里的记忆（含和她的整段对话、长期记忆、当时的 bili-whale 插件）按白名单打成一个 zip（钥匙文件不带、配置脱敏），能列、能校验、能恢复（只写不存在的，不覆盖）、能 Taildrop 到 Mac；只读来源 | [backup.md](docs/backup.md) |
| `docs/persona-claude-task.md` 等 | 追加到 `~/.bili-ai/persona.md` | 教鱼什么时候、怎么用 claude-task / 挂件 / draw | [persona-claude-task.md](docs/persona-claude-task.md)、[persona-draw.md](docs/persona-draw.md) |
| `tests/` | 云端 CI 和本机 | `claude-task.mjs` 的 node:test 用例，带一个假的 claude | 本文"测试"一节 |

鱼只在 Windows 上跑。Mac 上的 `~/.dsh`、`~/.bili-ai` 是旧副本，不要让 Mac 的鱼醒来。

## 网络

- Tailscale：Mac `100.80.26.89`，Windows `lushan-laptop` `100.79.219.19`
- Windows DSH 端口固定 `57544`（`profiles/desktop/cordis.patch.yml` 的 `webserver` 条目），`tailscale serve --tcp=57544`
- Mac 浏览器打开 `http://127.0.0.1:57544` 即 Windows 的 DSH；cookie 30 天，token 每次 DSH 重启会变
- Mac 侧一律用 `127.0.0.1:57544`，不要直连 Tailscale 地址——DSH 的 cookie 绑定 Host、信任栅栏只放行回环，原因见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#3-为什么必须回环转发)

## claude-task

```
node claude-task.mjs research "<主人的话>" [--from 字幕文件] [--bg]   只读调研，生成方案，打印给主人的摘要；--bg 后台跑，做完写通知
node claude-task.mjs apply [id] [--only 1,3] [--go]                   默认演练；--go 才真装：skill 进 ~/.claude/skills，app 在后台部署
node claude-task.mjs apps | start <名字> | stop <名字>                   部署好的项目：列出 / 启动 / 停掉
node claude-task.mjs list | show <id> | drop <id> | doctor [--ping]
```

方案文件在 `~/.desk-fish/plans/`，部署的项目在 `~/.desk-fish/apps/<方案号>/<名字>/`，后台做完的通知在 `~/.desk-fish/notices/`（桥投给鱼），日志在 `~/.desk-fish/claude-task.log` 和 `jobs/`。
调研分两步：先只用网络工具找仓库、判断类型；推荐的 app 再 clone 下来，让 Claude Code 只读地看代码，写出在这台电脑上怎么部署。
`apply --go`：skill 类 clone 进 `~/.claude/skills/`（多 skill 仓库会拆成独立目录）；app 类让 Claude Code 在项目目录里照方案部署、验收，常驻服务由 claude-task 在后台启动、连端口确认。mcp / plugin 类只打印手动命令，不自动执行。
Windows 上要一个登录令牌（`claude setup-token` → `~/.desk-fish/claude.env`），见 [windows-install.md](docs/windows-install.md)。

## 测试

使用 Node.js 22 以上和 Git。公开检出可运行以下检查，分工见[素材说明](docs/ASSETS.md)。

```sh
node tools/assets.mjs check
npm run check
npm run test:public
```

在新检出副本中恢复私有素材后运行 `npm test`，覆盖根目录和挂件测试。缺少模型时全套测试会失败，公开子集不能替代整体验收。

用例用 `CLAUDE_BIN` 指向 `tests/fixtures/fake-claude.mjs`（假的 claude，不联网不花钱），`DESK_FISH_HOME` / `CLAUDE_SKILLS_DIR` 指到临时目录，真 clone 的用例靠 git 的 `url.insteadOf` 改写到本地 bare 仓库，离线也能跑。
CI（`.github/workflows/ci.yml`）在每个 PR 和 main 的 push 上跑：`node --check` 所有 JS、`py_compile` Mac 脚本、核对素材清单、再跑 `npm run test:public`。

## 文档

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)：鱼缸 / 桌子分工、回环转发的理由、调用关系、磁盘上的文件、安全边界
- [docs/windows-install.md](docs/windows-install.md)：Windows 侧一条命令装好桥插件、claude-task、persona；重启 DSH、bridge.key 带到 Mac、验证、更新/卸载
- [docs/windows-install-claude-task.md](docs/windows-install-claude-task.md)：claude-task 的手动安装步骤（已并入上面那份）
- [docs/persona-claude-task.md](docs/persona-claude-task.md)、[docs/persona-chat-widget.md](docs/persona-chat-widget.md)、[docs/persona-draw.md](docs/persona-draw.md)：追加进鱼 persona 的片段
- [docs/draw.md](docs/draw.md)：画图工具 `tools/draw.mjs` 的配置（接口、key、形象描述）和用法
- [docs/backup.md](docs/backup.md)：备份工具 `tools/backup.mjs`：带什么不带什么、Windows 上怎么跑和定时、怎么 Taildrop 到 Mac、怎么恢复
- [PLAN.md](PLAN.md)：架构决定、阶段与验收、约定
- [STATUS.md](STATUS.md)：进度报告
- 随各自 PR 到来：`docs/bridge-api.md`（桥插件）、`docs/widget.md`（挂件）、`docs/pdf-translate.md`（翻译模块）

## 进行中（阶段 1，各自分支并行）

- `feat/widget`：Mac 桌面挂件（脸），`apps/widget`
- `feat/pdf`：PDF 翻译模块，`packages/pdf-translate`，调 BabelDOC
- `feat/bridge`：从 Mac 往鱼的会话投话、读鱼状态的桥插件，`windows/dsh-desk-fish-bridge`
