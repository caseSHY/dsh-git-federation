import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createGuard, createGuardStats, lexShell } from '../../src/guard.js'

const guard = createGuard()
const bash = command => guard({ name: 'bash', arguments: { command } })
const write = (filePath, content = '') => guard({ name: 'write', arguments: { file_path: filePath, content } })
const edit = (filePath, newString = '') => guard({ name: 'edit', arguments: { file_path: filePath, old_string: 'x', new_string: newString } })

test('write/edit scan the target path, never the document body', () => {
  assert.equal(write('docs/README.md', 'contract refs/dsh/specs/** MKTREE update-ref .git/ .dsh/worktrees/'), undefined)
  assert.equal(edit('docs/report.md', 'refs/dsh/ and MKTREE'), undefined)
  assert.equal(write('docs/refs/dsh.md', 'refs/dsh/'), undefined)
  assert.equal(write('.dsh/worktrees/x/file', 'x')?.info.field, 'file_path')
  assert.match(write('.dsh/worktrees/x/file', 'x').reason, /\.dsh worktrees/)
  assert.equal(edit('.git/config', 'y')?.info.pattern, '.git/')
  assert.equal(write('refs/dsh', 'x')?.info.pattern, 'refs/dsh/**')
})

test('quoted shell data is not a command', () => {
  assert.equal(bash(`printf 'node_modules/\\n.dsh/worktrees/\\n.dsh/verify/\\n.git/\\n' > .gitignore`), undefined)
  assert.equal(bash(`echo 'refs/dsh/specs/** MKTREE update-ref' > notes.txt`), undefined)
  assert.equal(bash(`python3 -c "print(open('log').read().find('refs/dsh/'))"`), undefined)
  assert.equal(bash(`grep 'refs/dsh/' log.txt`), undefined)
})

test('real raw plumbing, worktree mutation and protected redirects are denied', () => {
  const raw = bash('git update-ref refs/dsh/nodes/x abc')
  assert.equal(raw?.info.pattern, 'raw Git plumbing')
  assert.match(raw.reason, /update-ref/)
  assert.equal(bash('git update-ref "refs/dsh/nodes/x" abc')?.info.pattern, 'raw Git plumbing')
  assert.equal(bash("bash -c 'git update-ref refs/dsh/nodes/x abc'")?.info.pattern, 'raw Git plumbing')
  assert.equal(bash('git commit-tree abc -m x')?.info.pattern, 'raw Git plumbing')
  assert.equal(bash('git mktree')?.info.pattern, 'raw Git plumbing')
  assert.equal(bash('git hash-object -w --stdin')?.info.pattern, 'raw Git plumbing')
  assert.equal(bash('git -C /repo worktree add /tmp/x HEAD')?.info.pattern, 'raw Git plumbing')
  assert.equal(bash('git -C /repo update-ref refs/dsh/nodes/x abc')?.info.pattern, 'raw Git plumbing')
  assert.equal(bash(`printf 'x' > refs/dsh/x`)?.info.pattern, 'refs/dsh/**')
  assert.equal(bash(`printf 'x' > .dsh/verify/x`)?.info.pattern, '.dsh verify checkouts')
  assert.equal(bash('rm .dsh/worktrees/x')?.info.pattern, '.dsh worktrees')
  assert.equal(bash('rm .git/config')?.info.pattern, '.git/')
  assert.equal(bash('find .git -delete')?.info.pattern, '.git/')
  assert.equal(bash('perl -i -pe s/x/y/ .git/config')?.info.pattern, '.git/')
})

test('force and bypass flags remain blocked outside quoted data', () => {
  assert.equal(bash('git push --force origin main')?.info.pattern, '--force')
  assert.equal(bash('git push --force-with-lease origin main')?.info.pattern, '--force-with-lease')
  assert.equal(bash('git commit --no-verify -m "refs/dsh/ mention"')?.info.pattern, '--no-verify')
  assert.equal(bash(`printf '--force' > notes.txt`), undefined)
})

test('read-only git access to protected refs is allowed', () => {
  assert.equal(bash('git log refs/dsh/nodes/x'), undefined)
  assert.equal(bash('git show refs/dsh/specs/x/1:spec.md'), undefined)
  assert.equal(bash('git status'), undefined)
  assert.equal(bash('git -C /repo worktree list'), undefined)
  assert.equal(bash('git notes list refs/dsh'), undefined)
  assert.equal(bash('git diff --output=refs/dsh/x')?.info.pattern, 'refs/dsh/**')
  assert.equal(bash('git archive -o refs/dsh/x HEAD')?.info.pattern, 'refs/dsh/**')
})

test('a commit message that mentions refs/dsh is data', () => {
  assert.equal(bash('git commit -m "docs: mention refs/dsh/ in a message"'), undefined)
  assert.equal(bash('git commit -m refs/dsh/x'), undefined) // unquoted, but -m value is data
  assert.equal(bash('git commit -m --force'), undefined)
  assert.equal(bash("eval 'git update-ref refs/dsh/nodes/x abc'")?.info.pattern, 'raw Git plumbing')
})

test('shell and interpreter code is inspected for writes', () => {
  assert.equal(bash(`python3 -c "open('refs/dsh/x','w').write('x')"`)?.info.pattern, 'refs/dsh/**')
  assert.equal(bash(`printf 'git update-ref refs/dsh/x' | sh`)?.info.pattern, 'raw Git plumbing')
  assert.equal(bash(`node -e "require('fs').writeFileSync('refs/dsh/x','x')"`)?.info.pattern, 'refs/dsh/**')
})

test('non-file tools are not scanned', () => {
  assert.equal(guard({ name: 'todo_write', arguments: { todos: [{ content: 'refs/dsh/specs/**', status: 'pending' }] } }), undefined)
  assert.equal(guard({ name: 'grep', arguments: { pattern: 'refs/dsh/', path: '.' } }), undefined)
})

test('denials carry structure, every match, and stats', () => {
  const stats = createGuardStats()
  const g = createGuard(stats)
  const denial = g({ name: 'bash', arguments: { command: 'rm refs/dsh/x; rm .git/config' } })
  assert.equal(denial.info.field, 'command argument')
  assert.equal(denial.info.pattern, 'refs/dsh/**')
  assert.equal(denial.info.matches.length, 2)
  assert.match(denial.reason, /\+1 more match/)
  assert.equal(denial.info.hint.includes('node_'), true)
  assert.equal(denial.info.offset >= 0, true)
  assert.equal(stats.denials, 1)
  assert.equal(stats.byTool.bash, 1)
  assert.equal(stats.byPattern['refs/dsh/**'], 1)
  assert.equal(stats.last.tool, 'bash')
})

test('lexShell keeps redirect targets separate from quoted data', () => {
  const segments = lexShell(`printf 'x .dsh/worktrees/' > .gitignore && git status`)
  assert.equal(segments.length, 2)
  assert.deepEqual(segments[0].map(token => [token.text, token.quoted, token.redirect]), [
    ['printf', false, null], ['x .dsh/worktrees/', true, null], ['.gitignore', false, 'out'],
  ])
  assert.equal(segments[1][0].text, 'git')
})
