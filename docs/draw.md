# draw：让鱼用生图模型画图

鱼的 persona 里有「配图」和「公开日记」两节，允许她配一张"自己画的"图。以前没给她画图工具，她就自己写代码拿椭圆拼了一条鲸鱼。
`tools/draw.mjs` 把"画图"接到真正的生图模型上，固定带上她的形象（参考图 + 文字描述），画出来的就是她。

三种后端（`draw.json` 的 `provider`）：

| provider | 打到哪个端点 | 参考图怎么送 | 默认 baseUrl / model | 适合 |
|---|---|---|---|---|
| `seedream`（推荐） | 火山方舟 `POST {baseUrl}/images/generations` | JSON 的 `image` 字段，data URL 数组，最多 10 张 | `https://ark.cn-beijing.volces.com/api/v3` / `doubao-seedream-5-0-flash-260915` | 国内直连，带参考图，最像她 |
| `gemini` | `POST {baseUrl}/models/{model}:generateContent` | `inlineData`，和 `tools/gemini-edit.py` 同一套 | `https://generativelanguage.googleapis.com/v1beta` / `gemini-3.1-flash-image` | 要能连 Google；**现在预付额度用完了，真调会回 402** |
| `openai` | 有参考图：先 `POST {baseUrl}/images/edits`；接口不支持就退回 `/images/generations` | multipart 的 `image` 字段（多张用 `image[]`，和 OpenAI 官方 SDK 一样）；退回时不送 | 都要自己填 | OpenAI、其它 OpenAI 兼容服务 |

参考图默认是脚本旁边的 `draw-ref.png`（她的 sprite），`refs` 可以改；`doctor` 和 `--dry` 会打印「参考图 N 张 → POST <端点>」，先看这一行就知道这次送不送参考图。

## 装

`node windows\install.mjs` 会把 `tools\draw.mjs` 和形象参考图（`apps\widget\assets\sprites-v2\idle.png` → `draw-ref.png`）复制到 `%USERPROFILE%\.desk-fish\tools\`，并把 [persona-draw.md](persona-draw.md) 追加进 persona。剩下的就是选一个后端、把 key 放好。

### 火山方舟 Seedream（推荐）

1. 在火山方舟控制台建一个 API Key（「API Key 管理」），再把要用的 Seedream 模型开通（「开通管理」；没开通会报 `ModelNotOpen`）。菜单名以控制台为准。
2. 在 **Windows 本机**建 `%USERPROFILE%\.desk-fish\draw.json`：

```json
{ "provider": "seedream", "apiKey": "<方舟 API Key>", "dailyLimit": 6 }
```

只写这几项就行，其它用默认：`baseUrl` `https://ark.cn-beijing.volces.com/api/v3`、`model` `doubao-seedream-5-0-flash-260915`、`size` `2048x2048`、`watermark` `true`、参考图 `draw-ref.png`。写全了是这样：

```json
{ "provider": "seedream", "apiKey": "<方舟 API Key>",
  "baseUrl": "https://ark.cn-beijing.volces.com/api/v3", "model": "doubao-seedream-5-0-flash-260915",
  "size": "2048x2048", "watermark": true,
  "refs": ["C:\\Users\\zhanshen\\.desk-fish\\tools\\draw-ref.png"], "dailyLimit": 6 }
```

**key 放哪**（任选一个，从上往下优先）：

- 环境变量 `DESK_FISH_IMAGE_API_KEY`（对所有后端都管用）
- `draw.json` 的 `apiKey`（推荐，改了马上生效）
- 环境变量 `ARK_API_KEY`（方舟官方 SDK 也认这个名字）。`setx ARK_API_KEY "..."` 只对之后新开的进程有效，DSH 要重启一次鱼才看得到（Mac 上可以用 `mac/dsh-restart.mjs`）
- `%USERPROFILE%\.desk-fish\image-api.env` 里加一行 `ARK_API_KEY=...`（和 `GEMINI_API_KEY` 放同一个文件）

**key 别经聊天软件传**：不要发 B 站私信、不要发给鱼、也不要走微信 / QQ。要么在 Windows 上直接打开文件粘进去，要么在 Mac 上写好再 scp：

```
scp draw.json lushan-laptop:.desk-fish/draw.json
```

只配了 `ARK_API_KEY`（环境变量或 `image-api.env`）、没有 `draw.json` 也能画，会自动当 `seedream`。`baseUrl` 写的是 `volces.com` 的地址、又没写 `provider`，也当 `seedream`。

几点说明：

- 模型：`doubao-seedream-4-0-250828`、`doubao-seedream-4-5-251128`、`doubao-seedream-5-0-260128`、`doubao-seedream-5-0-lite-260128` 在 2026-11-24 下线，所以默认用 5.0 flash；想更细可以换 `doubao-seedream-5-0-pro-260628`。model 名以方舟模型列表为准，旧的 `draw.json` 里写着 4.0 的记得改。
- `size`：`2048x2048` 这样的宽 x 高（默认，方图），或者 `1K` / `2K` / `4K`（这种写法比例可能跟着参考图走）。不同模型允许的范围不一样，太小会 400。`--size` 可以临时改。
- `watermark`：方舟默认在右下角加「AI 生成」字样，脚本照这个默认。图要发到公开平台，留着更稳妥；不想要就写 `"watermark": false`。
- 参考图：5.0 pro / flash 最多 10 张，多了只送前 10 张（`doctor` 会提示）。多张时第一张放全身形象图，脸部特写之类放后面；prompt 里会写「以第一张为准」。
- 不发 `sequential_image_generation`（组图参数）：5.0 pro / flash 连 `"disabled"` 都会回 400。
- 方舟报错原样带错误码，比如 `HTTP 404 ModelNotOpen：…`，退出码 5；不会偷偷去掉参考图重试。

### Gemini

Mac 上已有 `~/.desk-fish/image-api.env`（一行 `GEMINI_API_KEY=...`，`tools/gemini-edit.py` 在用）。把这个文件原样带到 Windows 的 `%USERPROFILE%\.desk-fish\image-api.env`（scp，别经聊天软件）：

```
scp ~/.desk-fish/image-api.env lushan-laptop:.desk-fish/image-api.env
```

只有 `GEMINI_API_KEY` 时不用建 `draw.json`。默认模型 `gemini-3.1-flash-image`，1:1、1K。想改就建 `draw.json`：

```json
{ "provider": "gemini", "model": "gemini-3.1-flash-image", "aspect": "1:1", "imageSize": "1K",
  "refs": ["C:\\Users\\zhanshen\\.desk-fish\\tools\\draw-ref.png"], "dailyLimit": 6 }
```

`image-api.env` 里 `GEMINI_API_KEY` 和 `ARK_API_KEY` 都有、`draw.json` 又没写 `provider` 时，用方舟。
**前提是那台 Windows 能连 `generativelanguage.googleapis.com`**（国内要代理）；额度用完会回 402。

### OpenAI 兼容

```json
{ "baseUrl": "https://api.openai.com/v1", "apiKey": "...", "model": "gpt-image-1",
  "size": "1024x1024", "refMode": "edits", "dailyLimit": 6 }
```

有参考图（默认的 `draw-ref.png` 在就算有）时：

1. 先 `POST {baseUrl}/images/edits`，multipart：`model`、`prompt`、`n=1`、`size`，加上参考图文件。一张用 `image` 字段，多张每张都用 `image[]`（和 OpenAI 官方 SDK 一样）。不发 `response_format`（gpt-image-1 不认），回 url 也能下载。
2. 接口回 400 / 404 / 405 / 415 / 422 / 501，就当它不支持带图编辑，退回 `POST {baseUrl}/images/generations` 纯文字，prompt 换成文字形象前缀，输出里多一行「⚠ 参考图没送出：这个接口不支持 /images/edits（HTTP 404）…」，日志里 `refs` 是 0、`editsError` 记原因。401 / 403 / 429 / 5xx 不退回，直接报错。
3. 明知道这家不支持 edits，写 `"refMode": "none"`：不送参考图，直接走 `/images/generations`，省一次请求。

| 服务 | baseUrl | model（举例） | 备注 |
|---|---|---|---|
| OpenAI | `https://api.openai.com/v1` | `gpt-image-1` | 支持 edits；不认 `response_format`，纯文字时脚本会自动去掉重试 |
| 智谱 | `https://open.bigmodel.cn/api/paas/v4` | `cogview-4` | 国内直连，返回 url；不支持 edits 就会退回纯文字 |
| SiliconFlow | `https://api.siliconflow.cn/v1` | `Kwai-Kolors/Kolors` | 国内直连；同上 |
| 火山方舟 | — | — | 用上面的 `seedream`，别当 openai 配 |

model 名以各家文档为准。写了 `baseUrl` 又没写 `provider` 就当 openai（方舟地址除外）；环境变量 `DESK_FISH_IMAGE_BASE_URL` / `DESK_FISH_IMAGE_API_KEY` / `DESK_FISH_IMAGE_MODEL` 优先级高于文件。

### draw.json 字段

| 字段 | 默认 | 说明 |
|---|---|---|
| `provider` | 自动判断 | `seedream` / `gemini` / `openai` |
| `baseUrl` `apiKey` `model` | 见上面各节 | 缺哪个 `doctor` 会说 |
| `refs` | `["<脚本目录>/draw-ref.png"]` | 形象参考图，按顺序送；找不到的文件跳过；`[]` 就不送 |
| `refMode` | `edits` | `none`：哪个后端都不送参考图 |
| `size` | seedream `2048x2048`，openai `1024x1024` | gemini 不用这个 |
| `aspect` `imageSize` | `1:1`、`1K` | 只给 gemini |
| `watermark` | `true` | 只给 seedream |
| `dailyLimit` | `6` | 一天最多几张 |
| `character` | 脚本里的 `DEFAULT_CHARACTER` | 她长什么样，拼到每条描述前面 |

### 验证

```
node %USERPROFILE%\.desk-fish\tools\draw.mjs doctor
node %USERPROFILE%\.desk-fish\tools\draw.mjs "她趴在书桌上睡着了，旁边一杯茶" --dry
node %USERPROFILE%\.desk-fish\tools\draw.mjs "她趴在书桌上睡着了，旁边一杯茶"
```

`doctor` 里要看到 `✓ apiKey 已填（不显示）`、`参考图 1 张 → POST https://ark.cn-beijing.volces.com/api/v3/images/generations` 和 `✓ 可以画`。
最后一条真的会花钱，成功时倒数第二行是「✓ 画好了（…，带参考图 1 张，…）」，最后一行是图片路径。Mac 上本地试：`DESK_FISH_HOME=<临时目录> DSH_HOME=<临时目录> node tools/draw.mjs ...`（临时目录里放 `draw.json`，`refs` 指向 sprite），别碰 Mac 上的旧副本 `~/.dsh`。

## 用

```
node draw.mjs "<画面描述>" [--out <png>] [--size WxH] [--no-character] [--force] [--dry]
node draw.mjs doctor
```

- 描述只写画面。脚本拼 prompt：这次带参考图时是「参考图里的角色就是啾啾（<character>）。保持…画一张新的图。画面：<描述>」，不带时是「<character>\n画面：<描述>」。`--no-character` 什么都不拼。
- 默认形象文字写在脚本里的 `DEFAULT_CHARACTER`。啾啾是大头 Q 版，深蓝长卷发，头顶一根呆毛，戴白色荷叶边发箍，黑裙配鲸鱼图案白围裙。她唯一的一对耳朵是头部两侧的灰蓝至深蓝色鳍耳。脸颊两侧紧贴鬓发，不画人耳或第二对耳朵。有参考图时沿用原图中鳍耳的位置和比例，不设统一高度。自定义 `draw.json` 的 `character` 会完整覆盖默认描述，旧配置需单独核对。
- 图片写到 `%USERPROFILE%\.dsh\whale-work\draw\<时间>-<描述片段>.png`（`DSH_HOME` 可改），和 persona「配图」那节说的目录一致；返回 jpg/webp 就按内容改后缀。stdout 最后一行是完整路径，鱼直接给 `comment-pic.mjs` / `dynamic-post.mjs` 的 `--pic`。
- 一天最多 `dailyLimit` 张（默认 6，按 `draw.log` 里成功的条数算），超了退出码 4，`--force` 越过。
- 退出码：2 参数错、3 没配置、4 到上限、5 接口失败 / 没拿到图。日志 `%USERPROFILE%\.desk-fish\draw.log`（JSON 行：ok / fail / limit；ok 带 `provider`、`endpoint`、`refs`）。`--size` 对 openai / seedream 有效。
- 超时 180 秒（`DESK_FISH_IMAGE_TIMEOUT_MS`），每次请求单独算。

## 边界

- key 只在 `draw.json` / `image-api.env`（或环境变量）里，`doctor` 不打印它，报错和日志里出现 key 会换成 `***`；这两个文件都不进仓库。
- 描述由鱼（模型）写，脚本不做内容审查；persona 里规定了不画真人、别人的角色、带文字的图。Gemini 拒画时退出码 5 并带 finishReason。
- 参考图会整张发给生图服务（base64），`refs` 里别放不想外传的图。

## 依据

- 方舟请求格式：[图片生成 API](https://docs.volcengine.com/docs/ark/image-generation-api)、[Seedream 4.0–5.0 教程](https://docs.volcengine.com/docs/ark/seedream-4-0-5-0)、[模型下线公告](https://ark.volcengine.com/region:cn-beijing/docs/model-deprecation-notice)；字段对照官方 SDK [`volcenginesdkarkruntime/resources/images/images.py`](https://github.com/volcengine/volcengine-python-sdk/blob/master/volcenginesdkarkruntime/resources/images/images.py)。
- 本地参考图转 data URL、默认模型、水印：改写自 [zmengle/dsh-plugin-ark-image-gen](https://github.com/zmengle/dsh-plugin-ark-image-gen)（MIT）。
- edits 不支持就退回纯文字并说明：学自 [wzc520pyfm/gen-ai-pose-image](https://github.com/wzc520pyfm/gen-ai-pose-image)（澜姿），代码是自己写的。
- `/images/edits` 的 multipart 形状：OpenAI 官方 SDK `openai-python` 的 `images.edit`（列表用 `image[]`）。
