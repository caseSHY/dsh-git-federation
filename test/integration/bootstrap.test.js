import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { createGafBootstrapTool, extractMustHaves } from '../../src/tools/gaf-bootstrap.js'
import { configFor, execFor, makeRepo } from '../helpers/repo.js'

const a1 = configFor('A1')
let repo
let exec

before(async () => {
  repo = await makeRepo()
  exec = execFor(repo.root)
  await writeFile(`${repo.root}/WISH.md`, '# WISH\n\n- 记一笔收支\n- 查看月汇总\n\n## Later\n\n- 导出 CSV\n')
})

after(async () => { await repo.dispose() })

test('bootstrap creates reviewable scaffolding and a config snapshot from WISH only', async () => {
  const result = await createGafBootstrapTool(a1).execute({}, exec)
  assert.equal(result.ok, true)
  assert.equal(result.configRef, 'refs/dsh/config/1')
  assert.equal(result.mustHaves.length, 3)
  assert.equal(result.mustHaves.includes('记一笔收支'), true)
  assert.equal(result.created.includes('AGENTS.md'), true)
  assert.equal(result.created.includes('docs/REQ-001.md'), true)
  assert.equal(result.created.includes('specs/WISH-COVERAGE.md'), true)
  assert.equal(result.created.includes('gaf.config.yaml'), true)
  const req = await readFile(`${repo.root}/docs/REQ-001.md`, 'utf8')
  assert.match(req, /记一笔收支/)
  const coverage = await readFile(`${repo.root}/specs/WISH-COVERAGE.md`, 'utf8')
  assert.match(coverage, /fill before specified/)
})

test('bootstrap keeps existing files and reuses the config snapshot', async () => {
  const result = await createGafBootstrapTool(a1).execute({}, exec)
  assert.equal(result.ok, true)
  assert.equal(result.created.length, 0)
  assert.equal(result.configRef, 'refs/dsh/config/1')
  assert.equal(result.skipped.includes('docs/REQ-001.md'), true)
})

test('must-have extraction ignores headings and deduplicates bullets', () => {
  assert.deepEqual(extractMustHaves('# WISH\n\n- a\n- b\n- a\nplain text\n'), ['a', 'b'])
})
