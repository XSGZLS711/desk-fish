# DSH 要不要从 0.2.1-rc.3 升到 0.2.2-rc.1（调研报告）

> 结论停在 2026-11-07。后来 Windows 上装的是 DSH 0.2.1-rc.5 和 bili-whale 1.1.0，现在的版本看 [STATUS.md](../STATUS.md)。

2026-11-07，只读调研。所有结论来自 GitHub 上的源码、upgrade guide、release 说明和第三方插件仓库，**没有在任何机器上装过或跑过 0.2.2**。标「待验证」的地方要在机器上确认一次。

## 结论

**现在不升，等 0.2.2 正式版。** 理由：

1. **升了大概率不坏，但对我们几乎没好处。** 桥、`dsh-remote-url`、bili-whale 0.4.6、video-storyboard 0.6.8 用到的宿主接口，两个版本之间逐字一样（见第 1 节）。可 0.2.2 新增的东西我们一样都用不上：
   - "更新第三方插件、热更新失败恢复旧版"只管从 npm 注册表装的包，我们用 `link:` 装的桥不在其列（第 2 节）；
   - subagent_oar 不适合替换 `claude-task research`（第 3 节）。
2. **想"改桥不重启 DSH"，不用升级。** 桌面版的 HMR 在 rc.3 里**已经开着**：改一下 profile 补丁文件的内容（比如加一行注释），或者在插件页把桥关了再开，DSH 都会把这次"重组"里磁盘上变了的插件代码换成新的。这段代码在 0.2.2 里没改。要在 Windows 上验证一次（第 2 节有步骤）。
3. **代价不小，回滚也没把握。** rc.5→0.2.2-rc.1 改了 8000 多个文件，而且还是预发布版。schedule 存储第一次写入就升成 v2，旧版打不开；0.2.2 里新建的普通 fork 会话，旧版可能当成坏日志拒绝读取。最麻烦的是 GitHub release 只放源码包，安装包只在 `download.deepseek.com` 上，旧版安装包还在不在我这里查不到（第 4 节）。

**现在就能做的**（不用升级）：在 rc.3 上按第 2 节验证一次桥的热替换。验证通过，以后改桥就不用重启 DSH 了，`/desk-fish/restart` 只在真要重启时才用。

---

## 0. 范围和来源

| | 版本 | 提交 / 日期 |
|---|---|---|
| Windows 上现在跑的 | `dsh-v0.2.1-rc.3` | `1f81c04`，2026-10-23 |
| 这次评估的 | `dsh-v0.2.2-rc.1`（预发布） | `66491b0`，2026-11-04 |
| 中间还有 | `dsh-v0.2.1-rc.4`、`rc.5` | rc.3→rc.5 只改了 388 个文件、几百行，大多是版本号 |

- 官方仓库 `deepseek-ai/deepseek-harness` 是镜像：搜不到 issue 和 PR，没有地方能看"0.2.2 出了什么事"。变更依据是两个 tag 之间的源码 diff，加上 `docs/upgrade-guide/` 里 rc.3 tag 之后新增的 55 份迁移说明。
- rc.3 的 tag 打在 release 分支上，比 master 落后。所以 `docs/upgrade-guide/v0.2.1-rc.1`、`rc.2` 目录里的迁移说明，实际上也是 rc.3 之后才进的（例如 Node ≥ 24.9：rc.3 的 `engines.node` 还是 `^22.19.0 || >=24.0.0`）。
- release 说明里写的"Cordis Core 4.1.0 / Loader 1.1.0 / Include 1.1.0"是 DSH 自己 vendored 包的版本号。对应的上游版本就是 brief 里说的 4.0.0-rc.11 / 1.0.0-rc.8 / 1.1.1（`vendor/README.md` 的表；rc.3 里是 rc.7 / rc.5 / 1.0.4）。

## 1. 插件接口改了什么、我们的四个插件会不会坏

### 1.1 Cordis（Core rc.7→rc.11、Loader rc.5→rc.8、Include 1.0.4→1.1.1）

改动集中在框架内部：service 的 provision 记录（`Impl` 从 `fiber` 改成 `ctx` + `dependents`）、shadow 和 def-site 的解析、配置访问统一成 raw / candidate / effective 三层、Loader 的 `EntryTree.write()` 改成 `commit(change)`、Include 改成日志式持久化。

我们用到的部分**都没变**：

| 我们用的 | rc.3 | 0.2.2-rc.1 |
|---|---|---|
| `inject: [...]` 数组写法 | ✓ | ✓ |
| `ctx.get(name)`：按名取服务，不受 inject 检查 | `reflect.get(name, strict=true)` | 同（mixin 列表 `['get','set','provide','accessor','mixin']` 没变） |
| `ctx.effect(() => () => {...})` | `effect(execute, label?)` | 同 |
| `cordis.patch.yml` 的 `- insert: [{ id, name }]` | ✓ | ✓ |

Loader 和 Include 的变化（upgrade guide `v0.2.2-alpha.2/cordis-loader-entry-trees`）只影响三类代码：继承 `EntryTree` 的、调 `applyEntryPatches` 的、靠 bundle 行运行时写回 `disabled: true` 来"自我禁用"的。我们三样都没有。

### 1.2 DSH 服务接口

| 接口 | 谁用 | 结论 |
|---|---|---|
| `ctx.webServer.register({ kind:'exact', path, handler })` | 桥、bili-whale | 不变。新增的 `{ resource }` 路由是额外加的写法，`handler` 照旧 |
| `ctx.webServer.getOrigin()` / `.port` | remote-url、桥 | 不变 |
| `ctx.sessionController.prompt({ sessionId, content, mode:'queue', requestId }, signal)` | 桥、bili-whale | 实现逐字一样；`SessionPromptRequest` 类型一样 |
| `ctx.sessionController.create({ sessionId, cwd })` | 桥、bili-whale | `SessionCreateRequest` 一样，"复用同名空会话"的语义一样 |
| `ctx.get('connection').authenticatedUrl(base)` | remote-url | 不变（`rpc-host.ts:198`） |
| `connection.requestRejection(req)` | bili-whale | 不变（`isTrusted` 两个版本都没有，bili-whale 本来就有兜底） |
| `ctx.get('agents').list()`、`ctx.get('jobs').list(id)` | 桥的 `/restart` 判断"空不空" | 不变；DSH 自己的 `hasDesktopActiveTasks` 逐字一样 |
| Desktop 收到 `session-end` 时跳过退出确认 | 桥的 `restart-dsh.ps1` | 不变（`main.ts` 的 `sessionEnding` 逻辑一样） |
| `resources\runtime\cli\bin\dsh.cmd` | `windows/install.mjs` 找 dsh | 不变 |

**插件兼容性检查。** DSH 在启动和重组时，会用插件的 `engines.dsh`（没写就看 `@deepseek-ai/dsh*` 的 peerDependencies）去比运行版本，比的时候带 `includePrerelease: true`（`packages/boot/app-boot/src/plugin-compatibility.ts`）。我们的桥和 remote-url 两样都没写，不参与检查。0.2.2 新增的 `dsh.bundle.platforms`，不写就当作支持所有平台。

### 1.3 rc.3 之后对插件作者的破坏性变更，以及和我们有没有关系

| 变更（upgrade guide） | 影响谁 | 我们 |
|---|---|---|
| 条件工具：`tools.register(def, { when })`；`system-prompt/assemble` 不再带 `tools`（`v0.2.1-rc.2/conditional-tools`） | 在提示词组装里增删工具的插件 | 无关（dsh-world 就是为这条改的） |
| 工具执行器拆成 `tool-executor-native/ptc`，`tools.mode`、`DSH_TOOLS_MODE` 作废（`tool-executor-plugins`） | 自定义组合、PTC 用户 | 无关 |
| `sessionProjections.register()` 改成异步（`session-projection-handles`） | 注册 projection 的插件 | 无关 |
| `session/created` 里不能再写会话（`session-store-writes`） | 监听会话创建并写入的插件 | 无关 |
| `webServer.renderIndex(html, peer)` 多一个参数（`webserver-index-peer`） | 渲染首页的插件 | 无关（我们只 `register`） |
| 定时任务改成宿主级管理，Session 绑定的 `update/delete` 删除（`schedule-remote-host-tasks`） | 调 `ctx.schedule` 的插件 | 无关（bili-whale 的生物钟是自己写的）；**但会影响回滚**，见第 4 节 |
| 官方 bundle 列表改从 `@deepseek-ai/dsh-official-bundles` 导出 | import 这些常量的代码 | 无关 |
| Node ≥ 24.9 | npm 装法、源码 | 无关：桌面版自带运行时 |
| `web_fetch` 不再拦截 loopback 和内网地址（`web-fetch-private-destinations`） | 靠它防模型访问内网的部署 | 和安全有关：鱼的模型从此能 fetch `127.0.0.1:57544`。桥要 `X-Desk-Fish-Key`，DSH 网页要 cookie/token，所以碰不到敏感接口；记一笔就行 |
| "Git 工作树"并进"变更请求与工作树"（`forge-worktree-entry`） | `dsh.profile.bundles` 里有 `@deepseek-ai/dsh-experimental-tool-worktree` 的 | 升级前要看一眼 Windows 的 profile，有就删掉 |

### 1.4 逐个插件的判断

| 插件 | 会不会坏 | 依据 | 仓库里和 0.2.2 相关的 issue / 提交 |
|---|---|---|---|
| **桥** `windows/dsh-desk-fish-bridge` | **不会** | 用到的接口见 1.1、1.2，全都不变；`agents` / `jobs` 不写进 inject、用时再 `ctx.get` 的做法照样能用 | — |
| **dsh-remote-url** | **不会** | 只用 `webServer.getOrigin` 和 `connection.authenticatedUrl` | — |
| **bili-whale 0.4.6**（tag `8b0009f`，10-25，和 main 是同一个提交） | **大概率不会** | 只用 `sessionController.create/prompt`、`webServer.register`、`connection.requestRejection`、`ctx.effect`，客户端用 `settings.section` 插槽，都不变。不注册工具、不碰 `system-prompt`、不用 DSH 的 schedule、没写 `engines.dsh`。找 node 用 `process.execPath` + `ELECTRON_RUN_AS_NODE`，和安装目录结构无关 | 没有。现在开着的 #64（扫码登录：宿主把裸 CJS 依赖 stub 成空对象，在 rc.5 上报的）和 #55（rc.3 回合被挡）都和 0.2.2 无关 |
| **video-storyboard 0.6.8**（`ce9f84b`） | **大概率不会；建议同时升到 0.6.9** | `ctx.tools.register(def)` 单参数照样支持，`ToolDefinition` 字段一样（只改了注释）；`attachments.saveImage`、`speechToText` 不变；peer `@deepseek-ai/dsh-tools >=0.1.0-rc.7` 在 includePrerelease 下满足 | 没有直接相关的。11-06 发的 **0.6.9** 修了一个社区实报：插件 `import('@deepseek-ai/dsh-tools')` 解析不到宿主打进 `app.asar` 的那份时，`apply` 吞掉异常，**一个工具都不注册**。0.6.9 内置了一份兜底的 `defineTool`。这和 0.2.2 没有直接关系，但宿主打包方式一变就可能踩到，升 DSH 时一起升更稳 |

**dsh-world 0.7.3 的线索**（`ce9af09`；适配提交是 `2a07d64`）。它为 0.2.2 改了四处：
1. 工作区工具改用 `tools.register(def, { when })`，并在 `turn/start` 和 `step/end` 时同步——因为 0.2.2 在组装提示词之前就选定了这一步的工具；
2. 补上 `LlmRequestPurposeMap` 的 `compaction` 声明（只影响类型）；
3. peer 范围加上 Cordis `~4.1.0`、Schemastery `~3.19.0`；
4. `engines.dsh` 加了 `|| >=0.2.2-rc.1 <0.3.0-0`，`dsh.compatibility` 记上 `"0.2.2-rc.1": "compatible"`。

第 4 条其实不是 DSH 非要的（DSH 比较时带 includePrerelease），是为了 npm 解析 peer 依赖。这四处我们的插件都不涉及。它的 NOTES 还写了"插件仍兼容原有 DSH 0.2.1"，说明作者也是两边都支持，没逼着升。

## 2. 热更新管不管我们这种装法

### 2.1 0.2.2 新增的"更新第三方插件包"：不管

插件管理器新增了 `updateBundle(name, version)`：先移除旧版、装上新版，装不上或起不来就把旧版装回去。但它只对 `listBundles` 标成 `updatable` 的包生效，条件是"以注册表 spec、用自己的包名保存的第三方 profile 依赖（不是 `npm:` 别名）、manifest 有 semver 版本、不带插件管理功能"（`packages/boot/plugin-manager/README.md`）。用 `link:` 或 `file:` 装的桥不满足，所以这个功能管不到我们。

### 2.2 HMR 的重组替换：管，而且 rc.3 就有

桌面版走 `runProfile`，会提供 `profileContext`。base bundle 里的 `dsh-hmr` 那一行是 `disabled: !!js "!ctx.get('profileContext')"`，`root: []`，所以**桌面版的 HMR 是开着的**，只是不监视源码目录。它监视三个文件（`packages/boot/hmr/src/index.ts`）：

- `%USERPROFILE%\.dsh\profiles\desktop\cordis.patch.yml`（profile 补丁，也就是我们固定端口 57544 的那个文件）
- `%USERPROFILE%\.dsh\cordis.patch.yml`（home 补丁，可能不存在）
- `%USERPROFILE%\.dsh\profiles\desktop\package.json`：只有 `dsh.profile.bundles` 变了才算

这三个文件的**内容**和上次不一样时，HMR 跑一次 `reconcileProfile()`。它把已加载的模块和磁盘逐个比较 inode、大小、修改时间，比较范围是 profile 目录，加上 `node_modules` 里所有符号链接（Windows 上是 junction）的目标目录。变了的模块被驱逐，用到它的插件停掉，重组时用新文件重新启动。网页**插件页**上的开关操作走的也是同一个 `reconcileProfile()`。README 原话："A package whose files changed in place, such as a linked package … takes effect without a restart at the next such recomposition"。

两种装法都在这个范围里：
- `link:`（`windows/install.mjs` 现在的做法）：`node_modules\dsh-desk-fish-bridge` 是指向 `%USERPROFILE%\.dsh\plugins\dsh-desk-fish-bridge` 的 junction，算"linked package target"；
- 复制进 `profiles\desktop\node_modules\<名>`、写 `file:` 依赖：文件在 profile 目录下面。

这段逻辑 rc.3 和 0.2.2 是同一份：`hmr/src/index.ts` 两版只差 21 行小修，README 一字不差。所以**不用升级就能用**。

### 2.3 怎么触发（rc.3 和 0.2.2 都一样；待在 Windows 上验证一次）

```powershell
cd desk-fish; node windows\install.mjs --only bridge
```

```powershell
node -e "require('fs').appendFileSync(process.env.USERPROFILE+'\\.dsh\\profiles\\desktop\\cordis.patch.yml', '\n# desk-fish reload '+new Date().toISOString()+'\n')"
```

第一条覆盖桥的文件（`link:` 装的不用重新 add）。第二条往 profile 补丁末尾追加一行注释。注释必须每次不一样，因为 HMR 比的是文件内容，只 touch 改时间不算。补丁文件有 2 秒的写入稳定窗口（`awaitWriteFinish`）。

过 3～5 秒后在 Mac 上验证：

```bash
K=$(cat ~/.desk-fish/bridge.key); curl -s -H "X-Desk-Fish-Key: $K" http://127.0.0.1:57544/desk-fish/life
```

成功的标志：
- DSH 日志里再出现一次 `[desk-fish-bridge] 路由已挂载：…`；
- 新加的路由能响应（比如现在 404 的 `/desk-fish/life`）。

不成功的标志：DSH 日志出现 `restart required: module-comparison` 或 `changed modules keep running their previous code until a restart`。这说明这台机器上的 Node 内部接口不支持替换模块，就退回去用 `node mac/dsh-restart.mjs` 重启。

备选触发方式：网页 → 插件页，把 `dsh-desk-fish-bridge` 关掉再打开。插件管理器的操作会直接调 `reconcileProfile()`，不用等文件事件。

注意：
- 新代码 import 失败或 `apply` 抛错时，旧桥已经停了，**不会自动回到旧版**，桥会离线。修好文件后再追加一行注释就行。所以第一次验证时要有人能看日志。
- 重组只重启"文件变了"的插件。补丁内容只多了一行注释、配置没变，所以 bili-whale、video-storyboard 不会被动到（前提是它们的文件这期间也没人改过）。
- 桥的 `ctx.effect` 清理函数会注销旧路由、停掉 restarter，新实例再重新注册。这一点现在的代码已经满足。
- 第一次验证通过以后，`docs/windows-install.md`、`docs/bridge-install.md` 里"插件只在启动时加载"的说法要改掉，`windows/install.mjs` 的 bridge 步骤也可以顺手追加这一行注释（本 PR 不改，留给编排会话）。

## 3. subagent_oar 能不能替掉 `claude-task research`

### 3.1 它是什么

两个实验性 npm 包：`@deepseek-ai/dsh-experimental-subagent-oar`（provider）和 `@deepseek-ai/dsh-experimental-tool-subagent-oar`（模型能调的 `subagent_oar` 工具）。它们不是 bundle，桌面版也不自带，要 `dsh plugin --profile desktop add` 两个包，再往 profile 补丁里 `insert` 行。provider 里嵌了 OAR 库（`@botiverse/oar@0.67.0`，DSH 打了本地补丁）。

Claude 的实际命令行（OAR `dist/runtimes/claude/launch.js`）：

```
claude -p --input-format stream-json --output-format stream-json --verbose --replay-user-messages
       --include-partial-messages [--dangerously-skip-permissions] --session-id <uuid>
       [--model] [--effort] <launchArgs 原样> [--add-dir …] [--mcp-config …]
```

DSH 的补丁规定：`launchArgs` 里有 `--permission-mode` 时就**不再加** `--dangerously-skip-permissions`。没有的话就默认 YOLO。

### 3.2 launchArgs 能不能固定同样的只读白名单

**能。** 写法：

```yaml
- insert:
    - id: subagent-oar-claude-research
      name: '@deepseek-ai/dsh-experimental-subagent-oar'
      config:
        runtime: claude
        providerName: oar-claude-research
        timeoutMs: 600000
        launchArgs:
          - --permission-mode
          - dontAsk
          - --allowedTools
          - WebSearch,WebFetch,Bash(gh repo view:*)
          - --disallowedTools
          - Read,Glob,Grep,Write,Edit,MultiEdit,NotebookEdit,Agent,Task,Bash(curl:*),Bash(wget:*),Bash(python:*),Bash(python3:*),Bash(node:*),Bash(gh api:*)
          - --max-turns
          - '40'
          - --max-budget-usd
          - '3'
    - id: tool-subagent-oar
      name: '@deepseek-ai/dsh-experimental-tool-subagent-oar'
      config:
        providers:
          claude: oar-claude-research
```

- 这份配置写在 profile 补丁里，模型只能选别名（`runtime: claude`），改不了参数。
- OAR 不允许 `launchArgs` 里出现它自己管的参数：`-p`、`--output-format`、`--input-format`、`--session-id`、`--resume`、`--json-schema` 等。白名单这几个参数不在其中。
- `--allowedTools` 是变长参数。OAR 后面跟的都是 `--` 开头的参数，不会被吞进去。
- 待验证：`--max-budget-usd`、`--max-turns` 在 stream-json 输入模式下是否照样生效。
- **一个坑**：哪天有人改配置时漏了 `--permission-mode`，就会变成 `--dangerously-skip-permissions` 全权限运行。DSH 只会一字不差地照配置执行，没有任何告警。

### 3.3 结果怎么回到鱼的会话

1. 鱼（DeepSeek 模型）在自己的 bili-whale 会话里调 `subagent_oar({ runtime, description, prompt, cwd? })`，工具**马上**返回 `started subagent <id>`，她的回合不会被挂住。
2. Claude 跑完后，DSH 的 subagent manager 往父会话投一条"settlement notice"：父会话空闲就用 `queue`（会**叫醒她开一个新回合**），在忙就用 `steer`（`packages/subagent/subagent/src/manager.ts` 的 `notifySettlement`）。
3. 内容只有 Claude 最后一条非空的根助手文本，或者停止原因加安全诊断信息。推理过程和工具调用都不进父会话。
4. 两种情况下结果会丢：
   - 父 Agent 对象已经换了（`if (parent !== activation.parent) return`），比如 DSH 重启过、会话被重新载入；
   - 子任务不落盘，DSH 一重启就没了。我们的 `/desk-fish/restart` 判断"空不空"只看 Agent 和 job，**看不到在跑的外部子任务**，等她回合结束、一空下来就可能把调研中途杀掉。

### 3.4 换了会丢掉什么

| 现在 `claude-task research` 有的 | 换成 subagent_oar 后 |
|---|---|
| 结构化方案 `~/.desk-fish/plans/<id>.json`（status pending/applied/dropped）、"方案号" | **没有**。只回一段文本。OAR 自己支持 `--json-schema`，但列在"受管参数"里不让从 `launchArgs` 传，DSH 的 provider 也没开放 `outputSchema`。要落盘就只能靠鱼自己解析文本 |
| 桥的 `/desk-fish/plans`、挂件的待确认角标、`apply --only 2,3`、"只 clone `https://github.com/<o>/<r>`"的校验 | 都以方案文件为输入，跟着没了 |
| 不可信字幕由**代码**处理：`--from` 由脚本自己读、按 60 KB 截断、转义 `<untrusted_subtitles>` 闭合标签再包进去 | prompt 由鱼自己拼，字幕要先进她的上下文、再由她按规矩包起来。防注入从代码保证退化成靠模型自觉 |
| `cost_usd`、`turns` 记进 `claude-task.log` | 花费不回传 |
| `CLAUDE_BIN` 改个命令就生效 | OAR 只认 **DSH 宿主进程**的 `OAR_CLAUDE_BIN`、PATH 上的 `claude`、`%USERPROFILE%\.local\bin\claude.exe`。Windows 上用的是 Claude 桌面版自带的 `claude.exe`，路径随版本变：要设用户环境变量、重启 DSH，Claude 桌面版一升级又得重来 |
| 继承当前环境 | DSH 会先删掉像密钥的环境变量和 `DSH_` 前缀的变量。如果 claude 靠 `ANTHROPIC_API_KEY` 认证，就得把 key 明文写进补丁的 `env`（走 `~/.claude` 登录则不受影响） |
| 只有鱼会用 | `subagent_oar` 是全局工具，主人自己的其它 DSH 会话也会看到 |

换来的好处：
- 不阻塞她的回合。现在 `research` 是 `spawnSync`，一到三分钟里 shell 工具一直挂着；
- 取消和超时由 DSH 统一管，进程树也会清干净；
- 不用自己拼 claude 命令行、解析 JSON。

另外，rc.3 里**已经有**官方的 `@deepseek-ai/dsh-subagent-claude-code`（基于 SDK，带固定版本的运行时）。它只能配 `permissionMode`，会读主人的 `~/.claude/settings.json`，不能加 allow/deny 列表，所以固定不了我们的白名单，同样不适合。

### 3.5 建议：不换，部分借用

- **不换**：方案文件这条链路（桥 `/plans` → 挂件角标 → 主人回"装 2" → `apply --only 2 --go`）是整个"帮我装"流程的骨架，subagent_oar 给不了；防注入也会变弱；还是实验性的。
- **可以借的**：
  1. 如果 `research` 挂住回合真成了问题，就在 `claude-task.mjs` 里学它的"马上返回 id、跑完再通知"：后台 `spawn` 出去、先写一个 `status: researching` 的方案文件，跑完更新文件，再经桥的 inbox 通知她。不依赖 DSH 版本。
  2. `resolveClaude()` 加上 OAR 的候选路径 `%USERPROFILE%\.local\bin\claude.exe`。以后 Windows 装了独立的 Claude Code CLI，就不用再跟着 Claude 桌面版的版本路径改。
  3. 等 subagent_oar 能透传 `outputSchema`、并且转正以后再看。

## 4. 结论：现在升、等正式版，还是不升

**等正式版**（正式版出来后，再看一周 bili-whale 和 video-storyboard 有没有新 issue）。理由见文首。

当前版本上要留意两件事：
- 桌面版每 10 分钟查一次 Nightly 更新源，**只提示、不自动下载**；但在左下角账号行点一下更新就开始下载。没决定升之前别点。
- 服务端可以下发"强制更新"策略（`mandatory-update-policy`）。真被强制了就按下面的步骤走。

### 4.1 要升时的步骤

0. **先确认回滚来源。** GitHub release 只有源码 zip/tar.gz 和 attestation。安装包在 `download.deepseek.com`：固定地址只有 `desktop/dsh-latest-windows-x64.exe`，带版本号的文件在 `dsh-desk/bin/win-x64/` 下，旧版还在不在没法确认（这次的云端环境访问不了这个域名）。手上没有 rc.3 安装包就别升，否则就得接受"回滚 = 只能再装最新版"。
1. **先在 Mac 上验证**（Mac 上有 DSH 桌面版，`docs/bridge-install.md` 有一套空白 `DSH_HOME` 自测流程）：Mac 装 0.2.2-rc.1，用临时 `DSH_HOME` / `DESK_FISH_HOME` / `BILI_AI_HOME` link 桥和 remote-url，把那份清单逐条跑一遍：401、403、status、plans、chat、say、429。再按 2.3 验证一次热替换。不要让 Mac 上的鱼醒来（不装 bili-whale，或者也用临时目录）。
2. **Windows 备份**（DSH 完全退出后）：
   - `%USERPROFILE%\.dsh\profiles\desktop\` 下的 `package.json`、`cordis.patch.yml`、`pnpm-lock.yaml`；
   - `%USERPROFILE%\.dsh\cordis.patch.yml`（如果有）；
   - `%USERPROFILE%\.dsh\storages\`（**schedule 存储第一次写入就升成 v2，rc.3 打不开，回滚必须恢复这份**）；
   - `%USERPROFILE%\.dsh\sessions\` 里鱼的会话目录、`bili-whale.config.json`、`whale-*.json`。
3. 看 `profiles\desktop\package.json` 的 `dsh.profile.bundles`：有 `@deepseek-ai/dsh-experimental-tool-worktree` 就按 `forge-worktree-entry` 的说明删掉。
4. 升级：DSH 内更新。它会先检查有没有任务在跑，跟桥的 `/restart` 用的是同一套判断。
5. 把 video-storyboard 升到 0.6.9。
6. **验证**，按顺序：
   1. DSH 日志里有 `[desk-fish-bridge] 路由已挂载：… /desk-fish/life /desk-fish/restart` 和 `[dsh-remote-url] 登录地址已写入`；
   2. `web-url.txt` 里是新 token，Mac 浏览器的 cookie 还能用；
   3. Mac 上 `curl` `/desk-fish/status`、`/life`、`/chat`；
   4. `/say` 发一句 → `inbox` 里有文件 → 她回到「挂件」块；
   5. bili-whale 设置页 `/dsh-bili/` 能打开，下一次生物钟唤醒准时，私信能发；
   6. 会话里能看到 video-storyboard 的工具（让她调一次 `video_help`）；
   7. 插件页没有 incompatible 警告；
   8. `node mac/dsh-restart.mjs --status`。

### 4.2 回滚

1. 退出 DSH，用 rc.3 安装包覆盖安装。
2. 恢复第 2 步备份的 `storages\` 和 profile 文件。
3. 0.2.2 期间新建的**普通 fork** 会话，rc.3 可能当坏日志拒绝读取（`independent-session-forks`）。别删、别改头，留着等以后再升。普通会话日志在 rc.3 之后只加了三种可选字段（action card 状态、skill 目录 `incomplete`、LiveShare 读者身份），旧版能读。
4. 我们的桥、remote-url、persona、claude-task 都不用动，这次升级没改它们。

## 5. 证据索引

- DSH：`git diff dsh-v0.2.1-rc.3 dsh-v0.2.2-rc.1`，重点看下面这些文件
  - `vendor/README.md`
  - `vendor/cordis/src/{reflect,fiber,utils}.ts`
  - `packages/host/webserver/src/index.ts`
  - `packages/api/session-controller/src/{index,types}.ts`
  - `packages/client/connection/src/rpc-host.ts`
  - `apps/desktop-host/src/update-tasks.ts`
  - `apps/desktop/src/main.ts`
  - `packages/boot/hmr/{README.md,src/index.ts}`
  - `packages/boot/plugin-manager/{README.md,src/index.ts}`
  - `packages/boot/app-boot/src/{plugin-compatibility,bundle-platform}.ts`
  - `packages/bundle/base/cordis.patch.yml`
  - `packages/experimental/{subagent-oar,tool-subagent-oar}/`
  - `packages/subagent/subagent/src/manager.ts`
  - `patches/@botiverse__oar@0.67.0.patch`
  - `docs/upgrade-guide/`（rc.3 之后新增的 55 份）
  - `docs/persistence-changes/`
- OAR：npm `@botiverse/oar@0.67.0` 的 `dist/runtimes/claude/{launch,launch-args,installation,environment}.js`（只下载阅读，没有执行）
- `Alterssss/dsh-bili-whale` `v0.4.6`（`8b0009f`）：`lib/{index,scheduler,session-delivery,client,node-runtime}.js`、`tools/lib/runtime.mjs`；issue #55、#63、#64、#67、#68
- `SAOS-3624/dsh-video-storyboard` `v0.6.8`（`ce9f84b`）的 `src/index.js`；`v0.6.9`（`c3e1bdf`）的 CHANGELOG
- `chenkezhen480/dsh-world` `v0.7.3`（`ce9af09`）、适配提交 `2a07d64`
- 本仓库：`windows/dsh-desk-fish-bridge/lib/{index,restart}.js`、`windows/dsh-remote-url/lib/index.js`、`windows/install.mjs`、`tools/claude-task.mjs`
