import assert from 'node:assert/strict'
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { normalizeConfig } from '../../src/config.js'
import { FactsClient } from '../../src/facts.js'
import { createFactsCheckTool } from '../../src/tools/facts-check.js'

const CONSISTENT = {
  schema: 1,
  tool: 'facts',
  version: '0.0.11.a',
  command: 'check',
  ok: true,
  summary: { ok: 2, drift: 0, blocked: 0 },
  slots: [
    { id: 'package.json#version', state: 'ok' },
    { id: 'README.md#inline', state: 'ok' },
  ],
}

let root
let fake
let tool
const exec = { signal: undefined, agent: { session: { header: { cwd: undefined } } } }

before(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'gaf-facts-tool-'))
  fake = path.join(root, 'facts')
  await writeFile(fake, `#!/usr/bin/env node
console.log(JSON.stringify(${JSON.stringify(CONSISTENT)}))
process.exit(0)
`)
  await chmod(fake, 0o755)
  const config = normalizeConfig({ factsPath: fake })
  tool = createFactsCheckTool(config, new FactsClient(config))
  exec.agent.session.header.cwd = root
})

after(async () => {
  await rm(root, { recursive: true, force: true })
})

test('a consistent check is a normal evidence result', async () => {
  const result = await tool.execute({}, exec)
  assert.equal(result.state, 'consistent')
  assert.equal(result.ok, true)
  assert.equal(result.exitCode, 0)
  assert.deepEqual(result.summary, { ok: 2, drift: 0, blocked: 0 })
  assert.equal(result.slots.length, 2)
})

test('a path escaping the repository is rejected', async () => {
  await assert.rejects(
    () => tool.execute({ paths: ['../outside'] }, exec),
    (error) => error.code === 'INVALID_PATH',
  )
  await assert.rejects(
    () => tool.execute({ cwd: '../outside' }, exec),
    (error) => error.code === 'INVALID_PATH',
  )
})

test('unknown arguments are rejected', async () => {
  await assert.rejects(
    () => tool.execute({ nope: true }, exec),
    (error) => error.code === 'INVALID_ARGUMENT',
  )
})

test('a missing factcli returns unavailable, not a crash', async () => {
  const config = normalizeConfig({ factsPath: path.join(root, 'missing') })
  const missing = createFactsCheckTool(config, new FactsClient(config))
  const result = await missing.execute({}, exec)
  assert.equal(result.state, 'unavailable')
  assert.equal(result.ok, false)
  assert.equal(result.exitCode, -1)
  assert.equal(result.error.code, 'FACTCLI_MISSING')
})
