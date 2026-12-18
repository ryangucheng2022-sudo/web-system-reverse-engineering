#!/usr/bin/env python3
"""证据清单完整性与规则三态追溯校验脚本（纯标准库）。"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List, Set

REQUIRED_EVIDENCE_FIELDS = {
    "evidence_id",
    "scenario",
    "steps",
    "route_template",
    "role",
    "captured_at",
    "fixture_version",
    "sanitized_artifacts",
}


def load_json(path: Path) -> Dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def validate_all(manifest_path: Path, rules_path: Path, confirmed_path: Path | None) -> Dict[str, Any]:
    errors: List[str] = []
    manifest = load_json(manifest_path)
    rules_doc = load_json(rules_path)

    evidences = manifest.get("evidences", [])
    evidence_ids: Set[str] = set()
    base_dir = manifest_path.parent

    for idx, ev in enumerate(evidences):
        missing = sorted(REQUIRED_EVIDENCE_FIELDS - set(ev.keys()))
        if missing:
            errors.append(f"evidence[{idx}] missing fields: {missing}")
            continue
        eid = ev["evidence_id"]
        evidence_ids.add(eid)
        artifacts = ev.get("sanitized_artifacts") or []
        if not artifacts:
            errors.append(f"evidence {eid} has empty sanitized_artifacts")
        for rel in artifacts:
            if not (base_dir / rel).exists():
                errors.append(f"evidence {eid} artifact not found: {rel}")

    rules = rules_doc.get("rules", [])
    unconfirmed_count = 0
    observed_count = 0
    for r in rules:
        rid = r.get("rule_id", "<unknown>")
        status = r.get("status")
        if status not in {"observed", "inferred", "unknown"}:
            errors.append(f"rule {rid} invalid status: {status}")
            continue
        if status == "observed":
            observed_count += 1
            eids = r.get("evidence_ids") or []
            if not eids:
                errors.append(f"observed rule {rid} has no evidence_ids")
            for eid in eids:
                if eid not in evidence_ids:
                    errors.append(f"observed rule {rid} references unknown evidence_id: {eid}")
        else:
            unconfirmed_count += 1

    if unconfirmed_count == 0:
        errors.append("rules must keep at least 1 unconfirmed (inferred/unknown) rule to prove non-fabrication")

    confirmed_count = 0
    if confirmed_path is not None:
        c_doc = load_json(confirmed_path)
        for cr in c_doc.get("rules", []):
            confirmed_count += 1
            rid = cr.get("rule_id", "<unknown>")
            if cr.get("status") != "observed" or cr.get("confirmed") is not True:
                errors.append(f"confirmed-rules contains non-observed or unconfirmed rule: {rid}")

    return {
        "passed": len(errors) == 0,
        "evidence_count": len(evidence_ids),
        "observed_count": observed_count,
        "unconfirmed_count": unconfirmed_count,
        "confirmed_exported_count": confirmed_count,
        "errors": errors,
    }


def export_confirmed(rules_path: Path, out_path: Path) -> Dict[str, Any]:
    rules_doc = load_json(rules_path)
    all_rules = rules_doc.get("rules", [])
    kept = [
        r for r in all_rules
        if r.get("status") == "observed" and r.get("confirmed") is True and (r.get("evidence_ids") or [])
    ]
    excluded = len(all_rules) - len(kept)
    out_doc = {
        "schema_version": rules_doc.get("schema_version", "1.0"),
        "module": rules_doc.get("module", ""),
        "rules": kept,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(out_doc, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"exported": len(kept), "excluded_unconfirmed": excluded, "out": str(out_path)}


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate evidence & rule traceability.")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_val = sub.add_parser("validate")
    p_val.add_argument("--manifest", required=True)
    p_val.add_argument("--rules", required=True)
    p_val.add_argument("--confirmed", default=None)

    p_exp = sub.add_parser("export-confirmed")
    p_exp.add_argument("--rules", required=True)
    p_exp.add_argument("--out", required=True)

    args = parser.parse_args()
    if args.cmd == "export-confirmed":
        res = export_confirmed(Path(args.rules), Path(args.out))
        print(json.dumps(res, ensure_ascii=False, indent=2))
        return 0

    res = validate_all(
        Path(args.manifest),
        Path(args.rules),
        Path(args.confirmed) if args.confirmed else None,
    )
    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0 if res["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
