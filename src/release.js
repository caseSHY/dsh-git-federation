/**
 * Release gate policy from `gaf.release.yaml`.
 *
 * GAF defaults to no release. G7 runs only when `enabled: true` and the stage
 * is `beta` or `production`; `spike` and `trial` never tag. This is a small
 * reader for the documented top-level/nested keys, not a YAML engine. Remote
 * GitHub releases are intentionally not implemented: the default is a local
 * annotated tag and optional local bundle.
 *
 * @module @local/dsh-git-federation/src/release
 */

import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fail } from './errors.js'

/** Release version shape: 0.1.<patch>-alpha.0. */
export const RELEASE_VERSION_RE = /^0\.1\.[0-9]+-alpha\.0$/

/** Default local tag pattern. */
export const DEFAULT_TAG_PATTERN = 'dsh/releases/{version}'

/**
 * Parse the scalar subset of `gaf.release.yaml` that G7 needs.
 * @param {string} raw
 * @param {boolean} [exists]
 * @returns {{
 *   enabled: boolean; stage: string | null; raw: string; exists: boolean;
 *   tagPattern: string; bundleEnabled: boolean; bundleIncludeNodes: boolean;
 *   githubRelease: boolean; rollbackRequired: boolean; rollbackPlan: string | null;
 * }}
 */
export function parseReleasePolicy(raw, exists = true) {
  const flat = flattenYaml(raw)
  const tagPattern = flat['tagPattern'] ?? DEFAULT_TAG_PATTERN
  return {
    enabled: bool(flat.enabled, false),
    stage: flat.stage ?? null,
    raw,
    exists,
    tagPattern,
    bundleEnabled: bool(flat['bundle.enabled'], false),
    bundleIncludeNodes: bool(flat['bundle.includeNodes'], true),
    githubRelease: bool(flat['github.release'], false),
    rollbackRequired: bool(flat['rollback.required'], false),
    rollbackPlan: flat['rollback.plan'] ?? null,
  }
}

/**
 * Read the release switch from a repository working tree (bootstrap helper).
 * `node.release` itself reads the bound config snapshot instead.
 * @param {string} root
 * @returns {Promise<ReturnType<typeof parseReleasePolicy>>}
 */
export async function readReleasePolicy(root) {
  const file = path.join(root, 'gaf.release.yaml')
  try {
    return parseReleasePolicy(await fs.readFile(file, 'utf8'), true)
  } catch {
    return parseReleasePolicy('', false)
  }
}

/**
 * Fail unless the policy admits a production release.
 * @param {ReturnType<typeof parseReleasePolicy>} policy
 * @param {string} version
 * @returns {void}
 */
export function assertReleaseAllowed(policy, version) {
  if (!RELEASE_VERSION_RE.test(version)) {
    fail('INVALID_ARGUMENT', `release version must look like 0.1.<patch>-alpha.0, got ${version}`)
  }
  if (!policy.exists) {
    fail('GATE_FAILED', 'gaf.release.yaml is missing; GAF defaults to release.enabled: false')
  }
  if (!policy.enabled) {
    fail('GATE_FAILED', 'release.enabled is false; G7 does not run')
  }
  if (policy.stage !== 'beta' && policy.stage !== 'production') {
    fail('GATE_FAILED', `release stage ${policy.stage ?? '(missing)'} is not beta/production; G7 does not run`)
  }
  if (policy.githubRelease) {
    fail('GATE_FAILED', 'github.release: true is not supported by this local-only release path; set it to false')
  }
  releaseTagName(policy, version)
}

/**
 * Render the release tag name from the configured pattern.
 * @param {ReturnType<typeof parseReleasePolicy>} policy
 * @param {string} version
 * @returns {string}
 */
export function releaseTagName(policy, version) {
  const name = (policy.tagPattern || DEFAULT_TAG_PATTERN).replaceAll('{version}', version)
  if (!/^[A-Za-z0-9._\/-]+$/.test(name) || name.startsWith('/') || name.endsWith('/') || name.includes('..')) {
    fail('INVALID_ARGUMENT', `invalid release tag pattern result: ${name}`)
  }
  return name
}

/**
 * The annotated tag ref for a release version.
 * @param {ReturnType<typeof parseReleasePolicy>} policy
 * @param {string} version
 * @returns {string}
 */
export function releaseTagRef(policy, version) {
  return `refs/tags/${releaseTagName(policy, version)}`
}

/**
 * Flatten a tiny YAML subset into dotted keys. Only `key: scalar` lines and
 * one indentation level are supported; lists/comments are ignored.
 * @param {string} raw
 * @returns {Record<string, string>}
 */
function flattenYaml(raw) {
  /** @type {Record<string, string>} */
  const values = {}
  let section = ''
  for (const original of raw.split(/\r?\n/)) {
    const line = original.replace(/\s+#.*$/, '')
    if (line.trim() === '' || line.trim().startsWith('#')) continue
    const nested = /^\s+([A-Za-z0-9_]+):\s*(.*)$/.exec(line)
    if (nested) {
      if (section !== '') values[`${section}.${nested[1]}`] = scalar(nested[2])
      continue
    }
    const top = /^([A-Za-z0-9_]+):\s*(.*)$/.exec(line)
    if (top) {
      section = top[1]
      if (top[2] !== '') values[section] = scalar(top[2])
    }
  }
  return values
}

/**
 * @param {string} value
 * @returns {string}
 */
function scalar(value) {
  const trimmed = value.trim()
  if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

/**
 * @param {string | undefined} value
 * @param {boolean} fallback
 * @returns {boolean}
 */
function bool(value, fallback) {
  if (value === 'true') return true
  if (value === 'false') return false
  return fallback
}

/**
 * Hash a release bundle without loading it into memory.
 * @param {string} file
 * @returns {Promise<string>} `sha256:<hex>`
 */
export function hashFile(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(file)
    stream.on('data', chunk => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolve(`sha256:${hash.digest('hex')}`))
  })
}
