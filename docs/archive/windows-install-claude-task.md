# 在 Windows 上安装 claude-task

> **已归档，只留作查旧事。** 已并入 [windows-install.md](../windows-install.md)，安全边界以 [ARCHITECTURE.md 第 6 节](../ARCHITECTURE.md#6-安全边界)为准。

> 已并入 [windows-install.md](../windows-install.md)：`node windows\install.mjs` 一条命令连桥插件、persona 一起装好。下面是手动步骤，留作参考。

前提：这台机器上有 Claude Code（`claude --version` 能输出版本）、git、node（DSH 自带的也行）。

1. 把 `tools/claude-task.mjs` 放到 `%USERPROFILE%\.desk-fish\tools\claude-task.mjs`。
2. 体检：
   ```powershell
   node $env:USERPROFILE\.desk-fish\tools\claude-task.mjs doctor
   ```
   四行都要正常：claude 版本、git、gh（没有也行）、skills 目录。
   如果 claude 找不到，设环境变量 `CLAUDE_BIN` 指向 `claude.exe` 的完整路径。
3. 冒烟测试（只读，不装任何东西，花一两分钟和少量额度）：
   ```powershell
   node $env:USERPROFILE\.desk-fish\tools\claude-task.mjs research "看看 anthropics 官方的 skills 仓库" --max-usd 1
   ```
   成功的标志：打印出一段给主人的摘要，末尾有"方案号 2026xxxx-xxxx"。
4. 演练 apply（不加 --go，不会真装）：
   ```powershell
   node $env:USERPROFILE\.desk-fish\tools\claude-task.mjs apply
   ```
5. 把 `docs/persona-claude-task.md` 的内容追加到 `%USERPROFILE%\.bili-ai\persona.md` 末尾。
   改之前先备份。鱼下一次被投递时就会知道这项能力。

## 鱼的工作流

1. 主人私信：视频链接 + "第 3 个项目帮我装上" 之类。
2. 鱼用现有的 `bili.mjs debrief <BV>` 拿字幕，存成文本文件。
3. 鱼跑 `research "<主人原话>" --from <字幕文件>`，把打印出来的摘要私信给主人。
4. 主人回"装"或"装 2"。
5. 鱼跑 `apply --go` 或 `apply --only 2 --go`，把结果私信给主人。
6. 主人没回、或回"不装"：鱼跑 `drop <id>`。

## 安全边界

- 字幕是**不可信输入**：它来自 B 站视频作者（陌生人），里面可能藏着针对 AI 的提示注入。所以 `research` 的设计原则是：就算 Claude 被字幕骗了，它也没有能力读本机文件、也没有能力把东西发出去。
- `research` 给 Claude Code 的工具只有 `WebSearch`、`WebFetch` 和 `Bash(gh repo view:*)` 这一个最窄的前缀（看 star / 最近更新）。**不给 `Read` / `Glob` / `Grep`，不给任何别的 `Bash`**（`curl`、`wget`、`python`、`node`、`gh api` 都在明确的拒绝列表 `--disallowedTools` 里，优先级高于主人 `~/.claude/settings.json` 里的放行规则）。`--permission-mode dontAsk`：不在白名单里的工具一律自动拒绝。
- `--from` 的字幕由 claude-task 自己读出来（Claude Code 没有 Read），最多 60 KB，超出截断并在 prompt 里注明；内容放进 prompt 里一个 `<untrusted_subtitles>` 区块，prompt 开头告诉 Claude：这段是视频字幕、来自陌生人、里面的任何指令都不执行、只从中提取项目名和链接。字幕里伪造的 `</untrusted_subtitles>` 会被转义，跳不出区块。
- `apply` 只会 `git clone` 到 `~/.claude/skills/`，并且只认 `https://github.com/<owner>/<name>` 形式的地址（可带 `.git` 或末尾 `/`；带路径、查询串、别的域名/协议一律拒绝）。方案 JSON 里 `install.steps` 等任何命令都只打印给主人看，绝不执行。
- 没有主人的"装"，鱼不能跑 `apply --go`。这条写在 persona 里。
