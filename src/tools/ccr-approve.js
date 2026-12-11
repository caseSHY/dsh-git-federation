/**
 * `ccr.approve` — decide an open CCR; non-self-approval is enforced.
 * @module @local/dsh-git-federation/src/tools/ccr-approve
 */

import { ccrRef, parseCcrRef, readCcr, writeCcrCommit } from '../ccr.js'
import { fail } from '../errors.js'
import {
  booleanSchema,
  checkArgs,
  integerSchema,
  objectSchema,
  optionalString,
  requireString,
  stringSchema,
  textContent,
} from './common.js'
import { commitNodeStateAndRefs, loadNode, repoContext } from './gaf-common.js'

const DESCRIPTION = [
  'Approve or reject an open CCR (A1 only). Approval authorizes a new generation; it never edits the current spec in place.',
  'A proposal cannot be approved by the Session that submitted it. The decision advances the CCR ref with the old commit as parent and clears the node current CCR.',
].join(' ')

const PARAMETERS = objectSchema({
  ref: stringSchema('CCR ref, e.g. refs/dsh/ccr/order.pricing.tax/1.'),
  decision: stringSchema('accepted or rejected.', { enum: ['accepted', 'rejected'] }),
  note: stringSchema('Decision note.', { maxLength: 20_000 }),
}, ['ref', 'decision'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when the decision was recorded.'),
  ref: stringSchema('CCR ref.'),
  node: stringSchema('Node id.'),
  generation: integerSchema('Generation the CCR was filed against.'),
  decision: stringSchema('accepted | rejected'),
  newGeneration: integerSchema('Authorized new generation, or 0 when rejected.'),
  ccrCommit: stringSchema('New CCR decision commit.'),
}, ['ok', 'ref', 'node', 'generation', 'decision', 'newGeneration', 'ccrCommit'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createCcrApproveTool(config) {
  return {
    name: 'ccr.approve',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`CCR ${value.decision}: ${value.ref}${value.newGeneration === 0 ? '' : ` → generation ${value.newGeneration}`}`)
      },
    },
    timeoutMs: config.timeoutMs + 30_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      const input = checkArgs(args, { required: ['ref', 'decision'], optional: ['note'] })
      const ref = requireString(input, 'ref', { max: 400 })
      const { node: nodeId, seq } = parseCcrRef(ref)
      const decision = requireString(input, 'decision', { max: 20 })
      if (decision !== 'accepted' && decision !== 'rejected') fail('INVALID_ARGUMENT', 'decision must be accepted or rejected')
      const note = optionalString(input, 'note', { max: 20_000 }) ?? ''
      const approver = String(exec.agent?.id ?? '')
      if (approver === '') fail('INVALID_ARGUMENT', 'ccr.approve requires an owning agent session')
      const { git } = await repoContext(config, exec)
      const state = await loadNode(git, nodeId, config.refsNamespace)
      if (state.node.ccr !== ref) {
        fail('GATE_FAILED', `CCR ${ref} is not the node open CCR`, { open: state.node.ccr })
      }
      const { ccr, oid } = await readCcr(git, ref)
      if (ccr.status !== 'open') fail('GATE_FAILED', `CCR is already ${ccr.status}`)
      if (ccr.proposerSession === approver) {
        fail('SCOPE_DENIED', 'self-approval is not allowed: a CCR must be decided by a different Session')
      }
      const decided = {
        ...ccr,
        status: decision,
        decidedBy: config.role,
        decisionNote: note,
        newGeneration: decision === 'accepted' ? ccr.generation + 1 : null,
        decidedAt: new Date().toISOString(),
      }
      const written = await writeCcrCommit(git, decided, [oid])
      const node = { ...state.node, ccr: null, updatedAt: new Date().toISOString() }
      await commitNodeStateAndRefs(git, {
        oldState: state,
        node,
        scope: state.scope,
        evidenceIndex: state.evidenceIndex,
        updates: [{ ref, newOid: written.commit, oldOid: oid, create: false }],
      })
      return {
        ok: true,
        ref,
        node: nodeId,
        generation: ccr.generation,
        decision,
        newGeneration: decided.newGeneration ?? 0,
        ccrCommit: written.commit,
      }
    },
  }
}
