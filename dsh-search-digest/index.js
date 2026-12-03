/** Entry: register search and fetch providers that digest what the wrapped providers return. */

import { resolveConfig } from './src/config.js'
import { createDigestFetchProvider } from './src/fetch-provider.js'
import { createDigestProvider } from './src/provider.js'

export { Config } from './src/config.js'

export const name = 'search-digest'
export const inject = ['web', 'llm']

/**
 * Register both providers. The id is fixed at mount time because it is the
 * registry key; changing it in settings takes effect after a remount. Search
 * and fetch live in separate registries, so one id serves both.
 * @param ctx - context exposing the web seam and the LLM runtime.
 * @param config - row configuration; every key falls back to a default.
 */
export function apply(ctx, config) {
  const services = {
    // Read the services per call: an HMR replacement of either service would
    // leave a reference captured here pointing at the retired instance.
    get web() {
      return ctx.web
    },
    get llm() {
      return ctx.llm
    },
    // Same reason, for configuration: a settings-page save rewrites the volatile
    // holders in place without remounting this plugin.
    get config() {
      return resolveConfig(config)
    },
  }
  const search = createDigestProvider(services)
  const fetch = createDigestFetchProvider(services)
  ctx.effect(
    () => ctx.web.registerSearchProvider(search),
    `search-digest: register search provider ${search.id}`,
  )
  ctx.effect(
    () => ctx.web.registerFetchProvider(fetch),
    `search-digest: register fetch provider ${fetch.id}`,
  )
}
