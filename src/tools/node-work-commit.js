/**
 * `node.work.commit` — explicit publication of the node worktree HEAD.
 *
 * `turn/end` auto-commit is the normal path; this tool remains available for a
 * deliberate mid-turn checkpoint. Both routes share `publishWorktree`.
 *
 * @module @local/dsh-git-federation/src/tools/node-work-commit
 */

import { fail } from '../errors.js'
import { assertNodeId } from '../model.js'
import { publishWorktree } from '../publish.js'
import { findWorktree, resolveWorktreePath } from '../worktree.js'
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
  'Publish the node worktree: stage all changes, commit with GAF trailers, and advance the node work ref by CAS.',
  'Run this inside the node preset after implementing the frozen spec. It refuses outside a registered node worktree and never touches the main working tree.',
  '`turn/end` also auto-publishes when configured; this tool is for an explicit checkpoint. When the pre-commit hook rejects the commit, no ref advances.',
].join(' ')

const PARAMETERS = objectSchema({
  id: stringSchema('Node id.', { maxLength: 200 }),
  message: stringSchema('Work commit subject/body. GAF trailers are appended when absent.', { maxLength: 20_000 }),
}, ['id', 'message'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when the work ref advanced.'),
  id: stringSchema('Node id.'),
  generation: integerSchema('Generation.'),
  commit: stringSchema('New work commit OID.'),
  workRef: stringSchema('Work ref.'),
  workTreeHash: stringSchema('Tree hash of the new work commit.'),
  worktree: stringSchema('Worktree path.'),
}, ['ok', 'id', 'generation', 'commit', 'workRef', 'workTreeHash', 'worktree'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createNodeWorkCommitTool(config) {
  return {
    name: 'node.work.commit',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`Published ${value.id}@${value.generation} → ${value.commit.slice(0, 12)} (${value.workRef})`)
      },
    },
    timeoutMs: config.timeoutMs + 60_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (config.role !== 'M2') fail('SCOPE_DENIED', 'node.work.commit requires the M2 node preset')
      const input = checkArgs(args, { required: ['id', 'message'] })
      const id = assertNodeId(requireString(input, 'id', { max: 200 }))
      const message = requireString(input, 'message', { max: 20_000 })
      const { root, git } = await repoContext(config, exec)
      const state = await loadNode(git, id, config.refsNamespace)
      if (state.node.phase !== 'working') {
        fail('GATE_FAILED', `node ${id} is ${state.node.phase}; commit requires working`, { phase: state.node.phase })
      }
      const worktreePath = resolveWorktreePath(root, config.worktreeRoot, id, state.node.generation)
      if (await findWorktree(git, root, worktreePath) === null) {
        fail('GATE_FAILED', `node ${id} has no registered worktree; run node.work.start first`)
      }
      const published = await publishWorktree({
        config,
        git,
        state,
        worktreePath,
        message,
        sessionId: String(exec.agent?.id ?? ''),
      })
      if (!published.ok) fail('GATE_FAILED', 'nothing to publish: the worktree has no staged changes')
      return {
        ok: true,
        id,
        generation: state.node.generation,
        commit: published.commit,
        workRef: published.workRef,
        workTreeHash: published.tree,
        worktree: worktreePath,
      }
    },
  }
}
