# backup：啾啾的人生能打包带走

她的记忆散在 Windows 三处目录里：`~/.bili-ai`（persona、聊天原文、小本本）、`~/.dsh`（两本日记、作息、看过什么、和老大的整段对话、1.x 的长期记忆）、`~/.desk-fish`（成长、方案、口味改动）。机器坏了她就没了，以前连一份副本都没有。
`tools/backup.mjs` 把这三处按**白名单**打成一个 zip，能列、能校验、能恢复、能 Taildrop 到 Mac，能每天自动打一份。零依赖，Node 22 以上；zip 自己写的（`node:zlib`），所以装的时候不用 `npm install`，恢复的时候也不用。

```
node backup.mjs pack [--out <目录或 .zip>] [--keep N] [--send <Tailscale 设备名>]
node backup.mjs list <zip>
node backup.mjs verify <zip>
node backup.mjs restore <zip> [--go] [--home <目录>] [--into <目录>]
node backup.mjs send <zip|latest> --to <Tailscale 设备名>
node backup.mjs schedule [--go] [--at 04:30] [--keep N]
node backup.mjs doctor
```

退出码照 `taste.mjs` 的习惯：0 成功 · 1 意外（写失败、校验不过、tailscale 不在…） · 2 用法不对（`schedule` 在非 Windows 上也是 2） · 3 三处来源一个都不在。

## 带什么、不带什么、为什么

三处目录由环境变量决定，和桥插件、recall 一致：`DSH_HOME`（默认 `~/.dsh`）、`BILI_AI_HOME`（也认 `BILI_HOME`，默认 `~/.bili-ai`）、`DESK_FISH_HOME`（默认 `~/.desk-fish`）。zip 里按来源分三个顶层目录，根上一个 `manifest.json` 和一个给人看的 `说明.txt`。

| zip 里 | 来自 | 带 | 故意不带 |
|---|---|---|---|
| `bili-ai/` | `~/.bili-ai` | `persona.md` 和它的旧副本（`persona.md.*`）、`notebooks/**`、`notebooks-backup/**`、`stickers/**`、`ai-share/**`、`tools/**` 里的脚本，顶层其它 `*.md` / `*.json` / `*.jsonl` / `*.mjs` | **`credentials.json`**（B 站 cookie 就在这里）、缓存（`api-cache.json`、`feed-search-cache.json`、`upload-cache.json`、`picture-uploads.json`）、`*.log` |
| `dsh/` | `~/.dsh` | 顶层的 `whale-*.md` / `.json` / `.jsonl`（两本日记、日志、作息、会话指针；1.x 的 `whale-session-*.json`、`whale-delivery.json`、`whale-scheduler.json` 也在内）、`whale-session-archive/`、`whale-work/**` 里的文字和脚本、她画的画（`whale-work/draw/**`）、`shots/subs/*.txt`、**`bili-whale.config.json` 的脱敏副本**；**原样带**：`whale-life/**`、她自己的 `sessions/*/<会话 id>/`、`attachments/**` | 和她无关的会话、别的插件、`.credentials.yaml`、`web-url.txt`（带登录 token）、`shots/` 里的截图和视频（1.5 GB）、`cache/`、各种运行时、`whale-life` 里能重建的 `search.sqlite` |
| `desk-fish/` | `~/.desk-fish` | `growth.json`、`growth-seen.json`、`interact.json`、`plans/*.json`、`draw.log`、`taste-log.jsonl`、`taste-backups/*.json`（也脱敏）、`recall.log`、`weather.json`（也脱敏） | `bridge.key`、`claude.env`、`image-api.env`、`draw.json`（都是钥匙）、`inbox/`、`notices/`、`apps/`（部署的项目，几十到几百 MB）、`jobs/`、`tools/`、`backups/`、别的 `*.log` |
| `whale-plugin/` | `~/.dsh/profiles/<名字>/node_modules/dsh-bili-whale` | 正在用的 bili-whale 插件本体，按版本号分目录 | 它的 `node_modules` |

白名单之上还有几道硬规矩（「原样带」的三样例外，见第 6 条）：

1. **文件名像凭据就不带**：匹配 `credential / cookie / secret / token / password / .env / .key`（不分大小写）的一律排除，写进清单的 `excluded`，带原因。
2. **JSON 脱敏**：每个 `*.json` 入包前递归删掉键名匹配 `cookie / sessdata / bili_jct / buvid / token / secret / password / apikey / api_key / credential` 的字段，删了哪些键路径（例如 `auth.SESSDATA`）记进 `redacted`。`preferences.like`、`night.windows`、`persona`、方案里的 `needs_secrets`（只记要哪个 key，没有值）这些不受影响。一个键都没删的文件原字节不动，`sha256` 和原文件一致；删过的会重新序列化（缩进、换行、BOM 照原样，超过 2^53 的整数会变）。
3. **内容再扫一遍**：文本里出现 `SESSDATA=`、`bili_jct=` 的值，或 `sk-`、`AIza`、`ghp_` 开头的长串，这个文件整个不带、记进 `excluded`，不静默。误伤了会在 `pack` / `doctor` 的「没带」里看到，自己处理那段文字再打。
4. 单个文件超过 256MB 跳过并记原因；总量超过 2GB 报错退出（zip 不做 zip64）。
5. **输出里只给路径和键名，从不打印值**；`说明.txt` 和 `manifest.json` 里也一样。

6. **原样带的三样不脱敏、不丢文件，只扫描。** `whale-life` 的 `checkpoint.json` 带摘要，里面又有 `tokenHash` 这种撞上脱敏规则的键名：删一个键，bili-whale 1.x 就报「检查点身份、版本或校验失败」，记忆再也打不开。会话和附件同理。扫到像凭据的内容，会在 `pack` / `doctor` 的输出、`说明.txt` 和 manifest 的 `sensitive` 里点名是哪个文件（会话是一帧一帧的 zstd，逐帧解开来扫，要 Node 22.15 以上）。
7. **成套的东西成套读、成套恢复。** `whale-life` 的每个账号目录、每个会话目录各算一份：读完再核对一遍有没有变，变了就重读，最多三次；还在变就标进 `moving` 并提醒。会话文件只往后追加，DSH 自己会丢掉没写完的末尾，所以开着 DSH 打也能用，最多差最后几句。

所以三把钥匙（cookie、`bridge.key`、各种 `*.env`）的文件都不在包里。但**和老大的整段对话在里面**，对话里要是出现过密码或 key，它们也跟着在：这份包只放自己的机器上，别发给别人。没带钥匙的代价是恢复以后要重新扫码、重新生成 `bridge.key`（见下面「恢复后要补做」）。

`manifest.json` 长这样：

```json
{ "version": 1, "createdAt": "2026-11-09T20:30:00.000Z", "host": "lushan-laptop", "platform": "win32", "fish": "啾啾",
  "homes": { "dsh": "C:\\Users\\…\\.dsh", "biliAi": "C:\\Users\\…\\.bili-ai", "deskFish": "C:\\Users\\…\\.desk-fish" },
  "files": [{ "path": "bili-ai/notebooks/聊天原文.md", "source": "biliAi", "from": "C:\\Users\\…\\聊天原文.md", "size": 48213, "mtime": "2026-11-09T12:00:00.000Z", "sha256": "…" }],
  "redacted": [{ "path": "dsh/bili-whale.config.json", "keys": ["auth.cookie", "auth.SESSDATA", "auth.bili_jct"] }],
  "excluded": [{ "path": "bili-ai/credentials.json", "reason": "B 站 cookie 在里面" }],
  "sensitive": [], "moving": [],
  "totals": { "files": 37, "bytes": 1830211 } }
```

原样带的文件在 `files` 里有 `raw: true`；脱敏过的多一个 `redacted: true` 和 `originalSize`，`sha256` 是包里那份（脱敏后）的。

## Windows 上怎么跑

`node windows\install.mjs` 会把 `tools\backup.mjs` 和别的工具一起复制到 `%USERPROFILE%\.desk-fish\tools\`，不用配置。先看看会带什么（不写任何东西）：

```powershell
node $env:USERPROFILE\.desk-fish\tools\backup.mjs doctor
```

三处都该是 ✓；「不带」那一栏里应该看到 `credentials.json`、`bridge.key`、`claude.env`、`image-api.env`，「会脱敏」里有 `bili-whale.config.json`；「其中」那行要有她的会话（至少 1 个）和插件版本。觉得对就打第一份：

```powershell
node $env:USERPROFILE\.desk-fish\tools\backup.mjs pack
node $env:USERPROFILE\.desk-fish\tools\backup.mjs list $env:USERPROFILE\.desk-fish\backups\啾啾-20261109-0430.zip
node $env:USERPROFILE\.desk-fish\tools\backup.mjs verify $env:USERPROFILE\.desk-fish\backups\啾啾-20261109-0430.zip
```

`pack` 写到 `%USERPROFILE%\.desk-fish\backups\啾啾-YYYYMMDD-HHMM.zip`（先写临时文件再改名，不会留半个包），只留这个目录里最新 14 份 `啾啾-*.zip`（`--keep N` 改），打印一行摘要（多少个文件、多大、路径）和脱敏 / 排除了什么。`--out <目录>` 换个目录；`--out x.zip` 指定文件名（这时不清理别的备份）。她在 bili-whale 会话里跑也行，但这不是她的手——备份是主人的事，persona 里没有写。

## 每天自动打一份

```powershell
node $env:USERPROFILE\.desk-fish\tools\backup.mjs schedule            # 先看会建什么
node $env:USERPROFILE\.desk-fish\tools\backup.mjs schedule --go       # 真建
```

建的是 Windows 计划任务 `desk-fish-backup`，每天 `04:30`（`--at HH:MM` 改）跑 `"<当前 node>" "<backup.mjs 绝对路径>" pack --keep 14`。挑一个电脑开着、她多半在睡的时间；任务以当前用户身份跑，电脑睡眠时不会跑，醒来也不会补。查看 / 删除：

```powershell
schtasks /Query /TN desk-fish-backup /V /FO LIST
schtasks /Delete /F /TN desk-fish-backup
```

`doctor` 里会显示计划任务有没有建。非 Windows 上 `schedule` 只打印那条命令、退出码 2，自己用 cron / launchd 定时跑 `pack` 就行。

## 发到 Mac（Taildrop）

Windows 和 Mac 都在同一个 Tailscale 网里（见 [ARCHITECTURE.md 第 1 节](ARCHITECTURE.md#1-鱼缸和桌子)），Taildrop 就是现成的异地副本通道：

```powershell
node $env:USERPROFILE\.desk-fish\tools\backup.mjs send latest --to <Mac 的 Tailscale 机器名>
node $env:USERPROFILE\.desk-fish\tools\backup.mjs pack --send <Mac 的 Tailscale 机器名>     # 打完顺手发
```

就是 `tailscale file cp <zip> <设备名>:`；`tailscale.exe` 在 PATH 里或 `C:\Program Files\Tailscale\tailscale.exe` 都能找到，别处装的设 `TAILSCALE_BIN`。设备名照 `tailscale status` 里的写。Mac 上收：

```bash
tailscale file get ~/Downloads
```

Mac 的 Tailscale 要开着 Taildrop（菜单栏 Tailscale → 设置里的「Taildrop」/ 「Send Files」），两台机器要同一个账号。Mac 上也能用仓库里的同一个脚本看包：`node tools/backup.mjs list ~/Downloads/啾啾-…zip`、`verify`，或者 `restore --home ~/tmp/look` 解到一边翻翻。**不要在 Mac 上 `restore --go`**：Mac 上的 `~/.dsh`、`~/.bili-ai` 是旧副本，别让 Mac 的鱼醒来。

## 恢复

新机器（或重装后的 Windows）：装好 Node 22、clone 本仓库、按 [windows-install.md](windows-install.md) 装好 DSH 和 bili-whale 之后：

```powershell
node tools\backup.mjs verify 啾啾-20261109-0430.zip             # 先校验：逐条 CRC + 清单 sha256
node tools\backup.mjs restore 啾啾-20261109-0430.zip            # 演练：只打印会写哪些、跳过哪些
node tools\backup.mjs restore 啾啾-20261109-0430.zip --go       # 真写
```

规矩：**只写目标不存在的文件，永远不覆盖**，已存在的列为「已有，跳过」。长期记忆和会话按整份来：目标已有这一份，哪怕只有一个文件，也整份跳过，不会把新旧拼在一起；想用备份里的那份，先退出 DSH，把现有的那个目录改名挪开，再跑 `restore --go`。所以在已经有她的机器上跑 `restore --go` 是安全的（全部跳过）；想合并某一篇日记只能手动。写之前整包校验，没过就一个字节都不写；zip 里的路径拒绝 `..`、绝对路径、反斜杠。目标是 `DSH_HOME` / `BILI_AI_HOME` / `DESK_FISH_HOME`（和打包时同样的环境变量规则），两个选项：

- `--home <目录>`：三处都恢复到 `<目录>\.dsh`、`<目录>\.bili-ai`、`<目录>\.desk-fish` 下，用来「先看看」或测试。
- `--into <目录>`：原样解包到一个目录，连 `manifest.json`、`说明.txt` 一起。

### 退回旧版 bili-whale

升级前单独打一份，起个自己的名字，免得哪天被「只留最新 14 份」清掉（清理只认 `啾啾-日期-时间.zip`）：

```powershell
node $env:USERPROFILE\.desk-fish\tools\backup.mjs pack --out $env:USERPROFILE\.desk-fish\backups\bili-whale-0.4.6-before-upgrade.zip
```

升级 bili-whale 之前打的那份包里有当时的插件（`whale-plugin/desktop/dsh-bili-whale-0.4.6/`）和旧对话（`bili-whale` 会话）。1.x 不删也不改旧会话、旧日记，所以一般只要换回插件：退出 DSH，用 npm 上的 `dsh-bili-whale@0.4.6` 重装。装不回来，或者本机的插件有自己改过的地方，再用包里这份。

`restore --go` **不会**把插件写进 DSH，只放到 `~/.desk-fish/restored/whale-plugin/`：直接往 `node_modules` 里补文件，会把两个版本混在一起。要用就整个目录替换：先把 `profiles\desktop\node_modules\dsh-bili-whale` 改名挪开，再把恢复出来的目录拷过去、改名成 `dsh-bili-whale`。升级后攒的长期记忆旧版读不了，但留在 `whale-life` 里，再升回来还在。

### 恢复后要补做

备份里故意没有凭据，`restore --go` 结束时也会打印这几条：

1. **B 站**：`bili-whale.config.json` 是脱敏副本，cookie / SESSDATA / bili_jct 删掉了，`credentials.json` 没带。到 bili-whale 设置页重新扫码或填 cookie。口味、作息、persona 都在。
2. **桥**：`bridge.key` 没带，在 Windows 上重新生成一个，再抄到 Mac 的 `~/.desk-fish/bridge.key`（见 [windows-install.md](windows-install.md)「把 bridge.key 带到 Mac」）。
3. **画图和 Claude**：`image-api.env` / `draw.json` 里的 key、`claude.env` 的登录令牌重新放（见 [draw.md](draw.md)、[windows-install.md](windows-install.md)）。
4. `weather.json` 里的天气 key 也删了，用的话补回去。

## 测试

```bash
npm test                      # 全部
node --test tests/backup.test.mjs
```

`tests/backup.test.mjs` 在临时 home 里造三处目录和假文件：含中文文件名（`notebooks/聊天原文.md`、`聊天原文-归档/2026-10.md`）、含各种秘密（`credentials.json`、`bridge.key`、`claude.env`、`image-api.env`、带 cookie / SESSDATA / bili_jct 的 `bili-whale.config.json`、一篇藏了 `sk-` key 的小本本）、含不该带的目录（`apps/node_modules`、`plugins/`、图片）。覆盖：pack 产物用自己的读取器和系统的 `unzip -t` / `unzip -l` 都能读、中文名原样（没有 unzip 就跳过那一项）；zip 原始字节和解压内容里 grep 不到任何秘密、凭据文件在 `excluded`、配置脱敏后 `preferences.like` 还在；manifest 的 sha256 和原文件一致、`verify` 通过、改一个字节退出码 1；`restore` 演练不写、`--go --home` 全部恢复且内容一致、再跑一次全部跳过且已有的文件一字不动、原文件始终没动；`--keep 2`；`doctor` / `pack` 输出不含秘密值；一处来源都没有退出码 3；`send` 用 `tests/fixtures/fake-tailscale.mjs`（`TAILSCALE_BIN` 指过去）记下参数；`schedule` 非 Windows 退出码 2 并打印命令；纯函数（`shouldExclude`、`redactJson`、`findSecret`、`crc32`、zip 读写往返、`checkZip`、`safeParts`）直接测；长期记忆、会话、附件原样带且一字不差，别人的会话不带，藏在会话第二帧里的凭据能扫到，成套恢复不拼新旧，插件只放到 `restored/`。不联网。

## 已知限制

- 不做 zip64：总量 2GB、单文件 256MB 封顶（超过的单文件跳过记原因）。2026-12-25 实测 Windows 上要带的约 36 MB，主要是 20 MB 的会话和 12 MB 的附件；留 14 份约半个 GB。
- `shots/` 里的截图和视频不带（1.5 GB），丢了就没了。
- 脱敏过的 JSON 重新序列化过，超过 2^53 的整数会变；没删键的文件原字节不动。
- 内容扫描是正则，可能误伤（比如她在小本本里抄了一段带 `sk-` 的命令）；误伤的文件会在「没带」里列出来，不会静默。
- 恢复不合并：已有的文件整个跳过，已有的长期记忆和会话整份跳过。
- 名单是照 bili-whale 0.4.6 和 1.1.0 的代码列的；它以后换地方存东西，这里要跟着改。
- `schedule` 只管 Windows（schtasks）；电脑睡眠时任务不跑。
- 2026-12-25 在 Windows 真机（Node 24.13）上打过升级前的那份：454 个文件、35 MB，1.5 秒；恢复到临时目录逐个核对，除了脱敏的 2 个，452 个和原文件一字不差，会话 10695 帧全部解得开。**还没试过**：真实的 1.x 数据、Taildrop、计划任务。
- `fs.rmSync` 在那台 Windows 上碰到中文文件名既不报错也不删，所以这个工具删文件一律用 `unlinkSync`，改的时候别换回去。

## 出处

都只学做法、没抄代码：[juicy-kinoko/dayufish](https://github.com/juicy-kinoko/dayufish)（许可证不明）的「可携带的 AI 记忆包」——灵魂文件只校验不覆盖、清单带 sha256、秘密不进包；[HaireXe-d/HaireXe-dsh-bili-whale](https://github.com/HaireXe-d/HaireXe-dsh-bili-whale)（MIT）的 `backup` / `restore`——按白名单拷贝而不是整目录镜像、恢复只做拷贝不覆盖不删除。
