/**
 * Browser half: the Plugins settings tab for this bundle.
 *
 * DSH's schema-driven form renders scalars, so provider, model and reasoning
 * effort would be free text. This tab replaces them with selects fed by the
 * live model catalog, and keeps the five numeric fields alongside.
 */
window.__ModuleLoader__.load({
  id: 'dsh-search-digest',
  factory: require => {
    const React = require('react')
    const h = React.createElement

    const NS = 'search-digest'
    const TAB_ID = 'search-digest'
    const LABEL = '搜索摘要'

    const EFFORT_NONE = ''

    /** Coerce a model catalog answer into provider rows with their models and efforts. */
    function providersOf(value) {
      const rows = Array.isArray(value) ? value : Array.isArray(value?.groups) ? value.groups : []
      return rows
        .map(row => {
          const id = typeof row === 'string' ? row : row?.id ?? row?.provider
          if (typeof id !== 'string' || id === '') return undefined
          const models = Array.isArray(row?.models) ? row.models : []
          return { id, models: models.map(modelOf).filter(Boolean) }
        })
        .filter(Boolean)
    }

    function modelOf(row) {
      const id = typeof row === 'string' ? row : row?.id
      if (typeof id !== 'string' || id === '') return undefined
      const efforts = Array.isArray(row?.reasoning?.efforts)
        ? row.reasoning.efforts
        : Array.isArray(row?.reasoningEfforts) ? row.reasoningEfforts : []
      return {
        id,
        name: typeof row?.name === 'string' && row.name !== '' ? row.name : id,
        efforts: efforts
          .map(effort => (typeof effort === 'string' ? effort : effort?.id))
          .filter(effort => typeof effort === 'string' && effort !== ''),
      }
    }

    function label(text, control) {
      return h('label', { style: { display: 'block', marginBottom: 12 } },
        h('span', { style: { display: 'block', marginBottom: 4, fontSize: 12, opacity: 0.75 } }, text),
        control)
    }

    const selectStyle = { width: '100%', padding: '6px 8px', font: 'inherit' }

    function Select({ value, options, onChange, placeholder }) {
      return h('select', {
        style: selectStyle,
        value: value ?? '',
        onChange: event => onChange(event.target.value),
      },
        placeholder === undefined ? null : h('option', { value: '' }, placeholder),
        options.map(option => h('option', { key: option.value, value: option.value }, option.label)))
    }

    function NumberField({ value, min, max, onChange }) {
      return h('input', {
        type: 'number',
        style: selectStyle,
        value: value ?? '',
        min,
        max,
        onChange: event => {
          const raw = event.target.value
          onChange(raw === '' ? undefined : Number(raw))
        },
      })
    }

    function Card({ face }) {
      const [snapshot, setSnapshot] = React.useState(() => face.form.getSnapshot())
      const [catalog, setCatalog] = React.useState(() => face.catalog.getSnapshot())
      const [notice, setNotice] = React.useState('')

      React.useEffect(() => {
        const offForm = face.form.subscribe(() => setSnapshot(face.form.getSnapshot()))
        const offCatalog = face.catalog.subscribe(() => setCatalog(face.catalog.getSnapshot()))
        void face.refresh()
        return () => {
          offForm()
          offCatalog()
        }
      }, [])

      if (snapshot.status === 'unavailable') {
        return h('p', null, '此部署没有为该插件开放设置。')
      }
      if (snapshot.status === 'loading' || snapshot.value === undefined) {
        return h('p', null, '载入中…')
      }

      const value = snapshot.value
      const providers = catalog.providers
      const current = providers.find(entry => entry.id === value.provider)
      const models = current?.models ?? []
      const model = models.find(entry => entry.id === value.model)
      const efforts = model?.efforts ?? []

      const write = (field, next) => {
        setNotice('保存中…')
        void face.form.set(field, next).then(ok => setNotice(ok ? '已保存' : '保存被拒绝'))
      }

      const disabled = !snapshot.writable

      return h('div', null,
        h('p', { style: { marginTop: 0, opacity: 0.75, fontSize: 13 } },
          '这些值决定搜索摘要与网页摘要用哪个模型。列表来自当前 profile 已注册的路由。'),
        catalog.error === undefined ? null : h('p', { style: { color: '#b45309', fontSize: 13 } },
          `模型目录读取失败，已退回手填：${catalog.error}`),
        label('启用搜索摘要 digest',
          h('input', {
            type: 'checkbox',
            checked: value.digest !== false,
            onChange: event => write('digest', event.target.checked),
          })),
        label('启用网页摘要 digestFetch',
          h('input', {
            type: 'checkbox',
            checked: value.digestFetch !== false,
            onChange: event => write('digestFetch', event.target.checked),
          })),
        label('搜索 provider 的注册 id（webProviderId，改完需重挂插件）',
          h('input', {
            style: selectStyle,
            defaultValue: value.webProviderId,
            onBlur: event => write('webProviderId', event.target.value),
          })),
        label('抓取 provider 的注册 id（fetchProviderId，改完需重挂插件）',
          h('input', {
            style: selectStyle,
            defaultValue: value.fetchProviderId,
            onBlur: event => write('fetchProviderId', event.target.value),
          })),
        label('被包装的 provider（baseProviderId）',
          h('input', {
            style: selectStyle,
            defaultValue: value.baseProviderId,
            onBlur: event => write('baseProviderId', event.target.value),
          })),
        label('提供方 provider',
          catalog.error === undefined
            ? h(Select, {
              value: value.provider,
              options: providers.map(entry => ({ value: entry.id, label: entry.id })),
              onChange: next => write('provider', next),
            })
            : h('input', {
              style: selectStyle,
              defaultValue: value.provider,
              onBlur: event => write('provider', event.target.value),
            })),
        label('模型 model',
          catalog.error === undefined
            ? h(Select, {
              value: value.model,
              options: models.map(entry => ({ value: entry.id, label: entry.name })),
              onChange: next => write('model', next),
            })
            : h('input', {
              style: selectStyle,
              defaultValue: value.model,
              onBlur: event => write('model', event.target.value),
            })),
        label('思考强度 reasoningEffort',
          catalog.error === undefined
            ? h(Select, {
              value: value.reasoningEffort ?? '',
              options: efforts.map(effort => ({ value: effort, label: effort })),
              placeholder: '（用模型默认值）',
              onChange: next => write('reasoningEffort', next === EFFORT_NONE ? '' : next),
            })
            : h('input', {
              style: selectStyle,
              defaultValue: value.reasoningEffort,
              onBlur: event => write('reasoningEffort', event.target.value),
            })),
        label('每个来源进入提示词的最大字符数 maxSnippetChars',
          h(NumberField, {
            value: value.maxSnippetChars, min: 80, max: 4000,
            onChange: next => write('maxSnippetChars', next),
          })),
        label('网页保留原文上限 maxFetchChars（0 = 只留摘要）',
          h(NumberField, {
            value: value.maxFetchChars, min: 0, max: 200000,
            onChange: next => write('maxFetchChars', next),
          })),
        label('网页送进摘要的正文上限 maxFetchInputChars',
          h(NumberField, {
            value: value.maxFetchInputChars, min: 500, max: 400000,
            onChange: next => write('maxFetchInputChars', next),
          })),
        label('摘要字数上限 maxWords',
          h(NumberField, {
            value: value.maxWords, min: 40, max: 1200,
            onChange: next => write('maxWords', next),
          })),
        label('摘要输出 token 上限 maxOutputTokens',
          h(NumberField, {
            value: value.maxOutputTokens, min: 128, max: 8192,
            onChange: next => write('maxOutputTokens', next),
          })),
        label('摘要调用超时（毫秒）llmTimeoutMs',
          h(NumberField, {
            value: value.llmTimeoutMs, min: 1000, max: 110000,
            onChange: next => write('llmTimeoutMs', next),
          })),
        h('p', { style: { fontSize: 12, opacity: 0.7, marginBottom: 0 } },
          disabled ? '此部署以只读方式保存设置。' : notice))
    }

    const inject = ['slots', 'configForms', 'remote']

    /** A form that never resolves, so a refused namespace shows the reason instead of breaking the tab. */
    function unavailableForm(error) {
      const snapshot = {
        status: 'unavailable',
        value: undefined,
        base: undefined,
        user: undefined,
        revision: undefined,
        writable: false,
        error: String(error?.message ?? error),
      }
      return {
        getSnapshot: () => snapshot,
        subscribe: () => () => {},
        set: async () => false,
      }
    }

    function apply(ctx) {
      let form
      try {
        form = ctx.configForms.form(NS)
      } catch (error) {
        form = unavailableForm(error)
      }

      const catalog = (() => {
        let snapshot = { providers: [], error: undefined }
        const listeners = new Set()
        const publish = next => {
          snapshot = next
          for (const listener of listeners) listener()
        }
        return {
          getSnapshot: () => snapshot,
          subscribe(listener) {
            listeners.add(listener)
            return () => listeners.delete(listener)
          },
          async refresh() {
            try {
              const answer = await ctx.remote.session.modelCatalog()
              if (answer !== undefined && answer.ok === false) {
                throw new Error(answer.error?.message ?? 'model catalog unavailable')
              }
              const catalog = answer !== undefined && answer.ok === true ? answer.value : answer
              publish({ providers: providersOf(catalog), error: undefined })
            } catch (error) {
              publish({ providers: [], error: String(error?.message ?? error) })
            }
          },
        }
      })()

      const face = { form, catalog, refresh: () => catalog.refresh() }

      ctx.effect(() => ctx.slots.inject('settings.plugins.tab', () => ctx.slots.register({
        name: 'settings.plugins.tab',
        id: TAB_ID,
        order: 40,
        label: () => LABEL,
        inject: () => face,
      }, Card)), 'search-digest: settings tab')
    }

    return { name: 'search-digest-settings', inject, apply }
  },
})
