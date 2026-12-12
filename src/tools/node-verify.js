/**
 * `node_verify` — V4 independent verification and G6 evidence.
 *
 * The verifier gets a fresh checkout of the candidate work ref, runs the
 * advertised replay command without a shell, compares the resulting tree hash,
 * rejects a dirty tracked tree, and writes G6 evidence. A failed verification is
 * retained as block evidence; it never advances the node to verified.
 *
 * @module @local/dsh-git-federation/src/tools/node-verify
 */

import fs from 'node:fs/promises'
import { runCommand } from '../exec.js'
import { fail } from '../errors.js'
import { FactsClient } from '../facts.js'
import { assertGeneration, assertNodeId, sha256Text } from '../model.js'
import { createVerifyWorktree, removeVerifyWorktree } from '../worktree.js'
import {
  arraySchema,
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
  capLog,
  commitNodeStateAndRefs,
  loadNode,
  repoContext,
  writeGateEvidence,
} from './gaf-common.js'

const DESCRIPTION = [
  'Verify a candidate work ref independently (V4): fresh checkout, direct-argv replay command, tree-hash comparison, dirty-tree rejection, and a G6 evidence commit.',
  'Passing advances the node to verified. A failure/conflict keeps phase working, sets status blocked, and stores block evidence; the verifier checkout is kept for diagnosis.',
  'quality must carry the independent review record: readability, duplication, naming.',
].join(' ')

const PARAMETERS = objectSchema({
  id: stringSchema('Node id.', { maxLength: 200 }),
  generation: integerSchema('Optional generation guard; must equal the live generation.', { minimum: 0 }),
  command: arraySchema(stringSchema('One argv element; no shell is used.'), 'Replay command as an argv array, e.g. ["npm","test"].'),
  quality: {
    type: 'object',
    additionalProperties: false,
    description: 'Independent quality record.',
    properties: {
      readability: stringSchema('Readability review result, e.g. "pass" or "3 issues".'),
      duplication: stringSchema('Duplication review result.'),
      naming: stringSchema('Naming review result.'),
    },
    required: ['readability', 'duplication', 'naming'],
  },
  timeoutMs: integerSchema('Replay timeout in ms (defaults to the preset timeout).', { minimum: 1000, maximum: 3600000 }),
  factsPolicy: stringSchema('Fact consistency policy when facts.json5/facts.json exists: block (default), report, or off.', {
    enum: ['block', 'report', 'off'],
    default: 'block',
  }),
}, ['id', 'command', 'quality'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when verification passed.'),
  accepted: booleanSchema('Alias of ok; true only when the candidate is verified.'),
  id: stringSchema('Node id.'),
  generation: integerSchema('Generation.'),
  phase: stringSchema('verified or working.'),
  status: stringSchema('active or blocked.'),
  candidateOid: stringSchema('Candidate work commit.'),
  candidateTree: stringSchema('Candidate tree hash.'),
  exitCode: integerSchema('Replay exit code, or -1 when it could not start.'),
  evidenceRef: stringSchema('G6 evidence ref.'),
  checks: {
    type: 'object',
    additionalProperties: false,
    properties: {
      treeMatch: booleanSchema('The checkout tree equals the candidate tree.'),
      clean: booleanSchema('The tracked worktree stayed clean.'),
      commandPassed: booleanSchema('The replay exited 0.'),
    },
    required: ['treeMatch', 'clean', 'commandPassed'],
  },
  cleanup: stringSchema('removed | kept | failed'),
  factsState: stringSchema('absent | consistent | drift | blocked | unavailable | error'),
}, ['ok', 'accepted', 'id', 'generation', 'phase', 'status', 'candidateOid', 'candidateTree', 'exitCode', 'evidenceRef', 'checks', 'cleanup', 'factsState'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createNodeVerifyTool(config) {
  return {
    name: 'node_verify',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        const verdict = value.ok ? 'verified' : 'blocked'
        const cleanup = value.ok ? '' : '; verifier checkout kept — use node_verify_clean before retry'
        return textContent(`G6 ${verdict}: ${value.id}@${value.generation} tree ${value.candidateTree.slice(0, 12)} · ${value.evidenceRef}${cleanup}`)
      },
    },
    timeoutMs: config.timeoutMs + 120_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (config.role !== 'V4') {
        fail('SCOPE_DENIED', 'node_verify requires the V4 verifier preset')
      }
      const input = checkArgs(args, {
        required: ['id', 'command', 'quality'],
        optional: ['generation', 'timeoutMs', 'factsPolicy'],
      })
      const id = assertNodeId(requireString(input, 'id', { max: 200 }))
      const argv = input.command
      if (!Array.isArray(argv) || argv.length === 0 || argv.some(item => typeof item !== 'string' || item === '')) {
        fail('INVALID_ARGUMENT', 'command must be a non-empty argv array of non-empty strings')
      }
      const quality = input.quality
      if (quality === null || typeof quality !== 'object' || Array.isArray(quality)) {
        fail('INVALID_ARGUMENT', 'quality must be an object')
      }
      for (const key of ['readability', 'duplication', 'naming']) {
        if (typeof quality[key] !== 'string' || quality[key].trim() === '') {
          fail('INVALID_ARGUMENT', `quality.${key} must be a non-empty string`)
        }
      }
      const qualityUnknown = Object.keys(quality).filter(key => !['readability', 'duplication', 'naming'].includes(key))
      if (qualityUnknown.length > 0) fail('INVALID_ARGUMENT', `quality has unknown fields: ${qualityUnknown.join(', ')}`)
      const factsPolicy = input.factsPolicy ?? 'block'
      if (!['block', 'report', 'off'].includes(factsPolicy)) {
        fail('INVALID_ARGUMENT', 'factsPolicy must be block, report, or off')
      }

      const { root, git } = await repoContext(config, exec)
      const state = await loadNode(git, id, config.refsNamespace)
      if (input.generation !== undefined) {
        const generation = assertGeneration(input.generation)
        if (generation !== state.node.generation) {
          fail('SPEC_MISMATCH', `requested generation ${generation} is not the live generation ${state.node.generation}`)
        }
      }
      if (state.node.phase !== 'working') {
        fail('GATE_FAILED', `node ${id} is ${state.node.phase}; verification requires working`, { phase: state.node.phase })
      }
      const candidateOid = await git.commitOid(state.node.workRef)
      if (candidateOid === null) fail('SPEC_MISMATCH', `work ref is missing: ${state.node.workRef}`)
      const candidateTree = await git.treeOid(candidateOid)
      const timeoutMs = input.timeoutMs === undefined ? config.timeoutMs : Number(input.timeoutMs)
      if (!Number.isInteger(timeoutMs) || timeoutMs < 1_000 || timeoutMs > 3_600_000) {
        fail('INVALID_ARGUMENT', 'timeoutMs must be an integer between 1000 and 3600000')
      }

      const verifyPath = await createVerifyWorktree(git, root, state.node, config, candidateOid)
      const result = await runCommand(argv, { cwd: verifyPath, timeoutMs, signal: exec.signal })
      const checkoutTreeResult = await git.runIn(verifyPath, ['rev-parse', 'HEAD^{tree}'], { allowFailure: true })
      const checkoutTree = checkoutTreeResult.exitCode === 0 ? checkoutTreeResult.stdout.trim() : ''
      const statusResult = await git.runIn(verifyPath, ['status', '--porcelain', '--untracked-files=no'], { allowFailure: true })
      const dirty = statusResult.stdout.trim() !== ''
      const treeMatch = checkoutTree === candidateTree
      const factsResult = await checkFacts(config, verifyPath, factsPolicy, exec.signal)
      const factsFailed = factsPolicy === 'block'
        && (factsResult.state === 'drift' || factsResult.state === 'blocked')
      const commandPassed = result.exitCode === 0
      const accepted = commandPassed && treeMatch && !dirty && !factsFailed
      const failedCode = !commandPassed
        ? result.timedOut ? 'VERIFY_TIMEOUT' : result.spawnError === 'ENOENT' ? 'COMMAND_NOT_FOUND' : 'COMMAND_FAILED'
        : !treeMatch ? 'TREE_MISMATCH' : dirty ? 'TREE_DIRTY' : factsResult.state === 'drift' ? 'FACTS_DRIFT' : factsResult.state === 'blocked' ? 'FACTS_BLOCKED' : undefined

      const evidence = buildEvidence({
        node: state.node,
        gate: 'G6',
        role: 'V4',
        command: argv,
        inputs: {
          candidateOid,
          candidateTree,
          workRef: state.node.workRef,
          timeoutMs,
        },
        outputs: {
          exitCode: result.exitCode ?? -1,
          tree: checkoutTree,
          treeMatch,
          clean: !dirty,
          stdoutHash: sha256Text(result.stdout),
          stderrHash: sha256Text(result.stderr),
        },
        result: accepted
          ? { status: 'pass' }
          : { status: 'fail', ...(failedCode === undefined ? {} : { code: failedCode }), reason: failureReason(failedCode) },
        quality: {
          replayCommand: argv.join(' '),
          independentRerun: true,
          readability: quality.readability,
          duplication: quality.duplication,
          naming: quality.naming,
          factsState: factsResult.state,
        },
        facts: factsResult,
      })
      const report = [
        `G6 ${accepted ? 'PASS' : 'FAIL'} ${id}@${state.node.generation}`,
        `candidate: ${candidateOid}`,
        `tree: ${candidateTree}`,
        `command: ${argv.join(' ')}`,
        `exit: ${result.exitCode ?? 'not-started'}${result.timedOut ? ' (timeout)' : ''}`,
        `tree match: ${treeMatch}`,
        `tracked tree clean: ${!dirty}`,
        `facts: ${factsResult.state}`,
        ...(accepted ? [] : [`verifier checkout kept: ${verifyPath}`, `cleanup: node_verify_clean id=${id}${dirty ? ' force=true' : ''}`]),
        ...(failedCode === undefined ? [] : [`failure: ${failedCode}`]),
      ].join('\n')
      const gate = await writeGateEvidence(git, {
        node: state.node,
        gate: 'G6',
        evidence,
        report,
        logs: { 'stdout.txt': capLog(result.stdout), 'stderr.txt': capLog(result.stderr) },
      })

      const node = {
        ...state.node,
        phase: accepted ? 'verified' : state.node.phase,
        status: accepted ? 'active' : 'blocked',
        workTreeHash: candidateTree,
        gates: accepted ? { ...(state.node.gates ?? {}), G6: gate.ref } : state.node.gates,
        updatedAt: new Date().toISOString(),
      }
      const evidenceIndex = {
        ...state.evidenceIndex,
        gates: { ...(state.evidenceIndex.gates ?? {}), G6: gate.ref },
        updatedAt: new Date().toISOString(),
      }
      await commitNodeStateAndRefs(git, {
        oldState: state,
        node,
        scope: state.scope,
        evidenceIndex,
        updates: [gate.update],
        gate: 'G6',
      })

      let cleanup = 'kept'
      if (accepted) {
        const removed = await removeVerifyWorktree(git, root, verifyPath)
        cleanup = removed.removed ? 'removed' : 'failed'
      }
      return {
        ok: accepted,
        accepted,
        id,
        generation: state.node.generation,
        phase: node.phase,
        status: node.status,
        candidateOid,
        candidateTree,
        exitCode: result.exitCode ?? -1,
        evidenceRef: gate.ref,
        checks: { treeMatch, clean: !dirty, commandPassed },
        cleanup,
        factsState: factsResult.state,
      }
    },
  }
}

/**
 * @param {string | undefined} code
 * @returns {string}
 */
function failureReason(code) {
  switch (code) {
    case 'VERIFY_TIMEOUT':
      return 'the replay command timed out'
    case 'COMMAND_NOT_FOUND':
      return 'the replay command could not be started'
    case 'COMMAND_FAILED':
      return 'the replay command exited non-zero'
    case 'TREE_MISMATCH':
      return 'the verified checkout tree does not match the candidate tree'
    case 'TREE_DIRTY':
      return 'the replay modified tracked files in the verification checkout'
    case 'FACTS_DRIFT':
      return 'factcli found drifted facts in the candidate tree'
    case 'FACTS_BLOCKED':
      return 'factcli could not safely decide one or more facts'
    default:
      return 'verification failed'
  }
}


/**
 * Run factcli on the candidate when it declares facts. A missing factcli is
 * reported as unavailable, not treated as drift; the G6 quality record keeps
 * the result either way.
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 * @param {string} verifyPath
 * @param {'block'|'report'|'off'} policy
 * @param {AbortSignal | undefined} signal
 * @returns {Promise<Record<string, any>>}
 */
async function checkFacts(config, verifyPath, policy, signal) {
  if (policy === 'off') return { state: 'off', summary: { ok: 0, drift: 0, blocked: 0 }, slots: [], truncated: false }
  const present = await anyFactsFile(verifyPath)
  if (!present) return { state: 'absent', summary: { ok: 0, drift: 0, blocked: 0 }, slots: [], truncated: false }
  try {
    const result = await new FactsClient(config).check({ cwd: verifyPath, signal })
    return {
      state: result.exitCode === 0 ? 'consistent' : result.exitCode === 1 ? 'drift' : 'blocked',
      summary: result.summary,
      slots: result.slots,
      truncated: result.truncated,
      ...(result.toolVersion === undefined ? {} : { toolVersion: result.toolVersion }),
    }
  } catch (error) {
    const code = error?.code ?? 'FACTCLI_FAILED'
    return {
      state: code === 'FACTCLI_MISSING' ? 'unavailable' : 'error',
      summary: { ok: 0, drift: 0, blocked: 0 },
      slots: [],
      truncated: false,
      error: { code, message: error instanceof Error ? error.message : String(error) },
    }
  }
}

/**
 * @param {string} directory
 * @returns {Promise<boolean>}
 */
async function anyFactsFile(directory) {
  for (const name of ['facts.json5', 'facts.json']) {
    try {
      await fs.access(`${directory}/${name}`)
      return true
    } catch {
      // keep looking
    }
  }
  return false
}
