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
import { createNodeCreateTool } from './src/tools/node-create.js'
import { createNodeIntegrateTool } from './src/tools/node-integrate.js'
import { createNodeSpecFreezeTool } from './src/tools/node-spec-freeze.js'
import { createNodeStatusTool } from './src/tools/node-status.js'
import { createNodeVerifyTool } from './src/tools/node-verify.js'
import { createNodeWorkCommitTool } from './src/tools/node-work-commit.js'
import { createNodeWorkStartTool } from './src/tools/node-work-start.js'
import { createStatusTool } from './src/tools/status.js'

/** Cordis plugin name. */
export const name = 'git-federation'

/** Services this plugin requires. */
export const inject = ['tools', 'systemPrompt']

/**
 * Tools every GAF role gets.
 * @param {ReturnType<typeof normalizeConfig>} config
 * @param {FactsClient} facts
 */
function commonTools(config, facts) {
  return [
    createStatusTool(config),
    createFactsCheckTool(config, facts),
    createNodeStatusTool(config),
  ]
}

/**
 * Role-scoped tools. The preset registration is the permission boundary: a V4
 * preset never registers a write tool, so hiding is not prompt-dependent.
 * @param {ReturnType<typeof normalizeConfig>} config
 */
function roleTools(config) {
  switch (config.role) {
    case 'A1':
      return [
        createNodeCreateTool(config),
        createNodeSpecFreezeTool(config),
        createNodeIntegrateTool(config),
      ]
    case 'M2':
      return [
        createNodeCreateTool(config),
        createNodeWorkStartTool(config),
        createNodeWorkCommitTool(config),
        createNodeIntegrateTool(config),
      ]
    case 'V4':
      return [createNodeVerifyTool(config)]
    default:
      throw new Error(`unknown GAF role: ${config.role}`)
  }
}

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

  const tools = [...commonTools(cfg, facts), ...roleTools(cfg)]
  for (const definition of tools) {
    ctx.effect(() => ctx.tools.register(definition), `gaf.tool.${definition.name}`)
  }
}
