# draw：让鱼用生图模型画图

鱼的 persona 里有「配图」和「公开日记」两节，允许她配一张"自己画的"图。以前没给她画图工具，她就自己写代码拿椭圆拼了一条鲸鱼。
`tools/draw.mjs` 把"画图"接到真正的生图模型上，固定带上她的形象（参考图 + 文字描述），画出来的就是她。

两种后端：

| provider | 怎么调 | 形象怎么保证 | 适合 |
|---|---|---|---|
| `gemini`（默认，有 key 就用） | Gemini 图片模型（Nano Banana）`generateContent`，和 `tools/gemini-edit.py` 同一套请求、同一个 key 文件 | **参考图**（她的 sprite）+ 文字 | 最像她；要能连 Google |
| `openai` | 任何 OpenAI 兼容的 `POST {baseUrl}/images/generations` | 只靠文字描述 | 国内直连的服务（火山 Seedream、智谱 CogView、SiliconFlow）或 OpenAI |

## 装

`node windows\install.mjs` 会把 `tools\draw.mjs` 和形象参考图（`apps\widget\assets\sprites-v2\idle.png` → `draw-ref.png`）复制到 `%USERPROFILE%\.desk-fish\tools\`，并把 [persona-draw.md](persona-draw.md) 追加进 persona。

### Gemini（推荐）

Mac 上已有 `~/.desk-fish/image-api.env`（一行 `GEMINI_API_KEY=...`，`tools/gemini-edit.py` 在用）。把这个文件原样带到 Windows 的 `%USERPROFILE%\.desk-fish\image-api.env`（scp，别经聊天软件），不用再建 `draw.json`：

```
scp ~/.desk-fish/image-api.env lushan-laptop:.desk-fish/image-api.env
```

默认模型 `gemini-3.1-flash-image`，1:1、1K。想改就建 `draw.json`：

```json
{ "provider": "gemini", "model": "gemini-3.1-flash-image", "aspect": "1:1", "imageSize": "1K",
  "refs": ["C:\\Users\\zhanshen\\.desk-fish\\tools\\draw-ref.png"], "dailyLimit": 6 }
```

`refs` 不写就用脚本旁边的 `draw-ref.png`；没有参考图就退回纯文字描述。
**前提是那台 Windows 能连 `generativelanguage.googleapis.com`**（国内要代理）；连不上就换下面的 openai 后端。

### OpenAI 兼容

```json
{ "baseUrl": "https://ark.cn-beijing.volces.com/api/v3", "apiKey": "...", "model": "doubao-seedream-4-0-250828",
  "size": "1024x1024", "dailyLimit": 6 }
```

| 服务 | baseUrl | model（举例） | 备注 |
|---|---|---|---|
| 火山方舟（豆包 Seedream） | `https://ark.cn-beijing.volces.com/api/v3` | `doubao-seedream-4-0-250828` | 国内直连 |
| 智谱 | `https://open.bigmodel.cn/api/paas/v4` | `cogview-4` | 国内直连，返回 url |
| SiliconFlow | `https://api.siliconflow.cn/v1` | `Kwai-Kolors/Kolors` | 国内直连 |
| OpenAI | `https://api.openai.com/v1` | `gpt-image-1` | 不认 `response_format`，脚本会自动去掉重试 |

model 名以各家文档为准。写了 `baseUrl` 又没写 `provider` 就当 openai；环境变量 `DESK_FISH_IMAGE_BASE_URL` / `DESK_FISH_IMAGE_API_KEY` / `DESK_FISH_IMAGE_MODEL` 优先级高于文件。

### 验证

```
node %USERPROFILE%\.desk-fish\tools\draw.mjs doctor
node %USERPROFILE%\.desk-fish\tools\draw.mjs "她趴在书桌上睡着了，旁边一杯茶" --dry
node %USERPROFILE%\.desk-fish\tools\draw.mjs "她趴在书桌上睡着了，旁边一杯茶"
```

最后一条真的会花钱，最后一行打印图片路径。Mac 上本地试：`DESK_FISH_HOME=<临时目录> DSH_HOME=<临时目录> node tools/draw.mjs ...`（临时目录里放 `image-api.env` 和指向 sprite 的 `draw.json`），别碰 Mac 上的旧副本 `~/.dsh`。

## 用

```
node draw.mjs "<画面描述>" [--out <png>] [--size WxH] [--no-character] [--force] [--dry]
node draw.mjs doctor
```

- 描述只写画面。脚本拼 prompt：gemini 有参考图时是「参考图里的角色就是啾啾（<character>）。保持…画一张新的图。画面：<描述>」，否则是「<character>\n画面：<描述>」。`--no-character` 什么都不拼。
- 默认形象文字写在脚本里的 `DEFAULT_CHARACTER`（Q 版、大头、深蓝长卷发、呆毛、鳍状头饰、黑裙白围裙带小鲸鱼）；`draw.json` 的 `character` 可覆盖。
- 图片写到 `%USERPROFILE%\.dsh\whale-work\draw\<时间>-<描述片段>.png`（`DSH_HOME` 可改），和 persona「配图」那节说的目录一致；返回 jpg/webp 就按内容改后缀。stdout 最后一行是完整路径，鱼直接给 `comment-pic.mjs` / `dynamic-post.mjs` 的 `--pic`。
- 一天最多 `dailyLimit` 张（默认 6，按 `draw.log` 里成功的条数算），超了退出码 4，`--force` 越过。
- 退出码：2 参数错、3 没配置、4 到上限、5 接口失败 / 没拿到图。日志 `%USERPROFILE%\.desk-fish\draw.log`（JSON 行：ok / fail / limit）。`--size` 只对 openai 有效。
- 超时 180 秒（`DESK_FISH_IMAGE_TIMEOUT_MS`）。

## 边界

- key 只在 `image-api.env` / `draw.json`（或环境变量）里，`doctor` 不打印它；这两个文件都不进仓库。
- 描述由鱼（模型）写，脚本不做内容审查；persona 里规定了不画真人、别人的角色、带文字的图。Gemini 拒画时退出码 5 并带 finishReason。
- 参考图只给 Gemini；openai 后端的形象一致性靠文字，想更像就把 `character` 写具体。
