/**
 * `wish_confirm` — record that a human/P0 confirmed the wish restatement.
 *
 * This is an audit record, not an identity service: it records the declared
 * confirmer, channel, time and the exact hashes the human saw. A1 must not
 * substitute its own confirmation; the record makes the claim reviewable.
 *
 * @module @local/dsh-git-federation/src/tools/wish-confirm
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { fail } from '../errors.js'
import { sha256Text } from '../model.js'
import {
  booleanSchema,
  checkArgs,
  objectSchema,
  optionalString,
  requireString,
  stringSchema,
  textContent,
} from './common.js'
import { repoContext } from './gaf-common.js'

const DESCRIPTION = [
  'Record human/P0 confirmation of the wish restatement before spec freeze (WCR).',
  'Hashes WISH.md and docs/WISH-RESTATEMENT.md, then writes docs/wish-confirmation.json with confirmer, channel, time, session and note.',
  'This is an audit artifact, not an identity proof: A1 must not self-confirm. Missing restatement or empty confirmer is rejected; node_create/node_spec_freeze enforce the record when a restatement exists.',
].join(' ')

const PARAMETERS = objectSchema({
  confirmedBy: stringSchema('Human/P0 name or role that confirmed the wish.', { maxLength: 200 }),
  channel: stringSchema('How confirmation happened.', { enum: ['human-chat', 'human-email', 'human-meeting', 'product-owner', 'other'] }),
  note: stringSchema('Optional confirmation note / scope of confirmation.', { maxLength: 20_000 }),
}, ['confirmedBy', 'channel'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when the record was written.'),
  confirmation: stringSchema('Relative confirmation file path.'),
  wishHash: stringSchema('sha256 of WISH.md.'),
  restatementHash: stringSchema('sha256 of docs/WISH-RESTATEMENT.md.'),
  confirmedBy: stringSchema('Recorded confirmer.'),
  at: stringSchema('Confirmation timestamp.'),
}, ['ok', 'confirmation', 'wishHash', 'restatementHash', 'confirmedBy', 'at'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createWishConfirmTool(config) {
  return {
    name: 'wish_confirm',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`Wish confirmed by ${value.confirmedBy}; wrote ${value.confirmation}`)
      },
    },
    timeoutMs: 30_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (config.role !== 'A1') fail('SCOPE_DENIED', 'wish_confirm requires the A1 lead preset')
      const input = checkArgs(args, { required: ['confirmedBy', 'channel'], optional: ['note'] })
      const confirmedBy = requireString(input, 'confirmedBy', { max: 200 })
      const channel = requireString(input, 'channel', { max: 40 })
      if (confirmedBy.trim().toLowerCase() === 'a1') fail('SCOPE_DENIED', 'A1 cannot confirm its own wish restatement; ask a human/P0')
      const { root } = await repoContext(config, exec)
      const wishPath = path.join(root, 'WISH.md')
      const restatementPath = path.join(root, 'docs', 'WISH-RESTATEMENT.md')
      let wish
      let restatement
      try { wish = await fs.readFile(wishPath, 'utf8') } catch { fail('INVALID_ARGUMENT', 'WISH.md is missing; run gaf_bootstrap first') }
      try { restatement = await fs.readFile(restatementPath, 'utf8') } catch { fail('INVALID_ARGUMENT', 'docs/WISH-RESTATEMENT.md is missing; run gaf_bootstrap first') }
      const wishHash = sha256Text(wish)
      const restatementHash = sha256Text(restatement)
      const at = new Date().toISOString()
      const record = {
        schema: 'gaf.wish-confirmation/0.1',
        wish: 'WISH.md',
        restatement: 'docs/WISH-RESTATEMENT.md',
        wishHash,
        restatementHash,
        confirmedBy,
        channel,
        note: optionalString(input, 'note', { max: 20_000 }) ?? '',
        session: String(exec.agent?.id ?? ''),
        at,
      }
      const target = path.join(root, 'docs', 'wish-confirmation.json')
      await fs.mkdir(path.dirname(target), { recursive: true })
      await fs.writeFile(target, `${JSON.stringify(record, null, 2)}\n`)
      return { ok: true, confirmation: 'docs/wish-confirmation.json', wishHash, restatementHash, confirmedBy, at }
    },
  }
}

