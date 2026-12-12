import assert from 'node:assert/strict'
import { access, writeFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { createNodeCreateTool } from '../../src/tools/node-create.js'
import { createNodeVerifyTool } from '../../src/tools/node-verify.js'
import { createNodeVerifyCleanTool } from '../../src/tools/node-verify-clean.js'
import { createNodeWorkCommitTool } from '../../src/tools/node-work-commit.js'
import { createNodeWorkStartTool } from '../../src/tools/node-work-start.js'
import { configFor, execFor, makeRepo } from '../helpers/repo.js'

const a1 = configFor('A1')
const m2 = configFor('M2')
const v4 = configFor('V4')
const spec = '# verify-clean node\n\n## Public\n\n- x\n\n## Internal\n\n- y\n'
const quality = { readability: 'pass', duplication: 'pass', naming: 'pass' }
let repo
let exec

before(async () => {
  repo = await makeRepo()
  exec = execFor(repo.root)
  await createNodeCreateTool(a1).execute({ id: 'clean.node', spec, scope: { read: ['src'], write: ['src'] } }, exec)
  const started = await createNodeWorkStartTool(m2).execute({ id: 'clean.node' }, exec)
  await writeFile(`${started.worktree}/src/clean.js`, 'export const clean = true\n')
  await createNodeWorkCommitTool(m2).execute({ id: 'clean.node', message: 'feat: clean fixture' }, exec)
})

after(async () => { await repo.dispose() })

test('failed verification keeps the checkout and blocks the naive retry', async () => {
  const failed = await createNodeVerifyTool(v4).execute({
    id: 'clean.node',
    command: ['node', '-e', 'process.exit(1)'],
    quality,
  }, exec)
  assert.equal(failed.ok, false)
  assert.equal(failed.cleanup, 'kept')
  const verifyPath = `${repo.root}/.dsh/verify/clean.node/1`
  await access(verifyPath)
  await assert.rejects(
    () => createNodeVerifyTool(v4).execute({ id: 'clean.node', command: ['node', '-e', 'process.exit(0)'], quality }, exec),
    (error) => /verify worktree already exists/.test(error.message),
  )
  const cleaned = await createNodeVerifyCleanTool(v4).execute({ id: 'clean.node' }, exec)
  assert.equal(cleaned.ok, true)
  assert.equal(cleaned.removed, true)
  await assert.rejects(() => access(verifyPath), (error) => error.code === 'ENOENT')
})

test('cleanup can be forced after the verifier trial leaves a dirty checkout', async () => {
  const failed = await createNodeVerifyTool(v4).execute({
    id: 'clean.node',
    command: ['node', '-e', 'process.exit(1)'],
    quality,
  }, exec)
  assert.equal(failed.ok, false)
  const verifyPath = `${repo.root}/.dsh/verify/clean.node/1`
  await writeFile(`${verifyPath}/dirty-note.txt`, 'diagnostic\n')
  await assert.rejects(
    () => createNodeVerifyCleanTool(v4).execute({ id: 'clean.node' }, exec),
    (error) => error.code === 'GATE_FAILED',
  )
  const forced = await createNodeVerifyCleanTool(v4).execute({ id: 'clean.node', force: true }, exec)
  assert.equal(forced.removed, true)
  const passed = await createNodeVerifyTool(v4).execute({
    id: 'clean.node',
    command: ['node', '-e', 'process.exit(0)'],
    quality,
  }, exec)
  assert.equal(passed.ok, true)
})
