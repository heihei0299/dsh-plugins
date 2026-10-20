# Codex 接手任务：SmartUI 剩余真实页面测试

> 生成时间：2026-10-21 00:0x（Asia/Shanghai）。由 DSH 会话写入，供 Codex 直接执行。
> 前提：插件已在 `web` profile 启用，版本 `0.1.2`，页面加载的 client bundle `rev=9320642cce82`。

## 0. 已完成的，不要重做

`docs/validation.md` 的「第二轮浏览器验收」「0.1.2 缺陷修复」两节已记录实测证据，`docs/compatibility.md` 清单 17 项通过、1 项 N/A。已覆盖：

五类组件渲染、表格排序与复制（含剪贴板实参）、图表数据表、表单必填校验、动作只填草稿不自动发送、非空选区与命令草稿拒绝、组件开关在线生效、明暗主题与 native 切换还原、320/390 窄屏无页面级横向溢出、禁用与重启用清理（无 `slot entry crashed`）、刷新/重开后的 metadata 重放、端到端发送（模型按可读句子回应）、原生附件卡片、逐字流式、排队发送、英文界面文案。

## 1. 剩余三项

### A. 无效 / 旧版 metadata 的页面降级（优先）

目标：ToolView 在 metadata 校验失败时保持可读，不空白、不崩溃。

1. 会话记录在 `~/.dsh/sessions/--home-shial-Project-dsh-smartui--/session-*/session.v4.jsonl.zstd`（zstd 压缩）。
2. **复制**一份到独立目录做实验，不要改用户现有会话；把某次 `render_smart_ui` 结果 metadata 的 `schemaVersion` 改成 `2`，或删掉 `blocks`。
3. 用该副本打开页面，确认：无 `slot entry crashed`、显示工具文本兜底、控制台无未捕获异常。

验收：页面有可读内容且无崩溃。协议层拒绝已由 `tests/protocol.test.ts` 覆盖，这里只补页面侧。

### B. 设置保存被拒绝时的提示

目标：`configForms.set` 失败时，设置页出现 `settings.refused` / `settings.error` 文案，开关回弹到原值，不静默失败。

方法：在页面里 monkey-patch `ctx.configForms.get('dsh-smartui').set` 使其返回 `false` 或抛错（或用 DevTools 断点），再点「交互组件」开关。

### C. 计划模式与权限审批（本机 N/A）

现状：Agent 预设只有「标准模式 / PTC 模式」；访问模式只有「完全权限」，无审批入口。要覆盖需另建 profile 并配置需要审批的工具策略，再跑一次原生审批，确认插件启用时审批卡片不重复、不遮挡。做不到就在文档里维持 N/A 并写明原因。

## 2. 环境与已知坑

- 页面：`http://127.0.0.1:50020/`（已认证）。`arch.local:50020` 报 `ERR_EMPTY_RESPONSE`，`127.0.0.1:3080` 返回 401。
- Chrome CDP：`127.0.0.1:9222`。**必须** `NODE_USE_ENV_PROXY=0`，否则请求走环境代理会出现假 404。
- 探针：`node scripts/browser-probe.mjs http://127.0.0.1:9222`（`0.1.2` 起默认匹配 `http://127.0.0.1:50020`，第三个参数或 `DSH_APP_ORIGIN` 可覆盖）。
- 历史文档常不在视口内：先点「加载更早」，再展开 `.O_Ebla_title`（其 `.O_Ebla_body` 带 `hidden="until-found"`）。
- 滚动必须用真实 `Input.dispatchMouseEvent{mouseWheel}`；直接改 `scrollTop` 会被自动跟随重置。
- 剪贴板：`Browser.grantPermissions` 授权后 hook `navigator.clipboard.writeText` 取实参；`readText()` 在本机会挂住。
- 移动视口：`Emulation.setDeviceMetricsOverride{width:390,height:844,deviceScaleFactor:2,mobile:true}`；用完 `Browser.setWindowBounds` 还原窗口，否则窗口会保持窄尺寸。
- 不要：启动第二个 web server、用 mock 页面、读 token/cookie/密钥、`rm -rf`、force push、提交 git。

## 3. 产出要求

- 默认只改文档：在 `docs/validation.md` 追加「Codex 补测」一节，更新 `docs/compatibility.md` 勾选与 `HANDOFF.md` §5。
- 要改代码时先写清根因与最小改动；本机编译（`pnpm typecheck` / `pnpm test` / `pnpm run build`）需用户单独授权。

## 4. 可直接粘贴给 Codex 的启动提示

```text
仓库 /home/shial/Project/dsh-smartui，先读 docs/codex-tasks.md，按其中「剩余三项」执行：
A 无效/旧版 metadata 的页面降级（优先，只实验副本，不改用户现有会话）
B 设置保存被拒绝时的提示
C 计划模式与权限审批（本机 N/A，做不到就写明原因）
约束：只改 docs/ 下的文档；不要启动第二个 web server、不要 mock 页面、不要读 token/cookie、不要 rm -rf 或 git 提交；
CDP 请求必须 NODE_USE_ENV_PROXY=0；不要把实验数据写进用户现有会话。
完成后把结论追加到 docs/validation.md，并更新 docs/compatibility.md 与 HANDOFF.md §5。
```
