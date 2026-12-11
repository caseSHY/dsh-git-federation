/**
 * `node.release` — G7 local tag, only when the release switch admits it.
 * @module @local/dsh-git-federation/src/tools/node-release
 */

import { fail } from '../errors.js'
import { assertNodeId } from '../model.js'
import { assertReleaseAllowed, parseReleasePolicy, releaseTagRef } from '../release.js'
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
import {
  attachGate,
  buildEvidence,
  commitNodeStateAndRefs,
  loadNode,
  repoContext,
  writeGateEvidence,
} from './gaf-common.js'

const DESCRIPTION = [
  'Release a verified node (G7): check `gaf.release.yaml` enabled/stage, create an annotated local tag `dsh/releases/<version>`, write G7 evidence and advance the node to released.',
  'Never pushes, never forces, and refuses when release.enabled is false or the stage is spike/trial. G6 evidence is preserved; rollback is deleting the local tag and keeping the evidence refs.',
].join(' ')

const PARAMETERS = objectSchema({
  id: stringSchema('Verified node id.', { maxLength: 200 }),
  version: stringSchema('Release version: 0.1.<patch>-alpha.0.', { maxLength: 64 }),
  notes: stringSchema('Release notes stored in the tag message.', { maxLength: 20_000 }),
}, ['id', 'version'])

const OUTPUT_SCHEMA = objectSchema({
  ok: booleanSchema('True when the release tag and node phase were written.'),
  id: stringSchema('Node id.'),
  generation: integerSchema('Generation.'),
  phase: stringSchema('released'),
  version: stringSchema('Release version.'),
  tag: stringSchema('Tag name, e.g. dsh/releases/0.1.2-alpha.0.'),
  tagRef: stringSchema('Full tag ref.'),
  evidenceRef: stringSchema('G7 evidence ref.'),
  stage: stringSchema('beta | production.'),
}, ['ok', 'id', 'generation', 'phase', 'version', 'tag', 'tagRef', 'evidenceRef', 'stage'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createNodeReleaseTool(config) {
  return {
    name: 'node.release',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`Released ${value.id}@${value.generation} as ${value.version} (${value.tagRef})`)
      },
    },
    timeoutMs: config.timeoutMs + 60_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (config.role !== 'A1') fail('SCOPE_DENIED', 'node.release requires the A1 lead preset')
      const input = checkArgs(args, { required: ['id', 'version'], optional: ['notes'] })
      const id = assertNodeId(requireString(input, 'id', { max: 200 }))
      const version = requireString(input, 'version', { max: 64 })
      const notes = optionalString(input, 'notes', { max: 20_000 }) ?? ''
      const { root, git } = await repoContext(config, exec)
      const state = await loadNode(git, id, config.refsNamespace)
      if (state.node.phase !== 'verified') {
        fail('GATE_FAILED', `node ${id} is ${state.node.phase}; release requires verified`, { phase: state.node.phase })
      }
      // The release switch is part of the node's bound config snapshot, not a
      // live file read: rules and execution stay same-sourced.
      const releaseText = await git.readFile(state.node.configRef, 'gaf.release.yaml')
      const policy = parseReleasePolicy(releaseText?.toString('utf8') ?? '', releaseText !== null)
      assertReleaseAllowed(policy, version)
      const tag = `dsh/releases/${version}`
      const tagRef = releaseTagRef(version)
      if (await git.oid(tagRef) !== null) fail('NODE_EXISTS', `release tag already exists: ${tagRef}`)
      const commit = await git.commitOid(state.node.workRef)
      if (commit === null) fail('SPEC_MISMATCH', `work ref is missing: ${state.node.workRef}`)

      const evidence = buildEvidence({
        node: state.node,
        gate: 'G7',
        role: 'A1',
        inputs: { version, stage: policy.stage, workRef: state.node.workRef, commit },
        outputs: { tag, tagRef },
        result: { status: 'pass' },
        quality: { releaseNotes: notes, rollback: 'delete the local tag; evidence refs remain' },
      })
      const gate = await writeGateEvidence(git, {
        node: state.node,
        gate: 'G7',
        evidence,
        report: `G7 release ${id}@${state.node.generation}\nversion: ${version}\nstage: ${policy.stage}\ncommit: ${commit}\ntag: ${tag}`,
      })
      const message = [
        `GAF release ${version}`,
        '',
        `Node-Id: ${id}`,
        `Generation: ${state.node.generation}`,
        `Stage: ${policy.stage}`,
        `Spec-Hash: ${state.node.specHash}`,
        '',
        notes,
      ].join('\n')
      const env = {
        GIT_AUTHOR_NAME: 'GAF Release',
        GIT_AUTHOR_EMAIL: 'gaf-release@local',
        GIT_COMMITTER_NAME: 'GAF Release',
        GIT_COMMITTER_EMAIL: 'gaf-release@local',
      }
      await git.run(['tag', '-a', tag, commit, '-F', '-'], { input: `${message}\n`, env, timeoutMs: config.timeoutMs })
      try {
        const node = {
          ...state.node,
          phase: 'released',
          status: 'active',
          gates: { ...(state.node.gates ?? {}), G7: gate.ref },
          updatedAt: new Date().toISOString(),
        }
        attachGate(node, state.evidenceIndex, 'G7', gate.ref)
        await commitNodeStateAndRefs(git, {
          oldState: state,
          node,
          scope: state.scope,
          evidenceIndex: state.evidenceIndex,
          updates: [gate.update],
          gate: 'G7',
        })
      } catch (error) {
        // The tag is outside refs/dsh and therefore outside the state
        // transaction; remove it so a failed release is reversible.
        await git.run(['tag', '-d', tag], { allowFailure: true }).catch(() => {})
        throw error
      }
      return {
        ok: true,
        id,
        generation: state.node.generation,
        phase: 'released',
        version,
        tag,
        tagRef,
        evidenceRef: gate.ref,
        stage: policy.stage,
      }
    },
  }
}
