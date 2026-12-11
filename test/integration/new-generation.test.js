import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { createCcrApproveTool } from '../../src/tools/ccr-approve.js'
import { createCcrSubmitTool } from '../../src/tools/ccr-submit.js'
import { createNodeCreateTool } from '../../src/tools/node-create.js'
import { createNodeNewGenerationTool } from '../../src/tools/node-new-generation.js'
import { createNodeVerifyTool } from '../../src/tools/node-verify.js'
import { createNodeWorkCommitTool } from '../../src/tools/node-work-commit.js'
import { createNodeWorkStartTool } from '../../src/tools/node-work-start.js'
import { configFor, execFor, git, makeRepo } from '../helpers/repo.js'

const a1 = configFor('A1')
const m2 = configFor('M2')
const v4 = configFor('V4')
const quality = { readability: 'pass', duplication: 'pass', naming: 'pass' }
const spec1 = '# gen node\n\n## Public\n\n- old output\n\n## Internal\n\n- old invariant\n'
const spec2 = '# gen node\n\n## Public\n\n- old output\n- new explicit error\n\n## Internal\n\n- new invariant\n'

let repo
let a1Exec
let m2Exec
let v4Exec
let a1Other

before(async () => {
  repo = await makeRepo()
  const base = execFor(repo.root)
  a1Exec = { ...base, agent: { ...base.agent, id: 'gen-a1' } }
  m2Exec = { ...base, agent: { ...base.agent, id: 'gen-m2' } }
  v4Exec = { ...base, agent: { ...base.agent, id: 'gen-v4' } }
  a1Other = { ...base, agent: { ...base.agent, id: 'gen-a1-other' } }
})

after(async () => { await repo.dispose() })

test('new generation requires an accepted CCR and then opens N+1 without mutating N', async () => {
  const created = await createNodeCreateTool(a1).execute({
    id: 'gen.node', spec: spec1, scope: { read: ['src'], write: ['src'] },
  }, a1Exec)
  assert.equal(created.ok, true)
  const started = await createNodeWorkStartTool(m2).execute({ id: 'gen.node' }, m2Exec)
  await writeFile(`${started.worktree}/src/index.js`, 'export const version = 1\n')
  await createNodeWorkCommitTool(m2).execute({ id: 'gen.node', message: 'feat: gen1' }, m2Exec)
  const verified = await createNodeVerifyTool(v4).execute({
    id: 'gen.node', command: ['node', '-e', 'process.exit(0)'], quality,
  }, v4Exec)
  assert.equal(verified.ok, true)
  const oldSpecRef = created.specRef
  const oldWorkOid = git(repo.root, ['rev-parse', 'refs/dsh/work/gen.node/1'])
  const oldG6 = git(repo.root, ['rev-parse', 'refs/dsh/evidence/gen.node/1/G6'])

  await assert.rejects(
    () => createNodeNewGenerationTool(a1).execute({
      id: 'gen.node', spec: spec2, scope: { read: ['src'], write: ['src'] },
    }, a1Exec),
    (error) => error.code === 'GATE_FAILED' && /accepted CCR/.test(error.message),
  )

  const ccr = await createCcrSubmitTool(m2).execute({
    node: 'gen.node',
    type: 'gap',
    severity: 'major',
    summary: 'The public error is not explicit.',
    proposal: 'Add an explicit error shape to generation 2.',
  }, m2Exec)
  const approved = await createCcrApproveTool(a1).execute({
    ref: ccr.ccrRef, decision: 'accepted', note: 'Open generation 2.',
  }, a1Other)
  assert.equal(approved.newGeneration, 2)

  const next = await createNodeNewGenerationTool(a1).execute({
    id: 'gen.node', spec: spec2, scope: { read: ['src'], write: ['src'] },
  }, a1Exec)
  assert.equal(next.ok, true)
  assert.equal(next.previousGeneration, 1)
  assert.equal(next.generation, 2)
  assert.equal(next.phase, 'specified')
  assert.equal(next.supersedes, oldSpecRef)
  assert.equal(next.ccrRef, ccr.ccrRef)
  assert.notEqual(next.specHash, created.specHash)
  assert.equal(git(repo.root, ['rev-parse', 'refs/dsh/work/gen.node/2']), oldWorkOid)
  assert.equal(git(repo.root, ['rev-parse', 'refs/dsh/evidence/gen.node/1/G6']), oldG6)
  assert.equal(git(repo.root, ['show', `${oldSpecRef}:spec.md`]).includes('old invariant'), true)

  const state = JSON.parse(git(repo.root, ['show', 'refs/dsh/nodes/gen.node:node.json']))
  assert.equal(state.generation, 2)
  assert.equal(state.phase, 'specified')
  assert.equal(state.supersedes, oldSpecRef)
  assert.equal(state.ccr, null)
  assert.match(state.gates.G1, /refs\/dsh\/evidence\/gen.node\/2\/G1/)
  assert.equal(state.gates.G6, undefined)

  const started2 = await createNodeWorkStartTool(m2).execute({ id: 'gen.node' }, m2Exec)
  assert.equal(started2.ok, true)
  assert.match(started2.worktree, /\.dsh\/worktrees\/gen\.node\/2$/)
})
