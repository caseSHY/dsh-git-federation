import assert from 'node:assert/strict'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, test } from 'node:test'
import { normalizeConfig } from '../../src/config.js'
import { createGuardStats } from '../../src/guard.js'
import { createStatusTool } from '../../src/tools/status.js'
import { createToolStats } from '../../src/hooks/tools-post-execute.js'

let root
before(async () => { root = await mkdtemp(path.join(tmpdir(), 'gaf-status-')) })
after(async () => { await rm(root, { recursive: true, force: true }) })

test('status reports the role and resolved repository root', async () => {
  const tool = createStatusTool(normalizeConfig({ role: 'V4' }))
  const result = await tool.execute({}, { agent: { session: { header: { cwd: root } } } })
  assert.equal(result.schema, 'gaf_status/0.1')
  assert.equal(result.role, 'V4')
  assert.equal(result.preset, 'git-federation-verifier')
  assert.equal(result.root, await realpath(root))
  assert.equal(result.hasSessionCwd, true)
  assert.equal(result.guardDenials, 0)
  assert.equal(result.lastGuard, '')
  assert.equal(result.toolCalls, 0)
  assert.equal(result.toolErrors, 0)
  assert.equal(result.lastTool, '')
})

test('status exposes guard and tool counters', async () => {
  const stats = createGuardStats()
  stats.denials = 2
  stats.last = { tool: 'write', field: 'file_path', pattern: 'refs/dsh/**', matchedText: 'refs/dsh/', at: '2026-12-12T00:00:00.000Z' }
  const toolStats = createToolStats(); toolStats.calls = 3; toolStats.errors = 1; toolStats.last = { tool: 'node_status', ok: true, at: '2026-12-12T00:01:00.000Z' }
  const tool = createStatusTool(normalizeConfig({ role: 'A1' }), stats, toolStats)
  const result = await tool.execute({}, { agent: { session: { header: { cwd: root } } } })
  assert.equal(result.guardDenials, 2)
  assert.match(result.lastGuard, /write\/refs\/dsh\/\*\*/)
  assert.equal(result.toolCalls, 3)
  assert.equal(result.toolErrors, 1)
  assert.match(result.lastTool, /node_status/)
})

test('status degrades to an empty root when no session cwd exists', async () => {
  const tool = createStatusTool(normalizeConfig({ role: 'M2' }))
  const result = await tool.execute({}, { agent: { session: { header: {} } } })
  assert.equal(result.root, '')
  assert.equal(result.hasSessionCwd, false)
})
