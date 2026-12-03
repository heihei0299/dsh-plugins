import assert from 'node:assert/strict'
import test from 'node:test'

import { Config, DEFAULTS, resolveConfig } from '../src/config.js'
import { buildDigestInput, digestSources } from '../src/digest.js'

/** A stream that yields the given chunks in order. */
async function* streamOf(chunks) {
  for (const chunk of chunks) yield chunk
}

/** An LLM stub whose single call streams `text` and finishes with `kind`. */
function llmReturning(text, kind = 'stop') {
  return {
    prepareCall: async () => ({
      config: { provider: 'test-provider', model: 'test-model', maxTokens: 64 },
      stream: () => streamOf([
        { type: 'block-start', index: 0, blockType: 'text' },
        { type: 'text-delta', index: 0, text },
        { type: 'finish', reason: { kind } },
      ]),
    }),
  }
}

/** An LLM stub whose call rejects. */
function llmFailing(message) {
  return {
    prepareCall: async () => {
      throw new Error(message)
    },
  }
}

const config = resolveConfig({})

test('resolveConfig applies defaults and rejects an out-of-range count', () => {
  assert.equal(config.provider, DEFAULTS.provider)
  assert.equal(config.model, DEFAULTS.model)
  assert.throws(() => resolveConfig({ maxSnippetChars: 0 }), /maxSnippetChars/u)
  assert.throws(() => resolveConfig({ llmTimeoutMs: 10 }), /llmTimeoutMs/u)
})

test('resolveConfig lowercases a reasoning effort and treats blank as unset', () => {
  assert.equal(config.reasoningEffort, null)
  assert.equal(resolveConfig({ reasoningEffort: ' HIGH ' }).reasoningEffort, 'high')
  assert.equal(resolveConfig({ reasoningEffort: null }).reasoningEffort, null)
  assert.throws(() => resolveConfig({ reasoningEffort: '  ' }), /reasoningEffort/u)
})

test('buildDigestInput numbers sources, clips snippets, and keeps the focus', () => {
  const input = JSON.parse(buildDigestInput({
    query: 'gold price',
    focus: 'the close',
    sources: [
      { index: 1, title: 'A', url: 'https://a.test', snippet: 'x'.repeat(400) },
      { index: 2, title: 'B', url: 'https://b.test', snippet: 'short' },
    ],
  }, resolveConfig({ maxSnippetChars: 40 })))

  assert.equal(input.query, 'gold price')
  assert.equal(input.focus, 'the close')
  assert.deepEqual(input.sources.map(source => source.index), [1, 2])
  assert.ok(input.sources[0].snippet.length <= 41, 'a clipped snippet ends with the ellipsis')
  assert.equal(input.sources[1].snippet, 'short')
})

test('digestSources returns the streamed text', async () => {
  const digest = await digestSources(llmReturning('Gold closed at 3660.33 [1].'), config, {
    query: 'gold',
    sources: [{ index: 1, title: 'A', url: 'https://a.test', snippet: '' }],
  }, new AbortController().signal)

  assert.equal(digest.text, 'Gold closed at 3660.33 [1].')
  assert.equal(digest.truncated, false)
})

test('digestSources forwards the configured reasoning effort to the route', async () => {
  const seen = []
  const llm = {
    prepareCall: async (request) => {
      seen.push(request)
      return {
        config: { provider: 'p', model: 'm' },
        stream: () => streamOf([
          { type: 'text-delta', index: 0, text: 'ok [1].' },
          { type: 'finish', reason: { kind: 'stop' } },
        ]),
      }
    },
  }
  const request = {
    query: 'gold',
    sources: [{ index: 1, title: 'A', url: 'https://a.test', snippet: '' }],
  }

  await digestSources(llm, resolveConfig({ reasoningEffort: 'max' }), request, new AbortController().signal)
  assert.equal(seen[0].reasoningEffort, 'max')

  await digestSources(llm, config, request, new AbortController().signal)
  assert.equal('reasoningEffort' in seen[1], false, 'an unset effort leaves the model default alone')
})

test('digestSources reports a token-cap finish as truncated', async () => {
  const digest = await digestSources(llmReturning('partial', 'max-tokens'), config, {
    query: 'gold',
    sources: [{ index: 1, title: 'A', url: 'https://a.test', snippet: '' }],
  }, new AbortController().signal)

  assert.equal(digest.truncated, true)
})

test('digestSources rejects an empty answer', async () => {
  await assert.rejects(
    digestSources(llmReturning('   '), config, {
      query: 'gold',
      sources: [{ index: 1, title: 'A', url: 'https://a.test', snippet: '' }],
    }, new AbortController().signal),
    /returned no text/u,
  )
})

test('llmFailing is a usable stub shape', async () => {
  await assert.rejects(
    digestSources(llmFailing('gateway down'), config, {
      query: 'gold',
      sources: [{ index: 1, title: 'A', url: 'https://a.test', snippet: '' }],
    }, new AbortController().signal),
    /gateway down/u,
  )
})

test('Config validates an empty row into volatile holders', () => {
  const parsed = Config({})
  assert.equal(typeof parsed.provider.get, 'function')
  assert.equal(parsed.provider.get(), DEFAULTS.provider)
  assert.deepEqual(resolveConfig(parsed), resolveConfig({}))
})

test('Config rejects a blank route id and an out-of-range count', () => {
  assert.throws(() => Config({ provider: '' }), /provider/u)
  assert.throws(() => Config({ maxSnippetChars: 10 }), /maxSnippetChars/u)
})

test('resolveConfig unwraps a volatile holder', () => {
  assert.equal(resolveConfig({ provider: { get: () => 'cpa' }, model: { get: () => 'gpt-6-luna' } }).provider, 'cpa')
  assert.equal(resolveConfig({ provider: { get: () => 'cpa' }, model: { get: () => 'gpt-6-luna' } }).model, 'gpt-6-luna')
})
