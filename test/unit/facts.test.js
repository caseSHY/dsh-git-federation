import assert from 'node:assert/strict'
import { chmod, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { normalizeConfig } from '../../src/config.js'
import { FactsClient } from '../../src/facts.js'
import { GafError } from '../../src/errors.js'

const DRIFT = {
  schema: 1,
  tool: 'facts',
  version: '0.0.11.a',
  command: 'check',
  ok: false,
  summary: { ok: 1, drift: 1, blocked: 0 },
  slots: [
    { id: 'package.json#version', state: 'ok' },
    { id: 'README.md#inline', state: 'drift', from: '1.0.0', to: '2.0.0' },
  ],
}

let root
let fake

before(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'gaf-facts-'))
  fake = path.join(root, 'facts')
  await writeFile(fake, `#!/usr/bin/env node
const args = process.argv.slice(2)
if (args[0] === 'describe') {
  console.log(JSON.stringify({ schema: 1, tool: 'facts', version: '0.0.11.a', commands: [] }))
  process.exit(0)
}
if (args.includes('--hook')) {
  console.log(JSON.stringify({ schema: 1, decision: 'block', code: 'drift', reason: '1 slot drifted', fix: 'facts sync' }))
  process.exit(1)
}
console.log(JSON.stringify(${JSON.stringify(DRIFT)}))
process.exit(1)
`)
  await chmod(fake, 0o755)
})

after(async () => {
  await rm(root, { recursive: true, force: true })
})

test('check parses drift and caps slots', async () => {
  const client = new FactsClient(normalizeConfig({ factsPath: fake, maxFactsSlots: 1 }))
  const result = await client.check({ cwd: root })
  assert.equal(result.exitCode, 1)
  assert.equal(result.ok, false)
  assert.deepEqual(result.summary, { ok: 1, drift: 1, blocked: 0 })
  assert.equal(result.slots.length, 1)
  assert.equal(result.truncated, true)
  assert.equal(result.toolVersion, '0.0.11.a')
})

test('hook returns the decision line', async () => {
  const client = new FactsClient(normalizeConfig({ factsPath: fake }))
  const result = await client.hook({ cwd: root })
  assert.equal(result.ok, false)
  assert.equal(result.exitCode, 1)
  assert.equal(result.decision.decision, 'block')
  assert.equal(result.decision.code, 'drift')
})

test('describe parses capabilities', async () => {
  const client = new FactsClient(normalizeConfig({ factsPath: fake }))
  const result = await client.describe({ cwd: root })
  assert.equal(result.tool, 'facts')
  assert.equal(result.version, '0.0.11.a')
})

test('a missing executable is a coded, actionable error', async () => {
  const client = new FactsClient(normalizeConfig({ factsPath: path.join(root, 'nope') }))
  await assert.rejects(
    () => client.check({ cwd: root }),
    (error) => error instanceof GafError && error.code === 'FACTCLI_MISSING',
  )
})
