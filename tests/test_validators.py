"""Offline unit tests for web-system-reverse-engineering."""
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class TestWebSystemReverseEngineering(unittest.TestCase):
    def test_sanitize_and_scan_passes_on_repo(self) -> None:
        proc = subprocess.run(
            [
                sys.executable,
                str(ROOT / "scripts" / "sanitize_and_scan.py"),
                "scan",
                "--target",
                str(ROOT),
            ],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)
        payload = json.loads(proc.stdout)
        self.assertTrue(payload["passed"], payload)
        self.assertEqual(payload["finding_count"], 0)

    def test_sanitize_and_scan_detects_canary_in_temp_dir(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            fp = Path(td) / "sample.json"
            fp.write_text('{"note": "CANARY_TOKEN_99"}', encoding="utf-8")
            proc = subprocess.run(
                [
                    sys.executable,
                    str(ROOT / "scripts" / "sanitize_and_scan.py"),
                    "scan",
                    "--target",
                    td,
                    "--canary",
                    "CANARY_TOKEN_99",
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertNotEqual(proc.returncode, 0)
            payload = json.loads(proc.stdout)
            self.assertFalse(payload["passed"])
            self.assertEqual(payload["finding_count"], 1)

    def test_validate_evidence_filled_example(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            confirmed = Path(td) / "confirmed.json"
            exp = subprocess.run(
                [
                    sys.executable,
                    str(ROOT / "scripts" / "validate_evidence.py"),
                    "export-confirmed",
                    "--rules",
                    str(ROOT / "templates" / "filled-example" / "business-rules.json"),
                    "--out",
                    str(confirmed),
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(exp.returncode, 0, exp.stdout + exp.stderr)

            val = subprocess.run(
                [
                    sys.executable,
                    str(ROOT / "scripts" / "validate_evidence.py"),
                    "validate",
                    "--manifest",
                    str(ROOT / "templates" / "filled-example" / "evidence-manifest.json"),
                    "--rules",
                    str(ROOT / "templates" / "filled-example" / "business-rules.json"),
                    "--confirmed",
                    str(confirmed),
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(val.returncode, 0, val.stdout + val.stderr)
            report = json.loads(val.stdout)
            self.assertTrue(report["passed"], report)
            self.assertEqual(report["errors"], [])

    def test_render_verify_report(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            inp = tmp / "checks.json"
            out = tmp / "verify-report.md"
            inp.write_text(
                json.dumps(
                    {
                        "module": "orders-list",
                        "build_version": "0.1.0",
                        "fixture_version": "v1",
                        "executed_at": "2026-01-01T00:00:00Z",
                        "rerun_command": "pytest",
                        "checks": [
                            {
                                "id": "A01",
                                "name": "List filter",
                                "expected": "2 rows",
                                "actual": "2 rows",
                                "status": "通过",
                                "evidence_path": "ev/01.json",
                            }
                        ],
                    }
                ),
                encoding="utf-8",
            )
            proc = subprocess.run(
                [
                    sys.executable,
                    str(ROOT / "scripts" / "render_verify_report.py"),
                    "--input",
                    str(inp),
                    "--out",
                    str(out),
                ],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc.returncode, 0, proc.stderr)
            text = out.read_text(encoding="utf-8")
            self.assertIn("可放行", text)
            self.assertIn("A01", text)


if __name__ == "__main__":
    unittest.main()
