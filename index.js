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
import { createAgentCreatedHook } from './src/hooks/agent-created.js'
import { createTurnEndHook } from './src/hooks/turn-end.js'
import { createStatusRoute } from './src/host-route.js'
import { FactsClient } from './src/facts.js'
import { createGuard, createGuardStats } from './src/guard.js'
import { rolePrompt } from './src/prompt.js'
import { createCcrApproveTool } from './src/tools/ccr-approve.js'
import { createCommonsApproveTool } from './src/tools/commons-approve.js'
import { createCommonsPublishTool } from './src/tools/commons-publish.js'
import { createCcrSubmitTool } from './src/tools/ccr-submit.js'
import { createFactsCheckTool } from './src/tools/facts-check.js'
import { createGafBootstrapTool } from './src/tools/gaf-bootstrap.js'
import { createNodeChangePlanTool } from './src/tools/node-change-plan.js'
import { createWishConfirmTool } from './src/tools/wish-confirm.js'
import { createNodeCreateTool } from './src/tools/node-create.js'
import { createNodeDecomposeTool } from './src/tools/node-decompose.js'
import { createNodeDispatchTool } from './src/tools/node-dispatch.js'
import { createNodeGovernanceTool } from './src/tools/node-governance.js'
import { createNodeIntegrateTool } from './src/tools/node-integrate.js'
import { createNodeNewGenerationTool } from './src/tools/node-new-generation.js'
import { createNodeRecoverTool } from './src/tools/node-recover.js'
import { createNodeScopeTool } from './src/tools/node-scope.js'
import { createNodeReleaseTool } from './src/tools/node-release.js'
import { createNodeSpecFreezeTool } from './src/tools/node-spec-freeze.js'
import { createNodeStatusTool } from './src/tools/node-status.js'
import { createNodeVerifyCleanTool } from './src/tools/node-verify-clean.js'
import { createNodeVerifyTool } from './src/tools/node-verify.js'
import { createNodeWorkCommitTool } from './src/tools/node-work-commit.js'
import { createNodeWorkStartTool } from './src/tools/node-work-start.js'
import { createStatusTool } from './src/tools/status.js'
import { createPostExecuteHook, createToolStats } from './src/hooks/tools-post-execute.js'

/** Cordis plugin name. */
export const name = 'git-federation'

/** Services this plugin requires. */
export const inject = ['tools', 'systemPrompt']

/**
 * Tools every GAF role gets.
 * @param {ReturnType<typeof normalizeConfig>} config
 * @param {FactsClient} facts
 */
function commonTools(config, facts, guardStats, toolStats) {
  return [
    createStatusTool(config, guardStats, toolStats),
    createFactsCheckTool(config, facts),
    createNodeStatusTool(config),
    createNodeRecoverTool(config),
  ]
}

/**
 * Role-scoped tools. The preset registration is the permission boundary: a V4
 * preset never registers a write tool, so hiding is not prompt-dependent.
 * @param {ReturnType<typeof normalizeConfig>} config
 */
function roleTools(config, sessions, getSubagents) {
  switch (config.role) {
    case 'A1':
      return [
        createGafBootstrapTool(config),
        createWishConfirmTool(config),
        createNodeCreateTool(config),
        createNodeWorkStartTool(config, sessions),
        createNodeScopeTool(config),
        createNodeDispatchTool(config, getSubagents),
        createNodeChangePlanTool(config),
        createNodeSpecFreezeTool(config),
        createNodeDecomposeTool(config),
        createNodeGovernanceTool(config),
        createNodeNewGenerationTool(config),
        createNodeIntegrateTool(config),
        createNodeReleaseTool(config),
        createCcrSubmitTool(config),
        createCcrApproveTool(config),
        createCommonsPublishTool(config),
        createCommonsApproveTool(config),
      ]
    case 'M2':
      return [
        createNodeCreateTool(config),
        createNodeChangePlanTool(config),
        createNodeDecomposeTool(config),
        createNodeWorkStartTool(config, sessions),
        createNodeWorkCommitTool(config),
        createNodeIntegrateTool(config),
        createCcrSubmitTool(config),
        createCommonsPublishTool(config),
      ]
    case 'V4':
      return [createNodeVerifyTool(config), createNodeVerifyCleanTool(config)]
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

  // The Host row exists only to own the read-only dashboard route. It must
  // never register tools, prompts or hooks: the three preset rows do that.
  if (cfg.mode === 'host') {
    const webServer = ctx.get('webServer')
    const connection = ctx.get('connection')
    // Fail closed: without the Web carrier and its trust fence there is no
    // dashboard route to expose.
    if (webServer === undefined || connection === undefined) return
    ctx.effect(() => webServer.register({
      kind: 'exact',
      path: '/gaf/status',
      handler: createStatusRoute(cfg, connection),
    }), 'gaf.route.status')
    return
  }

  const facts = new FactsClient(cfg)
  const sessions = new Map()
  const guardStats = createGuardStats()
  const toolStats = createToolStats()
  const getSubagents = () => (typeof ctx.get === 'function' ? ctx.get('subagents') : ctx.subagents)
  const getWorkingDirectory = () => (typeof ctx.get === 'function' ? ctx.get('workingDirectory') : ctx.workingDirectory)

  ctx.effect(() => ctx.systemPrompt.section({
    name: 'gaf.role',
    order: 300,
    text: rolePrompt(cfg),
  }), 'gaf.prompt.role')

  const tools = [...commonTools(cfg, facts, guardStats, toolStats), ...roleTools(cfg, sessions, getSubagents)]
  for (const definition of tools) {
    ctx.effect(() => ctx.tools.register(definition), `gaf.tool.${definition.name}`)
  }

  ctx.effect(() => ctx.tools.guard(createGuard(guardStats)), 'gaf.guard')
  ctx.effect(() => ctx.on('tools/post-execute', createPostExecuteHook(toolStats)), 'gaf.hook.tools-post-execute')
  ctx.effect(() => ctx.on('agent/created', createAgentCreatedHook(cfg, sessions, getWorkingDirectory)), 'gaf.hook.agent-created')
  ctx.effect(() => ctx.on('session/event', createTurnEndHook(cfg, sessions)), 'gaf.hook.turn-end')
  ctx.effect(() => ctx.on('agent/disposed', payload => {
    sessions.delete(String(payload.agent.id))
  }), 'gaf.hook.agent-disposed')
}
