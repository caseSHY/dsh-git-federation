/**
 * `node.work.commit` — publish the node worktree HEAD to its work ref.
 *
 * The hook-based design commits on `turn/end`; until those hooks land, this
 * explicit tool is the only supported way to advance a work ref. It stages and
 * commits inside the node worktree, then advances `refs/dsh/work/<id>/<gen>` by
 * CAS in the same transaction that updates the node state.
 *
 * @module @local/dsh-git-federation/src/tools/node-work-commit
 */

import { fail } from '../errors.js'
import { assertNodeId } from '../model.js'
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
import { commitNodeStateAndRefs, loadNode, repoContext } from './gaf-common.js'

const DESCRIPTION = [
  'Publish the node worktree: stage all changes, commit with GAF trailers, and advance the node work ref by CAS.',
  'Run this inside the node preset after implementing the frozen spec. It refuses outside a registered node worktree and never touches the main working tree.',
  'When the pre-commit hook rejects the commit, the hook output is returned unchanged; no ref advances.',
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
      const oldWorkOid = await git.commitOid(state.node.workRef)
      if (oldWorkOid === null) fail('SPEC_MISMATCH', `work ref is missing: ${state.node.workRef}`)

      const env = {
        GIT_AUTHOR_NAME: 'GAF Node',
        GIT_AUTHOR_EMAIL: 'gaf-node@local',
        GIT_COMMITTER_NAME: 'GAF Node',
        GIT_COMMITTER_EMAIL: 'gaf-node@local',
      }
      await git.runIn(worktreePath, ['add', '-A'], { timeoutMs: 30_000, env })
      const diff = await git.runIn(worktreePath, ['diff', '--cached', '--quiet'], { allowFailure: true, env })
      if (diff.exitCode === 0) fail('GATE_FAILED', 'nothing to publish: the worktree has no staged changes')
      const body = withTrailers(message, {
        'Node-Id': id,
        Generation: String(state.node.generation),
        'Work-Unit': 'implementation',
        'Spec-Hash': state.node.specHash,
      })
      const commitResult = await git.runIn(worktreePath, ['commit', '-F', '-'], {
        input: `${body}\n`,
        timeoutMs: config.timeoutMs,
        env,
      })
      const commit = (await git.runIn(worktreePath, ['rev-parse', 'HEAD'], { env })).stdout.trim()
      const tree = await git.treeOid(commit)
      const node = {
        ...state.node,
        workTreeHash: tree,
        updatedAt: new Date().toISOString(),
      }
      await commitNodeStateAndRefs(git, {
        oldState: state,
        node,
        scope: state.scope,
        evidenceIndex: state.evidenceIndex,
        updates: [{ ref: state.node.workRef, newOid: commit, oldOid: oldWorkOid, create: false }],
      })
      return {
        ok: true,
        id,
        generation: state.node.generation,
        commit,
        workRef: state.node.workRef,
        workTreeHash: tree,
        worktree: worktreePath,
      }
    },
  }
}

/**
 * Append GAF trailers when the message does not already carry them.
 * @param {string} message
 * @param {Record<string, string>} trailers
 * @returns {string}
 */
function withTrailers(message, trailers) {
  const text = message.trimEnd()
  const lines = []
  for (const [key, value] of Object.entries(trailers)) {
    if (!text.split('\n').some(line => line.startsWith(`${key}:`))) lines.push(`${key}: ${value}`)
  }
  return lines.length === 0 ? text : `${text}\n\n${lines.join('\n')}`
}
