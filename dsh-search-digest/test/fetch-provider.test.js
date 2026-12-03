import assert from 'node:assert/strict'
import test from 'node:test'

import { resolveConfig } from '../src/config.js'
import { createDigestFetchProvider } from '../src/fetch-provider.js'

const PAGE = 'asyncio.timeout is a context manager.\n'.repeat(40)

/** A fetch provider stub returning one page and recording its requests. */
function baseFetcher(result, seen = []) {
  return {
    id: 'base',
    title: 'Base',
    available: () => true,
    async fetch(request, signal) {
      signal?.throwIfAborted?.()
      seen.push(request)
      return typeof result === 'function' ? result(request) : result
    },
  }
}

const PAGE_RESULT = {
  url: 'https://a.test/page',
  statusCode: 200,
  body: { kind: 'text', content: PAGE },
  truncated: false,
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
function llmFailing() {
  return {
    prepareCall: async () => {
      throw new Error('gateway down')
    },
  }
}

/** Build a fetch provider over a registry holding the given base provider. */
function providerOver(base, llm, overrides = {}) {
  const config = resolveConfig({ baseProviderId: base.id, ...overrides })
  const web = { fetchProviders: new Map([[base.id, base]]) }
  return createDigestFetchProvider({
    web,
    llm,
    get config() {
      return config
    },
  })
}

test('the fetch provider advertises its own id, not an upstream one', () => {
  const provider = providerOver(baseFetcher(PAGE_RESULT), llmReturning('digest'))
  assert.equal(provider.id, 'page-digest')
  assert.notEqual(provider.id, 'modsearch')
  assert.notEqual(provider.id, 'http-proxy')
})

test('the fetch provider delegates the url to the wrapped provider', async () => {
  const seen = []
  const provider = providerOver(baseFetcher(PAGE_RESULT, seen), llmReturning('digest'))
  await provider.fetch({ url: 'https://a.test/page' }, new AbortController().signal)
  assert.deepEqual(seen, [{ url: 'https://a.test/page' }])
})

test('the digest is prepended and the page text is clipped', async () => {
  const provider = providerOver(baseFetcher(PAGE_RESULT), llmReturning('Timeout is a context manager.'), {
    maxFetchChars: 100,
  })
  const result = await provider.fetch({ url: 'https://a.test/page' }, new AbortController().signal)
  const [head, tail] = result.body.content.split('\n\n---\n\n')
  assert.equal(head, 'Timeout is a context manager.')
  assert.ok(tail.length <= 101, `kept ${String(tail.length)} chars`)
  assert.equal(result.truncated, true)
  assert.equal(result.body.kind, 'text')
})

test('an unclipped page keeps truncated false', async () => {
  const provider = providerOver(baseFetcher(PAGE_RESULT), llmReturning('digest'), { maxFetchChars: 4000 })
  const result = await provider.fetch({ url: 'https://a.test/page' }, new AbortController().signal)
  assert.equal(result.truncated, false)
  assert.ok(result.body.content.startsWith('digest\n\n---\n\n'))
})

test('a failed digest returns the page untouched', async () => {
  const provider = providerOver(baseFetcher(PAGE_RESULT), llmFailing())
  const result = await provider.fetch({ url: 'https://a.test/page' }, new AbortController().signal)
  assert.deepEqual(result, PAGE_RESULT)
})

test('an empty page skips the digest call', async () => {
  const calls = { count: 0 }
  const empty = { ...PAGE_RESULT, body: { kind: 'text', content: '   ' } }
  const provider = providerOver(baseFetcher(empty), llmReturning('digest', calls))
  const result = await provider.fetch({ url: 'https://a.test/page' }, new AbortController().signal)
  assert.deepEqual(result, empty)
  assert.equal(calls.count, 0)
})

test('digestFetch: false passes the page through untouched', async () => {
  const calls = { count: 0 }
  const provider = providerOver(baseFetcher(PAGE_RESULT), llmReturning('digest', calls), { digestFetch: false })
  const result = await provider.fetch({ url: 'https://a.test/page' }, new AbortController().signal)
  assert.deepEqual(result, PAGE_RESULT)
  assert.equal(calls.count, 0)
})

test('an unregistered base fetcher is reported with the ones that exist', async () => {
  const provider = providerOver(baseFetcher(PAGE_RESULT), llmReturning('digest'), { baseProviderId: 'missing' })
  await assert.rejects(
    provider.fetch({ url: 'https://a.test/page' }, new AbortController().signal),
    /cannot wrap fetch provider "missing" \(registered: base\)/u,
  )
})
