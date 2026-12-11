/**
 * Release gate policy from `gaf.release.yaml`.
 *
 * GAF defaults to no release. G7 runs only when `enabled: true` and the stage
 * is `beta` or `production`; `spike` and `trial` never tag. The parser is a
 * deliberately small reader for the documented top-level keys, not a YAML
 * engine.
 *
 * @module @local/dsh-git-federation/src/release
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { fail } from './errors.js'

/** Release version shape: 0.1.<patch>-alpha.0. */
export const RELEASE_VERSION_RE = /^0\.1\.[0-9]+-alpha\.0$/

/**
 * Read the release switch.
 * @param {string} root
 * @returns {Promise<{ enabled: boolean; stage: string | null; raw: string; exists: boolean }>}
 */
export async function readReleasePolicy(root) {
  const file = path.join(root, 'gaf.release.yaml')
  let raw
  try {
    raw = await fs.readFile(file, 'utf8')
  } catch {
    return { enabled: false, stage: null, raw: '', exists: false }
  }
  return parseReleasePolicy(raw, true)
}

/**
 * Parse the release switch from YAML text.
 * @param {string} raw
 * @param {boolean} [exists]
 * @returns {{ enabled: boolean; stage: string | null; raw: string; exists: boolean }}
 */
export function parseReleasePolicy(raw, exists = true) {
  const enabled = /^enabled:\s*true\s*$/m.test(raw)
  const stageMatch = /^stage:\s*([A-Za-z0-9_-]+)\s*$/m.exec(raw)
  return { enabled, stage: stageMatch?.[1] ?? null, raw, exists }
}

/**
 * Fail unless the policy admits a production release.
 * @param {{ enabled: boolean; stage: string | null; exists: boolean }} policy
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
}

/**
 * The annotated tag ref for a release version.
 * @param {string} version
 * @returns {string}
 */
export function releaseTagRef(version) {
  if (!RELEASE_VERSION_RE.test(version)) fail('INVALID_ARGUMENT', `invalid release version: ${version}`)
  return `refs/tags/dsh/releases/${version}`
}
