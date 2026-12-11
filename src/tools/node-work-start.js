/**
 * `node_work_start` — enter working, create the isolation boundary, write G3.
 *
 * @module @local/dsh-git-federation/src/tools/node-work-start
 */

import { fail } from '../errors.js'
import { assertGeneration, assertNodeId, coverageGaps } from '../model.js'
import { ensureNodeWorktree, findWorktree, resolveWorktreePath } from '../worktree.js'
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
  commitNodeStateAndRefs,
  hashScope,
  loadNode,
  readGateFile,
  repoContext,
  writeGateEvidence,
} from './gaf-common.js'

const DESCRIPTION = [
  'Start a GAF node: create/reuse its locked, sparsely checked-out worktree, set phase working, and write G3 evidence.',
  'The worktree is detached at the node work ref and confined to the frozen scope. The tool never touches the main working tree.',
].join(' ')

const PARAMETERS = objectSchema({
  id: stringSchema('Node id.', { maxLength: 200 }),
  generation: integerSchema('Optional generation guard; must equal the live generation.', { minimum: 0 }),
}, ['id'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when the node is working.'),
  id: stringSchema('Node id.'),
  generation: integerSchema('Generation.'),
  phase: stringSchema('working'),
  worktree: stringSchema('Absolute worktree path.'),
  workRef: stringSchema('Work ref.'),
  baseOid: stringSchema('Base commit OID.'),
  evidenceRef: stringSchema('G3 evidence ref.'),
  reused: booleanSchema('True when an existing worktree was reused.'),
}, ['ok', 'id', 'generation', 'phase', 'worktree', 'workRef', 'baseOid', 'evidenceRef', 'reused'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 * @param {Map<string, { id: string; generation: number; worktree: string; root: string }>} [sessions]
 */
export function createNodeWorkStartTool(config, sessions) {
  return {
    name: 'node_work_start',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`Node ${value.id}@${value.generation} working in ${value.worktree}`)
      },
    },
    timeoutMs: config.timeoutMs + 60_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      const input = checkArgs(args, { required: ['id'], optional: ['generation'] })
      const id = assertNodeId(requireString(input, 'id', { max: 200 }))
      const { root, git } = await repoContext(config, exec)
      const state = await loadNode(git, id, config.refsNamespace)
      if (input.generation !== undefined) {
        const generation = assertGeneration(input.generation)
        if (generation !== state.node.generation) {
          fail('SPEC_MISMATCH', `requested generation ${generation} is not the live generation ${state.node.generation}`)
        }
      }
      if (state.node.phase === 'working') {
        const worktreePath = resolveWorktreePath(root, config.worktreeRoot, id, state.node.generation)
        if (await findWorktree(git, root, worktreePath) !== null) {
          bindSession(sessions, exec, { id, generation: state.node.generation, worktree: worktreePath, root })
          return {
            ok: true,
            id,
            generation: state.node.generation,
            phase: 'working',
            worktree: worktreePath,
            workRef: state.node.workRef,
            baseOid: await git.commitOid(state.node.workRef) ?? '',
            evidenceRef: state.node.gates?.G3 ?? '',
            reused: true,
          }
        }
      }
      if (state.node.phase !== 'specified') {
        fail('GATE_FAILED', `node ${id} is ${state.node.phase}; work can start only from specified`, {
          phase: state.node.phase,
        })
      }
      const baseOid = await git.commitOid(state.node.workRef)
      if (baseOid === null) fail('SPEC_MISMATCH', `work base is missing: ${state.node.workRef}`)

      // G4 is the structural gate for entering work. Governance evidence may
      // carry coverage; otherwise fall back to the immutable spec's coverage.
      let coverage = null
      if (state.node.gates?.G4 !== undefined) {
        const text = await readGateFile(git, id, state.node.generation, 'G4', 'coverage.json', config.refsNamespace)
        if (text !== null) {
          try { coverage = JSON.parse(text) } catch { fail('SPEC_MISMATCH', `G4 coverage is not JSON: ${state.node.gates.G4}`) }
        }
      }
      if (coverage === null) {
        coverage = await git.readJson(state.node.specRef, 'coverage.json')
      }
      if (coverage === null) fail('SPEC_MISMATCH', `coverage is missing for ${id}`)
      const gaps = coverageGaps(coverage, state.node.children ?? [])
      if (gaps.length > 0) fail('GATE_FAILED', 'coverage has gaps; working is blocked', { gaps })

      const worktree = await ensureNodeWorktree(git, root, state.node, state.scope, config, baseOid)
      const evidence = buildEvidence({
        node: state.node,
        gate: 'G3',
        role: config.role,
        inputs: {
          scopeHash: hashScope(state.scope),
          sparse: state.scope.sparse,
          base: baseOid,
          worktree: worktree.path,
        },
        outputs: { worktree: worktree.path, base: baseOid },
        result: { status: 'pass' },
      })
      const gate = await writeGateEvidence(git, {
        node: state.node,
        gate: 'G3',
        evidence,
        report: `G3 worktree: ${worktree.path}\nbase: ${baseOid}\nsparse: ${state.scope.sparse.join(', ')}`,
      })
      const gates = { ...(state.node.gates ?? {}), G3: gate.ref }
      const evidenceGates = { ...(state.evidenceIndex.gates ?? {}), G3: gate.ref }
      const updates = [gate.update]
      if (state.node.gates?.G4 === undefined) {
        const coverageEvidence = buildEvidence({
          node: state.node,
          gate: 'G4',
          role: config.role,
          inputs: { specHash: state.node.specHash, children: state.node.children ?? [] },
          outputs: { gaps: 0, coverage: state.node.specRef },
          result: { status: 'pass' },
        })
        const coverageGate = await writeGateEvidence(git, {
          node: state.node,
          gate: 'G4',
          evidence: coverageEvidence,
          report: `G4 coverage ${id}@${state.node.generation}: no gaps`,
          files: [{ path: 'coverage.json', content: `${JSON.stringify(coverage, null, 2)}\n` }],
        })
        gates.G4 = coverageGate.ref
        evidenceGates.G4 = coverageGate.ref
        updates.push(coverageGate.update)
      }
      const node = {
        ...state.node,
        phase: 'working',
        status: 'active',
        workTreeHash: await git.treeOid(baseOid),
        gates,
        updatedAt: new Date().toISOString(),
      }
      const evidenceIndex = {
        ...state.evidenceIndex,
        gates: evidenceGates,
        updatedAt: new Date().toISOString(),
      }
      try {
        await commitNodeStateAndRefs(git, {
          oldState: state,
          node,
          scope: state.scope,
          evidenceIndex,
          updates,
          gate: 'G3',
        })
      } catch (error) {
        if (!worktree.reused) {
          await git.run(['worktree', 'unlock', worktree.path], { allowFailure: true }).catch(() => {})
          await git.run(['worktree', 'remove', worktree.path], { allowFailure: true }).catch(() => {})
        }
        throw error
      }
      bindSession(sessions, exec, { id, generation: state.node.generation, worktree: worktree.path, root })
      return {
        ok: true,
        id,
        generation: state.node.generation,
        phase: 'working',
        worktree: worktree.path,
        workRef: state.node.workRef,
        baseOid,
        evidenceRef: gate.ref,
        reused: worktree.reused,
      }
    },
  }
}

/**
 * Remember the Session → node/worktree binding used by the turn/end hook.
 * @param {Map<string, any> | undefined} sessions
 * @param {{ agent?: { id?: unknown } }} exec
 * @param {{ id: string; generation: number; worktree: string; root: string }} binding
 * @returns {void}
 */
function bindSession(sessions, exec, binding) {
  if (sessions === undefined) return
  const sessionId = String(exec.agent?.id ?? '')
  if (sessionId === '') return
  sessions.set(sessionId, binding)
}
