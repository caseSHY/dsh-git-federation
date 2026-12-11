import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { createNodeCreateTool } from '../../src/tools/node-create.js'
import { createNodeReleaseTool } from '../../src/tools/node-release.js'
import { createNodeVerifyTool } from '../../src/tools/node-verify.js'
import { createNodeWorkCommitTool } from '../../src/tools/node-work-commit.js'
import { createNodeWorkStartTool } from '../../src/tools/node-work-start.js'
import { configFor, execFor, git, makeRepo } from '../helpers/repo.js'

const a1 = configFor('A1')
const m2 = configFor('M2')
const v4 = configFor('V4')
const spec = '# release node\n\n## Public\n\n- x\n\n## Internal\n\n- y\n'
const quality = { readability: 'pass', duplication: 'pass', naming: 'pass' }

let repo
let exec
const worktrees = new Map()

before(async () => {
  repo = await makeRepo()
  exec = execFor(repo.root)
  await writeFile(`${repo.root}/gaf.release.yaml`, 'schema: gaf.release/0.1\nenabled: true\nstage: beta\n')
})

after(async () => { await repo.dispose() })

async function makeVerified(id) {
  await createNodeCreateTool(a1).execute({ id, spec, scope: { read: ['src'], write: ['src'] } }, exec)
  const started = await createNodeWorkStartTool(m2).execute({ id }, exec)
  worktrees.set(id, started.worktree)
  await writeFile(`${started.worktree}/src/index.js`, `export const released = ${JSON.stringify(id)}\n`)
  await createNodeWorkCommitTool(m2).execute({ id, message: 'feat: release fixture' }, exec)
  const verified = await createNodeVerifyTool(v4).execute({ id, command: ['node', '-e', 'process.exit(0)'], quality }, exec)
  assert.equal(verified.ok, true)
}

test('release.enabled:false blocks G7 even for a verified node', async () => {
  const other = await makeRepo()
  try {
    const otherExec = execFor(other.root)
    await createNodeCreateTool(a1).execute({ id: 'no.release', spec, scope: { read: ['src'], write: ['src'] } }, otherExec)
    await createNodeWorkStartTool(m2).execute({ id: 'no.release' }, otherExec)
    await writeFile(`${other.root}/.dsh/worktrees/no.release/1/src/index.js`, 'export const x = 1\n')
    await createNodeWorkCommitTool(m2).execute({ id: 'no.release', message: 'feat: fixture' }, otherExec)
    await createNodeVerifyTool(v4).execute({
      id: 'no.release', command: ['node', '-e', 'process.exit(0)'], quality,
    }, otherExec)
    await assert.rejects(
      () => createNodeReleaseTool(a1).execute({ id: 'no.release', version: '0.1.2-alpha.0' }, otherExec),
      (error) => error.code === 'GATE_FAILED' && /release.enabled is false/.test(error.message),
    )
  } finally {
    await other.dispose()
  }
})

test('G7 creates an annotated local tag, G7 evidence and released phase', async () => {
  await makeVerified('rel.demo')
  const result = await createNodeReleaseTool(a1).execute({
    id: 'rel.demo',
    version: '0.1.2-alpha.0',
    notes: 'First GAF release fixture.',
  }, exec)
  assert.equal(result.ok, true)
  assert.equal(result.phase, 'released')
  assert.equal(result.tag, 'dsh/releases/0.1.2-alpha.0')
  assert.equal(git(repo.root, ['rev-parse', result.tagRef]).length > 0, true)
  const state = JSON.parse(git(repo.root, ['show', 'refs/dsh/nodes/rel.demo:node.json']))
  assert.equal(state.phase, 'released')
  assert.match(state.gates.G7, /refs\/dsh\/evidence\/rel.demo\/1\/G7/)
  const evidence = JSON.parse(git(repo.root, ['show', 'refs/dsh/evidence/rel.demo/1/G7:evidence.json']))
  assert.equal(evidence.result.status, 'pass')
  assert.equal(evidence.outputs.tagRef, result.tagRef)
  await assert.rejects(
    () => createNodeReleaseTool(a1).execute({ id: 'rel.demo', version: '0.1.3-alpha.0' }, exec),
    (error) => error.code === 'GATE_FAILED',
  )
})

test('trial/spike stages never tag', async () => {
  const other = await makeRepo()
  try {
    await writeFile(`${other.root}/gaf.release.yaml`, 'schema: gaf.release/0.1\nenabled: true\nstage: trial\n')
    const otherExec = execFor(other.root)
    await createNodeCreateTool(a1).execute({ id: 'trial.node', spec, scope: { read: ['src'], write: ['src'] } }, otherExec)
    await createNodeWorkStartTool(m2).execute({ id: 'trial.node' }, otherExec)
    await writeFile(`${other.root}/.dsh/worktrees/trial.node/1/src/index.js`, 'export const x = 1\n')
    await createNodeWorkCommitTool(m2).execute({ id: 'trial.node', message: 'feat: fixture' }, otherExec)
    await createNodeVerifyTool(v4).execute({
      id: 'trial.node', command: ['node', '-e', 'process.exit(0)'], quality,
    }, otherExec)
    await assert.rejects(
      () => createNodeReleaseTool(a1).execute({ id: 'trial.node', version: '0.1.2-alpha.0' }, otherExec),
      (error) => error.code === 'GATE_FAILED' && /not beta\/production/.test(error.message),
    )
  } finally {
    await other.dispose()
  }
})
