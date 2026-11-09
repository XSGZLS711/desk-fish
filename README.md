# desk-fish

把 DeepSeek Harness 里那条鱼（啾啾，dsh-bili-whale）接到桌面上来：一张脸、两只手。

鱼只在 Windows 上跑，Mac 是桌子。整体怎么分工、为什么 Mac 必须经回环转发访问、各部件谁调谁，见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)；阶段目标和验收标准见 [PLAN.md](PLAN.md)，进度见 [STATUS.md](STATUS.md)。

## 现状（2026-11-04）

| 东西 | 放哪 | 作用 | 文档 |
|---|---|---|---|
| `windows/dsh-remote-url/` | Windows 的 DSH 插件 | 启动时把带 token 的网页登录地址写到 `~/.dsh/web-url.txt` | 源码头部注释、`cordis.patch.yml` |
| `mac/dsh-tunnel.py` + `mac/launchd/` | Mac，launchd 常驻 | 把 Mac 的 `127.0.0.1:57544` 转到 Windows 的 DSH（经 Tailscale） | [ARCHITECTURE.md 第 3 节](docs/ARCHITECTURE.md#3-为什么必须回环转发) |
| `mac/dsh-restart.mjs` | Mac，需要时跑 | 远程重启 Windows 上的 DSH：等她空下来，正常退出再在 Windows 桌面上打开（经桥的 `/desk-fish/restart`） | [bridge-api.md「远程重启」](docs/bridge-api.md#远程重启desk-fishrestart) |
| 桥的手机页 `/desk-fish/phone` + `mac/phone-link.mjs` | 桥插件里（Windows），链接命令在 Mac 上跑一次 | 不在电脑前时，手机在 Tailscale 里打开就能看她在干嘛、给她说一句（她的图、一句话、作息、养成、最近来回、发话）；`phone-link.mjs` 打印带 key 的链接传到手机；本地预览 `node windows/dsh-desk-fish-bridge/scripts/phone-dev.mjs` | [phone.md](docs/phone.md)、[bridge-api.md「/desk-fish/phone」](docs/bridge-api.md#desk-fishphone-及静态文件) |
| `windows/install.mjs` | Windows，仓库根目录跑一次 | 一条命令装好桥插件、claude-task、persona 片段 | [windows-install.md](docs/windows-install.md) |
| `tools/claude-task.mjs` | Windows（鱼的手） | 主人私信 / 评论区 @ / 挂件说"帮我研究、部署 X 项目"，鱼交给 Claude Code 在后台调研（要部署的会读代码），主人回"装"再装 skill 或把 app 部署到 Windows 上、跑起来；做完由桥通知她 | [windows-install.md](docs/windows-install.md) |
| `tools/draw.mjs` | Windows（鱼的手） | 鱼要配图时调生图模型画她自己（Gemini 参考图模式，或任何 OpenAI 兼容接口），不再用代码拼椭圆；key 在 `~/.desk-fish/image-api.env` 或 `draw.json` | [draw.md](docs/draw.md) |
| `tools/taste.mjs` | Windows（鱼的手） | 她自己调口味：只改 bili-whale 配置里的 `preferences.like`（本项目唯一会写鱼配置的地方），`show` 标出哪 6 个在当搜索词；24 小时最多改 3 处、必须写理由，有备份、有日志、能撤回 | [persona-taste.md](docs/persona-taste.md)、[ARCHITECTURE.md 第 6 节](docs/ARCHITECTURE.md#6-安全边界) |
| `tools/recall.mjs` | Windows（鱼的手） | 翻旧账：在聊天原文、两本日记、小本本里按原话找（几个词同时出现、不分全半角），带文件、行号、日期标题，再按行号读前后文；只读 | [persona-recall.md](docs/persona-recall.md) |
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

零依赖，不用 `npm install`，Node 22 以上：

```bash
npm test
```

等价于 `node --test "tests/**/*.test.mjs"`（Node 22 的 `--test` 只收 glob，不收目录）。
用例用 `CLAUDE_BIN` 指向 `tests/fixtures/fake-claude.mjs`（假的 claude，不联网不花钱），`DESK_FISH_HOME` / `CLAUDE_SKILLS_DIR` 指到临时目录，真 clone 的用例靠 git 的 `url.insteadOf` 改写到本地 bare 仓库，离线也能跑。
CI（`.github/workflows/ci.yml`）在每个 PR 和 main 的 push 上跑：`node --check` 所有 JS、`py_compile` Mac 脚本、再跑这套测试。

## 文档

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)：鱼缸 / 桌子分工、回环转发的理由、调用关系、磁盘上的文件、安全边界
- [docs/windows-install.md](docs/windows-install.md)：Windows 侧一条命令装好桥插件、claude-task、persona；重启 DSH、bridge.key 带到 Mac、验证、更新/卸载
- [docs/windows-install-claude-task.md](docs/windows-install-claude-task.md)：claude-task 的手动安装步骤（已并入上面那份）
- [docs/persona-claude-task.md](docs/persona-claude-task.md)、[docs/persona-chat-widget.md](docs/persona-chat-widget.md)、[docs/persona-draw.md](docs/persona-draw.md)：追加进鱼 persona 的片段
- [docs/draw.md](docs/draw.md)：画图工具 `tools/draw.mjs` 的配置（接口、key、形象描述）和用法
- [docs/phone.md](docs/phone.md)：手机页——手机装 Tailscale、Mac 上 `node mac/phone-link.mjs` 拿链接、加到主屏幕、安全说明、本地预览脚本
- [PLAN.md](PLAN.md)：架构决定、阶段与验收、约定
- [STATUS.md](STATUS.md)：进度报告
- 随各自 PR 到来：`docs/bridge-api.md`（桥插件）、`docs/widget.md`（挂件）、`docs/pdf-translate.md`（翻译模块）

## 进行中（阶段 1，各自分支并行）

- `feat/widget`：Mac 桌面挂件（脸），`apps/widget`
- `feat/pdf`：PDF 翻译模块，`packages/pdf-translate`，调 BabelDOC
- `feat/bridge`：从 Mac 往鱼的会话投话、读鱼状态的桥插件，`windows/dsh-desk-fish-bridge`
