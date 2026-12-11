/**
 * `node_recover` — read-only consistency check after a restart.
 *
 * State is already durable in `refs/dsh/**`; recovery means proving the refs
 * still agree with each other and telling the caller what is missing. This tool
 * never invents state and never writes.
 *
 * @module @local/dsh-git-federation/src/tools/node-recover
 */

import fs from 'node:fs/promises'
import { assertNodeId, hashFiles } from '../model.js'
import { readNodeState } from '../state.js'
import { findWorktree, resolveWorktreePath } from '../worktree.js'
import {
  arraySchema,
  booleanSchema,
  checkArgs,
  integerSchema,
  objectSchema,
  requireString,
  stringSchema,
  textContent,
} from './common.js'
import { repoContext } from './gaf-common.js'

const DESCRIPTION = [
  'Prove that a node can be recovered from refs after a restart: spec hash, work tree hash, gate refs and worktree presence.',
  'Read-only; it never writes refs and never recreates a worktree. Missing artifacts are returned as issues so a human/GAF tool can decide the next step.',
].join(' ')

const PARAMETERS = objectSchema({
  id: stringSchema('Node id.', { maxLength: 200 }),
}, ['id'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when all stored hashes and gate refs agree.'),
  id: stringSchema('Node id.'),
  generation: integerSchema('Generation.'),
  phase: stringSchema('Stored phase.'),
  specHashMatch: booleanSchema('Spec commit files re-hash to node.specHash.'),
  workTreeMatch: booleanSchema('Work ref tree matches node.workTreeHash.'),
  gates: arraySchema(stringSchema('Gate'), 'Recorded gates.'),
  missing: arraySchema(stringSchema('Missing artifact'), 'Missing/mismatched artifacts.'),
  worktree: stringSchema('present | missing | unregistered'),
}, ['ok', 'id', 'generation', 'phase', 'specHashMatch', 'workTreeMatch', 'gates', 'missing', 'worktree'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createNodeRecoverTool(config) {
  return {
    name: 'node_recover',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        if (value.ok) return textContent(`Recovered ${value.id}@${value.generation} (${value.phase}); worktree ${value.worktree}`)
        return textContent(`Recovery issues for ${value.id}@${value.generation}: ${value.missing.join(', ')}`)
      },
    },
    timeoutMs: 30_000,
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const input = checkArgs(args, { required: ['id'] })
      const id = assertNodeId(requireString(input, 'id', { max: 200 }))
      const { root, git } = await repoContext(config, exec)
      const state = await readNodeState(git, id, config.refsNamespace)
      const missing = []

      let specHashMatch = false
      const specOid = await git.commitOid(state.node.specRef)
      if (specOid === null) {
        missing.push(`missing spec ref: ${state.node.specRef}`)
      } else {
        const [spec, scope, coverage] = await Promise.all([
          git.readFile(specOid, 'spec.md'),
          git.readFile(specOid, 'scope.json'),
          git.readFile(specOid, 'coverage.json'),
        ])
        if (spec === null || scope === null || coverage === null) {
          missing.push(`spec tree is incomplete: ${state.node.specRef}`)
        } else {
          const hash = hashFiles([
            { path: 'spec.md', content: spec.toString('utf8') },
            { path: 'scope.json', content: scope.toString('utf8') },
            { path: 'coverage.json', content: coverage.toString('utf8') },
          ])
          specHashMatch = hash === state.node.specHash
          if (!specHashMatch) missing.push('specHash mismatch')
        }
      }

      let workTreeMatch = false
      const workOid = await git.commitOid(state.node.workRef)
      if (workOid === null) {
        missing.push(`missing work ref: ${state.node.workRef}`)
      } else {
        const tree = await git.treeOid(workOid)
        workTreeMatch = typeof state.node.workTreeHash !== 'string' || tree === state.node.workTreeHash
        if (!workTreeMatch) missing.push('workTreeHash mismatch')
      }

      for (const [gate, ref] of Object.entries(state.node.gates ?? {})) {
        if (await git.commitOid(ref) === null) missing.push(`missing ${gate} evidence: ${ref}`)
      }

      let worktree = 'missing'
      const path = resolveWorktreePath(root, config.worktreeRoot, id, state.node.generation)
      const entry = await findWorktree(git, root, path).catch(() => null)
      if (entry === null) worktree = 'unregistered'
      else {
        const stat = await fs.stat(path).catch(() => null)
        worktree = stat?.isDirectory() ? 'present' : 'missing'
      }
      const ok = specHashMatch && workTreeMatch && missing.length === 0
      return {
        ok,
        id,
        generation: state.node.generation,
        phase: state.node.phase,
        specHashMatch,
        workTreeMatch,
        gates: Object.keys(state.node.gates ?? {}),
        missing,
        worktree,
      }
    },
  }
}
