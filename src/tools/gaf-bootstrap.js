/**
 * `gaf_bootstrap` — turn a WISH-only repository into reviewable defaults.
 *
 * This is deliberately a template generator, not an LLM: it creates the
 * scaffolding an A1 would otherwise hand-write, records a config snapshot and
 * returns the paths. It never invents acceptance evidence; Wish Coverage rows
 * stay unaccepted until a human/A1 fills them.
 *
 * @module @local/dsh-git-federation/src/tools/gaf-bootstrap
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { ensureConfig } from '../config-store.js'
import { fail } from '../errors.js'
import {
  arraySchema,
  booleanSchema,
  checkArgs,
  objectSchema,
  optionalString,
  stringSchema,
  textContent,
} from './common.js'
import { repoContext } from './gaf-common.js'

const MAX_WISH = 40_000
const DESCRIPTION = [
  'Bootstrap a repository that only has a WISH: create AGENTS.md, gaf.config.yaml, gaf.release.yaml, docs/REQ-001.md, docs/ARCH.md and specs/WISH-COVERAGE.md, then write a refs/dsh/config snapshot.',
  'Existing files are kept unless overwrite=true. Wish Coverage acceptance cells are left blank on purpose; G4/Wish Coverage governance must fill and validate them before work.',
].join(' ')

const PARAMETERS = objectSchema({
  wish: stringSchema('Wish text. Omit to read WISH.md or docs/WISH.md.', { maxLength: MAX_WISH }),
  overwrite: booleanSchema('Overwrite generated files when they already exist.'),
}, [], 'No arguments; reads WISH.md by default.')

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when all writes completed.'),
  root: stringSchema('Repository root.'),
  configRef: stringSchema('Config snapshot ref.'),
  configHash: stringSchema('Config snapshot hash.'),
  created: arraySchema(stringSchema('Relative path'), 'Files created.'),
  skipped: arraySchema(stringSchema('Relative path'), 'Existing files kept.'),
  mustHaves: arraySchema(stringSchema('Must-have line'), 'Extracted must-have lines.'),
}, ['ok', 'root', 'configRef', 'configHash', 'created', 'skipped', 'mustHaves'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createGafBootstrapTool(config) {
  return {
    name: 'gaf_bootstrap',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`Bootstrapped ${value.root}: ${value.created.length} created, ${value.skipped.length} kept; config ${value.configRef}`)
      },
    },
    timeoutMs: config.timeoutMs + 30_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (config.role !== 'A1') fail('SCOPE_DENIED', 'gaf_bootstrap requires the A1 lead preset')
      const input = checkArgs(args, { optional: ['wish', 'overwrite'] })
      const { root, git } = await repoContext(config, exec)
      let wish = optionalString(input, 'wish', { max: MAX_WISH })
      if (wish === undefined) {
        for (const candidate of ['WISH.md', path.join('docs', 'WISH.md')]) {
          try {
            wish = await fs.readFile(path.join(root, candidate), 'utf8')
            break
          } catch { /* try next */ }
        }
      }
      if (wish === undefined || wish.trim() === '') {
        fail('INVALID_ARGUMENT', 'no wish supplied and no WISH.md/docs/WISH.md found')
      }
      const mustHaves = extractMustHaves(wish)
      const overwrite = input.overwrite === true
      const created = []
      const skipped = []
      const writeIfMissing = async (relative, content) => {
        const target = path.resolve(root, relative)
        if (!target.startsWith(`${path.resolve(root)}${path.sep}`)) fail('SCOPE_DENIED', `bootstrap path escapes repository: ${relative}`)
        let exists = false
        try { await fs.stat(target); exists = true } catch { /* absent */ }
        if (exists && !overwrite) {
          skipped.push(relative)
          return
        }
        await fs.mkdir(path.dirname(target), { recursive: true })
        await fs.writeFile(target, content.endsWith('\n') ? content : `${content}\n`)
        if (exists) skipped.push(`${relative} (overwritten)`)
        else created.push(relative)
      }

      await writeIfMissing('AGENTS.md', `# AGENTS.md\n\nThis repository uses GAF (Git-native Agent Federation).\n\n- State is only in \`refs/dsh/**\`; use GAF tools, not raw Git plumbing.\n- Autonomy inside, contracts outside. Any public/internal contract change opens a new generation.\n- Evidence before trust: a work ref plus reproducible G6 evidence.\n- A node works only inside its worktree and sparse scope.\n- Conflicts become CCRs; never silently widen scope.\n`)
      await writeIfMissing('WISH.md', wish)
      await writeIfMissing('docs/REQ-001.md', `# REQ-001 — Wish restatement\n\n> Source: WISH.md\n\n## Wish (verbatim)\n\n${wish.trim()}\n\n## Must-have candidates\n\n${mustHaves.length === 0 ? '- [ ] (no bullet headings found; add must-haves manually)' : mustHaves.map(line => `- [ ] ${line}`).join('\n')}\n\n## Acceptance\n\nEvery must-have needs at least one acceptance example before a spec can be \`specified\`.\n`)
      await writeIfMissing('docs/ARCH.md', `# Architecture\n\n## Context\n\nFill from REQ-001 and WISH.\n\n## Nodes\n\n| Node | Responsibility | Public contract |\n|---|---|---|\n| (root) | (assemble public behavior) | (one sentence) |\n\n## Invariants\n\n- State only in refs/dsh.\n- One worktree per node/generation.\n- G6 evidence is reproducible.\n`)
      await writeIfMissing('specs/WISH-COVERAGE.md', `# Wish Coverage\n\n| WISH must-have | REQ | Node spec | Acceptance example | Evidence |\n|---|---|---|---|---|\n${mustHaves.length === 0 ? '| (fill) | REQ-001 | (node) | (fill before specified) | G6 |' : mustHaves.map(line => `| ${line} | REQ-001 | (node) | (fill before specified) | G6 |`).join('\n')}\n`)
      await writeIfMissing('gaf.config.yaml', `schema: gaf.config/0.1\nconfigRevision: 1\nproject:\n  name: ${path.basename(root).replace(/[^A-Za-z0-9._-]/g, '-')}\n  root: .\n  defaultBranch: main\nbudgets:\n  maxDepth: 3\n  maxAgents: 4\n  maxTurns: 30\nrefs:\n  namespace: refs/dsh\n  worktreeRoot: .dsh/worktrees\n`)
      await writeIfMissing('gaf.release.yaml', 'schema: gaf.release/0.1\nenabled: false\nstage: trial\n')

      const snapshot = await ensureConfig(git, root)
      return {
        ok: true,
        root,
        configRef: snapshot.configRef,
        configHash: snapshot.configHash,
        created,
        skipped,
        mustHaves,
      }
    },
  }
}

/**
 * Extract simple must-have lines from Markdown headings and bullets.
 * @param {string} wish
 * @returns {string[]}
 */
export function extractMustHaves(wish) {
  const lines = []
  for (const raw of wish.split('\n')) {
    const line = raw.trim()
    if (line === '' || line.startsWith('#')) continue
    const bullet = /^[-*+]\s+(?:\[[ xX]\]\s*)?(.+)$/.exec(line)
    if (bullet !== null) {
      const text = bullet[1].trim()
      if (text !== '' && !/^\(/.test(text)) lines.push(text)
    }
  }
  return [...new Set(lines)].slice(0, 200)
}
