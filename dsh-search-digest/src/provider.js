/** A search provider that wraps another one and replaces its overview with a cited digest. */

import { digestSources } from './digest.js'

/**
 * Display name for a source without a title.
 * @param url - the source URL.
 * @returns its hostname, or the URL when it cannot be parsed.
 */
function hostnameOf(url) {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

/**
 * Number, de-duplicate, and keep the snippet of each source.
 * @param sources - the wrapped provider's sources.
 * @returns normalized sources with 1-based indexes.
 */
function normalizeSources(sources) {
  const normalized = []
  const seen = new Set()
  for (const source of Array.isArray(sources) ? sources : []) {
    if (source === null || typeof source !== 'object') continue
    if (typeof source.url !== 'string' || source.url === '') continue
    if (seen.has(source.url)) continue
    seen.add(source.url)
    const title = typeof source.title === 'string' && source.title.trim() !== ''
      ? source.title.trim()
      : hostnameOf(source.url)
    const snippet = typeof source.snippet === 'string'
      ? source.snippet
      : typeof source.content === 'string' ? source.content : ''
    normalized.push({ index: normalized.length + 1, title, url: source.url, snippet })
  }
  return normalized
}

/**
 * Read a wrapped provider out of the web runtime's own registries.
 * @param web - the host web service.
 * @param id - the provider id to wrap.
 * @param kind - which registry to read; the two are separate maps.
 * @returns the provider instance.
 * @throws {Error} when the id is not registered for that capability.
 */
export function wrappedProvider(web, id, kind = 'search') {
  const registry = kind === 'fetch' ? web?.fetchProviders : web?.searchProviders
  const method = kind === 'fetch' ? 'fetch' : 'search'
  const provider = registry instanceof Map ? registry.get(id) : undefined
  if (provider === undefined || typeof provider[method] !== 'function') {
    const known = registry instanceof Map ? [...registry.keys()].join(', ') : 'none'
    throw new Error(
      `dsh-search-digest cannot wrap ${kind} provider "${id}" (registered: ${known})`,
    )
  }
  return provider
}

/**
 * Truncate one snippet on a word boundary.
 * @param text - raw snippet.
 * @param limit - maximum characters.
 * @returns the snippet, marked with an ellipsis when shortened.
 */
function clip(text, limit) {
  const value = typeof text === 'string' ? text.replace(/\s+/gu, ' ').trim() : ''
  if (value.length <= limit) return value
  const cut = value.slice(0, limit)
  const space = cut.lastIndexOf(' ')
  return `${space > limit / 2 ? cut.slice(0, space) : cut}…`
}

/**
 * Build the provider.
 * @param services - the host web and LLM services plus resolved configuration.
 * @returns a provider ready for `ctx.web.registerSearchProvider`.
 */
export function createDigestProvider(services) {
  const id = services.config.webProviderId
  return {
    id,
    title: 'Search digest',
    description: 'Wraps another search provider and returns a cited digest in place of its overview',
    available: () => true,
    async search(request, signal) {
      const config = services.config
      const result = await wrappedProvider(services.web, config.baseProviderId).search(request, signal)
      if (!config.digest) return result
      const sources = normalizeSources(result?.sources)
      if (sources.length === 0) return result
      try {
        const digest = await digestSources(
          services.llm,
          config,
          { query: request.query, sources },
          signal,
        )
        // The digest carries the substance and the indexes; repeating every
        // snippet under it is what made a single search cost ~16k characters.
        return {
          ...result,
          content: digest.text,
          sources: sources.map(source => ({ url: source.url, title: source.title })),
        }
      } catch (error) {
        // The search itself succeeded: a failed digest must cost only the digest.
        signal?.throwIfAborted?.()
        return {
          ...result,
          sources: sources.map(source => ({
            url: source.url,
            title: source.title,
            snippet: clip(source.snippet, config.maxSnippetChars),
          })),
        }
      }
    },
  }
}
