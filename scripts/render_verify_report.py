#!/usr/bin/env python3
"""独立验收报告渲染脚本（纯标准库）。"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List


def render_report(data: Dict[str, Any]) -> str:
    checks: List[Dict[str, Any]] = data.get("checks", [])
    all_passed = bool(checks) and all(c.get("status") == "通过" for c in checks)
    release_decision = "可放行" if all_passed else "不可放行"

    lines = [
        "# 独立验收报告",
        "",
        f"- **目标模块**：`{data.get('module', 'unknown')}`",
        f"- **构建版本 / Commit**：`{data.get('build_version', 'unknown')}`",
        f"- **夹具版本**：`{data.get('fixture_version', 'unknown')}`",
        f"- **执行时间**：`{data.get('executed_at', 'unknown')}`",
        f"- **复跑命令**：`{data.get('rerun_command', '')}`",
        "",
        "## 验收汇总",
        "",
        "| 用例 ID | 验收项 | 预期 | 实际 | 状态 | 证据路径 | 失败原因 |",
        "|---|---|---|---|---|---|---|",
    ]
    for c in checks:
        lines.append(
            f"| {c.get('id', '')} | {c.get('name', '')} | {c.get('expected', '')} | "
            f"{c.get('actual', '')} | {c.get('status', '待确认')} | "
            f"{c.get('evidence_path', '')} | {c.get('failure_reason', '-')} |"
        )

    lines.extend([
        "",
        "## 放行结论",
        f"- **放行判定**：**{release_decision}**",
        f"- **遗留问题**：{data.get('open_issues', '无')}",
        "",
    ])
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="Render markdown verification report.")
    parser.add_argument("--input", required=True)
    parser.add_argument("--out", required=True)
    args = parser.parse_args()

    data = json.loads(Path(args.input).read_text(encoding="utf-8"))
    md = render_report(data)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(md, encoding="utf-8")
    print(json.dumps({"rendered": str(out_path)}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
