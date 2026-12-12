import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { createGafBootstrapTool } from '../../src/tools/gaf-bootstrap.js'
import { createNodeCreateTool } from '../../src/tools/node-create.js'
import { createWishConfirmTool } from '../../src/tools/wish-confirm.js'
import { configFor, execFor, makeRepo } from '../helpers/repo.js'

const a1 = configFor('A1')
let repo
let exec

before(async () => {
  repo = await makeRepo()
  exec = execFor(repo.root)
  await writeFile(`${repo.root}/WISH.md`, '# WISH\n\n- 记一笔收支\n- 查看月汇总\n')
  await createGafBootstrapTool(a1).execute({}, exec)
})

after(async () => { await repo.dispose() })

test('records human/P0 wish confirmation with hashes', async () => {
  const result = await createWishConfirmTool(a1).execute({
    confirmedBy: '店主',
    channel: 'human-chat',
    note: '确认必须做记账与月汇总。',
  }, exec)
  assert.equal(result.ok, true)
  const record = JSON.parse(await readFile(`${repo.root}/docs/wish-confirmation.json`, 'utf8'))
  assert.equal(record.schema, 'gaf.wish-confirmation/0.1')
  assert.equal(record.confirmedBy, '店主')
  assert.equal(record.channel, 'human-chat')
  assert.equal(record.wishHash, result.wishHash)
  assert.equal(record.restatementHash, result.restatementHash)
})

test('node_create enforces the wish confirmation record when a restatement exists', async () => {
  const other = await makeRepo()
  try {
    await writeFile(`${other.root}/WISH.md`, '# WISH\n\n- 做一件事\n')
    const otherExec = execFor(other.root)
    await createGafBootstrapTool(a1).execute({}, otherExec)
    await assert.rejects(
      () => createNodeCreateTool(a1).execute({ id: 'wish.gate', spec: '# w\n\n## Public\n\n- x\n\n## Internal\n\n- y\n', scope: { read: ['src'], write: ['src'] } }, otherExec),
      (error) => error.code === 'GATE_FAILED',
    )
    await createWishConfirmTool(a1).execute({ confirmedBy: '店主', channel: 'human-chat' }, otherExec)
    const created = await createNodeCreateTool(a1).execute({ id: 'wish.gate', spec: '# w\n\n## Public\n\n- x\n\n## Internal\n\n- y\n', scope: { read: ['src'], write: ['src'] } }, otherExec)
    assert.equal(created.ok, true)
  } finally {
    await other.dispose()
  }
})

test('A1 cannot self-confirm and missing restatement is rejected', async () => {
  await assert.rejects(
    () => createWishConfirmTool(a1).execute({ confirmedBy: 'A1', channel: 'human-chat' }, exec),
    (error) => error.code === 'SCOPE_DENIED',
  )
  const other = await makeRepo()
  try {
    await assert.rejects(
      () => createWishConfirmTool(a1).execute({ confirmedBy: '店主', channel: 'human-chat' }, execFor(other.root)),
      (error) => error.code === 'INVALID_ARGUMENT',
    )
  } finally {
    await other.dispose()
  }
})
