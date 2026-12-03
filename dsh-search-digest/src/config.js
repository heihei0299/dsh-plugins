/** Row configuration: the settings-form schema, and the resolver the provider reads. */

import z from '@deepseek-ai/schemastery'

/** Defaults shared by the schema and the resolver, so the two cannot drift. */
export const DEFAULTS = Object.freeze({
  digest: true,
  webProviderId: 'search-digest',
  fetchProviderId: 'page-digest',
  baseProviderId: 'modsearch',
  provider: 'magpie',
  model: 'opencode-go/hy4-flash',
  reasoningEffort: '',
  maxSnippetChars: 320,
  maxFetchChars: 4000,
  maxFetchInputChars: 12000,
  maxWords: 220,
  maxOutputTokens: 2000,
  llmTimeoutMs: 30000,
})

/**
 * Settings-form schema. Every field is volatile: that is what makes the fields
 * appear in the settings page, and it also means the loader hands `apply` a
 * `{ get }` holder per field instead of a plain value.
 */
export const Config = z.object({
  digest: z
    .boolean()
    .default(DEFAULTS.digest)
    .description('关掉后本 provider 只透传底层搜索结果，不做摘要')
    .volatile(),
  digestFetch: z
    .boolean()
    .default(DEFAULTS.digestFetch)
    .description('关掉后本 fetch provider 只透传底层页面内容，不做摘要')
    .volatile(),
  webProviderId: z
    .string()
    .min(1)
    .default(DEFAULTS.webProviderId)
    .description('搜索 provider 在 web 注册表里的 id；改完需要重挂插件')
    .volatile(),
  fetchProviderId: z
    .string()
    .min(1)
    .default(DEFAULTS.fetchProviderId)
    .description('抓取 provider 在 web 注册表里的 id；与上游 modsearch、http-proxy 不同名')
    .volatile(),
  baseProviderId: z
    .string()
    .min(1)
    .default(DEFAULTS.baseProviderId)
    .description('被包装的搜索 provider id，摘要基于它的结果生成')
    .volatile(),
  provider: z
    .string()
    .min(1)
    .default(DEFAULTS.provider)
    .description('摘要调用使用的供应商路由 id，取自 profile 里已配置的模型')
    .volatile(),
  model: z
    .string()
    .min(1)
    .default(DEFAULTS.model)
    .description('该路由下的模型 id；摘要器不需要大模型')
    .volatile(),
  reasoningEffort: z
    .string()
    .default(DEFAULTS.reasoningEffort)
    .description('思考强度 id（如 low、high、max），留空用模型默认值')
    .volatile(),
  maxSnippetChars: z
    .number()
    .step(1)
    .min(40)
    .max(2000)
    .default(DEFAULTS.maxSnippetChars)
    .description('每个来源送去摘要的片段字符数')
    .volatile(),
  maxFetchChars: z
    .number()
    .step(1)
    .min(0)
    .max(200000)
    .default(DEFAULTS.maxFetchChars)
    .description('摘要之后保留的原文上限（字符）；0 表示只留摘要')
    .volatile(),
  maxFetchInputChars: z
    .number()
    .step(1)
    .min(500)
    .max(400000)
    .default(DEFAULTS.maxFetchInputChars)
    .description('整页正文送进摘要调用前的截断长度')
    .volatile(),
  maxWords: z
    .number()
    .step(1)
    .min(40)
    .max(600)
    .default(DEFAULTS.maxWords)
    .description('摘要长度目标（字数）')
    .volatile(),
  maxOutputTokens: z
    .number()
    .step(1)
    .min(64)
    .max(8000)
    .default(DEFAULTS.maxOutputTokens)
    .description('摘要调用的输出 token 上限；思考型模型要留足预算')
    .volatile(),
  llmTimeoutMs: z
    .number()
    .step(1)
    .min(1000)
    .max(110000)
    .default(DEFAULTS.llmTimeoutMs)
    .description('摘要调用单独的截止时间（毫秒）')
    .volatile(),
})

/**
 * Unwrap a volatile holder. Plain values pass through, so a direct caller and
 * the loader-validated config take the same path.
 * @param value - holder, plain value, or nothing.
 * @returns the unwrapped value.
 */
function unwrap(value) {
  return typeof value?.get === 'function' ? value.get() : value
}

/**
 * Read one key, falling back to its default when the row leaves it unset.
 * @param raw - row config or a request-scoped cache of it.
 * @param key - configuration key.
 * @returns the raw or default value.
 */
function pick(raw, key) {
  const value = unwrap(raw[key])
  return value === undefined || value === null ? DEFAULTS[key] : value
}

/**
 * Require one non-empty string.
 * @param name - configuration key.
 * @param value - raw value.
 * @returns the trimmed string.
 */
function requiredText(name, value) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (text === '') throw new Error(`dsh-search-digest: "${name}" must be a non-empty string`)
  return text
}

/**
 * Require an integer inside an inclusive range.
 * @param name - configuration key.
 * @param value - raw value.
 * @param min - smallest accepted value.
 * @param max - largest accepted value.
 * @returns the integer.
 */
function boundedInteger(name, value, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`dsh-search-digest: "${name}" must be an integer between ${String(min)} and ${String(max)}`)
  }
  return value
}

/**
 * Accept no reasoning effort, or one non-empty id the routed model declares.
 * The id list belongs to the model, not to this plugin, so only the shape is
 * checked here; the LLM service rejects an unsupported id at call time.
 * @param value - raw configuration value.
 * @returns a lowercase effort id, or null to let the model choose its default.
 */
function optionalEffort(value) {
  if (value === null || value === undefined || value === '') return null
  return requiredText('reasoningEffort', value).toLowerCase()
}

/**
 * Apply defaults and reject a configuration the provider cannot honor. Never
 * feeds the config back through {@link Config}: the loader already validated
 * it, and re-validating a resolved config throws on the volatile holders.
 * @param config - row config, with volatile fields as holders.
 * @returns a frozen configuration.
 */
export function resolveConfig(config) {
  const raw = config ?? {}
  return Object.freeze({
    digest: pick(raw, 'digest') !== false,
    digestFetch: pick(raw, 'digestFetch') !== false,
    webProviderId: requiredText('webProviderId', pick(raw, 'webProviderId')),
    fetchProviderId: requiredText('fetchProviderId', pick(raw, 'fetchProviderId')),
    baseProviderId: requiredText('baseProviderId', pick(raw, 'baseProviderId')),
    provider: requiredText('provider', pick(raw, 'provider')),
    model: requiredText('model', pick(raw, 'model')),
    reasoningEffort: optionalEffort(pick(raw, 'reasoningEffort')),
    maxSnippetChars: boundedInteger('maxSnippetChars', pick(raw, 'maxSnippetChars'), 40, 2000),
    maxFetchChars: boundedInteger('maxFetchChars', pick(raw, 'maxFetchChars'), 0, 200000),
    maxFetchInputChars: boundedInteger('maxFetchInputChars', pick(raw, 'maxFetchInputChars'), 500, 400000),
    maxWords: boundedInteger('maxWords', pick(raw, 'maxWords'), 40, 600),
    maxOutputTokens: boundedInteger('maxOutputTokens', pick(raw, 'maxOutputTokens'), 64, 8000),
    llmTimeoutMs: boundedInteger('llmTimeoutMs', pick(raw, 'llmTimeoutMs'), 1000, 110000),
  })
}
