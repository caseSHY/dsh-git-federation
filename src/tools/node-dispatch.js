/**
 * `node_dispatch` — cold-start an internal M2/V4 child on a node worktree.
 *
 * The A1 lead prepares the worktree, writes the scope marker and starts a local
 * subagent through the registered spawn provider. The child preset's
 * `agent/created` hook re-validates the marker against refs before its first
 * turn. Delivery is `caller`: this tool waits for the child and returns its
 * final text.
 *
 * @module @local/dsh-git-federation/src/tools/node-dispatch
 */

import { fail } from '../errors.js'
import { assertNodeId } from '../model.js'
import { writeScopeMarker } from '../scope-marker.js'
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
import { createNodeWorkStartTool } from './node-work-start.js'

const DESCRIPTION = [
  'Start a fresh local GAF node (M2) or verifier (V4) child on an existing node worktree.',
  'A1 only. Prepares a specified node worktree, writes the validated scope marker, then waits for the child final text. The child preset refuses to start without the marker; delivery is caller-only.',
].join(' ')

const PARAMETERS = objectSchema({
  id: stringSchema('Node id.', { maxLength: 200 }),
  role: {
    type: 'string',
    enum: ['M2', 'V4'],
    description: 'Child role: M2 implementer or V4 verifier. Default M2.',
  },
  prompt: stringSchema('Task text appended to the child prompt.', { maxLength: 20_000 }),
}, ['id'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when the child finished with completed.'),
  id: stringSchema('Node id.'),
  generation: integerSchema('Generation.'),
  role: stringSchema('Child role.'),
  childId: stringSchema('Child session id.'),
  stopReason: stringSchema('Child stop reason.'),
  output: stringSchema('Child final text, bounded.'),
}, ['ok', 'id', 'generation', 'role', 'childId', 'stopReason', 'output'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 * @param {() => any} getSubagents lazy service lookup (apply-time service may not be active yet)
 */
export function createNodeDispatchTool(config, getSubagents) {
  return {
    name: 'node_dispatch',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`${value.role} ${value.id}@${value.generation}: ${value.stopReason} (${value.childId})`)
      },
    },
    timeoutMs: Math.min(3_600_000, config.timeoutMs + 600_000),
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (config.role !== 'A1') fail('SCOPE_DENIED', 'node_dispatch requires the A1 lead preset')
      const subagents = typeof getSubagents === 'function' ? getSubagents() : getSubagents
      if (subagents === undefined || typeof subagents.startActivation !== 'function') {
        fail('UNAVAILABLE', 'the subagents service is not mounted; load a subagent provider for node_dispatch')
      }
      const input = checkArgs(args, { required: ['id'], optional: ['role', 'prompt'] })
      const id = assertNodeId(requireString(input, 'id', { max: 200 }))
      const role = input.role ?? 'M2'
      if (role !== 'M2' && role !== 'V4') fail('INVALID_ARGUMENT', 'role must be M2 or V4')
      const prompt = typeof input.prompt === 'string' ? input.prompt : ''
      const { root, git } = await repoContext(config, exec)
      let state = await loadNode(git, id, config.refsNamespace)

      if (role === 'M2' && state.node.phase === 'specified') {
        await createNodeWorkStartTool(config, new Map()).execute({ id }, exec)
        state = await loadNode(git, id, config.refsNamespace)
      }
      if (role === 'M2' && state.node.phase !== 'working') {
        fail('GATE_FAILED', `M2 dispatch requires working; ${id} is ${state.node.phase}`, { phase: state.node.phase })
      }
      if (role === 'V4' && state.node.phase !== 'working') {
        fail('GATE_FAILED', `V4 dispatch requires working; ${id} is ${state.node.phase}`, { phase: state.node.phase })
      }
      const marker = await writeScopeMarker(config, root, git, state.node)
      const childPrompt = role === 'M2'
        ? [
            `You are the GAF M2 implementer for node ${id}@${state.node.generation}.`,
            `Worktree: ${marker.worktree}`,
            `Spec: ${state.node.specRef}`,
            prompt === '' ? 'Implement the frozen spec, run local checks, then call node_work_commit. Do not touch refs/dsh or the main worktree.' : prompt,
            'The session scope was injected by agent/created; use only sparse-scope files. A completed turn auto-publishes; node_work_commit is an explicit checkpoint.',
          ].join('\n')
        : [
            `You are the GAF V4 independent verifier for node ${id}@${state.node.generation}.`,
            `Candidate worktree: ${marker.worktree}`,
            `Spec: ${state.node.specRef}`,
            prompt === '' ? 'Run node_verify with a real command and quality record; do not edit the candidate worktree.' : prompt,
            'G6 evidence is written by node_verify; report the exact command, result and any quality concern.',
          ].join('\n')

      const controller = new AbortController()
      const signal = exec.signal ?? controller.signal
      let activation
      try {
        activation = await subagents.startActivation({
          provider: config.subagentProvider,
          label: `GAF ${role} ${id}@${state.node.generation}`,
          prompt: [{ type: 'text', text: childPrompt }],
          parent: exec.agent,
          signal,
          delivery: 'caller',
          cwd: marker.worktree,
          agentPreset: role === 'M2' ? config.nodePreset : config.verifierPreset,
        })
      } catch (error) {
        fail('UNAVAILABLE', `could not start ${role} child: ${error instanceof Error ? error.message : String(error)}`)
      }
      let result
      try {
        result = await activation.result
      } catch (error) {
        await activation.dispose().catch(() => {})
        fail('GIT_FAILED', `child ${role} failed before a result: ${error instanceof Error ? error.message : String(error)}`)
      }
      await activation.dispose().catch(() => {})
      const output = result.output
        .filter(block => block?.type === 'text' && typeof block.text === 'string')
        .map(block => block.text)
        .join('\n')
        .slice(0, 20_000)
      return {
        ok: result.stopReason === 'completed',
        id,
        generation: state.node.generation,
        role,
        childId: String(activation.childId),
        stopReason: result.stopReason,
        output,
      }
    },
  }
}
