import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createNodeChangePlanTool } from '../../src/tools/node-change-plan.js'
import { createNodeCreateTool } from '../../src/tools/node-create.js'
import { configFor, execFor, git, makeRepo } from '../helpers/repo.js'

const a1 = configFor('A1')
const spec = '# change node\n\n## Public\n\n- x\n\n## Internal\n\n- y\n'
let repo
let exec

before(async () => {
  repo = await makeRepo()
  exec = execFor(repo.root)
  await createNodeCreateTool(a1).execute({ id: 'change.node', spec, scope: { read: ['src'], write: ['src'] } }, exec)
})

after(async () => { await repo.dispose() })

test('records a behavior-preserving refactor plan as G4 evidence', async () => {
  const result = await createNodeChangePlanTool(a1).execute({
    id: 'change.node',
    kind: 'refactor',
    summary: 'Split orders service without changing public API.',
    modules: ['gamevault.orders'],
    publicDelta: 'none',
    contractTests: ['npm test -- orders-contracts'],
    invariants: ['order-total-equals-lines'],
  }, exec)
  assert.equal(result.ok, true)
  const plan = JSON.parse(git(repo.root, ['show', 'refs/dsh/evidence/change.node/1/G4:change-plan.json']))
  assert.equal(plan.kind, 'refactor')
  assert.equal(plan.publicDelta, 'none')
  assert.equal(plan.modules[0], 'gamevault.orders')
  assert.equal(result.evidenceRef, 'refs/dsh/evidence/change.node/1/G4')
})

test('public change requires specDiff, consumers and contract tests', async () => {
  await assert.rejects(
    () => createNodeChangePlanTool(a1).execute({
      id: 'change.node', kind: 'public', summary: 'Change API',
      modules: ['gamevault.orders'], publicDelta: 'changed', contractTests: ['npm test'],
    }, exec),
    (error) => error.code === 'GATE_FAILED',
  )
  const result = await createNodeChangePlanTool(a1).execute({
    id: 'change.node', kind: 'public', summary: 'Add nullable field',
    modules: ['gamevault.orders'], publicDelta: 'changed',
    consumers: ['gamevault.finance'], contractTests: ['npm test'],
    specDiff: 'Adds optional customer_ref; no existing field changes.',
    migration: 'Consumers may ignore the field.',
  }, exec)
  assert.equal(result.ok, true)
  assert.equal(result.publicDelta, 'changed')
})

test('refactor cannot claim a public change', async () => {
  await assert.rejects(
    () => createNodeChangePlanTool(a1).execute({
      id: 'change.node', kind: 'refactor', summary: 'Wrong',
      modules: ['gamevault.orders'], publicDelta: 'changed', contractTests: ['npm test'],
    }, exec),
    (error) => error.code === 'GATE_FAILED',
  )
})
