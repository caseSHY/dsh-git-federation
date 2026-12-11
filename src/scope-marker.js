/**
 * Per-worktree scope markers for internal node/verifier sessions.
 *
 * A marker at `<worktree>/.dsh/scope.json` is ignored by Git and is validated
 * against the durable node ref when an internal preset starts. It is context,
 * not authority: tools still take explicit ids and the guard still protects
 * state paths.
 *
 * @module @local/dsh-git-federation/src/scope-marker
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { GitStore } from './git.js'
import { fail } from './errors.js'
import { loadNode } from './tools/gaf-common.js'
import { findWorktree, resolveWorktreePath } from './worktree.js'

export const SCOPE_SCHEMA = 'gaf.scope-marker/0.1'
const MARKER_PATH = path.join('.dsh', 'scope.json')

/**
 * Marker path inside one worktree.
 * @param {string} worktree
 * @returns {string}
 */
export function scopeMarkerPath(worktree) {
  return path.join(worktree, MARKER_PATH)
}

/**
 * Ignore `.dsh/` in the shared repository exclude file so a marker never lands
 * in a turn/end publish.
 * @param {GitStore} git
 * @param {string} root
 */
export async function ensureScopeExcluded(git, root) {
  const result = await git.run(['rev-parse', '--git-path', 'info/exclude'])
  const excludePath = path.resolve(root, result.stdout.trim())
  let text = ''
  try { text = await fs.readFile(excludePath, 'utf8') } catch { /* absent is fine */ }
  const lines = text.split('\n')
  if (lines.includes('.dsh/')) return
  await fs.mkdir(path.dirname(excludePath), { recursive: true })
  await fs.writeFile(excludePath, `${text.endsWith('\n') || text === '' ? text : `${text}\n`}.dsh/\n`)
}

/**
 * Write a marker after the node worktree exists.
 * @param {ReturnType<typeof import('./config.js').normalizeConfig>} config
 * @param {string} root
 * @param {GitStore} git
 * @param {Record<string, any>} node
 * @returns {Promise<Record<string, any>>}
 */
export async function writeScopeMarker(config, root, git, node) {
  const worktree = resolveWorktreePath(root, config.worktreeRoot, node.id, node.generation)
  if (await findWorktree(git, root, worktree) === null) {
    fail('GATE_FAILED', `node worktree is not registered: ${worktree}`)
  }
  const marker = {
    schema: SCOPE_SCHEMA,
    repoRoot: root,
    node: node.id,
    generation: node.generation,
    specHash: node.specHash,
    worktree,
    parent: node.parent ?? null,
    phase: node.phase,
    createdAt: new Date().toISOString(),
  }
  await ensureScopeExcluded(git, root)
  await fs.mkdir(path.join(worktree, '.dsh'), { recursive: true })
  await fs.writeFile(scopeMarkerPath(worktree), `${JSON.stringify(marker, null, 2)}\n`)
  return marker
}

/**
 * Find and parse a marker from a session cwd (walks up to a worktree root).
 * @param {string} cwd
 * @returns {Promise<Record<string, any> | null>}
 */
export async function findScopeMarker(cwd) {
  let directory
  try { directory = await fs.realpath(cwd) } catch { return null }
  const root = path.parse(directory).root
  while (true) {
    try {
      const text = await fs.readFile(scopeMarkerPath(directory), 'utf8')
      const marker = JSON.parse(text)
      return marker !== null && typeof marker === 'object' ? marker : null
    } catch { /* keep walking */ }
    if (directory === root) return null
    const parent = path.dirname(directory)
    if (parent === directory) return null
    directory = parent
  }
}

/**
 * Validate a marker against refs and the current worktree.
 * @param {ReturnType<typeof import('./config.js').normalizeConfig>} config
 * @param {string} cwd
 * @returns {Promise<{ marker: Record<string, any>; state: Awaited<ReturnType<typeof loadNode>>; git: GitStore; root: string; worktree: string }>}
 */
export async function validateScopeMarker(config, cwd) {
  const marker = await findScopeMarker(cwd)
  if (marker === null) fail('SCOPE_DENIED', `no GAF scope marker at or above ${cwd}`)
  if (marker.schema !== SCOPE_SCHEMA) fail('SCOPE_DENIED', 'scope marker schema is not gaf.scope-marker/0.1')
  if (typeof marker.repoRoot !== 'string' || !path.isAbsolute(marker.repoRoot)) fail('SCOPE_DENIED', 'scope marker repoRoot must be absolute')
  if (typeof marker.node !== 'string' || typeof marker.worktree !== 'string') fail('SCOPE_DENIED', 'scope marker is incomplete')
  const actualWorktree = await fs.realpath(marker.worktree).catch(() => null)
  if (actualWorktree === null) fail('SCOPE_DENIED', `scope worktree is missing: ${marker.worktree}`)
  const root = await fs.realpath(marker.repoRoot).catch(() => null)
  if (root === null) fail('SCOPE_DENIED', `scope repository is missing: ${marker.repoRoot}`)
  const expected = resolveWorktreePath(root, config.worktreeRoot, marker.node, marker.generation)
  if (path.resolve(expected) !== path.resolve(actualWorktree)) fail('SCOPE_DENIED', 'scope marker worktree does not match node/generation')
  if (await findWorktree(new GitStore(config, root), root, actualWorktree) === null) {
    fail('SCOPE_DENIED', 'scope marker worktree is not registered with Git')
  }
  const git = new GitStore(config, root)
  const state = await loadNode(git, marker.node, config.refsNamespace)
  if (state.node.generation !== marker.generation) fail('SCOPE_DENIED', `scope generation ${marker.generation} is not live generation ${state.node.generation}`)
  if (state.node.specHash !== marker.specHash) fail('SCOPE_DENIED', 'scope specHash does not match the live node')
  if (state.node.phase !== 'working') fail('SCOPE_DENIED', `node ${marker.node} is ${state.node.phase}; scope requires working`)
  return { marker, state, git, root, worktree: actualWorktree }
}
