/**
 * `commons_publish` — publish a shared asset as a pending commons ref.
 * @module @local/dsh-git-federation/src/tools/commons-publish
 */

import fs from 'node:fs/promises'
import { commonsRef, writeCommonsCommit } from '../commons.js'
import { assertNodeId, sha256Text } from '../model.js'
import { fail } from '../errors.js'
import {
  arraySchema,
  booleanSchema,
  checkArgs,
  integerSchema,
  objectSchema,
  optionalString,
  optionalStringArray,
  requireString,
  resolveInsideRepo,
  stringSchema,
  textContent,
} from './common.js'
import { repoContext } from './gaf-common.js'

const DESCRIPTION = [
  'Publish a shared commons asset (code, schema, config or doc) as a pending ref under refs/dsh/commons/<asset>/<generation>.',
  'The file must stay inside the repository and be at most 1 MiB. Publishing is not approval: a different Session must run commons_approve before consumers may rely on it.',
].join(' ')

const PARAMETERS = objectSchema({
  asset: stringSchema('Dotted asset id, e.g. money-kit.public.', { maxLength: 200 }),
  path: stringSchema('Repository-relative file to publish as the asset content.', { maxLength: 500 }),
  description: stringSchema('What the asset guarantees and who may consume it.', { maxLength: 20_000 }),
  consumers: arraySchema(stringSchema('Consumer id'), 'Optional pinned consumer ids.'),
  generation: integerSchema('Optional explicit generation; defaults to the next one.', { minimum: 1 }),
}, ['asset', 'path', 'description'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when the pending asset ref was created.'),
  asset: stringSchema('Asset id.'),
  generation: integerSchema('Commons generation.'),
  assetRef: stringSchema('refs/dsh/commons/<asset>/<generation>'),
  status: stringSchema('pending'),
  contentHash: stringSchema('sha256:<hex>'),
  commit: stringSchema('Commons commit OID.'),
}, ['ok', 'asset', 'generation', 'assetRef', 'status', 'contentHash', 'commit'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createCommonsPublishTool(config) {
  return {
    name: 'commons_publish',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`Published pending commons ${value.asset}@${value.generation} (${value.assetRef})`)
      },
    },
    timeoutMs: config.timeoutMs + 30_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      const input = checkArgs(args, { required: ['asset', 'path', 'description'], optional: ['generation', 'consumers'] })
      const asset = assertNodeId(requireString(input, 'asset', { max: 200 }))
      const description = requireString(input, 'description', { max: 20_000 })
      const consumers = optionalStringArray(input, 'consumers', { maxItems: 200 })
      const session = String(exec.agent?.id ?? '')
      if (session === '') fail('INVALID_ARGUMENT', 'commons_publish requires an owning agent session')
      const { root, git } = await repoContext(config, exec)
      const filePath = await resolveInsideRepo(root, requireString(input, 'path', { max: 500 }), 'path')
      const content = await fs.readFile(filePath, 'utf8').catch(() => {
        fail('INVALID_ARGUMENT', `commons content is not a readable UTF-8 file: ${input.path}`)
      })
      if (content.includes('\u0000')) fail('INVALID_ARGUMENT', 'commons content must not be binary')
      if (content.length > 1024 * 1024) fail('SCOPE_DENIED', 'commons content is larger than 1 MiB')
      const refs = await git.listRefs(`${config.refsNamespace}/commons/${asset}/`)
      const next = refs.reduce((max, entry) => {
        const match = new RegExp(`/commons/${escapeRegExp(asset)}/(\\d+)$`).exec(entry.ref)
        return match ? Math.max(max, Number(match[1])) : max
      }, 0) + 1
      const generation = input.generation === undefined ? next : Number(input.generation)
      if (!Number.isInteger(generation) || generation < 1) fail('INVALID_ARGUMENT', 'generation must be a positive integer')
      const ref = commonsRef(asset, generation, config.refsNamespace)
      if (await git.oid(ref) !== null) fail('NODE_EXISTS', `commons ref already exists: ${ref}`)
      const contentHash = sha256Text(content)
      const record = {
        schema: 'gaf.commons/0.1',
        asset,
        generation,
        path: requireString(input, 'path', { max: 500 }),
        description,
        consumers: [...new Set(consumers)],
        contentHash,
        status: 'pending',
        publishedBy: config.role,
        publisherSession: session,
        approvedBy: null,
        approverSession: null,
        decisionNote: null,
        at: new Date().toISOString(),
      }
      const written = await writeCommonsCommit(git, record, content)
      await git.updateRefs([{ ref, newOid: written.commit, oldOid: null, create: true }])
      return { ok: true, asset, generation, assetRef: ref, status: 'pending', contentHash, commit: written.commit }
    },
  }
}

function escapeRegExp(text) { return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }
