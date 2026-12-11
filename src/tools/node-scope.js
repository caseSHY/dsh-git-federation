/**
 * `node_scope` — write the worktree scope marker for a node/verifier session.
 *
 * The marker is validated by `agent/created`; this tool is the A1 bootstrap used
 * before opening a fresh internal preset session in the node worktree.
 *
 * @module @local/dsh-git-federation/src/tools/node-scope
 */

import { fail } from '../errors.js'
import { assertNodeId } from '../model.js'
import { scopeMarkerPath, writeScopeMarker } from '../scope-marker.js'
import {
  booleanSchema,
  checkArgs,
  integerSchema,
  objectSchema,
  requireString,
  stringSchema,
  textContent,
} from './common.js'
import { repoContext } from './gaf-common.js'
import { loadNode } from './gaf-common.js'

const DESCRIPTION = [
  'Write .dsh/scope.json in an existing node worktree so a fresh M2 or V4 preset session can start with a validated node/generation/spec scope.',
  'The marker is ignored by Git and is validated against refs on agent creation. It is context, not authorization; use node_work_start first to create the worktree.',
].join(' ')

const PARAMETERS = objectSchema({
  id: stringSchema('Node id.', { maxLength: 200 }),
}, ['id'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when the marker was written.'),
  id: stringSchema('Node id.'),
  generation: integerSchema('Generation.'),
  worktree: stringSchema('Worktree path.'),
  marker: stringSchema('Marker path.'),
}, ['ok', 'id', 'generation', 'worktree', 'marker'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createNodeScopeTool(config) {
  return {
    name: 'node_scope',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`Scope marker for ${value.id}@${value.generation} at ${value.marker}`)
      },
    },
    timeoutMs: 30_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (config.role !== 'A1') fail('SCOPE_DENIED', 'node_scope requires the A1 lead preset')
      const input = checkArgs(args, { required: ['id'] })
      const id = assertNodeId(requireString(input, 'id', { max: 200 }))
      const { root, git } = await repoContext(config, exec)
      const state = await loadNode(git, id, config.refsNamespace)
      if (state.node.phase !== 'working') {
        fail('GATE_FAILED', `node ${id} is ${state.node.phase}; create the worktree with node_work_start first`, { phase: state.node.phase })
      }
      const marker = await writeScopeMarker(config, root, git, state.node)
      return {
        ok: true,
        id,
        generation: state.node.generation,
        worktree: marker.worktree,
        marker: scopeMarkerPath(marker.worktree),
      }
    },
  }
}
