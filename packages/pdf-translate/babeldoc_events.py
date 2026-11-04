"""
babeldoc_events.py —— 用 BabelDOC 自己的命令行入口跑翻译，但把进度事件改成机器可读的行。

为什么不直接解析 babeldoc 的输出：它的进度是 rich 画的进度条，不在终端里就不刷新；
而 --quiet 模式只在最后打印 "✅ Translation complete" 和 "📄 <路径>"。
这里把 babeldoc.main.create_progress_handler 换成我们的版本：每个进度事件打印一行
    @@fish {"type": "...", "stage": "...", "overall": 12.3, "part": 1, "parts": 3}
其余行为（参数解析、配置文件、完成后打印输出路径）都原封不动走 babeldoc 自己的代码。

用法（在 BabelDOC 仓库目录里）：
    uv run --quiet python babeldoc_events.py --quiet --config babeldoc.toml --files x.pdf --output ~/Desktop ...
"""
import contextlib
import json
import sys

import babeldoc.main as bm


def _events_progress_handler(translation_config, show_log=False, compact=False):
    def handler(event):
        kind = event.get("type")
        if kind not in {"progress_start", "progress_update", "progress_end", "finish", "error"}:
            return
        out = {
            "type": kind,
            "stage": event.get("stage"),
            "overall": event.get("overall_progress"),
            "part": event.get("part_index"),
            "parts": event.get("total_parts"),
        }
        if kind == "error":
            out["error"] = str(event.get("error"))
        print("@@fish " + json.dumps(out, ensure_ascii=False), flush=True)

    return contextlib.nullcontext(), handler


bm.create_progress_handler = _events_progress_handler

if __name__ == "__main__":
    sys.argv[0] = "babeldoc"
    bm.cli()
