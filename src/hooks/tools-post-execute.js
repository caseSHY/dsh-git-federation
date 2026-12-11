/**
 * `tools/post-execute` — observe only.
 *
 * Records call/error counts for `gaf_status` without changing the accepted
 * result: it always returns the downstream decision, and rethrows downstream
 * failures unchanged.
 *
 * @module @local/dsh-git-federation/src/hooks/tools-post-execute
 */

/** @returns {{ calls: number; errors: number; byTool: Record<string, number>; last: null | { tool: string; ok: boolean; at: string } }} */
export function createToolStats() {
  return { calls: 0, errors: 0, byTool: {}, last: null }
}

/**
 * @param {ReturnType<typeof createToolStats>} stats
 * @returns {(execution: { name?: string }, result: unknown, next: () => Promise<any>) => Promise<any>}
 */
export function createPostExecuteHook(stats) {
  return async (execution, _result, next) => {
    const tool = typeof execution?.name === 'string' ? execution.name : 'unknown'
    stats.calls += 1
    stats.byTool[tool] = (stats.byTool[tool] ?? 0) + 1
    try {
      const decision = await next()
      stats.last = { tool, ok: true, at: new Date().toISOString() }
      return decision
    } catch (error) {
      stats.errors += 1
      stats.last = { tool, ok: false, at: new Date().toISOString() }
      throw error
    }
  }
}
