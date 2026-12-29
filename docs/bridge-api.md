# 桥插件 API（dsh-desk-fish-bridge）

DSH 插件 `windows/dsh-desk-fish-bridge/` 在 DSH 自己的网页服务上注册八条路由（status / say / plans / chat / life / growth / interact / restart），给 Mac 桌面挂件用、让 Mac 远程重启 DSH，不开新端口。
地址就是 DSH 网页的地址：Windows 桌面版默认 `http://127.0.0.1:57544`，Mac 经隧道访问同一个端口。

安装见 [windows-install.md](windows-install.md)，在 Mac 上自测见 [bridge-install.md](bridge-install.md)。

## 访问控制（八条路由都一样，按顺序检查）

| 检查 | 不通过 |
|---|---|
| 请求的 `Host` 是回环：`127.0.0.1`、`localhost`、`[::1]`（端口随意） | `403 {"ok":false,"error":"不受信任的来源"}` |
| 请求头 `X-Desk-Fish-Key` 等于 key 文件内容（两边都去首尾空白，空值算不匹配） | `401 {"ok":false,"error":"key 不对"}` |
| HTTP 方法 | `405 {"ok":false,"error":"只支持 GET"}`（或 `只支持 POST`） |
| `/say` 每 60 秒最多 6 次（见下） | `429 {"ok":false,"error":"说太快了，等一下"}` |

- 这几条路由**不用** DSH 的登录 cookie / `?token=`（挂件拿不到）。实测 DSH 不会替插件路由做登录校验（dsh-bili-whale 是自己在 handler 里调 `connection.requestRejection` 才有 401），所以本插件只靠 key（+ 回环 Host），不调 `requestRejection`。
- key 每个请求都重新读文件，换 key 不用重启 DSH。

### 安全边界：真正的防线是 key，Host 校验只是辅助

- **`Host` 头是客户端自己填的，可伪造。** 它只能挡浏览器里的跨站请求和 DNS rebinding（浏览器不让页面改 `Host`）。
  经 `tailscale serve`、ssh 转发、反向代理进来的请求，谁都能把 `Host` 写成 `127.0.0.1`，所以 403 挡不住拿着 curl 的人。
  `isLoopbackReq` 保留着是因为便宜、对浏览器有效，不是因为它可靠。
- **真正的防线是 `X-Desk-Fish-Key`**：比较的是 sha256 的 `timingSafeEqual`，key 是 32 字节随机数。谁拿到 key 谁就能看状态、给鱼捎话；所以 key 只在 Windows 本机生成、手动带到 Mac，不经聊天软件、不进仓库（见 [windows-install.md](windows-install.md#把-bridgekey-带到-mac)）。
- 自定义请求头本身也挡浏览器跨站请求（带它会触发 CORS 预检，本插件不回 CORS 头）。
- **转发只暴露给自己的设备。** 用 Tailscale 时 `tailscale serve` 默认只对自己 tailnet 内的设备开放，不要用 `tailscale funnel`（那是公网）；用 ssh 隧道时只绑回环（`-L 127.0.0.1:57544:127.0.0.1:57544`）。DSH 自己的端口也不要开到局域网。
- 捎话（`/say`）还有两道：**限速**（每 60 秒最多 6 次，防止拿到 key 的人刷屏打断鱼）和 **inbox 随机 id**（投进会话的只有 id 和文件路径，不含原话；鱼只认在 `inbox/` 里读到的文件，B 站上抄一行"来自桌面挂件"冒充不了老大，见下）。

### key 文件

- 路径：`$DESK_FISH_HOME/bridge.key`，默认 `~/.desk-fish/bridge.key`（Windows 上是 `%USERPROFILE%\.desk-fish\bridge.key`）。
- 插件启动时文件不存在就生成：32 字节随机数的 base64url（43 个字符）加换行，权限 0600（Windows 上权限位不生效）。
  控制台打印 `[desk-fish-bridge] 已生成 key 文件：<路径>`（或 `使用 key 文件：<路径>`），**不打印内容**。
- Mac 挂件读自己的 `~/.desk-fish/bridge.key`，内容要和 Windows 上那份一致。
- 文件被删了：所有请求 401，重启 DSH 会再生成一个新的（要重新拷到 Mac）。

### 环境变量

| 变量 | 默认 | 用途 |
|---|---|---|
| `DSH_HOME` | `~/.dsh` | 鱼的状态文件：`whale-log.jsonl`、`whale-night.json`、`whale-session.json`、`bili-whale.config.json`（`/life` 的作息）、`whale-diary.md`、`whale-diary-private.md`、`whale-work/`（只读） |
| `DESK_FISH_HOME` | `~/.desk-fish` | `bridge.key`、`plans/*.json`（claude-task 的方案）、`inbox/<id>.json`（挂件来信，`/say` 写、鱼读完删）、`weather.json`（`/life` 的天气配置，可选）、`growth.json`（成长最高水位）、`growth-seen.json`（bili-whale 1.x 时数到过的 BV 和日记日期）、`interact.json`（房间互动按天的账本，`/interact` 写） |
| `BILI_AI_HOME` | `~/.bili-ai` | 鱼的小本本：`dm-await-state.json`、`notebooks/聊天原文.md`、`dynamic-log.json`（只读）；`notebooks/房间互动.md`（`/interact` 写的当日汇总，一天一段） |

### bili-whale 0.x 和 1.x

下文写的 `whale-session.json`、`whale-log.jsonl`、`whale-diary*.md` 是 0.x 的位置。1.x 换了地方，桥两版都认（`lib/whale.js`，每 3 秒重看一次），升级或退回都不用改桥。

认版本：先看 `$DSH_HOME/profiles/<profile>/node_modules/dsh-bili-whale/package.json`（`desktop` 优先）；找不到时，`whale-scheduler.json` 的 `lastTickAt` 在 5 分钟内就当 1.x。

| | 0.x | 1.x |
|---|---|---|
| 会话 | 一个，`whale-session.json` | 私信、刷 B 站、每件公开任务各一个，`whale-session-<24 位十六进制>.json`；挂件的话进私信那个。文件名由 `self.mid`、`owner.mid` 算出，两个都要填 |
| 做过的事 | `whale-log.jsonl` | `whale-life/<指纹>/checkpoint.json`（没有就 `state.json`）的事件；旧日志还在，取较新的一条 |
| 日记 | `whale-diary.md`、`whale-diary-private.md` | `whale-life/<指纹>/` 下的同名文件，标题是北京时间；旧的两本不再长，照样算数 |

1.x 时 `/say` 和 claude-task 通知多做几件事（`lib/whale-say.js`，用的是装好的 bili-whale 自己的代码）：

- **带上记忆**：投之前向她的长期记忆要一段和这句话有关的，放在通知前面。3 秒没拿到就不带。
- **记进长期记忆**：送到以后把老大的原话记一条，和 B 站私信走同一个入口，渠道也写成 `bili-dm`（它只收认得的渠道）。通知不是老大说的，不记。她在挂件上的回复也还没有记进去，只在 `聊天原文.md` 里。
- **说明走哪条路**：1.x 的私信规范写着「发送走 dm」，所以挂件来信末尾多一句，说只在挂件上回。
- **还没有私信会话**：升级后她还没收过私信时，用 bili-whale 的投递器建一个，它之后接着用。建的时候设置要读原文件，不补默认值：它按原文件算会话指纹，对不上就会另开一个。会话已经有了就直接投，不走它的投递器：它在内存里记着会话 id，另开一份会各换各的会话。
- **退路**：建会话失败，或者它的内部文件变了加载不了，就送进 `whale-session.json` 那个旧会话，并写一行日志。已经交给 DSH 之后才报的错不重投，免得她收到两遍。

**写文件不用每次问**（`lib/access.js`，用户 12-25 选的「一直放行，只限她的会话」）：1.x 每个新会话只能写自己的工作文件夹，写聊天原文、发私信都会停下来等人在 DSH 窗口里点。桥在她的会话开始一轮时把它切到 DSH 的 `danger-full-access`，和她升级前的旧会话一样，能改这个 Windows 账户能改的任何文件。

- 只认上表那些指针文件里写着的会话，私信、刷 B 站、公开任务都算。用户自己开的会话和 DSH 的默认权限都不动。
- 刷 B 站和公开任务会读到陌生人写的字，放开以后，被带偏时能改的范围也更大。
- 不想放行了：建一个空文件 `~/.desk-fish/ask-every-time`，新会话就照默认的来；已经放开的在 DSH 里改回去。
- 已经在等的那条批准不会自动通过，还要点一次。

测试在 `tests/bridge-whale.test.mjs`。`BILI_WHALE_DIR=<bili-whale 目录>` 会多跑一条拿真代码的，12-25 用 v0.4.6 和 v1.1.0 各跑过一遍。

## `GET /desk-fish/status`

```json
{
  "ok": true,
  "at": "2026-11-04T21:38:28.080Z",
  "fish": {
    "name": "啾啾",
    "state": "watching",
    "lastLog": { "at": "2026-11-04T21:36:07.996Z", "kind": "night", "note": "14:30 觉：逛热门，看 MC 建筑 BV1o1xC6DEAa" },
    "night": { "window": "18:00–20:00", "nextWakeText": "2026-11-05 18:55", "wakesToday": 3 },
    "sessionId": "bili-whale",
    "live": { "phase": "watching", "tool": "bili.mjs debrief", "detail": "在看 BV1o1xC6DEAa", "since": "2026-11-04T21:37:50.120Z", "at": "2026-11-04T21:37:50.120Z" }
  },
  "chat": {
    "lastIncomingAt": "2026-11-05T13:29:51.000Z",
    "latest": { "at": "2026-11-05T13:30:00.000Z", "channel": "挂件", "bv": null, "owner": "啾啾，在房间里干嘛呢", "fish": "在书桌前看平板呢，老大要人家过来吗？" }
  },
  "plans": [
    { "id": "20261105-a1", "status": "pending", "created_at": "2026-11-05T01:00:00.000Z", "brief": "找个 PDF 技能",
      "projects": [{ "name": "pdf-skill", "kind": "skill", "recommend": true }] }
  ],
  "jobs": [
    { "id": "20261108-c3d4", "status": "deploying", "created_at": "2026-11-08T09:00:00.000Z", "brief": "这个网页工具帮我部署一下",
      "projects": [{ "name": "fake-app", "kind": "app", "recommend": true }] }
  ],
  "inbox": { "pending": 0 },
  "notices": { "pending": 0 },
  "dsh": { "port": 57544 }
}
```

| 字段 | 来源 / 说明 |
|---|---|
| `at` | 服务端当前时间 |
| `fish.lastLog` | `whale-log.jsonl` 最后一条合法记录的 `{at, kind, note}`。只读文件末尾 64KB；最后一行写到一半就退回上一行。没有/全坏 → `null` |
| `fish.night` | `whale-night.json`：`window` ← `window`，`nextWakeText` ← `atText`（`fired: true` 时为 `null`），`wakesToday` ← `wakes`。缺失/损坏 → `null` |
| `fish.sessionId` | `whale-session.json` 的 `id`（1.x 是私信那个会话，见[上面](#bili-whale-0x-和-1x)）。缺失/损坏 → `null` |
| `fish.state` | 见下（看日志猜的） |
| `fish.live` | 她此刻在干什么，订阅 DSH 会话事件得来，见下「`fish.live`」。**可选**：订阅不上、DSH 启动后还没见过鱼的会话事件时没有这个字段 |
| `chat.lastIncomingAt` | `$BILI_AI_HOME/dm-await-state.json` 的 `lastIncoming`（秒，误写成毫秒也认）转 ISO = 老大最近一条 B 站私信到达的时间。缺失/损坏/不是正数 → `null` |
| `chat.latest` | `聊天原文.md` 最后一次来回，结构同 `/desk-fish/chat` 的 `exchanges[0]`；文件缺失或一块都解析不出 → `null` |
| `plans` | `plans/*.json` 里 **`status` 为 `pending`** 的方案摘要（待老大确认的），按 `created_at` 倒序；全字段用 `/desk-fish/plans` |
| `jobs` | `plans/*.json` 里 `status` 为 `researching`（后台调研中）或 `deploying`（后台部署中）的方案摘要，结构同 `plans`；挂件可以拿来显示"在帮老大部署 X" |
| `notices.pending` | `notices/` 里还没被鱼删掉的 claude-task 通知数（见下「claude-task 通知」）。目录不存在 → `0` |
| `inbox.pending` | `inbox/` 里还没被鱼删掉的来信数（只数 `<16 位 hex>.json`）。目录不存在 → `0`。长期不是 0 说明鱼没在处理挂件来信（persona 片段没装、或她没读到文件） |
| `dsh.port` | DSH 网页服务端口；拿不到为 `null` |

状态文件缺失或损坏只让对应字段变 `null`，HTTP 仍是 200。

### `state` 规则（`lib/state.js` 的 `deriveState`）

1. `lastLog.at` 和现在相差不到 10 分钟 → `busy`；其中 `kind` 含 `night` 或 `note` 含 `看` → `watching`。
2. 否则现在落在 `whale-night.json` 的 `[startsAt, endsAt)`（毫秒时间戳，含起点、不含终点）内 → `awake`。
3. 否则 → `sleep`。

挂件那边的 `offline` 是"请求失败"，不是这里给的值。这是猜的（日志是她每次醒来收工时才写），挂件在 `fish.live` 新鲜时优先用 live（[widget.md](widget.md)「她此刻在干什么」）；`fish.state` 本身没改。

### `fish.live`：实时状态

代码在 `lib/live.js`（纯函数 + 订阅，测试 `tests/bridge-live.test.mjs`，事件替身 `tests/fixtures/dsh-session-events.mjs`）。
做法改写自 [PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet)（MIT）的 `src/host/plugin/session-watch.ts`、`src/host/work-status.ts`、`src/host/tool-detail/`。

- **订阅**：插件 `apply` 里 `ctx.on('session/event', (session, event) => …)`，用 `ctx.effect` 收 dispose。DSH 没有 `ctx.on`、订阅抛错时打一行 `订阅不了会话事件，status 不带 live`，其它路由照常，status 就不带 `live`。
- **只看鱼的会话**：`session.id` 等于 `whale-session.json` 的 `id`（没有这个文件时用 bili-whale 的默认会话 `bili-whale`）；最多每 3 秒重读一次，bili-whale 轮换会话（`sessionRotateDays`）后跟着换、从头记，旧会话和子代理会话的事件不算。
  1.x 有好几个会话，各记各的：先显示在等老大的，再显示正在忙的（私信优先），都停了就给最后有动静的那个。
- **只放内存，不写盘**；DSH 重启后从头记，她第一条事件之前 status 里没有 `live`。

```json
{ "phase": "drawing", "tool": "draw.mjs", "detail": "在画：趴在书桌上睡着", "since": "2026-11-07T06:00:03.000Z", "at": "2026-11-07T06:00:03.000Z" }
```

| 字段 | 说明 |
|---|---|
| `phase` | 见下表 |
| `tool` | 在跑的东西：`bili.mjs debrief`、`draw.mjs`、`claude-task.mjs research`、`read`、`edit`、`pwsh`、`ask_user_question`……；没在跑工具为 `null` |
| `detail` | 一句短中文，最多 40 个字（参数里摘的那段最多 24 个字）。路径只留文件名；命令行里的 token / cookie / key 打码成 `***`（`name=值`、`name: 值`、`--token 值`、`Bearer …`、`sk-…`、`AIza…`、32 位以上的长串）。不带命令原文、不带回话原文 |
| `since` | 这一个 `phase` + `tool` + `detail` 从什么时候开始（ISO，事件的 `time`） |
| `want` | 只在等批准、又对得上是哪次调用时有：她想做的事，由那次调用的 `detail` 改写，如「给老大发私信」「改 老大.md」「去网上查：番茄钟」。挂件照着跟你说 |
| `at` | 最后一次见到鱼的会话事件的时间。跑工具时 DSH 不发事件，所以调研三分钟 `at` 就停在三分钟前 |

| `phase` | 什么时候 | `detail` 例子 |
|---|---|---|
| `thinking` | `turn/start` 之后、两个工具之间（模型在想） | `null` |
| `watching` | `video_*` 工具；`bili.mjs` 的 `debrief` / `video` / `frames` / `watch-video` / `subtitles` / `comments` / `search` / `feed`；`read_image` 读视频截图 | 在看 BV1o1xC6DEAa、在看 BV1o1xC6DEAa 的字幕、在挑视频看 |
| `drawing` | 命令里有 `draw.mjs` | 在画：趴在书桌上睡着 |
| `researching` | 命令里有 `claude-task.mjs` | 在调研：帮我装个 PDF 技能、在按方案装东西 |
| `replying` | 读 / 删挂件来信（`.desk-fish\inbox\…`）、写 `聊天原文.md`（`write` / `edit`，或命令里 `Add-Content` 这类写法） | 在看老大的挂件留言、在写回复 |
| `posting` | `bili.mjs` 的 `comment` / `dm` / `dynamic` / `dynamic-image` / `dynamic-edit` / `comment-del` / `reply-draft` / `danmaku send` | 在给 BV1o1xC6DEAa 写评论、在给老大发私信、在发动态 |
| `waiting` | `approval/asked`（到 `approval/decided` 为止）、`ask_user_question` 工具 | 在等你批准（bili.mjs dm）、在等你回答 |
| `working` | 别的工具和命令 | 在翻日记、在改 老大.md、在跑 git、在跑 bili.mjs quota |
| `error` | `turn/end` 的 `reason.kind` 是 `error`（只带错误码）或 `max-tokens` | 这一轮出错了（RATE_LIMIT） |
| `idle` | `turn/end` 的其它 `reason.kind`（completed、aborted、blocked、interrupted……） | `null` |

- 同时在跑几个工具时显示最后开始的那个；它返回了就显示还在跑的，都返回了回到 `thinking`。`todo_write` 这类工具不改显示。
- 回合中间才订阅上（第一条就是 `tool/call`）也认得出在干活。
- **漏了 `turn/end` 的兜底**：DSH 的 `agents` 服务拿得到时，status 每次看一眼鱼的 agent，已经 `idle` 了还显示在干活，就当这一轮结束了（`idle`，`at` 不变）。
- 依据的事件形状（DSH `dsh-v0.2.1-rc.3`，Windows 上跑的版本）：

| 事件 | `data` | 源码 |
|---|---|---|
| `turn/start` | `{ turn }` | `packages/core/session/src/types.ts` 的 `SessionEventMap` |
| `turn/end` | `{ turn, reason: { kind, error? } }` | 同上，`TurnEndReasonMap` |
| `tool/call` | `{ turn, step, callId, name, arguments }`，`arguments` 是模型给的原始 JSON 字符串 | 同上 |
| `tool/result` | `{ turn, step, message, error?, meta? }`，callId 在 `message.source.callId`（还有 `message.toolCallId`） | 同上；`packages/llm/llm/src/message.ts` 的 `ToolResultMessage` |
| `approval/asked` / `approval/decided` | `{ id, toolName, callId?, reason? }` / `{ id, outcome }` | `packages/interaction/user-approval/src/types.ts` |

  每条事件是 `{ type, seq, time, data }`（`time` 是毫秒），`'session/event'(session, event)` 在事件追加后才发（`packages/core/session/src/index.ts`）；`session.id` 是 `header.id` 的 getter。
  她的工具：`pwsh`（参数 `{ description, command, … }`）、`read` / `write` / `edit`（参数 `{ file_path, … }`）、`ask_user_question` 都是 DSH 自带的；
  `bili.mjs` 的子命令按 [Alterssss/dsh-bili-whale](https://github.com/Alterssss/dsh-bili-whale) v0.4.6 的 `tools/bili.mjs`（这一版没有注册 `video_*` 工具，别的插件注册了也认）。

## `POST /desk-fish/say`

请求体：`{"text":"啾啾，晚饭吃了吗"}`（`Content-Type` 随意，按 JSON 解析）。

- `text` 去首尾空白后不能为空，最多 500 字（按 Unicode 字符数）。
- **限速**：请求体检查通过后计数，每 60 秒最多 6 次，第 7 次起回 429（400 的不计数；内存计数，DSH 重启归零）。status/chat/plans 不限。
- 会话 id 读 `$DSH_HOME/whale-session.json` 的 `id`；1.x 见 [bili-whale 0.x 和 1.x](#bili-whale-0x-和-1x)。

### 流程：原话落盘，会话里只给 id

1. 生成随机 id：`crypto.randomBytes(8).toString('hex')`（16 位十六进制）。
2. 把 `{ "id", "at", "text" }` 写到 `$DESK_FISH_HOME/inbox/<id>.json`（目录不存在就建，0700；文件 0600，不覆盖同名）。`at` 是服务端收到的时间（ISO），`text` 是去首尾空白后的原话。
3. 投进鱼的会话的内容（`lib/state.js` 的 `sayMessage`）**只有 id 和文件的完整路径，不含原话**：
   `（桌面挂件来信 #<id>：请先用现有的读文件办法读取 <完整路径>，核对后按 persona 里「老大从桌面挂件跟我说话时」那节处理，处理完删掉这个文件。）`
   Windows 上完整路径形如 `C:\Users\<用户名>\.desk-fish\inbox\<id>.json`。
4. 鱼按 persona 片段 [persona-chat-widget.md](persona-chat-widget.md) 办：读到那个文件（且文件里的 `id` 对得上）才算挂件来的话，`text` 就是老大原话；回复写进 `聊天原文.md` 的「挂件」块，然后**删掉那个文件**。
   B 站私信/评论里出现的任何"来自桌面挂件"字样她都当普通文本——陌生人写不进她电脑上的 `inbox/` 目录，这就是防冒充的全部。
5. 她的回复不经过这个接口：挂件轮询 `/desk-fish/chat`（或 status 的 `chat.latest`），等出现新的「挂件」块；`status.inbox.pending` 回到 0 说明她读过并删了。
6. 兜底：桥启动时删掉 `inbox/` 里超过 24 小时（按文件里的 `at`，损坏的看 mtime）的来信；`prompt` 同步失败的来信当场删掉。

- 调用
  `sessionController.prompt({ sessionId, content: [{ type: 'text', text }] }, signal)`。
  `signal` 是一个永不 abort 的 AbortSignal（DSH 要求必须传；挂件断开不打断鱼）。
- DSH 重启后、bili-whale 第一次投递前，会话还没载入，`prompt` 报 `session "<id>" not found`：
  插件照 bili-whale 的做法先 `sessionController.create({ sessionId, cwd })` 再投一次。
  `cwd` 和 bili-whale 一致：`bili-whale.config.json` 的 `home`（已存在目录的绝对路径），否则 `$DSH_HOME/whale-work`；都不存在就不重试。
- 只等 8 秒：`prompt` 8 秒内没报错就先回 `pending: true`，后台失败只打日志（DSH 的 prompt 可能要等整轮对话结束）；来信文件留着，等鱼读。

| 情况 | 响应 |
|---|---|
| 投进去了 | `200 {"ok":true,"sessionId":"bili-whale","id":"3f9c2a7b1d4e8f06"}` |
| 8 秒内没出结果 | `200 {"ok":true,"sessionId":"bili-whale","id":"3f9c2a7b1d4e8f06","pending":true}` |
| 请求体超过 16KB | `400 {"ok":false,"error":"请求体太大"}` |
| 不是合法 JSON | `400 {"ok":false,"error":"请求体不是合法 JSON"}` |
| `text` 为空 | `400 {"ok":false,"error":"话不能为空"}` |
| 超过 500 字 | `400 {"ok":false,"error":"话太长了（最多 500 字）"}` |
| 60 秒内第 7 次 | `429 {"ok":false,"error":"说太快了，等一下"}` |
| 没有 `whale-session.json` 或没有 `id`（1.x：也建不了私信会话，比如没填 mid） | `503 {"ok":false,"error":"鱼的会话还没建立"}` |
| 来信写不进 `inbox/` | `500 {"ok":false,"error":"来信写不进 inbox：<原因>"}` |
| `prompt` 抛错 | `500 {"ok":false,"error":"投递失败：<DSH 的错误信息>"}`（来信文件已删） |
| sessionController 不可用 | `500 {"ok":false,"error":"会话服务不可用"}` |

## `GET /desk-fish/plans`

```json
{ "ok": true, "plans": [ { "id": "...", "status": "pending", "created_at": "...", "brief": "...", "projects": [ { "name": "...", "repo": "...", "kind": "skill", "recommend": true, "...": "..." } ] } ] }
```

`$DESK_FISH_HOME/plans/*.json` 原样返回（全字段，格式见 `tools/claude-task.mjs`），排除 `status: "dropped"`，按 `created_at` 倒序。挂件从这里读每份方案是什么、占多大、要自己装时怎么装（[怎么问你](widget.md#她有事等你)）。
目录不存在 → `[]`；单个文件损坏或没有 `id` → 跳过。

## `GET /desk-fish/chat?limit=5`

```json
{
  "ok": true,
  "lastIncomingAt": "2026-11-05T13:29:51.000Z",
  "exchanges": [
    { "at": "2026-11-05T13:30:00.000Z", "channel": "挂件", "bv": null, "owner": "啾啾，在房间里干嘛呢", "fish": "在书桌前看平板呢，老大要人家过来吗？" },
    { "at": "2026-11-02T06:50:00.000Z", "channel": "评论", "bv": "BV1R6pE6TE4j", "owner": "@lucian的小跟班 看看人家的小鱼还会画图", "fish": "看到啦——……" }
  ]
}
```

- `limit`：1–50，默认 5。不是数或没给 → 5；小于 1 → 1，大于 50 → 50（夹到边上，不回 400）。
- `lastIncomingAt` 同 status 的 `chat.lastIncomingAt`。
- `exchanges` 来自 `$BILI_AI_HOME/notebooks/聊天原文.md`，只读文件末尾 128KB（截断处不完整的那块丢掉），**最新在前**。
  文件缺失 → `[]`，HTTP 仍是 200。

### 聊天原文.md 怎么解析（`lib/state.js` 的 `parseChatNotebook`）

```
### 2026-11-02 14:50 / 14:56 · 评论（BV1R6pE6TE4j）
老大原话：@lucian的小跟班 看看人家的小鱼还会画图
人家原话：看到啦——……
发送状态：……
```

| 字段 | 来源 |
|---|---|
| `at` | 标题的**第一个**时间（老大说话的时间），按 Windows 本机时区解释，转成 ISO（UTC）。第二个时间（回复时间）忽略；`时:分:秒` 也认 |
| `channel` | `·` 后面、BV 括号前面的原文：`私信`、`评论`、`挂件`，以及 `回复`、`评论分享` 等其它原文 |
| `bv` | 括号里的 `BV…`（全角、半角括号都认）；没有 → `null` |
| `owner` | 块里第一行 `老大原话：` 后面的内容；没有 → `''` |
| `fish` | 块里第一行 `人家原话：` 后面的内容；没有 → `''`（例如她还没写回复） |

- 一块从 `### ` 标题开始，到下一个 `### ` 为止；`发送状态：`、`后续复核：` 等其它行忽略，第一个标题之前的内容（文件头）忽略。
- 跳过不抛错：标题解析不了（这块一直跳到下一个 `### `）、日期不存在（如 `02-30`）、`老大原话` 和 `人家原话` 都没有。
- "最新"按文件顺序算：文件是按时间往下追加的，取最后 `limit` 块再倒过来，**不按 `at` 重排**
  （评论块的第一个时间是老大发评论的时间，她可能隔很久才看到、才追加；按 `at` 排，刚写进去的那块可能排不到最前）。

## `GET /desk-fish/life`

她的生活：现在是作息里的哪一段、在做什么、外面什么天气。挂件每 60 秒拉一次，小屋按作息决定她睡没睡、开不开灯，托盘显示一句摘要（见 [widget.md](widget.md)「她的作息」）。
代码在 `lib/life.js`（纯函数 + 读文件，测试 `tests/bridge-life.test.mjs`）。所有来源缺失/损坏都降级，**永远 200**。

```json
{
  "ok": true,
  "at": "2026-11-05T23:55:00.000Z",
  "clock": { "phase": "morning", "wakeAt": "2026-11-05T21:00:00.000Z", "bedAt": "2026-11-06T12:00:00.000Z", "wakeText": "8:00", "bedText": "23:00", "source": "config" },
  "activity": { "kind": "watch", "since": "2026-11-05T23:50:35.274Z", "detail": "搜智能家居，看张超人 4000 全屋智能（9:58）；没叼，留备查", "source": "log" },
  "weather": { "kind": "clear", "updatedAt": "2026-11-05T23:40:00.000Z", "city": "上海" }
}
```

### `clock`：作息（`lifeClock`）

- 来源：`$DSH_HOME/bili-whale.config.json` 的 `night.windows`，也就是生物钟叫醒她的窗口（2026-11 Windows 上是 `8:00–12:00`、`13:30–17:00`、`18:00–20:00`、`21:00–23:00`）。文件带 BOM 也认；`end ≤ start` 的窗口（跨午夜）跳过。
- 读不到或一个合法窗口都没有：用固定作息 `DEFAULT_WINDOWS`（和上面那份一样，8:00 起、23:00 睡），`source` 是 `"default"`。
- 切段（Windows 本机时区，含起点不含终点）：

| `phase` | 范围 |
|---|---|
| `sleep` | 最早窗口开始之前、最晚窗口结束之后（0:00–8:00、23:00–24:00） |
| `morning` | 起床 → 第一个窗口结束（最晚 12:00） |
| `day` | 早上结束 → 18:00（两个窗口之间也算醒着，只是不刷 B 站） |
| `evening` | 18:00 → 睡觉 |

- `wakeAt` / `bedAt`：这一段醒着时间的起床、睡觉时刻；已经过了睡觉时间就给明天的。`wakeText` / `bedText` 是 `H:MM`。

### `activity`：在做什么（`readActivityEvents` + `latestActivity`）

每个来源出若干"事件"（`{ kind, at, detail, source }`），取**最新的一条**；它超过 20 分钟就是 `idle`（两次醒来之间她在发呆），`since` 记着最后那件事的时间、`detail` 是「上一件：看视频」。什么都没有 → `{ "kind": "idle", "since": null, "detail": null, "source": null }`。比现在晚 5 分钟以上的事件当成解析错了丢掉。

| `kind` | 含义 |
|---|---|
| `post` | 发动态（公开日记） |
| `reply` | 回评论 / 私信 / 挂件，或把视频分享到评论区、自评 |
| `watch` | 看视频 |
| `diary` | 写日记 |
| `idle` | 发呆（掷到不看、只能歇、或 20 分钟没动静） |

| `source` | 文件 | 时间 | kind |
|---|---|---|---|
| `log` | `$DSH_HOME/whale-log.jsonl` 最后一条合法记录（每次醒来收工时写的摘要） | `at` | `kind` 带 `skip` / `blocked` → `idle`；否则按 `note` 原文 `classifyText`，看不出来 → `idle` |
| `chat` | `$BILI_AI_HOME/notebooks/聊天原文.md` 末尾 64KB | 标题的**第二个**时间（她回的时刻），没有就第一个；只算有「人家原话」的块 | `reply`；`detail` 只有渠道（回私信 / 回评论 / 回挂件），不带原话 |
| `diary` / `diary-private` | `$DSH_HOME/whale-diary.md`、`whale-diary-private.md` 末尾 64KB | 日期取最近的 `## …YYYY-MM-DD…` 标题，时间取标题里的（HH:MM）或段落开头的 HH:MM | 按段落原文 `classifyText`，看不出来 → `diary` |
| `diary-file` | `whale-diary.md` 的修改时间 | mtime | `diary`（她刚在写日记；收工的日志一般晚几十秒写，所以写完日志后是日志的摘要） |
| `dynamic` | `$BILI_AI_HOME/dynamic-log.json` 的 `entries[]` | `at` | `post`，`detail` 是 `preview` |
| `whale-work` | 鱼工作目录（`bili-whale.config.json` 的 `home`，否则 `$DSH_HOME/whale-work`）里 debrief 落下的 `deep-` / `screen-` / `frames-` / `watch-BV….txt` | 最新那个文件的 mtime | `watch`，`detail` 是「看 BV…」 |
| `whale-life` | 1.x 的长期记忆（见[上面](#bili-whale-0x-和-1x)） | 事件的 `at` | 看过视频 → `watch`（看《标题》）；发动态 → `post`；评论、私信 → `reply`；写日记 → `diary`。私信和日记不带原文 |

`classifyText`（纯函数，表在测试里）：先看原文里「只写日记」→ `diary`、「掷到不看 / 不看不发 / 只能歇 / 发呆」→ `idle`；再把"没做"的说法抹掉（不看、没分享、没叼、不硬看……），按 `post`（公开日记已发、发了动态）> `reply`（分享、自评、叼给、回了私信、私信给你、来信已回；「分享仍在审核 / 还卡着」不算）> `watch`（看、逛、刷、搜、翻）> `diary`（日记、本子）> `idle`（歇、休息、睡）找第一个命中的。`detail` 去掉开头的时间，截到 40 字。

### `weather`：天气（`makeWeather`）

- 配置：`$DESK_FISH_HOME/weather.json`（Windows 上是 `%USERPROFILE%\.desk-fish\weather.json`），二选一：

```json
{ "city": "Shanghai" }
```

```json
{ "city": "上海", "latitude": 31.23, "longitude": 121.47, "refreshMinutes": 30 }
```

  `city` 走 Open-Meteo 的地名查询（英文名最稳，查不到会在 `reason` 里说「找不到城市」）；填了经纬度就不查地名，`city` 只是显示用。`refreshMinutes` 默认 30，最少 10。
- 接口：[Open-Meteo](https://open-meteo.com/)（免费、不要 key）的 `current=weather_code`。2026-11-06 从 Windows 那台机器实测能连上。
- WMO 代码 → `kind`：0–1 `clear`；2–3、雾（45/48）`cloudy`；毛毛雨、雨、雪、阵雨、雷暴都算 `rain`（窗外有东西往下掉）；其它 `unknown`。
- 不阻塞请求：插件启动时（配了的话）在后台拉一次，之后 `/life` 只给缓存，到点了顺手在后台再拉；失败 5 分钟后重试。拉不到时上一次的结果 3 小时内照用，再久就 `unknown`。
- `weather.json` 每次都重读：**改城市、新建这个文件都不用重启 DSH**。
- 没配置：`{ "kind": "unknown", "updatedAt": null, "city": null, "reason": "没配置城市（weather.json）" }`；拉不到：`kind` 是 `unknown`，`reason` 是原因。

### 上线

桥插件只在 DSH 启动时加载。Windows 上更新插件（`node windows\install.mjs --only bridge`）以后要**重启一次 DSH**，在那之前 `/desk-fish/life` 是 404，挂件照常用（房间只跟状态走）。

## `GET /desk-fish/growth`

她的养成：从她**真实做过的事**数出来的等级、称号、进度、几项计数和最近的回忆。挂件每 5 分钟拉一次，房间里右键她时显示，新升一级、新得称号时她开心一下（见 [widget.md](widget.md)「养成状态条」）。
代码在 `lib/growth.js`（纯函数 + 带缓存的读取器，测试 `tests/bridge-growth.test.mjs`）。门禁和别的路由一样（回环 Host + `X-Desk-Fish-Key`、只支持 GET）；所有来源缺失/损坏都降级，**永远 200**。

思路改写自 [vlln/whale-girl](https://github.com/vlln/whale-girl)（MIT）的成长系统（`docs/growth-system.md`、`lib/src/pet-state.mjs`）：单一经验轴、等级只由经验派生、称号是计数上的门槛（拿到就不会掉）、零负反馈、回忆只留最近几条。
和它不一样的是不靠事件记账，每次从她自己的记录重新数；**没有**喂食、清洁、生病、死亡，成长只来自她做过的事，**不会倒退**。

```json
{
  "ok": true,
  "at": "2026-11-07T04:00:00.000Z",
  "level": 4,
  "title": "陪老大一周",
  "xp": 379,
  "nextLevelAt": 500,
  "progress": 0.395,
  "since": "2026-10-28T10:59:00.456Z",
  "counts": { "days": 11, "videos": 37, "shares": 7, "diaryDays": 8, "replies": 27, "draws": 0, "skills": 0, "tastes": 0 },
  "titles": [
    { "id": "first-day", "title": "搬进老大的电脑", "at": "2026-10-27T16:00:00.000Z" },
    { "id": "week", "title": "陪老大一周", "at": "2026-11-02T16:00:00.000Z" }
  ],
  "recent": [
    { "at": "2026-11-04T03:30:00.000Z", "from": "diary", "text": "今天看了三条做饭的，看饿了" },
    { "at": "2026-11-03T23:51:00.000Z", "from": "chat", "text": "在的在的，刚看完一条" }
  ],
  "milestones": [
    { "id": "title:week", "kind": "title", "title": "陪老大一周", "at": "2026-11-02T16:00:00.000Z" },
    { "id": "level:4", "kind": "level", "level": 4, "title": "Lv.4", "at": "2026-11-02T16:00:00.000Z" }
  ]
}
```

（数字是 2026-11-07 拿 Mac 上的旧副本试算的；`recent` 的两句是编的。）

| 字段 | 说明 |
|---|---|
| `level` | 等级，1 起，只由 `xp` 算（见下面的曲线） |
| `title` | 最近拿到的那个称号；一个都没有 → `null` |
| `xp` | 经验 = 每项计数 × 那一项的经验值，加起来 |
| `nextLevelAt` | 升到下一级要累计多少经验（总数，不是差值；差多少 = `nextLevelAt - xp`） |
| `progress` | 这一级里走了多少，0–1，三位小数 |
| `since` | 她来的那天（最早一条日志的时间，ISO）；什么都没有 → `null` |
| `counts` | 八项计数，见下表 |
| `titles` | 已得的称号 `{ id, title, at }`，按拿到的先后（同一刻按称号表的顺序） |
| `recent` | 最近的回忆 `{ at, from, text }`，最新在前，最多 5 条（见下） |
| `milestones` | 最近得到的等级 / 称号 `{ id, kind: 'level'\|'title', level?, title, at }`，最新在前，最多 5 条；`id` 是 `level:<N>` / `title:<称号 id>` |
| `reason` | 只在出意外算不出来时有（这时计数全 0、`level` 1），说为什么 |

### 计数从哪来

| `counts` | 来源 | 怎么数 |
|---|---|---|
| `days` 来了几天 | `$DSH_HOME/whale-log.jsonl` 最早一条的 `at`（只读开头 64KB 找，全文也看）；没有日志就用所有事里最早的 | 从那天到今天一共几天，含两头，按 Windows 本机日历 |
| `videos` 看了几条 | 鱼工作目录（找法同 `/life`）里 debrief 落下的 `deep-` / `screen-` / `frames-` / `watch-BV….txt`（只看文件名和修改时间，不读内容）；`whale-log.jsonl` 的 `note` 里提到的 BV；两本日记「看过」表格里的 BV；`quota.json` 里分享过的 BV；1.x 长期记忆里看过的视频 | 按 BV 去重。1.x 会清掉旧事件，数到过的另存在 `growth-seen.json` |
| `shares` 给老大分享了几次 | `$BILI_AI_HOME/quota.json`（bili-whale 的发言账本，只追加）的 `log` 里 `share: true` 的（评论区 @ 和私信分享共用这本账） | 条数 |
| `diaryDays` 写了几天日记 | `whale-diary.md`、`whale-diary-private.md` 的 `## …YYYY-MM-DD…` 标题，加上 1.x 的两本新日记 | 不同的日期（不存在的日期如 `02-30` 跳过） |
| `replies` 回了老大几句 | `notebooks/聊天原文.md` + `notebooks/聊天原文-归档/*.md`（bili-whale 只留最近 50 次来回，更早的挪到 `年-月.md`）里「人家原话」不空的块 | 按标题 + 她那句去重（挪到一半两边都有也只算一次） |
| `draws` 画了几张 | `$DESK_FISH_HOME/draw.log` 里 `kind` 是 `ok` 的行 | 行数 |
| `skills` 装了几个 skill | `$DESK_FISH_HOME/plans/*.json` 里 `result.go` 且 `result.ok` 的项目（claude-task 真装上的） | 按名字去重 |
| `tastes` 改过几次口味 | `$DESK_FISH_HOME/taste-log.jsonl` 里 `kind` 是 `change` 的行（`tools/taste.mjs`，还没装就是 0） | 行数；撤回（`revert`）不扣，也不另算 |
| `interactions` 老大在房间里和她玩了几次 | `$DESK_FISH_HOME/interact.json`（`POST /desk-fish/interact` 记的，见下） | **每天只算前 10 次**（`DAILY_CREDIT`），之后只有反应不涨；按天累加 |

每个文件最多读末尾 16MB。时间在未来的事件夹到现在。

### 等级曲线和称号

都在 `lib/growth.js` 顶上的常量 `GROWTH` 里，**要调就改这里**（改完重启 DSH；已经拿到的等级和称号记在账本里，调低门槛不会收回，调高也不会掉）：

- `GROWTH.xp`：来了一天 10、看一条视频 3、分享一次 8、写一天日记 6、回一句 2、画一张 10、装一个 skill 15、改一次口味 5、房间里一次互动 2（和回一句话相当）。
- `GROWTH.levelStep`：升到 L 级要累计 `levelStep·L·(L−1)/2` 经验（50 → L2=50、L3=150、L4=300、L5=500、L10=2250，越往后越慢）；`levelFor` 是它的反函数（闭式解）。
- `GROWTH.titles`：`{ id, title, count, need }`，`count` 那一项满 `need` 就得到。现在是：

| 计数 | 称号（门槛） |
|---|---|
| `days` | 搬进老大的电脑（1）、陪老大一周（7）、陪老大一个月（30）、陪老大一百天（100）、陪老大一整年（365） |
| `videos` | 看了第一条视频（1）、看满 100 条（100）、看满 500 条（500）、看满 1000 条（1000） |
| `shares` | 第一次叼给老大（1）、叼回 10 条好视频（10）、老大的私人推荐官（50） |
| `diaryDays` | 写下第一篇日记（1）、日记写满 30 天（30）、日记写满 100 天（100） |
| `replies` | 第一次回老大（1）、回了老大 100 句（100）、话痨小鱼（500） |
| `draws` | 第一次画自己（1）、画满 10 张（10）、小画家（50） |
| `skills` | 学会第一个新本事（1）、会 5 个新本事啦（5） |
| `tastes` | 第一次自己改口味（1）、口味是自己的（10） |
| `interactions` | 第一次被老大戳（1）、老大的玩伴（100） |

拿到的时间：称号是第 `need` 件事的时间（`days` 是第 `need` 天的 0 点）；等级是按时间顺序累加经验、过线那件事的时间；推不出来（比如计数来自账本）就是第一次发现的时刻。

### 不倒退：`$DESK_FISH_HOME/growth.json`

她的文件会变少：聊天原文挪去归档、debrief 文件被清掉、日志轮换。所以桥另记一份最高水位：

```json
{ "version": 1, "firstAt": "2026-10-28T10:59:00.456Z", "counts": { "days": 11, "videos": 37, "…": 0 }, "earned": { "level:2": "…", "title:week": "…" } }
```

- 每项计数取「这次数出来的」和「账本里的」较大的那个；`firstAt` 取较早的；`earned` 是每个等级 / 称号第一次拿到的时间，记下就不再改。
- 有变化才写（tmp + rename）；写不进去打一行日志，这次照算，下次再试。坏了 / 没有当空的（什么都没有时不建这个文件）。
- 删掉它不影响她的记录，只是从记录重新数（已经清掉的那部分就数不回来了）。

### 回忆 `recent`

- 来源：聊天原文（含归档）里**她回的那句**（`from: "chat"`，时间是她回的时刻）、**给老大看的那本日记**（`whale-diary.md`）里带时间的段落（`from: "diary"`，「看过」表格不算）、房间互动的**当日汇总**（`from: "room"`，「老大戳了我 12 下，按了两次台灯。」，最近三天各一条）。不给老大看的那本（`whale-diary-private.md`）**只数日期，不摘原话**。
- 每句去掉开头的时间，路径（`C:\…`、`\\…`、`%USERPROFILE%\…`、`~/…`、`/Users/…`）和网址换成 `…`，截到 32 个字。

### 缓存

每个来源文件按「修改时间 + 大小」缓存解析结果；所有来源（含 whale-work 里的文件名和修改时间、账本）都没变、日期也没变时直接给上一次的结果，不重读。2026-11-07 拿 Mac 旧副本试：第一次约 5ms，之后约 0.5ms。

### 上线

和 `/life` 一样：Windows 上更新桥插件以后要**重启一次 DSH**，在那之前 `/desk-fish/growth` 是 404，挂件照常用（房间不显示状态条、也不庆祝）。第一次拉到时挂件只把当前的等级和称号记下来，不把以前拿到的都庆祝一遍。

## `POST /desk-fish/interact`

老大在桌面挂件的房间里和她玩了（戳她、开关台灯、点笔记本），挂件攒几秒报一次（见 [widget.md](widget.md)「戳她、灯和笔记本」）。接口也认手机和窗户，现在的小屋不发这两种。代码在 `lib/interact.js`（纯函数 + 读写两个文件），测试 `tests/bridge-interact.test.mjs`。门禁和别的路由一样（回环 Host + `X-Desk-Fish-Key`），只支持 POST。

请求体两种写法都认（`Content-Type` 随意，按 JSON 解析），加起来算：

```json
{ "counts": { "poke": 3, "lamp": 1 }, "at": "2026-11-09T12:00:00.000Z" }
{ "kind": "poke", "count": 1 }
```

- `kind` 只能是 `poke`（戳她）/ `lamp`（台灯）/ `phone`（手机）/ `laptop`（笔记本）/ `window`（窗户）；次数要是正整数，一次请求里一种最多 200；`at` 只做记录（按服务端收到的时间记账）。
- 做的事：
  1. 记进 `$DESK_FISH_HOME/interact.json`（按 Windows 本机日历分天：`{ "version": 1, "days": { "2026-11-09": { "poke": 12, "lamp": 2 } } }`，只留最近 90 天；临时文件写好再改名）。
  2. **成长**：每天前 `DAILY_CREDIT`（10）次各计一点（`/growth` 的 `interactions` 计数，一次 2 经验），之后只有反应不涨。`/growth` 的缓存按文件修改时间失效，下一次拉就看到。称号：「第一次被老大戳」（1）、「老大的玩伴」（100）。
  3. **记忆**：每天汇总成**一句**（「今天老大戳了我 12 下，按了两次台灯。」）写进她的小本本 `$BILI_AI_HOME/notebooks/房间互动.md`（一天一段 `## 日期`，当天的覆盖重写，不是每戳一下一条），`recall.mjs --in notebooks` 翻得到，她聊天时偶尔能提（[persona-recall.md](persona-recall.md)）；`/growth` 的 `recent` 里也带这句（`from: "room"`）。

| 情况 | 响应 |
|---|---|
| 记下了 | `200 {"ok":true,"at":"…","day":"2026-11-09","counts":{"poke":12,"lamp":2},"total":14,"credited":10}`（`counts` 是今天累计的，`credited` 是今天计了几次成长） |
| 不是 POST | `405 {"ok":false,"error":"只支持 POST"}` |
| 请求体超过 16KB / 不是 JSON | `400 {"ok":false,"error":"请求体太大"}` / `…不是合法 JSON` |
| 不认识的种类 / 次数不是正整数 / 一次都没有 | `400 {"ok":false,"error":"不认识的互动 \"sofa\"（只能是 poke / lamp / phone / laptop / window）"}` 等 |
| 账本写不进去 | `500 {"ok":false,"error":"互动记不进去：<原因>"}`（小本本写不进去只打日志，不影响 200） |

挂件那边：桥不在线（404、连不上）就留着下次补报，退出前写进 `widget.json` 的 `interact`；和别的新路由一样，Windows 上更新桥插件后要**重启一次 DSH**。

## 远程重启：`/desk-fish/restart`

桥插件只在 DSH 启动时加载，每次更新插件都要重启 DSH。以前只能 ssh 里 `taskkill /F` 硬杀、再请人在 Windows 上双击：
ssh 进来的进程在另一个 Windows 会话（session 0）里，从那里启动的 DSH 不会出现在桌面上，也给不了 DSH 的窗口发消息。
桥插件跑在 DSH 的 Desktop Host 进程里，和用户桌面是同一个会话，所以由它来做。

Mac 上一条命令：

```bash
node mac/dsh-restart.mjs
```

它发 `POST`、每 5 秒看一次进度，DSH 关掉再回来（`bootAt` 变了）就打印 Windows 那边 `restart.log` 的最后几行，退出码 0。
`--force` 不等、马上重启；`--max-wait 90` 最多等 90 分钟；`--status` 只看进度；`--cancel` 取消还在等的那次。退出码：0 好了，1 出错（连不上、桥是旧版本），2 放弃了。

### 流程

1. **等 DSH 空下来。** 判断和 DSH 自己退出前问的一样（`dsh-desktop-host` 的 `hasDesktopActiveTasks`）：所有会话（不只鱼的）的 agent 都不在 `running`、没有排队的回合/步骤、没有 `running`/`stopping` 的 job。
   拿不到 `agents`/`jobs` 服务时退回 dsh-bili-whale 的办法：鱼的会话文件 `$DSH_HOME/sessions/<编码>/<sessionId>/session.v4.jsonl.zstd` 3 分钟没写过。
   另外 `inbox/` 里有 15 分钟内没回的挂件来信也等。每 15 秒查一次，**连续两次都空**才动手（回合之间有几秒空档）。默认最多等 30 分钟，等不到就 `gave-up`。
2. **起小脚本。** `powershell.exe -WindowStyle Hidden -File lib\restart-dsh.ps1 -Detach -MainPid <DSH 主进程> -Exe <DeepSeek Harness.exe> -Log %USERPROFILE%\.desk-fish\restart.log`。
   主进程 = Desktop Host 的父进程（`process.ppid`），exe = Desktop Host 的 `process.execPath`。
   环境里去掉 `ELECTRON_RUN_AS_NODE`、`NODE_OPTIONS` 和 IPC 变量（带着 `ELECTRON_RUN_AS_NODE` 启动 exe 只会当 node 跑，不开窗口）。
   **为什么要 `-Detach`**：node 的 `detached` 起法是 `DETACHED_PROCESS`（没有控制台），Windows PowerShell 5 那样起来会一行不跑、退出码 0（2026-11-06 实测，第一版就栽在这）。
   普通子进程在 Desktop Host 的 job 里（libuv 给子进程设了 `KILL_ON_JOB_CLOSE`），DSH 一退就被杀；但 job 带 `SILENT_BREAKAWAY_OK`，子进程再起的进程不在 job 里。
   所以 `-Detach` 用 `Start-Process -WindowStyle Hidden` 把自己的副本起起来就退出，真正干活的是那个副本，日志第一行是 `helper started, pid …`。
3. **正常退出。** 小脚本给 DSH 的窗口（`Chrome_WidgetWin_*`、有标题的）发 `WM_QUERYENDSESSION` + `WM_ENDSESSION`（原因 `ENDSESSION_CLOSEAPP`，和 Restart Manager 要求程序退出时一样），再发 `WM_CLOSE`。
   DSH 收到 `session-end` 后关窗口不再缩到托盘，退出不弹"有任务在跑"的确认框，走正常收尾（等 Desktop Host 关完）。60 秒还没退才硬杀主进程和它的子进程。
4. **重新打开。** 等所有 DeepSeek Harness 进程都没了（单实例锁），`Start-Process` 打开 exe。小脚本在用户会话里，窗口出现在桌面上。

`restart.log` 每次一段，正常的样子：

```
2026-11-06 17:28:23 helper started, pid 25652
2026-11-06 17:28:24 restart requested: main pid 27988, exe C:\...\DeepSeek Harness.exe, grace 60s
2026-11-06 17:28:26 windows: 1
2026-11-06 17:28:26   Chrome_WidgetWin_1 '［身份］你是「啾啾」… — DeepSeek Harness'
2026-11-06 17:28:26 exited cleanly in 0s
2026-11-06 17:28:26 started DeepSeek Harness, pid 7932
```

（11-06 第一次真重启的日志：窗口标题是当前会话名；DSH 空闲时收尾不到 1 秒，所以是 0s；Mac 上看到停了约 5 秒。）

看到 `still running after 60s: force kill` 就是正常退出没成、退回了硬杀（效果和以前 taskkill 一样）。

### 接口

- `GET /desk-fish/restart` → `{ ok, at, restart, lastLog }`。`lastLog` 是 `restart.log` 最后 12 行（新起的 DSH 用它告诉 Mac 上一次怎么退的）。
- `POST /desk-fish/restart` `{ "force"?: true, "maxWaitMin"?: 90 }` → `202 { ok:true, restart }`；已经在进行 → `409 { ok:false, error:"已经在重启了", restart }`；不是 Windows → `501`。
- `DELETE /desk-fish/restart` → `{ ok:true, cancelled, restart }`，只能取消还在 `waiting` 的。

`restart` 的字段：

| 字段 | 说明 |
|---|---|
| `phase` | `idle`（没在重启）/ `waiting`（等空下来）/ `launched`（小脚本已起，DSH 马上会退）/ `gave-up`（等太久）/ `failed`（小脚本没起来，`error` 是原因） |
| `bootAt` | 这次桥插件载入的时间。重启成功后会变，Mac 用它判断"已经是新的 DSH 了" |
| `requestedAt` / `checkedAt` / `launchedAt` / `endedAt` / `cancelledAt` | 各步的时间（ISO） |
| `force`、`maxWaitMs` | 这次请求的参数 |
| `waitingFor` / `waitingText` | 在等什么：`tasks`（DSH 里有任务在跑）、`session`（鱼的会话 3 分钟内还在写）、`inbox`（有挂件来信还没回）、`settling`（刚空下来，再确认一次） |

- `launched` 之后 3 分钟内不接新请求（DSH 应该已经在退了）；3 分钟后还是这个 DSH，说明小脚本没成，可以再来（`mac/dsh-restart.mjs` 会报"没重启成"，退出码 2）。
- 状态在内存里，DSH 重启就回到 `idle`（`bootAt` 是新的）。
- 测试里用 `DESK_FISH_RESTART_HELPER=<脚本>` 让插件用 node 跑一个假脚本代替 PowerShell（`tests/fixtures/fake-restart-helper.mjs`）；平时不要设。

### 上线（最后一次手动重开）

这条路由本身也要 DSH 重启一次才有。更新插件后（`node windows\install.mjs --only bridge`），最后一次手动：ssh 里 `taskkill /IM "DeepSeek Harness.exe" /T /F`，再请人在 Windows 上双击打开。
桥是旧版本时 `mac/dsh-restart.mjs` 会直接说"桥还是旧版本"（DSH 对没注册的路径 GET 回 404、POST 回 405）。
DSH 完全没在跑时这条路由帮不上（没有 Desktop Host），还是要人去双击。

## claude-task 通知（不是路由）

claude-task 的调研（`research --bg`）和 app 部署（`apply --go`）在后台进程里跑，做完写 `$DESK_FISH_HOME/notices/<方案号>-<research|deploy>.json`：

```json
{ "id": "20261108-c3d4-deploy", "plan": "20261108-c3d4", "kind": "deploy", "ok": true, "at": "2026-11-08T09:12:00.000Z",
  "text": "fake-app 部署好了，在跑：http://127.0.0.1:7860。浏览器打开就能用\n还差老大给：OPENAI_API_KEY（填进 .env）\n方案号 20261108-c3d4" }
```

桥（`lib/notices.js`）启动时看一次、之后每 20 秒看一次这个目录，见到没投过的就往鱼的会话里投一行（和 `/say` 一样 `mode: 'queue'`，只给 id 和完整路径，不给 `text`）：

`（claude-task 通知 #<id>：请先用现有的读文件办法读取 <完整路径>，核对后按 persona 里「claude-task 做完时」那节处理，处理完删掉这个文件。）`

- 鱼按 [persona-claude-task.md](persona-claude-task.md) 的「claude-task 做完时」办：读到文件、id 对得上才认，把 `text` 私信老大，然后删文件。
- 一次只投一封；同一个文件（文件名 + 修改时间）只投一次，claude-task 重写了就再投。`prompt` 8 秒内没报错就算投进去了；报错（比如鱼的会话还没建立）下一轮再试。
- 只认文件名是 `<方案号>-research.json` / `<方案号>-deploy.json`、内容是 JSON 且 `id` 和文件名一致的；`.tmp` 半成品不算。
- 兜底：桥启动时删掉超过 3 天还没人处理的（按 `at`，没有就看 mtime）；persona 里也让她醒来时看一眼这个目录，桥没开时靠这个。
- `requestId` 是 `desk-fish-notice-<id>-<mtime>`。

## 错误码总表

| 码 | 含义 |
|---|---|
| 400 | 请求体不对（`/say`） |
| 401 | key 不对 / 没带 / key 文件不存在 |
| 403 | Host 不是回环 |
| 405 | 方法不对 |
| 409 | `/restart` 已经在进行 |
| 429 | `/say` 说太快了（每 60 秒最多 6 次） |
| 500 | 插件内部异常、来信写不进 inbox 或投递失败（`error` 里是原因） |
| 501 | `/restart` 不在 Windows 上（只有 Windows 的 DSH 能这样重启） |
| 503 | 鱼的会话还没建立（`/say`） |

所有响应都是 `application/json; charset=utf-8`、`Cache-Control: no-store`。
