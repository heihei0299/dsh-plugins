# 交接文档 · DSH SmartUI 插件

> 状态：**源码完成，本地验证通过；第二轮 CDP 真实页面验收已覆盖 checklist 全部可测项（组件渲染、交互、主题、窄屏、禁用/重启用、metadata 重放、剪贴板、英文界面、端到端发送、附件、逐字流式、排队发送）。仅剩三项受环境/构造限制（见 §5）。**
> 交接原因：用户要求停止后续浏览器测试并产出交接文档；此后仅允许修改文档（该限制已在 2026-10-20 晚后续会话中解除，用户重新授权继续验收）。
> 可持续目标（goal）当前为 paused，未标记完成。
> 本文只记录本会话中真实执行过、可复核的事实。未验证项一律标注「未验证」。

---

## 1. 位置与身份

| 项目 | 值 |
|---|---|
| 仓库 | `/home/shial/Project/dsh-smartui` |
| 包名 | `@local/dsh-smartui` |
| 版本 | `0.1.1`（`private: true`） |
| Git | 已 `git init`，分支 `main`，**零提交**；所有文件未跟踪（`git status` 全为 `??`） |
| DSH 版本 | `0.2.1-rc.2` |
| 目标 profile | `web`，目录 `/home/shial/.dsh/profiles/web` |
| 安装方式 | `link:/home/shial/Project/dsh-smartui` |
| 构建产物 | `dist/host/index.js`、`dist/client.js`（均存在） |

无 `commit`、无 `push`、无远端。

---

## 2. 访问地址（重要）

| 地址 | 本会话实测结果 |
|---|---|
| **`http://127.0.0.1:50020/`** | **可用，已认证，可直接用于测试**（`__DSH_BOOT__` 存在、页面正常渲染、插件入口可见） |
| `http://arch.local:50020/` | 在调试 Chrome 中返回 `ERR_EMPTY_RESPONSE`（`chrome-error://`） |
| `http://127.0.0.1:3080/` | 页面可加载但 **HTTP 401**，无 `__DSH_BOOT__`，不可用 |

调试 Chrome 实例：`/opt/google/chrome/chrome --remote-debugging-port=9222 --user-data-dir=/home/shial/chrome_dev_profile`（Chrome/153.0.8010.47）。
CDP 连接必须绕过环境代理（脚本中用 `node:http` 且 `NODE_USE_ENV_PROXY=0`）；用 `fetch` 会被代理接管。

---

## 3. 交付内容

### 3.1 代码结构

| 文件 | 职责 |
|---|---|
| `src/shared/types.ts` | v1 协议类型、`LIMITS`、包名/工具名/设置 id/语言命名空间常量 |
| `src/shared/schema.ts` | Host 工具参数 JSON Schema |
| `src/shared/validation.ts` | 严格校验：未知字段/类型、重复 id、字节上限、JSON 边界（循环、getter、稀疏数组、非 JSON 值、原型污染键） |
| `src/shared/actions.ts` | `validateForm`、内部动作 `createAction`、用户可见回复 `formatActionReply`、表格排序与 TSV 导出（公式前缀中和） |
| `src/host/index.ts` | `Config`（volatile）、`createSmartUITool`、`apply`（工具 + 系统提示 section，均 `ctx.effect`） |
| `src/host/prompt.ts` | 模型使用说明与安全边界 |
| `src/client/index.tsx` | Client 入口：语言注册、主题安装、三个 slot 注册 |
| `src/client/contracts.ts` | 对 DSH 公开契约的最小结构类型（不 import DSH Client 内部包） |
| `src/client/components.tsx` | Card / DataTable / Chart / Form / Choices |
| `src/client/ToolView.tsx` | `tool.call.toolview` 渲染器：分阶段、失败与非法 metadata 降级、错误边界 |
| `src/client/tool-model.ts` | 从工具结果推导展示模型（不信任流式参数与失败结果 meta） |
| `src/client/draft.ts` | `insertReviewedText`：`captureInsertion` + `insertText`，拒绝非空选区，**不调用 `setDraft`/`submit`** |
| `src/client/theme.ts` | `installAppearance`：仅当 Host 设置被接受后叠加 token，可撤销、幂等 |
| `src/client/Settings.tsx` | 设置页 SmartUI 分组 |
| `src/client/Launcher.tsx` | 空草稿上方三个快捷建议 |
| `src/client/styles.css` | 仅用 `--dsw-alias-*` token；窄屏、`prefers-reduced-motion`、`forced-colors` |
| `locale/en.json`、`locale/zh.json` | 双语文案 + `meta.*` |
| `assets/icon.svg` | 原创图标（无 OpenAI 标识） |
| `cordis.patch.yml` | bundle patch，插入 `dsh-smartui` 条目与默认配置 |

### 3.2 注册的 slot

- `tool.call.toolview`，`key: 'render_smart_ui'`
- `settings.general.item`，`id: 'dsh-smartui'`
- `conversation.input.dock`，`id: 'dsh-smartui-suggestions'`

### 3.3 文档与示例

`README.md`、`docs/protocol.md`、`docs/compatibility.md`、`docs/validation.md`；示例 `examples/comparison.json`、`examples/chart.json`、`examples/form.json`（均标注为虚构数据）。

---

## 4. 已验证的事实

### 4.1 本地检查（命令输出可复核）

| 验证 | 命令 | 结果 |
|---|---|---|
| 依赖安装 | `pnpm install` | 退出码 0；`onlyBuiltDependencies` 仅放行 esbuild |
| 类型检查 | `pnpm run typecheck` | 退出码 0 |
| 单元测试 | `pnpm test` | **31 项通过、0 失败**（文件级并发 1） |
| 组件定向回归 | `pnpm exec tsx --test --test-concurrency=1 tests/render.test.tsx` | 4 项通过，SVG `<title>` 警告已消除 |
| 构建 | `pnpm run build` | 退出码 0 |
| 产物契约 | `pnpm run verify:bundle` | 退出码 0：包 id、仅宿主 `react`、导出资源、注册/清理对称 |
| 探针自测 | `node --test --test-concurrency=1 tests/browser-probe.test.mjs` | 5 项通过 |
| 安装 | `dsh plugin --profile web add link:... --offline` | 退出码 0 |
| profile 状态 | 读 `/home/shial/.dsh/profiles/web/package.json` | 依赖与 `dsh.profile.bundles` 均含插件，`patchReload: live` |
| 更新 | `remove` 后 `add`（用户授权） | 均退出码 0，更新前先 `realpath` 确认软链目标 |
| 修复入产物 | grep `dist/client.js` | 命中 `formatActionReply` 与中英模板，**不再**有旧前缀 `SmartUI action (user-reviewed data...` |

### 4.2 真实页面实测（`http://127.0.0.1:50020/`，CDP 只读+点击）

| 项目 | 证据 | 结论 |
|---|---|---|
| 页面可用 | `origin http://127.0.0.1:50020`、`readyState complete`、`title "DeepSeek Harness"`、`__DSH_BOOT__` 存在 | 通过 |
| Client 插件激活 | `.smartui-root` = 1，文本「✦ 用 SmartUI 继续 对比方案 分析数据 收集需求」 | 通过 |
| 建议入口 | `.smartui-launcher` = 1，三个 `smartui-button`：对比方案 / 分析数据 / 收集需求 | 通过 |
| 点击建议只填草稿 | 点击「对比方案」后草稿从空变为 71 字提示语；`.smartui-launcher` 消失；消息数 0；发送按钮仍在 | **通过（不自动发送）** |
| 草稿可清空、入口恢复 | 编辑器 `Ctrl+A` + `Backspace` 后草稿为空、launcher 恢复 | 通过 |
| 设置页 SmartUI 分组 | 「设置 → 通用设置」中 `.smartui-settings` 存在，文案「SmartUI 增强原生 DSH，不替换会话、输入框或权限审批；设置对当前 profile 生效。」 | 通过 |
| 设置控件 | 两个 `select` 均 `disabled: false`，值分别为 `chatgpt`（ChatGPT 风格 / DSH 原生）与 `on`（开启 / 关闭） | 通过 |

### 4.3 用户此前确认

- 设置项与三个建议入口在用户自己的页面上可见。
- 真实会话中 `render_smart_ui` 成功返回并记录了含五类组件的 5-block 文档。
- 用户点击选项后草稿出现旧版内部 JSON 与长 callId → 属格式设计缺陷，已在 `0.1.1` 修复（本轮已在浏览器复验，见 §4.4）。

### 4.4 第二轮 CDP 验收（2026-10-20 23:00 后）

先修前置状态：`web` profile 的 `dsh.profile.bundles` 已不含本插件、插件管理器为 `disabled`、`client.js` 404、`.smartui-root` 为 0。经插件管理页重新启用（running，bundles 恢复）并刷新后 `client.js` 200、`.smartui-root` = 1。

- 五类组件：历史会话「初始化当前仓库」展开工具步骤后 `.smartui-document` = 1，`card/table/chart/form/choices` 各 1。
- 表格：点表头后 `aria-sort` 与行序联动；复制按钮可点击（剪贴板内容未读取）。
- 图表：展开「查看图表原始数据」出现原始数据表。
- 表单：空提交 2 条必填错误 + `aria-invalid=true`；填写后草稿为中文可读句子，消息数 0。
- 选项：草稿追加「关于「…」，我选择：…。」，不自动发送。
- 选区：全选 118 字后插入被拒（草稿不变）；命令草稿 `/` 下插入被拒。
- 组件开关：在线 off → `.smartui-fallback`，on → 文档恢复。
- 主题：深色/浅色切换后文档与卡片 token 跟随；`native` 后 body 文本色还原。
- 窄屏：320×800 无页面级横向滚动；1440×900 正常。
- 禁用/重启用：关闭后刷新无 `.smartui-root`/launcher/doc，样式回落宿主基线；重新启用后 roots 恢复、doc 1、无 `slot entry crashed`。
- 重放：刷新、禁用/重启用、重开会话均能从 metadata 还原文档；草稿按会话隔离。
- 原生：新建会话发送一条短消息后可「停止」，显示「已停止」「1 轮 1 步」；代码类回答渲染 `pre code`；未观测到逐字流式增量。
- 剪贴板：授权后 hook `navigator.clipboard.writeText`，卡片复制为纯文本、表格复制为含表头 TSV，无手动复制回退。
- 英文界面：语言切 English 后设置项、launcher、文档按钮均为英文，切回中文。
- 端到端发送：新会话生成「1 卡片 + 1 选项」文档，选「停止」→ 草稿「关于「继续吗？」，我选择：停止。」→ 直接发送 → 对话里就是这句自然语言，模型回复「已按「停止」处理…」，页面无 `actionId`/`blockId`。
- 附件：附加 `package.json` 后输入区出现文件卡片，可移除。
- 逐字流式：MutationObserver 时间线 71 次变更、22 个不同长度、约 12.5 秒。
- 排队发送：生成中键入并按 Enter，本轮结束后作为下一条用户消息投递（用量 `5 轮 6 步`）；运行中点击「填入对话」会被接受并随排队消息一起发出（本 profile 无「锁定输入」态）。
- 计划模式：`/plan` 命令实测可进入/退出（输入区出现「计划模式已开启」控件，SmartUI 不受影响）。仍未取得证据：权限审批（「访问模式」只提供「完全权限」，切不到 `approval: ask`）。

详细命令与证据见 [`docs/validation.md`](./validation.md)，勾选状态见 [`docs/compatibility.md`](./compatibility.md)。

**本轮副作用**：新增测试会话「测试仅回复收到指令」（一条用户消息 + 已停止回答）；「初始化当前仓库」保持打开且部分步骤展开；主题短暂切深色后已还原；组件开关最终 on、外观 chatgpt、插件为启用状态。

---

## 5. 未完成 / 未验证

已由第二轮补齐：`0.1.1` 可读回复、五类组件渲染、表格排序与复制内容、图表数据表、表单校验、主题切换与还原、禁用/重启用清理、metadata 重放、非空选区与命令草稿拒绝、320px 窄屏、草稿按会话隔离、英文界面、端到端发送、原生附件、逐字流式、排队发送（见 §4.4）。

**2026-10-21 Codex 补测已通过 Node 内置 WebSocket 直连 CDP `127.0.0.1:9222` 完成 A/B，覆盖此前错误工具路径的阻塞记录。** 原标签页 `A3A23CD7135B097574E0B04C737FE31C`（`http://127.0.0.1:50020/`）可直接使用，无需内置 Browser / Chrome / computer-use 工具或扩展。

1. **A. 旧版/非法 metadata 页面降级：通过**。用 `cp -a` 复制含实际 `render_smart_ui` 结果的会话，仅在两个自建副本分别设置 `schemaVersion=2` / 删除 `blocks`；保持单个 zstd 文件、首帧仅含会话头，刷新并展开真实工具步骤。两者均有可见可读兜底，诊断分别指向 schemaVersion / blocks，无 `slot entry crashed` 或未捕获异常。源文件 SHA-256 前后不变，两个实验目录已在 echo 路径确认后逐文件删除，未用 `rm -rf`。
2. **B. 设置保存失败提示与回弹：通过**。从 Settings 的 fiber 上游 provider 取到 `form`，确认与 `configForms.get('dsh-smartui')` 同对象；分别临时令 `set` 返回 `false` / 抛错，再用原生鼠标和键盘尝试关闭交互组件，均出现对应中文 `settings.refused` / `settings.error` 提示并回弹开启。snapshot（含 revision=10）不变，原函数与属性形态已恢复；仅验证前端失败处理，不代表实际 Host 拒写或断网测试。
3. **C2. 权限审批：维持 N/A**。profile 定义了 `read-only`/`workspace-write`/`danger-full-access` 三个预设，但「访问模式」选择器只提供「完全权限」，没有 `approval: ask` 的场景可触发。（C1 计划模式此前记 N/A 属误判，已用 `/plan` 实测通过。）

**清理限制 / 遗留**：两个实验目录已不存在，但宿主刷新后仍保留其残留侧栏项：`session-bd93fa07-1fdc-47ee-b42c-9ec3011cadaa`、`session-59e8a593-d99f-49c5-bd1b-65908409262a`，不应再次打开。未为清除它们重启服务、归档会话或改工作区配置；进一步清理未验证。已回到原先「初始化当前仓库」，设置面板关闭、草稿为空，探针变量已清除；未发送消息或触发新模型回合。

详细方法与证据见 `docs/validation.md`「Codex 补测」，清单见 [`docs/compatibility.md`](./compatibility.md)。[`docs/codex-tasks.md`](./codex-tasks.md) 中 A/B 的原步骤可作复测参考，不再是接入阻塞待办；未通过的功能验收仅余 C（N/A）。本轮仅改两份验收文档及本节；未改 src、既有会话目录、设置或权限策略，未读凭据、未启动服务器、未编译或运行项目测试、未提交。

---

## 6. 测试期间的副作用（交接须知）

为触发一次端到端渲染，我在测试页新建会话中点了建议并发送，真实模型产生了一轮回答并弹出 DSH 的「提问」卡片；随后按用户要求用「停止生成」终止。观测到的用量：`11.1K tok`、上下文 3%、1 轮 1 步。

- 该测试会话仍留在用户的 DSH 中（一个新建会话，含一条用户消息与一条被中止的回答）。
- 如需清理，请在 DSH 侧边栏删除该会话；本会话未删除任何数据。
- 之后 `127.0.0.1:50020` 页面上的调试标签页仍开着，未再操作。

---

## 7. 关键决策与原因

1. **不新增 Session 事件、不重构时间线**：复用 `tool.call.toolview` keyed slot，call/result 配对由 Runtime 负责。
2. **UI 文档走 `output.presentationMeta()`**：canonical 返回值不入日志，metadata 才是历史重放能工作的前提；`output.render()` 只给模型简短文本。
3. **动作只填草稿、不自动发送**：用 `captureInsertion/insertText`；不用 `setDraft`（会清引用 chip）也不 `submit`。`insertText` 是「按选区插入」不是「追加到末尾」，故非空选区一律拒绝。此项已在真实页面验证。
4. **不做自定义动作状态持久化**：未提交表单、排序、展开态是局部状态；原始文档在工具 metadata；用户发送后才是标准 user message。
5. **`0.1.1` 把内部 JSON 换成自然语言回复**：`createAction` 只做内部校验，`formatActionReply` 输出带可见 label 的本地化句子。**代价**：回复不再携带精确机器关联信息，若将来要幂等/精确回放需重新设计。
6. **主题只覆盖 `--dsw-alias-*` 白名单 token**，不注入全局选择器、不读宿主 DOM。因此是「ChatGPT 风格增强」，**不是像素级复刻**。
7. **已知限制**：卡片位于原生工具调用位置，受「过程折叠」影响；若回答完成后过程被折叠，需展开工具记录才能看到卡片。首版没有常驻回答附件区。

---

## 8. 工具与已知缺陷

`scripts/browser-probe.mjs`：只连**已存在**的 CDP 端点，不启动 Chrome、不读凭据，仅回传 SmartUI 节点计数。

```bash
NODE_USE_ENV_PROXY=0 node scripts/browser-probe.mjs http://127.0.0.1:9222
NODE_USE_ENV_PROXY=0 node scripts/browser-probe.mjs http://127.0.0.1:9222 <TARGET_ID>
```

**接手先修（缺陷，未改代码）**：

1. `APP_ORIGIN` 硬编码为 `http://arch.local:50020`，而**实际可用地址是 `http://127.0.0.1:50020`** → 用探针检查 `127.0.0.1:50020` 会被判为「非 DSH 页面」。应把 origin 参数化。
2. 探针用 `node:http` 而非 `fetch`（环境代理会接管本地调试端口），改动时不要退回 `fetch`。
3. `tests/browser-probe.test.mjs` **不在** `pnpm test` 的 glob 内（只匹配 `*.test.ts`/`*.test.tsx`），需单独运行。

目标发现：`PUT http://127.0.0.1:9222/json/new?<encoded url>` 可新建受控标签页；本次使用的是 `A3A23CD7135B097574E0B04C737FE31C`（可能已失效，用 `/json/list` 重新取）。

---

## 9. 接手建议顺序

1. 打开 **`http://127.0.0.1:50020/`**（本地调试 Chrome 已认证，可直接用）；先确认插件管理页里 SmartUI 为「已启用 / running」。
2. 打开含真实工具调用的历史会话（如「初始化当前仓库」），点「加载更早」并展开工具步骤，确认 `.smartui-document` 与五类 block。
3. 按 §5 的剩余 1–7 项继续，边测边勾 `docs/compatibility.md`。
4. 若组件不显示：先看插件管理页的启用开关与 `dsh.profile.bundles` 是否包含 `@local/dsh-smartui`（本轮 404 的原因就是它被禁用），再考虑重启 Host；**不要**反复 `add/remove`。
5. 新的编译、测试、安装、重启仍需单独授权；本机 release 构建交给 CI。

---

## 10. 本次会话未做的事

- 未修改 DSH 已安装核心；未手改 profile 的 `package.json`/`cordis.patch.yml`（只经官方 `dsh plugin` 写入）。
- 未启动第二个 Web 服务器，未用 mock 页面替代验收。
- 未全局安装；未发布、未打 tag、未提交、未推送。
- 未读取任何凭据文件、Cookie、Token 或个人浏览器数据；未绕过认证。
  （注：本 agent 持有的模型凭据不是 DSH Web 会话凭据，无法用于该页面登录。）
- 未执行 `rm -rf`、force push、`reset --hard` 等破坏性操作。

---

## 11. 命令速查

```bash
# 项目
pnpm install && pnpm run typecheck && pnpm test && pnpm run build && pnpm run verify:bundle

# 探针自测（独立运行）
node --test --test-concurrency=1 tests/browser-probe.test.mjs

# 插件管理（写入 profile，需授权）
dsh plugin --profile web add link:/home/shial/Project/dsh-smartui --offline
dsh plugin --profile web remove @local/dsh-smartui

# 启用/禁用：DSH 页面左侧「插件」面板里的 SmartUI 开关（会改写 dsh.profile.bundles）

# 页面
http://127.0.0.1:50020/     # 可用（首选）
```
