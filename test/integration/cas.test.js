import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { GitStore } from '../../src/git.js'
import { readNodeState, writeStateCommit } from '../../src/state.js'
import { createNodeCreateTool } from '../../src/tools/node-create.js'
import { configFor, execFor, git, makeRepo } from '../helpers/repo.js'

const a1 = configFor('A1')
const spec = '# cas node\n\n## Public\n\n- x\n\n## Internal\n\n- y\n'
let repo
let exec
let config

before(async () => {
  repo = await makeRepo()
  exec = execFor(repo.root)
  config = configFor('A1')
  await createNodeCreateTool(a1).execute({ id: 'cas.node', spec, scope: { read: ['src'], write: ['src'] } }, exec)
})

after(async () => { await repo.dispose() })

test('two updates from the same old OID: exactly one wins, the other is CAS_CONFLICT', async () => {
  const gitStore = new GitStore(config, repo.root)
  const state = await readNodeState(gitStore, 'cas.node')
  const first = await writeStateCommit(gitStore, { ...state.node, updatedAt: new Date().toISOString() }, state.scope, state.evidenceIndex, {
    parents: [state.oid],
  })
  const second = await writeStateCommit(gitStore, { ...state.node, updatedAt: new Date().toISOString() }, state.scope, state.evidenceIndex, {
    parents: [state.oid],
  })
  await gitStore.updateRefs([{ ref: state.ref, newOid: first.commit, oldOid: state.oid, create: false }])
  await assert.rejects(
    () => gitStore.updateRefs([{ ref: state.ref, newOid: second.commit, oldOid: state.oid, create: false }]),
    (error) => error.code === 'CAS_CONFLICT',
  )
  assert.equal(git(repo.root, ['rev-parse', state.ref]), first.commit)
  assert.equal(git(repo.root, ['rev-parse', `${state.ref}:node.json`]).length > 0, true)
})
