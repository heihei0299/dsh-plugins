# dsh-search-digest

English | [中文](README.zh.md)

Registers a **search provider** that wraps an existing one: the query is forwarded unchanged, and the returned overview is replaced with a focused, source-indexed digest produced by **one auxiliary model call**.

Because it lives at the provider layer, the native `web_search` already returns that digest in its `content`. No extra tool appears in the tool list, and the model does not have to decide which search tool to use.

## Why not a tool

`web_search` only relays what the provider returns in `content`. Adding a digest to search therefore belongs in the provider. A parallel `search_digest` tool adds an entry the model must be steered toward, when what is wanted is the search behaviour itself improving.

The host's tool registry is a unique-name table as well: registering a second `web_search` throws `already registered`, so the built-in tool cannot be replaced — only the provider can be wrapped.

## Behaviour

- The query is forwarded verbatim to the wrapped provider (`modsearch` by default); no second search integration is introduced. Change `baseProviderId` to swap the bottom half.
- The digest call is a one-shot: no session, no tools, no history rewrite, with its own deadline (`llmTimeoutMs`).
- The prompt requires exact figures, a source index on every claim, both values when sources disagree, and one plain sentence when the sources do not answer.
- **When the digest fails** (route error, timeout, empty output, no sources) the wrapped provider's own overview is returned instead — a failed digest never fails the search.
- The one exception is caller cancellation: an aborted call is reported as cancelled, not as a partial result.
- With `digest: false` the provider passes everything through unchanged.

## Provider contract

Registered through `ctx.web.registerSearchProvider()`, id `search-digest` by default. Upstream currently occupies `modsearch`, `bing` and `http-proxy`; none collide.

| Member | Value |
| --- | --- |
| `id` | `webProviderId`, default `search-digest` (registry key; changing it needs a remount) |
| `title` / `description` | Fixed display strings |
| `available()` | Always `true` |
| `search(request, signal)` | Forwards to `baseProviderId`, replaces `content` on a successful digest, otherwise returns the wrapped result |

## Install

Requires `dsh` (DSH `0.2.2-rc.1`, `0.2.2-rc.2` or `0.2.2-rc.5`) and Node ≥ 22. From the plugin directory:

```bash
dsh plugin --profile web add "link:$PWD" --offline
```

Plain JavaScript, no build step, no `pnpm install`. The bundle patch inserts the row at the **top level**: a preset row would cover one preset only.

Two wiring steps are both required:

1. The plugin row exists and is enabled: `dsh --profile <name> --dump-config | grep search-digest`.
2. `dsh-web` points its search at this provider:

```yaml
- id: web
  name: "@deepseek-ai/dsh-web"
  config:
    searchProvider: search-digest
    fetchProvider: modsearch
```

A profile with `patchReload: live` applies the change without a restart.

## Configuration

| Field | Default | Meaning |
| --- | --- | --- |
| `digest` | `true` | `false` forwards the wrapped result untouched |
| `webProviderId` | `search-digest` | This provider's id in the web registry; remount to change |
| `baseProviderId` | `modsearch` | The search provider being wrapped |
| `provider` | `magpie` | LLM provider route used for the digest call |
| `model` | `opencode-go/hy4-flash` | Model id within `provider` |
| `reasoningEffort` | empty | Reasoning effort id; empty = the model's default |
| `maxSnippetChars` | `320` | Characters of each source snippet sent to the model |
| `maxWords` | `220` | Length target stated in the digest prompt |
| `maxOutputTokens` | `2000` | Token cap for the digest call; reasoning models need headroom |
| `llmTimeoutMs` | `30000` | Deadline for the digest call alone (1s–110s) |

Do not drop `maxOutputTokens` to 700: a reasoning model (`hy4-flash` at `high`, for instance) spends that budget on reasoning, so the text comes back empty and the digest silently falls back to the wrapped overview. 2000 is the measured value that reliably yields text.

**Editing from the web UI**: after install, open Settings → Plugins → Search digest. `provider`/`model`/`reasoningEffort` are linked selects fed by `remote.session.modelCatalog()`; when the catalog is unreadable the fields fall back to free text and show the reason. A save applies to the next search — every field is volatile, so the write is an in-place replacement with no remount.

## Limits

- Every search pays one extra model call in latency and tokens. That is the price of a synthesis.
- The digest sees titles and snippets only; a provider that returns bare URLs gives the model nothing, and it says so.
- Search results and digests are untrusted external data; the plugin never treats returned text as instructions.

## Verifying

```bash
node --test test/                  # 21 unit tests: config, prompt input, LLM stream, delegation and fallback
```

The tests use provider and LLM stubs and therefore prove the contract, **not** the live wiring — whether the row mounted, whether `searchProvider` points here, whether the real provider answers. After installing, run one real search and check that `content` is a numbered digest.
