import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createCcrApproveTool } from '../../src/tools/ccr-approve.js'
import { createCcrSubmitTool } from '../../src/tools/ccr-submit.js'
import { createNodeCreateTool } from '../../src/tools/node-create.js'
import { configFor, execFor, git, makeRepo } from '../helpers/repo.js'

let repo
let a1Exec
let m2Exec
const a1 = configFor('A1')
const m2 = configFor('M2')
const spec = '# ccr node\n\n## Public\n\n- x\n\n## Internal\n\n- y\n'

before(async () => {
  repo = await makeRepo()
  a1Exec = { ...execFor(repo.root), agent: { ...execFor(repo.root).agent, id: 'session-a1' } }
  m2Exec = { ...execFor(repo.root), agent: { ...execFor(repo.root).agent, id: 'session-m2' } }
  await createNodeCreateTool(a1).execute({ id: 'ccr.demo', spec, scope: { read: ['src'], write: ['src'] } }, a1Exec)
})

after(async () => { await repo.dispose() })

const submit = (exec) => createCcrSubmitTool(m2).execute({
  node: 'ccr.demo',
  type: 'ambiguity',
  severity: 'major',
  summary: 'The public output is underspecified.',
  proposal: 'Add an explicit error shape and one example.',
  evidence: ['refs/dsh/evidence/ccr.demo/1/G1'],
}, exec)

test('a CCR is stored as an open ref and recorded on the node', async () => {
  const result = await submit(m2Exec)
  assert.equal(result.ok, true)
  assert.equal(result.ccrRef, 'refs/dsh/ccr/ccr.demo/1')
  assert.equal(result.seq, 1)
  assert.equal(result.status, 'open')
  const state = JSON.parse(git(repo.root, ['show', 'refs/dsh/nodes/ccr.demo:node.json']))
  assert.equal(state.ccr, 'refs/dsh/ccr/ccr.demo/1')
  const ccr = JSON.parse(git(repo.root, ['show', 'refs/dsh/ccr/ccr.demo/1:ccr.json']))
  assert.equal(ccr.status, 'open')
  assert.equal(ccr.proposedBy, 'M2')
  assert.equal(ccr.proposerSession, 'session-m2')
  await assert.rejects(() => submit(m2Exec), (error) => error.code === 'GATE_FAILED')
})

test('A1 accepts the CCR from a different Session and authorizes a new generation', async () => {
  const result = await createCcrApproveTool(a1).execute({
    ref: 'refs/dsh/ccr/ccr.demo/1',
    decision: 'accepted',
    note: 'Covered by the next generation.',
  }, a1Exec)
  assert.equal(result.ok, true)
  assert.equal(result.decision, 'accepted')
  assert.equal(result.newGeneration, 2)
  const state = JSON.parse(git(repo.root, ['show', 'refs/dsh/nodes/ccr.demo:node.json']))
  assert.equal(state.ccr, null)
  const ccr = JSON.parse(git(repo.root, ['show', 'refs/dsh/ccr/ccr.demo/1:ccr.json']))
  assert.equal(ccr.status, 'accepted')
  assert.equal(ccr.decidedBy, 'A1')
  assert.equal(ccr.newGeneration, 2)
})

test('self-approval is rejected', async () => {
  const submitted = await createCcrSubmitTool(a1).execute({
    node: 'ccr.demo',
    type: 'gap',
    severity: 'minor',
    summary: 'A gap from A1 itself.',
    proposal: 'Close it explicitly.',
  }, a1Exec)
  assert.equal(submitted.ok, true)
  await assert.rejects(
    () => createCcrApproveTool(a1).execute({ ref: submitted.ccrRef, decision: 'accepted' }, a1Exec),
    (error) => error.code === 'SCOPE_DENIED',
  )
})

test('a rejected CCR is closed without a new generation', async () => {
  const otherA1 = { ...a1Exec, agent: { ...a1Exec.agent, id: 'session-a1b' } }
  const result = await createCcrApproveTool(a1).execute({
    ref: 'refs/dsh/ccr/ccr.demo/2',
    decision: 'rejected',
    note: 'Not a contract gap.',
  }, otherA1)
  assert.equal(result.ok, true)
  assert.equal(result.decision, 'rejected')
  assert.equal(result.newGeneration, 0)
  const ccr = JSON.parse(git(repo.root, ['show', 'refs/dsh/ccr/ccr.demo/2:ccr.json']))
  assert.equal(ccr.status, 'rejected')
  assert.equal(ccr.newGeneration, null)
})
