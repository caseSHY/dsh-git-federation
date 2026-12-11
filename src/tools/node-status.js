/**
 * `node.status` — read-only node state and ref listing.
 * @module @local/dsh-git-federation/src/tools/node-status
 */

import { assertNodeId } from '../model.js'
import { fail } from '../errors.js'
import { readNodeState } from '../state.js'
import {
  arraySchema,
  booleanSchema,
  checkArgs,
  integerSchema,
  objectSchema,
  optionalString,
  stringSchema,
  textContent,
} from './common.js'
import { repoContext } from './gaf-common.js'

const DESCRIPTION = [
  'Read GAF node state from refs/dsh/nodes/<id> (phase, generation, spec/work refs, gates).',
  'Omit id to list every node ref in the repository. Read-only; it never creates or advances a ref.',
].join(' ')

const PARAMETERS = objectSchema({
  id: stringSchema('Node id. Omit to list all node refs.', { maxLength: 200 }),
  limit: integerSchema('Maximum nodes to list when id is omitted (1-100).', { minimum: 1, maximum: 100, default: 50 }),
}, [], 'Read one node or list nodes.')

const NODE_SHAPE = {
  type: 'object',
  additionalProperties: true,
  description: 'node.json plus its ref and commit OID.',
}

const OUTPUT_SCHEMA = objectSchema({
  nodes: arraySchema(NODE_SHAPE, 'Matching nodes (at most one when id is given).'),
  truncated: booleanSchema('True when more refs existed than the requested limit.'),
}, ['nodes', 'truncated'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createNodeStatusTool(config) {
  return {
    name: 'node.status',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        if (value.nodes.length === 0) return textContent('No GAF nodes found.')
        const lines = value.nodes.map(node => `${node.id}@${node.generation} ${node.phase}/${node.status}`)
        return textContent(lines.join('\n'))
      },
    },
    timeoutMs: 30_000,
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const input = checkArgs(args, { optional: ['id', 'limit'] })
      const { git } = await repoContext(config, exec)
      const id = optionalString(input, 'id', { max: 200 })
      if (id !== undefined) {
        assertNodeId(id)
        const state = await readNodeState(git, id, config.refsNamespace)
        return {
          nodes: [{
            ...state.node,
            ref: state.ref,
            oid: state.oid,
            scope: state.scope,
            evidenceIndex: state.evidenceIndex,
          }],
          truncated: false,
        }
      }
      const limit = input.limit === undefined ? 50 : Number(input.limit)
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        fail('INVALID_ARGUMENT', 'limit must be an integer between 1 and 100')
      }
      const refs = await git.listRefs(`${config.refsNamespace}/nodes/`)
      const selected = refs.slice(0, limit)
      const nodes = []
      for (const entry of selected) {
        const node = await git.readJson(entry.oid, 'node.json')
        if (node === null) continue
        nodes.push({ ...node, ref: entry.ref, oid: entry.oid })
      }
      return { nodes, truncated: refs.length > selected.length }
    },
  }
}
