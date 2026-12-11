import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { createCommonsApproveTool } from '../../src/tools/commons-approve.js'
import { createCommonsPublishTool } from '../../src/tools/commons-publish.js'
import { configFor, execFor, git, makeRepo } from '../helpers/repo.js'

let repo
const a1 = configFor('A1')
const m2 = configFor('M2')
let m2Exec
let a1Exec
let a1Other

before(async () => {
  repo = await makeRepo()
  const base = execFor(repo.root)
  m2Exec = { ...base, agent: { ...base.agent, id: 'commons-m2' } }
  a1Exec = { ...base, agent: { ...base.agent, id: 'commons-a1' } }
  a1Other = { ...base, agent: { ...base.agent, id: 'commons-a1-other' } }
  await writeFile(`${repo.root}/shared.js`, 'export const shared = true\n')
})

after(async () => { await repo.dispose() })

test('publish creates a pending commons ref', async () => {
  const result = await createCommonsPublishTool(m2).execute({
    asset: 'money-kit.public',
    path: 'shared.js',
    description: 'Shared money helpers; public API only.',
    consumers: ['orders', 'reports', 'orders'],
  }, m2Exec)
  assert.equal(result.ok, true)
  assert.equal(result.assetRef, 'refs/dsh/commons/money-kit.public/1')
  assert.equal(result.status, 'pending')
  const record = JSON.parse(git(repo.root, ['show', 'refs/dsh/commons/money-kit.public/1:asset.json']))
  assert.equal(record.publisherSession, 'commons-m2')
  assert.deepEqual(record.consumers, ['orders', 'reports'])
  assert.equal(record.status, 'pending')
  assert.equal(git(repo.root, ['show', 'refs/dsh/commons/money-kit.public/1:content']), 'export const shared = true')
})

test('self-approval is rejected and a different A1 Session approves', async () => {
  await assert.rejects(
    () => createCommonsApproveTool(a1).execute({ asset: 'money-kit.public', generation: 1, decision: 'approved' }, m2Exec),
    (error) => error.code === 'SCOPE_DENIED' || error.code === 'INVALID_ARGUMENT',
  )
  const approved = await createCommonsApproveTool(a1).execute({
    asset: 'money-kit.public',
    generation: 1,
    decision: 'approved',
    note: 'Public surface is minimal.',
  }, a1Exec)
  assert.equal(approved.ok, true)
  assert.equal(approved.status, 'approved')
  const record = JSON.parse(git(repo.root, ['show', 'refs/dsh/commons/money-kit.public/1:asset.json']))
  assert.equal(record.status, 'approved')
  assert.equal(record.approverSession, 'commons-a1')
  assert.equal(git(repo.root, ['show', 'refs/dsh/commons/money-kit.public/1:content']), 'export const shared = true')
})

test('a second generation can be published; explicit generation duplicates fail', async () => {
  const result = await createCommonsPublishTool(m2).execute({
    asset: 'money-kit.public',
    path: 'shared.js',
    description: 'Second generation.',
  }, m2Exec)
  assert.equal(result.assetRef, 'refs/dsh/commons/money-kit.public/2')
  await assert.rejects(
    () => createCommonsPublishTool(m2).execute({
      asset: 'money-kit.public',
      path: 'shared.js',
      description: 'Duplicate.',
      generation: 1,
    }, m2Exec),
    (error) => error.code === 'NODE_EXISTS',
  )
})
