/**
 * Shared plumbing for GAF tools: repo context, state transactions, evidence.
 * @module @local/dsh-git-federation/src/tools/gaf-common
 */

import { GitStore } from '../git.js'
import { fail } from '../errors.js'
import { canonicalJson, hashFiles, sha256Text } from '../model.js'
import { readNodeState, writeEvidenceCommit, writeStateCommit } from '../state.js'
import { resolveRepoRoot } from './common.js'

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 * @param {{ agent?: { session?: { header?: { cwd?: string } } }; signal?: AbortSignal }} exec
 * @returns {Promise<{ root: string; git: GitStore }>}
 */
export async function repoContext(config, exec) {
  const root = await resolveRepoRoot(config, exec)
  return { root, git: new GitStore(config, root) }
}

/**
 * @param {GitStore} git
 * @param {string} id
 * @param {string} [namespace]
 */
export function loadNode(git, id, namespace = 'refs/dsh') {
  return readNodeState(git, id, namespace)
}

/**
 * Commit a new node state and atomically apply it with any other ref updates.
 * @param {GitStore} git
 * @param {{
 *   oldState: Awaited<ReturnType<typeof readNodeState>>;
 *   node: Record<string, any>;
 *   scope: Record<string, any>;
 *   evidenceIndex: Record<string, any>;
 *   updates?: Array<{ ref: string; newOid: string; oldOid?: string | null; create?: boolean }>;
 *   gate?: string;
 * }} input
 * @returns {Promise<{ commit: string; tree: string; updates: Array<any> }>}
 */
export async function commitNodeStateAndRefs(git, input) {
  const state = await writeStateCommit(git, input.node, input.scope, input.evidenceIndex, {
    parents: [input.oldState.oid],
    gate: input.gate,
  })
  const updates = [
    ...(input.updates ?? []),
    {
      ref: input.oldState.ref,
      newOid: state.commit,
      oldOid: input.oldState.oid,
      create: false,
    },
  ]
  await git.updateRefs(updates)
  return { ...state, updates }
}

/**
 * Build the canonical evidence record for a gate.
 * @param {{
 *   node: { id: string; generation: number };
 *   gate: string; role: string;
 *   command?: string[];
 *   inputs?: Record<string, unknown>;
 *   outputs?: Record<string, unknown>;
 *   result: { status: 'pass' | 'fail'; code?: string; reason?: string };
 *   quality?: Record<string, unknown>;
 *   facts?: Record<string, unknown>;
 * }} input
 * @returns {Record<string, unknown>}
 */
export function buildEvidence(input) {
  return {
    schema: 'gaf.evidence/0.1',
    node: input.node.id,
    generation: input.node.generation,
    gate: input.gate,
    command: input.command ?? [],
    environment: {
      platform: process.platform,
      arch: process.arch,
      node: process.version,
    },
    inputs: input.inputs ?? {},
    outputs: input.outputs ?? {},
    result: input.result,
    verifier: input.role,
    at: new Date().toISOString(),
    ...(input.quality === undefined ? {} : { quality: input.quality }),
    ...(input.facts === undefined ? {} : { facts: input.facts }),
  }
}

/**
 * Write one evidence commit and return its ref/CAS update.
 * @param {GitStore} git
 * @param {{
 *   node: { id: string; generation: number; gates: Record<string, string> };
 *   gate: string; evidence: Record<string, any>; report: string;
 *   logs?: Record<string, string>;
 *   files?: Array<{ path: string; content: string }>;
 * }} input
 * @returns {Promise<{ ref: string; commit: string; tree: string; update: { ref: string; newOid: string; oldOid: string | null; create: boolean } }>}
 */
export async function writeGateEvidence(git, input) {
  const ref = `refs/dsh/evidence/${input.node.id}/${input.node.generation}/${input.gate}`
  const oldOid = await git.commitOid(ref)
  const written = await writeEvidenceCommit(git, {
    node: input.node.id,
    generation: input.node.generation,
    gate: input.gate,
    evidence: input.evidence,
    report: input.report,
    logs: input.logs,
    files: input.files,
    parents: oldOid === null ? [] : [oldOid],
  })
  return {
    ref,
    commit: written.commit,
    tree: written.tree,
    update: {
      ref,
      newOid: written.commit,
      oldOid,
      create: oldOid === null,
    },
  }
}

/**
 * Read one extra file from an existing gate evidence commit.
 * @param {GitStore} git
 * @param {string} id
 * @param {number} generation
 * @param {string} gate
 * @param {string} file
 * @param {string} [namespace]
 * @returns {Promise<string | null>}
 */
export async function readGateFile(git, id, generation, gate, file, namespace = 'refs/dsh') {
  const ref = `${namespace.replace(/\/+$/, '')}/evidence/${id}/${generation}/${gate}`
  const oid = await git.commitOid(ref)
  if (oid === null) return null
  const buffer = await git.readFile(oid, file)
  return buffer === null ? null : buffer.toString('utf8')
}

/**
 * Attach a passing gate to the node and index.
 * @param {Record<string, any>} node
 * @param {Record<string, any>} evidenceIndex
 * @param {string} gate
 * @param {string} ref
 * @returns {void}
 */
export function attachGate(node, evidenceIndex, gate, ref) {
  node.gates = { ...(node.gates ?? {}), [gate]: ref }
  evidenceIndex.gates = { ...(evidenceIndex.gates ?? {}), [gate]: ref }
  evidenceIndex.updatedAt = new Date().toISOString()
}

/**
 * @param {Record<string, any>} scope
 * @returns {string}
 */
export function hashScope(scope) {
  return sha256Text(canonicalJson(scope))
}

/**
 * @param {Array<{ path: string; content: string }>} files
 * @returns {string}
 */
export function hashSpecFiles(files) {
  return hashFiles(files)
}

/**
 * Bound log text before it enters an evidence commit.
 * @param {string} text
 * @param {number} [limit]
 * @returns {string}
 */
export function capLog(text, limit = 256 * 1024) {
  return text.length <= limit ? text : `${text.slice(0, limit)}\n… [truncated ${text.length - limit} bytes]\n`
}

/**
 * @param {string} message
 * @returns {never}
 */
export function gateFailure(message) {
  return fail('GATE_FAILED', message)
}
