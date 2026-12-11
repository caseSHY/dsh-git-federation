/**
 * Direct argv execution for verification commands (never a shell).
 * @module @local/dsh-git-federation/src/exec
 */

import { execFile } from 'node:child_process'

const MAX_BUFFER = 8 * 1024 * 1024

/**
 * @param {readonly string[]} argv
 * @param {{ cwd: string; timeoutMs: number; signal?: AbortSignal }} options
 * @returns {Promise<{ exitCode: number | null; stdout: string; stderr: string; timedOut: boolean; spawnError?: string }>}
 */
export function runCommand(argv, options) {
  if (!Array.isArray(argv) || argv.length === 0 || argv.some(item => typeof item !== 'string' || item === '')) {
    throw new Error('command must be a non-empty argv array of non-empty strings')
  }
  return new Promise((resolve) => {
    execFile(argv[0], argv.slice(1), {
      cwd: options.cwd,
      timeout: options.timeoutMs,
      maxBuffer: MAX_BUFFER,
      signal: options.signal,
      windowsHide: true,
      env: { ...process.env, NO_COLOR: '1', CI: '1' },
    }, (error, stdout, stderr) => {
      const timedOut = error?.killed === true || error?.code === 'ETIMEDOUT'
      const spawnError = error?.code === 'ENOENT' ? 'ENOENT' : undefined
      resolve({
        exitCode: typeof error?.code === 'number' ? error.code : spawnError === undefined ? (error ? 1 : 0) : null,
        stdout: stdout ?? '',
        stderr: `${stderr ?? ''}${error && !timedOut && spawnError === undefined && typeof error.code !== 'number' ? error.message : ''}`,
        timedOut,
        ...(spawnError === undefined ? {} : { spawnError }),
      })
    })
  })
}
