# 桥插件 API（dsh-desk-fish-bridge）

DSH 插件 `windows/dsh-desk-fish-bridge/` 在 DSH 自己的网页服务上注册三条路由，给 Mac 桌面挂件用，不开新端口。
地址就是 DSH 网页的地址：Windows 桌面版默认 `http://127.0.0.1:57544`，Mac 经隧道访问同一个端口。

安装见 [bridge-install.md](bridge-install.md)。

## 访问控制（三条路由都一样，按顺序检查）

| 检查 | 不通过 |
|---|---|
| 请求的 `Host` 是回环：`127.0.0.1`、`localhost`、`[::1]`（端口随意） | `403 {"ok":false,"error":"不受信任的来源"}` |
| 请求头 `X-Desk-Fish-Key` 等于 key 文件内容（两边都去首尾空白，空值算不匹配） | `401 {"ok":false,"error":"key 不对"}` |
| HTTP 方法 | `405 {"ok":false,"error":"只支持 GET"}`（或 `只支持 POST`） |

- 这几条路由**不用** DSH 的登录 cookie / `?token=`（挂件拿不到）。实测 DSH 不会替插件路由做登录校验（dsh-bili-whale 是自己在 handler 里调 `connection.requestRejection` 才有 401），所以本插件只靠回环 Host + key，不调 `requestRejection`。
- 回环 Host 栅栏挡 DNS rebinding；自定义请求头挡浏览器跨站请求（带它会触发 CORS 预检，本插件不回 CORS 头）。
- key 每个请求都重新读文件，换 key 不用重启 DSH。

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
| `DESK_FISH_HOME` | `~/.desk-fish` | `bridge.key`、`plans/*.json`（claude-task 的方案） |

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
  "plans": [
    { "id": "20261105-a1", "status": "pending", "created_at": "2026-11-05T01:00:00.000Z", "brief": "找个 PDF 技能",
      "projects": [{ "name": "pdf-skill", "kind": "skill", "recommend": true }] }
  ],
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
| `plans` | `plans/*.json` 里 **`status` 为 `pending`** 的方案摘要（待老大确认的），按 `created_at` 倒序；全字段用 `/desk-fish/plans` |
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
- 会话 id 读 `$DSH_HOME/whale-session.json` 的 `id`。
- 投给鱼的内容：`（来自桌面挂件的话，当作老大在私信里说的）\n` + `text`，调用
  `sessionController.prompt({ sessionId, content: [{ type: 'text', text }] }, signal)`。
  `signal` 是一个永不 abort 的 AbortSignal（DSH 要求必须传；挂件断开不打断鱼）。
- DSH 重启后、bili-whale 第一次投递前，会话还没载入，`prompt` 报 `session "<id>" not found`：
  插件照 bili-whale 的做法先 `sessionController.create({ sessionId, cwd })` 再投一次。
  `cwd` 和 bili-whale 一致：`bili-whale.config.json` 的 `home`（已存在目录的绝对路径），否则 `$DSH_HOME/whale-work`；都不存在就不重试。
- 只等 8 秒：`prompt` 8 秒内没报错就先回 `pending: true`，后台失败只打日志（DSH 的 prompt 可能要等整轮对话结束）。

| 情况 | 响应 |
|---|---|
| 投进去了 | `200 {"ok":true,"sessionId":"bili-whale"}` |
| 8 秒内没出结果 | `200 {"ok":true,"sessionId":"bili-whale","pending":true}` |
| 请求体超过 16KB | `400 {"ok":false,"error":"请求体太大"}` |
| 不是合法 JSON | `400 {"ok":false,"error":"请求体不是合法 JSON"}` |
| `text` 为空 | `400 {"ok":false,"error":"话不能为空"}` |
| 超过 500 字 | `400 {"ok":false,"error":"话太长了（最多 500 字）"}` |
| 没有 `whale-session.json` 或没有 `id` | `503 {"ok":false,"error":"鱼的会话还没建立"}` |
| `prompt` 抛错 | `500 {"ok":false,"error":"投递失败：<DSH 的错误信息>"}` |
| sessionController 不可用 | `500 {"ok":false,"error":"会话服务不可用"}` |

## `GET /desk-fish/plans`

```json
{ "ok": true, "plans": [ { "id": "...", "status": "pending", "created_at": "...", "brief": "...", "projects": [ { "name": "...", "repo": "...", "kind": "skill", "recommend": true, "...": "..." } ] } ] }
```

`$DESK_FISH_HOME/plans/*.json` 原样返回（全字段，格式见 `tools/claude-task.mjs`），排除 `status: "dropped"`，按 `created_at` 倒序。
目录不存在 → `[]`；单个文件损坏或没有 `id` → 跳过。

## 错误码总表

| 码 | 含义 |
|---|---|
| 400 | 请求体不对（`/say`） |
| 401 | key 不对 / 没带 / key 文件不存在 |
| 403 | Host 不是回环 |
| 405 | 方法不对 |
| 500 | 插件内部异常或投递失败（`error` 里是原因） |
| 503 | 鱼的会话还没建立（`/say`） |

所有响应都是 `application/json; charset=utf-8`、`Cache-Control: no-store`。
