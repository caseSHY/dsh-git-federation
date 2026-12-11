/**
 * Read-only HTTP route for the GAF settings dashboard.
 *
 * The route is registered once by the Host row (`mode: host`), never by the
 * three preset instances, and only answers `GET /gaf/status?root=<absolute
 * repo path>`. It reads `refs/dsh/**` through the same Git plumbing as the
 * tools and performs no writes.
 *
 * @module @local/dsh-git-federation/src/host-route
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { GitStore } from './git.js'
import { GafError } from './errors.js'

const MAX_NODES = 200
const MAX_CCRS = 100
const MAX_CCR_ROWS = 50

/**
 * @param {ReturnType<typeof import('./config.js').normalizeConfig>} config
 * @param {{ requestRejection: (request: { headers: import('node:http').IncomingHttpHeaders }) => 401 | 403 | undefined }} [trust]
 * @returns {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => Promise<void>}
 */
export function createStatusRoute(config, trust) {
  return async (req, res) => {
    if (trust !== undefined) {
      let rejection
      try {
        rejection = trust.requestRejection({ headers: req.headers })
      } catch {
        rejection = 403
      }
      if (rejection !== undefined) {
        return respond(res, rejection, {
          ok: false,
          error: { code: 'UNAUTHORIZED', message: 'GAF dashboard requires the owner browser connection' },
        })
      }
    }
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (url.pathname !== '/gaf/status') return respond(res, 404, { ok: false, error: { code: 'NOT_FOUND', message: 'unknown GAF route' } })
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('allow', 'GET, HEAD')
      return respond(res, 405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED', message: 'GET required' } })
    }
    const requested = url.searchParams.get('root') ?? config.root ?? ''
    try {
      const body = await readStatus(config, requested)
      return respond(res, 200, body, req.method === 'HEAD')
    } catch (error) {
      const code = error instanceof GafError ? error.code : 'INTERNAL'
      const status = code === 'INVALID_PATH' || code === 'INVALID_ARGUMENT' ? 400 : 500
      return respond(res, status, { ok: false, error: { code, message: error instanceof Error ? error.message : String(error) } })
    }
  }
}

/**
 * Read a bounded read-only dashboard snapshot for one repository.
 * @param {ReturnType<typeof import('./config.js').normalizeConfig>} config
 * @param {string} rootValue
 * @returns {Promise<Record<string, unknown>>}
 */
export async function readStatus(config, rootValue) {
  if (typeof rootValue !== 'string' || rootValue === '') {
    throw new GafError('INVALID_PATH', 'root is required: append ?root=/absolute/repo/path')
  }
  if (!path.isAbsolute(rootValue)) {
    throw new GafError('INVALID_PATH', 'root must be an absolute path')
  }
  const root = await fs.realpath(rootValue).catch(() => {
    throw new GafError('INVALID_PATH', `root does not exist: ${rootValue}`)
  })
  const stat = await fs.stat(root).catch(() => undefined)
  if (!stat?.isDirectory()) throw new GafError('INVALID_PATH', `root is not a directory: ${rootValue}`)
  const git = new GitStore(config, root)
  const [nodeRefs, configRefs, specRefs, workRefs, evidenceRefs, ccrRefs, commonsRefs] = await Promise.all([
    git.listRefs(`${config.refsNamespace}/nodes/`),
    git.listRefs(`${config.refsNamespace}/config/`),
    git.listRefs(`${config.refsNamespace}/specs/`),
    git.listRefs(`${config.refsNamespace}/work/`),
    git.listRefs(`${config.refsNamespace}/evidence/`),
    git.listRefs(`${config.refsNamespace}/ccr/`),
    git.listRefs(`${config.refsNamespace}/commons/`),
  ])
  const selected = nodeRefs.slice(0, MAX_NODES)
  const nodes = []
  let skipped = 0
  // Bounded concurrency: keep 200 node reads from becoming 200 serial Git
  // spawns while still limiting the process fan-out.
  for (let index = 0; index < selected.length; index += 16) {
    const batch = selected.slice(index, index + 16)
    const read = await Promise.all(batch.map(async entry => {
      const node = await git.readJson(entry.oid, 'node.json').catch(() => null)
      if (node === null) return null
      return {
        id: node.id,
        generation: node.generation,
        phase: node.phase,
        status: node.status,
        parent: node.parent,
        children: node.children ?? [],
        specRef: node.specRef,
        workRef: node.workRef,
        ccr: node.ccr,
        gates: node.gates ?? {},
        updatedAt: node.updatedAt,
        ref: entry.ref,
      }
    }))
    for (const node of read) {
      if (node === null) skipped++
      else nodes.push(node)
    }
  }
  nodes.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))

  const ccrRows = []
  for (const entry of ccrRefs.slice(0, MAX_CCRS)) {
    const ccr = await git.readJson(entry.oid, 'ccr.json').catch(() => null)
    if (ccr === null || ccr.schema !== 'gaf.ccr/0.1') continue
    const seq = Number(entry.ref.slice(entry.ref.lastIndexOf('/') + 1))
    ccrRows.push({
      node: ccr.node,
      generation: ccr.generation,
      seq,
      type: ccr.type,
      severity: ccr.severity,
      status: ccr.status,
      summary: ccr.summary,
      proposedBy: ccr.proposedBy,
      createdAt: ccr.createdAt,
      decidedBy: ccr.decidedBy,
      newGeneration: ccr.newGeneration,
      ref: entry.ref,
    })
  }
  ccrRows.sort((a, b) => {
    const openA = a.status === 'open' ? 0 : 1
    const openB = b.status === 'open' ? 0 : 1
    if (openA !== openB) return openA - openB
    return String(b.createdAt).localeCompare(String(a.createdAt))
  })
  const ccrs = ccrRows.slice(0, MAX_CCR_ROWS)
  return {
    ok: true,
    schema: 'gaf.dashboard/0.1',
    root,
    generatedAt: new Date().toISOString(),
    counts: {
      nodes: nodeRefs.length,
      configs: configRefs.length,
      specs: specRefs.length,
      works: workRefs.length,
      evidence: evidenceRefs.length,
      ccrs: ccrRefs.length,
      ccrsOpen: ccrRows.filter(row => row.status === 'open').length,
      commons: commonsRefs.length,
    },
    truncated: nodeRefs.length > MAX_NODES,
    skipped,
    nodes,
    ccrs,
  }
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {unknown} body
 * @param {boolean} [head]
 */
function respond(res, status, body, head = false) {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  })
  res.end(head ? undefined : text)
}
