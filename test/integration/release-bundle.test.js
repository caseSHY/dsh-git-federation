import assert from 'node:assert/strict'
import { access, mkdir, writeFile } from 'node:fs/promises'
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
const spec = '# bundle node\n\n## Public\n\n- x\n\n## Internal\n\n- y\n'
const quality = { readability: 'pass', duplication: 'pass', naming: 'pass' }

let repo
let exec
const worktrees = new Map()

before(async () => {
  repo = await makeRepo()
  exec = execFor(repo.root)
  await writeFile(`${repo.root}/gaf.release.yaml`, `schema: gaf.release/0.1
enabled: true
stage: beta
tagPattern: "custom/{version}"
bundle:
  enabled: true
  includeNodes: true
rollback:
  required: true
  plan: docs/release/rollback.md
`)
  await mkdir(`${repo.root}/docs/release`, { recursive: true })
  await writeFile(`${repo.root}/docs/release/rollback.md`, '# Rollback\n\nDelete the local tag and bundle; evidence refs remain.\n')
})

after(async () => { await repo.dispose() })

async function makeVerified(id) {
  await createNodeCreateTool(a1).execute({ id, spec, scope: { read: ['src'], write: ['src'] } }, exec)
  const started = await createNodeWorkStartTool(m2).execute({ id }, exec)
  worktrees.set(id, started.worktree)
  await writeFile(`${started.worktree}/src/index.js`, `export const bundle = ${JSON.stringify(id)}\n`)
  await createNodeWorkCommitTool(m2).execute({ id, message: 'feat: bundle fixture' }, exec)
  const verified = await createNodeVerifyTool(v4).execute({ id, command: ['node', '-e', 'process.exit(0)'], quality }, exec)
  assert.equal(verified.ok, true)
}

test('G7 honors tagPattern, creates a local bundle and requires a rollback plan', async () => {
  await makeVerified('bundle.node')
  const result = await createNodeReleaseTool(a1).execute({ id: 'bundle.node', version: '0.1.2-alpha.0' }, exec)
  assert.equal(result.ok, true)
  assert.equal(result.tag, 'custom/0.1.2-alpha.0')
  assert.equal(result.tagRef, 'refs/tags/custom/0.1.2-alpha.0')
  assert.equal(result.bundlePath, '.dsh/releases/0.1.2-alpha.0.bundle')
  assert.match(result.bundleHash, /^sha256:[0-9a-f]{64}$/)
  assert.equal(result.rollbackPlan, 'docs/release/rollback.md')
  await access(`${repo.root}/${result.bundlePath}`)
  const verify = git(repo.root, ['bundle', 'verify', result.bundlePath])
  assert.match(verify, /records a complete history/)
  const evidence = JSON.parse(git(repo.root, ['show', 'refs/dsh/evidence/bundle.node/1/G7:evidence.json']))
  assert.equal(evidence.outputs.bundlePath, result.bundlePath)
  assert.equal(evidence.outputs.bundleHash, result.bundleHash)
  assert.equal(evidence.inputs.rollbackPlan, 'docs/release/rollback.md')
})

test('rollback.required without a plan blocks G7 before any tag', async () => {
  const other = await makeRepo()
  try {
    await writeFile(`${other.root}/gaf.release.yaml`, 'schema: gaf.release/0.1\nenabled: true\nstage: beta\nrollback:\n  required: true\n  plan: docs/release/missing.md\n')
    const otherExec = execFor(other.root)
    await createNodeCreateTool(a1).execute({ id: 'no.rollback', spec, scope: { read: ['src'], write: ['src'] } }, otherExec)
    const started = await createNodeWorkStartTool(m2).execute({ id: 'no.rollback' }, otherExec)
    await writeFile(`${started.worktree}/src/index.js`, 'export const x = 1\n')
    await createNodeWorkCommitTool(m2).execute({ id: 'no.rollback', message: 'feat: fixture' }, otherExec)
    await createNodeVerifyTool(v4).execute({ id: 'no.rollback', command: ['node', '-e', 'process.exit(0)'], quality }, otherExec)
    await assert.rejects(
      () => createNodeReleaseTool(a1).execute({ id: 'no.rollback', version: '0.1.2-alpha.0' }, otherExec),
      (error) => error.code === 'GATE_FAILED' && /rollback plan/.test(error.message),
    )
    assert.equal(git(other.root, ['tag', '--list']), '')
  } finally {
    await other.dispose()
  }
})
