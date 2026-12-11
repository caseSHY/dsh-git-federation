/**
 * CCR (Contract Change Request) refs and records.
 *
 * A conflict/gap/ambiguity is a contract signal, not permission to widen
 * scope. A CCR is an immutable proposal commit; a decision advances the same
 * ref with the old commit as its parent. Approval never mutates the current
 * spec — it authorizes a new generation, which the spec flow must create.
 *
 * @module @local/dsh-git-federation/src/ccr
 */

import { fail } from './errors.js'
import { assertGeneration, assertNodeId, canonicalJson } from './model.js'

/** CCR types from MODEL.md. */
export const CCR_TYPES = Object.freeze(['conflict', 'gap', 'ambiguity', 'upstream', 'compliance'])

/** CCR severity values from MODEL.md. */
export const CCR_SEVERITIES = Object.freeze(['blocker', 'major', 'minor'])

/**
 * @param {string} node
 * @param {number} seq
 * @param {string} [namespace]
 * @returns {string}
 */
export function ccrRef(node, seq, namespace = 'refs/dsh') {
  assertNodeId(node)
  if (!Number.isInteger(seq) || seq < 1 || seq > 1_000_000) fail('INVALID_ARGUMENT', 'CCR seq must be a positive integer')
  return `${namespace.replace(/\/+$/, '')}/ccr/${node}/${seq}`
}

/**
 * Parse a CCR ref and return its node/seq.
 * @param {string} ref
 * @returns {{ node: string; seq: number }}
 */
export function parseCcrRef(ref) {
  const match = /^refs\/dsh\/ccr\/([a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*)\/([1-9][0-9]{0,5})$/.exec(ref)
  if (!match) fail('INVALID_ARGUMENT', `invalid CCR ref: ${ref}`)
  return { node: match[1], seq: Number(match[2]) }
}

/**
 * Read a CCR record from its ref.
 * @param {import('./git.js').GitStore} git
 * @param {string} ref
 * @returns {Promise<{ ccr: Record<string, any>; oid: string }>}
 */
export async function readCcr(git, ref) {
  const oid = await git.commitOid(ref)
  if (oid === null) fail('NODE_NOT_FOUND', `CCR does not exist: ${ref}`)
  const ccr = await git.readJson(oid, 'ccr.json')
  if (ccr === null || ccr.schema !== 'gaf.ccr/0.1') {
    fail('SPEC_MISMATCH', `CCR commit is missing a valid ccr.json: ${ref}`)
  }
  return { ccr, oid }
}

/**
 * Write the CCR tree and commit.
 * @param {import('./git.js').GitStore} git
 * @param {Record<string, any>} ccr
 * @param {string[]} [parents]
 * @returns {Promise<{ commit: string; tree: string }>}
 */
export async function writeCcrCommit(git, ccr, parents = []) {
  const tree = await git.writeTree([{ path: 'ccr.json', content: canonicalJson(ccr) }])
  const message = [
    `gaf: ccr ${ccr.node}@${ccr.generation} ${ccr.status}`,
    '',
    `Node-Id: ${ccr.node}`,
    `Generation: ${ccr.generation}`,
    `CCR-Type: ${ccr.type}`,
    `Severity: ${ccr.severity}`,
    `Status: ${ccr.status}`,
    ...(ccr.newGeneration === null ? [] : [`New-Generation: ${ccr.newGeneration}`]),
  ].join('\n')
  const commit = await git.commitTree(tree, `${message}\n`, parents)
  return { commit, tree }
}

/**
 * @param {string} type
 * @param {string} severity
 * @param {string} summary
 * @param {string} proposal
 * @param {{ node: string; generation: number; role: string; session: string; evidence: string[] }} context
 * @returns {Record<string, any>}
 */
export function makeOpenCcr(type, severity, summary, proposal, context) {
  if (!CCR_TYPES.includes(type)) fail('INVALID_ARGUMENT', `CCR type must be one of ${CCR_TYPES.join(', ')}`)
  if (!CCR_SEVERITIES.includes(severity)) fail('INVALID_ARGUMENT', `CCR severity must be one of ${CCR_SEVERITIES.join(', ')}`)
  assertGeneration(context.generation)
  return {
    schema: 'gaf.ccr/0.1',
    node: context.node,
    generation: context.generation,
    type,
    severity,
    summary,
    evidence: context.evidence,
    proposal,
    status: 'open',
    proposedBy: context.role,
    proposerSession: context.session,
    decidedBy: null,
    decisionNote: null,
    newGeneration: null,
    createdAt: new Date().toISOString(),
    decidedAt: null,
  }
}
