/**
 * `node_new_generation` — open generation N+1 after an accepted CCR.
 *
 * The old generation is never mutated: its spec/work/evidence refs stay
 * readable and the new node state records `supersedes`. The new work base is
 * the old work ref, so implementation history is inherited rather than lost.
 *
 * @module @local/dsh-git-federation/src/tools/node-new-generation
 */

import { fail } from '../errors.js'
import {
  assertNodeId,
  makeNode,
  normalizeCoverage,
  normalizeScope,
} from '../model.js'
import { emptyEvidenceIndex, writeSpecCommit, writeStateCommit } from '../state.js'
import {
  booleanSchema,
  checkArgs,
  integerSchema,
  objectSchema,
  requireString,
  stringSchema,
  textContent,
} from './common.js'
import {
  attachGate,
  buildEvidence,
  hashScope,
  loadNode,
  repoContext,
  writeGateEvidence,
} from './gaf-common.js'

const DESCRIPTION = [
  'Open the next contract generation for a node after an accepted CCR.',
  'Creates spec/work refs for generation N+1, a new G1 evidence commit, resets the phase to specified and records the old spec ref in `supersedes`. The old generation stays read-only; this tool does not edit it.',
  'Requires an accepted CCR whose newGeneration equals the live generation + 1.',
].join(' ')

const PARAMETERS = objectSchema({
  id: stringSchema('Node id.', { maxLength: 200 }),
  spec: stringSchema('New generation spec.md (Public + Internal; Children for a parent).', { maxLength: 400_000 }),
  scope: { type: 'object', additionalProperties: true, description: 'New generation scope.' },
  coverage: { type: 'object', additionalProperties: true, description: 'Optional new coverage.json.' },
}, ['id', 'spec', 'scope'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when generation N+1 was opened.'),
  id: stringSchema('Node id.'),
  previousGeneration: integerSchema('Old generation.'),
  generation: integerSchema('New generation.'),
  phase: stringSchema('specified'),
  status: stringSchema('active'),
  specRef: stringSchema('New spec ref.'),
  specHash: stringSchema('New spec hash.'),
  workRef: stringSchema('New work ref.'),
  workTreeHash: stringSchema('Tree hash of the inherited work base.'),
  evidenceRef: stringSchema('New G1 evidence ref.'),
  supersedes: stringSchema('Old spec ref.'),
  ccrRef: stringSchema('Accepted CCR that authorized the generation.'),
}, ['ok', 'id', 'previousGeneration', 'generation', 'phase', 'status', 'specRef', 'specHash', 'workRef', 'workTreeHash', 'evidenceRef', 'supersedes', 'ccrRef'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createNodeNewGenerationTool(config) {
  return {
    name: 'node_new_generation',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`Node ${value.id}: generation ${value.previousGeneration} → ${value.generation} (${value.specHash})`)
      },
    },
    timeoutMs: config.timeoutMs + 30_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (config.role !== 'A1') fail('SCOPE_DENIED', 'node_new_generation requires the A1 lead preset')
      const input = checkArgs(args, { required: ['id', 'spec', 'scope'], optional: ['coverage'] })
      const id = assertNodeId(requireString(input, 'id', { max: 200 }))
      const { root, git } = await repoContext(config, exec)
      const state = await loadNode(git, id, config.refsNamespace)
      if (state.node.phase === 'superseded') fail('GATE_FAILED', `node ${id} is superseded`)
      const previousGeneration = state.node.generation
      const generation = previousGeneration + 1
      const namespace = config.refsNamespace
      const specRef = `${namespace}/specs/${id}/${generation}`
      const workRef = `${namespace}/work/${id}/${generation}`
      if (await git.oid(specRef) !== null) fail('NODE_EXISTS', `spec ref already exists: ${specRef}`)
      if (await git.oid(workRef) !== null) fail('NODE_EXISTS', `work ref already exists: ${workRef}`)

      const ccr = await findAcceptedCcr(git, id, generation, namespace)
      if (ccr === null) {
        fail('GATE_FAILED', `generation ${generation} needs an accepted CCR (newGeneration=${generation})`)
      }
      const scope = normalizeScope(input.scope, {
        node: id,
        generation,
        worktreeRoot: config.worktreeRoot,
      })
      const coverage = normalizeCoverage(input.coverage, {
        parent: state.node.parent ?? null,
        children: state.node.children ?? [],
      })
      const baseOid = await git.commitOid(state.node.workRef)
      if (baseOid === null) fail('SPEC_MISMATCH', `work base is missing: ${state.node.workRef}`)
      const spec = requireString(input, 'spec', { max: 400_000 })
      const specCommit = await writeSpecCommit(git, { id, generation, spec, scope, coverage })
      const workTreeHash = await git.treeOid(baseOid)
      const evidenceIndex = emptyEvidenceIndex(id, generation)
      const gateNode = { id, generation, gates: {} }
      const evidence = buildEvidence({
        node: gateNode,
        gate: 'G1',
        role: 'A1',
        inputs: {
          specHash: specCommit.specHash,
          configHash: state.node.configHash,
          scopeHash: hashScope(scope),
          base: baseOid,
          supersedes: state.node.specRef,
          ccr: ccr.ref,
        },
        outputs: { specRef, workRef, workTreeHash },
        result: { status: 'pass' },
      })
      const gate = await writeGateEvidence(git, {
        node: gateNode,
        gate: 'G1',
        evidence,
        report: `G1 new generation: ${id}@${generation}\nsupersedes: ${state.node.specRef}\nauthorized by: ${ccr.ref}\nwork base: ${baseOid}`,
      })
      attachGate(gateNode, evidenceIndex, 'G1', gate.ref)
      const node = makeNode({
        id,
        parent: state.node.parent ?? null,
        children: state.node.children ?? [],
        generation,
        phase: 'specified',
        status: 'active',
        configRef: state.node.configRef,
        configHash: state.node.configHash,
        specRef,
        specHash: specCommit.specHash,
        workRef,
        workTreeHash,
        gates: { G1: gate.ref },
        ccr: null,
        supersedes: state.node.specRef,
      })
      const written = await writeStateCommit(git, node, scope, evidenceIndex)
      await git.updateRefs([
        { ref: specRef, newOid: specCommit.commit, oldOid: null, create: true },
        { ref: workRef, newOid: baseOid, oldOid: null, create: true },
        gate.update,
        { ref: state.ref, newOid: written.commit, oldOid: state.oid, create: false },
      ])
      return {
        ok: true,
        id,
        previousGeneration,
        generation,
        phase: 'specified',
        status: 'active',
        specRef,
        specHash: specCommit.specHash,
        workRef,
        workTreeHash,
        evidenceRef: gate.ref,
        supersedes: state.node.specRef,
        ccrRef: ccr.ref,
      }
    },
  }
}

/**
 * Find the newest accepted CCR that authorized this generation.
 * @param {import('../git.js').GitStore} git
 * @param {string} node
 * @param {number} generation
 * @param {string} namespace
 * @returns {Promise<{ ref: string; seq: number; ccr: Record<string, any> } | null>}
 */
async function findAcceptedCcr(git, node, generation, namespace) {
  const refs = await git.listRefs(`${namespace}/ccr/${node}/`)
  const candidates = []
  for (const entry of refs) {
    const match = new RegExp(`/ccr/${escapeRegExp(node)}/(\\d+)$`).exec(entry.ref)
    if (!match) continue
    const ccr = await git.readJson(entry.oid, 'ccr.json')
    if (ccr === null) continue
    if (ccr.status === 'accepted' && ccr.newGeneration === generation) {
      candidates.push({ ref: entry.ref, seq: Number(match[1]), ccr })
    }
  }
  candidates.sort((a, b) => b.seq - a.seq)
  return candidates[0] ?? null
}

/**
 * @param {string} text
 * @returns {string}
 */
function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
