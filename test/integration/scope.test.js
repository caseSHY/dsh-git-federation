import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { writeFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { createAgentCreatedHook } from '../../src/hooks/agent-created.js'
import { createNodeCreateTool } from '../../src/tools/node-create.js'
import { createNodeDispatchTool } from '../../src/tools/node-dispatch.js'
import { createNodeScopeTool } from '../../src/tools/node-scope.js'
import { createNodeWorkCommitTool } from '../../src/tools/node-work-commit.js'
import { createNodeWorkStartTool } from '../../src/tools/node-work-start.js'
import { configFor, execFor, git, makeRepo } from '../helpers/repo.js'

const a1 = configFor('A1')
const m2 = configFor('M2')
const v4 = configFor('V4')
const spec = '# scope node\n\n## Public\n\n- x\n\n## Internal\n\n- y\n'
let repo
let exec
let started

before(async () => {
  repo = await makeRepo()
  exec = execFor(repo.root)
  await createNodeCreateTool(a1).execute({ id: 'scope.node', spec, scope: { read: ['src'], write: ['src'] } }, exec)
  started = await createNodeWorkStartTool(a1).execute({ id: 'scope.node' }, exec)
})

after(async () => { await repo.dispose() })

function fakeAgent(id, cwd) {
  return {
    id,
    session: { header: { cwd } },
    messages: [],
    inject(message) { this.messages.push(message) },
  }
}

test('A1 writes a validated scope marker and Git ignores it', async () => {
  const result = await createNodeScopeTool(a1).execute({ id: 'scope.node' }, exec)
  assert.equal(result.ok, true)
  assert.equal(result.worktree, started.worktree)
  const marker = JSON.parse(await readFile(result.marker, 'utf8'))
  assert.equal(marker.node, 'scope.node')
  assert.equal(marker.generation, 1)
  assert.equal(marker.worktree, started.worktree)
  assert.equal(git(repo.root, ['status', '--porcelain']).includes('.dsh'), false)
  assert.equal(git(started.worktree, ['status', '--porcelain']).includes('.dsh'), false)
})

test('M2 agent creation requires and consumes the scope marker', async () => {
  await assert.rejects(
    () => createAgentCreatedHook(m2, new Map())({ agent: fakeAgent('no-scope', repo.root) }),
    /scope unavailable/,
  )
  const sessions = new Map()
  const agent = fakeAgent('sess-m2', started.worktree)
  await createAgentCreatedHook(m2, sessions)({ agent })
  assert.equal(sessions.get('sess-m2').id, 'scope.node')
  assert.equal(sessions.get('sess-m2').generation, 1)
  assert.equal(agent.messages.length, 1)
  assert.match(agent.messages[0].content[0].text, /GAF scope: node=scope\.node/)

  const verifier = fakeAgent('sess-v4', started.worktree)
  await createAgentCreatedHook(v4, new Map())({ agent: verifier })
  assert.equal(verifier.messages.length, 1)
  assert.match(verifier.messages[0].content[0].text, /verify independently/)
})

test('node_dispatch starts the M2/V4 preset with cwd and scope-ready activation', async () => {
  const calls = []
  const fake = {
    startActivation(spec) {
      calls.push(spec)
      return Promise.resolve({
        childId: 'child-session',
        name: 'child',
        result: Promise.resolve({ stopReason: 'completed', output: [{ type: 'text', text: 'child done' }] }),
        dispose: async () => {},
      })
    },
  }
  const tool = createNodeDispatchTool(a1, () => fake)
  const m2Result = await tool.execute({ id: 'scope.node', role: 'M2', prompt: 'Implement the fixture.' }, exec)
  assert.equal(m2Result.ok, true)
  assert.equal(m2Result.output, 'child done')
  assert.equal(calls[0].provider, 'spawn')
  assert.equal(calls[0].agentPreset, 'git-federation-node')
  assert.equal(calls[0].cwd, started.worktree)
  assert.match(calls[0].prompt[0].text, /M2 implementer/)
  const v4Result = await tool.execute({ id: 'scope.node', role: 'V4' }, exec)
  assert.equal(v4Result.ok, true)
  assert.equal(calls[1].agentPreset, 'git-federation-verifier')
  assert.match(calls[1].prompt[0].text, /independent verifier/)
})

test('a publish from an internal session does not commit the marker', async () => {
  await writeFile(`${started.worktree}/src/scope.js`, 'export const scoped = true\n')
  await createNodeWorkCommitTool(m2).execute({ id: 'scope.node', message: 'feat: scope fixture' }, exec)
  const head = git(repo.root, ['rev-parse', 'refs/dsh/work/scope.node/1'])
  const tree = git(repo.root, ['ls-tree', '-r', '--name-only', head])
  assert.equal(tree.includes('.dsh/scope.json'), false)
  assert.equal(tree.includes('src/scope.js'), true)
})
