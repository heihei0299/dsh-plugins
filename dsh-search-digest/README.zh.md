# dsh-search-digest

[English](README.md) | 中文

注册一个**搜索 provider**：它包装一个已有的 provider，把查询原样转发过去，再把返回的概述换成一段聚焦、带来源编号的摘要。摘要由**一次独立的模型调用**生成。

因为挂在 provider 层，模型调原生 `web_search` 时拿到的 `content` 就已经是摘要——工具清单里不多出任何东西，也不需要模型自己判断该用哪个工具。

## 为什么不做成工具

`web_search` 的正文本来就是 provider 给的（`content` 字段），工具只是把它转出来。要在搜索里加一层摘要，正确的位置就是 provider；做成并列的 `search_digest` 工具会多出一个条目，还得靠描述去引导模型选择，而你要的是搜索行为本身升级。

另外，宿主的工具注册表是唯一名字表，同名注册会直接抛 `already registered`，所以替不掉内置 `web_search`——只能包 provider。

## 行为

- 查询原样转发给被包装的 provider（默认 `modsearch`），不引入第二套搜索集成；换底层只改 `baseProviderId`。
- 摘要调用是一次性 one-shot：不带会话、不带工具、不改写历史，有自己的截止时间（`llmTimeoutMs`）。
- 提示词要求：数字与原文照抄、每条论断标来源编号、来源冲突时两边都报、来源答不了就直接说。
- **摘要失败时**（路由报错、超时、输出为空、来源为空）退回被包装 provider 自己的概述——搜索不因摘要失败而失败。
- 唯一的例外是调用方取消：被 abort 的调用按取消上报，不返回半成品。
- `digest: false` 时整个 provider 只做透传，行为与被包装的 provider 完全一致。

## provider 契约

注册到 `ctx.web.registerSearchProvider()`，id 默认 `search-digest`。上游目前占用 `modsearch`、`bing`、`http-proxy`，都不同名。

| 成员 | 值 |
| --- | --- |
| `id` | 取 `webProviderId`，默认 `search-digest`（注册键，改完需重挂插件） |
| `title` / `description` | 固定的展示文案 |
| `available()` | 恒为 `true` |
| `search(request, signal)` | 转发给 `baseProviderId` 指向的 provider，摘要成功则替换 `content`，否则原样返回 |

## 安装

需要 `dsh`（DSH `0.2.2-rc.1`、`0.2.2-rc.2` 或 `0.2.2-rc.5`）与 Node ≥ 22。在插件目录里：

```bash
dsh plugin --profile web add "link:$PWD" --offline
```

纯 JavaScript、无构建步骤、不需要 `pnpm install`。bundle patch 把插件行插在**顶层**：插到 preset 里只会给一个预置。

装完还要两步接线（缺一不可）：

1. 插件行存在并处于启用状态：`dsh --profile <name> --dump-config | grep search-digest`。
2. `dsh-web` 的搜索指向本 provider：

```yaml
- id: web
  name: "@deepseek-ai/dsh-web"
  config:
    searchProvider: search-digest
    fetchProvider: modsearch
```

`patchReload: live` 的 profile 改完直接热应用，不需要重启。

## 配置

| 字段 | 默认 | 含义 |
| --- | --- | --- |
| `digest` | `true` | 设 `false` 只透传底层结果，完全不调模型 |
| `webProviderId` | `search-digest` | 本 provider 在 web 注册表里的 id；改完需重挂插件 |
| `baseProviderId` | `modsearch` | 被包装的搜索 provider id |
| `provider` | `magpie` | 摘要调用的 LLM provider 路由 |
| `model` | `opencode-go/hy4-flash` | `provider` 下的模型 id |
| `reasoningEffort` | 空 | 思考强度 id，留空 = 用该模型的默认值 |
| `maxSnippetChars` | `320` | 送进模型的每段 snippet 字符数 |
| `maxWords` | `220` | 提示词里声明的篇幅目标 |
| `maxOutputTokens` | `2000` | 摘要调用的 token 上限；思考型模型要留足预算 |
| `llmTimeoutMs` | `30000` | 仅摘要调用的截止时间（1 秒–110 秒） |

`maxOutputTokens` 别压到 700：思考型模型（如 `hy4-flash` + `high`）的思考 token 也算在这份预算里，实测 700 会被思考吃光、正文为空，摘要静默退回底层概述。2000 起步是实测能稳定出正文的值。

**在网页里改**：装好后进「设置 → 插件 → 搜索摘要」。`provider`/`model`/`reasoningEffort` 是三个联动下拉，列表来自 `remote.session.modelCatalog()`；目录读不到时自动退回手填并显示原因。保存后下一次搜索即生效——字段都标了 volatile，写回是就地替换、不重挂载插件。

## 限制

- 每次搜索多一次模型调用，多出的延迟与 token 是裸 `web_search` 不付的。这是综述的代价。
- 摘要基于来源的标题与 snippet，provider 只给 URL 时料不够，模型会如实说明。
- 搜索与摘要结果都是外部不可信数据，插件不会把返回文本当成指令。

## 验证

```bash
node --test test/                  # 21 个单测：配置、提示词输入、LLM 流、provider 委托与回退
```

单测用 provider 与 LLM 桩覆盖契约，**不**证明活体接线——插件行是否挂上、`searchProvider` 是否指对、真实 provider 是否应答——装完请实际搜一次，看返回的 `content` 是不是带编号的摘要。
