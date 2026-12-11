# API verification — E1 baseline

Verified against the **running** installation, not an unrelated checkout:

- DSH `@deepseek-ai/dsh` **0.2.2-rc.5** (Desktop, macOS arm64)
- Electron Node **26.14.0**
- Git **2.56.1**
- gh **2.106.1**
- factcli **0.0.11.a** (`facts describe --json`)

The design documents (2026-12-11) name some APIs that changed or are not
events. This table records the actual current contract; the implementation uses
only the "Verified" column.

## Bundle and presets

| Design item | Verified current API | Evidence |
|---|---|---|
| `package.json` `dsh.bundle.patch` | `"dsh": { "bundle": { "patch": "./cordis.patch.yml" } }` | `dsh-doc` skill `references/host-plugin.md` |
| Preset declaration row | Loader row `id: preset-<id>`, `name: '@deepseek-ai/dsh-agent-preset'`, `config: { id, name?, description?, order?, plugins[] }` | `@deepseek-ai/dsh-web-app/presets/minimal.patch.yml`; `@deepseek-ai/dsh-agent-preset/README.md` |
| Preset child entries | Ordinary Cordis entries; `!!js` allowed; `cordis:group` allowed | shipped preset patch |
| Legacy preset directory | Not read (`$DSH_HOME/.agent-presets/<id>/` is dead) | `references/compositions.md` |

**Decision:** declare presets only through the bundle patch; do not write
`presets/<id>/preset.yml` or edit the profile by hand.

## Host plugin

| Design item | Verified current API | Evidence |
|---|---|---|
| Host entry | `export function apply(ctx, config)` (or a service class default export); `export const inject = [...]`; optional `Config` | `references/host-plugin.md`; `@deepseek-ai/dsh-persona/src/index.ts` |
| Scoped prompt section | `ctx.systemPrompt.section({ name, order, text })`; registration is scoped to the calling context | `cordis_inspect_query` Host `Service.systemPrompt`; `dsh-persona` |
| Tool registration | `ctx.tools.register(definition)`; scoped tools shadow globals; duplicates in one layer fail | `cordis_inspect_query` Host `Service.tools`; `dsh-tools/README.md` |
| Tool definition | `{ name, description, parameters, output: { schema, render }, execute(args, exec) }`; `parameters` is the wire JSON Schema, `defineTool` only compiles/validates | `@deepseek-ai/dsh-tools/src/schema.ts` (`defineTool`, `projectToolSchema`) |
| Argument validation | The registry does **not** validate raw definitions; `defineTool` wraps execution with `validateJsonSchemaValue`. A raw definition must validate itself. | `dsh-tools/src/schema.ts` |
| Output validation | `tools/pipeline` validates the output value against `tool.output.schema` | `dsh-tools/src/pipeline.ts` |
| Guard | `ctx.tools.guard(syncGuard)`; monotonic synchronous denial after pre-execute policy | `Service.tools`; `references/practices.md` |
| Restrict | `ctx.tools.restrict({ allow?, deny? })`; applies to the calling Agent scope; scoped registrations stay visible | `Service.tools` |
| Agent context | `agent.ctx` is the agent-scoped Cordis context; `agent.session.header.cwd` is the Session working directory; `agent.inject(message)` queues next-step context | `dsh-agent/src/runtime-types.ts`; `references/practices.md` |
| Service cleanup | `ctx.effect(() => registration(), 'label')`; `agent.ctx.effect(...)` for agent-local registrations | `dsh-persona/src/index.ts`; `references/practices.md` |

## Events and durable turn boundary

| Design item | Verified current API | Evidence |
|---|---|---|
| `agent/created` | `serial`; `'agent/created'(this: Scoped<Agent>, payload: { agent, source, signal? })`; throwing fails creation | `cordis_inspect_query` Host `Event.agent/created` |
| `agent/disposed` | `emit`; `payload: { agent }` | Host Event catalog |
| `tools/pre-execute` | `waterfall`; `(exec, next) => Promise<PreToolDecision>` | Host Event catalog |
| `tools/post-execute` | `waterfall`; `(exec, result, next) => Promise<PostToolDecision>` | Host Event catalog |
| `turn/end` | **Not a Host event.** It is a durable Session event (`SessionEventMap['turn/end']`), observed through `session/event` or a projection. | `cordis_inspect_query` Host `Service.agentPresets` referenced `SessionEventMap` |
| `agent.inject` | **Not an event.** It is a method on `Agent`: `agent.inject(message)` queues model-facing context for a later step. | `dsh-agent/src/runtime-types.ts`; `references/practices.md` |
| `ctx.tools.guard` sync | Confirmed synchronous; must not await | `Service.tools.guard` signature; `references/practices.md` |

**Decision:** the runtime uses `agent/created`, `tools/pre-execute`,
`tools/post-execute`, `tools/result`, and `session/event` (for `turn/end`), not
the obsolete names. `agent.inject()` is called on the Agent, not registered as
an event.

## Utility services

| Need | Verified API | Evidence |
|---|---|---|
| Git/facts process | `node:child_process.execFile` is available to Host plugins; DSH also exposes `ctx.subprocess.spawn({ argv, cwd, stdio, graceMs, signal })` | `Service.subprocess`; `dsh-git-panel` uses `subprocess.spawn` |
| Session cwd | `exec.agent.session.header.cwd`; `ctx.workingDirectory.get(session)` | `dsh-agent/src/runtime-types.ts`; `Service.workingDirectory` |
| Agent preset identity | `ctx.agentPresets.composedPreset(agent.ctx)`; `presetForSession(session)` | `Service.agentPresets` |
| Client UI | slots via Client plugin; not implemented in this milestone | `references/ui-plugin.md` |

## Go / No-Go

**GO** for the preset bundle path: all required extension points are present and
live. The three preset rows can mount a scoped plugin, register tools/prompts,
and observe `agent/created`.

**Deferred with evidence:**

- `agent.ctx.effect` cleanup is documented and used in a later milestone; the
  current tools are preset-scoped and therefore cleaned up with the preset.
- Client UI (dashboard/gate matrix) requires a Client half and is deferred to
  the P4 milestone.
- Subagent-driven cold-start sessions and scope markers are deferred to P3.

## Reproduce

```sh
printf '%s\n' "$DSH_PROFILE" "$DSH_INSTALL_DIR" "$DSH_NODE_EXECUTABLE"
git --version
node --version
gh --version
facts describe --json
```

Inspection calls used: `cordis_inspect_list`; `cordis_inspect_query` Host
`Service.tools`, `Service.systemPrompt`, `Service.agentPresets`,
`Service.subprocess`, and Host `Event.agent/created` / the Event catalog.

## Model-facing tool name constraint

DeepSeek rejects tools whose `name` does not match `^[a-zA-Z0-9_-]+$`. A live
GAF request failed with:

```text
Invalid 'tools[1].name': string does not match pattern.
Expected a string that matches the pattern '^[a-zA-Z0-9_-]+$'
```

The architecture's logical names use dots (`node.create`, `facts.check`).
The plugin's runtime names therefore use underscores (`node_create`,
`facts_check`, ...) and the guard allows the `node_`, `facts_`, `gaf_`, `ccr_`
and `commons_` prefixes. This is a naming normalization, not a compatibility
layer: only the underscore names are registered.
