/** A fetch provider that wraps another one and prepends a digest of the page. */

import { clip, digestPage } from './digest.js'
import { wrappedProvider } from './provider.js'

/**
 * Build the fetch provider.
 * @param services - the host web and LLM services plus resolved configuration.
 * @returns a provider ready for `ctx.web.registerFetchProvider`.
 */
export function createDigestFetchProvider(services) {
  const id = services.config.fetchProviderId
  return {
    id,
    title: 'Page digest',
    description: 'Fetches, then prepends a digest of the extracted page text',
    available: () => true,
    async fetch(request, signal) {
      const config = services.config
      const result = await wrappedProvider(services.web, config.baseProviderId, 'fetch').fetch(request, signal)
      if (!config.digestFetch) return result
      const content = typeof result?.body?.content === 'string' ? result.body.content : ''
      if (content.trim() === '') return result
      try {
        const digest = await digestPage(services.llm, config, request.url, content, signal)
        const kept = clip(content, config.maxFetchChars)
        return {
          ...result,
          body: { ...result.body, content: `${digest.text}\n\n---\n\n${kept}` },
          truncated: result.truncated === true || kept.length < content.replace(/\s+/gu, ' ').trim().length,
        }
      } catch (error) {
        // The fetch itself succeeded: a failed digest must cost only the digest.
        signal?.throwIfAborted?.()
        return result
      }
    },
  }
}
