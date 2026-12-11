/**
 * `session/event` → `turn/end` auto-publish.
 *
 * The hook is deliberately harmless: it only acts for a Session that started a
 * node worktree in this preset, only on a completed turn, and only while the
 * same node generation is still `working`. A clean worktree is a no-op; a Git
 * failure is logged and never breaks the committed session append.
 *
 * @module @local/dsh-git-federation/src/hooks/turn-end
 */

import { GitStore } from '../git.js'
import { describePublishError, publishWorktree } from '../publish.js'
import { findWorktree } from '../worktree.js'
import { loadNode } from '../tools/gaf-common.js'

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 * @param {Map<string, { id: string; generation: number; worktree: string; root: string; lastCommit?: string }>} sessions
 * @returns {(session: { id: unknown; header?: { cwd?: string } }, event: { type: string; data?: any }) => Promise<void>}
 */
export function createTurnEndHook(config, sessions) {
  return async (session, event) => {
    if (config.autoCommitOnTurnEnd !== true) return
    if (event?.type !== 'turn/end') return
    if (event.data?.reason?.kind !== 'completed') return
    const sessionId = String(session.id)
    const binding = sessions.get(sessionId)
    if (binding === undefined) return
    try {
      const git = new GitStore(config, binding.root)
      const state = await loadNode(git, binding.id, config.refsNamespace)
      if (state.node.generation !== binding.generation) return
      if (state.node.phase !== 'working') return
      if (await findWorktree(git, binding.root, binding.worktree) === null) return
      const result = await publishWorktree({
        config,
        git,
        state,
        worktreePath: binding.worktree,
        message: `gaf: turn ${event.data.turn} checkpoint`,
        sessionId,
      })
      if (result.ok) binding.lastCommit = result.commit
    } catch (error) {
      // The session append is already committed; log and leave the refs as-is.
      console.error(`[gaf] turn/end auto-publish failed for ${binding.id}: ${describePublishError(error)}`)
    }
  }
}
