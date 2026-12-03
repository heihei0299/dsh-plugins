/** Entry: register a search provider that digests what the wrapped provider returns. */

import { resolveConfig } from './src/config.js'
import { createDigestProvider } from './src/provider.js'

export { Config } from './src/config.js'

export const name = 'search-digest'
export const inject = ['web', 'llm']

/**
 * Register the provider. The id is fixed at mount time because it is the
 * registry key; changing it in settings takes effect after a remount.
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
  const provider = createDigestProvider(services)
  ctx.effect(
    () => ctx.web.registerSearchProvider(provider),
    `search-digest: register search provider ${provider.id}`,
  )
}
