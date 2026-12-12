import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { test } from 'node:test'
import { apply } from '../../index.js'

/**
 * Minimal Cordis-shaped context that records registrations.
 * @returns {{ ctx: any; tools: any[]; sections: any[]; dispose: () => void }}
 */
function makeCtx() {
  const tools = []
  const sections = []
  const guards = []
  const listeners = []
  const routes = []
  const disposers = []
  const ctx = {
    effect(callback) {
      const disposer = callback()
      if (typeof disposer === 'function') disposers.push(disposer)
      return disposer
    },
    get(name) {
      if (name === 'connection') return { requestRejection: () => undefined }
      if (name !== 'webServer') return undefined
      return {
        register(route) {
          routes.push(route)
          return () => {}
        },
      }
    },
    tools: {
      register(definition) {
        tools.push(definition)
        return () => {}
      },
      guard(guard) {
        guards.push(guard)
        return () => {}
      },
    },
    systemPrompt: {
      section(section) {
        sections.push(section)
        return () => {}
      },
    },
    on(event, listener) {
      listeners.push({ event, listener })
      return () => {}
    },
  }
  return { ctx, tools, sections, guards, listeners, routes, dispose: () => { for (const disposer of disposers.reverse()) disposer() } }
}

function namesFor(role) {
  const mock = makeCtx()
  apply(mock.ctx, { role })
  return {
    names: mock.tools.map(tool => tool.name).sort(),
    tools: mock.tools,
    sections: mock.sections,
    guards: mock.guards,
    listeners: mock.listeners,
    dispose: mock.dispose,
  }
}

test('A1 registers lead tools and no verifier tool', () => {
  const registered = namesFor('A1')
  assert.deepEqual(registered.names, [
    'ccr_approve', 'ccr_submit', 'commons_approve', 'commons_publish', 'facts_check', 'gaf_bootstrap', 'gaf_status', 'node_change_plan', 'node_create', 'node_decompose', 'node_dispatch', 'node_governance', 'node_integrate', 'node_new_generation', 'node_recover', 'node_release', 'node_scope', 'node_spec_freeze', 'node_status', 'node_work_start', 'wish_confirm',
  ])
  assert.equal(registered.sections.length, 1)
  assert.equal(registered.guards.length, 1)
  assert.equal(registered.listeners.some(item => item.event === 'session/event'), true)
  assert.equal(registered.listeners.some(item => item.event === 'agent/created'), true)
  assert.equal(registered.listeners.some(item => item.event === 'tools/post-execute'), true)
  assert.equal(registered.listeners.some(item => item.event === 'agent/disposed'), true)
  assert.match(registered.sections[0].text, /A1 lead architect/)
  registered.dispose()
})

test('M2 registers work tools but no verify tool', () => {
  const registered = namesFor('M2')
  assert.deepEqual(registered.names, [
    'ccr_submit', 'commons_publish', 'facts_check', 'gaf_status', 'node_change_plan', 'node_create', 'node_decompose', 'node_integrate', 'node_recover', 'node_status', 'node_work_commit', 'node_work_start',
  ])
  assert.equal(registered.names.includes('node_verify'), false)
  assert.match(registered.sections[0].text, /M2 implementation node/)
  registered.dispose()
})

test('V4 registers verify/read tools and no write tool', () => {
  const registered = namesFor('V4')
  assert.deepEqual(registered.names, ['facts_check', 'gaf_status', 'node_recover', 'node_status', 'node_verify', 'node_verify_clean'])
  assert.match(registered.sections[0].text, /V4 independent verifier/)
  registered.dispose()
})

test('every registered tool has the mandatory definition shape', () => {
  for (const role of ['A1', 'M2', 'V4']) {
    const registered = namesFor(role)
    for (const tool of registered.tools) {
      assert.equal(typeof tool.name, 'string')
      assert.equal(typeof tool.description, 'string')
      assert.equal(typeof tool.parameters, 'object')
      assert.equal(typeof tool.output.render, 'function')
      assert.equal(typeof tool.output.schema, 'object')
      assert.equal(typeof tool.execute, 'function')
    }
    registered.dispose()
  }
})


test('the GAF guard denies direct ref and worktree access but allows GAF tools', () => {
  const { guards } = namesFor('A1')
  const guard = guards[0]
  assert.equal(guard({ name: 'node_create', arguments: { id: 'x' } }), undefined)
  assert.equal(guard({ name: 'facts_check', arguments: { paths: ['refs/dsh/x'] } }), undefined)
  const ref = guard({ name: 'bash', arguments: { command: 'git update-ref refs/dsh/nodes/x HEAD' } })
  assert.equal(ref.info.code, 'SCOPE_DENIED')
  assert.match(ref.reason, /raw Git plumbing|update-ref/)
  assert.equal(guard({ name: 'bash', arguments: { command: 'git status' } }), undefined)
  assert.equal(guard({ name: 'bash', arguments: { command: 'git push --force origin main' } }).info.code, 'SCOPE_DENIED')
  assert.equal(guard({ name: 'write', arguments: { file_path: '.git/config', content: 'x' } }).info.code, 'SCOPE_DENIED')
})


test('plugin unload leaves refs/dsh state untouched', async () => {
  const { makeRepo } = await import('../helpers/repo.js')
  const { createNodeCreateTool } = await import('../../src/tools/node-create.js')
  const { configFor } = await import('../helpers/repo.js')
  const repo = await makeRepo()
  try {
    const exec = { signal: undefined, agent: { session: { header: { cwd: repo.root } } } }
    await createNodeCreateTool(configFor('A1')).execute({
      id: 'uninstall.node',
      spec: '# uninstall\n\n## Public\n\n- x\n\n## Internal\n\n- y\n',
      scope: { read: ['src'], write: ['src'] },
    }, exec)
    const before = execFileSync('git', ['-C', repo.root, 'for-each-ref', '--format=%(refname)', 'refs/dsh'], { encoding: 'utf8' }).trim()
    const mock = makeCtx()
    apply(mock.ctx, { role: 'A1' })
    mock.dispose()
    const after = execFileSync('git', ['-C', repo.root, 'for-each-ref', '--format=%(refname)', 'refs/dsh'], { encoding: 'utf8' }).trim()
    assert.equal(after, before)
  } finally {
    await repo.dispose()
  }
})

test('host mode registers only the read-only dashboard route', () => {
  const mock = makeCtx()
  apply(mock.ctx, { mode: 'host', root: '/tmp' })
  assert.equal(mock.tools.length, 0)
  assert.equal(mock.sections.length, 0)
  assert.equal(mock.listeners.length, 0)
  assert.deepEqual(mock.routes.map(route => route.path), ['/gaf/status'])
  assert.equal(mock.routes[0].kind, 'exact')
  mock.dispose()
})
