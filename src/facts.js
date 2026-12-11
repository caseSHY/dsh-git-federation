/**
 * factcli adapter: deterministic fact consistency as GAF evidence.
 *
 * GAF decides what should be done; the Agent decides how to understand and
 * execute it; factcli proves that the agreed facts are byte-identical in every
 * managed file. This module never mutates GAF node state and never rewrites a
 * facts file: `check` is read-only, and `sync` is intentionally not exposed by
 * the default `facts.check` tool.
 *
 * Protocol: https://github.com/caseSHY/factcli — `check --json`, exit 0/1/2;
 * `--hook` prints one decision line only when the tree is not consistent.
 *
 * @module @local/dsh-git-federation/src/facts
 */

import { execFile } from 'node:child_process'
import { GafError } from './errors.js'

const MAX_BUFFER = 8 * 1024 * 1024

/**
 * Run one factcli invocation without a shell.
 * @param {string} executable
 * @param {readonly string[]} argv
 * @param {{ cwd: string; timeoutMs: number; signal?: AbortSignal }} options
 * @returns {Promise<{ exitCode: number; stdout: string; stderr: string }>}
 */
function execFacts(executable, argv, options) {
  return new Promise((resolve, reject) => {
    execFile(executable, argv, {
      cwd: options.cwd,
      timeout: options.timeoutMs,
      maxBuffer: MAX_BUFFER,
      signal: options.signal,
      windowsHide: true,
      env: { ...process.env, NO_COLOR: '1' },
    }, (error, stdout, stderr) => {
      if (error) {
        if (typeof error.code === 'number') {
          // factcli uses 1 (drift) and 2 (blocked) as ordinary decisions.
          resolve({ exitCode: error.code, stdout: stdout ?? '', stderr: stderr ?? '' })
          return
        }
        if (error.code === 'ENOENT') {
          reject(new GafError('FACTCLI_MISSING', `factcli executable not found: ${executable}`, {
            executable,
            hint: 'Install factcli (https://github.com/caseSHY/factcli) or set factsPath in the GAF preset config.',
          }))
          return
        }
        if (error.killed === true || error.code === 'ETIMEDOUT') {
          reject(new GafError('TIMEOUT', `factcli timed out after ${options.timeoutMs}ms`, { executable }))
          return
        }
        reject(new GafError('FACTCLI_FAILED', `factcli failed: ${error.message}`, { executable, argv }))
        return
      }
      resolve({ exitCode: 0, stdout: stdout ?? '', stderr: stderr ?? '' })
    })
  })
}

/**
 * Thin, testable factcli client.
 */
export class FactsClient {
  /**
   * @param {ReturnType<typeof import('./config.js').normalizeConfig>} config
   */
  constructor(config) {
    this.config = config
  }

  /**
   * Probe factcli capabilities.
   * @param {{ cwd: string; signal?: AbortSignal }} options
   * @returns {Promise<Record<string, unknown>>}
   */
  async describe(options) {
    const result = await execFacts(this.config.factsPath, ['describe', '--json'], {
      cwd: options.cwd,
      timeoutMs: Math.min(this.config.timeoutMs, 30_000),
      signal: options.signal,
    })
    return this.#parseJson(result, 'describe')
  }

  /**
   * Run `facts check --json` against a repository.
   * @param {{ cwd: string; paths?: readonly string[]; facts?: readonly string[]; configPath?: string; signal?: AbortSignal }} request
   * @returns {Promise<{
   *   ok: boolean; exitCode: number; command: string[];
   *   summary: { ok: number; drift: number; blocked: number };
   *   slots: Array<Record<string, unknown>>; truncated: boolean; toolVersion?: string;
   * }>}
   */
  async check(request) {
    const argv = ['check', '--json']
    if (request.configPath) argv.push('--config', request.configPath)
    if ((request.paths ?? []).length > 0) argv.push('--paths', ...request.paths)
    if ((request.facts ?? []).length > 0) argv.push('--fact', ...request.facts)
    const result = await execFacts(this.config.factsPath, argv, {
      cwd: request.cwd,
      timeoutMs: this.config.timeoutMs,
      signal: request.signal,
    })
    const parsed = this.#parseJson(result, 'check')
    const slots = Array.isArray(parsed.slots) ? parsed.slots : []
    const summary = parsed.summary ?? {
      ok: slots.filter(slot => slot.state === 'ok').length,
      drift: slots.filter(slot => slot.state === 'drift').length,
      blocked: slots.filter(slot => slot.state === 'blocked').length,
    }
    return {
      ok: result.exitCode === 0,
      exitCode: result.exitCode,
      command: [this.config.factsPath, ...argv],
      summary: {
        ok: Number(summary.ok ?? 0),
        drift: Number(summary.drift ?? 0),
        blocked: Number(summary.blocked ?? 0),
      },
      slots: slots.slice(0, this.config.maxFactsSlots),
      truncated: slots.length > this.config.maxFactsSlots,
      ...(typeof parsed.version === 'string' ? { toolVersion: parsed.version } : {}),
    }
  }

  /**
   * Run the factcli pre-commit hook form. A non-empty stdout is one decision.
   * @param {{ cwd: string; signal?: AbortSignal }} request
   * @returns {Promise<{ ok: boolean; exitCode: number; decision?: Record<string, unknown> }>}
   */
  async hook(request) {
    const result = await execFacts(this.config.factsPath, ['check', '--hook'], {
      cwd: request.cwd,
      timeoutMs: this.config.timeoutMs,
      signal: request.signal,
    })
    const line = result.stdout.trim()
    if (line === '') return { ok: true, exitCode: result.exitCode }
    try {
      return { ok: result.exitCode === 0, exitCode: result.exitCode, decision: JSON.parse(line) }
    } catch {
      throw new GafError('CLI_PARSE', 'factcli --hook emitted a non-JSON decision', {
        stdout: line.slice(0, 500),
      })
    }
  }

  /**
   * @param {{ exitCode: number; stdout: string; stderr: string }} result
   * @param {string} operation
   * @returns {Record<string, any>}
   */
  #parseJson(result, operation) {
    const text = result.stdout.trim()
    if (text === '') {
      throw new GafError('CLI_PARSE', `factcli ${operation} produced no JSON`, {
        exitCode: result.exitCode,
        stderr: result.stderr.slice(0, 1_000),
      })
    }
    try {
      return JSON.parse(text)
    } catch {
      throw new GafError('CLI_PARSE', `factcli ${operation} output is not valid JSON`, {
        exitCode: result.exitCode,
        stdout: text.slice(0, 1_000),
        stderr: result.stderr.slice(0, 1_000),
      })
    }
  }
}
