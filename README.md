# web-system-reverse-engineering

[中文文档](README.zh-CN.md)

An AI agent skill and deterministic guardrail toolkit for **read-only browser reverse-engineering, tri-state business rule extraction (`observed` / `inferred` / `unknown`), black-box rebuild handoff, and independent behavioral verification** — without ever reading the legacy system's source code.

## Five-Stage Workflow & Hard Gates

1. **Stage 0 · Scope Card**: Lock allowed environments, route allowlists, read-only actions, and roles before touching a browser.
2. **Stage 1 · Controlled Read-Only Capture (`scripts/readonly_capture.mjs`)**: Playwright network-layer read-only guard (HTTP method allowlist + dangerous path blocklist + single concurrency + rate limiting + HTTP 403 circuit breaker). Extracts pure type skeletons (`api-skeletons/`) and sanitized DOM/A11y snapshots (`ui-snapshots/`) without storing cookies, HARs, or sessions.
3. **Stage 2 · Tri-State Rule Analysis**: Every extracted rule must be tagged `observed` (with verifiable `evidence_id`), `inferred`, or `unknown`. Prevents guessing unobservable backend logic from hidden UI buttons.
4. **Stage 3 · Clean-Room Handoff (`scripts/validate_evidence.py`)**: Exports `confirmed-rules.json` containing strictly `status == "observed" && confirmed == true` rules plus synthetic fixtures (`fixtures/`) and `rebuild-task-spec.md`.
5. **Stage 4 · Independent Verification & Release Gate (`scripts/render_verify_report.py`)**: Evaluates behavioral assertions and logic mutation checks against the synthetic fixture and outputs an auditable `verify-report.md` (`可放行` vs `不可放行`).

## Repository Structure

```text
web-system-reverse-engineering/
├── SKILL.md                          # Core skill specification & red lines
├── README.md                         # English guide
├── README.zh-CN.md                   # Chinese guide
├── references/
│   ├── evidence-schema.md            # Evidence manifest & skeleton schemas
│   ├── readonly-guard-spec.md        # Browser read-only interceptor rules
│   └── rule-classification.md        # observed / inferred / unknown taxonomy
├── scripts/
│   ├── readonly_capture.mjs          # Playwright read-only network guard & skeleton extractor
│   ├── sanitize_and_scan.py          # Zero-dependency canary, deny-list & credential scanner
│   ├── validate_evidence.py          # Manifest integrity & tri-state rule validator
│   └── render_verify_report.py       # Verification markdown report renderer
├── templates/
│   ├── scope-card.template.md
│   ├── rebuild-task-spec.template.md
│   ├── verify-report.template.md
│   ├── business-rules.template.json
│   ├── evidence-manifest.template.json
│   └── filled-example/               # Runnable synthetic example fixtures
└── tests/
    └── test_validators.py            # Offline unit tests (stdlib only)
```

## Quick Start

### Python Validators (Zero Third-Party Dependencies, Python 3.10+)

```bash
# 1. Scan repository / sanitized capture pack for secret or canary leaks
python3 scripts/sanitize_and_scan.py scan --target .

# 2. Export strictly confirmed rules & validate traceability against filled-example
python3 scripts/validate_evidence.py export-confirmed \
  --rules templates/filled-example/business-rules.json \
  --out /tmp/confirmed-rules.json

python3 scripts/validate_evidence.py validate \
  --manifest templates/filled-example/evidence-manifest.json \
  --rules templates/filled-example/business-rules.json \
  --confirmed /tmp/confirmed-rules.json

# 3. Run offline unit tests
python3 -m unittest discover -s tests -v
```

### Browser Read-Only Capture Guard (Optional Node.js >= 18 + Playwright)

```bash
npm install --save-dev playwright @playwright/test
npx playwright install chromium
NODE_PATH=./node_modules node scripts/readonly_capture.mjs --self-test
```

## License

MIT License — see [LICENSE](LICENSE).
