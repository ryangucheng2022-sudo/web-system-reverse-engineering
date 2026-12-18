# 浏览器只读守门员与脱敏扫描规范

## 1. 网络层只读硬拦截（Readonly Guard）

在 Playwright `BrowserContext` 创建后、任何页面导航前，必须注册全量路由拦截器 `context.route('**/*', ...)`，按以下优先级判定：

1. **路径黑名单优先**：若请求 URL 的 `pathname` 匹配 `blockedPaths` 任一前缀，无论 HTTP 方法为何，一律执行 `route.abort('blockedbyclient')` 并记录审计日志。
2. **安全读方法放行**：`GET`、`HEAD`、`OPTIONS` 放行。
3. **受控 `POST` 白名单**：对 `POST` 请求，仅当 `pathname` 精确命中 `allowedPostPaths`（如登录或纯只读检索接口）时放行；其余 `POST` 一律拦截。
4. **其余写方法全禁**：`PUT`、`PATCH`、`DELETE` 等一律拦截。

## 2. 限流熔断与节流

- 采证必须**单并发串行**执行，相邻业务动作间强制冷却 `throttleMs >= 500` ms。
- 监听所有响应状态码：一旦收到 `HTTP 403`，立即置熔断标记并中止采证，输出 `BLOCKED_RATE_LIMIT`，**严禁自动重试登录**。

## 3. 脱敏与泄露扫描（A04）

`sanitize_and_scan.py scan` 对交付目录执行四重静态检查：
1. **Canary 标记**：人工植入的假敏感标记或外部指定禁止词命中率为 0；
2. **凭据/会话模式**：正则拦截响应头 `Set-Cookie`、请求头 `Cookie` 中的 `session` 键值、`Bearer` 令牌、JSON 明文密码字段等；
3. **实体词典**：支持通过 `--deny-list` 传入真实客户/人员/内部域名词表进行全量扫描；
4. **禁止扩展名**：拦截 `.har` 及交付边界内不允许出现的原始截图文件。
