import assert from 'node:assert/strict'
import { test } from 'node:test'

/** Minimal React stand-in: one render, no re-render, so the tree can be inspected. */
function stubReact() {
  return {
    createElement(type, props, ...children) {
      const flat = children.flat().filter(child => child !== null && child !== undefined && child !== false)
      return { type, props: { ...(props ?? {}), children: flat.length === 0 ? undefined : flat.length === 1 ? flat[0] : flat } }
    },
    useState(initial) {
      return [typeof initial === 'function' ? initial() : initial, () => {}]
    },
    useEffect() {},
  }
}

test('client module registers the settings tab and renders selects', async () => {
  const loaded = await loadFixture()
  assert.equal(loaded.id, 'dsh-search-digest')
  assert.deepEqual(loaded.exports.inject, ['slots', 'configForms', 'remote'])
  assert.equal(loaded.exports.name, 'search-digest-settings')

  const element = loaded.element
  assert.equal(element.type, 'div')
  const text = JSON.stringify(element)
  assert.match(text, /提供方 provider/u)
  assert.match(text, /思考强度 reasoningEffort/u)
  // The three choice fields render selects, not free text.
  const selects = collect(element).filter(node => node.type?.name === 'Select')
  assert.equal(selects.length, 3)
  const [provider, model, effort] = selects.map(node => node.props)
  assert.deepEqual(provider.options, [{ value: 'magpie', label: 'magpie' }])
  assert.deepEqual(model.options, [{ value: 'opencode-go/deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash' }])
  assert.deepEqual(effort.options, [{ value: 'low', label: 'low' }, { value: 'high', label: 'high' }])
  assert.equal(effort.placeholder, '（用模型默认值）')
  assert.equal(model.value, 'opencode-go/deepseek-v4.1-flash')
})

test('client module falls back to text inputs when the catalog fails', async () => {
  const loaded = await loadFixture({ fail: true })
  const text = JSON.stringify(loaded.element)
  assert.match(text, /模型目录读取失败/u)
  assert.equal(collect(loaded.element).filter(node => node.type?.name === 'Select').length, 0)
})

function collect(node, out = []) {
  if (node === null || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const child of node) collect(child, out)
    return out
  }
  out.push(node)
  collect(node.props?.children, out)
  return out
}

async function loadFixture({ fail = false } = {}) {
  const { readFile } = await import('node:fs/promises')
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  let captured
  const React = stubReact()
  globalThis.window = { __ModuleLoader__: { load: bundle => { captured = bundle } } }
  new Function('window', source)(globalThis.window)
  assert.ok(captured, 'the bundle registers itself')
  const exports = captured.factory(specifier => {
    assert.equal(specifier, 'react')
    return React
  })

  const form = {
    getSnapshot: () => ({
      status: 'ready',
      writable: true,
      value: {
        digest: true,
        digestFetch: true,
        webProviderId: 'search-digest',
        fetchProviderId: 'page-digest',
        baseProviderId: 'modsearch',
        provider: 'magpie',
        model: 'opencode-go/deepseek-v4.1-flash',
        reasoningEffort: '',
        maxSnippetChars: 600,
        maxFetchChars: 4000,
        maxFetchInputChars: 12000,
        maxWords: 220,
        maxOutputTokens: 700,
        llmTimeoutMs: 30000,
      },
      base: undefined,
      user: undefined,
      revision: 1,
    }),
    subscribe: () => () => {},
    set: async () => true,
  }

  const contributions = []
  const ctx = {
    configForms: { form: namespace => { assert.equal(namespace, 'search-digest'); return form } },
    remote: {
      session: {
        modelCatalog: async () => {
          if (fail) throw new Error('offline')
          return {
            ok: true,
            value: {
              default: { provider: 'magpie', model: 'opencode-go/deepseek-v4.1-flash' },
              routableProviders: ['magpie'],
              failures: [],
              groups: [{
                id: 'magpie',
                name: 'Magpie',
                models: [{
                  id: 'opencode-go/deepseek-v4.1-flash',
                  name: 'DeepSeek V4.1 Flash',
                  reasoning: { efforts: [{ id: 'low' }, { id: 'high' }] },
                }],
              }],
            },
          }
        },
      },
    },
    slots: {
      inject: (name, register) => register(),
      register: (options, Component) => {
        contributions.push({ name: options.name, id: options.id, Component, options })
        return () => {}
      },
    },
    effect: factory => factory(),
  }

  exports.apply(ctx)
  assert.equal(contributions.length, 1)
  assert.equal(contributions[0].name, 'settings.plugins.tab')
  assert.equal(contributions[0].id, 'search-digest')

  const face = contributions[0].options.inject()
  assert.equal(typeof face.refresh, 'function')
  if (!fail) await face.refresh()
  else {
    await face.refresh()
  }
  const element = contributions[0].Component({ face })
  return { id: captured.id, exports, element, face }
}
