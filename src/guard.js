/**
 * Synchronous ref/path guard.
 *
 * The GAF tools are the only supported writers of `refs/dsh/**`, `.git`
 * metadata and node worktrees. This guard runs for every tool call in a GAF
 * preset and rejects direct access from the general-purpose tools (`bash`,
 * `edit`, `write`, search, ...). It is a monotonic denial: no later policy can
 * turn it back into permission.
 *
 * @module @local/dsh-git-federation/src/guard
 */

const ALLOWED_PREFIXES = ['node_', 'facts_', 'gaf_', 'ccr_', 'commons_']

/** Patterns that indicate a direct state-boundary write. */
const DENY_PATTERNS = [
  { re: /refs\/dsh\//i, label: 'refs/dsh/**' },
  { re: /refs\/(?:heads|tags)\//i, label: 'refs/heads/** or refs/tags/**' },
  { re: /\.git[\\/]/i, label: '.git/' },
  { re: /\.dsh[\\/](?:worktrees|verify)[\\/]/i, label: '.dsh worktrees' },
  { re: /\b(?:update-ref|commit-tree|mktree)\b/i, label: 'raw Git plumbing' },
  { re: /(?:^|\s)--force(?:\s|$)/i, label: '--force' },
  { re: /(?:^|\s)--no-verify(?:\s|$)/i, label: '--no-verify' },
]

/**
 * Build the guard for one preset.
 * @returns {(execution: { name: string; arguments: unknown }) => undefined | { reason: string; info: { name: string; code: string; reason: string } }}
 */
export function createGuard() {
  return (execution) => {
    const name = execution?.name
    if (typeof name !== 'string' || ALLOWED_PREFIXES.some(prefix => name.startsWith(prefix))) {
      return undefined
    }
    const text = safeStringify(execution.arguments)
    for (const pattern of DENY_PATTERNS) {
      if (pattern.re.test(text)) {
        const reason = `GAF guard: ${name} may not access ${pattern.label}; use the GAF node/facts tools instead`
        return { reason, info: { name: 'GAF_SCOPE_DENIED', code: 'SCOPE_DENIED', reason } }
      }
    }
    return undefined
  }
}

/**
 * Stringify arbitrary model arguments without throwing or invoking getters.
 * @param {unknown} value
 * @returns {string}
 */
function safeStringify(value) {
  try {
    return JSON.stringify(value) ?? ''
  } catch {
    return String(value)
  }
}
