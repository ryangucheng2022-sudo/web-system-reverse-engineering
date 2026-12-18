# 证据清单与脱敏骨架规范（Evidence Schema）

## 1. `evidence-manifest.json` 结构

证据清单为 JSON 对象，顶层包含 `schema_version`、`module`、`captured_with` 与 `evidences` 数组。每条证据记录必须包含以下全部字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `evidence_id` | string | 唯一编号，如 `E01`、`E02` |
| `scenario` | string | 场景名称，如 `列表默认首屏与分页` |
| `steps` | string[] | 可复现的只读操作步骤列表 |
| `route_template` | string | 脱敏后的路由模板，如 `/metrics/:id`（不含真实 ID） |
| `role` | string | 采集账号角色标识（不含用户名与密码） |
| `captured_at` | string | ISO-8601 采集时间戳 |
| `fixture_version` | string | 关联的夹具或采集基线版本 |
| `sanitized_artifacts` | string[] | 相对路径数组，指向脱敏后的 UI 快照与 API 骨架文件 |

## 2. UI 结构摘要（`ui-snapshots/*.json`）

- 仅记录页面标题、主要地标区域、表单控件（标签、类型、选项占位）、表格列名、按钮可见状态与脱敏后的文本摘要。
- 真实业务实体（客户、个人姓名、项目号、金额数值）在落盘前必须替换为确定性占位符（如 `ENT_001`、`NUM_MASKED`）。

## 3. API Schema 骨架（`api-skeletons/*.json`）

- 只记录 HTTP 方法、路径模板、查询参数键名与响应 JSON 的**类型骨架**。
- 禁止保存真实响应体、请求正文中的业务值、Cookie、Authorization Header 与原始 HAR。
- 类型映射约定：
  - 字符串 → `"string"`
  - 数字 → `"number"`
  - 布尔 → `"boolean"`
  - 空值 → `"null"`
  - 数组 → `{"type": "array", "length_bucket": "0 | 1-10 | 11-100 | 100+", "item_schema": ...}`
  - 对象 → `{"type": "object", "properties": { ... }}`
