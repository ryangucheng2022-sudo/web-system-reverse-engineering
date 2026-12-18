[English](README.md)

# web-system-reverse-engineering

通用网页系统只读逆向采证、业务规则解析与黑盒复建验收 Skill（S0 通用方法论层）。

## 1. 依赖与环境
- **Node.js**：`v26.0.0`（或 ≥ 18 LTS）
- **Playwright / `@playwright/test`**：工作区实测锁定 `^1.65.2`，Chromium `159.0.8154.6 (v1255)`（许可证：Apache-2.0）
- **Python**：`3.10+`（实测 `3.14`，脚本仅使用 Python 标准库，零第三方依赖）

## 2. 干净环境启动与自测复跑命令

```bash
# 1. 在业务工作区安装 Playwright 与 Chromium
cd <workspace>
npm install --save-dev playwright @playwright/test
npx playwright install chromium

# 2. 只读守门员自测（A06）
NODE_PATH=<workspace>/node_modules node ./scripts/readonly_capture.mjs --self-test

# 3. 通用 Skill S0 纯净度与脱敏扫描（A04）
python3 ./scripts/sanitize_and_scan.py scan \
  --target .

# 4. 证据与规则三态追溯自测（A03）
python3 ./scripts/validate_evidence.py export-confirmed \
  --rules ./templates/filled-example/business-rules.json \
  --out /tmp/web-re-confirmed.json && \
python3 ./scripts/validate_evidence.py validate \
  --manifest ./templates/filled-example/evidence-manifest.json \
  --rules ./templates/filled-example/business-rules.json \
  --confirmed /tmp/web-re-confirmed.json
```

## 3. 已验证与未验证范围
- **已验证（M1）**：只读网络层拦截守门员（`--self-test`）、脱敏与 Canary 泄露扫描、三态规则导出与证据引用校验。
- **未验证（待业务工作区实战验证）**：真实生产/测试 Web 系统的端到端采证、黑盒复建与变异测试。

## 4. 对标开源项目采纳与取舍记录

| 参考项目 | 采纳部分 | 取舍与边界 |
|---|---|---|
| Microsoft Playwright CLI / Playwright | 浏览器操作、结构快照与路由拦截底座 | 改用薄 Node 脚本挂载 `context.route` 实现硬只读拦截与 Schema 骨架抽取 |
| webEmbedding | 证据清单、交互状态、原版与候选版分离校验 | 不复制原站静态资源、脚本或会话 |
| Browser Agent Recorder | 步骤清单与 SOP 组织方式 | 首版不安装浏览器扩展，不持久化真实登录会话 |
| AWS Samples · SpecShip | 只读梳理与逆向-开发契约交接 | 仅基于网页证据时，未观察到的服务端逻辑不推断为事实 |
| Playwright Test | 复建环境行为断言与变异门禁 | 截图不作为主门禁，主门禁为结果与状态断言 |
