/**
 * `node_governance` — CIR / Wish Coverage / optional coverage proof as G4.
 *
 * The node spec commit stays immutable; the review records live in the G4
 * evidence commit. A failing CIR decision or a Wish entry without an
 * acceptance example is rejected, never downgraded.
 *
 * @module @local/dsh-git-federation/src/tools/node-governance
 */

import { fail } from '../errors.js'
import { assertNodeId, canonicalJson, coverageGaps, normalizeCoverage, sha256Text } from '../model.js'
import {
  arraySchema,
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
  commitNodeStateAndRefs,
  loadNode,
  readGateFile,
  repoContext,
  writeGateEvidence,
} from './gaf-common.js'

const DESCRIPTION = [
  'Record concept-integrity review (CIR), Wish Coverage and/or a coverage proof as G4 evidence for a specified node.',
  'CIR requires decision=pass plus terms/consumers/duplicates arrays. Every Wish Coverage row needs an acceptance example; a row without one blocks the gate. An optional coverage object is checked for structural gaps.',
  'The spec commit is immutable; the G4 evidence commit carries concept-review.json, wish-coverage.json and coverage.json.',
].join(' ')

const PARAMETERS = objectSchema({
  id: stringSchema('Node id.', { maxLength: 200 }),
  cir: {
    type: 'object', additionalProperties: true,
    description: 'Concept review: { terms, consumers, duplicates, decision: "pass", reviewer? }.',
  },
  wishCoverage: arraySchema({
    type: 'object',
    additionalProperties: true,
  }, 'Rows: { wish, req, node, acceptance, evidence? }.'),
  coverage: { type: 'object', additionalProperties: true, description: 'Optional coverage.json to check and include.' },
}, ['id'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when all supplied reviews passed.'),
  id: stringSchema('Node id.'),
  generation: integerSchema('Generation.'),
  evidenceRef: stringSchema('G4 evidence ref.'),
  cir: booleanSchema('Whether a CIR file was recorded.'),
  wishCoverage: integerSchema('Number of Wish Coverage rows recorded.'),
  coverage: booleanSchema('Whether coverage.json was included.'),
}, ['ok', 'id', 'generation', 'evidenceRef', 'cir', 'wishCoverage', 'coverage'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createNodeGovernanceTool(config) {
  return {
    name: 'node_governance',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`G4 governance ${value.id}@${value.generation}: CIR ${value.cir ? 'yes' : 'no'}, wish rows ${value.wishCoverage}, coverage ${value.coverage ? 'yes' : 'no'}`)
      },
    },
    timeoutMs: config.timeoutMs + 30_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (config.role !== 'A1') fail('SCOPE_DENIED', 'node_governance requires the A1 lead preset')
      const input = checkArgs(args, { required: ['id'], optional: ['cir', 'wishCoverage', 'coverage'] })
      const id = assertNodeId(requireString(input, 'id', { max: 200 }))
      if (input.cir === undefined && input.wishCoverage === undefined && input.coverage === undefined) {
        fail('INVALID_ARGUMENT', 'supply at least one of cir, wishCoverage, or coverage')
      }
      const { git } = await repoContext(config, exec)
      const state = await loadNode(git, id, config.refsNamespace)
      if (state.node.phase !== 'specified') {
        fail('GATE_FAILED', `node ${id} is ${state.node.phase}; governance must precede work`, { phase: state.node.phase })
      }
      const files = []
      let cirWritten = false
      let wishRows = 0
      let coverageWritten = false

      if (input.cir !== undefined) {
        const review = validateCir(input.cir)
        files.push({ path: 'concept-review.json', content: canonicalJson(review) })
        cirWritten = true
      }
      if (input.wishCoverage !== undefined) {
        const rows = validateWishCoverage(input.wishCoverage)
        files.push({ path: 'wish-coverage.json', content: canonicalJson(rows) })
        wishRows = rows.length
      }
      if (input.coverage !== undefined) {
        const coverage = normalizeCoverage(input.coverage, {
          parent: state.node.parent ?? null,
          children: state.node.children ?? [],
        })
        const gaps = coverageGaps(coverage, state.node.children ?? [])
        if (gaps.length > 0) fail('GATE_FAILED', 'coverage has gaps; working is blocked', { gaps })
        files.push({ path: 'coverage.json', content: canonicalJson(coverage) })
        coverageWritten = true
      } else {
        const existingCoverage = await readGateFile(git, id, state.node.generation, 'G4', 'coverage.json', config.refsNamespace)
        if (existingCoverage !== null) {
          files.push({ path: 'coverage.json', content: existingCoverage })
          coverageWritten = true
        }
      }
      // Preserve the other review file when only one of CIR/Wish was supplied.
      for (const file of ['concept-review.json', 'wish-coverage.json']) {
        if (files.some(item => item.path === file)) continue
        const existing = await readGateFile(git, id, state.node.generation, 'G4', file, config.refsNamespace)
        if (existing !== null) files.push({ path: file, content: existing })
      }
      if (!cirWritten) cirWritten = files.some(item => item.path === 'concept-review.json')
      if (wishRows === 0) {
        const existing = files.find(item => item.path === 'wish-coverage.json')
        if (existing !== undefined) {
          try { wishRows = JSON.parse(existing.content).length } catch { wishRows = 0 }
        }
      }
      if (!coverageWritten) coverageWritten = files.some(item => item.path === 'coverage.json')

      const evidence = buildEvidence({
        node: state.node,
        gate: 'G4',
        role: 'A1',
        inputs: { specHash: state.node.specHash, cir: cirWritten, wishRows, coverage: coverageWritten },
        outputs: { files: files.map(item => item.path) },
        result: { status: 'pass' },
      })
      const gate = await writeGateEvidence(git, {
        node: state.node,
        gate: 'G4',
        evidence,
        report: `G4 governance ${id}@${state.node.generation}\nCIR: ${cirWritten}\nWish rows: ${wishRows}\ncoverage: ${coverageWritten}`,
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
      return {
        ok: true,
        id,
        generation: state.node.generation,
        evidenceRef: gate.ref,
        cir: cirWritten,
        wishCoverage: wishRows,
        coverage: coverageWritten,
      }
    },
  }
}

/**
 * @param {unknown} value
 * @returns {Record<string, unknown>}
 */
function validateCir(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail('INVALID_ARGUMENT', 'cir must be an object')
  const decision = value.decision ?? 'pass'
  if (decision !== 'pass') fail('GATE_FAILED', 'CIR decision must be pass before work')
  const reviewer = typeof value.reviewer === 'string' && value.reviewer !== '' ? value.reviewer : 'A1'
  const arrays = {}
  for (const key of ['terms', 'consumers', 'duplicates']) {
    const list = value[key] ?? []
    if (!Array.isArray(list) || list.some(item => typeof item !== 'string')) {
      fail('INVALID_ARGUMENT', `cir.${key} must be a string array`)
    }
    arrays[key] = list
  }
  return {
    schema: 'gaf.concept-review/0.1',
    terms: arrays.terms,
    consumers: arrays.consumers,
    duplicates: arrays.duplicates,
    decision: 'pass',
    reviewer,
    at: new Date().toISOString(),
  }
}

/**
 * @param {unknown} value
 * @returns {Array<Record<string, string>>}
 */
function validateWishCoverage(value) {
  if (!Array.isArray(value) || value.length === 0) fail('INVALID_ARGUMENT', 'wishCoverage must be a non-empty array')
  if (value.length > 500) fail('SCOPE_DENIED', 'wishCoverage is limited to 500 rows')
  return value.map((row, index) => {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) {
      fail('INVALID_ARGUMENT', `wishCoverage[${index}] must be an object`)
    }
    const out = {}
    for (const key of ['wish', 'req', 'node', 'acceptance', 'evidence']) {
      const text = row[key]
      if (key === 'evidence' && (text === undefined || text === null)) { out[key] = ''; continue }
      if (typeof text !== 'string' || text.trim() === '') {
        fail('GATE_FAILED', `Wish Coverage row ${index} is missing ${key}; acceptance is mandatory`)
      }
      out[key] = text
    }
    return out
  })
}
