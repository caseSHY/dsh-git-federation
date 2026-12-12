/**
 * `node_create` — create a node, its initial frozen spec, work base and G1
 * evidence in one atomic ref transaction.
 *
 * @module @local/dsh-git-federation/src/tools/node-create
 */

import { ensureConfig } from '../config-store.js'
import { assertWishConfirmed } from '../wish-confirmation.js'
import { fail } from '../errors.js'
import {
  assertGeneration,
  assertNodeId,
  makeNode,
  normalizeCoverage,
  normalizeScope,
  refsFor,
} from '../model.js'
import { emptyEvidenceIndex, writeSpecCommit, writeStateCommit } from '../state.js'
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
import {
  attachGate,
  buildEvidence,
  hashScope,
  repoContext,
  writeGateEvidence,
} from './gaf-common.js'

const DESCRIPTION = [
  'Create a GAF node and freeze its initial contract.',
  'Writes the spec commit (spec.md + scope.json + coverage.json), the work base ref, the node state commit and G1 evidence in one atomic ref transaction.',
  'Idempotence: the node id must not exist; re-running is an error. A child id is registered in its parent children list in the same transaction.',
].join(' ')

const PARAMETERS = objectSchema({
  id: stringSchema('Dot-separated node id, e.g. order.pricing.tax.', { maxLength: 200 }),
  parent: stringSchema('Parent node id. Omit for a root node.'),
  generation: integerSchema('Contract generation; start at 1.', { minimum: 0, default: 1 }),
  spec: stringSchema('The frozen spec.md text. Must contain Public and Internal sections.', { maxLength: 400_000 }),
  scope: {
    type: 'object',
    additionalProperties: true,
    description: 'Scope object: read/write/readonly/deny/sparse string arrays.',
  },
  coverage: {
    type: 'object',
    additionalProperties: true,
    description: 'Optional coverage.json content; undeclaredState must be empty.',
  },
}, ['id', 'spec', 'scope'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when the node was created.'),
  id: stringSchema('Node id.'),
  generation: integerSchema('Generation.'),
  phase: stringSchema('specified'),
  status: stringSchema('active'),
  nodeRef: stringSchema('refs/dsh/nodes/<id>'),
  specRef: stringSchema('refs/dsh/specs/<id>/<generation>'),
  workRef: stringSchema('refs/dsh/work/<id>/<generation>'),
  configRef: stringSchema('Bound config ref.'),
  configHash: stringSchema('Bound config hash.'),
  specHash: stringSchema('Frozen spec hash.'),
  workTreeHash: stringSchema('Tree hash of the work base.'),
  evidenceRef: stringSchema('G1 evidence ref.'),
}, ['ok', 'id', 'generation', 'phase', 'status', 'nodeRef', 'specRef', 'workRef', 'configRef', 'configHash', 'specHash', 'workTreeHash', 'evidenceRef'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createNodeCreateTool(config) {
  return {
    name: 'node_create',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`Created ${value.id}@${value.generation} (${value.phase}); spec ${value.specHash}`)
      },
    },
    timeoutMs: config.timeoutMs + 30_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      const input = checkArgs(args, {
        required: ['id', 'spec', 'scope'],
        optional: ['parent', 'generation', 'coverage'],
      })
      const id = assertNodeId(requireString(input, 'id', { max: 200 }))
      const parentId = optionalString(input, 'parent', { max: 200 })
      if (parentId !== undefined) {
        assertNodeId(parentId)
        if (parentId === id) fail('INVALID_ARGUMENT', 'a node cannot be its own parent')
      }
      const generation = assertGeneration(input.generation ?? 1)
      const spec = requireString(input, 'spec', { max: 400_000 })
      if (input.scope === null || typeof input.scope !== 'object' || Array.isArray(input.scope)) {
        fail('INVALID_ARGUMENT', 'scope must be an object')
      }
      const scope = normalizeScope(input.scope, {
        node: id,
        generation,
        worktreeRoot: config.worktreeRoot,
      })
      const coverage = normalizeCoverage(input.coverage, { parent: parentId ?? null, children: [] })
      const { root, git } = await repoContext(config, exec)
      await assertWishConfirmed(root)
      const refs = refsFor(id, generation, config.refsNamespace)
      if (await git.commitOid(refs.nodeRef) !== null) {
        fail('NODE_EXISTS', `node already exists: ${id}`, { ref: refs.nodeRef })
      }
      if (await git.oid(refs.specRef) !== null) {
        fail('NODE_EXISTS', `spec ref already exists: ${refs.specRef}`)
      }
      if (await git.oid(refs.workRef) !== null) {
        fail('NODE_EXISTS', `work ref already exists: ${refs.workRef}`)
      }

      /** @type {Awaited<ReturnType<typeof import('./gaf-common.js').loadNode>> | null} */
      let parentState = null
      let baseOid
      if (parentId !== undefined) {
        const parentRef = `${config.refsNamespace}/nodes/${parentId}`
        const parentOid = await git.commitOid(parentRef)
        if (parentOid === null) fail('NODE_NOT_FOUND', `parent node does not exist: ${parentId}`)
        const [parentNode, parentScope, parentIndex] = await Promise.all([
          git.readJson(parentOid, 'node.json'),
          git.readJson(parentOid, 'scope.json'),
          git.readJson(parentOid, 'evidence.index.json'),
        ])
        if (parentNode === null || parentScope === null || parentIndex === null) {
          fail('SPEC_MISMATCH', `parent state is incomplete: ${parentId}`)
        }
        parentState = { node: parentNode, scope: parentScope, evidenceIndex: parentIndex, ref: parentRef, oid: parentOid }
        const parentWork = await git.commitOid(parentNode.workRef)
        if (parentWork === null) fail('SPEC_MISMATCH', `parent work ref is missing: ${parentNode.workRef}`)
        baseOid = parentWork
      } else {
        baseOid = await git.baseCommit()
      }

      const { configRef, configHash } = await ensureConfig(git, root)
      const specCommit = await writeSpecCommit(git, { id, generation, spec, scope, coverage })
      const workTreeHash = await git.treeOid(baseOid)
      const evidenceIndex = emptyEvidenceIndex(id, generation)
      const gateNode = { id, generation, gates: {} }
      const evidence = buildEvidence({
        node: gateNode,
        gate: 'G1',
        role: config.role,
        inputs: {
          specHash: specCommit.specHash,
          configHash,
          scopeHash: hashScope(scope),
          base: baseOid,
          parent: parentId ?? null,
        },
        outputs: { specRef: refs.specRef, workRef: refs.workRef, workTreeHash },
        result: { status: 'pass' },
      })
      const gate = await writeGateEvidence(git, {
        node: gateNode,
        gate: 'G1',
        evidence,
        report: `G1 scope: ${id}@${generation}\nspec: ${refs.specRef}\nwork base: ${baseOid}\nconfig: ${configRef}`,
      })
      attachGate(gateNode, evidenceIndex, 'G1', gate.ref)

      const node = makeNode({
        id,
        parent: parentId ?? null,
        children: [],
        generation,
        phase: 'specified',
        status: 'active',
        configRef,
        configHash,
        specRef: refs.specRef,
        specHash: specCommit.specHash,
        workRef: refs.workRef,
        workTreeHash,
        gates: { G1: gate.ref },
        ccr: null,
        supersedes: null,
      })
      const state = await writeStateCommit(git, node, scope, evidenceIndex)

      const updates = [
        { ref: refs.specRef, newOid: specCommit.commit, oldOid: null, create: true },
        { ref: refs.workRef, newOid: baseOid, oldOid: null, create: true },
        gate.update,
      ]
      if (parentState !== null) {
        const updatedParent = {
          ...parentState.node,
          children: [...new Set([...(parentState.node.children ?? []), id])],
          updatedAt: new Date().toISOString(),
        }
        const parentCommit = await writeStateCommit(git, updatedParent, parentState.scope, parentState.evidenceIndex, {
          parents: [parentState.oid],
        })
        updates.push({ ref: parentState.ref, newOid: parentCommit.commit, oldOid: parentState.oid, create: false })
      }
      updates.push({ ref: refs.nodeRef, newOid: state.commit, oldOid: null, create: true })
      await git.updateRefs(updates)

      return {
        ok: true,
        id,
        generation,
        phase: node.phase,
        status: node.status,
        nodeRef: refs.nodeRef,
        specRef: refs.specRef,
        workRef: refs.workRef,
        configRef,
        configHash,
        specHash: specCommit.specHash,
        workTreeHash,
        evidenceRef: gate.ref,
      }
    },
  }
}
