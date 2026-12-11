/**
 * `node_decompose` — freeze a parent's coverage and write G4.
 *
 * Coverage lives in G4 evidence (the spec commit stays immutable). Each parent
 * obligation must name a child, `parent`, or `orchestration`; a gap blocks the
 * gate instead of silently widening the parent.
 *
 * @module @local/dsh-git-federation/src/tools/node-decompose
 */

import { fail } from '../errors.js'
import { assertNodeId, canonicalJson, coverageGaps, normalizeCoverage, sha256Text } from '../model.js'
import {
  arraySchema,
  booleanSchema,
  checkArgs,
  integerSchema,
  objectSchema,
  optionalStringArray,
  requireString,
  stringSchema,
  textContent,
} from './common.js'
import {
  attachGate,
  buildEvidence,
  commitNodeStateAndRefs,
  loadNode,
  readGateFile,
  repoContext,
  writeGateEvidence,
} from './gaf-common.js'

const DESCRIPTION = [
  'Freeze a parent node decomposition and its coverage proof as G4 evidence.',
  'Every input/output/error/invariant/non-functional obligation must be an object with id and coveredBy (a child id, parent, or orchestration). Missing/unknown owners, an empty orchestration target for coveredBy=orchestration, or undeclaredState blocks the gate.',
  'Writes coverage.json into the G4 evidence commit and records the G4 ref on the node; the spec commit is immutable.',
].join(' ')

const PARAMETERS = objectSchema({
  id: stringSchema('Parent node id.', { maxLength: 200 }),
  coverage: { type: 'object', additionalProperties: true, description: 'coverage.json content.' },
  children: arraySchema(stringSchema('Child node id'), 'Expected children; defaults to the node current children.'),
}, ['id', 'coverage'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when coverage passed G4.'),
  id: stringSchema('Node id.'),
  generation: integerSchema('Generation.'),
  children: arraySchema(stringSchema('Child id'), 'Covered children.'),
  evidenceRef: stringSchema('G4 evidence ref.'),
  coverageHash: stringSchema('sha256 of the canonical coverage file.'),
  gaps: arraySchema(objectSchema({}, [], 'Coverage gaps; empty on success.'), 'Coverage gaps.'),
}, ['ok', 'id', 'generation', 'children', 'evidenceRef', 'coverageHash', 'gaps'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createNodeDecomposeTool(config) {
  return {
    name: 'node_decompose',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`G4 coverage ${value.id}@${value.generation}: ${value.children.length} child(ren), no gaps`)
      },
    },
    timeoutMs: config.timeoutMs + 30_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      const input = checkArgs(args, { required: ['id', 'coverage'], optional: ['children'] })
      const id = assertNodeId(requireString(input, 'id', { max: 200 }))
      const { git } = await repoContext(config, exec)
      const state = await loadNode(git, id, config.refsNamespace)
      if (state.node.phase !== 'specified') {
        fail('GATE_FAILED', `node ${id} is ${state.node.phase}; decomposition must precede work`, { phase: state.node.phase })
      }
      const requestedChildren = optionalStringArray(input, 'children', { maxItems: 500 })
      const children = requestedChildren.length > 0 ? requestedChildren : (state.node.children ?? [])
      const coverage = normalizeCoverage(input.coverage, { parent: id, children })
      if (coverage.parent !== id) fail('INVALID_ARGUMENT', 'coverage.parent must equal the node id')
      if (JSON.stringify(coverage.children) !== JSON.stringify(children)) {
        fail('INVALID_ARGUMENT', 'coverage.children must equal the node children', { expected: children, actual: coverage.children })
      }
      for (const child of children) {
        assertNodeId(child)
        const childState = await loadNode(git, child, config.refsNamespace)
        if (childState.node.parent !== id) fail('GATE_FAILED', `${child} is not a child of ${id}`)
      }
      const gaps = coverageGaps(coverage, children)
      if (gaps.length > 0) fail('GATE_FAILED', 'coverage has gaps; working is blocked', { gaps })

      const coverageHash = sha256Text(canonicalJson(coverage))
      const evidence = buildEvidence({
        node: state.node,
        gate: 'G4',
        role: config.role,
        inputs: { specHash: state.node.specHash, children, coverageHash },
        outputs: { coverageHash, children, gaps: 0 },
        result: { status: 'pass' },
      })
      const files = [{ path: 'coverage.json', content: canonicalJson(coverage) }]
      for (const [file, path] of [['concept-review.json', 'concept-review.json'], ['wish-coverage.json', 'wish-coverage.json']]) {
        const existing = await readGateFile(git, id, state.node.generation, 'G4', file, config.refsNamespace)
        if (existing !== null) files.push({ path, content: existing })
      }
      const gate = await writeGateEvidence(git, {
        node: state.node,
        gate: 'G4',
        evidence,
        report: `G4 coverage ${id}@${state.node.generation}\nchildren: ${children.join(', ')}\ncoverage: ${coverageHash}`,
        files,
      })
      const node = {
        ...state.node,
        children: [...children],
        gates: { ...(state.node.gates ?? {}), G4: gate.ref },
        updatedAt: new Date().toISOString(),
      }
      const evidenceIndex = {
        ...state.evidenceIndex,
        gates: { ...(state.evidenceIndex.gates ?? {}), G4: gate.ref },
        updatedAt: new Date().toISOString(),
      }
      attachGate(node, evidenceIndex, 'G4', gate.ref)
      await commitNodeStateAndRefs(git, {
        oldState: state,
        node,
        scope: state.scope,
        evidenceIndex,
        updates: [gate.update],
        gate: 'G4',
      })
      return {
        ok: true,
        id,
        generation: state.node.generation,
        children,
        evidenceRef: gate.ref,
        coverageHash,
        gaps: [],
      }
    },
  }
}
