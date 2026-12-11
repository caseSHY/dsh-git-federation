/**
 * Publish a node worktree to its work ref.
 *
 * Shared by the explicit `node_work_commit` tool and the `turn/end` hook. The
 * worktree is the only place implementation files are staged; the ref advance
 * and the node state commit are one CAS transaction.
 *
 * @module @local/dsh-git-federation/src/publish
 */

import { GafError, fail } from './errors.js'
import { commitNodeStateAndRefs, loadNode } from './tools/gaf-common.js'

/**
 * Stage and commit the worktree, then advance the node work ref.
 * @param {{
 *   config: ReturnType<typeof import('./config.js').normalizeConfig>;
 *   git: import('./git.js').GitStore;
 *   state: Awaited<ReturnType<typeof loadNode>>;
 *   worktreePath: string;
 *   message: string;
 *   sessionId?: string;
 * }} input
 * @returns {Promise<{ ok: true; commit: string; tree: string; workRef: string } | { ok: false; reason: 'clean' }>}
 */
export async function publishWorktree(input) {
  const { config, git, state, worktreePath, message } = input
  if (state.node.phase !== 'working') {
    fail('GATE_FAILED', `node ${state.node.id} is ${state.node.phase}; publish requires working`, { phase: state.node.phase })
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
  if (diff.exitCode === 0) return { ok: false, reason: 'clean' }
  const body = withTrailers(message, {
    'Node-Id': state.node.id,
    Generation: String(state.node.generation),
    'Work-Unit': 'implementation',
    'Spec-Hash': state.node.specHash,
    ...(input.sessionId === undefined ? {} : { Session: input.sessionId }),
  })
  await git.runIn(worktreePath, ['commit', '-F', '-'], {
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
  return { ok: true, commit, tree, workRef: state.node.workRef }
}

/**
 * Append GAF trailers when the message does not already carry them.
 * @param {string} message
 * @param {Record<string, string>} trailers
 * @returns {string}
 */
export function withTrailers(message, trailers) {
  const text = message.trimEnd()
  const lines = []
  for (const [key, value] of Object.entries(trailers)) {
    if (!text.split('\n').some(line => line.startsWith(`${key}:`))) lines.push(`${key}: ${value}`)
  }
  return lines.length === 0 ? text : `${text}\n\n${lines.join('\n')}`
}

/**
 * @param {unknown} error
 * @returns {string}
 */
export function describePublishError(error) {
  if (error instanceof GafError) return `${error.code}: ${error.message}`
  return error instanceof Error ? error.message : String(error)
}
