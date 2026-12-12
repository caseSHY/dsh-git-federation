import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { after, before, test } from 'node:test'
import { createGafBootstrapTool, extractMustHaves, normalizeModules } from '../../src/tools/gaf-bootstrap.js'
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

test('bootstrap accepts an A1 module map and renders change protocol files', async () => {
  const result = await createGafBootstrapTool(a1).execute({
    overwrite: true,
    modules: [
      { id: 'ledger-core', responsibility: 'Orders, inventory and ledger invariants', public: 'createOrder(), settleOrder()', must_haves: ['记一笔收支'] },
      { id: 'ledger-ui', responsibility: 'Operator UI', public: 'routes and screens', depends_on: ['ledger-core'], must_haves: ['查看月汇总'] },
    ],
  }, exec)
  assert.equal(result.ok, true)
  const map = await readFile(`${repo.root}/specs/MODULE-MAP.md`, 'utf8')
  assert.match(map, /ledger-core/)
  assert.match(map, /ledger-ui/)
  assert.match(map, /ledger-core.*ledger-ui/s)
  const restatement = await readFile(`${repo.root}/docs/WISH-RESTATEMENT.md`, 'utf8')
  assert.match(restatement, /Assumptions to confirm/)
  const change = await readFile(`${repo.root}/docs/CHANGE-PROTOCOL.md`, 'utf8')
  assert.match(change, /generation, not a patch/)
})

test('bootstrap rejects malformed or duplicate module ids', async () => {
  await assert.rejects(
    () => createGafBootstrapTool(a1).execute({ modules: [{ id: 'Bad ID', responsibility: 'x' }] }, exec),
    (error) => error.code === 'INVALID_ARGUMENT',
  )
  await assert.rejects(
    () => createGafBootstrapTool(a1).execute({
      modules: [
        { id: 'same', responsibility: 'a' },
        { id: 'same', responsibility: 'b' },
      ],
    }, exec),
    (error) => error.code === 'INVALID_ARGUMENT',
  )
  assert.equal(normalizeModules([{ id: 'one', responsibility: 'r' }], []).length, 1)
})
