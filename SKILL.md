---
name: web-system-reverse-engineering
version: 0.1.0
description: >-
  授权网页系统的只读逆向采证、业务规则解析、黑盒复建任务书交付与独立行为验收技能。
  当用户要求对指定 Web 模块进行逆向梳理、生成可追溯的业务说明与复建开发任务书，
  并用固定合成数据夹具证明复建系统关键行为正确时使用。
metadata:
  author: "ryan.song"
  repository: "https://github.com/ryangucheng2022-sudo/web-system-reverse-engineering"
---
# 网页系统逆向与复建 Skill（S0 通用方法论层）


本技能提供**不接触原系统源码**的网页系统只读逆向与黑盒复建工程方法论、标准模板与确定性门禁脚本。

> **资产隔离原则（S0 vs S1/S2）**：本技能目录仅存放通用方法论、模板、脱敏/校验薄脚本与虚构 S0 样例。任何真实业务系统的目标地址、业务规则、脱敏证据包、合成夹具与复建代码，必须放置在独立的工作区仓库中，严禁回写到本技能目录。

## 一、五阶段标准工作流

严格按顺序推进，禁止跳过门禁：

1. **阶段 0 · 范围确认（Scope Card）**：
   - 输入目标模块、允许的环境与路由白名单、预设页面与只读动作、账号角色（不含凭据）、预期交付物。
   - **缺范围或无授权时立即停止并输出缺项清单，严禁自行扩大范围。**
2. **阶段 1 · 受控只读采证（Readonly Capture）**：
   - 使用 `scripts/readonly_capture.mjs` 挂载浏览器网络层只读守门员（方法白名单 + 路径黑名单优先 + 单并发串行 + 节流 + 403 熔断不重登）。
   - 接口响应仅在内存中抽取纯类型骨架（`api-skeletons/`），DOM/A11y 结构摘要经脱敏后落盘（`ui-snapshots/`），并生成 `evidence-manifest.json`。
   - 运行 `scripts/sanitize_and_scan.py scan` 执行脱敏与泄露门禁扫描。
3. **阶段 2 · 业务解析与规则三态建档（Analysis）**：
   - 产出页面地图、业务对象与字段字典（显式标注列表与详情字段差异）、交互状态表、结构化规则表 `business-rules.json` 与待确认清单 `open-questions.md`。
   - 每条规则必须标注状态 `observed / inferred / unknown`：
     - `observed`：必须绑定至少一个存在的 `evidence_id`；
     - `inferred`：基于现象的合理推断，**不得作为复建验收既定规则**；
     - `unknown`：前端不可观察项（如未测角色的数据权限、服务端缓存周期等）。
   - **防脑补红线**：不能把「按钮隐藏」当成服务端权限已验证；不能用页面汇总结果倒推未确认的金额/口径公式。
4. **阶段 3 · 黑盒复建交接（Handoff）**：
   - 运行 `scripts/validate_evidence.py export-confirmed` 过滤出仅含 `status == "observed" && confirmed == true` 的 `confirmed-rules.json`。
   - 向复建者交付独立任务书 `rebuild-task-spec.md`、`confirmed-rules.json` 与合成数据夹具 `fixtures/`。复建者严禁查看原系统或原始采证目录。
5. **阶段 4 · 独立验收与放行（Verification A01–A08）**：
   - 对同一夹具运行 Playwright Test 行为断言（正常筛选与详情、四态异常、口径勾稽、脱敏门禁、**逻辑变异测试**、只读守门）。
   - 运行 `scripts/render_verify_report.py` 生成报告；必验用例未过或关键口径未确认时，放行结论硬性为「不可放行」。

## 二、安全红线（不可违背）

1. **绝不写生产**：浏览器层物理拦截非白名单 `POST/PUT/PATCH/DELETE` 及黑名单路径。
2. **绝不绕过认证**：不得探测隐藏接口、不得暴力试探或绕过登录，遇 403 限流立即熔断停止。
3. **绝不留存敏感物**：不保存 Cookie、Token、会话状态（`storageState`）、原始 HAR、请求正文或真实客户/个人数据。

## 三、脚本入口速查

```bash
# 1. 只读守门员自测（A06）
NODE_PATH=<workspace>/node_modules node scripts/readonly_capture.mjs --self-test

# 2. 脱敏泄露扫描（A04）
python3 scripts/sanitize_and_scan.py scan --target <dir> --canary "<MARKER>"

# 3. 证据与规则三态校验 + 导出已确认规则（A03）
python3 scripts/validate_evidence.py export-confirmed --rules business-rules.json --out confirmed-rules.json
python3 scripts/validate_evidence.py validate --manifest evidence-manifest.json --rules business-rules.json --confirmed confirmed-rules.json

# 4. 渲染独立验收报告
python3 scripts/render_verify_report.py --input checks.json --out verify-report.md
```

详细规范见 `references/`（[evidence-schema.md](references/evidence-schema.md)、[rule-classification.md](references/rule-classification.md)、[readonly-guard-spec.md](references/readonly-guard-spec.md)），标准模板与虚构样例见 `templates/`。
