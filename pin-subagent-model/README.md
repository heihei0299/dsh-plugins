# dsh-plugin-pin-subagent-model

Pin every delegated child Agent to one LLM route, independent of the parent
Agent's current route and of any per-call model choice.

## Why

In DeepSeek Harness a delegation call that omits `provider` / `model` makes the
child inherit the parent's live route:

- `parentAgentOptionsForDelegation` / `resolveChildAgentOptions` in
  `@deepseek-ai/dsh-subagent` seed the child with the parent's
  `provider`, `model`, `reasoningEffort`, and `maxTokens`.
- `assertAllowedModelSelection` in `@deepseek-ai/dsh-tool-subagent` returns
  early when the call names no route, so the settings allowlist
  ("允许 Agent 为子智能体选择模型") only constrains *explicit* selections.
- The preset-owned `tool-subagent` rows cannot be patched by id from the
  profile layer (their ids live inside `preset-standard.config.plugins`), so
  `agentOptions` cannot be pinned that way without restating the whole preset.

Result: a profile whose allowlist excludes a model can still end up running
children on it whenever the parent itself runs that model.

This plugin closes that hole without touching any preset: it decorates
`SubagentRuntime.startActivation`, which runs before `startLocal` — the code
that resolves child Agent options — and rewrites `request.agentOptions` to the
pinned route.

## Install

Load the file directly from a profile patch entry (no package manager needed):

```yaml
# ~/.dsh/profiles/web/cordis.patch.yml
- insert:
    - id: pin-subagent-model
      name: "file:///home/shial/Project/dsh-plugins/pin-subagent-model/index.js"
      config:
        provider: cpa
        model: cline-pass/deepseek-v4.1-flash
        reasoningEffort: max
        providers:
          - spawn
          - fork
        onConflict: override
```

Profile patches reload live (`patchReload: live`), so the next delegation in a
running session is already pinned; no restart is required.

## Config

| Key | Required | Default | Meaning |
| --- | --- | --- | --- |
| `provider` | yes | — | LLM provider id for children |
| `model` | yes | — | model id for children |
| `reasoningEffort` | no | inherit / adapter default | pin the adapter effort as well |
| `providers` | no | `['spawn', 'fork']` | subagent backends to pin |
| `onConflict` | no | `'override'` | `'override'` rewrites a differing explicit request and logs a warning; `'reject'` throws instead |

## Verify

Spawn a child, then read its descriptor — it records the resolved route:

```bash
zstd -dc ~/.dsh/sessions/<project>/<child-id>/session.v4.jsonl.zstd | sed -n 2p
# {"type":"subagent/descriptor", ..., "agentProvider":"cpa",
#  "agentModel":"cline-pass/deepseek-v4.1-flash","agentReasoningEffort":"max"}
```

A decisive check: explicitly request a different allowed route in the
delegation call. With the plugin mounted the descriptor still shows the pin,
and the warning `pin-subagent-model: overriding requested child route ...` is
logged.

## Tradeoffs

- Pinning `fork` children changes the forked route, which can prevent
  provider-side reuse of the inherited conversation prefix (KV cache). Drop
  `fork` from `providers` to keep fork on the parent route.
- The plugin decorates an instance method of the shared `subagents` service.
  That is the only seam that both runs before child-option resolution and needs
  no preset edit; it is restored on dispose, so profile reloads do not stack
  wrappers.
- The settings allowlist still advertises selectable models to the Agent.
  Combine with a single-entry allowlist (or `enabled: false`) if explicit
  choices should disappear from the tool schema entirely.

## Test

```bash
node --test
```
