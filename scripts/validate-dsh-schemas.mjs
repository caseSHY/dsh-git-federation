/**
 * Validate every model-facing tool schema against the running DSH installation.
 *
 * Run with the DSH Electron executable as Node (it can read app.asar):
 *   ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" scripts/validate-dsh-schemas.mjs
 *
 * Plain Node cannot read the packaged DSH installation, so this is a
 * development check, not part of `node --test`.
 */
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const installDir = process.env.DSH_INSTALL_DIR
if (!installDir) {
  console.error('DSH_INSTALL_DIR is not set; run this with the DSH runtime.')
  process.exit(2)
}
let dshTools
try {
  dshTools = require(require.resolve('@deepseek-ai/dsh-tools', { paths: [installDir] }))
} catch (error) {
  console.error(`cannot resolve @deepseek-ai/dsh-tools from ${installDir}: ${error.message}`)
  process.exit(2)
}
const { assertSupportedJsonSchema } = dshTools
const { apply } = await import(new URL('../index.js', import.meta.url).href)

function makeCtx() {
  const tools = []
  const ctx = {
    effect(callback) { return callback() },
    tools: {
      register(definition) { tools.push(definition); return () => {} },
      guard() { return () => {} },
    },
    systemPrompt: { section() { return () => {} } },
    on() { return () => {} },
  }
  return { ctx, tools }
}

let registrations = 0
const unique = new Set()
for (const role of ['A1', 'M2', 'V4']) {
  const { ctx, tools } = makeCtx()
  apply(ctx, { role })
  for (const tool of tools) {
    assertSupportedJsonSchema(tool.parameters)
    assertSupportedJsonSchema(tool.output.schema)
    unique.add(tool.name)
    registrations++
  }
}
console.log(`validated ${registrations} role-scoped tool schemas (${unique.size} unique) against ${fileURLToPath(new URL('../index.js', import.meta.url))}`)
