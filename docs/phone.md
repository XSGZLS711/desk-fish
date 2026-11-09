# 手机页：手机上看她、给她发话（`/desk-fish/phone`）

不在电脑前时，以前只能靠 B 站私信联系啾啾。现在桥插件上多了一张网页：手机装了 Tailscale、登在同一个 tailnet 里，
浏览器打开 `http://100.79.219.19:57544/desk-fish/phone` 就能看她在干嘛、给她说一句。不做 APK，就是一张页；
参考的是 [regrevia/pocket-harness](https://github.com/regrevia/pocket-harness)（手机配对 PC 上的 DSH）的思路，代码没借。

| 浅色 | 深色 |
|---|---|
| ![手机页，浅色](img/phone-light.png) | ![手机页，深色](img/phone-dark.png) |

（2026-11-09 云端无头 Chromium 按 390×844 用 `scripts/phone-dev.mjs` 的样例数据截的。）

页面上从上到下：她的图（按状态换，连不上时灰掉）、名字、一句话（她此刻在干嘛）、一行作息和天气、养成一行（Lv.N · 称号 · 进度条 · 几项计数）、
最近 8 次来回（老大靠右、她靠左，带相对时间和渠道）、底部输入框 + 「发送」。右上角齿轮能换 key。

## 前提

- **手机**：装 [Tailscale](https://tailscale.com/download)，登同一个账号（和 Mac、Windows 同一个 tailnet），开着。
- **Windows**（鱼所在的机器）：
  - 已经 `tailscale serve --tcp=57544`（README「网络」一节；Mac 的隧道也靠它）。它把 tailnet 里打到 `100.79.219.19:57544` 的连接从本机回环转进 DSH，
    DSH 看到的对端地址是回环，只有 `Host` 头是 `100.79.219.19:57544`——所以桥的 Host 校验要认 tailnet 地址（见下「安全说明」）。
  - 桥插件已装且是**含手机页的这一版**：`node windows\install.mjs --only bridge` 再 `node windows\reload-bridge.mjs`（[windows-install.md](windows-install.md)「让 DSH 载入新的桥」）。
    旧版桥上 `/desk-fish/phone` 是 DSH 自己的 404。
- **Mac**：`~/.desk-fish/bridge.key` 已经和 Windows 那份一致（挂件能用就行）。

## 拿链接、传到手机、加到主屏幕

Mac 上：

```bash
node mac/phone-link.mjs
```

打印 `http://100.79.219.19:57544/desk-fish/phone#k=<key>` 和一行提醒。`--copy` 用 `pbcopy` 复制到剪贴板；`--host lushan-laptop.tailXXXX.ts.net` 换成 MagicDNS 名（没写端口补 57544）。

传到手机：**AirDrop**（Mac 上选中链接右键共享，或先存成备忘录）、或**备忘录 / 提醒事项同步**，都走自己的设备，不经别人的服务器。
**别发到微信、QQ、邮件这类聊天软件**——链接里带着 key。

手机上打开一次：页面读到 `#k=…` 就把 key 存进浏览器的 `localStorage`，并马上把地址栏里的 `#k=…` 抹掉（`history.replaceState`）；之后再打开 `http://100.79.219.19:57544/desk-fish/phone` 不用带 key。
打开过以后备忘录里那条可以删。

加到主屏幕：

- iPhone Safari：分享 → 「添加到主屏幕」。页面带 `apple-mobile-web-app-capable`，从主屏幕打开没有地址栏，图标是她开心的那张。
- Android Chrome：菜单 → 「添加到主屏幕」/「安装应用」。

注意：iOS 上从主屏幕打开的网页和 Safari 里的**不共用** `localStorage`。所以要么在 Safari 里打开带 key 的链接、再从 Safari 加到主屏幕（Safari 会把当前页连同存储一起带过去，iOS 17 起是这样；不行就第一次从主屏幕打开时点右上角齿轮贴一次 key），
要么直接从主屏幕图标打开后贴 key。贴 key 的小表单会用 `/desk-fish/status` 试一次：401 就显示「key 不对」。

## 页面怎么工作

- **轮询**：`/desk-fish/status` 每 15 秒，`/desk-fish/chat?limit=8` 每 30 秒，`/desk-fish/life`、`/desk-fish/growth` 每 60 秒。切到后台（`document.hidden`）就停，切回来立刻拉一次。
  请求失败只换成离线样式（图灰掉、名字旁红点、「连不上她的电脑」），不弹窗。
- **图**（`lib/phone-view.js` 的 `pickPicture`，和挂件一个口径）：`fish.live` 新鲜时（thinking / error 2 分钟内，跑工具 30 分钟内）看它——在看视频 / 画图 / 调研 / 发东西 / 在想 / 在忙 → `watch`，在回话 → `phone`，等你 / 出错 → `idle`；
  否则看 `fish.state`：sleep → `sleep`，watching / busy → `watch`；醒着且 `life.activity` 是看视频（20 分钟内）→ `phone`（她趴床玩手机）；别的 → `idle`。她刚回了你的话，开心 8 秒（`happy`）。
- **一句话**（`headline`）：`live.detail`（只取看视频 / 画图 / 调研 / 发东西 / 等你 / 出错这几个阶段）> 20 分钟内的日志 `lastLog.note` > 20 分钟内的 `life.activity.detail` > 按作息的固定话（睡着了 / 醒了，在刷 B 站 / 醒着，闲着呢 / 晚上，在刷 B 站）。最多 40 字。
- **作息一行**（`lifeLine`）：「晚上 · 窗外下雨 · 上海」；没配天气（`weather.json`）就只有作息段。
- **养成一行**（`growthLine`）：`Lv.N · 最近的称号`、进度条、前四项不为 0 的计数。
- **发话**：`POST /desk-fish/say`。送到了就清空输入框、显示「送到了，等她回」，这句先半透明挂在聊天流底下；之后每 5 秒看 `status.inbox.pending`，回到 0 且 `chat` 出现新块就刷新、显示「她回了」。
  `400` / `429` / `500` 把服务端的中文原样显示（话太长、说太快了、投递失败……）。她在 B 站那边的回复写进 `聊天原文.md` 的「挂件」块（和挂件来信同一个入口，persona 不用改）。
- 零依赖、不打包、不引任何外部脚本 / 字体 / 图标；不用 `eval`；所有请求都带 `X-Desk-Fish-Key`。深浅两套颜色跟系统 `prefers-color-scheme`。

## 安全说明

- **key 在链接的 `#` 后面**：浏览器不会把 `#` 后面的部分发给服务器，所以 Windows 那边的任何日志里都不会有它。但它会留在**手机浏览器的历史记录**（第一次打开的那条地址）和 **`localStorage`** 里。
  要清：Safari「设置 → Safari → 清除历史记录与网站数据」或只删这个网站的数据（设置 → Safari → 高级 → 网站数据）；Chrome「清除浏览数据」；页面右上角齿轮换 key 会覆盖存着的那份。
  手机丢了就在 Windows 上换 key（删掉 `%USERPROFILE%\.desk-fish\bridge.key`，桥下次启动重新生成；Mac 和手机都要重贴）。
- **只在 tailnet 里**：`tailscale serve` 只对自己 tailnet 里的设备开放。**别用 `tailscale funnel`**——那是公网，页面本身不查 key，谁都能打开（虽然看不到数据、发不了话，但没必要露出去）。
- **桥为什么认 tailnet 的 Host 还挡得住 DNS rebinding**：手机直接打开 `http://100.79.219.19:57544/…`，浏览器填的 `Host` 就是 `100.79.219.19:57544`，不是回环，所以桥的 Host 校验从「只认回环」放宽到「回环 + 自己的 tailnet」
  （`100.64.0.0/10`、`fd7a:115c:a1e0::/48`、`*.ts.net`、本机主机名）。DNS rebinding 时浏览器发的 `Host` 是攻击者的域名，不在这几类里，照样 403；`.ts.net` 的解析由 Tailscale 管，攻击者改不了。
  而且 Host 本来就是辅助栅栏，真防线是 key。全文见 [bridge-api.md「安全边界」](bridge-api.md#安全边界真正的防线是-keyhost-校验只是辅助)。
- **静态文件不查 key**：`/desk-fish/phone`、`app.js`、`view.js`、五张图。页面里没有秘密；它调的 API 一个不少地要 key。只注册这 8 条写死的路径，不做前缀匹配，拼不出目录穿越。
- **DSH 自己的网页仍然只能回环**：cookie 绑着 `127.0.0.1:57544`，手机上打开 `http://100.79.219.19:57544/` 登不进去，这是预期的；手机只用桥的这几条路由。

## 本地预览（开发用）

不碰 Windows、不联网，在 Mac 上过目页面：

```bash
node windows/dsh-desk-fish-bridge/scripts/phone-dev.mjs
```

它用 `node:http` 把桥插件挂起来（假的 DSH ctx），在临时目录里造一套样例数据（`whale-log.jsonl`、`whale-night.json`、`whale-session.json`、`bili-whale.config.json`、两本日记、`notebooks/聊天原文.md` 几块，`bridge.key` 固定 `dev`），
监听 `127.0.0.1:8787`，打印 `http://127.0.0.1:8787/desk-fish/phone#k=dev`。浏览器打开，发一句话，5 秒后她会假装回一句（写进样例的聊天原文、删掉 inbox 文件），能看到「送到了，等她回 → 她回了」。
`--home <目录>` 用真实数据目录（Mac 上 `~/.dsh`、`~/.bili-ai` 的旧副本也行：`--home ~`），`--port` 换端口。

浏览器里按 390 宽看（Chrome 设备模式选 iPhone）。要截图：`npx playwright screenshot --viewport-size=390,844 'http://127.0.0.1:8787/desk-fish/phone#k=dev' phone.png`（没装 playwright 就手截）。

## 测试

```bash
npm test              # 含 tests/bridge-phone.test.mjs、tests/phone-link.test.mjs
npm run check         # node --check 所有 JS，含 assets/phone/app.js
```

`tests/bridge-phone.test.mjs`：`isTrustedHost` 的表；假 DSH ctx 跑 `plugin.apply`，`/desk-fish/phone` 在 tailnet Host、不带 key 时 200 + HTML，`evil.com` 403，图的字节和 `apps/widget/assets/sprites-v2/` 一致，`/desk-fish/status` 在 tailnet Host 上照样要 key；
`lib/phone-view.js` 的纯函数全部表驱动（`activeLive` 的表和挂件 `tests/widget-state.test.mjs` 一样）。`tests/phone-link.test.mjs`：`DESK_FISH_HOME` 指到临时目录跑 `mac/phone-link.mjs`，`--copy` 用 PATH 里的假 `pbcopy`。

## 以后：语音、视频

用户的长期目标是越来越仿真的电子宠物，以后要在手机上给她发语音、通视频。这一步没做语音，口子留在：

- `assets/phone/index.html` 底部输入区里有一个 `#voice-slot`（现在宽度 0、没有按钮）。加录音键时把它的宽度改成 40px、放一个 `<button>`，用 `MediaRecorder` 录成 webm/m4a。
- 桥那边要新开一条 `POST /desk-fish/voice`（多部分表单或原始音频，落到 `$DESK_FISH_HOME/inbox/<id>.webm`，投进会话的还是只有 id 和路径，由她自己转文字），和 `/say` 同一套 key + 限速。
- 页面的其它部分不用动：图、一句话、聊天流都按现在的接口来；她的回复仍走 `聊天原文.md`。
- 浏览器拿麦克风要安全上下文：`http://100.x` 不是 `localhost`，`getUserMedia` 会被拒。到时候要么 `tailscale serve --https=…`（Tailscale 会签 `*.ts.net` 的证书，桥的 Host 校验已经认 `.ts.net`），要么在手机浏览器里把这个地址加进「不安全来源视为安全」。
