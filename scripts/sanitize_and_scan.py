#!/usr/bin/env python3
"""脱敏与泄露扫描门禁脚本（纯标准库，无第三方依赖）。"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Dict, List, Pattern, Tuple

TEXT_EXTS = {
    ".json", ".md", ".yaml", ".yml", ".txt", ".html",
    ".js", ".mjs", ".ts", ".py", ".log", ".csv",
}

CREDENTIAL_PATTERNS: List[Tuple[str, Pattern[str]]] = [
    ("set_cookie_header", re.compile(r"Set-Cookie\s*:", re.IGNORECASE)),
    ("cookie_session", re.compile(r"Cookie\s*:\s*[^;\n]*session=", re.IGNORECASE)),
    ("bearer_token", re.compile(r"Bearer\s+[A-Za-z0-9\-_.]{12,}")),
    ("json_password", re.compile(r'"password"\s*:\s*"[^"]+"', re.IGNORECASE)),
    ("session_kv", re.compile(r"\bsession=[A-Za-z0-9\-_.]{16,}")),
]


def load_deny_list(path: str | None) -> List[str]:
    if not path:
        return []
    p = Path(path)
    if not p.exists():
        raise FileNotFoundError(f"Deny list not found: {path}")
    return [line.strip() for line in p.read_text(encoding="utf-8").splitlines() if line.strip() and not line.strip().startswith("#")]


def scan_directory(
    target: Path,
    canaries: List[str],
    deny_words: List[str],
    forbid_exts: List[str],
) -> Dict[str, object]:
    findings: List[Dict[str, object]] = []
    scanned_files: List[str] = []
    skipped_files = 0
    forbid_set = {e.lower() if e.startswith(".") else f".{e.lower()}" for e in forbid_exts if e.strip()}

    for file_path in sorted(target.rglob("*")):
        if not file_path.is_file():
            continue
        if ".git" in file_path.parts or "node_modules" in file_path.parts:
            continue
        rel = str(file_path.relative_to(target))
        if file_path.suffix.lower() in forbid_set:
            findings.append({"file": rel, "type": "forbidden_extension", "detail": file_path.suffix})
            continue
        if file_path.suffix.lower() not in TEXT_EXTS:
            skipped_files += 1
            continue

        scanned_files.append(rel)
        try:
            content = file_path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            skipped_files += 1
            continue

        for marker in canaries:
            if marker and marker in content:
                findings.append({"file": rel, "type": "canary_leak", "detail": marker})

        for word in deny_words:
            if word and word in content:
                findings.append({"file": rel, "type": "deny_list_leak", "detail": word})

        for name, pat in CREDENTIAL_PATTERNS:
            if pat.search(content):
                findings.append({"file": rel, "type": "credential_pattern", "detail": name})

    return {
        "target": str(target),
        "scanned_count": len(scanned_files),
        "skipped_count": skipped_files,
        "finding_count": len(findings),
        "passed": len(findings) == 0,
        "findings": findings,
    }


def sanitize_file(input_path: Path, map_path: Path, out_path: Path) -> None:
    mapping: Dict[str, str] = json.loads(map_path.read_text(encoding="utf-8"))
    text = input_path.read_text(encoding="utf-8")
    for raw, placeholder in sorted(mapping.items(), key=lambda kv: len(kv[0]), reverse=True):
        if raw:
            text = text.replace(raw, placeholder)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(text, encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description="Sanitize and scan deliverables for leaks.")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_scan = sub.add_parser("scan")
    p_scan.add_argument("--target", required=True)
    p_scan.add_argument("--canary", action="append", default=[])
    p_scan.add_argument("--deny-list", default=None)
    p_scan.add_argument("--forbid-ext", default=".har")
    p_scan.add_argument("--out", default=None)

    p_san = sub.add_parser("sanitize")
    p_san.add_argument("--input", required=True)
    p_san.add_argument("--map", required=True)
    p_san.add_argument("--out", required=True)

    args = parser.parse_args()
    if args.cmd == "scan":
        deny_words = load_deny_list(args.deny_list)
        forbid_exts = [x.strip() for x in args.forbid_ext.split(",") if x.strip()]
        res = scan_directory(Path(args.target).resolve(), args.canary, deny_words, forbid_exts)
        out_str = json.dumps(res, ensure_ascii=False, indent=2)
        if args.out:
            Path(args.out).write_text(out_str, encoding="utf-8")
        print(out_str)
        return 0 if res["passed"] else 1

    sanitize_file(Path(args.input), Path(args.map), Path(args.out))
    print(json.dumps({"sanitized": True, "out": args.out}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
