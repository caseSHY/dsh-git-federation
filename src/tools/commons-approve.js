/**
 * `commons.approve` — approve or reject a pending commons asset (non-self).
 * @module @local/dsh-git-federation/src/tools/commons-approve
 */

import { commonsRef, readCommons, writeCommonsCommit } from '../commons.js'
import { fail } from '../errors.js'
import { assertNodeId } from '../model.js'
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
import { repoContext } from './gaf-common.js'

const DESCRIPTION = [
  'Approve or reject a pending commons asset (A1 only). The approving Session must differ from the publishing Session.',
  'Approval advances the same commons ref with the previous commit as parent; consumers may then pin it. This tool never edits the asset content.',
].join(' ')

const PARAMETERS = objectSchema({
  asset: stringSchema('Commons asset id.', { maxLength: 200 }),
  generation: integerSchema('Commons generation.', { minimum: 1 }),
  decision: stringSchema('approved or rejected.', { enum: ['approved', 'rejected'] }),
  note: stringSchema('Decision note.', { maxLength: 20_000 }),
}, ['asset', 'generation', 'decision'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when the decision was recorded.'),
  asset: stringSchema('Asset id.'),
  generation: integerSchema('Commons generation.'),
  assetRef: stringSchema('Commons ref.'),
  status: stringSchema('approved | rejected'),
  commit: stringSchema('Decision commit OID.'),
}, ['ok', 'asset', 'generation', 'assetRef', 'status', 'commit'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createCommonsApproveTool(config) {
  return {
    name: 'commons.approve',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`Commons ${value.status}: ${value.assetRef}`)
      },
    },
    timeoutMs: config.timeoutMs + 30_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (config.role !== 'A1') fail('SCOPE_DENIED', 'commons.approve requires the A1 lead preset')
      const input = checkArgs(args, { required: ['asset', 'generation', 'decision'], optional: ['note'] })
      const asset = assertNodeId(requireString(input, 'asset', { max: 200 }))
      const generation = Number(input.generation)
      if (!Number.isInteger(generation) || generation < 1) fail('INVALID_ARGUMENT', 'generation must be a positive integer')
      const decision = requireString(input, 'decision', { max: 20 })
      if (decision !== 'approved' && decision !== 'rejected') fail('INVALID_ARGUMENT', 'decision must be approved or rejected')
      const approver = String(exec.agent?.id ?? '')
      if (approver === '') fail('INVALID_ARGUMENT', 'commons.approve requires an owning agent session')
      const { git } = await repoContext(config, exec)
      const ref = commonsRef(asset, generation, config.refsNamespace)
      const { asset: record, oid } = await readCommons(git, ref)
      if (record.status !== 'pending') fail('GATE_FAILED', `commons asset is already ${record.status}`)
      if (record.publisherSession === approver) {
        fail('SCOPE_DENIED', 'self-approval is not allowed: a commons asset must be approved by a different Session')
      }
      const decided = {
        ...record,
        status: decision,
        approvedBy: config.role,
        approverSession: approver,
        decisionNote: optionalString(input, 'note', { max: 20_000 }) ?? '',
        decidedAt: new Date().toISOString(),
      }
      const content = await git.readFile(oid, 'content')
      const written = await writeCommonsCommit(git, decided, content === null ? null : content.toString('utf8'), [oid])
      await git.updateRefs([{ ref, newOid: written.commit, oldOid: oid, create: false }])
      return { ok: true, asset, generation, assetRef: ref, status: decision, commit: written.commit }
    },
  }
}
