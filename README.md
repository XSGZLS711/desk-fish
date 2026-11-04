# desk-fish

把 DeepSeek Harness 里那条鱼（啾啾，dsh-bili-whale）接到桌面上来：一张脸、两只手。

## 现状（2026-11-04）

| 东西 | 放哪 | 作用 |
|---|---|---|
| `windows/dsh-remote-url/` | Windows 的 DSH 插件 | 启动时把带 token 的网页登录地址写到 `~/.dsh/web-url.txt` |
| `mac/dsh-tunnel.py` + `mac/launchd/` | Mac，launchd 常驻 | 把 Mac 的 `127.0.0.1:57544` 转到 Windows 的 DSH（经 Tailscale） |
| `tools/claude-task.mjs` | Windows（鱼的手） | 主人在 B 站私信"帮我装 X 项目"，鱼调 Claude Code 调研出方案，主人回"装"再执行 |
| `docs/persona-claude-task.md` | 追加到 `~/.bili-ai/persona.md` | 教鱼什么时候、怎么用 claude-task |

鱼只在 Windows 上跑。Mac 上的 `~/.dsh`、`~/.bili-ai` 是旧副本，不要让 Mac 的鱼醒来。

## 网络

- Tailscale：Mac `100.80.26.89`，Windows `lushan-laptop` `100.79.219.19`
- Windows DSH 端口固定 `57544`（`profiles/desktop/cordis.patch.yml` 的 `webserver` 条目），`tailscale serve --tcp=57544`
- Mac 浏览器打开 `http://127.0.0.1:57544` 即 Windows 的 DSH；cookie 30 天，token 每次 DSH 重启会变

## claude-task

```
node claude-task.mjs research "<主人的话>" [--from 字幕文件]   只读调研，生成方案，打印给主人的摘要
node claude-task.mjs apply [id] [--only 1,3] [--go]           默认演练；--go 才真装；只自动装 skill 类
node claude-task.mjs list | show <id> | drop <id> | doctor
```

方案文件在 `~/.desk-fish/plans/`，日志在 `~/.desk-fish/claude-task.log`。
`apply` 只做一件事：把 GitHub 上的 skill 仓库 clone 进 `~/.claude/skills/`（多 skill 仓库会拆成独立目录）。
mcp / plugin 类只打印手动命令，不自动执行。

## 还没做

- Mac 桌面挂件（脸）
- PDF 翻译接线（挂件直接调 BabelDOC 的 tpdf）
- 从 Mac 往鱼的会话投话的桥插件
