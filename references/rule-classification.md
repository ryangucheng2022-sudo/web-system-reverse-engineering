# 业务规则三态分类与防脑补规范

## 1. 三态定义

每条在 `business-rules.json` 中登记的规则，其 `status` 必须为以下三者之一：

| 状态 | 判定标准 | 是否可进入复建基线 |
|---|---|---|
| `observed` | 可由 `evidence-manifest.json` 中至少一条存在且可读的 `evidence_id` 直接佐证。 | **仅当** `confirmed === true`（业务方确认）时可导出至 `confirmed-rules.json`。 |
| `inferred` | 基于多个现象或常规工程经验进行的推断，未得到页面行为或业务方的直接证实。 | **禁止**进入 `confirmed-rules.json`。 |
| `unknown` | 仅凭只读网页证据无法观察的逻辑（如隐藏权限、后端异步任务、未开放角色的数据范围）。 | **禁止**进入 `confirmed-rules.json`。 |

## 2. 防脑补红线

1. **按钮隐藏 ≠ 服务端权限已验证**：前端未渲染某操作按钮，只能记为“当前角色 UI 未展示该入口”，服务端是否校验权限必须记为 `unknown`。
2. **结果倒推 ≠ 已确认计算口径**：看到汇总数值，不能在缺乏明细公式或业务确认的情况下将猜测的加减/摊销规则标为 `observed`。
3. **空结果 ≠ 请求失败**：必须分别验证“正常查询无匹配数据”与“服务端 500/403/401/断网”在 UI 上的差异。

## 3. 交接过滤硬门禁

执行 `validate_evidence.py export-confirmed` 时，脚本强制执行：
- 仅保留 `status == "observed" and confirmed == true` 且 `evidence_ids` 非空的规则；
- 任何 `inferred`、`unknown` 或未经确认的规则自动留在 `open-questions.md` 中，绝不污染黑盒复建包。
