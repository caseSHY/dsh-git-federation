/**
 * `node_spec_freeze` — verify and protect an already-frozen contract.
 *
 * `node_create` freezes the first spec atomically. This tool re-derives the
 * spec hash and refuses to mutate a live generation: a changed contract needs a
 * new generation (CCR), never an in-place edit.
 *
 * @module @local/dsh-git-federation/src/tools/node-spec-freeze
 */

import { fail } from '../errors.js'
import {
  assertGeneration,
  assertNodeId,
  canonicalJson,
  normalizeCoverage,
  normalizeScope,
} from '../model.js'
import { hashFiles } from '../model.js'
import {
  booleanSchema,
  checkArgs,
  integerSchema,
  objectSchema,
  optionalString,
  requireString,
  stringSchema,
  textContent,
} from './common.js'
import { loadNode, repoContext } from './gaf-common.js'
import { assertWishConfirmed } from '../wish-confirmation.js'

const DESCRIPTION = [
  'Verify that a node contract is still exactly the frozen spec.',
  'It re-derives specHash from spec.md + scope.json + coverage.json and compares it with node.json.',
  'A changed contract is rejected: contracts are immutable within a generation; open a new generation through a CCR instead.',
].join(' ')

const PARAMETERS = objectSchema({
  id: stringSchema('Node id.', { maxLength: 200 }),
  generation: integerSchema('Generation to check. Defaults to the node generation.', { minimum: 0 }),
  spec: stringSchema('The spec.md text to compare against the frozen contract.', { maxLength: 400_000 }),
  scope: { type: 'object', additionalProperties: true, description: 'Scope object to compare.' },
  coverage: { type: 'object', additionalProperties: true, description: 'Optional coverage object to compare.' },
}, ['id', 'spec', 'scope'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when the contract matches.'),
  id: stringSchema('Node id.'),
  generation: integerSchema('Generation.'),
  specRef: stringSchema('Frozen spec ref.'),
  specHash: stringSchema('Frozen spec hash.'),
  unchanged: booleanSchema('True when the supplied contract matches.'),
}, ['ok', 'id', 'generation', 'specRef', 'specHash', 'unchanged'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createNodeSpecFreezeTool(config) {
  return {
    name: 'node_spec_freeze',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`${value.id}@${value.generation} frozen at ${value.specHash}`)
      },
    },
    timeoutMs: 30_000,
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const input = checkArgs(args, {
        required: ['id', 'spec', 'scope'],
        optional: ['generation', 'coverage'],
      })
      const id = assertNodeId(requireString(input, 'id', { max: 200 }))
      const { root, git } = await repoContext(config, exec)
      await assertWishConfirmed(root)
      const state = await loadNode(git, id, config.refsNamespace)
      const generation = input.generation === undefined ? state.node.generation : assertGeneration(input.generation)
      if (generation !== state.node.generation) {
        fail('SPEC_MISMATCH', `requested generation ${generation} is not the live generation ${state.node.generation}`)
      }
      const scope = normalizeScope(input.scope, { node: id, generation, worktreeRoot: config.worktreeRoot })
      const coverage = normalizeCoverage(input.coverage, { parent: state.node.parent ?? null, children: state.node.children ?? [] })
      const specText = requireString(input, 'spec', { max: 400_000 })
      const files = [
        { path: 'spec.md', content: specText.endsWith('\n') ? specText : `${specText}\n` },
        { path: 'scope.json', content: canonicalJson(scope) },
        { path: 'coverage.json', content: canonicalJson(coverage) },
      ]
      const specHash = hashFiles(files)
      if (specHash !== state.node.specHash) {
        fail('SPEC_MISMATCH', 'contract differs from the frozen spec; contracts are immutable within a generation', {
          expected: state.node.specHash,
          actual: specHash,
          next: 'submit a CCR; after approval use node_new_generation',
        })
      }
      return {
        ok: true,
        id,
        generation,
        specRef: state.node.specRef,
        specHash,
        unchanged: true,
      }
    },
  }
}
