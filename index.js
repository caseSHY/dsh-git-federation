/**
 * GAF (Git-native Agent Federation) DSH preset plugin.
 *
 * This module is mounted from each of the three `git-federation-*` presets in
 * `cordis.patch.yml`. It registers only role-appropriate model-facing tools in
 * the preset's scope, plus the role prompt. All authoritative state lives in
 * Git refs under `refs/dsh/**`; nothing here is a second source of truth.
 *
 * @module @local/dsh-git-federation
 */

import { normalizeConfig } from './src/config.js'
import { FactsClient } from './src/facts.js'
import { rolePrompt } from './src/prompt.js'
import { createFactsCheckTool } from './src/tools/facts-check.js'
import { createStatusTool } from './src/tools/status.js'

/** Cordis plugin name. */
export const name = 'git-federation'

/** Services this plugin requires. */
export const inject = ['tools', 'systemPrompt']

/**
 * Mount the GAF plugin in one preset scope.
 *
 * @param {import('@deepseek-ai/cordis').Context} ctx preset-scoped Cordis context
 * @param {Record<string, unknown> | undefined} config preset row configuration
 * @returns {void}
 */
export function apply(ctx, config) {
  const cfg = normalizeConfig(config)
  const facts = new FactsClient(cfg)

  ctx.effect(() => ctx.systemPrompt.section({
    name: 'gaf.role',
    order: 300,
    text: rolePrompt(cfg),
  }), 'gaf.prompt.role')

  const tools = [
    createStatusTool(cfg),
    createFactsCheckTool(cfg, facts),
  ]

  for (const definition of tools) {
    ctx.effect(() => ctx.tools.register(definition), `gaf.tool.${definition.name}`)
  }
}
