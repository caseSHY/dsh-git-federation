import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizeConfig, ROLES, VERSION } from '../../src/config.js'

test('defaults are a lead preset rooted at the session cwd', () => {
  const config = normalizeConfig(undefined)
  assert.equal(config.role, 'A1')
  assert.equal(config.rolePreset, 'git-federation-lead')
  assert.equal(config.root, null)
  assert.equal(config.refsNamespace, 'refs/dsh')
  assert.equal(config.factsPath, 'facts')
  assert.equal(config.worktreeRoot, '.dsh/worktrees')
  assert.equal(VERSION, '0.1.1-alpha.0')
})

test('each role maps to its preset', () => {
  for (const role of Object.keys(ROLES)) {
    const config = normalizeConfig({ role })
    assert.equal(config.role, role)
    assert.equal(config.rolePreset, ROLES[role].preset)
  }
})

test('unknown role fails loudly', () => {
  assert.throws(() => normalizeConfig({ role: 'P0' }), /role must be one of/)
})

test('root must be null or absolute', () => {
  assert.throws(() => normalizeConfig({ root: '.' }), /root must be null .* absolute path/)
  const config = normalizeConfig({ root: '/tmp/repo' })
  assert.equal(config.root, '/tmp/repo')
})

test('worktree and verify roots must stay inside the repository', () => {
  assert.throws(() => normalizeConfig({ worktreeRoot: '../outside' }), /must not escape/)
  assert.throws(() => normalizeConfig({ verifyRoot: '.git/verify' }), /must not point into .git/)
})

test('refs namespace must stay under refs/dsh', () => {
  assert.throws(() => normalizeConfig({ refsNamespace: 'refs/heads/x' }), /must stay inside refs\/dsh/)
})

test('timeouts and slot caps are bounded', () => {
  assert.throws(() => normalizeConfig({ timeoutMs: 5 }), /between 1000 and 3600000/)
  assert.throws(() => normalizeConfig({ maxFactsSlots: 0 }), /between 1 and 1000/)
})
