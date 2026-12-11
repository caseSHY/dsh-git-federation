/**
 * `gaf.status` — read-only composition and version diagnostic.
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
}, ['schema', 'version', 'role', 'preset', 'root', 'refsNamespace', 'factsPath', 'gitPath', 'platform', 'arch', 'node', 'hasSessionCwd'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createStatusTool(config) {
  return {
    name: 'gaf.status',
    description: 'Report the active GAF role, preset, repository root and CLI paths. Read-only.',
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`GAF ${value.version} · ${value.role} · ${value.preset} · root ${value.root === '' ? '(none)' : value.root}`)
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
        schema: 'gaf.status/0.1',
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
      }
    },
  }
}
