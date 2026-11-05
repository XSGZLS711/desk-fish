# 在 Windows 上安装 claude-task

> 已并入 [windows-install.md](windows-install.md)：`node windows\install.mjs` 一条命令连桥插件、persona 一起装好。下面是手动步骤，留作参考。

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

- `research` 给 Claude Code 的工具只有搜索、读网页、`gh repo view`、`git ls-remote`，没有写文件和安装权限。
- `apply` 只会 `git clone` GitHub 仓库到 `~/.claude/skills/`，其它类型只打印命令。
- 没有主人的"装"，鱼不能跑 `apply --go`。这条写在 persona 里。
