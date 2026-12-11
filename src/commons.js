/**
 * Commons assets: shared, separately governed refs.
 *
 * A commons asset is not a node. It has its own ref and its own approval
 * record; consumers pin the ref. The C2 publisher and the A1 approver are
 * intentionally separate Sessions (non-self-approval), mirroring the node CCR
 * rule.
 *
 * @module @local/dsh-git-federation/src/commons
 */

import { fail } from './errors.js'
import { assertNodeId, canonicalJson } from './model.js'

/** @param {string} asset @param {number} generation @param {string} [namespace] */
export function commonsRef(asset, generation, namespace = 'refs/dsh') {
  assertNodeId(asset)
  if (!Number.isInteger(generation) || generation < 1 || generation > 1_000_000) {
    fail('INVALID_ARGUMENT', 'commons generation must be a positive integer')
  }
  return `${namespace.replace(/\/+$/, '')}/commons/${asset}/${generation}`
}

/**
 * @param {import('./git.js').GitStore} git
 * @param {string} ref
 * @returns {Promise<{ asset: Record<string, any>; oid: string }>}
 */
export async function readCommons(git, ref) {
  const oid = await git.commitOid(ref)
  if (oid === null) fail('NODE_NOT_FOUND', `commons asset does not exist: ${ref}`)
  const asset = await git.readJson(oid, 'asset.json')
  if (asset === null || asset.schema !== 'gaf.commons/0.1') {
    fail('SPEC_MISMATCH', `commons commit is missing a valid asset.json: ${ref}`)
  }
  return { asset, oid }
}

/**
 * Write a commons commit from a record and optional content.
 * @param {import('./git.js').GitStore} git
 * @param {Record<string, any>} record
 * @param {string | null} content
 * @param {string[]} [parents]
 */
export async function writeCommonsCommit(git, record, content, parents = []) {
  const files = [{ path: 'asset.json', content: canonicalJson(record) }]
  if (content !== null) files.push({ path: 'content', content })
  const tree = await git.writeTree(files)
  const message = [
    `gaf: commons ${record.asset}@${record.generation} ${record.status}`,
    '',
    `Asset: ${record.asset}`,
    `Generation: ${record.generation}`,
    `Status: ${record.status}`,
    `Content-Hash: ${record.contentHash}`,
    ...(record.approvedBy === null ? [] : [`Approved-By: ${record.approvedBy}`]),
  ].join('\n')
  return { commit: await git.commitTree(tree, `${message}\n`, parents), tree }
}
