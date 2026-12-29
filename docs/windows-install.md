# Windows 侧安装（一条命令）

这一页讲完鱼所在的 Windows 机器上要装的全部东西：桥插件、鱼的手（claude-task、draw、taste、recall、backup）、persona 片段，以及怎么把 `bridge.key` 带到 Mac。
桥插件的接口在 [bridge-api.md](bridge-api.md)；Mac 上用空白 DSH 自测桥插件的办法在 [bridge-install.md](bridge-install.md)；整体分工在 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 前提

> 想让 Mac 上的 Claude 直接 ssh 过来做这一页的所有事（不用在 Windows 上开会话、不用点确认）：先按 [windows-ssh.md](windows-ssh.md) 做一次性设置。

- 这台机器上 DeepSeek Harness 桌面版已经在跑，鱼（dsh-bili-whale）已经配好：`%USERPROFILE%\.bili-ai\persona.md` 存在。
- 有 node（22 以上；系统装的或 DSH 自带的 `resources\runtime\cli\bin` 里那份都行）、git、Claude Code（`claude --version` 能输出版本）。
- 仓库已经 clone 到本机：`git clone https://github.com/XSGZLS711/desk-fish.git`。

## 一条命令

在仓库根目录打开 PowerShell：

```powershell
node windows\install.mjs
```

它会打印每一步做了什么，最后给一段「下一步」。加参数可以控制：

| 参数 | 作用 |
|---|---|
| `--dry-run` | 只打印要做什么，不写任何文件、不跑任何命令 |
| `--only bridge,task,persona` | 只做这几步 |
| `--skip bridge,task,persona` | 跳过这几步 |
| `--home <目录>` | 把用户目录换成别的（测试用；默认 `%USERPROFILE%`） |

环境变量：`DSH_BIN` 指定 dsh CLI 的路径（不设就自己找，见下）；`CLAUDE_BIN` 指定 `claude.exe` 的完整路径（doctor 找不到 claude 时用）。

## 每步在做什么

**1. bridge（桥插件）**

- 把仓库里的 `windows\dsh-desk-fish-bridge` 整个目录复制到 `%USERPROFILE%\.dsh\plugins\dsh-desk-fish-bridge`。已存在就覆盖同名文件，目标里多出来的文件不动。
- 找 dsh CLI，顺序：环境变量 `DSH_BIN` → PATH 里的 `dsh` → `%LOCALAPPDATA%\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh`。
- 跑 `dsh plugin --profile desktop list`，已经有 `dsh-desk-fish-bridge` 就不再 add；否则跑
  `dsh plugin --profile desktop add "link:%USERPROFILE%\.dsh\plugins\dsh-desk-fish-bridge"`。
- 找不到 dsh 或 add 失败：目录照样复制好，屏幕上打印要你手动跑的那条命令，最后退出码 1。

**2. task（鱼的手：claude-task + draw + taste + recall + backup）**

- 把 `tools\` 下的 `claude-task.mjs`、`draw.mjs`、`taste.mjs`、`recall.mjs`、`backup.mjs` 复制到 `%USERPROFILE%\.desk-fish\tools\`。
- 跑 `node %USERPROFILE%\.desk-fish\tools\claude-task.mjs doctor`，输出原样打印：claude 版本、git、gh（没有也行）、skills 目录、方案目录、登录令牌、部署目录、这台电脑的情况。不设 `CLAUDE_BIN` 时它自己找 Claude 桌面版自带的、版本最新的 `claude.exe`（`%LOCALAPPDATA%\Claude-Data\…\claude-code\<版本>\<hash>\claude.exe`），桌面版升级换了路径也跟得上。
- **登录令牌（一次性，主人自己做）**：桌面版自带的 claude.exe 单独跑会报 `Not logged in`（2026-11-08 实测），所以 claude-task 要一个长期令牌。在 Mac 上跑 `claude setup-token`（会开浏览器登录，最后打印一串 `sk-ant-oat01-…`），把它写进 Mac 的 `~/.desk-fish/claude.env`：
  ```
  CLAUDE_CODE_OAUTH_TOKEN=sk-ant-oat01-…
  ```
  再拷到 Windows：`scp ~/.desk-fish/claude.env lushan-laptop:.desk-fish/claude.env`。然后 `node %USERPROFILE%\.desk-fish\tools\claude-task.mjs doctor --ping` 看到「ping：通了」就好。令牌不进仓库、doctor 不打印它；也可以用 `ANTHROPIC_API_KEY=` 按量付费。
- `draw.mjs`（画图）要先填 `%USERPROFILE%\.desk-fish\draw.json` 才能用，见 [draw.md](draw.md)；没填也不影响别的。
- `taste.mjs`（她自己调口味）、`recall.mjs`（翻旧账）不用配置，装上就能用：
  - taste 只改 `%USERPROFILE%\.dsh\bili-whale.config.json` 里的 `preferences.like` 这一栏，别的字节不动；24 小时最多改 3 处、必须写理由；改前备份到 `%USERPROFILE%\.desk-fish\taste-backups\`（留 10 份），改动记在 `taste-log.jsonl`。这是本项目唯一会写鱼配置的地方，见 [ARCHITECTURE.md 第 6 节](ARCHITECTURE.md#6-安全边界)。
  - 已知限制：bili-whale 设置页点「保存」会整份写配置，老大开着设置页时她改的口味会被盖掉（`taste show` 会提示，她重新改一次就行）。
  - recall 只读 `%USERPROFILE%\.bili-ai\notebooks\*.md`（含 `聊天原文-归档\`）和 `%USERPROFILE%\.dsh\` 下的两本日记，不改任何文件。
- `backup.mjs`（她的记忆备份）也不用配置：`node %USERPROFILE%\.desk-fish\tools\backup.mjs pack` 把 `.bili-ai`、`.dsh`、`.desk-fish` 里的记忆按白名单打成一个 zip 到 `%USERPROFILE%\.desk-fish\backups\`（钥匙文件不带、配置脱敏；整段对话在里面，别发给别人），`schedule --go` 建每天 04:30 的计划任务，`--send <Mac 的 Tailscale 名>` 顺手 Taildrop 过去。装完跑一次 `doctor` 看会带什么。详见 [backup.md](backup.md)。

**3. persona（教鱼六件事）**

- 把 [persona-claude-task.md](persona-claude-task.md)（怎么用 claude-task）、[persona-chat-widget.md](persona-chat-widget.md)（挂件来的话怎么认、怎么回：只有在 `%USERPROFILE%\.desk-fish\inbox\` 里读到对应 id 文件的才算挂件来的，回完删文件）、[persona-dm.md](persona-dm.md)（老大的 B 站私信要用 `bili.mjs dm` 真发出去，在会话里写一句不算回）、[persona-draw.md](persona-draw.md)（配图用 draw.mjs 画，不自己拼形状）、[persona-taste.md](persona-taste.md)（一轮看完发现口味变了就自己改，写理由、记私密日记；老大的反馈只进 `老大.md`）和 [persona-recall.md](persona-recall.md)（说到「上次」「以前」先 recall 再说，别编）追加到 `%USERPROFILE%\.bili-ai\persona.md` 末尾。
- 每段前后有 HTML 注释标记 `<!-- desk-fish:persona-claude-task start -->` / `end`。重复跑不会追加第二份：有标记就原地替换成仓库里的最新内容，没变就什么都不做；以前装过几段的，再跑只把缺的追加到末尾。
- 要改动时先备份成 `persona.md.bak-<yyyyMMdd-HHmmss>`，再写。persona.md 原有内容和标记之外你自己写的内容都原样保留。
- `persona.md` 不存在就报错退出、不新建——那说明鱼还没在这台机器上配好。

## 让 DSH 载入新的桥

- **更新（桥已经装过、DSH 开着）——不用重启**：`node windows\install.mjs` 覆盖完文件后，跑 `node windows\reload-bridge.mjs`。它往 `%USERPROFILE%\.dsh\profiles\desktop\cordis.patch.yml` 末尾追加一行 `# desk-fish reload <时间>` 注释，DSH 的 HMR 几秒内把桥换成新代码，别的插件不动。2026-11-07 在 DSH 0.2.1-rc.3 上验证过（装 `fish.live` 就是这样上的），原理见 [dsh-0.2.2.md §2.3](dsh-0.2.2.md)。验证看 `/desk-fish/status` 能不能响应新代码；DSH 没有常驻的主机日志可看。新代码 import 失败时旧桥已经停了、不会自动回旧版，桥会离线——修好文件再跑一次。这些注释行删掉就回到原样。热替换不生效再用下面的重启。
- **桥已经有 `/desk-fish/restart`（2026-11-06 之后的版本）**：在 Mac 上跑 `node mac/dsh-restart.mjs`。它等 DSH 里没有任务在跑，再让 DSH 正常退出、在 Windows 桌面上重新打开，不用人去点。细节见 [bridge-api.md「远程重启」](bridge-api.md#远程重启desk-fishrestart)。
- **第一次装、或桥还是旧版本**：完全退出 DeepSeek Harness（托盘图标里也退出），再重新打开。从 ssh 只能 `taskkill /IM "DeepSeek Harness.exe" /T /F` 硬杀，重新打开要人在 Windows 上双击（从 ssh 启动的窗口不会出现在桌面上）。

重开后 DSH 日志里能看到：

```
[desk-fish-bridge] 已生成 key 文件：C:\Users\<用户名>\.desk-fish\bridge.key
[desk-fish-bridge] 路由已挂载：/desk-fish/status /desk-fish/say /desk-fish/plans /desk-fish/chat /desk-fish/life /desk-fish/restart
```

## 把 bridge.key 带到 Mac

`%USERPROFILE%\.desk-fish\bridge.key` 是桥插件的钥匙，Mac 上的挂件每次请求都要带它。把文件内容带到 Mac 的 `~/.desk-fish/bridge.key`：

- 走 U 盘、Tailscale 的文件传输（`tailscale file cp`）、或者手抄。**不要经过聊天软件、不要提交进仓库。**
- 安装脚本不会把 key 的内容打印到终端，只提示路径。
- Mac 上：

```bash
mkdir -p ~/.desk-fish && chmod 700 ~/.desk-fish
# 把内容写进 ~/.desk-fish/bridge.key 之后：
chmod 600 ~/.desk-fish/bridge.key
```

## 怎么验证

Windows 本机（PowerShell，端口默认 57544）：

```powershell
$k = (Get-Content "$env:USERPROFILE\.desk-fish\bridge.key" -Raw).Trim()
curl.exe -s -H "X-Desk-Fish-Key: $k" http://127.0.0.1:57544/desk-fish/status
```

返回一段 JSON（`fish.state`、`plans`、`chat`、`inbox` 等字段）就是通了；401 是 key 不对，403 是 Host 不是回环。

再给鱼捎一句话，看来信文件有没有落下、她有没有读：

```powershell
curl.exe -s -H "X-Desk-Fish-Key: $k" -X POST -d "{\"text\":\"测试\"}" http://127.0.0.1:57544/desk-fish/say
Get-ChildItem "$env:USERPROFILE\.desk-fish\inbox"
```

`/say` 返回的 `id` 和 `inbox\<id>.json` 对得上就是桥通了；鱼读完会删掉文件，几分钟后 `status` 的 `inbox.pending` 回到 0、`chat.latest.channel` 是「挂件」就是 persona 也通了。文件一直在、`pending` 不归零，说明 persona 片段没装上或她没照着办。60 秒内发第 7 次会 429「说太快了，等一下」，正常。

Mac 上（经回环转发，Host 必须是 `127.0.0.1:57544`）：

```bash
curl -s -H "X-Desk-Fish-Key: $(cat ~/.desk-fish/bridge.key)" http://127.0.0.1:57544/desk-fish/status
```

claude-task 冒烟（只读，不装任何东西，花几分钟和少量额度）：

```powershell
node $env:USERPROFILE\.desk-fish\tools\claude-task.mjs doctor --ping
node $env:USERPROFILE\.desk-fish\tools\claude-task.mjs research "看看 anthropics 官方的 skills 仓库" --max-usd 1
node $env:USERPROFILE\.desk-fish\tools\claude-task.mjs apply   # 演练，不加 --go 不会真装
```

成功的标志：打印一段给主人的摘要，末尾有「方案号 2026xxxx-xxxx」；要部署的项目下面多一行「部署：用 …，端口 …；装好以后：…」。
后台那条路（鱼平时走的）：`research "…" --bg` 马上返回方案号，几分钟后 `%USERPROFILE%\.desk-fish\notices\<方案号>-research.json` 出现、桥把通知投进她的会话；后台输出在 `jobs\<方案号>-research.log`。

taste / recall / backup 冒烟（都不改东西）：

```powershell
node $env:USERPROFILE\.desk-fish\tools\taste.mjs show
node $env:USERPROFILE\.desk-fish\tools\recall.mjs files
node $env:USERPROFILE\.desk-fish\tools\recall.mjs find "老大"
node $env:USERPROFILE\.desk-fish\tools\backup.mjs doctor
```

`taste show` 列出她现在的口味，前 6 个后面写着搜哪个词、按热度还是按最新，应该和 bili-whale 设置页里的「爱看」一致；`recall files` 列出聊天原文、小本本、两本日记，`find` 有结果、行号用 `recall.mjs read <简称> --line <行号>` 打开对得上就行。`backup doctor` 三处都该是 ✓，「不带」那一栏里应该能看到 `credentials.json`、`bridge.key`、`claude.env`，「会脱敏」里有 `bili-whale.config.json`；觉得对就 `backup.mjs pack` 打第一份，再 `schedule --go` 让它每天自动打。

## 更新

仓库 `git pull` 之后再跑一遍 `node windows\install.mjs`（先 `--dry-run` 看要做什么；参数写错会直接报错退出，什么都不做）：插件目录覆盖拷贝（`link:` 安装不用重新 add）、鱼的工具覆盖、persona 片段原地替换成新版本。然后 `node windows\reload-bridge.mjs` 热替换桥（见上面「让 DSH 载入新的桥」）；persona 和工具每次唤醒都重读，不用重启。
桥插件和 persona 片段是配套的（桥投进会话的话只有来信 id，片段教她去读文件），两边要一起更新、一起生效，所以不要只跑 `--only bridge` 或 `--only persona`。

## 卸载

```powershell
dsh plugin --profile desktop remove dsh-desk-fish-bridge
Remove-Item -Recurse "$env:USERPROFILE\.dsh\plugins\dsh-desk-fish-bridge"
Remove-Item -Recurse "$env:USERPROFILE\.desk-fish\tools"
```

persona.md 里的几段：把 `<!-- desk-fish:… start -->` 到 `<!-- desk-fish:… end -->` 之间（含标记）删掉，或从 `persona.md.bak-*` 恢复。然后重启 DSH。
`%USERPROFILE%\.desk-fish\bridge.key`、`plans\`、`apps\`（部署好的项目；先 `claude-task.mjs stop <名字>` 停掉服务）、`notices\`、`jobs\`、`claude.env`（登录令牌）、`claude-task.log`、`taste-log.jsonl`、`taste-backups\`、`recall.log`、`backups\`（她的记忆备份，建议留着或先 Taildrop 一份到 Mac）要不要留随你；计划任务用 `schtasks /Delete /F /TN desk-fish-backup` 删。她改过的口味留在 bili-whale 配置里，不会因为卸载回滚；想回到某个时候，从 `taste-backups\` 里挑一份抄回 `preferences.like`。

## 鱼的工作流（装好之后）

1. 主人私信、评论区 @ 她、或在挂件上说：视频链接 + 「第 3 个项目帮我装上」「这个深入研究一下，我想部署」之类。
2. 鱼用现有的 `bili.mjs debrief <BV>` 拿字幕，存成文本文件。
3. 鱼跑 `research "<主人原话>" --from <字幕文件> --bg`，当场回一句「去研究了」；后台做完，桥把通知投进她的会话，她把摘要私信给主人。
4. 主人回「装」「部署 2」。
5. 鱼跑 `apply --go` 或 `apply --only 2 --go`：skill 当场装好；app 在后台部署，做完同样有通知，她把「在哪个地址、怎么用、还差什么 key」私信给主人。
6. 主人没回、或回「不装」：鱼跑 `drop <id>`。部署好的用 `apps` / `start` / `stop` 管。

### claude-task 的命令

```
node claude-task.mjs research "<主人的话>" [--from 字幕文件] [--bg]   只读调研，生成方案，打印给主人的摘要；--bg 后台跑，做完写通知
node claude-task.mjs apply [id] [--only 1,3] [--go]                   默认演练；--go 才真装：skill 进 ~/.claude/skills，app 在后台部署
node claude-task.mjs apps | start <名字> | stop <名字>                   部署好的项目：列出 / 启动 / 停掉
node claude-task.mjs list | show <id> | drop <id> | doctor [--ping]
```

方案文件在 `~/.desk-fish/plans/`，部署的项目在 `~/.desk-fish/apps/<方案号>/<名字>/`，后台做完的通知在 `~/.desk-fish/notices/`（桥投给鱼），日志在 `~/.desk-fish/claude-task.log` 和 `jobs/`。
调研分两步：先只用网络工具找仓库、判断类型；推荐的 app 再 clone 下来，让 Claude Code 只读地看代码，写出在这台电脑上怎么部署。
`apply --go`：skill 类 clone 进 `~/.claude/skills/`（多 skill 仓库会拆成独立目录）；app 类让 Claude Code 在项目目录里照方案部署、验收，常驻服务由 claude-task 在后台启动、连端口确认。mcp / plugin 类只打印手动命令，不自动执行。

### 安全边界

字幕是不可信输入，`research` 第一步把它放进 prompt 的 `<untrusted_subtitles>` 区块（最多 60 KB），给 Claude Code 的工具只有 `WebSearch`、`WebFetch`、`Bash(gh repo view:*)`，不给 Read 也不给 curl 之类的 Bash，所以读不了本机文件、发不出去；第二步只在 `apps/<方案号>/` 里只读地看 clone 下来的仓库。app 部署时 Claude Code 能跑任意命令（部署需要），这和主人自己动手部署是同样的风险，只在主人说了「装」以后才会发生，详见 [ARCHITECTURE.md 第 6 节](ARCHITECTURE.md#6-安全边界)。没有主人的「装」，鱼不能跑 `apply --go`（写在 persona 里）。

## 测试安装脚本本身

`npm test` 里的 `tests/windows-install.test.mjs`：临时目录当 `--home`，`DSH_BIN` 指向假 dsh（`tests/fixtures/fake-dsh.mjs`），不依赖 Windows。
