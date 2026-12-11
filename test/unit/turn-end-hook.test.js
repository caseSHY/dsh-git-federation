import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { createTurnEndHook } from '../../src/hooks/turn-end.js'
import { createNodeCreateTool } from '../../src/tools/node-create.js'
import { createNodeWorkStartTool } from '../../src/tools/node-work-start.js'
import { configFor, execFor, git, makeRepo } from '../helpers/repo.js'

const a1 = configFor('A1')
const m2 = configFor('M2')
const spec = '# hook node\n\n## Public\n\n- x\n\n## Internal\n\n- y\n'

let repo
let sessions
let exec
let worktree

before(async () => {
  repo = await makeRepo()
  sessions = new Map()
  exec = { ...execFor(repo.root), agent: { ...execFor(repo.root).agent, id: 'session-hook' } }
  await createNodeCreateTool(a1).execute({ id: 'hook.node', spec, scope: { read: ['src'], write: ['src'] } }, exec)
  const started = await createNodeWorkStartTool(m2, sessions).execute({ id: 'hook.node' }, exec)
  worktree = started.worktree
})

after(async () => { await repo.dispose() })

const event = (turn, reason) => ({ type: 'turn/end', data: { turn, reason } })
const session = () => ({ id: 'session-hook', header: { cwd: repo.root } })

test('a completed turn publishes staged worktree changes automatically', async () => {
  const before = git(repo.root, ['rev-parse', 'refs/dsh/work/hook.node/1'])
  await writeFile(`${worktree}/src/index.js`, 'export const auto = true\n')
  await createTurnEndHook(m2, sessions)(session(), event(1, { kind: 'completed' }))
  const after = git(repo.root, ['rev-parse', 'refs/dsh/work/hook.node/1'])
  assert.notEqual(after, before)
  assert.equal(sessions.get('session-hook').lastCommit, after)
  const state = JSON.parse(git(repo.root, ['show', 'refs/dsh/nodes/hook.node:node.json']))
  assert.equal(state.workRef, 'refs/dsh/work/hook.node/1')
  assert.equal(state.workTreeHash, git(repo.root, ['rev-parse', 'refs/dsh/work/hook.node/1^{tree}']))
})

test('a clean worktree is a no-op', async () => {
  const before = git(repo.root, ['rev-parse', 'refs/dsh/work/hook.node/1'])
  await createTurnEndHook(m2, sessions)(session(), event(2, { kind: 'completed' }))
  assert.equal(git(repo.root, ['rev-parse', 'refs/dsh/work/hook.node/1']), before)
})

test('a non-completed turn does not publish', async () => {
  const before = git(repo.root, ['rev-parse', 'refs/dsh/work/hook.node/1'])
  await writeFile(`${worktree}/src/index.js`, 'export const blocked = true\n')
  await createTurnEndHook(m2, sessions)(session(), event(3, { kind: 'blocked' }))
  assert.equal(git(repo.root, ['rev-parse', 'refs/dsh/work/hook.node/1']), before)
})

test('autoCommitOnTurnEnd:false disables the hook', async () => {
  const other = await makeRepo()
  try {
    const otherSessions = new Map()
    const otherExec = { ...execFor(other.root), agent: { ...execFor(other.root).agent, id: 'session-off' } }
    const off = configFor('M2')
    const disabled = { ...off, autoCommitOnTurnEnd: false }
    await createNodeCreateTool(a1).execute({ id: 'off.node', spec, scope: { read: ['src'], write: ['src'] } }, otherExec)
    const started = await createNodeWorkStartTool(disabled, otherSessions).execute({ id: 'off.node' }, otherExec)
    await writeFile(`${started.worktree}/src/index.js`, 'export const off = true\n')
    const before = git(other.root, ['rev-parse', 'refs/dsh/work/off.node/1'])
    await createTurnEndHook(disabled, otherSessions)({ id: 'session-off', header: { cwd: other.root } }, event(1, { kind: 'completed' }))
    assert.equal(git(other.root, ['rev-parse', 'refs/dsh/work/off.node/1']), before)
  } finally {
    await other.dispose()
  }
})
