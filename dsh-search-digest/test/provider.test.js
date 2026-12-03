import assert from 'node:assert/strict'
import test from 'node:test'

import { resolveConfig } from '../src/config.js'
import { createDigestProvider } from '../src/provider.js'

const SOURCES = [
  { url: 'https://a.test/story', title: 'Alpha', snippet: 'gold closed up 1.5%' },
  { url: 'https://b.test/story', title: 'Beta', snippet: 'gold eased in Asia' },
]

/** A provider stub that records the requests it answered. */
function baseProvider(result, seen = []) {
  return {
    id: 'base',
    title: 'Base',
    available: () => true,
    async search(request, signal) {
      signal?.throwIfAborted?.()
      seen.push(request)
      return typeof result === 'function' ? result(request) : result
    },
  }
}

/** An LLM stub streaming one text answer and counting its calls. */
function llmReturning(text, calls = { count: 0 }) {
  return {
    prepareCall: async () => {
      calls.count += 1
      return {
        config: { provider: 'test-provider', model: 'test-model' },
        stream: async function* () {
          yield { type: 'text-delta', index: 0, text }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      }
    },
  }
}

/** An LLM stub that rejects, standing in for a failed digest call. */
function llmFailing(calls = { count: 0 }) {
  return {
    prepareCall: async () => {
      calls.count += 1
      throw new Error('gateway down')
    },
  }
}

/** Build a provider over a registry holding the given base provider. */
function providerOver(base, llm, overrides = {}) {
  const config = resolveConfig({ baseProviderId: base.id, ...overrides })
  const web = { searchProviders: new Map([[base.id, base]]) }
  return createDigestProvider({
    web,
    llm,
    get config() {
      return config
    },
  })
}

const ORIGINAL = { content: 'provider overview', sources: SOURCES, truncated: false }

test('the provider delegates the query to the wrapped provider', async () => {
  const seen = []
  const provider = providerOver(baseProvider(ORIGINAL, seen), llmReturning('digest'))
  const request = { query: 'gold price', maxResults: 5 }
  await provider.search(request, new AbortController().signal)
  assert.deepEqual(seen, [request])
})

test('the digest replaces the provider overview and keeps citeable sources', async () => {
  const provider = providerOver(baseProvider(ORIGINAL), llmReturning('Gold closed at 1.5% [1].'))
  const result = await provider.search({ query: 'gold' }, new AbortController().signal)
  assert.equal(result.content, 'Gold closed at 1.5% [1].')
  assert.deepEqual(result.sources, [
    { url: 'https://a.test/story', title: 'Alpha' },
    { url: 'https://b.test/story', title: 'Beta' },
  ])
})

test('the fallback clips each snippet to the configured cap', async () => {
  const long = 'x'.repeat(500)
  const provider = providerOver(
    baseProvider({ content: 'overview', sources: [{ url: 'https://a.test', title: 'A', snippet: long }], truncated: false }),
    llmFailing(),
    { maxSnippetChars: 40 },
  )
  const result = await provider.search({ query: 'gold' }, new AbortController().signal)
  assert.equal(result.content, 'overview')
  assert.ok(result.sources[0].snippet.length <= 41)
})

test('a failed digest falls back to the provider overview', async () => {
  const provider = providerOver(baseProvider(ORIGINAL), llmFailing())
  const result = await provider.search({ query: 'gold' }, new AbortController().signal)
  assert.equal(result.content, 'provider overview')
  assert.equal(result.sources.length, SOURCES.length)
  assert.equal(result.sources[0].url, SOURCES[0].url)
})

test('a digest that returns no text also falls back', async () => {
  const provider = providerOver(baseProvider(ORIGINAL), llmReturning('   '))
  const result = await provider.search({ query: 'gold' }, new AbortController().signal)
  assert.equal(result.content, 'provider overview')
})

test('digest: false passes the provider result through untouched', async () => {
  const calls = { count: 0 }
  const provider = providerOver(baseProvider(ORIGINAL), llmReturning('digest', calls), { digest: false })
  const result = await provider.search({ query: 'gold' }, new AbortController().signal)
  assert.deepEqual(result, ORIGINAL)
  assert.equal(calls.count, 0)
})

test('no sources means no digest call', async () => {
  const calls = { count: 0 }
  const provider = providerOver(
    baseProvider({ content: 'overview', sources: [], truncated: false }),
    llmReturning('digest', calls),
  )
  const result = await provider.search({ query: 'gold' }, new AbortController().signal)
  assert.equal(result.content, 'overview')
  assert.equal(calls.count, 0)
})

test('an unregistered base provider is reported with the ones that exist', async () => {
  const provider = providerOver(baseProvider(ORIGINAL), llmReturning('digest'), { baseProviderId: 'missing' })
  await assert.rejects(
    provider.search({ query: 'gold' }, new AbortController().signal),
    /cannot wrap search provider "missing" \(registered: base\)/u,
  )
})

test('the provider advertises the configured id', () => {
  const provider = providerOver(baseProvider(ORIGINAL), llmReturning('digest'), { webProviderId: 'custom-id' })
  assert.equal(provider.id, 'custom-id')
  assert.equal(provider.available(), true)
})
