/**
 * `node_verify_clean` — remove a kept verifier checkout after a failed G6.
 *
 * A failed verification keeps `.dsh/verify/<id>/<generation>` for diagnosis so
 * the next `node_verify` cannot recreate it. This V4 tool is the supported
 * cleanup path; the generic shell guard intentionally blocks direct removal.
 *
 * @module @local/dsh-git-federation/src/tools/node-verify-clean
 */

import fs from 'node:fs/promises'
import { fail } from '../errors.js'
import { assertGeneration, assertNodeId } from '../model.js'
import { findWorktree, removeVerifyWorktree, resolveWorktreePath } from '../worktree.js'
import {
  booleanSchema,
  checkArgs,
  integerSchema,
  objectSchema,
  requireString,
  stringSchema,
  textContent,
} from './common.js'
import { loadNode, repoContext } from './gaf-common.js'

const DESCRIPTION = [
  'Remove a kept `.dsh/verify/<id>/<generation>` checkout after a failed or blocked G6.',
  'V4 only. Clean removal is the default; force=true removes a dirty verifier checkout. It never removes the node worktree or refs. Use it before re-running node_verify; failed verification is retained intentionally for diagnosis until this explicit cleanup.',
].join(' ')

const PARAMETERS = objectSchema({
  id: stringSchema('Node id.', { maxLength: 200 }),
  generation: integerSchema('Optional generation guard; defaults to the live generation.', { minimum: 1 }),
  force: booleanSchema('Remove even when the verifier checkout has uncommitted changes.'),
}, ['id'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when no verifier checkout remains.'),
  id: stringSchema('Node id.'),
  generation: integerSchema('Generation.'),
  verifyPath: stringSchema('Verifier checkout path.'),
  removed: booleanSchema('True when a registered checkout was removed.'),
}, ['ok', 'id', 'generation', 'verifyPath', 'removed'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createNodeVerifyCleanTool(config) {
  return {
    name: 'node_verify_clean',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(value.removed
          ? `Removed verifier checkout ${value.verifyPath}`
          : `No verifier checkout at ${value.verifyPath}`)
      },
    },
    timeoutMs: 30_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (config.role !== 'V4') fail('SCOPE_DENIED', 'node_verify_clean requires the V4 verifier preset')
      const input = checkArgs(args, { required: ['id'], optional: ['generation', 'force'] })
      const id = assertNodeId(requireString(input, 'id', { max: 200 }))
      const { root, git } = await repoContext(config, exec)
      const state = await loadNode(git, id, config.refsNamespace)
      const generation = input.generation === undefined ? state.node.generation : assertGeneration(input.generation)
      if (generation !== state.node.generation) {
        fail('SPEC_MISMATCH', `requested generation ${generation} is not the live generation ${state.node.generation}`)
      }
      const verifyPath = resolveWorktreePath(root, config.verifyRoot, id, generation)
      const exists = await fs.stat(verifyPath).then(() => true).catch(() => false)
      if (!exists) return { ok: true, id, generation, verifyPath, removed: false }
      const entry = await findWorktree(git, root, verifyPath)
      if (entry === null) {
        fail('SCOPE_DENIED', `verify path exists but is not a registered Git worktree: ${verifyPath}`)
      }
      const result = await removeVerifyWorktree(git, root, verifyPath, { force: input.force === true })
      if (!result.removed) {
        fail('GATE_FAILED', `could not remove verifier checkout: ${result.reason ?? 'cleanup failed'}; retry with force=true after inspecting it`)
      }
      return { ok: true, id, generation, verifyPath, removed: true }
    },
  }
}
