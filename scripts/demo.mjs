#!/usr/bin/env node
/**
 * One-command GAF demo: create a two-level node, G4 coverage, worktree,
 * independent G6 verification, parent integration and a beta G7 local tag.
 *
 * It uses a disposable repository in the OS temp directory and real Git; no
 * DSH session or network is required. The repository is kept for inspection and
 * its path is printed.
 */
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { normalizeConfig } from '../src/config.js'
import { createNodeCreateTool } from '../src/tools/node-create.js'
import { createNodeDecomposeTool } from '../src/tools/node-decompose.js'
import { createNodeIntegrateTool } from '../src/tools/node-integrate.js'
import { createNodeReleaseTool } from '../src/tools/node-release.js'
import { createNodeVerifyTool } from '../src/tools/node-verify.js'
import { createNodeWorkCommitTool } from '../src/tools/node-work-commit.js'
import { createNodeWorkStartTool } from '../src/tools/node-work-start.js'

const quality = { readability: 'pass', duplication: 'pass', naming: 'pass' }
const execFor = root => ({ signal: undefined, agent: { session: { header: { cwd: root } } } })
const config = (role) => normalizeConfig({ role, factsPath: 'facts', timeoutMs: 30_000 })

const root = await realpath(await mkdtemp(path.join(tmpdir(), 'gaf-demo-')))
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim()
git('init', '-b', 'main')
git('config', 'user.name', 'GAF Demo')
git('config', 'user.email', 'gaf-demo@local')
await mkdir(path.join(root, 'src'))
await writeFile(path.join(root, 'README.md'), '# GAF demo\n')
await writeFile(path.join(root, 'src', 'index.js'), 'export const placeholder = true\n')
await writeFile(path.join(root, 'gaf.release.yaml'), 'schema: gaf.release/0.1\nenabled: true\nstage: beta\n')
git('add', '-A')
git('commit', '-m', 'base')

const a1 = config('A1')
const m2 = config('M2')
const v4 = config('V4')
const exec = execFor(root)
const parentSpec = '# demo\n\n## Public\n\n- `hello()` returns a greeting.\n\n## Internal\n\n- no I/O.\n'
const childSpec = '# demo.entry\n\n## Public\n\n- `hello()` returns "hello".\n\n## Internal\n\n- pure function.\n'

console.log(`GAF demo repository: ${root}`)
await createNodeCreateTool(a1).execute({
  id: 'demo', spec: parentSpec, scope: { read: ['src'], write: ['src'] },
}, exec)
await createNodeCreateTool(a1).execute({
  id: 'demo.entry', parent: 'demo', spec: childSpec, scope: { read: ['src'], write: ['src'] },
}, exec)
await createNodeDecomposeTool(a1).execute({
  id: 'demo',
  coverage: {
    schema: 'gaf.coverage/0.1', parent: 'demo', children: ['demo.entry'],
    inputs: [{ id: 'hello-call', coveredBy: 'demo.entry' }],
    outputs: [{ id: 'greeting', coveredBy: 'demo.entry' }],
    errors: [], invariants: [], nonFunctional: [],
    orchestration: ['parent-assembly'], undeclaredState: [],
  },
}, exec)
const parentWorktree = await createNodeWorkStartTool(m2).execute({ id: 'demo' }, exec)
const childWorktree = await createNodeWorkStartTool(m2).execute({ id: 'demo.entry' }, exec)
await writeFile(`${childWorktree.worktree}/src/index.js`, 'export function hello() { return "hello" }\n')
await createNodeWorkCommitTool(m2).execute({ id: 'demo.entry', message: 'feat: demo hello' }, exec)
await createNodeVerifyTool(v4).execute({
  id: 'demo.entry', command: ['node', '-e', "import('./src/index.js').then(m => { if (m.hello() !== 'hello') process.exit(1) })"], quality,
}, exec)
const integrated = await createNodeIntegrateTool(a1).execute({ parent: 'demo', child: 'demo.entry' }, exec)
if (!integrated.ok) throw new Error(`integration conflict: ${integrated.conflicts.join(', ')}`)
await createNodeVerifyTool(v4).execute({
  id: 'demo', command: ['node', '-e', "import('./src/index.js').then(m => { if (m.hello() !== 'hello') process.exit(1) })"], quality,
}, exec)
const released = await createNodeReleaseTool(a1).execute({
  id: 'demo', version: '0.1.0-alpha.0', notes: 'GAF demo release.',
}, exec)

const node = JSON.parse(git('show', 'refs/dsh/nodes/demo:node.json'))
console.log(JSON.stringify({
  root,
  parentWorktree: parentWorktree.worktree,
  childWorktree: childWorktree.worktree,
  integrated: integrated.commit,
  tag: released.tag,
  tagRef: released.tagRef,
  phase: node.phase,
  gates: Object.keys(node.gates),
  refs: git('for-each-ref', '--format=%(refname)', 'refs/dsh').split('\n').filter(Boolean),
}, null, 2))
