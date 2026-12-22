# packages/pdf-translate

让挂件调 BabelDOC 翻译 PDF，拿到进度和输出文件。零依赖 Node ESM。

## 接口

```js
import { translatePdf } from 'packages/pdf-translate/index.mjs'
const { outputPath, log } = await translatePdf('/abs/path/paper.pdf', {
  onProgress: ({ stage, percent, message }) => {},  // percent 0–100 或 null；message 是中文阶段名
  skipTranslation: false,   // true = 离线模式，不碰任何 API（测试用）
  outputDir: '~/Desktop',   // 默认桌面
  signal,                   // AbortSignal，取消会杀掉子进程并 reject "已取消"
  extraArgs: [],            // 额外的 babeldoc 参数，例如 ['--auto-enable-ocr-workaround']
})
```

失败 reject 一个 `Error`：message 是中文一句话加最后 20 行日志，`error.log` 是完整日志。

CLI：

```bash
node packages/pdf-translate/translate.mjs <pdf> [--skip-translation] [--output <dir>] [--ocr]
```

## 参数来源

全部照用户日常用的 `~/.opencode/bin/tpdf`：在 BabelDOC 仓库目录里跑
`uv run --quiet babeldoc --quiet --config babeldoc.toml --files <pdf> --output <dir> --qps 4 --max-pages-per-part 15 --no-auto-extract-glossary --no-mono`。
服务商和密钥都在 BabelDOC 的 `babeldoc.toml` 里（gitignored），这里不碰。

唯一的差别：多加一个 `--progress-json`。BabelDOC 不画进度条，改成每个事件打印一行带 `"babeldoc_progress": 1` 的 JSON，
`finish` 事件里有输出文件的路径，格式写在它 README 的 Output Control 一节。
这是两个项目之间唯一的约定，这边不碰 BabelDOC 的内部代码。

BabelDOC 要用带 `--progress-json` 的版本（我们 `custom` 分支的最新版）。版本太旧时会直接提示去更新。

环境变量：`BABELDOC_DIR`（默认 `~/Projects/Large_Projects/BabelDOC`）、`UV_BIN`（默认 `uv`）。

## 输出文件

BabelDOC 在 `--no-mono` 下产出 `<名字>.zh.dual.pdf` 和/或 `<名字>.no_watermark.zh.dual.pdf`；
`pickOutput` 从 `finish` 事件里优先挑无水印的 dual。

## 测试

```bash
node --test "tests/**/*.test.mjs"
```

纯函数用例，以及用假 uv 核对命令行约定的用例，任何机器都跑；真跑 BabelDOC 的用例需要 `uv` 和 BabelDOC 目录，没有就自动跳过。
真跑用 `--skip-translation`，三页的 `tests/fixtures/sample-en.pdf` 约 16 秒，输出到临时目录。
