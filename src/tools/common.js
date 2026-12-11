/**
 * Shared helpers for model-facing GAF tools.
 *
 * Definitions are plain `ToolDefinition` objects with raw JSON Schema
 * parameters. Because we do not depend on `@deepseek-ai/dsh-tools` at runtime,
 * every tool validates its own arguments before touching Git or the filesystem.
 *
 * @module @local/dsh-git-federation/src/tools/common
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { fail } from '../errors.js'

/**
 * Build one text content block.
 * @param {string} text
 * @returns {Array<{ type: 'text'; text: string }>}
 */
export function textContent(text) {
  return [{ type: 'text', text }]
}

/**
 * Build the implicit parameter object schema.
 * @param {Record<string, object>} properties
 * @param {string[]} required
 * @param {string} [description]
 * @returns {Record<string, unknown>}
 */
export function objectSchema(properties, required = [], description) {
  return {
    type: 'object',
    additionalProperties: false,
    ...(description === undefined ? {} : { description }),
    properties,
    ...(required.length === 0 ? {} : { required }),
  }
}

/**
 * @param {string} description
 * @param {{ maxLength?: number; enum?: string[]; default?: string }} [options]
 * @returns {Record<string, unknown>}
 */
export function stringSchema(description, options = {}) {
  return {
    type: 'string',
    description,
    ...(options.maxLength === undefined ? {} : { maxLength: options.maxLength }),
    ...(options.enum === undefined ? {} : { enum: options.enum }),
    ...(options.default === undefined ? {} : { default: options.default }),
  }
}

/**
 * @param {string} description
 * @param {{ default?: number; minimum?: number; maximum?: number }} [options]
 * @returns {Record<string, unknown>}
 */
export function integerSchema(description, options = {}) {
  return {
    type: 'integer',
    description,
    ...(options.minimum === undefined ? {} : { minimum: options.minimum }),
    ...(options.maximum === undefined ? {} : { maximum: options.maximum }),
    ...(options.default === undefined ? {} : { default: options.default }),
  }
}

/**
 * @param {string} description
 * @param {{ default?: boolean }} [options]
 * @returns {Record<string, unknown>}
 */
export function booleanSchema(description, options = {}) {
  return {
    type: 'boolean',
    description,
    ...(options.default === undefined ? {} : { default: options.default }),
  }
}

/**
 * @param {Record<string, unknown>} items
 * @param {string} description
 * @returns {Record<string, unknown>}
 */
export function arraySchema(items, description) {
  return { type: 'array', description, items }
}

/**
 * Reject non-object and unknown keys.
 * @param {unknown} args
 * @param {{ required?: string[]; optional?: string[] }} shape
 * @returns {Record<string, unknown>}
 */
export function checkArgs(args, shape) {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    fail('INVALID_ARGUMENT', 'arguments must be a JSON object')
  }
  const allowed = new Set([...(shape.required ?? []), ...(shape.optional ?? [])])
  for (const key of Object.keys(args)) {
    if (!allowed.has(key)) fail('INVALID_ARGUMENT', `unknown argument: ${key}`)
  }
  for (const key of shape.required ?? []) {
    if (!Object.hasOwn(args, key) || args[key] === undefined) {
      fail('INVALID_ARGUMENT', `missing required argument: ${key}`)
    }
  }
  return /** @type {Record<string, unknown>} */ (args)
}

/**
 * @param {Record<string, unknown>} args
 * @param {string} key
 * @param {{ max?: number }} [options]
 * @returns {string}
 */
export function requireString(args, key, options = {}) {
  const value = args[key]
  if (typeof value !== 'string' || value.trim() === '') {
    fail('INVALID_ARGUMENT', `${key} must be a non-empty string`)
  }
  if (options.max !== undefined && value.length > options.max) {
    fail('INVALID_ARGUMENT', `${key} must be at most ${options.max} characters`)
  }
  return value
}

/**
 * @param {Record<string, unknown>} args
 * @param {string} key
 * @param {{ max?: number }} [options]
 * @returns {string | undefined}
 */
export function optionalString(args, key, options = {}) {
  if (args[key] === undefined || args[key] === null) return undefined
  return requireString(args, key, options)
}

/**
 * @param {Record<string, unknown>} args
 * @param {string} key
 * @param {{ maxItems?: number }} [options]
 * @returns {string[]}
 */
export function optionalStringArray(args, key, options = {}) {
  const value = args[key]
  if (value === undefined) return []
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string' || item.trim() === '')) {
    fail('INVALID_ARGUMENT', `${key} must be an array of non-empty strings`)
  }
  if (options.maxItems !== undefined && value.length > options.maxItems) {
    fail('INVALID_ARGUMENT', `${key} must contain at most ${options.maxItems} items`)
  }
  return value
}

/**
 * Reject absolute paths and traversal for a repository-relative value.
 * @param {string} field
 * @param {string} value
 * @returns {string} normalized POSIX path
 */
export function safeRepoPath(field, value) {
  if (typeof value !== 'string' || value === '') fail('INVALID_PATH', `${field} must be a non-empty path`)
  if (path.isAbsolute(value) || /^[A-Za-z]:[\\/]/.test(value)) {
    fail('INVALID_PATH', `${field} must be repository-relative: ${value}`)
  }
  const normalized = path.posix.normalize(value.replaceAll('\\', '/'))
  if (normalized === '..' || normalized.startsWith('../') || normalized.includes('/../')) {
    fail('INVALID_PATH', `${field} must not escape the repository: ${value}`)
  }
  if (normalized === '.git' || normalized.startsWith('.git/')) {
    fail('INVALID_PATH', `${field} must not point into .git: ${value}`)
  }
  return normalized
}

/**
 * Resolve the repository root for a tool call: preset override or Session cwd.
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 * @param {{ agent?: { session?: { header?: { cwd?: string } } } }} exec
 * @returns {Promise<string>}
 */
export async function resolveRepoRoot(config, exec) {
  const candidate = config.root
    ?? exec.agent?.session?.header?.cwd
  if (typeof candidate !== 'string' || candidate === '') {
    fail('SCOPE_DENIED', 'no repository root: the preset has no root and the session has no working directory')
  }
  if (!path.isAbsolute(candidate)) fail('INVALID_PATH', `repository root must be absolute: ${candidate}`)
  const real = await fs.realpath(candidate).catch(() => {
    fail('INVALID_PATH', `repository root does not exist: ${candidate}`)
  })
  const stat = await fs.stat(real).catch(() => undefined)
  if (!stat?.isDirectory()) fail('INVALID_PATH', `repository root is not a directory: ${candidate}`)
  return real
}

/**
 * Resolve a path inside a repository, rejecting traversal and symlink escapes.
 * @param {string} root
 * @param {string} value
 * @param {string} field
 * @returns {Promise<string>}
 */
export async function resolveInsideRepo(root, value, field) {
  const relative = safeRepoPath(field, value)
  const target = path.resolve(root, relative)
  const parent = await fs.realpath(path.dirname(target)).catch(() => undefined)
  if (parent === undefined) fail('INVALID_PATH', `${field} parent does not exist: ${value}`)
  const resolved = path.join(parent, path.basename(target))
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    fail('INVALID_PATH', `${field} escapes the repository: ${value}`)
  }
  return resolved
}

/**
 * Bound text for a tool result.
 * @param {string} text
 * @param {number} [limit]
 * @returns {string}
 */
export function truncate(text, limit = 4_000) {
  return text.length <= limit ? text : `${text.slice(0, limit)}\n… [truncated ${text.length - limit} chars]`
}
