/**
 * Configuration normalization for the GAF preset plugin.
 *
 * Every value is validated once at preset activation; malformed configuration
 * fails loudly instead of degrading into a different repository or role.
 *
 * @module @local/dsh-git-federation/src/config
 */

import path from 'node:path'

/** Architecture and package version. */
export const VERSION = '0.1.1-alpha.0'

/** Node schema version carried by every `node.json`. */
export const NODE_SCHEMA = 'dsh.node/0.1'

/** Role ids used by the GAF architecture. */
export const ROLES = Object.freeze({
  A1: {
    id: 'A1',
    name: 'Lead architect',
    preset: 'git-federation-lead',
    writes: 'specs, commons approvals, releases',
  },
  M2: {
    id: 'M2',
    name: 'Implementation node',
    preset: 'git-federation-node',
    writes: 'worktree work refs',
  },
  V4: {
    id: 'V4',
    name: 'Independent verifier',
    preset: 'git-federation-verifier',
    writes: 'evidence refs',
  },
})

const DEFAULTS = Object.freeze({
  mode: 'preset',
  role: 'A1',
  root: null,
  worktreeRoot: '.dsh/worktrees',
  verifyRoot: '.dsh/verify',
  refsNamespace: 'refs/dsh',
  factsPath: 'facts',
  gitPath: 'git',
  timeoutMs: 120_000,
  maxFactsSlots: 100,
  autoCommitOnTurnEnd: true,
  subagentProvider: 'spawn',
  nodePreset: 'git-federation-node',
  verifierPreset: 'git-federation-verifier',
})

/**
 * Fail a configuration value with a stable message.
 * @param {string} field
 * @param {string} reason
 * @returns {never}
 */
function invalid(field, reason) {
  throw new Error(`gaf config: ${field} ${reason}`)
}

/**
 * Normalize one preset row config into a frozen, validated object.
 * @param {Record<string, unknown> | undefined} raw
 * @returns {Readonly<typeof DEFAULTS & { role: string; root: string | null; roleName: string; rolePreset: string }>}
 */
export function normalizeConfig(raw) {
  if (raw !== undefined && (raw === null || typeof raw !== 'object' || Array.isArray(raw))) {
    invalid('config', 'must be an object')
  }
  const source = raw ?? {}
  const mode = source.mode ?? DEFAULTS.mode
  if (mode !== 'preset' && mode !== 'host') {
    invalid('mode', 'must be preset or host')
  }
  const role = source.role ?? DEFAULTS.role
  if (typeof role !== 'string' || !Object.hasOwn(ROLES, role)) {
    invalid('role', `must be one of ${Object.keys(ROLES).join(', ')}`)
  }

  const root = source.root ?? DEFAULTS.root
  if (root !== null && (typeof root !== 'string' || !path.isAbsolute(root))) {
    invalid('root', 'must be null (Session working directory) or an absolute path')
  }

  const worktreeRoot = source.worktreeRoot ?? DEFAULTS.worktreeRoot
  assertRelativePath('worktreeRoot', worktreeRoot)
  const verifyRoot = source.verifyRoot ?? DEFAULTS.verifyRoot
  assertRelativePath('verifyRoot', verifyRoot)

  const refsNamespace = source.refsNamespace ?? DEFAULTS.refsNamespace
  if (typeof refsNamespace !== 'string' || !/^refs\/[A-Za-z0-9._\/-]+$/.test(refsNamespace)) {
    invalid('refsNamespace', 'must be a valid refs/... namespace')
  }
  if (!refsNamespace.startsWith('refs/dsh')) {
    invalid('refsNamespace', 'must stay inside refs/dsh')
  }

  const factsPath = source.factsPath ?? DEFAULTS.factsPath
  if (typeof factsPath !== 'string' || factsPath.trim() === '') {
    invalid('factsPath', 'must be a non-empty command or path')
  }

  const gitPath = source.gitPath ?? DEFAULTS.gitPath
  if (typeof gitPath !== 'string' || gitPath.trim() === '') {
    invalid('gitPath', 'must be a non-empty command or path')
  }

  const timeoutMs = source.timeoutMs ?? DEFAULTS.timeoutMs
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 3_600_000) {
    invalid('timeoutMs', 'must be an integer between 1000 and 3600000')
  }

  const maxFactsSlots = source.maxFactsSlots ?? DEFAULTS.maxFactsSlots
  if (!Number.isInteger(maxFactsSlots) || maxFactsSlots < 1 || maxFactsSlots > 1_000) {
    invalid('maxFactsSlots', 'must be an integer between 1 and 1000')
  }

  const autoCommitOnTurnEnd = source.autoCommitOnTurnEnd ?? DEFAULTS.autoCommitOnTurnEnd
  if (typeof autoCommitOnTurnEnd !== 'boolean') {
    invalid('autoCommitOnTurnEnd', 'must be a boolean')
  }

  const subagentProvider = source.subagentProvider ?? DEFAULTS.subagentProvider
  if (typeof subagentProvider !== 'string' || subagentProvider.trim() === '') {
    invalid('subagentProvider', 'must be a non-empty provider name')
  }
  const nodePreset = source.nodePreset ?? DEFAULTS.nodePreset
  if (typeof nodePreset !== 'string' || nodePreset.trim() === '') invalid('nodePreset', 'must be a non-empty preset id')
  const verifierPreset = source.verifierPreset ?? DEFAULTS.verifierPreset
  if (typeof verifierPreset !== 'string' || verifierPreset.trim() === '') invalid('verifierPreset', 'must be a non-empty preset id')

  return Object.freeze({
    ...DEFAULTS,
    ...source,
    mode,
    role,
    roleName: ROLES[role].name,
    rolePreset: ROLES[role].preset,
    root,
    worktreeRoot,
    verifyRoot,
    refsNamespace,
    factsPath,
    gitPath,
    timeoutMs,
    maxFactsSlots,
    autoCommitOnTurnEnd,
    subagentProvider,
    nodePreset,
    verifierPreset,
  })
}

/**
 * Require a safe repository-relative path without traversal.
 * @param {string} field
 * @param {unknown} value
 * @returns {void}
 */
function assertRelativePath(field, value) {
  if (typeof value !== 'string' || value === '' || path.isAbsolute(value)) {
    invalid(field, 'must be a non-empty repository-relative path')
  }
  const normalized = path.posix.normalize(value.replaceAll('\\', '/'))
  if (normalized === '..' || normalized.startsWith('../') || normalized.includes('/../')) {
    invalid(field, 'must not escape the repository')
  }
  if (normalized.startsWith('.git') || normalized === '.git') {
    invalid(field, 'must not point into .git')
  }
}
