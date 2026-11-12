# 给代码代理的说明（Codex 等）

desk-fish 把 Windows 上的 DSH 鱼（啾啾）接到 Mac 桌面。整体分工见 [README.md](README.md) 和 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。回复和注释用中文。

## 怎么跑

- 测试：`npm test`（node:test，Node 22 以上，零依赖，不需要 `npm install`）
- 语法检查：`npm run check`
- CI 跑的就是这两样，加上 `python3 -m py_compile`。交活前两样都要过。

## 测试放哪

| 被测代码 | 测试位置 |
|---|---|
| `tools/`、`mac/`、`windows/`、`packages/` | `tests/<名字>.test.mjs` |
| `apps/widget/`（挂件、房间页） | `apps/widget/test/<名字>.test.mjs`，替身在 `apps/widget/test/harness.mjs`，fixture 在 `apps/widget/test/fixtures/` |

文件头用一段中文注释说明测的是什么、用了哪些替身。写法照同目录里已有的测试。

## 补测试时的规矩

1. 只动测试文件和 fixture。不改被测的实现；觉得实现有 bug，写进报告，不要顺手修。
2. 不加依赖。只用 `node:test`、`node:assert/strict` 和 Node 自带模块。
3. 不碰真环境：不读写真的家目录（用临时目录配 `DSH_HOME`、`DESK_FISH_HOME`），不连网，不连 Windows 那台机器，不让时间和随机数决定结果（用 harness 里的可控时钟）。
4. 断言要验行为。不写恒真的断言，不把实现的输出原样抄成期望值。
5. 不动 `apps/widget/assets/` 下的图片和视频，不动 `docs/` 里的 persona 片段。
6. 在本机工作区里不 commit、不 push、不切分支，除非任务里明说。

## 交活时报告

- 改了哪些文件
- `npm test` 和 `npm run check` 的结果（失败就贴输出）
- 发现的实现问题，以及没覆盖到的情况
