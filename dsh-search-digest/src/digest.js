/**
 * One auxiliary model call that turns sources or a page into a cited digest.
 *
 * The call is deliberately standalone: it needs no session, carries no tools,
 * and never mutates the conversation. Its only output is text that the provider
 * hands back alongside the raw result.
 */

/**
 * System instruction for the search digest call.
 * @param config - resolved plugin configuration.
 * @returns the instruction text.
 */
export function digestSystemPrompt(config) {
  return [
    'Digest web search results for an AI coding agent that has not opened the pages.',
    'Input is JSON with "query", an optional "focus", and "sources" of {index, title, url, snippet}.',
    'Write what the agent needs to act, in this order:',
    '1. Answer the query directly in the first sentence or two.',
    '2. Add supporting detail only where it changes what the agent would do next.',
    `3. If "focus" is present, make it the spine of the digest; cut everything that does not serve it.`,
    'Rules:',
    '- Reproduce numbers, prices, dates, versions, names, and quoted wording exactly as the sources give them. Never round, convert, or fill in a figure from memory.',
    '- Mark every claim with the source index it came from, like [2] or [1][3]. Use only indexes present in the input.',
    '- When sources disagree, state both values with their indexes instead of picking one.',
    '- When the sources do not answer the query, say so in one sentence; do not pad with background.',
    '- Say nothing about search engines, engines failing, or your own process.',
    `Return plain text under about ${String(config.maxWords)} words: no preamble, no headings, no Markdown emphasis.`,
  ].join('\n')
}

/**
 * System instruction for the page digest call.
 * @param config - resolved plugin configuration.
 * @returns the instruction text.
 */
export function fetchSystemPrompt(config) {
  return [
    'Summarize one web page for an AI coding agent that has not opened it.',
    'Input is JSON with "url" and "content", the extracted page text.',
    'Write what the agent needs to act, in this order:',
    '1. One sentence on what the page is and whether it answers the obvious question about it.',
    '2. The points that change what the agent would do next, most important first.',
    'Rules:',
    '- Reproduce versions, numbers, commands, flags, names, and dates exactly as the page gives them.',
    '- Never add facts the page does not state.',
    '- If the page is mostly navigation, a paywall, a login wall, or unrelated to its title, say that plainly in one sentence instead of inventing content.',
    '- Say nothing about summarization, extraction, or your own process.',
    `Return plain text under about ${String(config.maxWords)} words: no preamble, no headings, no Markdown emphasis.`,
  ].join('\n')
}

/**
 * Truncate one text block on a word boundary when it is too long.
 * @param text - raw text.
 * @param limit - maximum characters.
 * @returns the text, marked with an ellipsis when shortened.
 */
export function clip(text, limit) {
  const value = text.replace(/\s+/gu, ' ').trim()
  if (value.length <= limit) return value
  const cut = value.slice(0, limit)
  const space = cut.lastIndexOf(' ')
  return `${space > limit / 2 ? cut.slice(0, space) : cut}…`
}

/**
 * Build the search digest input: numbered, clipped, and bounded by the source count.
 * @param request - the search query, optional focus, and normalized sources.
 * @param config - resolved plugin configuration.
 * @returns the JSON input text.
 */
export function buildDigestInput(request, config) {
  return JSON.stringify({
    query: request.query,
    ...request.focus === undefined ? {} : { focus: request.focus },
    sources: request.sources.map((source, position) => ({
      index: source.index ?? position + 1,
      title: source.title,
      url: source.url,
      snippet: clip(source.snippet ?? '', config.maxSnippetChars),
    })),
  })
}

/**
 * Build the page digest input, bounded independently of the search snippet cap.
 * @param url - the page URL.
 * @param content - extracted page text.
 * @param config - resolved plugin configuration.
 * @returns the JSON input text.
 */
export function buildFetchInput(url, content, config) {
  return JSON.stringify({ url, content: clip(content, config.maxFetchInputChars) })
}

/**
 * Run one digest call under its own deadline.
 * @param llm - the host LLM runtime.
 * @param config - resolved plugin configuration.
 * @param system - the system instruction.
 * @param input - the JSON input text.
 * @param signal - the caller's cancellation signal.
 * @returns the digest text and whether the model hit its token cap.
 * @throws {Error} when the route, the stream, or the output is unusable.
 */
async function runDigest(llm, config, system, input, signal) {
  if (llm === undefined || typeof llm.prepareCall !== 'function') {
    throw new Error('the host exposes no llm service')
  }
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(config.llmTimeoutMs)])
  try {
    const call = await llm.prepareCall({
      provider: config.provider,
      model: config.model,
      ...config.reasoningEffort === null ? {} : { reasoningEffort: config.reasoningEffort },
      maxTokens: config.maxOutputTokens,
    }, deadline)
    const chunks = call.stream({
      ...call.config,
      messages: [{ role: 'user', content: [{ type: 'text', text: input }] }],
      system,
      signal: deadline,
    })
    let text = ''
    let finish
    for await (const chunk of chunks) {
      if (chunk.type === 'text-delta') text += chunk.text
      else if (chunk.type === 'finish') finish = chunk.reason
    }
    const kind = finish?.kind
    if (kind === 'aborted' || kind === 'error') {
      throw new Error(`the digest model call ended with ${kind}`)
    }
    if (kind === 'tool-calls') {
      throw new Error('the digest model call returned a tool call instead of text')
    }
    const digest = text.trim()
    if (digest === '') throw new Error('the digest model call returned no text')
    return { text: digest, truncated: kind === 'max-tokens' }
  } catch (error) {
    signal.throwIfAborted()
    if (deadline.aborted) {
      throw new Error(`the digest model call timed out after ${String(config.llmTimeoutMs)}ms`)
    }
    throw error
  }
}

/**
 * Digest a set of search sources.
 * @param llm - the host LLM runtime.
 * @param config - resolved plugin configuration.
 * @param request - the search query, optional focus, and normalized sources.
 * @param signal - the caller's cancellation signal.
 * @returns the digest text and whether the model hit its token cap.
 */
export async function digestSources(llm, config, request, signal) {
  return await runDigest(llm, config, digestSystemPrompt(config), buildDigestInput(request, config), signal)
}

/**
 * Digest one fetched page.
 * @param llm - the host LLM runtime.
 * @param config - resolved plugin configuration.
 * @param url - the page URL.
 * @param content - extracted page text.
 * @param signal - the caller's cancellation signal.
 * @returns the digest text and whether the model hit its token cap.
 */
export async function digestPage(llm, config, url, content, signal) {
  return await runDigest(llm, config, fetchSystemPrompt(config), buildFetchInput(url, content, config), signal)
}
