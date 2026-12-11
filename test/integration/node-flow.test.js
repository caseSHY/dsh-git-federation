import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { createNodeCreateTool } from '../../src/tools/node-create.js'
import { createNodeIntegrateTool } from '../../src/tools/node-integrate.js'
import { createNodeStatusTool } from '../../src/tools/node-status.js'
import { createNodeVerifyTool } from '../../src/tools/node-verify.js'
import { createNodeWorkCommitTool } from '../../src/tools/node-work-commit.js'
import { createNodeWorkStartTool } from '../../src/tools/node-work-start.js'
import { at, configFor, execFor, git, makeRepo } from '../helpers/repo.js'

let repo
let exec
const a1 = configFor('A1')
const m2 = configFor('M2')
const v4 = configFor('V4')

before(async () => {
  repo = await makeRepo()
  exec = execFor(repo.root)
})

after(async () => { await repo.dispose() })

const SPEC = `# demo — fixture node

## Public

- Inputs: none
- Outputs: value
- Errors: none
- Non-functional: none
- Example: \`value === 1\`

## Internal

- Keep the export stable.
`

const QUALITY = { readability: 'pass', duplication: 'pass', naming: 'pass' }
const worktrees = new Map()

async function create(id, parent) {
  const tool = createNodeCreateTool(a1)
  return tool.execute({
    id,
    ...(parent === undefined ? {} : { parent }),
    spec: SPEC,
    scope: { read: ['src'], write: ['src'] },
  }, exec)
}

async function start(id) {
  const result = await createNodeWorkStartTool(m2).execute({ id }, exec)
  if (result.worktree) worktrees.set(id, result.worktree)
  return result
}

async function publish(id, file, content) {
  const worktree = worktrees.get(id)
  assert.ok(worktree, `no worktree for ${id}`)
  await writeFile(path.join(worktree, file), content)
  return createNodeWorkCommitTool(m2).execute({ id, message: `feat(${id}): fixture change` }, exec)
}

async function verify(id, argv = ['node', '-e', 'process.exit(0)']) {
  return createNodeVerifyTool(v4).execute({ id, command: argv, quality: QUALITY }, exec)
}

test('node.create writes spec/work/node refs and G1 evidence; a child updates the parent', async () => {
  const parent = await create('demo')
  assert.equal(parent.ok, true)
  assert.equal(parent.phase, 'specified')
  assert.equal(parent.specHash.startsWith('sha256:'), true)
  assert.equal(git(repo.root, ['for-each-ref', '--format=%(refname)', 'refs/dsh/config/']).length > 0, true)
  assert.match(git(repo.root, ['rev-parse', parent.nodeRef]), /^[0-9a-f]{40,64}$/)

  const child = await create('demo.child', 'demo')
  assert.equal(child.ok, true)
  const parentState = JSON.parse(git(repo.root, ['show', `${parent.nodeRef}:node.json`]))
  assert.deepEqual(parentState.children, ['demo.child'])

  const status = await createNodeStatusTool(a1).execute({}, exec)
  assert.equal(status.nodes.some(node => node.id === 'demo'), true)
  assert.equal(status.nodes.some(node => node.id === 'demo.child'), true)
})

test('node.work.start creates a locked sparse worktree and G3 evidence', async () => {
  const started = await start('demo')
  assert.equal(started.ok, true)
  assert.equal(started.phase, 'working')
  assert.match(started.worktree, /\.dsh\/worktrees\/demo\/1$/)
  assert.equal(started.reused, false)
  const state = JSON.parse(git(repo.root, ['show', 'refs/dsh/nodes/demo:node.json']))
  assert.equal(state.phase, 'working')
  assert.match(state.gates.G3, /refs\/dsh\/evidence\/demo\/1\/G3/)
  const worktreeList = git(repo.root, ['worktree', 'list', '--porcelain'])
  assert.match(worktreeList, /locked node demo generation 1/)
})

test('node.work.commit advances the work ref by CAS', async () => {
  const published = await publish('demo', 'src/index.js', 'export const value = 2\n')
  assert.equal(published.ok, true)
  assert.equal(git(repo.root, ['rev-parse', 'refs/dsh/work/demo/1']), published.commit)
  assert.equal(git(repo.root, ['show', 'refs/dsh/work/demo/1:src/index.js']), 'export const value = 2')
})

test('node.verify passes, writes G6 and removes the verifier checkout', async () => {
  const verified = await verify('demo')
  assert.equal(verified.ok, true)
  assert.equal(verified.phase, 'verified')
  assert.equal(verified.status, 'active')
  assert.equal(verified.checks.treeMatch, true)
  assert.equal(verified.cleanup, 'removed')
  const state = JSON.parse(git(repo.root, ['show', 'refs/dsh/nodes/demo:node.json']))
  assert.equal(state.phase, 'verified')
  assert.match(state.gates.G6, /refs\/dsh\/evidence\/demo\/1\/G6/)
  const evidence = JSON.parse(git(repo.root, ['show', 'refs/dsh/evidence/demo/1/G6:evidence.json']))
  assert.equal(evidence.result.status, 'pass')
  assert.equal(evidence.quality.independentRerun, true)
})

test('node.verify keeps block evidence and does not advance on failure', async () => {
  const child = await create('demo.bad', 'demo')
  await start('demo.bad')
  await publish('demo.bad', 'src/other.js', 'export const other = 2\n')
  const failed = await createNodeVerifyTool(v4).execute({
    id: 'demo.bad',
    command: ['node', '-e', 'process.exit(3)'],
    quality: QUALITY,
  }, exec)
  assert.equal(failed.ok, false)
  assert.equal(failed.phase, 'working')
  assert.equal(failed.status, 'blocked')
  assert.equal(failed.cleanup, 'kept')
  const state = JSON.parse(git(repo.root, ['show', 'refs/dsh/nodes/demo.bad:node.json']))
  assert.equal(state.phase, 'working')
  assert.equal(state.status, 'blocked')
  assert.equal(state.gates.G6, undefined)
  const evidence = JSON.parse(git(repo.root, ['show', 'refs/dsh/evidence/demo.bad/1/G6:evidence.json']))
  assert.equal(evidence.result.status, 'fail')
  assert.equal(evidence.result.code, 'COMMAND_FAILED')
})

test('node.integrate merges a verified child into the parent work ref', async () => {
  // The demo node itself is verified; create a clean sibling tree for the
  // integration path instead of mutating an already-verified node.
  const parent = await create('shop')
  const child = await create('shop.cart', 'shop')
  await start('shop')
  await start('shop.cart')
  await publish('shop', 'src/index.js', 'export const cart = true\n')
  await publish('shop.cart', 'src/other.js', 'export const items = []\n')
  const verified = await verify('shop.cart')
  assert.equal(verified.ok, true)

  const integrated = await createNodeIntegrateTool(m2).execute({ parent: 'shop', child: 'shop.cart' }, exec)
  assert.equal(integrated.ok, true)
  assert.equal(integrated.conflict, false)
  const files = git(repo.root, ['ls-tree', '-r', '--name-only', integrated.workRef])
  assert.match(files, /src\/index\.js/)
  assert.match(files, /src\/other\.js/)
  const parentState = JSON.parse(git(repo.root, ['show', 'refs/dsh/nodes/shop:node.json']))
  assert.deepEqual(parentState.children, ['shop.cart'])
  assert.equal(parentState.workTreeHash, integrated.workTreeHash)
})

test('node.integrate reports a conflict without writing state', async () => {
  const parent = await create('conflict')
  const child = await create('conflict.child', 'conflict')
  await start('conflict')
  await start('conflict.child')
  await publish('conflict', 'src/index.js', 'export const value = "parent"\n')
  await publish('conflict.child', 'src/index.js', 'export const value = "child"\n')
  const verified = await verify('conflict.child')
  assert.equal(verified.ok, true)
  const before = git(repo.root, ['rev-parse', 'refs/dsh/work/conflict/1'])
  const integrated = await createNodeIntegrateTool(m2).execute({ parent: 'conflict', child: 'conflict.child' }, exec)
  assert.equal(integrated.ok, false)
  assert.equal(integrated.conflict, true)
  assert.deepEqual(integrated.conflicts, ['src/index.js'])
  assert.equal(git(repo.root, ['rev-parse', 'refs/dsh/work/conflict/1']), before)
})
