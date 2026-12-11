import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { access } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { createNodeCreateTool } from '../../src/tools/node-create.js'
import { createNodeDecomposeTool } from '../../src/tools/node-decompose.js'
import { createNodeGovernanceTool } from '../../src/tools/node-governance.js'
import { createNodeRecoverTool } from '../../src/tools/node-recover.js'
import { createNodeVerifyTool } from '../../src/tools/node-verify.js'
import { createNodeWorkCommitTool } from '../../src/tools/node-work-commit.js'
import { createNodeWorkStartTool } from '../../src/tools/node-work-start.js'
import { configFor, execFor, git, makeRepo } from '../helpers/repo.js'

const a1 = configFor('A1')
const m2 = configFor('M2')
const v4 = configFor('V4')
const spec = '# governance node\n\n## Public\n\n- x\n\n## Internal\n\n- y\n'
const quality = { readability: 'pass', duplication: 'pass', naming: 'pass' }

let repo
let exec

before(async () => {
  repo = await makeRepo()
  exec = execFor(repo.root)
})

after(async () => { await repo.dispose() })

const coverageFor = (parent, children) => ({
  schema: 'gaf.coverage/0.1',
  parent,
  children,
  inputs: [{ id: 'input-x', coveredBy: children[0] }],
  outputs: [{ id: 'output-x', coveredBy: 'orchestration' }],
  errors: [],
  invariants: [],
  nonFunctional: [],
  orchestration: ['compose-output'],
  undeclaredState: [],
})

test('node_decompose freezes coverage as G4 evidence and blocks gaps', async () => {
  await createNodeCreateTool(a1).execute({ id: 'gov.parent', spec, scope: { read: ['src'], write: ['src'] } }, exec)
  await createNodeCreateTool(a1).execute({ id: 'gov.parent.child', parent: 'gov.parent', spec, scope: { read: ['src'], write: ['src'] } }, exec)

  const bad = coverageFor('gov.parent', ['gov.parent.child'])
  bad.inputs = [{ id: 'input-x' }]
  await assert.rejects(
    () => createNodeDecomposeTool(a1).execute({ id: 'gov.parent', coverage: bad }, exec),
    (error) => error.code === 'GATE_FAILED' && /coverage has gaps/.test(error.message),
  )

  const decomposed = await createNodeDecomposeTool(a1).execute({ id: 'gov.parent', coverage: coverageFor('gov.parent', ['gov.parent.child']) }, exec)
  assert.equal(decomposed.ok, true)
  assert.equal(decomposed.children[0], 'gov.parent.child')
  const state = JSON.parse(git(repo.root, ['show', 'refs/dsh/nodes/gov.parent:node.json']))
  assert.equal(state.gates.G4, decomposed.evidenceRef)
  assert.equal(git(repo.root, ['show', 'refs/dsh/evidence/gov.parent/1/G4:coverage.json']).includes('input-x'), true)
})

test('node_governance records CIR and Wish Coverage and rejects a missing acceptance', async () => {
  await assert.rejects(
    () => createNodeGovernanceTool(a1).execute({
      id: 'gov.parent',
      wishCoverage: [{ wish: '记一笔', req: 'REQ-001', node: 'gov.parent', acceptance: '  ' }],
    }, exec),
    (error) => error.code === 'GATE_FAILED' && /acceptance/.test(error.message),
  )
  const result = await createNodeGovernanceTool(a1).execute({
    id: 'gov.parent',
    cir: { terms: ['governance', 'coverage'], consumers: ['gov.parent'], duplicates: [], decision: 'pass' },
    wishCoverage: [{ wish: '记一笔', req: 'REQ-001', node: 'gov.parent', acceptance: '输入后保存成功', evidence: 'G6' }],
  }, exec)
  assert.equal(result.ok, true)
  assert.equal(result.cir, true)
  assert.equal(result.wishCoverage, 1)
  assert.equal(result.coverage, true)
  const review = JSON.parse(git(repo.root, ['show', 'refs/dsh/evidence/gov.parent/1/G4:concept-review.json']))
  assert.equal(review.decision, 'pass')
  const wish = JSON.parse(git(repo.root, ['show', 'refs/dsh/evidence/gov.parent/1/G4:wish-coverage.json']))
  assert.equal(wish[0].acceptance, '输入后保存成功')
  const coverage = JSON.parse(git(repo.root, ['show', 'refs/dsh/evidence/gov.parent/1/G4:coverage.json']))
  assert.equal(coverage.children[0], 'gov.parent.child')
})

test('work start requires coverage and fills a missing G4', async () => {
  const badNode = await createNodeCreateTool(a1).execute({
    id: 'gov.bad', spec,
    scope: { read: ['src'], write: ['src'] },
    coverage: {
      schema: 'gaf.coverage/0.1', parent: '', children: [],
      inputs: [{ id: 'orphan' }], outputs: [], errors: [], invariants: [],
      nonFunctional: [], orchestration: [], undeclaredState: [],
    },
  }, exec)
  assert.equal(badNode.ok, true)
  await assert.rejects(
    () => createNodeWorkStartTool(m2).execute({ id: 'gov.bad' }, exec),
    (error) => error.code === 'GATE_FAILED' && /coverage has gaps/.test(error.message),
  )
  await assert.rejects(() => access(`${repo.root}/.dsh/worktrees/gov.bad/1`), (error) => error.code === 'ENOENT')

  const started = await createNodeWorkStartTool(m2).execute({ id: 'gov.parent' }, exec)
  assert.equal(started.ok, true)
  const state = JSON.parse(git(repo.root, ['show', 'refs/dsh/nodes/gov.parent:node.json']))
  assert.equal(state.gates.G4, 'refs/dsh/evidence/gov.parent/1/G4')
  assert.equal(state.gates.G3, 'refs/dsh/evidence/gov.parent/1/G3')
})

test('node_recover verifies spec/work hashes and gate refs from refs alone', async () => {
  await createNodeCreateTool(a1).execute({ id: 'rec.node', spec, scope: { read: ['src'], write: ['src'] } }, exec)
  const started = await createNodeWorkStartTool(m2).execute({ id: 'rec.node' }, exec)
  await writeFile(`${started.worktree}/src/index.js`, 'export const recovered = true\n')
  await createNodeWorkCommitTool(m2).execute({ id: 'rec.node', message: 'feat: recover fixture' }, exec)
  await createNodeVerifyTool(v4).execute({ id: 'rec.node', command: ['node', '-e', 'process.exit(0)'], quality }, exec)
  const recovered = await createNodeRecoverTool(a1).execute({ id: 'rec.node' }, exec)
  assert.equal(recovered.ok, true)
  assert.equal(recovered.specHashMatch, true)
  assert.equal(recovered.workTreeMatch, true)
  assert.deepEqual(recovered.gates.sort(), ['G1', 'G3', 'G4', 'G6'])
  assert.equal(recovered.worktree, 'present')
})
