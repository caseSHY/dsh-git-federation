/**
 * State/spec/evidence commits.
 *
 * Every GAF state is a Git commit; history is the event log. Trees are written
 * with plumbing only (`hash-object`/`mktree`/`commit-tree`), never with an
 * index or a working-tree checkout.
 *
 * @module @local/dsh-git-federation/src/state
 */

import { fail } from './errors.js'
import {
  assertGeneration,
  assertNodeId,
  canonicalJson,
  hashFiles,
  sha256Text,
} from './model.js'

/**
 * Read a node's state commit and its three files.
 * @param {import('./git.js').GitStore} git
 * @param {string} id
 * @param {string} [namespace]
 * @returns {Promise<{
 *   node: Record<string, any>; scope: Record<string, any>;
 *   evidenceIndex: Record<string, any>; ref: string; oid: string;
 * }>}
 */
export async function readNodeState(git, id, namespace = 'refs/dsh') {
  assertNodeId(id)
  const ref = `${namespace.replace(/\/+$/, '')}/nodes/${id}`
  const oid = await git.commitOid(ref)
  if (oid === null) fail('NODE_NOT_FOUND', `node does not exist: ${id}`, { ref })
  const [node, scope, evidenceIndex] = await Promise.all([
    git.readJson(oid, 'node.json'),
    git.readJson(oid, 'scope.json'),
    git.readJson(oid, 'evidence.index.json'),
  ])
  if (node === null || scope === null || evidenceIndex === null) {
    fail('SPEC_MISMATCH', `state commit for ${id} is missing node.json/scope.json/evidence.index.json`, { ref, oid })
  }
  if (node.schema !== 'dsh.node/0.1') fail('SPEC_MISMATCH', `node ${id} has an unsupported schema`, { schema: node.schema })
  if (node.id !== id) fail('SPEC_MISMATCH', `node ref ${ref} contains id ${node.id}`)
  assertGeneration(node.generation)
  return { node, scope, evidenceIndex, ref, oid }
}

/**
 * Build the three-file state tree and commit it.
 * @param {import('./git.js').GitStore} git
 * @param {Record<string, any>} node
 * @param {Record<string, any>} scope
 * @param {Record<string, any>} evidenceIndex
 * @param {{ parents?: string[]; gate?: string; extraTrailers?: Record<string, string> }} [options]
 * @returns {Promise<{ commit: string; tree: string }>}
 */
export async function writeStateCommit(git, node, scope, evidenceIndex, options = {}) {
  const files = [
    { path: 'node.json', content: canonicalJson(node) },
    { path: 'scope.json', content: canonicalJson(scope) },
    { path: 'evidence.index.json', content: canonicalJson(evidenceIndex) },
  ]
  const tree = await git.writeTree(files)
  const trailers = {
    'Node-Id': node.id,
    Generation: String(node.generation),
    Phase: node.phase,
    Status: node.status,
    'Spec-Hash': node.specHash,
    'Work-Ref': node.workRef,
    ...(options.gate === undefined ? {} : { Gate: options.gate }),
    ...(options.extraTrailers ?? {}),
  }
  for (const [gate, ref] of Object.entries(node.gates ?? {})) {
    trailers[`Evidence-${gate}`] = ref
  }
  const message = messageWithTrailers(`gaf: ${node.id} ${node.phase}`, trailers)
  const commit = await git.commitTree(tree, message, options.parents ?? [])
  return { commit, tree }
}

/**
 * Write a frozen spec commit.
 * @param {import('./git.js').GitStore} git
 * @param {{
 *   id: string; generation: number; spec: string;
 *   scope: Record<string, any>; coverage: Record<string, any>;
 * }} input
 * @returns {Promise<{ commit: string; tree: string; specHash: string; files: Array<{ path: string; content: string }> }>}
 */
export async function writeSpecCommit(git, input) {
  const files = [
    { path: 'spec.md', content: input.spec.endsWith('\n') ? input.spec : `${input.spec}\n` },
    { path: 'scope.json', content: canonicalJson(input.scope) },
    { path: 'coverage.json', content: canonicalJson(input.coverage) },
  ]
  const specHash = hashFiles(files)
  const tree = await git.writeTree(files)
  const message = messageWithTrailers(`gaf: freeze spec ${input.id}@${input.generation}`, {
    'Node-Id': input.id,
    Generation: String(input.generation),
    Phase: 'specified',
    'Spec-Hash': specHash,
  })
  const commit = await git.commitTree(tree, message)
  return { commit, tree, specHash, files }
}

/**
 * Write one evidence commit.
 * @param {import('./git.js').GitStore} git
 * @param {{
 *   node: string; generation: number; gate: string;
 *   evidence: Record<string, any>; report: string;
 *   logs?: Record<string, string>; parents?: string[];
 *   files?: Array<{ path: string; content: string }>;
 * }} input
 * @returns {Promise<{ commit: string; tree: string; evidenceHash: string; ref: string }>}
 */
export async function writeEvidenceCommit(git, input) {
  assertNodeId(input.node)
  assertGeneration(input.generation)
  if (!/^G[0-7]$/.test(input.gate)) fail('INVALID_ARGUMENT', `invalid gate: ${input.gate}`)
  const files = [
    { path: 'evidence.json', content: canonicalJson(input.evidence) },
    { path: 'report.txt', content: input.report.endsWith('\n') ? input.report : `${input.report}\n` },
  ]
  for (const [name, text] of Object.entries(input.logs ?? {})) {
    if (!/^[A-Za-z0-9._-]+$/.test(name)) fail('INVALID_ARGUMENT', `invalid evidence log name: ${name}`)
    files.push({ path: `logs/${name}`, content: text })
  }
  for (const file of input.files ?? []) {
    if (typeof file?.path !== 'string' || file.path === '' || typeof file.content !== 'string') {
      fail('INVALID_ARGUMENT', 'evidence extra files need path and string content')
    }
    if (file.path.includes('..') || file.path.startsWith('/')) fail('INVALID_ARGUMENT', `invalid evidence path: ${file.path}`)
    if (files.some(existing => existing.path === file.path)) fail('INVALID_ARGUMENT', `duplicate evidence path: ${file.path}`)
    files.push({ path: file.path, content: file.content })
  }
  const evidenceHash = sha256Text(files.map(file => `${file.path}\0${file.content}`).join('\0'))
  const tree = await git.writeTree(files)
  const message = messageWithTrailers(`gaf: evidence ${input.node}@${input.generation} ${input.gate}`, {
    'Node-Id': input.node,
    Generation: String(input.generation),
    Gate: input.gate,
    'Evidence-Hash': evidenceHash,
    Status: input.evidence.result?.status ?? 'recorded',
  })
  const commit = await git.commitTree(tree, message, input.parents ?? [])
  const ref = `refs/dsh/evidence/${input.node}/${input.generation}/${input.gate}`
  return { commit, tree, evidenceHash, ref }
}

/**
 * Render a commit message with Git trailers.
 * @param {string} subject
 * @param {Record<string, string>} trailers
 * @returns {string}
 */
export function messageWithTrailers(subject, trailers) {
  const lines = Object.entries(trailers)
    .filter(([, value]) => typeof value === 'string' && value !== '')
    .map(([key, value]) => `${key}: ${value}`)
  return `${subject}\n\n${lines.join('\n')}\n`
}

/**
 * Build the empty evidence index for a node.
 * @param {string} id
 * @param {number} generation
 * @returns {Record<string, unknown>}
 */
export function emptyEvidenceIndex(id, generation) {
  return {
    schema: 'gaf.evidence-index/0.1',
    node: id,
    generation,
    gates: {},
    updatedAt: new Date().toISOString(),
  }
}
