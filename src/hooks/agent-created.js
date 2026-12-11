/**
 * `agent/created` — internal-preset scope check and minimal context injection.
 *
 * M2/V4 cannot start without a valid worktree scope marker; A1 starts as
 * before. A marker is validated against refs, not trusted as text.
 *
 * @module @local/dsh-git-federation/src/hooks/agent-created
 */

import { randomUUID } from 'node:crypto'
import { validateScopeMarker } from '../scope-marker.js'

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 * @param {Map<string, { id: string; generation: number; worktree: string; root: string }>} sessions
 * @param {() => any} [getWorkingDirectory]
 * @returns {(payload: { agent: any }) => Promise<void>}
 */
export function createAgentCreatedHook(config, sessions, getWorkingDirectory) {
  return async (payload) => {
    const agent = payload?.agent
    if (agent === undefined) return
    const cwd = agent.session?.header?.cwd
    const workingDirectory = typeof getWorkingDirectory === 'function' ? getWorkingDirectory() : undefined
    // Subagent setup commits the child working directory immediately after
    // creation; one immediate turn lets workingDirectory.get() observe it.
    await new Promise(resolve => setImmediate(resolve))
    const effective = typeof workingDirectory?.get === 'function' ? workingDirectory.get(agent.session) : cwd
    if (config.role === 'M2' || config.role === 'V4') {
      if (typeof effective !== 'string' || effective === '') {
        throw new Error(`GAF ${config.role} scope unavailable: session has no working directory`)
      }
      let scope
      try {
        scope = await validateScopeMarker(config, effective)
      } catch (error) {
        throw new Error(`GAF ${config.role} scope unavailable: ${error instanceof Error ? error.message : String(error)}`)
      }
      if (config.role === 'M2') {
        sessions.set(String(agent.id), {
          id: scope.marker.node,
          generation: scope.marker.generation,
          worktree: scope.worktree,
          root: scope.root,
        })
      }
      inject(agent, [
        `GAF scope: node=${scope.marker.node} generation=${scope.marker.generation}`,
        `phase=${scope.state.node.phase} worktree=${scope.worktree}`,
        `spec=${scope.state.node.specRef} specHash=${scope.marker.specHash}`,
        scope.marker.parent === null ? 'parent=none' : `parent=${scope.marker.parent}`,
        config.role === 'M2'
          ? 'You may change only files in scope.sparse; use node_work_commit or let turn/end publish.'
          : 'You verify independently; do not edit the candidate worktree.',
      ].join('\n'))
      return
    }
    inject(agent, [
      `GAF role: ${config.role} (${config.roleName})`,
      `repository: ${effective ?? config.root ?? '(session cwd)'}`,
      'All authoritative state is in refs/dsh/**; use GAF tools, not raw Git plumbing.',
    ].join('\n'))
  }
}

/**
 * @param {any} agent
 * @param {string} text
 */
function inject(agent, text) {
  if (typeof agent.inject !== 'function') return
  agent.inject({
    id: randomUUID(),
    role: 'user',
    source: { kind: 'user' },
    content: [{ type: 'text', text }],
  })
}
