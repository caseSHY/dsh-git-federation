/**
 * Config snapshots (`refs/dsh/config/<revision>`).
 *
 * A node binds the user's rules and its execution to one content-addressed
 * config commit. There is no hot reload: a changed config is a new revision,
 * and existing nodes keep their old `configRef` until superseded.
 *
 * @module @local/dsh-git-federation/src/config-store
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { GafError, fail } from './errors.js'
import { hashFiles } from './model.js'

const MAX_FILES = 500
const MAX_FILE_BYTES = 1024 * 1024
const TOP_LEVEL = [
  'WISH.md',
  'AGENTS.md',
  'gaf.config.yaml',
  'gaf.policy.yaml',
  'gaf.commands.yaml',
  'gaf.ownership.yaml',
  'gaf.release.yaml',
]
const TREES = ['specs', 'docs']

/**
 * Read the bounded set of user config files that GAF snapshots.
 * @param {string} root
 * @returns {Promise<Array<{ path: string; content: string }>>}
 */
export async function collectConfigFiles(root) {
  /** @type {Array<{ path: string; content: string }>} */
  const files = []
  for (const name of TOP_LEVEL) {
    const candidate = path.join(root, name)
    if (await isFile(candidate)) files.push({ path: name, content: await readText(candidate) })
  }
  for (const tree of TREES) {
    const directory = path.join(root, tree)
    if (await isDirectory(directory)) {
      await walk(root, directory, files)
    }
  }
  if (!files.some(file => file.path === 'gaf.config.yaml')) {
    const projectName = path.basename(root).replace(/[^A-Za-z0-9._-]/g, '-') || 'project'
    files.push({
      path: 'gaf.config.yaml',
      content: [
        'schema: gaf.config/0.1',
        'configRevision: 1',
        'project:',
        `  name: ${projectName}`,
        '  root: .',
        '  defaultBranch: main',
        'budgets:',
        '  maxDepth: 3',
        '  maxAgents: 4',
        '  maxTurns: 30',
        '  maxWallClockMinutes: 120',
        'cli:',
        '  gitPath: git',
        '  ghPath: gh',
        'refs:',
        '  namespace: refs/dsh',
        '  worktreeRoot: .dsh/worktrees',
        'policies:',
        '  default: wish-default-v1',
        '',
      ].join('\n'),
    })
  }
  if (!files.some(file => file.path === 'gaf.release.yaml')) {
    files.push({
      path: 'gaf.release.yaml',
      content: 'schema: gaf.release/0.1\nenabled: false\nstage: trial\n',
    })
  }
  if (files.length > MAX_FILES) {
    fail('SCOPE_DENIED', `config snapshot has ${files.length} files; the limit is ${MAX_FILES}`)
  }
  return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
}

/**
 * Ensure a config commit exists for the current file contents; return its ref.
 * @param {import('./git.js').GitStore} git
 * @param {string} root
 * @returns {Promise<{ configRef: string; configHash: string; revision: number }>}
 */
export async function ensureConfig(git, root) {
  const files = await collectConfigFiles(root)
  const hash = hashFiles(files)
  const existing = await findConfigByHash(git, hash)
  if (existing !== null) return existing

  const refs = await git.listRefs('refs/dsh/config/')
  const revision = refs.reduce((max, entry) => {
    const match = /^refs\/dsh\/config\/(\d+)$/.exec(entry.ref)
    return match ? Math.max(max, Number(match[1])) : max
  }, 0) + 1
  const treeFiles = [...files, { path: 'config.hash', content: `${hash}\n` }]
  const tree = await git.writeTree(treeFiles)
  const commit = await git.commitTree(tree, [
    `gaf: config revision ${revision}`,
    '',
    `Config-Hash: ${hash}`,
    `Config-Revision: ${revision}`,
  ].join('\n'))
  const configRef = `refs/dsh/config/${revision}`
  try {
    await git.updateRefs([{ ref: configRef, newOid: commit, oldOid: null, create: true }])
  } catch (error) {
    if (error instanceof GafError && error.code === 'CAS_CONFLICT') {
      // Another session won the revision; reuse it if the content matches.
      const winner = await findConfigByHash(git, hash)
      if (winner !== null) return winner
      throw new GafError('CAS_CONFLICT', 'config revision raced; re-read and retry', { revision })
    }
    throw error
  }
  return { configRef, configHash: hash, revision }
}

/**
 * @param {import('./git.js').GitStore} git
 * @param {string} hash
 * @returns {Promise<{ configRef: string; configHash: string; revision: number } | null>}
 */
async function findConfigByHash(git, hash) {
  const refs = await git.listRefs('refs/dsh/config/')
  for (const entry of refs) {
    const stored = await git.readFile(entry.oid, 'config.hash')
    if (stored !== null && stored.toString('utf8').trim() === hash) {
      const revision = Number(/^refs\/dsh\/config\/(\d+)$/.exec(entry.ref)?.[1] ?? 0)
      return { configRef: entry.ref, configHash: hash, revision }
    }
  }
  return null
}

/**
 * @param {string} root
 * @param {string} directory
 * @param {Array<{ path: string; content: string }>} out
 * @returns {Promise<void>}
 */
async function walk(root, directory, out) {
  const entries = await fs.readdir(directory, { withFileTypes: true })
  for (const entry of entries) {
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '.dsh') continue
    if (entry.isSymbolicLink()) continue
    const absolute = path.join(directory, entry.name)
    if (entry.isDirectory()) {
      await walk(root, absolute, out)
      continue
    }
    if (!entry.isFile()) continue
    if (out.length >= MAX_FILES) fail('SCOPE_DENIED', `config snapshot exceeds ${MAX_FILES} files`)
    const relative = path.relative(root, absolute).split(path.sep).join('/')
    out.push({ path: relative, content: await readText(absolute) })
  }
}

/**
 * @param {string} file
 * @returns {Promise<string>}
 */
async function readText(file) {
  const stat = await fs.stat(file)
  if (stat.size > MAX_FILE_BYTES) fail('SCOPE_DENIED', `config file is larger than ${MAX_FILE_BYTES} bytes: ${file}`)
  return fs.readFile(file, 'utf8')
}

/**
 * @param {string} file
 * @returns {Promise<boolean>}
 */
async function isFile(file) {
  try {
    return (await fs.stat(file)).isFile()
  } catch {
    return false
  }
}

/**
 * @param {string} file
 * @returns {Promise<boolean>}
 */
async function isDirectory(file) {
  try {
    return (await fs.stat(file)).isDirectory()
  } catch {
    return false
  }
}
