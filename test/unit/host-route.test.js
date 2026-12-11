import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createStatusRoute, readStatus } from '../../src/host-route.js'
import { GitStore } from '../../src/git.js'
import { ccrRef, makeOpenCcr, writeCcrCommit } from '../../src/ccr.js'
import { createNodeCreateTool } from '../../src/tools/node-create.js'
import { configFor, execFor, makeRepo } from '../helpers/repo.js'

let repo
let config
const spec = '# dashboard node\n\n## Public\n\n- x\n\n## Internal\n\n- y\n'

before(async () => {
  repo = await makeRepo()
  config = configFor('A1')
  await createNodeCreateTool(config).execute({
    id: 'dash.node', spec, scope: { read: ['src'], write: ['src'] },
  }, execFor(repo.root))
})

after(async () => { await repo.dispose() })

function response() {
  return {
    statusCode: 0,
    headers: {},
    body: '',
    setHeader(name, value) { this.headers[name] = value },
    writeHead(status, headers) { this.statusCode = status; this.headers = { ...this.headers, ...headers } },
    end(body) { this.body = body ?? '' },
  }
}

function request(method, url) {
  return { method, url }
}

test('readStatus returns a bounded, read-only node snapshot', async () => {
  const snapshot = await readStatus(config, repo.root)
  assert.equal(snapshot.ok, true)
  assert.equal(snapshot.schema, 'gaf.dashboard/0.1')
  assert.equal(snapshot.counts.nodes, 1)
  assert.equal(snapshot.counts.specs, 1)
  assert.equal(snapshot.nodes[0].id, 'dash.node')
  assert.equal(snapshot.nodes[0].phase, 'specified')
  assert.equal(snapshot.nodes[0].gates.G1.startsWith('refs/dsh/evidence/'), true)
  assert.deepEqual(snapshot.ccrs, [])
  assert.equal(snapshot.counts.ccrsOpen, 0)
})

test('readStatus includes a bounded CCR inbox with open rows first', async () => {
  const git = new GitStore(config, repo.root)
  const record = makeOpenCcr('gap', 'major', 'missing acceptance', 'add one', {
    node: 'dash.node', generation: 1, role: 'M2', session: 'sess-1', evidence: [],
  })
  const written = await writeCcrCommit(git, record)
  await git.updateRefs([{ ref: ccrRef('dash.node', 1), newOid: written.commit, oldOid: null, create: true }])
  const snapshot = await readStatus(config, repo.root)
  assert.equal(snapshot.counts.ccrs, 1)
  assert.equal(snapshot.counts.ccrsOpen, 1)
  assert.equal(snapshot.ccrs.length, 1)
  assert.equal(snapshot.ccrs[0].node, 'dash.node')
  assert.equal(snapshot.ccrs[0].type, 'gap')
  assert.equal(snapshot.ccrs[0].status, 'open')
  assert.equal(snapshot.ccrs[0].seq, 1)
})

test('the route serves GET /gaf/status?root=... as JSON', async () => {
  const route = createStatusRoute(config)
  const res = response()
  await route(request('GET', `/gaf/status?root=${encodeURIComponent(repo.root)}`), res)
  assert.equal(res.statusCode, 200)
  assert.match(res.headers['content-type'], /application\/json/)
  const body = JSON.parse(res.body)
  assert.equal(body.ok, true)
  assert.equal(body.nodes[0].id, 'dash.node')
})

test('the route rejects a missing root and a non-GET method', async () => {
  const route = createStatusRoute(config)
  const missing = response()
  await route(request('GET', '/gaf/status'), missing)
  assert.equal(missing.statusCode, 400)
  assert.match(JSON.parse(missing.body).error.message, /root is required/)

  const wrongMethod = response()
  await route(request('POST', `/gaf/status?root=${encodeURIComponent(repo.root)}`), wrongMethod)
  assert.equal(wrongMethod.statusCode, 405)
  assert.equal(wrongMethod.headers.allow, 'GET, HEAD')
})

test('a rejected owner connection returns 401 before reading Git', async () => {
  const route = createStatusRoute(config, { requestRejection: () => 401 })
  const res = response()
  await route(request('GET', `/gaf/status?root=${encodeURIComponent(repo.root)}`), res)
  assert.equal(res.statusCode, 401)
  assert.equal(JSON.parse(res.body).error.code, 'UNAUTHORIZED')
})

test('the route refuses a relative root', async () => {
  const route = createStatusRoute(config)
  const res = response()
  await route(request('GET', '/gaf/status?root=relative/path'), res)
  assert.equal(res.statusCode, 400)
  assert.match(JSON.parse(res.body).error.message, /absolute/)
})
