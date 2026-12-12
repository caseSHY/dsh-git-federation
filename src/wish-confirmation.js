/**
 * WCR enforcement: WISH restatement must be confirmed before node creation.
 *
 * If `docs/WISH-RESTATEMENT.md` exists, `docs/wish-confirmation.json` must
 * exist and match the current WISH/restatement hashes. Repositories without a
 * restatement keep backward-compatible behavior for tests/imports.
 *
 * @module @local/dsh-git-federation/src/wish-confirmation
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { fail } from './errors.js'
import { sha256Text } from './model.js'

/**
 * @param {string} root
 * @returns {Promise<{ required: boolean; confirmation: Record<string, any> | null }>}
 */
export async function assertWishConfirmed(root) {
  const restatementPath = path.join(root, 'docs', 'WISH-RESTATEMENT.md')
  let restatement
  try { restatement = await fs.readFile(restatementPath, 'utf8') } catch { return { required: false, confirmation: null } }
  const wishPath = path.join(root, 'WISH.md')
  let wish
  try { wish = await fs.readFile(wishPath, 'utf8') } catch {
    fail('GATE_FAILED', 'WISH-RESTATEMENT exists but WISH.md is missing; regenerate with gaf_bootstrap')
  }
  const confirmationPath = path.join(root, 'docs', 'wish-confirmation.json')
  let raw
  try { raw = await fs.readFile(confirmationPath, 'utf8') } catch {
    fail('GATE_FAILED', 'wish restatement is not confirmed; run wish_confirm with a human/P0 before creating nodes')
  }
  let confirmation
  try { confirmation = JSON.parse(raw) } catch {
    fail('GATE_FAILED', 'docs/wish-confirmation.json is not valid JSON; re-run wish_confirm')
  }
  if (confirmation?.schema !== 'gaf.wish-confirmation/0.1') {
    fail('GATE_FAILED', 'wish confirmation has an unknown schema; re-run wish_confirm')
  }
  if (confirmation.wishHash !== sha256Text(wish) || confirmation.restatementHash !== sha256Text(restatement)) {
    fail('GATE_FAILED', 'wish or restatement changed after confirmation; re-run wish_confirm before creating nodes')
  }
  return { required: true, confirmation }
}
