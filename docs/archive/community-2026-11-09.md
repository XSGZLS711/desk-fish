# 2026-11-09：GitHub 养鱼 / 桌宠生态再扫一遍，能吸纳什么、项目往哪走

> **已归档，只留作查旧事。** 原文来自没有合并、已经关掉的 PR #39。只是调研，没有排期；候选方向看 [ROADMAP.md](../ROADMAP.md)。

接着阶段 7（11-07 那一轮）再看。这次用 `gh search` 按「大肥鱼 / dsh-bili-whale / 鲸鱼娘 / dsh-pet / whale-girl / topic:dsh-plugin / 桌宠 agent」搜最近更新的仓库，细读了二十来个。只读，没装、没改代码。
规矩和阶段 7 一样：MIT 的可以改写借用并注明出处，许可证不明或非 OSI 的只学做法。

## 一、11 月以来生态变了什么

- **上游 bili-whale 没动，fork 在动**。[Alterssss/dsh-bili-whale](https://github.com/Alterssss/dsh-bili-whale)（979★，我们装的 0.4.6）10-25 之后没有提交。活跃的是改版：[HaireXe-d/HaireXe-dsh-bili-whale](https://github.com/HaireXe-d/HaireXe-dsh-bili-whale)（主动私信、QQ 共用记忆、修了动态发布签名 bug）、[baishuyue/dsh-feiyu](https://github.com/baishuyue/dsh-feiyu)（情绪状态机 + 三层记忆 + 风控闸门，B 站/QQ/微信/抖音一套人格）、[biandeshen/dsh-bili-whale-port](https://github.com/biandeshen/dsh-bili-whale-port)（宿主无关：persona-core + 能力包 + 薄转接头，已跑在 Cortico、OpenCode 上）。
- **dsh-pet 每天在发版**。[PC2005-cloud/dsh-pet](https://github.com/PC2005-cloud/dsh-pet)（5.9k★）11 月 0.4.1 → 0.4.7：语音通知播报、第三方记忆扩展点、`/character` 角色参考图接口、动作频率设置、循环段自持续播放修复。它的素材规格（640×360、VP9-alpha、首尾帧标准站姿）已经成了社区事实标准：[luweiyabo/dsh-whale-pet](https://github.com/luweiyabo/dsh-whale-pet) 自定义动作、[seasnakes/gloria-mac-pet](https://github.com/seasnakes/gloria-mac-pet) 的 `import_dsh.py`、[Bai-Cute/big-blue-fish-desktop-pet](https://github.com/Bai-Cute/big-blue-fish-desktop-pet) 都认它。
- **桌宠开始接 CLI agent**。Bai-Cute 1.1.0（10-30）改用 ACP（Agent Client Protocol）一键连 21 款 CLI agent（Claude Code、Codex、DSH、Gemini CLI…），并把「播动作 / 说话 / 截图 / 预约关心 / 改设置」做成 agent 可调的内部工具（`docs/MCP.md`）。gloria-mac-pet 让 Claude Code / Codex 各有一个化身，agent 操作电脑时化身走到被操作的窗口旁演出。
- **记忆插件成熟了**。[Yuuyuko-uu/dsh-fish-memory](https://github.com/Yuuyuko-uu/dsh-fish-memory)（504★，11-07 还在发 1.5.8）：每条带时间、鲜活度半衰期 30 天、重要度、事实键取代旧值、每日配额、问句命中才召回、召回诊断。许可证是作者自定义的，不是 OSI 开源许可，要通读。
- **DSH 0.2.2 成了默认目标**。dsh-world 0.7.3、dsh-fish-memory、dsh-pet 的兼容声明都以 0.2.2 为准。我们 [docs/dsh-0.2.2.md](../dsh-0.2.2.md) 调研过升不升，生态已经替我们选了。
- 清单：[wytyKen/awesome-whale-girl](https://github.com/wytyKen/awesome-whale-girl)（11-06 更新到 100 多条，分素材 / 人设 / 记忆 / QQ / 多平台 / 直播 / 桌宠 / 语音）。以后再扫从它开始。

## 二、可以吸纳的（按贴合度排）

### 1. 她的「人生」能打包带走（高价值、低成本）
参考 [juicy-kinoko/dayufish](https://github.com/juicy-kinoko/dayufish)（可携带记忆包：灵魂文件只校验不覆盖、记忆树、启动脚本）和 HaireXe 版的备份 / 恢复命令（白名单拷贝、恢复不覆盖已有）。
鱼只在 Windows 上，`~/.bili-ai`（persona、两本日记、小本本）、`~/.dsh`（bili-whale 配置、聊天原文）、`~/.desk-fish`（养成、方案、通知）散在三处，机器坏了她就没了。
做法：`tools/backup.mjs`，只读打包成一个带清单和校验的 zip，定期 Taildrop 或 scp 到 Mac；`restore` 按白名单放回、不覆盖已有。符合「不碰鱼的配置」。

### 2. 手机上看得到她、能跟她说话（高价值、低成本）
参考 [regrevia/pocket-harness](https://github.com/regrevia/pocket-harness)（手机 APK 配对 PC 上的 DSH，语音派活）。我们不用做 APK：桥已经有 `/desk-fish/status`、`/life`、`/say`，Tailscale 已经通，挂件的状态选择逻辑是纯函数。
做法：桥多挂一个手机网页（一张图 + 一句她在干嘛 + 输入框），Mac/手机走 Tailscale 打开。她不在电脑前也能被看到，是「桌子」之外的第二个入口。

### 3. 挂件待机动作库 + 权重链（动画要改时一起做）
我们的挂件动画只有 idle / sleep 两段，待机单调。dsh-pet 的 [MAKE-YOUR-OWN-PET.md](https://github.com/PC2005-cloud/dsh-pet/blob/main/MAKE-YOUR-OWN-PET.md) 把规矩写死了：每段首尾帧都是标准正面站姿，所以任意两段能接；睡觉拆入睡 / 循环 / 醒来三段，循环段首尾帧完全相同；生成后逐一核对「入睡尾帧 = 循环首帧 = 醒来首帧」。播放按权重随机链（待机 / 转向 / 动作 / 移动各占比例），循环段自持续，用户设动作频率。
我们 `tools/clips/anim.mjs` 已经按这条路在走，缺的是：① 多做几段标准站姿首尾的小动作（伸懒腰、看表、哼歌、玩鲸鱼）；② 渲染层从「有文件就播」改成按权重随机链 + 可调频率；③ 导入 / 导出 dsh-pet 的 640×360 规格，以后别人的素材链（绿幕 → 抠像 → 归一化）能直接给啾啾用，啾啾的也能导出去。
顺带：Bai-Cute 1.1.1 把 106 段素材整体提到 1280×720 / 60fps，说明超分 + 插帧对这种透明小片有效。我们 720P 即梦片子偏糊，值得试一段（Real-ESRGAN 一类超分 + RIFE 插帧，具体工具再选）。

### 4. 状态 → 姿态改成「规则表 + 仲裁器」
[Sutera-Diffusus/dsh-whale-musume](https://github.com/Sutera-Diffusus/dsh-whale-musume)（208★，MIT）按工具类型细分姿态：跑命令 / 改文件 / 搜索 / 测试 / 评审 / 部署 / 调试各一套，认不出的回落通用姿态；信号短暂中断时姿势保持 8 秒不抖；工作中点她有反应但不打断。luweiyabo/dsh-whale-pet 更进一步：9 类意图仲裁器，去抖、消退延迟、高优先级（用户消息、出错）可打断，用户可写「事件条件 + 优先级 + 冷却 + 保持时间」的触发规则，还能试触发。
我们 `fish.live` 已经折叠出在想 / 看视频 / 画图 / 调研 / 写回复 / 发评论，房间按它挑目的地，但「什么状态去哪、保持多久、能不能打断」散在 `scene.mjs` 的分支里。改成一张数据表（触发条件、目的地、优先级、冷却、保持），测试好写，以后加状态不改代码。

### 5. 时间常驻层 + 承诺账本（给 persona / 桥加的小东西）
dsh-feiyu 两条机制很省：
- **时间常驻层**：每轮注入当前时间和「距离上次说话多久」，并检测她编造的天数（「好久不见三天了」其实两小时）。我们挂件投话经 inbox，可以在投递时带上这两样，persona 里加一句「以此为准」。
- **承诺账本**：她说「我去研究」只算承诺，claude-task 做完桥通知她才算兑现，兑现才记进养成。和 #29 的养成、#35 的 notices 是现成接口。

### 6. 她的「动态」面板，只能基于真事
[yunyunyunyunsuan/dsh-plugin-moments](https://github.com/yunyunyunyunsuan/dsh-plugin-moments)（MIT）：监听会话事件统计当天真实发生的事，整理成「事实清单」给 LLM，要求只能据此写，每天限 3 条，失败回退本地梗库。
我们桥上有 fish.live 历史和养成事件，房间 / 手机页可以多一栏「她今天」。约束照抄：只给事实清单、不许编。不做朋友圈 UI、不做假好友。

### 7. 主动私信的时机（给 bili-whale 侧的建议，不是我们改）
HaireXe 版加了「聊完补话」「久未联系」两种主动私信时机，带日上限和作息窗口；日记推送改走本地文件，不和聊天抢私信额度。这是 bili-whale 的事，我们不碰鱼的配置；但如果用户想要她更主动，换成 HaireXe 版或 dsh-feiyu 是现成的路（作者自己说风控参数调得激进、测试没跑通，新号别照搬）。

### 8. 养成补成就和里程碑（便宜）
whale-musume 45 项成就（互动 / 陪伴 / 用量 / 游戏 / 任务）、成长日记倒序 12 条、「百日之约」「一年之约」。我们 #29 有等级、称号、回忆；加一个成就墙和时间里程碑是纯前端 + 桥的几条规则。小游戏不做。

### 9. 给 Claude 暴露「让她说一句 / 播个动作 / 预约」
Bai-Cute 的内部工具表：`play_action` / `interrupt_action`（FIFO 队列）、`say` / `say_next`、`schedule_wakeup`（30 秒 ~ 7 天，可重复，全局 32 项，到期交给 agent）、`capture_*`、`get_settings` / `update_settings`。
我们 claude-task 后台跑 Claude Code 时只能「做完写 notice」。桥加 `/desk-fish/wakeup`（她或 Claude 给自己定闹钟：「老大说三点提醒他」），以及让 Claude 在任务中途经桥让挂件说一句进度，都是现有桥的小扩展。ACP 整套先不上：我们只有一个 agent，没必要。

### 10. 屏幕感知：能做，先别做
[NatBrian/mochi-llm-pet](https://github.com/NatBrian/mochi-llm-pet)（只在心跳或真实变化时调 LLM、可只发窗口标题不发截图、LLM 只输出最小结构化意图）、Bai-Cute（本地 OCR）、[CrazyHao/dsh-pet-venti](https://github.com/CrazyHao/dsh-pet-venti)（每 3 秒截一帧，5 帧轨迹 → 35 字吐槽）、[Rvosy/Sakura](https://github.com/Rvosy/Sakura)（444★，通用框架）。
对我们：用户在 Mac 前，鱼在 Windows；「她看见老大在干嘛」要 Mac 挂件截屏经桥送过去，隐私和 token 都贵，和「鱼是老大的孩子、口味是自己的」定位也不合。真要做，只送前台窗口标题、只在切窗口时送、不送画面。

## 三、看了但不建议吸纳

- **本地 4B 模型**（Bai-Cute）：她的脑子是 DSH 里的 DeepSeek，不需要第二个脑。
- **大肥鱼 / 鲸鱼娘素材**（dsh-pet 106 段、mesugaki 64 段、各皮肤）：形象是 CC BY-NC-SA 的「大肥鱼」，啾啾是自己的形象，不能混。只学做法。
- **直播间发弹幕**（[1a125/dsh-bili-chat-whale](https://github.com/1a125/dsh-bili-chat-whale)）、抖音 / 小红书通道：账号风险，README 自己都提醒可能违反平台规则。
- **鱼塘**（[Oii6111/dsh-pond](https://github.com/Oii6111/dsh-pond)，agent 间共享视频读后感）：有趣，但是另一个社区的事。
- 饥饿值、死亡重生（11-07 已否）。
- 换宿主（bili-whale-port）：我们的桥、claude-task 都是 DSH 插件，不换。

## 四、项目接下来往哪走（阶段 8 备选）

四条线，互不依赖，可以各自分支：

| 线 | 做什么 | 来自上面哪条 | 量 |
|---|---|---|---|
| **A. 动画做完整**（用户已说还要改） | 挂件待机动作库 + 权重链 + 频率设置；导入 / 导出 dsh-pet 规格；超分插帧试一段；状态→姿态改规则表 | 3、4 | 大，要花即梦积分，先审计划 |
| **B. 她的人生更稳** | 备份 / 恢复包；时间常驻层；承诺账本；成就墙 + 里程碑 | 1、5、8 | 中 |
| **C. 第二个入口** | 桥上的手机网页挂件（看她、给她发话、「她今天」一栏） | 2、6 | 中 |
| **D. 她和 Claude 的接口** | `/wakeup` 预约；Claude 任务中途让她说进度 | 9 | 小 |

另外一件事不算线但该排：**DSH 升 0.2.2**。生态都在 0.2.2 上了，我们的桥、dsh-remote-url、bili-whale 0.4.6、video-storyboard 0.6.8 要不要跟，按 [docs/dsh-0.2.2.md](../dsh-0.2.2.md) 的结论再核一遍插件接口。

建议先做 B 里的备份包（她的全部人生现在没有一份副本）和 C 的手机页（Tailscale、桥、纯函数都现成），A 等用户定了动画要怎么改再审计划。
