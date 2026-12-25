# dsh-search-digest

[English](README.md) | 中文

注册一个**搜索 provider** 和一个**抓取 provider**：各自包装一个已有的 provider，查询/URL 原样转发过去，再把返回的概述或正文换成模型生成的摘要。

- 搜索侧：把 provider 的概述换成一段带来源编号的摘要，由**一次独立的模型调用**生成。
- 抓取侧：把页面正文压成摘要，**摘要在前、原文在后**（原文按上限截断），由同一次类型的调用生成。

因为挂在 provider 层，模型调原生 `web_search` / `web_fetch` 时拿到的 `content` 就已经是处理过的内容——工具清单里不多出任何东西，也不需要模型自己判断该用哪个工具。

## 为什么不做成工具

`web_search` 和 `web_fetch` 的正文本来就是 provider 给的（`content` 字段），工具只是把它转出来。要在搜索或抓取里加一层摘要，正确的位置就是 provider；做成并列的工具会多出条目，还得靠描述去引导模型选择，而你要的是搜索与抓取行为本身升级。

另外，宿主的工具注册表是唯一名字表，同名注册会直接抛 `already registered`，所以替不掉内置工具——只能包 provider。

## 行为

**搜索**

- 查询原样转发给被包装的 provider（默认 `modsearch`），不引入第二套搜索集成；换底层只改 `baseProviderId`。
- 摘要调用是一次性 one-shot：不带会话、不带工具、不改写历史，有自己的截止时间（`llmTimeoutMs`）。
- 提示词要求：数字与原文照抄、每条论断标来源编号、来源冲突时两边都报、来源答不了就直接说。
- 摘要成功时来源列表只保留标题与链接——宿主只截断 `summary`、不截 `snippet`，不裁的话十来源一次能带回一万六千字的正文摘录。

**抓取**

- URL 原样转发给被包装的 fetch provider（默认 `modsearch`）。
- 返回内容形如 `摘要\n\n---\n\n原文`；原文按 `maxFetchChars` 截断（默认 4000 字，设 0 则只留摘要），`truncated` 会标出是否被裁。
- 送进模型的正文先按 `maxFetchInputChars` 截断（默认 12000 字），避免长页面吃满上下文。
- 页面为空（导航页、付费墙、抓取失败）时不发摘要调用，原样返回。

**共同**

- 摘要失败时（路由报错、超时、输出为空）退回被包装 provider 自己的内容——搜索或抓取不因摘要失败而失败。
- 唯一的例外是调用方取消：被 abort 的调用按取消上报，不返回半成品。
- `digest: false` 关搜索摘要，`digestFetch: false` 关网页摘要；关掉后该 provider 只做透传。

## provider 契约

搜索走 `ctx.web.registerSearchProvider()`，抓取走 `ctx.web.registerFetchProvider()`。两者是各自独立的注册表，但各自用独立的名字：搜索是 `webProviderId`（默认 `search-digest`），抓取是 `fetchProviderId`（默认 `page-digest`）。上游占用的名字是 `modsearch`、`bing`、`http-proxy`，都不与这两个相同。

| 成员 | 搜索 | 抓取 |
| --- | --- | --- |
| `id` | 搜索取 `webProviderId`（默认 `search-digest`），抓取取 `fetchProviderId`（默认 `page-digest`） | 各自独立注册 |
| `available()` | 恒为 `true` | 同左 |
| 主方法 | `search(request, signal)` → `{ sources, content, truncated }` | `fetch(request, signal)` → `{ url, statusCode, body, truncated }` |

搜索摘要成功时 `content` 换成摘要、`sources` 裁成 `{ url, title }`；抓取摘要成功时 `body.content` 变成 `摘要 + 分隔线 + 截断后的原文`。

## 安装

需要 `dsh`（DSH `0.2.2-rc.1`、`0.2.2-rc.2`、`0.2.2-rc.5` 或 `0.3.0-rc.2`）与 Node ≥ 22。在插件目录里：

```bash
dsh plugin --profile web add "link:$PWD" --offline
```

纯 JavaScript、无构建步骤、不需要 `pnpm install`。bundle patch 把插件行插在**顶层**：插到 preset 里只会给一个预置。

装完还要接线（缺一不可）：

1. 插件行存在并处于启用状态：`dsh --profile <name> --dump-config | grep search-digest`。
2. `dsh-web` 的搜索与抓取都指向本 provider：

```yaml
- id: web
  name: "@deepseek-ai/dsh-web"
  config:
    searchProvider: search-digest
    fetchProvider: page-digest
```

`patchReload: live` 的 profile 改完直接热应用配置；**插件 JS 改动仍需重载 dsh**（配置是热的，代码不是）。

## 配置

| 字段 | 默认 | 含义 |
| --- | --- | --- |
| `digest` | `true` | 搜索摘要开关 |
| `digestFetch` | `true` | 网页摘要开关 |
| `webProviderId` | `search-digest` | 搜索 provider 的注册 id；改完需重挂插件 |
| `fetchProviderId` | `page-digest` | 抓取 provider 的注册 id；与上游 `modsearch`、`http-proxy` 不同名 |
| `baseProviderId` | `modsearch` | 被包装的 provider id（搜索与抓取同名） |
| `provider` | `magpie` | 摘要调用的 LLM provider 路由 |
| `model` | `opencode-go/hy4-flash` | `provider` 下的模型 id |
| `reasoningEffort` | 空 | 思考强度 id，留空 = 用该模型的默认值 |
| `maxSnippetChars` | `320` | 送进模型的每段搜索片段字符数 |
| `maxFetchChars` | `4000` | 摘要之后保留的原文上限；0 = 只留摘要 |
| `maxFetchInputChars` | `12000` | 整页正文送进摘要前的截断长度 |
| `maxWords` | `220` | 提示词里声明的篇幅目标 |
| `maxOutputTokens` | `2000` | 摘要调用的 token 上限；思考型模型要留足预算 |
| `llmTimeoutMs` | `30000` | 仅摘要调用的截止时间（1 秒–110 秒） |

`maxOutputTokens` 别压到 700：思考型模型（如 `hy4-flash` + `high`）的思考 token 也算在这份预算里，实测 700 会被思考吃光、正文为空，摘要静默退回底层内容。2000 起步是实测能稳定出正文的值。

**在网页里改**：装好后进「设置 → 插件 → 搜索摘要」。`provider`/`model`/`reasoningEffort` 是三个联动下拉，列表来自 `remote.session.modelCatalog()`；目录读不到时自动退回手填并显示原因。保存后下一次搜索或抓取即生效——字段都标了 volatile，写回是就地替换、不重挂载插件。

## 限制

- 每次搜索、每次抓取各多一次模型调用，多出的延迟与 token 是裸工具不付的。
- 搜索摘要基于标题与 snippet；抓取摘要基于提取出的正文文本（`body.kind` 为 `html` 时模型看到的是原始标记）。
- `read_page` 是 modsearch 自己注册的工具，不经过 `fetchProvider`，本插件覆盖不到它。
- 搜索结果、页面正文与摘要都是外部不可信数据，插件不会把返回文本当成指令。

## 验证

```bash
node --test test/                  # 29 个单测：配置、提示词输入、LLM 流、搜索与抓取 provider 的委托与回退
```

单测用 provider 与 LLM 桩覆盖契约，**不**证明活体接线——插件行是否挂上、两个 `*Provider` 是否指对、真实 provider 是否应答——装完请实际搜一次、抓一次，看 `content` 是不是摘要。
