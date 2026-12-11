/**
 * Safe Git plumbing for GAF.
 *
 * Every invocation is a direct argv array (`execFile`, no shell), runs inside
 * one repository root, and inherits a scrubbed environment. State changes go
 * through `update-ref --stdin` transactions with explicit old OIDs (CAS).
 *
 * @module @local/dsh-git-federation/src/git
 */

import { execFile, spawn } from 'node:child_process'
import path from 'node:path'
import { GafError, fail } from './errors.js'

const MAX_BUFFER = 32 * 1024 * 1024
const DEFAULT_TIMEOUT = 60_000

/** Environment variables that could redirect Git outside the intended repo. */
const SCRUBBED_ENV = [
  'GIT_DIR',
  'GIT_WORK_TREE',
  'GIT_INDEX_FILE',
  'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_COMMON_DIR',
  'GIT_NAMESPACE',
  'GIT_PREFIX',
  'GIT_QUARANTINE_PATH',
  'GIT_CONFIG_COUNT',
  'GIT_CONFIG_PARAMETERS',
  'GIT_CONFIG_SYSTEM',
  'GIT_CONFIG_GLOBAL',
]

/**
 * @param {NodeJS.ProcessEnv} source
 * @returns {NodeJS.ProcessEnv}
 */
function scrubEnv(source) {
  const env = { ...source }
  for (const key of SCRUBBED_ENV) delete env[key]
  for (const key of Object.keys(env)) {
    if (key.startsWith('GIT_CONFIG_KEY_') || key.startsWith('GIT_CONFIG_VALUE_')) delete env[key]
  }
  env.GIT_TERMINAL_PROMPT = '0'
  env.GIT_ASKPASS = ''
  env.GCM_INTERACTIVE = 'never'
  env.GIT_OPTIONAL_LOCKS = '0'
  env.NO_COLOR = '1'
  delete env.LC_ALL
  return env
}

/**
 * @param {{ stdout: string; stderr: string }} result
 * @param {readonly string[]} argv
 * @returns {never}
 */
function gitFailure(result, argv) {
  const stderr = result.stderr.trim()
  const stdout = result.stdout.trim()
  if (/not a git repository/i.test(stderr)) {
    throw new GafError('GIT_FAILED', 'not a Git repository', { argv, stderr })
  }
  if (/cannot lock ref|is at .* but expected|expected .* but found/i.test(stderr)) {
    throw new GafError('CAS_CONFLICT', 'a ref changed during the transaction', { argv, stderr })
  }
  throw new GafError('GIT_FAILED', stderr || stdout || 'git failed', { argv, stderr: stderr.slice(0, 2_000) })
}

/**
 * One repository-bound Git facade.
 */
export class GitStore {
  /**
   * @param {{ gitPath: string; timeoutMs: number }} config
   * @param {string} root absolute repository root
   */
  constructor(config, root) {
    this.config = config
    this.root = root
  }

  /**
   * Run one Git command in an explicit working directory.
   * @param {string} cwd
   * @param {readonly string[]} args
   * @param {{ input?: string; timeoutMs?: number; allowFailure?: boolean; signal?: AbortSignal; env?: NodeJS.ProcessEnv }} [options]
   * @returns {Promise<{ stdout: string; stderr: string; exitCode: number }>}
   */
  async runIn(cwd, args, options = {}) {
    if (options.input !== undefined) return this.#runWithInput(cwd, args, options)
    const argv = [this.config.gitPath, '-C', cwd, '--no-pager', ...args]
    return new Promise((resolve, reject) => {
      execFile(this.config.gitPath, ['-C', cwd, '--no-pager', ...args], {
        cwd,
        timeout: options.timeoutMs ?? Math.min(this.config.timeoutMs, DEFAULT_TIMEOUT),
        maxBuffer: MAX_BUFFER,
        signal: options.signal,
        windowsHide: true,
        env: { ...scrubEnv(process.env), ...(options.env ?? {}) },
      }, (error, stdout, stderr) => {
        const result = { stdout: stdout ?? '', stderr: stderr ?? '', exitCode: 0 }
        if (error) {
          if (typeof error.code === 'number') {
            result.exitCode = error.code
          } else if (error.code === 'ENOENT') {
            reject(new GafError('GIT_FAILED', `git executable not found: ${this.config.gitPath}`, {
              executable: this.config.gitPath,
              hint: 'Install Git >= 2.40 or set gitPath in the GAF preset config.',
            }))
            return
          } else if (error.killed === true || error.code === 'ETIMEDOUT') {
            reject(new GafError('TIMEOUT', `git timed out: ${args[0]}`, { argv }))
            return
          } else {
            result.exitCode = 1
            result.stderr = `${result.stderr}${error.message}`
          }
        }
        if (result.exitCode !== 0 && options.allowFailure !== true) {
          try {
            gitFailure(result, argv)
          } catch (failure) {
            reject(failure)
          }
          return
        }
        resolve(result)
      })
    })
  }

  /**
   * Feed stdin to Git without `execFile`, whose asynchronous form has no
   * `input` option. Used by hash-object/mktree/commit-tree/update-ref.
   * @param {string} cwd
   * @param {readonly string[]} args
   * @param {{ input: string; timeoutMs?: number; allowFailure?: boolean; signal?: AbortSignal; env?: NodeJS.ProcessEnv }} options
   * @returns {Promise<{ stdout: string; stderr: string; exitCode: number }>}
   */
  #runWithInput(cwd, args, options) {
    const argv = [this.config.gitPath, '-C', cwd, '--no-pager', ...args]
    const timeoutMs = options.timeoutMs ?? Math.min(this.config.timeoutMs, DEFAULT_TIMEOUT)
    return new Promise((resolve, reject) => {
      const child = spawn(this.config.gitPath, ['-C', cwd, '--no-pager', ...args], {
        cwd,
        stdio: ['pipe', 'pipe', 'pipe'],
        signal: options.signal,
        windowsHide: true,
        env: { ...scrubEnv(process.env), ...(options.env ?? {}) },
      })
      let stdout = ''
      let stderr = ''
      let settled = false
      let timedOut = false
      let overflow = false
      const timer = setTimeout(() => {
        timedOut = true
        child.kill('SIGKILL')
      }, timeoutMs)
      const finish = (failure) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        const result = { stdout, stderr, exitCode: failure ? 1 : 0 }
        if (failure) {
          if (timedOut) {
            reject(new GafError('TIMEOUT', `git timed out: ${args[0]}`, { argv }))
            return
          }
          if (options.allowFailure === true) {
            resolve(result)
            return
          }
          try {
            gitFailure(result, argv)
          } catch (error) {
            reject(error)
          }
          return
        }
        resolve(result)
      }
      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString('utf8')
        if (stdout.length + stderr.length > MAX_BUFFER && !overflow) {
          overflow = true
          child.kill('SIGKILL')
        }
      })
      child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8') })
      child.on('error', (error) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (error.code === 'ENOENT') {
          reject(new GafError('GIT_FAILED', `git executable not found: ${this.config.gitPath}`, {
            executable: this.config.gitPath,
            hint: 'Install Git >= 2.40 or set gitPath in the GAF preset config.',
          }))
        } else if (error.name === 'AbortError') {
          reject(new GafError('TIMEOUT', `git aborted: ${args[0]}`, { argv }))
        } else {
          reject(new GafError('GIT_FAILED', error.message, { argv }))
        }
      })
      child.on('close', (code) => {
        if (overflow && !timedOut) {
          if (!settled) {
            settled = true
            clearTimeout(timer)
            reject(new GafError('GIT_FAILED', `git output exceeded ${MAX_BUFFER} bytes`, { argv }))
          }
          return
        }
        finish(code !== 0)
      })
      child.stdin.on('error', () => {})
      child.stdin.end(options.input)
    })
  }

  /**
   * Run one Git command in the repository root.
   * @param {readonly string[]} args
   * @param {Parameters<GitStore['runIn']>[2]} [options]
   */
  run(args, options) {
    return this.runIn(this.root, args, options)
  }

  /**
   * Resolve a ref to a commit OID without failing when absent.
   * @param {string} ref
   * @returns {Promise<string | null>}
   */
  async commitOid(ref) {
    const result = await this.run(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { allowFailure: true })
    return result.exitCode === 0 ? result.stdout.trim() : null
  }

  /**
   * Resolve any ref/object OID without failing when absent.
   * @param {string} ref
   * @returns {Promise<string | null>}
   */
  async oid(ref) {
    const result = await this.run(['rev-parse', '--verify', '--quiet', ref], { allowFailure: true })
    return result.exitCode === 0 ? result.stdout.trim() : null
  }

  /**
   * Resolve a commit's tree OID.
   * @param {string} ref
   * @returns {Promise<string>}
   */
  async treeOid(ref) {
    const result = await this.run(['rev-parse', `${ref}^{tree}`])
    return result.stdout.trim()
  }

  /**
   * Read one blob from a commit or tree-ish.
   * @param {string} ref
   * @param {string} filePath
   * @returns {Promise<Buffer | null>}
   */
  async readFile(ref, filePath) {
    const result = await this.run(['show', `${ref}:${filePath}`], { allowFailure: true })
    if (result.exitCode !== 0) return null
    return Buffer.from(result.stdout, 'utf8')
  }

  /**
   * Read and parse one JSON blob.
   * @param {string} ref
   * @param {string} filePath
   * @returns {Promise<any | null>}
   */
  async readJson(ref, filePath) {
    const buffer = await this.readFile(ref, filePath)
    if (buffer === null) return null
    try {
      return JSON.parse(buffer.toString('utf8'))
    } catch {
      throw new GafError('CLI_PARSE', `invalid JSON in ${filePath} at ${ref}`, { ref, filePath })
    }
  }

  /**
   * Write a blob and return its OID.
   * @param {string} content
   * @returns {Promise<string>}
   */
  async writeBlob(content) {
    const result = await this.run(['hash-object', '-w', '--stdin'], { input: content })
    return result.stdout.trim()
  }

  /**
   * Build a nested tree from repository-relative files.
   * @param {Array<{ path: string; content: string; mode?: '100644' | '100755' }>} files
   * @returns {Promise<string>} root tree OID
   */
  async writeTree(files) {
    if (files.length === 0) {
      const result = await this.run(['mktree'], { input: '' })
      return result.stdout.trim()
    }
    /** @type {Map<string, any>} */
    const root = new Map()
    const seen = new Set()
    for (const file of files) {
      validateTreePath(file.path)
      if (seen.has(file.path)) fail('INVALID_ARGUMENT', `duplicate tree file: ${file.path}`)
      seen.add(file.path)
      const segments = file.path.split('/')
      let cursor = root
      for (let index = 0; index < segments.length; index++) {
        const segment = segments[index]
        const last = index === segments.length - 1
        if (last) {
          const blob = await this.writeBlob(file.content)
          cursor.set(segment, { kind: 'blob', oid: blob, mode: file.mode ?? '100644' })
        } else {
          const existing = cursor.get(segment)
          if (existing !== undefined && existing.kind !== 'tree') {
            fail('INVALID_ARGUMENT', `tree path collides with a file: ${file.path}`)
          }
          if (existing === undefined) {
            const next = new Map()
            cursor.set(segment, { kind: 'tree', children: next })
            cursor = next
          } else {
            cursor = existing.children
          }
        }
      }
    }
    return this.#writeTreeNode(root)
  }

  /**
   * @param {Map<string, any>} node
   * @returns {Promise<string>}
   */
  async #writeTreeNode(node) {
    const lines = []
    for (const name of [...node.keys()].sort()) {
      const entry = node.get(name)
      if (entry.kind === 'blob') {
        lines.push(`${entry.mode} blob ${entry.oid}\t${name}\0`)
      } else {
        const oid = await this.#writeTreeNode(entry.children)
        lines.push(`040000 tree ${oid}\t${name}\0`)
      }
    }
    const result = await this.run(['mktree', '-z'], { input: lines.join('') })
    return result.stdout.trim()
  }

  /**
   * Create a commit object.
   * @param {string} treeOid
   * @param {string} message
   * @param {readonly string[]} [parents]
   * @returns {Promise<string>}
   */
  async commitTree(treeOid, message, parents = []) {
    const args = ['commit-tree', treeOid]
    for (const parent of parents) args.push('-p', parent)
    args.push('-F', '-')
    const result = await this.run(args, {
      input: message.endsWith('\n') ? message : `${message}\n`,
      timeoutMs: this.config.timeoutMs,
    })
    return result.stdout.trim()
  }

  /**
   * Atomically create/update refs with explicit old OIDs.
   * @param {Array<{ ref: string; newOid: string; oldOid?: string | null; create?: boolean }>} updates
   * @returns {Promise<void>}
   */
  async updateRefs(updates) {
    if (updates.length === 0) return
    const lines = ['start']
    for (const update of updates) {
      validateRefName(update.ref)
      if (update.create === true || update.oldOid === null) {
        lines.push(`create ${update.ref} ${update.newOid}`)
      } else {
        if (typeof update.oldOid !== 'string' || update.oldOid === '') {
          fail('INVALID_ARGUMENT', `update of ${update.ref} needs an explicit old OID`)
        }
        lines.push(`update ${update.ref} ${update.newOid} ${update.oldOid}`)
      }
    }
    lines.push('prepare', 'commit')
    await this.run(['update-ref', '--stdin'], { input: `${lines.join('\n')}\n`, timeoutMs: this.config.timeoutMs })
  }

  /**
   * List refs under a prefix.
   * @param {string} prefix
   * @returns {Promise<Array<{ ref: string; oid: string }>>}
   */
  async listRefs(prefix) {
    const result = await this.run(['for-each-ref', '--format=%(refname) %(objectname)', prefix])
    return result.stdout.split('\n').filter(Boolean).map(line => {
      const index = line.indexOf(' ')
      return { ref: line.slice(0, index), oid: line.slice(index + 1).trim() }
    })
  }

  /**
   * Return a base commit for a new node: parent work ref, HEAD, or an empty commit.
   * @param {string | undefined} preferredRef
   * @returns {Promise<string>}
   */
  async baseCommit(preferredRef) {
    if (preferredRef) {
      const oid = await this.commitOid(preferredRef)
      if (oid !== null) return oid
    }
    const head = await this.commitOid('HEAD')
    if (head !== null) return head
    const emptyTree = await this.writeTree([])
    return this.commitTree(emptyTree, 'gaf: empty base\n\nNode-Id: (bootstrap)\nGeneration: 0\nPhase: specified')
  }

  /**
   * Merge two commits without touching a worktree/index.
   * @param {string} parentOid
   * @param {string} childOid
   * @returns {Promise<{ ok: true; treeOid: string; raw: string } | { ok: false; conflicts: string[]; raw: string }>}
   */
  async mergeTree(parentOid, childOid) {
    const result = await this.run(['merge-tree', '--write-tree', parentOid, childOid], {
      allowFailure: true,
      timeoutMs: this.config.timeoutMs,
    })
    if (result.exitCode === 0) {
      const treeOid = result.stdout.split('\n')[0]?.trim()
      if (!treeOid) throw new GafError('CLI_PARSE', 'merge-tree returned no tree OID')
      return { ok: true, treeOid, raw: result.stdout }
    }
    if (result.exitCode === 1) {
      return { ok: false, conflicts: parseMergeConflicts(result.stdout), raw: result.stdout }
    }
    throw new GafError('MERGE_CONFLICT', 'merge-tree failed outside the conflict path', {
      exitCode: result.exitCode,
      stderr: result.stderr.trim().slice(0, 2_000),
    })
  }
}

/**
 * @param {string} filePath
 * @returns {void}
 */
function validateTreePath(filePath) {
  if (typeof filePath !== 'string' || filePath === '') fail('INVALID_ARGUMENT', 'tree path must be a non-empty string')
  if (filePath.startsWith('/') || path.isAbsolute(filePath)) fail('INVALID_ARGUMENT', `tree path must be relative: ${filePath}`)
  const normalized = path.posix.normalize(filePath)
  if (normalized === '..' || normalized.startsWith('../') || normalized.includes('/../')) {
    fail('INVALID_ARGUMENT', `tree path escapes its root: ${filePath}`)
  }
  for (const segment of normalized.split('/')) {
    if (segment === '' || segment === '.' || segment === '..') fail('INVALID_ARGUMENT', `invalid tree path: ${filePath}`)
    if (/[\0\t\n\r]/.test(segment)) fail('INVALID_ARGUMENT', 'tree path contains a control character')
  }
}

/**
 * @param {string} ref
 * @returns {void}
 */
function validateRefName(ref) {
  if (typeof ref !== 'string' || !ref.startsWith('refs/dsh/')) {
    fail('INVALID_ARGUMENT', `GAF only writes refs/dsh/**: ${ref}`)
  }
  const check = ref.split('/')
  if (check.some(part => part === '' || part === '.' || part === '..' || /[\0 ~^:?*[\\]/.test(part))) {
    fail('INVALID_ARGUMENT', `invalid ref name: ${ref}`)
  }
  if (ref.includes('..') || ref.includes('@{') || ref.endsWith('.') || ref.endsWith('/')) {
    fail('INVALID_ARGUMENT', `invalid ref name: ${ref}`)
  }
}

/**
 * Extract conflict descriptions from `merge-tree --write-tree` output.
 * @param {string} output
 * @returns {string[]}
 */
function parseMergeConflicts(output) {
  const paths = new Set()
  for (const line of output.split('\n')) {
    const match = /^CONFLICT \([^)]*\): .*? in (.+)$/.exec(line)
    if (match) paths.add(match[1].trim())
  }
  return [...paths]
}
