/**
 * Test helpers: a disposable repository and direct tool invocation.
 * @module test/helpers/repo
 */

import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { normalizeConfig } from '../../src/config.js'

/**
 * Create a repository with one base commit and a small `src/` tree.
 * @returns {Promise<{ root: string; dispose: () => Promise<void> }>}
 */
export async function makeRepo() {
  const temp = await mkdtemp(path.join(tmpdir(), 'gaf-repo-'))
  const root = await realpath(temp)
  git(root, ['init', '-b', 'main'])
  git(root, ['config', 'user.name', 'GAF Test'])
  git(root, ['config', 'user.email', 'gaf-test@local'])
  await writeFile(path.join(root, 'README.md'), '# fixture\n')
  await mkdir(path.join(root, 'src'), { recursive: true })
  await writeFile(path.join(root, 'src', 'index.js'), 'export const value = 1\n')
  await writeFile(path.join(root, 'src', 'other.js'), 'export const other = 1\n')
  git(root, ['add', '-A'])
  git(root, ['commit', '-m', 'base'])
  return { root, dispose: () => rm(root, { recursive: true, force: true }) }
}

/**
 * Run Git synchronously for fixture setup/assertions.
 * @param {string} root
 * @param {string[]} args
 * @returns {string}
 */
export function git(root, args) {
  return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim()
}

/**
 * A tool execution context for one repository.
 * @param {string} root
 */
export function execFor(root) {
  return {
    signal: undefined,
    agent: { session: { header: { cwd: root } } },
  }
}

/**
 * Build a tool with a role-specific preset config.
 * @param {'A1'|'M2'|'V4'} role
 * @param {string} [factsPath]
 */
export function configFor(role, factsPath = 'facts') {
  return normalizeConfig({ role, factsPath, timeoutMs: 20_000 })
}

/**
 * @param {string} root
 * @param {string} relative
 * @returns {string}
 */
export function at(root, relative) {
  return path.join(root, relative)
}
