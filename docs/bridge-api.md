# 桥插件 API（dsh-desk-fish-bridge）

DSH 插件 `windows/dsh-desk-fish-bridge/` 在 DSH 自己的网页服务上注册四条路由，给 Mac 桌面挂件用，不开新端口。
地址就是 DSH 网页的地址：Windows 桌面版默认 `http://127.0.0.1:57544`，Mac 经隧道访问同一个端口。

安装见 [bridge-install.md](bridge-install.md)。

## 访问控制（四条路由都一样，按顺序检查）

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
- **真正的防线是 `X-Desk-Fish-Key`**：比较的是 sha256 的 `timingSafeEqual`，key 是 32 字节随机数。谁拿到 key 谁就能看状态、给鱼捎话；所以 key 只在 Windows 本机生成、手动带到 Mac，不经聊天软件、不进仓库（见 [bridge-install.md](bridge-install.md)）。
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
| `DSH_HOME` | `~/.dsh` | 鱼的状态文件：`whale-log.jsonl`、`whale-night.json`、`whale-session.json`、`bili-whale.config.json` |
| `DESK_FISH_HOME` | `~/.desk-fish` | `bridge.key`、`plans/*.json`（claude-task 的方案）、`inbox/<id>.json`（挂件来信，`/say` 写、鱼读完删） |
| `BILI_AI_HOME` | `~/.bili-ai` | 鱼的小本本：`dm-await-state.json`、`notebooks/聊天原文.md`（只读） |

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
    "sessionId": "bili-whale"
  },
  "chat": {
    "lastIncomingAt": "2026-11-05T13:29:51.000Z",
    "latest": { "at": "2026-11-05T13:30:00.000Z", "channel": "挂件", "bv": null, "owner": "啾啾，在房间里干嘛呢", "fish": "在书桌前看平板呢，老大要人家过来吗？" }
  },
  "plans": [
    { "id": "20261105-a1", "status": "pending", "created_at": "2026-11-05T01:00:00.000Z", "brief": "找个 PDF 技能",
      "projects": [{ "name": "pdf-skill", "kind": "skill", "recommend": true }] }
  ],
  "inbox": { "pending": 0 },
  "dsh": { "port": 57544 }
}
```

| 字段 | 来源 / 说明 |
|---|---|
| `at` | 服务端当前时间 |
| `fish.lastLog` | `whale-log.jsonl` 最后一条合法记录的 `{at, kind, note}`。只读文件末尾 64KB；最后一行写到一半就退回上一行。没有/全坏 → `null` |
| `fish.night` | `whale-night.json`：`window` ← `window`，`nextWakeText` ← `atText`（`fired: true` 时为 `null`），`wakesToday` ← `wakes`。缺失/损坏 → `null` |
| `fish.sessionId` | `whale-session.json` 的 `id`。缺失/损坏 → `null` |
| `fish.state` | 见下 |
| `chat.lastIncomingAt` | `$BILI_AI_HOME/dm-await-state.json` 的 `lastIncoming`（秒，误写成毫秒也认）转 ISO = 老大最近一条 B 站私信到达的时间。缺失/损坏/不是正数 → `null` |
| `chat.latest` | `聊天原文.md` 最后一次来回，结构同 `/desk-fish/chat` 的 `exchanges[0]`；文件缺失或一块都解析不出 → `null` |
| `plans` | `plans/*.json` 里 **`status` 为 `pending`** 的方案摘要（待老大确认的），按 `created_at` 倒序；全字段用 `/desk-fish/plans` |
| `inbox.pending` | `inbox/` 里还没被鱼删掉的来信数（只数 `<16 位 hex>.json`）。目录不存在 → `0`。长期不是 0 说明鱼没在处理挂件来信（persona 片段没装、或她没读到文件） |
| `dsh.port` | DSH 网页服务端口；拿不到为 `null` |

状态文件缺失或损坏只让对应字段变 `null`，HTTP 仍是 200。

### `state` 规则（`lib/state.js` 的 `deriveState`）

1. `lastLog.at` 和现在相差不到 10 分钟 → `busy`；其中 `kind` 含 `night` 或 `note` 含 `看` → `watching`。
2. 否则现在落在 `whale-night.json` 的 `[startsAt, endsAt)`（毫秒时间戳，含起点、不含终点）内 → `awake`。
3. 否则 → `sleep`。

挂件那边的 `offline` 是"请求失败"，不是这里给的值。

## `POST /desk-fish/say`

请求体：`{"text":"啾啾，晚饭吃了吗"}`（`Content-Type` 随意，按 JSON 解析）。

- `text` 去首尾空白后不能为空，最多 500 字（按 Unicode 字符数）。
- **限速**：请求体检查通过后计数，每 60 秒最多 6 次，第 7 次起回 429（400 的不计数；内存计数，DSH 重启归零）。status/chat/plans 不限。
- 会话 id 读 `$DSH_HOME/whale-session.json` 的 `id`。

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
| 没有 `whale-session.json` 或没有 `id` | `503 {"ok":false,"error":"鱼的会话还没建立"}` |
| 来信写不进 `inbox/` | `500 {"ok":false,"error":"来信写不进 inbox：<原因>"}` |
| `prompt` 抛错 | `500 {"ok":false,"error":"投递失败：<DSH 的错误信息>"}`（来信文件已删） |
| sessionController 不可用 | `500 {"ok":false,"error":"会话服务不可用"}` |

## `GET /desk-fish/plans`

```json
{ "ok": true, "plans": [ { "id": "...", "status": "pending", "created_at": "...", "brief": "...", "projects": [ { "name": "...", "repo": "...", "kind": "skill", "recommend": true, "...": "..." } ] } ] }
```

`$DESK_FISH_HOME/plans/*.json` 原样返回（全字段，格式见 `tools/claude-task.mjs`），排除 `status: "dropped"`，按 `created_at` 倒序。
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

## 错误码总表

| 码 | 含义 |
|---|---|
| 400 | 请求体不对（`/say`） |
| 401 | key 不对 / 没带 / key 文件不存在 |
| 403 | Host 不是回环 |
| 405 | 方法不对 |
| 429 | `/say` 说太快了（每 60 秒最多 6 次） |
| 500 | 插件内部异常、来信写不进 inbox 或投递失败（`error` 里是原因） |
| 503 | 鱼的会话还没建立（`/say`） |

所有响应都是 `application/json; charset=utf-8`、`Cache-Control: no-store`。
