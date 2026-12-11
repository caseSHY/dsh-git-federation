/**
 * `gaf_status` — read-only composition and version diagnostic.
 *
 * Useful in a fresh preset session to confirm which role and repository the
 * plugin resolved without any write.
 *
 * @module @local/dsh-git-federation/src/tools/status
 */

import { VERSION } from '../config.js'
import {
  booleanSchema,
  checkArgs,
  objectSchema,
  resolveRepoRoot,
  stringSchema,
  textContent,
} from './common.js'

const PARAMETERS = objectSchema({}, [], 'No arguments.')

const OUTPUT_SCHEMA = objectSchema({
  schema: stringSchema('Diagnostic schema id.'),
  version: stringSchema('GAF package version.'),
  role: stringSchema('A1 | M2 | V4'),
  preset: stringSchema('Preset id.'),
  root: stringSchema('Resolved repository root, or an empty string when none.'),
  refsNamespace: stringSchema('State ref namespace.'),
  factsPath: stringSchema('factcli executable.'),
  gitPath: stringSchema('Git executable.'),
  platform: stringSchema('process.platform.'),
  arch: stringSchema('process.arch.'),
  node: stringSchema('Node.js version.'),
  hasSessionCwd: booleanSchema('Whether the calling Session supplied a working directory.'),
  guardDenials: {
    type: 'integer',
    description: 'Number of guard denials observed in this preset lifetime.',
  },
  toolCalls: {
    type: 'integer',
    description: 'Number of tool calls observed by the post-execute hook.',
  },
  toolErrors: {
    type: 'integer',
    description: 'Number of observed tool calls that rejected.',
  },
  lastTool: stringSchema('Last observed tool call, or empty.'),
  lastGuard: stringSchema('Last guard denial summary, or empty.'),
}, ['schema', 'version', 'role', 'preset', 'root', 'refsNamespace', 'factsPath', 'gitPath', 'platform', 'arch', 'node', 'hasSessionCwd', 'guardDenials', 'lastGuard', 'toolCalls', 'toolErrors', 'lastTool'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 * @param {ReturnType<typeof import('../guard.js').createGuardStats>} [guardStats]
 * @param {ReturnType<typeof import('../hooks/tools-post-execute.js').createToolStats>} [toolStats]
 */
export function createStatusTool(config, guardStats, toolStats) {
  return {
    name: 'gaf_status',
    description: 'Report the active GAF role, preset, repository root and CLI paths. Read-only.',
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`GAF ${value.version} · ${value.role} · ${value.preset} · root ${value.root === '' ? '(none)' : value.root}${value.guardDenials > 0 ? ` · guard ${value.guardDenials}` : ''}`)
      },
    },
    timeoutMs: 10_000,
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      checkArgs(args, {})
      let root = ''
      const hasSessionCwd = typeof exec.agent?.session?.header?.cwd === 'string'
      try {
        root = await resolveRepoRoot(config, exec)
      } catch {
        root = ''
      }
      return {
        schema: 'gaf_status/0.1',
        version: VERSION,
        role: config.role,
        preset: config.rolePreset,
        root,
        refsNamespace: config.refsNamespace,
        factsPath: config.factsPath,
        gitPath: config.gitPath,
        platform: process.platform,
        arch: process.arch,
        node: process.version,
        hasSessionCwd,
        guardDenials: guardStats?.denials ?? 0,
        lastGuard: guardStats?.last === null || guardStats?.last === undefined
          ? ''
          : `${guardStats.last.tool}/${guardStats.last.pattern} @ ${guardStats.last.at}`,
        toolCalls: toolStats?.calls ?? 0,
        toolErrors: toolStats?.errors ?? 0,
        lastTool: toolStats?.last === null || toolStats?.last === undefined
          ? ''
          : `${toolStats.last.tool} @ ${toolStats.last.at}`,
      }
    },
  }
}
