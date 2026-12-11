import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPostExecuteHook, createToolStats } from '../../src/hooks/tools-post-execute.js'

test('post-execute observes and returns the downstream decision unchanged', async () => {
  const stats = createToolStats()
  const hook = createPostExecuteHook(stats)
  const decision = { kind: 'accept', value: { ok: true } }
  const result = await hook({ name: 'node_status' }, { isError: false }, async () => decision)
  assert.equal(result, decision)
  assert.equal(stats.calls, 1)
  assert.equal(stats.byTool.node_status, 1)
  assert.equal(stats.errors, 0)
  assert.equal(stats.last.tool, 'node_status')
})

test('post-execute records a downstream failure and rethrows it unchanged', async () => {
  const stats = createToolStats()
  const hook = createPostExecuteHook(stats)
  const error = new Error('downstream failed')
  await assert.rejects(() => hook({ name: 'node_create' }, {}, async () => { throw error }), error)
  assert.equal(stats.calls, 1)
  assert.equal(stats.errors, 1)
  assert.equal(stats.last.ok, false)
})
