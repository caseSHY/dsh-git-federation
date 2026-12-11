/**
 * Stable GAF error codes shared by tools and tests.
 * @module @local/dsh-git-federation/src/errors
 */

/** Stable error code → retry hint. */
export const ERROR_CODES = Object.freeze({
  NODE_NOT_FOUND: false,
  NODE_EXISTS: false,
  CAS_CONFLICT: true,
  GATE_FAILED: false,
  SCOPE_DENIED: false,
  MERGE_CONFLICT: false,
  SPEC_MISMATCH: false,
  CLI_VERSION: false,
  CLI_AUTH: false,
  CLI_PARSE: false,
  TIMEOUT: true,
  FACTCLI_MISSING: false,
  FACTCLI_FAILED: false,
  INVALID_ARGUMENT: false,
  INVALID_PATH: false,
  GIT_FAILED: false,
  UNAVAILABLE: false,
})

/** A GAF error carrying a stable code and optional detail. */
export class GafError extends Error {
  /**
   * @param {keyof typeof ERROR_CODES} code
   * @param {string} message
   * @param {Record<string, unknown>} [details]
   */
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'GafError'
    this.code = code
    this.details = details
  }

  /** @returns {{ code: string; message: string; retryable: boolean; details: Record<string, unknown> }} */
  toJSON() {
    return {
      code: this.code,
      message: this.message,
      retryable: ERROR_CODES[this.code] ?? false,
      details: this.details,
    }
  }
}

/**
 * Throw a coded error.
 * @param {keyof typeof ERROR_CODES} code
 * @param {string} message
 * @param {Record<string, unknown>} [details]
 * @returns {never}
 */
export function fail(code, message, details) {
  throw new GafError(code, message, details)
}
