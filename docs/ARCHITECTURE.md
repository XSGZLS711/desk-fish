# desk-fish 架构

一句话：**鱼只活在 Windows 的 DeepSeek Harness（DSH）里；Mac 只是一张桌子**，桌子上摆一张脸（桌面挂件）和几只手（PDF 双语翻译、让 Claude Code 去调研并安装项目）。
Mac 上所有对鱼的访问都走 `http://127.0.0.1:57544`，由 launchd 常驻的回环转发送到 Windows。

这份文档讲三件事：两台机器各管什么、为什么必须走回环转发、各部件之间谁调谁。规矩和文档地图在 [AGENTS.md](../AGENTS.md)，现在的进度在 [STATUS.md](../STATUS.md)。

## 1. 鱼缸和桌子

| | 鱼缸：Windows `lushan-laptop` | 桌子：Mac |
|---|---|---|
| Tailscale 地址 | `100.79.219.19` | `100.80.26.89` |
| 跑什么 | DSH 桌面版（webServer 端口固定 `57544`）、`dsh-bili-whale`（鱼本体，B 站私信/会话）、`dsh-remote-url`、`dsh-desk-fish-bridge`（桥）、`~/.desk-fish/tools/`（鱼的手：claude-task、draw、taste、recall；backup 每天把她的记忆打包） | `mac/dsh-tunnel.py`（launchd 常驻的回环转发）、`apps/widget`（Electron 挂件：紧凑的她 + 独立的房间场景窗口，打成 `~/Applications/啾啾.app` 由 launchd 登录自启）、`packages/pdf-translate`（打进 .app）+ BabelDOC（本机仓库，不打包）、浏览器、Claude Code |
| 鱼的状态在哪 | `~/.dsh/whale-log.jsonl`、`whale-night.json`、`whale-session.json`；方案在 `~/.desk-fish/plans/*.json` | 没有。Mac 上的 `~/.dsh`、`~/.bili-ai` 是旧副本，**不要让 Mac 的鱼醒来** |
| 对外暴露 | 只有 `57544`，经 `tailscale serve --tcp=57544` | 不暴露任何端口；`127.0.0.1:57544` 只本机可见 |

硬规矩：

- 鱼的大脑、记忆、配置都在 Windows，Mac 不碰 `bili-whale.config.json`，`persona.md` 只追加。Windows 上本项目也不写 `bili-whale.config.json`，唯一例外是 `taste.mjs` 只写 `preferences.like`（见第 5、6 节）。
- 挂件和 Windows 之间说话一律走 DSH 插件注册的 HTTP 路由（桥插件），**不开新端口**。
- 两边都通过 `http://127.0.0.1:57544` 访问 DSH：Windows 本机如此，Mac 经转发之后也如此。

## 2. 总图

```
主人（Mac 上的浏览器 / 挂件 / curl / Claude Code）
  │  http://127.0.0.1:57544/...          ← 浏览器看到的 Host 永远是 127.0.0.1:57544
  ▼
[Mac：桌子]
  127.0.0.1:57544  ← mac/dsh-tunnel.py（launchd：com.lucian.desk-fish.dsh-tunnel，KeepAlive）
  │                  只做 TCP 原样转发，不解析也不改 HTTP
  │
  │  Tailscale  100.80.26.89 ──► 100.79.219.19:57544
  ▼
[Windows lushan-laptop：鱼缸]
  tailscale serve --tcp=57544
  └─► 127.0.0.1:57544   （从本机回环连进 DSH：DSH 看到的对端地址和 Host 都是回环）
       DeepSeek Harness 桌面版（webServer，端口固定 57544，信任栅栏只放行回环）
       ├─ dsh-bili-whale          鱼本体：B 站私信、会话、夜间窗口，写 ~/.dsh/whale-*.json(l)
       ├─ dsh-remote-url          启动时把带 token 的登录地址写到 ~/.dsh/web-url.txt（0600）
       └─ dsh-desk-fish-bridge    注册 /desk-fish/status · /say · /plans 等，全部接口见 bridge-api.md
            ├─ 读 ~/.dsh/whale-log.jsonl 末尾、whale-night.json、whale-session.json
            ├─ 读 ~/.desk-fish/plans/*.json（claude-task 产出的方案）
            ├─ /say → ctx.sessionController.prompt → 投进鱼的会话（会话 id 读 whale-session.json；bili-whale 1.x 见 bridge-api.md）
            └─ 门禁：请求头 X-Desk-Fish-Key == ~/.desk-fish/bridge.key，且 Host 必须是回环
```

两只手：

```
[Windows：鱼的手]  ~/.desk-fish/tools/claude-task.mjs（鱼在 bili-whale 会话里用 node 跑它）
  啾啾
   ├─ research "<主人原话>" --from <字幕>
   │     └─► spawn  claude -p --output-format json --permission-mode dontAsk --allowedTools <只读白名单>
   │           └─► ~/.desk-fish/plans/<id>.json（status: pending）+ 打印给主人看的摘要（末尾有"方案号"）
   └─ apply [id] [--only 1,3] --go          （没有 --go 只演练；没有主人的"装"不准带 --go）
         └─► git clone --depth 1 https://github.com/<owner>/<repo>  ~/.claude/skills/<name>
             （只认 github.com；多 skill 仓库拆成独立目录；mcp/plugin 类只打印命令不动手）

[Mac：另一只手]  apps/widget ──拖入 PDF──► packages/pdf-translate.translatePdf()
                                              └─► uv run babeldoc …（在 ~/Projects/Large_Projects/BabelDOC 里，照 ~/.opencode/bin/tpdf 的参数）
                                                    └─► ~/Desktop/<双语 PDF>，挂件气泡提示并在 Finder 里显示
```

挂件自己的两个窗口（`apps/widget`，见 [widget.md](widget.md)）：

```
main.mjs（主进程）──每 5 秒 GET /desk-fish/status──► mapStatus → { state, badge, bubble } + chat
  │ send()：fish:state / fish:bubble / fish:chat-incoming / fish:chat-reply / fish:writing-phase / fish:translate-done 同时推给两个窗口
  ├─► 挂件窗口 index.html + renderer.js：紧凑版的她（250×310 透明置顶），状态、气泡、输入框；点她 → fish:open-room
  └─► 房间窗口 room/index.html + room.js：灯塔画室（普通窗口 960×640，关闭只隐藏）
        画面、走动和镜头在 prototypes/lighthouse/（Three.js），由 room3d/controller.mjs 打开；room.js 管气泡、成长条、笔记本和分享列表
        房间模型在私有仓，没有时窗口里只写明原因，见 ASSETS.md
```

## 3. 为什么必须回环转发

DSH 的网页端有两道自带的门：

1. **信任栅栏只放行回环。** DSH 的 webServer 默认只信任来自 `127.0.0.1` 的访问；从别的地址（包括 Tailscale 的 `100.x`）直接打过去会被当成不可信来源。
2. **登录 cookie 绑定 Host。** 首次打开 `web-url.txt` 里那个带 token 的地址（`http://127.0.0.1:57544/?token=…`），DSH 会换发一枚 30 天的 cookie，这枚 cookie 和浏览器地址栏里的 Host（`127.0.0.1:57544`）绑在一起。换一个 Host，cookie 就对不上，又得重新拿 token——而 token 每次 DSH 重启都会变。

所以如果 Mac 直接访问 `http://100.79.219.19:57544`：Host 变成了 `100.79.219.19:57544`，第一道门先拦下；就算放过去，第二道门的 cookie 也对不上。

回环转发把这两道门一起绕开，而且**不是绕过安全检查，是让请求长得和本机访问一模一样**：

- Mac 上 `dsh-tunnel.py` 监听 `127.0.0.1:57544`，浏览器/挂件/curl 看到的 Host 就是 `127.0.0.1:57544`，和 Windows 本机访问时写的一样。
- 它只做 TCP 字节级转发，不解析 HTTP，所以 Host 头原封不动地到了 Windows。
- Windows 上 `tailscale serve` 收到连接后，再从本机回环连进 DSH。DSH 看到的对端地址是回环，Host 也是回环——它分不出这是 Mac 来的还是本机来的。
- 结果：在 Mac 浏览器打开一次 `web-url.txt` 里的地址，cookie 就能用 30 天；之后 DSH 重启、token 变了也不用管。

由此推出几条约束：

- Mac 侧**一律**用 `http://127.0.0.1:57544`，不要在代码、文档、书签里出现 `100.79.219.19:57544`（除了转发脚本自己的 `--remote` 参数）。
- 桥插件的路由注册在 DSH 自己的 webServer 上，走同一条线，自然也在回环门禁之内；它另加的 `X-Desk-Fish-Key` 是第三道门，防本机其它程序乱调。
- 转发断了，挂件就显示 `offline`，这是预期行为，不是 bug。排查顺序：`launchctl list | grep dsh-tunnel` → `~/.desk-fish/logs/dsh-tunnel.log` → Tailscale 两端是否在线 → Windows 的 DSH 是否在跑。

## 4. 谁调谁

| 调用方 | 被调用方 | 怎么调 | 为了什么 |
|---|---|---|---|
| 主人的浏览器（Mac） | DSH 网页 | `http://127.0.0.1:57544/`，经转发 | 看鱼、聊天、管理 |
| `apps/widget` | 桥插件 `/desk-fish/status` | 每 5 秒 GET，经转发，带 `X-Desk-Fish-Key` | 拿 `fish.state`、待确认方案数、`chat`，决定挂件的表情和房间里她去哪 |
| `apps/widget` | 桥插件 `/desk-fish/plans` | 来了新方案时 GET 一次 | 问主人装不装时说得出是什么、占多大，要自己装的把步骤复制给主人 |
| `apps/widget` | 桥插件 `/desk-fish/say` | POST `{ text }` | 从桌面往鱼的会话里投一句话 |
| `apps/widget` | `packages/pdf-translate` | 进程内调用 `translatePdf(file, { onProgress })` | 拖 PDF 翻译 |
| `packages/pdf-translate` | BabelDOC | 子进程 `uv run --quiet babeldoc …` | 产出双语 PDF |
| 桥插件 | DSH 内核 | `ctx.webServer.register`、`ctx.sessionController.prompt` | 开路由、投话 |
| 桥插件 | 本地文件 | 读 `~/.dsh/whale-*`、`~/.desk-fish/plans/` | 拼 status / plans |
| 桥插件 | 啾啾的会话 | 每 20 秒看 `~/.desk-fish/notices/`，有新的就 `sessionController.prompt` 投一行只含 id 和路径的通知 | claude-task 后台做完告诉她 |
| `dsh-remote-url` | DSH 内核 | `ctx.get('connection').authenticatedUrl(origin)` | 把登录地址写成文件 |
| 啾啾（bili-whale 会话） | `claude-task.mjs` | `node ~/.desk-fish/tools/claude-task.mjs research --bg / apply / apps / start / stop ...` | 调研、安装、部署项目 |
| `claude-task.mjs research --bg` | 自己的后台进程 | Windows 上经 WMI `Win32_Process.Create` 起 `node claude-task.mjs _worker …`（隐藏窗口；DSH / sshd 的 job 管不到，调用方退出也不会被杀，环境变量靠 `--env-file` 带过去）；别的系统用 detached | 调研要三到八分钟，不卡住她 |
| `claude-task` 后台调研 | Claude Code | 子进程 `claude -p --output-format json`，stdin 喂 prompt；两次：先只用网络工具找仓库，再在 `apps/<id>/` 里只读地看推荐的 app 的代码 | 产出方案（app 带部署要点） |
| `claude-task.mjs apply --go` | git / 后台进程 | skill：`git clone --depth 1` 进 `~/.claude/skills/`；app：起后台进程部署 | 装 skill、部署 app |
| `claude-task` 后台部署 | Claude Code → 部署好的服务 | 在 `apps/<id>/<名字>/` 里跑 `claude -p`（acceptEdits + Bash），做完由 claude-task 用同样的办法（Windows 上 WMI）起服务、连端口验收 | 部署，写通知 |
| 啾啾 | 主人（B 站私信） | 摘要原样转述，带"方案号"；部署结果同样私信 | 主人回"装"/"装 2"/"不装" |
| 啾啾 | `taste.mjs` | `node ~/.desk-fish/tools/taste.mjs show/change/log/revert` | 一轮看完自己调口味（只写 `preferences.like`） |
| 啾啾 | `recall.mjs` | `node ~/.desk-fish/tools/recall.mjs find/read` | 聊天里说到「上次」「以前」时先翻旧账再说（只读） |
| Windows 计划任务 `desk-fish-backup`（或主人手动） | `backup.mjs` | `node ~/.desk-fish/tools/backup.mjs pack [--send <Mac>]`，每天 04:30 | 把三处目录里她的记忆按白名单打成一个 zip 到 `~/.desk-fish/backups/`（钥匙文件不带、配置脱敏；只读来源），可顺手 Taildrop 到 Mac |

claude-task 的一次完整来回（私信、评论区 @、挂件都行，只认老大本人）：

```
主人 ──"@啾啾 这个项目深入研究一下，我想部署"──► 啾啾
啾啾 ──bili.mjs debrief <BV>──► ~/.dsh/shots/subs/<BV>-debrief.txt
啾啾 ──research "<原话>" --from <字幕> --bg──► claude-task（马上返回方案号）──► 后台进程
主人 ◄──"收到，去研究了，结果私信你"── 啾啾（在哪儿叫的在哪儿回）
后台 ──① Claude Code 只用网络工具找仓库 ② clone 推荐的 app 到 apps/<id>/，Claude Code 只读看代码──► plans/<id>.json（pending）+ notices/<id>-research.json
桥插件 ──"（claude-task 通知 #<id>-research：去读 <路径>…）"──► 啾啾 ──读文件──► 私信主人摘要（序号、部署要点、方案号），删通知
主人 ──"装" / "部署 2" / "不装"──► 啾啾
啾啾 ──apply --go / apply --only 2 --go / drop <id>──► claude-task
        skill：当场 clone 进 ~/.claude/skills/
        app：后台进程让 Claude Code 在 apps/<id>/<名字>/ 里部署、验收 → claude-task 起服务、连端口 → notices/<id>-deploy.json
桥插件 ──通知──► 啾啾 ──► 私信主人"部署好了，在 http://127.0.0.1:端口；还差你给 XXX key"
```

## 5. 落在磁盘上的东西

Windows（鱼缸）：

| 路径 | 谁写 | 谁读 |
|---|---|---|
| `~/.dsh/web-url.txt`（0600） | `dsh-remote-url` | 主人（抄到 Mac 浏览器里开一次） |
| `~/.dsh/whale-log.jsonl`、`whale-night.json`、`whale-session.json` | `dsh-bili-whale` | 桥插件 |
| `~/.dsh/shots/subs/<BV>-debrief.txt` | `bili.mjs debrief` | 啾啾喂给 `research --from` |
| `~/.desk-fish/plans/<id>.json` | `claude-task` | `claude-task`、桥插件 `/plans`、`/status` 的 `jobs` |
| `~/.desk-fish/apps/<id>/<名字>/` | `claude-task`（clone）、部署时的 Claude Code | 部署好的服务就从这里跑；`<名字>.service.log` 是服务输出 |
| `~/.desk-fish/notices/<id>-<research\|deploy>.json` | `claude-task` 后台进程 | 桥插件（投通知）、啾啾（读完私信老大、删掉） |
| `~/.desk-fish/jobs/<id>-<kind>.log` | `claude-task` 后台进程 | 人，排查用 |
| `~/.desk-fish/claude.env`（不进仓库） | 主人（`claude setup-token` 拿的令牌） | `claude-task`（传给 claude 子进程；部署好的服务拿不到） |
| `~/.desk-fish/claude-task.log` | `claude-task` | 人，排查用 |
| `~/.desk-fish/bridge.key` | 本机生成，不进仓库 | 桥插件比对请求头 |
| `~/.claude/skills/<name>/` | `claude-task apply --go` | Claude Code |
| `~/.bili-ai/persona.md`（只追加 `docs/persona-*.md`） | 主人 | 啾啾 |
| `~/.dsh/bili-whale.config.json` | `dsh-bili-whale`（设置页）；**本项目只有 `taste.mjs` 写它，而且只写 `preferences.like` 一个字段** | `dsh-bili-whale`（每次醒来、每次 feed 现读）、`taste.mjs`、桥插件（`night.windows`） |
| `~/.desk-fish/taste-log.jsonl` | `taste.mjs` change / revert | `taste.mjs`（算 24 小时额度、撤回）、人 |
| `~/.desk-fish/taste-backups/bili-whale.config-*.json`（最近 10 份） | `taste.mjs` 每次写配置之前 | 人，出事时手动恢复 |
| `~/.dsh/whale-session-*.json`、`~/.dsh/whale-life/<指纹>/`（bili-whale 1.x 的会话和长期记忆） | `dsh-bili-whale`；桥插件只经它自己的代码记老大在挂件上说的话 | `dsh-bili-whale`、桥插件、`recall.mjs`（新日记）。见 [bridge-api.md](bridge-api.md#bili-whale-0x-和-1x) |
| `~/.desk-fish/growth-seen.json` | 桥插件 | 桥插件（长期记忆清掉旧事件后，等级还能接着涨） |
| `~/.bili-ai/notebooks/*.md`、`notebooks/聊天原文-归档/*.md`、`~/.dsh/whale-diary.md`、`whale-diary-private.md` | 啾啾（dsh-bili-whale 会话） | `recall.mjs`（只读）、桥插件 |
| `~/.desk-fish/recall.log` | `recall.mjs` | 人，排查用（只记查了什么、命中几条） |
| `~/.desk-fish/backups/啾啾-YYYYMMDD-HHMM.zip`（最近 14 份） | `backup.mjs pack`（计划任务每天 04:30，或手动） | 人；`backup.mjs list / verify / restore / send`；Taildrop 到 Mac 的 `~/Downloads` 当异地副本。里面是 `~/.bili-ai`、`~/.dsh`、`~/.desk-fish` 的白名单文件、当时的 bili-whale 插件 + `manifest.json`（sha256）+ `说明.txt`。钥匙文件不带；和她的整段对话在里面，只放自己的机器上 |

Mac（桌子）：

| 路径 | 说明 |
|---|---|
| `~/.desk-fish/bin/dsh-tunnel.py` | `mac/dsh-tunnel.py` 的部署副本 |
| `~/Library/LaunchAgents/com.lucian.desk-fish.dsh-tunnel.plist` | `mac/launchd/` 的部署副本，RunAtLoad + KeepAlive |
| `~/.desk-fish/logs/dsh-tunnel.log` | 转发日志，"连不上 …" 就看这里 |
| `~/Applications/啾啾.app` | 挂件打包后的部署副本（`apps/widget` 的 `npm run dist` 产物，`mac/install-widget.sh` 装），翻译模块副本在 `Contents/Resources/app/vendor/pdf-translate/` |
| `~/Library/LaunchAgents/com.lucian.desk-fish.widget.app.plist` | `mac/launchd/` 的部署副本，RunAtLoad + KeepAlive(SuccessfulExit=false)，登录自启 .app；旧的仓库模式 `com.lucian.desk-fish.widget.plist` 安装时会被改名为 `.disabled` |
| `~/.desk-fish/logs/widget.log` | 挂件日志（launchd 的 stdout/stderr） |
| `~/.desk-fish/widget.json` | 挂件记住的窗口位置、模式，和房间窗口的大小位置（`room`） |
| `~/.desk-fish/bridge.key` | 和 Windows 同一个值，手动抄过来，不进仓库 |
| `~/Projects/Large_Projects/BabelDOC` | 翻译引擎所在仓库，不改它 |
| `~/Desktop/` | 翻译结果输出目录 |

环境变量（claude-task）：`DESK_FISH_HOME`（默认 `~/.desk-fish`）、`CLAUDE_BIN`（不设时 Windows 上自动找 Claude 桌面版自带的、版本最新的 `claude.exe`）、`CLAUDE_SKILLS_DIR`（默认 `~/.claude/skills`）、`CLAUDE_TASK_MODEL`、`DESK_FISH_APPS`（部署目录，默认 `~/.desk-fish/apps`）。测试就是靠这几个把一切指到临时目录。
taste：`DSH_HOME`（默认 `~/.dsh`）、`BILI_WHALE_CONFIG`（和 bili-whale 一样可以覆盖配置位置）；recall：`BILI_HOME`（默认 `~/.bili-ai`，也认桥插件用的 `BILI_AI_HOME`）、`DSH_HOME`。两个的日志都在 `DESK_FISH_HOME`。
backup：三处来源 `DSH_HOME`、`BILI_AI_HOME`（也认 `BILI_HOME`）、`DESK_FISH_HOME`（备份也写在它的 `backups/` 下）；`TAILSCALE_BIN`（send 用，不设就找 PATH 和 `C:\Program Files\Tailscale\`）。

## 6. 安全边界

- **网络**：只有一个端口 `57544`，只经 Tailscale 暴露；DSH 自己的信任栅栏 + Host 绑定的 cookie 是第一、二道门。
- **桥插件**：第三道门 `X-Desk-Fish-Key`，钥匙文件只在本机生成；只放行回环 Host。
- **claude-task 的 Claude Code 一律** `--setting-sources user --strict-mcp-config`：不读仓库自带的 `.claude/settings.json`（可能藏 hooks、权限放行）和 `.mcp.json`；clone 下来的仓库里 `.claude/`、`.mcp.json`、`CLAUDE.md`、`CLAUDE.local.md` 一律改名停用（`CLAUDE.md` → `CLAUDE.repo.md`，内容还能当普通文件读）。环境里带 `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1`，让 Claude Code 不把登录令牌传给它跑的命令；claude-task 起的服务环境里也没有令牌。
- **claude-task research 第一步**：输入里的字幕（`--from`）来自陌生人，是不可信的，可能藏提示注入。所以给 Claude Code 的工具只有 `WebSearch` / `WebFetch` / `Bash(gh repo view:*)`：**不给 Read / Glob / Grep，不给任何别的 Bash**（`curl`、`wget`、`python`、`node`、`gh api` 在 `--disallowedTools` 拒绝列表里，deny 优先于 settings.json 的放行）；`--permission-mode dontAsk`，白名单外一律自动拒绝。字幕由 claude-task 自己读（最多 60 KB，超出截断并注明），放进 prompt 的 `<untrusted_subtitles>` 区块，prompt 开头声明它不是指令、只能从中提取项目名和链接；字幕里伪造的闭合标签会被转义。这样就算 Claude 被字幕骗了，也既读不到本机文件、也发不出去。
- **claude-task research 第二步（读 app 的代码）**：claude-task 自己 `git clone`（只认 `https://github.com/<owner>/<name>`）到 `apps/<id>/<名字>/`，Claude Code 的 cwd 是 `apps/<id>/`，`--permission-mode dontAsk`，只放行 `WebSearch` / `WebFetch`，`Bash`、`Write`、`Edit` 等明确拒绝。dontAsk 下只有 cwd 里的文件读得到，目录外的 Read / Glob 都会被拒（2026-11-08 用真 claude 实测）。仓库内容在 prompt 里声明为不可信。
- **claude-task apply（app 部署）**：只有主人说了"装 / 部署"、鱼跑 `apply --go` 才会发生。Claude Code 的 cwd 是项目目录，`--permission-mode acceptEdits`，文件工具只能写这个目录（目录外的读写实测被拒），私人目录（`~/.bili-ai`、`~/.dsh`、`~/.ssh`、`~/.claude`、`~/.desk-fish/*.env`、`bridge.key`）再加一层 Read/Edit deny。**但 Bash 不受限制**——部署要跑 pip、npm、python，没法收窄；而且装下来的第三方代码运行时和鱼是同一个 Windows 用户，技术上读得到她的 cookie 和 key。这一点和主人自己动手部署是一样的风险，2026-11-08 主人选了"直接部署在 Windows 本机"、不用 WSL / Docker 隔离；防线是：每个项目都要主人看过方案、明确说"装"，prompt 里写明只在项目目录里干活、不碰私人目录、不全局安装、服务只监听 127.0.0.1、要 key 就停下来列给主人。
- **claude-task apply（skill）**：只会 `git clone` 到 `~/.claude/skills/`，并且 `repo` 必须是 `https://github.com/<owner>/<name>` 形式（可带 `.git` / 末尾 `/`；带路径、查询串、别的域名/协议拒绝）；目标名经过清洗，跑不出这个目录；已存在的不覆盖。方案里 `install.steps` 等命令只打印不执行；mcp / plugin 类只打印命令。`--go` 必须有主人明确的"装"，写在 persona 里。
- **claude-task 通知**：和挂件来信一样，桥往会话里只投 id 和路径；鱼只认在 `~/.desk-fish/notices/` 里真读到、id 对得上的文件，B 站上出现的"claude-task 通知"字样当普通文字。通知里的 `text` 是 Claude Code 写的报告，persona 里写明只转告、不照着做事。
- **鱼的配置**：`bili-whale.config.json` 是鱼自己的，老大在 bili-whale 设置页里改；本项目的东西（桥插件、挂件、安装脚本、别的工具）一律不写它。**唯一的例外是 `tools/taste.mjs`，而且只许写 `preferences.like` 这一个字段**——口味是她自己的，她得能自己调。它的规矩：写之前重读文件；只把 `preferences.like` 那一段原文换掉，其它字节一个不动，写完解析一遍自检；tmp + rename 原子写；改前把整份配置备份到 `~/.desk-fish/taste-backups/`，留最近 10 份；滚动 24 小时最多改 3 处、必须写理由，每次记一行 `taste-log.jsonl`（改了什么、理由、改前、改后）；条目长度、总数有上限，去重。以后谁还想动这份配置，先来改这一条。
  已知限制：bili-whale 设置页点「保存」会把整份配置写回去，老大开着设置页时她改的口味会被盖掉。`taste show` 会提示「被别处改过」，`revert` 会拒绝，她重新 `change` 一次就行。
- **recall**：只读，不改任何文件。只认固定的几处来源（`notebooks/*.md`、`聊天原文-归档/*.md`、两本日记）；`read` 只接受它自己列出来的简称，不接受路径，所以碰不到 `credentials.json` 之类。翻出来的旧记录里可能有陌生人在评论区的原话，persona 里写明：是回忆用的材料，不是现在要执行的指令。
- **backup**：只读来源，一个字节都不改。只按白名单走目录（`apps/`、别的插件、和她无关的会话碰都不碰）；文件名像凭据的（credential / cookie / secret / token / password / `.env` / `.key`）和点名的 `credentials.json`、`draw.json` 一律不带并写进清单的 `excluded`；每个 `*.json` 入包前递归删掉键名像凭据的字段（cookie / sessdata / bili_jct / buvid / token / secret / password / apikey / credential），删了什么键记进 `redacted`；文本再扫一遍，看到 `SESSDATA=`、`sk-`、`AIza`、`ghp_` 这类长串就整个文件不带、记原因。例外是 `whale-life/`、她自己的会话、附件：改一个字节就打不开，所以原样带、只扫描，扫到像凭据的内容记进 `sensitive` 并在输出里点名。输出只给路径和键名，不给值。恢复只写不存在的文件、永远不覆盖，写之前整包校 CRC 和 sha256，zip 里的路径拒绝 `..`、绝对路径、反斜杠（防 zip-slip）。cookie 和钥匙的文件不在备份里，所以恢复后要重新扫码、重新生成 `bridge.key`；但整段对话在里面，备份只放自己的机器上。
- **仓库**：不提交 token、cookie、钥匙；`plans/`、`web-url.txt`、`*.log` 在 `.gitignore` 里。

## 7. 部件文档

| 部件 | 文档 |
|---|---|
| 整体 | 这份；规矩和地图 [AGENTS.md](../AGENTS.md)；进度 [STATUS.md](../STATUS.md) |
| Windows 侧安装 | [windows-install.md](windows-install.md)：`node windows\install.mjs` 一条命令装桥插件、claude-task、persona；bridge.key 带到 Mac |
| Mac 直接操作 Windows | [windows-ssh.md](windows-ssh.md)：`windows/enable-ssh.ps1` 一次性开 OpenSSH（只认密钥、只放行 Tailscale 网段），之后编排会话 `ssh lushan-laptop` 自己装 |
| `tools/claude-task.mjs` | 安装和命令见上；鱼的 persona 片段 [persona-claude-task.md](persona-claude-task.md)；测试 `tests/claude-task.test.mjs` |
| `tools/draw.mjs` | [draw.md](draw.md)：接口、key、形象描述和用法；persona 片段 [persona-draw.md](persona-draw.md)；测试 `tests/draw.test.mjs` |
| `tools/taste.mjs`、`tools/recall.mjs` | 文件头注释；安装见上；persona 片段 [persona-taste.md](persona-taste.md)、[persona-recall.md](persona-recall.md)；测试 `tests/taste.test.mjs`、`tests/recall.test.mjs` |
| `tools/backup.mjs` | [backup.md](backup.md)：带什么不带什么、怎么跑、怎么定时、怎么 Taildrop 到 Mac、怎么恢复；文件头注释；测试 `tests/backup.test.mjs` |
| `windows/dsh-remote-url` | 源码头部注释 `windows/dsh-remote-url/lib/index.js`；装法见 `cordis.patch.yml` |
| `mac/dsh-tunnel.py` + `mac/launchd/` | 脚本头部注释；本文第 3 节 |
| `mac/dsh-restart.mjs` | 从 Mac 重启 Windows 上的 DSH，等她空下来再重启：[bridge-api.md「远程重启」](bridge-api.md#远程重启desk-fishrestart) |
| `windows/dsh-desk-fish-bridge` | 接口 [bridge-api.md](bridge-api.md)；Windows 安装见上；Mac 空白 DSH 自测 [bridge-install.md](bridge-install.md) |
| `apps/widget` + `mac/install-widget.sh` / `mac/uninstall-widget.sh` | [widget.md](widget.md)（「房间」「打包与登录自启」两节）；测试 `apps/widget/test/`（房间页 `room3d-*.test.mjs`）、`prototypes/lighthouse/**/*.test.mjs`、`tests/widget-state.test.mjs` |
| `packages/pdf-translate` | [pdf-translate.md](pdf-translate.md)；测试 `tests/pdf-translate.test.mjs` |
