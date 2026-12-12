/**
 * Node worktrees: the only implementation boundary.
 *
 * A node gets one locked, detached worktree at
 * `.dsh/worktrees/<id>/<generation>`, sparsely checked out to its scope. A
 * verifier gets a separate `.dsh/verify/<id>/<generation>` checkout of the
 * candidate; it never edits the node's worktree.
 *
 * @module @local/dsh-git-federation/src/worktree
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { GafError, fail } from './errors.js'

/**
 * Create (or reuse) the node worktree for one node/generation.
 * @param {import('./git.js').GitStore} git
 * @param {string} root
 * @param {{ id: string; generation: number; workRef: string }} node
 * @param {{ sparse: string[] }} scope
 * @param {{ worktreeRoot: string }} config
 * @param {string} baseOid
 * @returns {Promise<{ path: string; baseOid: string; reused: boolean }>}
 */
export async function ensureNodeWorktree(git, root, node, scope, config, baseOid) {
  const worktreePath = resolveWorktreePath(root, config.worktreeRoot, node.id, node.generation)
  const existing = await findWorktree(git, root, worktreePath)
  if (existing !== null) {
    return { path: worktreePath, baseOid, reused: true }
  }
  if (await exists(worktreePath)) {
    fail('SCOPE_DENIED', `worktree path exists but is not registered with Git: ${worktreePath}`)
  }
  if (scope.sparse.length === 0) {
    fail('SCOPE_DENIED', `node ${node.id} has no sparse scope paths; refusing a full checkout`)
  }

  await fs.mkdir(path.dirname(worktreePath), { recursive: true })
  await git.run(['worktree', 'add', '--detach', worktreePath, baseOid], {
    timeoutMs: config.timeoutMs,
  })
  try {
    await git.runIn(worktreePath, ['sparse-checkout', 'init', '--no-cone'], { timeoutMs: config.timeoutMs })
    const patterns = []
    for (const sparsePath of scope.sparse) {
      patterns.push(`/${sparsePath}`, `/${sparsePath}/`)
    }
    await git.runIn(worktreePath, ['sparse-checkout', 'set', '--no-cone', ...patterns], {
      timeoutMs: config.timeoutMs,
    })
    await git.run(['worktree', 'lock', '--reason', `node ${node.id} generation ${node.generation}`, worktreePath], {
      timeoutMs: config.timeoutMs,
    })
  } catch (error) {
    // Best-effort unwind of the checkout we just created; never force a dirty tree.
    await git.run(['worktree', 'unlock', worktreePath], { allowFailure: true }).catch(() => {})
    await git.run(['worktree', 'remove', worktreePath], { allowFailure: true }).catch(() => {})
    throw error
  }
  return { path: worktreePath, baseOid, reused: false }
}

/**
 * Create a fresh verifier checkout of a candidate commit.
 * @param {import('./git.js').GitStore} git
 * @param {string} root
 * @param {{ id: string; generation: number }} node
 * @param {{ verifyRoot: string }} config
 * @param {string} candidateOid
 * @returns {Promise<string>}
 */
export async function createVerifyWorktree(git, root, node, config, candidateOid) {
  const verifyPath = resolveWorktreePath(root, config.verifyRoot, node.id, node.generation)
  if (await exists(verifyPath)) {
    fail('SCOPE_DENIED', `verify worktree already exists: ${verifyPath}; remove it before re-running verification`)
  }
  await fs.mkdir(path.dirname(verifyPath), { recursive: true })
  await git.run(['worktree', 'add', '--detach', verifyPath, candidateOid], { timeoutMs: config.timeoutMs })
  return verifyPath
}

/**
 * Remove a verifier checkout, refusing to force a dirty tree.
 * @param {import('./git.js').GitStore} git
 * @param {string} root
 * @param {string} verifyPath
 * @param {{ force?: boolean }} [options]
 * @returns {Promise<{ removed: boolean; reason?: string }>}
 */
export async function removeVerifyWorktree(git, root, verifyPath, options = {}) {
  if (!(await exists(verifyPath))) return { removed: true }
  try {
    const args = ['worktree', 'remove', ...(options.force === true ? ['--force'] : []), verifyPath]
    await git.run(args, { timeoutMs: 30_000 })
    return { removed: true }
  } catch (error) {
    return { removed: false, reason: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * List Git worktrees.
 * @param {import('./git.js').GitStore} git
 * @param {string} root
 * @returns {Promise<Array<{ path: string; head: string; branch?: string; locked?: string }>>}
 */
export async function listWorktrees(git, root) {
  const result = await git.run(['worktree', 'list', '--porcelain'])
  const entries = []
  let current = null
  for (const line of result.stdout.split('\n')) {
    if (line === '') {
      if (current !== null) entries.push(current)
      current = null
      continue
    }
    const index = line.indexOf(' ')
    const key = index === -1 ? line : line.slice(0, index)
    const value = index === -1 ? '' : line.slice(index + 1)
    if (key === 'worktree') {
      if (current !== null) entries.push(current)
      current = { path: value, head: '' }
    } else if (current !== null) {
      if (key === 'HEAD') current.head = value
      if (key === 'branch') current.branch = value
      if (key === 'locked') current.locked = value
    }
  }
  if (current !== null) entries.push(current)
  return entries
}

/**
 * @param {import('./git.js').GitStore} git
 * @param {string} root
 * @param {string} worktreePath
 * @returns {Promise<{ path: string; head: string; locked?: string } | null>}
 */
export async function findWorktree(git, root, worktreePath) {
  const entries = await listWorktrees(git, root)
  return entries.find(entry => path.resolve(entry.path) === path.resolve(worktreePath)) ?? null
}

/**
 * Resolve and bounds-check a worktree path.
 * @param {string} root
 * @param {string} worktreeRoot
 * @param {string} id
 * @param {number} generation
 * @returns {string}
 */
export function resolveWorktreePath(root, worktreeRoot, id, generation) {
  const relative = `${worktreeRoot.replace(/\/+$/, '')}/${id}/${generation}`
  const target = path.resolve(root, relative)
  const prefix = `${path.resolve(root)}${path.sep}`
  if (!target.startsWith(prefix)) {
    throw new GafError('INVALID_PATH', `worktree path escapes the repository: ${target}`)
  }
  return target
}

/**
 * @param {string} target
 * @returns {Promise<boolean>}
 */
async function exists(target) {
  try {
    await fs.stat(target)
    return true
  } catch {
    return false
  }
}
