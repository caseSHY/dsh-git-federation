/**
 * GAF node model: ids, phases, scope, coverage, canonical JSON and hashes.
 *
 * The field dictionary is the architecture's `MODEL.md`; this module is the
 * executable subset that creates and validates those fields. It does not know
 * about Git or tools.
 *
 * @module @local/dsh-git-federation/src/model
 */

import { createHash } from 'node:crypto'
import path from 'node:path'
import { fail } from './errors.js'

/** Dotted node id. */
export const NODE_ID_RE = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/

/** Allowed node phases. */
export const PHASES = Object.freeze(['specified', 'working', 'verified', 'released', 'superseded'])

/** Allowed node statuses. */
export const STATUSES = Object.freeze(['active', 'blocked', 'failed'])

/** Allowed phase transitions. */
const TRANSITIONS = Object.freeze({
  specified: ['working', 'superseded'],
  working: ['verified', 'blocked', 'superseded'],
  verified: ['released', 'superseded'],
  released: ['superseded'],
  superseded: [],
})

/**
 * @param {unknown} id
 * @returns {string}
 */
export function assertNodeId(id) {
  if (typeof id !== 'string' || id.length > 200 || !NODE_ID_RE.test(id)) {
    fail('INVALID_ARGUMENT', `invalid node id: ${JSON.stringify(id)} (expected dotted lowercase segments)`)
  }
  return id
}

/**
 * @param {unknown} generation
 * @returns {number}
 */
export function assertGeneration(generation) {
  if (!Number.isInteger(generation) || generation < 0 || generation > 1_000_000) {
    fail('INVALID_ARGUMENT', 'generation must be an integer between 0 and 1000000')
  }
  return generation
}

/**
 * @param {string} from
 * @param {string} to
 * @returns {boolean}
 */
export function canTransition(from, to) {
  return TRANSITIONS[from]?.includes(to) === true
}

/**
 * @param {string} from
 * @param {string} to
 * @returns {void}
 */
export function assertTransition(from, to) {
  if (!PHASES.includes(to)) fail('INVALID_ARGUMENT', `invalid phase: ${to}`)
  if (!canTransition(from, to)) fail('GATE_FAILED', `phase transition ${from} -> ${to} is not allowed`)
}

/**
 * Validate and canonicalize a scope object.
 * @param {unknown} raw
 * @param {{ node: string; generation: number; worktreeRoot?: string }} expected
 * @returns {{ schema: string; node: string; generation: number; read: string[]; write: string[]; readonly: string[]; deny: string[]; worktree: string; sparse: string[] }}
 */
export function normalizeScope(raw, expected) {
  const source = raw === undefined ? {} : raw
  if (source === null || typeof source !== 'object' || Array.isArray(source)) {
    fail('INVALID_ARGUMENT', 'scope must be an object')
  }
  const allowed = new Set(['schema', 'node', 'generation', 'read', 'write', 'readonly', 'deny', 'worktree', 'sparse'])
  for (const key of Object.keys(source)) {
    if (!allowed.has(key)) fail('INVALID_ARGUMENT', `scope has unknown field: ${key}`)
  }
  const schema = source.schema ?? 'gaf.scope/0.1'
  if (schema !== 'gaf.scope/0.1') fail('INVALID_ARGUMENT', `scope.schema must be gaf.scope/0.1, got ${schema}`)
  const node = source.node ?? expected.node
  if (node !== expected.node) fail('INVALID_ARGUMENT', 'scope.node must equal the node id')
  const generation = source.generation ?? expected.generation
  assertGeneration(generation)
  if (generation !== expected.generation) fail('INVALID_ARGUMENT', 'scope.generation must equal the node generation')

  const read = normalizePathArray('scope.read', source.read)
  const write = normalizePathArray('scope.write', source.write)
  const readonly = normalizePathArray('scope.readonly', source.readonly)
  const deny = normalizePathArray('scope.deny', source.deny)
  const sparse = source.sparse === undefined
    ? [...new Set([...read, ...write])]
    : normalizePathArray('scope.sparse', source.sparse)
  const worktreeRoot = expected.worktreeRoot ?? '.dsh/worktrees'
  const expectedWorktree = `${trimSlash(worktreeRoot)}/${expected.node}/${expected.generation}`
  const worktree = source.worktree ?? expectedWorktree
  if (typeof worktree !== 'string' || normalizeRepoPath('scope.worktree', worktree) !== expectedWorktree) {
    fail('INVALID_ARGUMENT', `scope.worktree must be ${expectedWorktree}`)
  }

  return {
    schema: 'gaf.scope/0.1',
    node: expected.node,
    generation: expected.generation,
    read,
    write,
    readonly,
    deny,
    worktree: expectedWorktree,
    sparse,
  }
}

/**
 * @param {unknown} raw
 * @param {{ parent: string | null; children: string[] }} expected
 * @returns {Record<string, unknown>}
 */
export function normalizeCoverage(raw, expected) {
  const source = raw === undefined ? {} : raw
  if (source === null || typeof source !== 'object' || Array.isArray(source)) {
    fail('INVALID_ARGUMENT', 'coverage must be an object')
  }
  const allowed = new Set([
    'schema', 'parent', 'children', 'inputs', 'outputs', 'errors', 'invariants',
    'nonFunctional', 'orchestration', 'undeclaredState',
  ])
  for (const key of Object.keys(source)) {
    if (!allowed.has(key)) fail('INVALID_ARGUMENT', `coverage has unknown field: ${key}`)
  }
  const schema = source.schema ?? 'gaf.coverage/0.1'
  if (schema !== 'gaf.coverage/0.1') fail('INVALID_ARGUMENT', 'coverage.schema must be gaf.coverage/0.1')
  const parent = source.parent ?? expected.parent ?? ''
  if (parent !== (expected.parent ?? '')) fail('INVALID_ARGUMENT', 'coverage.parent must equal the parent node id')
  const children = source.children ?? expected.children
  if (!Array.isArray(children) || children.some(child => typeof child !== 'string')) {
    fail('INVALID_ARGUMENT', 'coverage.children must be a string array')
  }
  const arrays = {}
  for (const key of ['inputs', 'outputs', 'errors', 'invariants', 'nonFunctional', 'orchestration', 'undeclaredState']) {
    const value = source[key] ?? []
    if (!Array.isArray(value)) fail('INVALID_ARGUMENT', `coverage.${key} must be an array`)
    arrays[key] = value
  }
  if (arrays.undeclaredState.length !== 0) {
    fail('GATE_FAILED', 'coverage.undeclaredState must be empty; a parent may not leave undeclared state')
  }
  return { schema: 'gaf.coverage/0.1', parent, children: [...children], ...arrays }
}

/**
 * Canonical JSON: recursively sorted keys, 2-space indentation, trailing LF.
 * @param {unknown} value
 * @returns {string}
 */
export function canonicalJson(value) {
  return `${JSON.stringify(sortValue(value), null, 2)}\n`
}

/**
 * @param {unknown} value
 * @returns {unknown}
 */
function sortValue(value) {
  if (Array.isArray(value)) return value.map(sortValue)
  if (value === null || typeof value !== 'object') return value
  const out = {}
  for (const key of Object.keys(value).sort()) {
    const item = value[key]
    if (item === undefined) continue
    out[key] = sortValue(item)
  }
  return out
}

/**
 * Content hash of a named file set, independent of Git object format.
 * @param {ReadonlyArray<{ path: string; content: string }>} files
 * @returns {string} `sha256:<hex>`
 */
export function hashFiles(files) {
  const hash = createHash('sha256')
  for (const file of [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
    hash.update(file.path)
    hash.update('\0')
    hash.update(file.content)
    hash.update('\0')
  }
  return `sha256:${hash.digest('hex')}`
}

/**
 * @param {string} text
 * @returns {string}
 */
export function sha256Text(text) {
  return `sha256:${createHash('sha256').update(text).digest('hex')}`
}

/**
 * @param {string} field
 * @param {unknown} value
 * @returns {string[]}
 */
function normalizePathArray(field, value) {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value) || value.some(item => typeof item !== 'string')) {
    fail('INVALID_ARGUMENT', `${field} must be a string array`)
  }
  return [...new Set(value.map(item => normalizeRepoPath(field, item)))]
}

/**
 * Normalize one scope path without allowing escapes.
 * @param {string} field
 * @param {string} value
 * @returns {string}
 */
export function normalizeRepoPath(field, value) {
  if (typeof value !== 'string' || value.trim() === '') fail('INVALID_ARGUMENT', `${field} must be a non-empty path`)
  if (path.isAbsolute(value) || /^[A-Za-z]:[\\/]/.test(value)) {
    fail('INVALID_ARGUMENT', `${field} must be repository-relative: ${value}`)
  }
  const normalized = path.posix.normalize(value.replaceAll('\\', '/')).replace(/\/+$/, '')
  if (normalized === '' || normalized === '.' || normalized === '..' || normalized.startsWith('../') || normalized.includes('/../')) {
    fail('INVALID_ARGUMENT', `${field} must stay inside the repository: ${value}`)
  }
  if (normalized === '.git' || normalized.startsWith('.git/') || normalized.includes('/.git/')) {
    fail('INVALID_ARGUMENT', `${field} must not point into .git: ${value}`)
  }
  return normalized
}

/**
 * @param {string} value
 * @returns {string}
 */
function trimSlash(value) {
  return value.replace(/\/+$/, '')
}



/**
 * Find structural coverage gaps. Each parent obligation must be an object with
 * an `id` and a `coveredBy` target: a child id, `parent`, or `orchestration`.
 * Empty arrays are valid leaves; strings are rejected because they carry no
 * machine-checkable owner.
 * @param {Record<string, any>} coverage
 * @param {string[]} [children]
 * @returns {Array<{ key: string; index: number; id: string | null; reason: string }>}
 */
export function coverageGaps(coverage, children = Array.isArray(coverage?.children) ? coverage.children : []) {
  const childSet = new Set(children)
  const orchestration = Array.isArray(coverage?.orchestration) ? coverage.orchestration : []
  const gaps = []
  for (const key of ['inputs', 'outputs', 'errors', 'invariants', 'nonFunctional']) {
    const entries = Array.isArray(coverage?.[key]) ? coverage[key] : []
    for (let index = 0; index < entries.length; index++) {
      const entry = entries[index]
      if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
        gaps.push({ key, index, id: null, reason: 'obligation must be an object with id and coveredBy' })
        continue
      }
      const id = typeof entry.id === 'string' && entry.id !== '' ? entry.id : null
      if (id === null) {
        gaps.push({ key, index, id: null, reason: 'obligation is missing a string id' })
        continue
      }
      const targets = Array.isArray(entry.coveredBy) ? entry.coveredBy : [entry.coveredBy]
      if (targets.length === 0 || targets.some(target => typeof target !== 'string' || target === '')) {
        gaps.push({ key, index, id, reason: 'obligation coveredBy must name a child, parent, or orchestration' })
        continue
      }
      for (const target of targets) {
        if (target !== 'parent' && target !== 'orchestration' && !childSet.has(target)) {
          gaps.push({ key, index, id, reason: `coveredBy target does not exist: ${target}` })
        }
        if (target === 'orchestration' && orchestration.length === 0) {
          gaps.push({ key, index, id, reason: 'coveredBy=orchestration but orchestration is empty' })
        }
      }
    }
  }
  return gaps
}

/**
 * Build the canonical `node.json` for a newly created node.
 * @param {{
 *   id: string; parent: string | null; children: string[]; generation: number;
 *   phase: string; status: string; configRef: string; configHash: string;
 *   specRef: string; specHash: string; workRef: string; workTreeHash?: string;
 *   gates: Record<string, string>; ccr: string | null; supersedes: string | null;
 * }} input
 * @returns {Record<string, unknown>}
 */
export function makeNode(input) {
  if (!PHASES.includes(input.phase)) fail('INVALID_ARGUMENT', `invalid phase: ${input.phase}`)
  if (!STATUSES.includes(input.status)) fail('INVALID_ARGUMENT', `invalid status: ${input.status}`)
  for (const key of ['configRef', 'specRef', 'workRef']) {
    if (typeof input[key] !== 'string' || !input[key].startsWith('refs/dsh/')) {
      fail('INVALID_ARGUMENT', `node.${key} must be a refs/dsh/** ref`)
    }
  }
  return {
    schema: 'dsh.node/0.1',
    id: input.id,
    parent: input.parent,
    children: [...input.children],
    generation: input.generation,
    phase: input.phase,
    status: input.status,
    configRef: input.configRef,
    configHash: input.configHash,
    specRef: input.specRef,
    specHash: input.specHash,
    workRef: input.workRef,
    ...(input.workTreeHash === undefined ? {} : { workTreeHash: input.workTreeHash }),
    gates: { ...input.gates },
    ccr: input.ccr,
    supersedes: input.supersedes,
    updatedAt: new Date().toISOString(),
  }
}

/**
 * @param {string} id
 * @param {number} generation
 * @param {string} namespace
 * @returns {{ specRef: string; workRef: string; nodeRef: string }}
 */
export function refsFor(id, generation, namespace = 'refs/dsh') {
  assertNodeId(id)
  assertGeneration(generation)
  const ns = namespace.replace(/\/+$/, '')
  return {
    nodeRef: `${ns}/nodes/${id}`,
    specRef: `${ns}/specs/${id}/${generation}`,
    workRef: `${ns}/work/${id}/${generation}`,
  }
}
