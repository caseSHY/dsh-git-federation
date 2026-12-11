/**
 * `facts.check` — the factcli tool GAF consumes as consistency evidence.
 *
 * The tool is read-only: it runs `facts check` and returns the structured
 * decision. It never runs `facts sync` or rewrites a facts file, so it can be
 * called from any GAF role without widening write scope.
 *
 * @module @local/dsh-git-federation/src/tools/facts-check
 */

import path from 'node:path'
import { GafError } from '../errors.js'
import {
  arraySchema,
  booleanSchema,
  checkArgs,
  integerSchema,
  objectSchema,
  optionalString,
  optionalStringArray,
  resolveInsideRepo,
  resolveRepoRoot,
  safeRepoPath,
  stringSchema,
  textContent,
  truncate,
} from './common.js'

const DESCRIPTION = [
  'Check that every managed fact is byte-identical across files with factcli.',
  'Read-only: it runs `facts check` and returns ok/drift/blocked slots; it never edits files.',
  'Use it on the session repository or a node worktree before claiming consistency or attaching evidence.',
  'Exit codes: 0 consistent, 1 drift, 2 blocked (factcli could not safely decide).',
].join(' ')

const PARAMETERS = objectSchema({
  paths: arraySchema(
    stringSchema('Repository-relative file or directory to limit the check.', { maxLength: 500 }),
    'Optional bounded paths. Omit to check every managed target.',
  ),
  fact: arraySchema(
    stringSchema('Fact key to limit the check, e.g. app.version.'),
    'Optional fact keys. Omit to check every fact.',
  ),
  config: stringSchema('Repository-relative facts file, e.g. facts.json5. Defaults to factcli discovery.'),
  cwd: stringSchema('Repository-relative working directory, e.g. a node worktree. Defaults to the repo root.'),
  hook: booleanSchema('Use the pre-commit hook form: no output when consistent, one decision line otherwise.', { default: false }),
}, [], 'factcli consistency check.')

const OUTPUT_SCHEMA = objectSchema({
  state: stringSchema('consistent | drift | blocked | unavailable | error', {
    enum: ['consistent', 'drift', 'blocked', 'unavailable', 'error'],
  }),
  ok: booleanSchema('True only when the check is consistent.'),
  exitCode: integerSchema('factcli exit code: 0 consistent, 1 drift, 2 blocked, -1 unavailable.'),
  command: arraySchema(stringSchema('argv element'), 'The exact argv used, without a shell.'),
  summary: objectSchema({
    ok: integerSchema('Consistent slots.'),
    drift: integerSchema('Slots that differ and can be safely synchronized.'),
    blocked: integerSchema('Slots factcli could not safely decide.'),
  }, ['ok', 'drift', 'blocked']),
  slots: arraySchema({ type: 'object', additionalProperties: true }, 'Bounded factcli slot records.'),
  truncated: booleanSchema('True when slots were omitted from the result.'),
  decision: { type: 'object', additionalProperties: true, description: 'factcli --hook decision, when present.' },
  toolVersion: stringSchema('factcli version reported by check --json.'),
  hint: stringSchema('Next step for the model.'),
  error: objectSchema({
    code: stringSchema('Stable GAF error code.'),
    message: stringSchema('Human-readable failure.'),
  }, ['code', 'message']),
}, ['state', 'ok', 'exitCode', 'command', 'summary', 'slots', 'truncated'])

/** @type {Record<string, unknown>} */
const EMPTY_SUMMARY = { ok: 0, drift: 0, blocked: 0 }

/**
 * Register the `facts.check` definition.
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 * @param {import('../facts.js').FactsClient} facts
 */
export function createFactsCheckTool(config, facts) {
  return {
    name: 'facts.check',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        const summary = value.summary
        const counts = `${summary.ok} ok, ${summary.drift} drift, ${summary.blocked} blocked`
        if (value.state === 'consistent') return textContent(`facts.check: consistent (${counts}).`)
        if (value.state === 'drift') return textContent(`facts.check: drift (${counts}). ${value.hint ?? ''}`.trim())
        if (value.state === 'blocked') return textContent(`facts.check: blocked (${counts}). ${value.hint ?? ''}`.trim())
        return textContent(`facts.check: ${value.state}. ${value.hint ?? value.error?.message ?? ''}`.trim())
      },
    },
    timeoutMs: config.timeoutMs + 10_000,
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const input = checkArgs(args, {
        optional: ['paths', 'fact', 'config', 'cwd', 'hook'],
      })
      const root = await resolveRepoRoot(config, exec)
      const cwdArg = optionalString(input, 'cwd')
      const cwd = cwdArg === undefined ? root : await resolveInsideRepo(root, cwdArg, 'cwd')
      const paths = optionalStringArray(input, 'paths', { maxItems: 500 }).map(item => safeRepoPath('paths[]', item))
      const factKeys = optionalStringArray(input, 'fact', { maxItems: 500 })
      const configArg = optionalString(input, 'config')
      const configPath = configArg === undefined
        ? undefined
        : path.join(root, safeRepoPath('config', configArg))

      try {
        if (input.hook === true) {
          const result = await facts.hook({ cwd, signal: exec.signal })
          return fromHookResult(result)
        }
        const result = await facts.check({
          cwd,
          configPath,
          signal: exec.signal,
          ...(paths.length === 0 ? {} : { paths }),
          ...(factKeys.length === 0 ? {} : { facts: factKeys }),
        })
        const state = result.exitCode === 0 ? 'consistent' : result.exitCode === 1 ? 'drift' : 'blocked'
        return {
          state,
          ok: state === 'consistent',
          exitCode: result.exitCode,
          command: result.command,
          summary: result.summary,
          slots: result.slots,
          truncated: result.truncated,
          ...(result.toolVersion === undefined ? {} : { toolVersion: result.toolVersion }),
          hint: hintFor(state),
        }
      } catch (error) {
        return unavailable(error, config, exec)
      }
    },
  }
}

/**
 * @param {{ ok: boolean; exitCode: number; decision?: Record<string, unknown> }} result
 */
function fromHookResult(result) {
  const decision = result.decision
  const blocked = decision?.decision === 'block'
  const state = result.ok ? 'consistent' : blocked ? (decision?.code === 'drift' ? 'drift' : 'blocked') : 'blocked'
  return {
    state,
    ok: result.ok,
    exitCode: result.exitCode,
    command: ['facts', 'check', '--hook'],
    summary: EMPTY_SUMMARY,
    slots: [],
    truncated: false,
    ...(decision === undefined ? {} : { decision }),
    hint: hintFor(state),
  }
}

/**
 * @param {string} state
 * @returns {string}
 */
function hintFor(state) {
  if (state === 'consistent') return 'No action; keep the slot report as evidence.'
  if (state === 'drift') return 'Report the drifted slots; fixing them is a write operation owned by the repo owner (facts sync).'
  return 'Inspect slots[].hint and report the blocked slot; do not guess a replacement value.'
}

/**
 * Turn a missing/broken factcli into a normal, actionable tool result.
 * @param {unknown} error
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 * @param {{ signal?: AbortSignal }} exec
 */
function unavailable(error, config, exec) {
  const cause = error instanceof Error ? error.message : String(error)
  const gaf = error instanceof GafError ? error : undefined
  return {
    state: gaf?.code === 'FACTCLI_MISSING' ? 'unavailable' : 'error',
    ok: false,
    exitCode: -1,
    command: [config.factsPath, 'check', '--json'],
    summary: EMPTY_SUMMARY,
    slots: [],
    truncated: false,
    error: {
      code: gaf?.code ?? 'FACTCLI_FAILED',
      message: truncate(cause, 1_000),
    },
    hint: gaf?.code === 'FACTCLI_MISSING'
      ? 'factcli is not installed or factsPath is wrong. Install https://github.com/caseSHY/factcli or point the preset config at its binary.'
      : `factcli could not complete: ${truncate(cause, 500)}`,
    ...(exec.signal?.aborted === true ? { state: 'error', ok: false } : {}),
  }
}
