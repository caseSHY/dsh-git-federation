/**
 * `node_change_plan` — record a module change/refactor plan as G4 evidence.
 *
 * A change is first-class: it names the affected modules, public delta,
 * consumers, contract tests and system invariants. Refactors preserve the
 * public surface; public changes must carry spec.diff and consumer migration.
 *
 * @module @local/dsh-git-federation/src/tools/node-change-plan
 */

import { fail } from '../errors.js'
import { assertNodeId, canonicalJson, sha256Text } from '../model.js'
import {
  arraySchema,
  booleanSchema,
  checkArgs,
  integerSchema,
  objectSchema,
  optionalString,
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
  'Record a module change plan as G4 evidence: kind=refactor|public, affected modules, publicDelta, consumers, contractTests, system invariants, spec.diff/migration.',
  'Refactor requires publicDelta=none and contract tests. Public change requires publicDelta=changed, specDiff, non-empty consumers and contract tests. Verified/released nodes must open a new generation first.',
  'It writes change-plan.json and updates G4; it does not edit code, specs, or consumers.',
].join(' ')

const PARAMETERS = objectSchema({
  id: stringSchema('Node id.', { maxLength: 200 }),
  kind: stringSchema('refactor or public.', { enum: ['refactor', 'public'] }),
  summary: stringSchema('What changes and why.', { maxLength: 20_000 }),
  modules: arraySchema(stringSchema('Module id'), 'Affected module ids.'),
  publicDelta: stringSchema('none or changed.', { enum: ['none', 'changed'] }),
  consumers: arraySchema(stringSchema('Consumer'), 'Consumer modules/nodes.'),
  contractTests: arraySchema(stringSchema('Test command or path'), 'Contract tests that protect the seam.'),
  invariants: arraySchema(stringSchema('Invariant'), 'System invariants affected/checked.'),
  specDiff: stringSchema('Required for public changes.', { maxLength: 40_000 }),
  migration: stringSchema('Consumer migration example/plan.', { maxLength: 40_000 }),
}, ['id', 'kind', 'summary', 'modules', 'publicDelta', 'contractTests'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when the change plan passed validation and was recorded.'),
  id: stringSchema('Node id.'),
  generation: integerSchema('Generation.'),
  kind: stringSchema('refactor | public.'),
  publicDelta: stringSchema('none | changed.'),
  evidenceRef: stringSchema('G4 evidence ref.'),
  planHash: stringSchema('sha256 of the canonical change plan.'),
}, ['ok', 'id', 'generation', 'kind', 'publicDelta', 'evidenceRef', 'planHash'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createNodeChangePlanTool(config) {
  return {
    name: 'node_change_plan',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`Change plan ${value.kind} ${value.id}@${value.generation} → ${value.evidenceRef}`)
      },
    },
    timeoutMs: config.timeoutMs + 30_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (config.role !== 'A1' && config.role !== 'M2') fail('SCOPE_DENIED', 'node_change_plan requires A1 or M2')
      const input = checkArgs(args, {
        required: ['id', 'kind', 'summary', 'modules', 'publicDelta', 'contractTests'],
        optional: ['consumers', 'invariants', 'specDiff', 'migration'],
      })
      const id = assertNodeId(requireString(input, 'id', { max: 200 }))
      const kind = requireString(input, 'kind', { max: 20 })
      const publicDelta = requireString(input, 'publicDelta', { max: 20 })
      const modules = optionalStringArray(input, 'modules', { maxItems: 200 })
      const consumers = optionalStringArray(input, 'consumers', { maxItems: 200 })
      const contractTests = optionalStringArray(input, 'contractTests', { maxItems: 200 })
      const invariants = optionalStringArray(input, 'invariants', { maxItems: 200 })
      const summary = requireString(input, 'summary', { max: 20_000 })
      if (modules.length === 0) fail('INVALID_ARGUMENT', 'modules must name at least one unit of change')
      if (contractTests.length === 0) fail('GATE_FAILED', 'change plans require contract tests')
      if (kind === 'refactor' && publicDelta !== 'none') fail('GATE_FAILED', 'behavior-preserving refactor requires publicDelta=none')
      if (kind === 'public' && publicDelta !== 'changed') fail('GATE_FAILED', 'public change requires publicDelta=changed')
      const specDiff = optionalString(input, 'specDiff', { max: 40_000 }) ?? ''
      const migration = optionalString(input, 'migration', { max: 40_000 }) ?? ''
      if (kind === 'public') {
        if (specDiff.trim() === '') fail('GATE_FAILED', 'public change requires specDiff')
        if (consumers.length === 0) fail('GATE_FAILED', 'public change requires a non-empty consumer list')
      }
      const { git } = await repoContext(config, exec)
      const state = await loadNode(git, id, config.refsNamespace)
      if (state.node.phase !== 'specified' && state.node.phase !== 'working') {
        fail('GATE_FAILED', `node ${id} is ${state.node.phase}; open a new generation before a change plan`, { phase: state.node.phase })
      }
      const plan = {
        schema: 'gaf.change-plan/0.1',
        node: id,
        generation: state.node.generation,
        kind,
        summary,
        modules,
        publicDelta,
        consumers,
        contractTests,
        invariants,
        specDiff,
        migration,
        at: new Date().toISOString(),
      }
      const planHash = sha256Text(canonicalJson(plan))
      const files = [{ path: 'change-plan.json', content: canonicalJson(plan) }]
      for (const file of ['coverage.json', 'concept-review.json', 'wish-coverage.json']) {
        const existing = await readGateFile(git, id, state.node.generation, 'G4', file, config.refsNamespace)
        if (existing !== null) files.push({ path: file, content: existing })
      }
      const evidence = buildEvidence({
        node: state.node,
        gate: 'G4',
        role: config.role,
        inputs: { planHash, kind, publicDelta },
        outputs: { modules, consumers, contractTests, invariants },
        result: { status: 'pass' },
      })
      const gate = await writeGateEvidence(git, {
        node: state.node,
        gate: 'G4',
        evidence,
        report: `G4 change plan ${kind} ${id}@${state.node.generation}\nmodules: ${modules.join(', ')}\npublicDelta: ${publicDelta}\nconsumers: ${consumers.join(', ') || '—'}\ncontractTests: ${contractTests.join(', ')}`,
        files,
      })
      const node = {
        ...state.node,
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
      return { ok: true, id, generation: state.node.generation, kind, publicDelta, evidenceRef: gate.ref, planHash }
    },
  }
}
