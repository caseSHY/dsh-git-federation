/**
 * `node.integrate` — parent assembly through `merge-tree` without a worktree.
 *
 * @module @local/dsh-git-federation/src/tools/node-integrate
 */

import { fail } from '../errors.js'
import { assertGeneration, assertNodeId } from '../model.js'
import {
  arraySchema,
  booleanSchema,
  checkArgs,
  integerSchema,
  objectSchema,
  requireString,
  stringSchema,
  textContent,
} from './common.js'
import { commitNodeStateAndRefs, loadNode, repoContext } from './gaf-common.js'
import { messageWithTrailers } from '../state.js'

const DESCRIPTION = [
  'Integrate a verified child work ref into its parent work ref with `git merge-tree --write-tree`.',
  'The merge is committed with the parent and child as parents and the parent work ref advances by CAS; no worktree or index is touched.',
  'A conflict is reported as a blocked result with conflict paths; it writes no node state.',
].join(' ')

const PARAMETERS = objectSchema({
  parent: stringSchema('Parent node id.', { maxLength: 200 }),
  child: stringSchema('Verified child node id.', { maxLength: 200 }),
}, ['parent', 'child'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when the merge was integrated.'),
  conflict: booleanSchema('True when merge-tree reported conflicts.'),
  parent: stringSchema('Parent id.'),
  child: stringSchema('Child id.'),
  generation: integerSchema('Parent generation.'),
  phase: stringSchema('Parent phase after the call.'),
  workRef: stringSchema('Parent work ref.'),
  workTreeHash: stringSchema('Integrated tree hash, or empty on conflict.'),
  commit: stringSchema('Merge commit OID, or empty on conflict.'),
  conflicts: arraySchema(stringSchema('Conflicting path'), 'Conflicting paths.'),
}, ['ok', 'conflict', 'parent', 'child', 'generation', 'phase', 'workRef', 'workTreeHash', 'commit', 'conflicts'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createNodeIntegrateTool(config) {
  return {
    name: 'node.integrate',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        if (!value.ok) {
          return textContent(`Integration blocked for ${value.parent}: ${value.conflicts.join(', ') || 'merge conflict'}`)
        }
        return textContent(`Integrated ${value.child} into ${value.parent}@${value.generation} → ${value.workRef}`)
      },
    },
    timeoutMs: config.timeoutMs + 60_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (config.role !== 'A1' && config.role !== 'M2') {
        fail('SCOPE_DENIED', 'node.integrate requires A1 or M2')
      }
      const input = checkArgs(args, { required: ['parent', 'child'] })
      const parentId = assertNodeId(requireString(input, 'parent', { max: 200 }))
      const childId = assertNodeId(requireString(input, 'child', { max: 200 }))
      if (parentId === childId) fail('INVALID_ARGUMENT', 'a node cannot integrate itself')
      const { git } = await repoContext(config, exec)
      const parent = await loadNode(git, parentId, config.refsNamespace)
      const child = await loadNode(git, childId, config.refsNamespace)
      if (child.node.parent !== parentId) {
        fail('GATE_FAILED', `${childId} is not a direct child of ${parentId}`)
      }
      if (child.node.phase !== 'verified' && child.node.phase !== 'released') {
        fail('GATE_FAILED', `${childId} is ${child.node.phase}; integration requires verified`, { phase: child.node.phase })
      }
      if (parent.node.phase !== 'working') {
        fail('GATE_FAILED', `${parentId} is ${parent.node.phase}; integration requires working`, { phase: parent.node.phase })
      }
      const parentWork = await git.commitOid(parent.node.workRef)
      const childWork = await git.commitOid(child.node.workRef)
      if (parentWork === null) fail('SPEC_MISMATCH', `parent work ref is missing: ${parent.node.workRef}`)
      if (childWork === null) fail('SPEC_MISMATCH', `child work ref is missing: ${child.node.workRef}`)

      const merged = await git.mergeTree(parentWork, childWork)
      if (!merged.ok) {
        return {
          ok: false,
          conflict: true,
          parent: parentId,
          child: childId,
          generation: parent.node.generation,
          phase: parent.node.phase,
          workRef: parent.node.workRef,
          workTreeHash: '',
          commit: '',
          conflicts: merged.conflicts,
        }
      }
      const message = messageWithTrailers(`gaf: integrate ${childId} into ${parentId}`, {
        'Node-Id': parentId,
        Generation: String(parent.node.generation),
        Phase: 'working',
        'Child-Id': childId,
        'Child-Work': childWork,
        'Spec-Hash': parent.node.specHash,
      })
      const mergeCommit = await git.commitTree(merged.treeOid, message, [parentWork, childWork])
      const node = {
        ...parent.node,
        workTreeHash: merged.treeOid,
        children: [...new Set([...(parent.node.children ?? []), childId])],
        updatedAt: new Date().toISOString(),
      }
      await commitNodeStateAndRefs(git, {
        oldState: parent,
        node,
        scope: parent.scope,
        evidenceIndex: parent.evidenceIndex,
        updates: [{ ref: parent.node.workRef, newOid: mergeCommit, oldOid: parentWork, create: false }],
      })
      return {
        ok: true,
        conflict: false,
        parent: parentId,
        child: childId,
        generation: parent.node.generation,
        phase: node.phase,
        workRef: parent.node.workRef,
        workTreeHash: merged.treeOid,
        commit: mergeCommit,
        conflicts: [],
      }
    },
  }
}
