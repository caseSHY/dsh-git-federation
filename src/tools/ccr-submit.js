/**
 * `ccr.submit` — record a contract conflict/gap as an immutable CCR ref.
 * @module @local/dsh-git-federation/src/tools/ccr-submit
 */

import { fail } from '../errors.js'
import { CCR_SEVERITIES, CCR_TYPES, ccrRef, makeOpenCcr, writeCcrCommit } from '../ccr.js'
import { assertGeneration, assertNodeId } from '../model.js'
import {
  arraySchema,
  booleanSchema,
  checkArgs,
  integerSchema,
  objectSchema,
  optionalString,
  optionalStringArray,
  requireString,
  stringSchema,
  textContent,
} from './common.js'
import { commitNodeStateAndRefs, loadNode, repoContext } from './gaf-common.js'

const DESCRIPTION = [
  'Submit a CCR when the frozen contract is wrong, incomplete, or conflicts with implementation reality.',
  'Writes an immutable CCR commit under refs/dsh/ccr/<node>/<seq> and records it as the node current open CCR. It does not change the spec.',
  'Only one open CCR per node; an accepted/rejected decision is made with ccr.approve.',
].join(' ')

const PARAMETERS = objectSchema({
  node: stringSchema('Node id.', { maxLength: 200 }),
  type: stringSchema('Contract problem type.', { enum: [...CCR_TYPES] }),
  severity: stringSchema('Severity.', { enum: [...CCR_SEVERITIES] }),
  summary: stringSchema('One-paragraph statement of the conflict/gap.', { maxLength: 20_000 }),
  proposal: stringSchema('Proposed contract change; do not implement it before approval.', { maxLength: 40_000 }),
  evidence: arraySchema(stringSchema('Evidence ref, e.g. refs/dsh/evidence/...'), 'Evidence refs supporting the proposal.'),
  generation: integerSchema('Optional generation guard.', { minimum: 0 }),
}, ['node', 'type', 'severity', 'summary', 'proposal'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when the CCR was created.'),
  node: stringSchema('Node id.'),
  generation: integerSchema('Node generation.'),
  seq: integerSchema('CCR sequence.'),
  ccrRef: stringSchema('New CCR ref.'),
  status: stringSchema('open'),
  type: stringSchema('CCR type.'),
  severity: stringSchema('CCR severity.'),
}, ['ok', 'node', 'generation', 'seq', 'ccrRef', 'status', 'type', 'severity'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createCcrSubmitTool(config) {
  return {
    name: 'ccr.submit',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`CCR ${value.ccrRef} (${value.type}/${value.severity})`)
      },
    },
    timeoutMs: config.timeoutMs + 30_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      const input = checkArgs(args, {
        required: ['node', 'type', 'severity', 'summary', 'proposal'],
        optional: ['evidence', 'generation'],
      })
      const nodeId = assertNodeId(requireString(input, 'node', { max: 200 }))
      const { git } = await repoContext(config, exec)
      const state = await loadNode(git, nodeId, config.refsNamespace)
      if (input.generation !== undefined) {
        const generation = assertGeneration(input.generation)
        if (generation !== state.node.generation) {
          fail('SPEC_MISMATCH', `requested generation ${generation} is not the live generation ${state.node.generation}`)
        }
      }
      if (state.node.ccr !== null) {
        fail('GATE_FAILED', `node ${nodeId} already has an open CCR: ${state.node.ccr}`)
      }
      const refs = await git.listRefs(`${config.refsNamespace}/ccr/${nodeId}/`)
      const seq = refs.reduce((max, entry) => {
        const match = new RegExp(`/ccr/${escapeRegExp(nodeId)}/(\\d+)$`).exec(entry.ref)
        return match ? Math.max(max, Number(match[1])) : max
      }, 0) + 1
      const session = String(exec.agent?.id ?? '')
      if (session === '') fail('INVALID_ARGUMENT', 'ccr.submit requires an owning agent session')
      const ccr = makeOpenCcr(
        requireString(input, 'type', { max: 40 }),
        requireString(input, 'severity', { max: 20 }),
        requireString(input, 'summary', { max: 20_000 }),
        requireString(input, 'proposal', { max: 40_000 }),
        {
          node: nodeId,
          generation: state.node.generation,
          role: config.role,
          session,
          evidence: optionalStringArray(input, 'evidence', { maxItems: 100 }),
        },
      )
      const ref = ccrRef(nodeId, seq, config.refsNamespace)
      const written = await writeCcrCommit(git, ccr)
      const node = { ...state.node, ccr: ref, updatedAt: new Date().toISOString() }
      await commitNodeStateAndRefs(git, {
        oldState: state,
        node,
        scope: state.scope,
        evidenceIndex: state.evidenceIndex,
        updates: [{ ref, newOid: written.commit, oldOid: null, create: true }],
      })
      return {
        ok: true,
        node: nodeId,
        generation: state.node.generation,
        seq,
        ccrRef: ref,
        status: 'open',
        type: ccr.type,
        severity: ccr.severity,
      }
    },
  }
}

/**
 * @param {string} text
 * @returns {string}
 */
function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
