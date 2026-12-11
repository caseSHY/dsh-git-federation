/**
 * `node_release` — G7 local tag + optional local bundle, gated by policy.
 * @module @local/dsh-git-federation/src/tools/node-release
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import { fail } from '../errors.js'
import { assertNodeId } from '../model.js'
import {
  assertReleaseAllowed,
  hashFile,
  parseReleasePolicy,
  releaseTagName,
  releaseTagRef,
} from '../release.js'
import { resolveInsideRepo, safeRepoPath } from './common.js'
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
  'Release a verified node (G7): check the bound `gaf.release.yaml` (enabled/stage), create an annotated local tag from `tagPattern`, optionally create a local Git bundle and checksum, write G7 evidence and advance the node to released.',
  'Never pushes and never creates a GitHub Release. Refuses when enabled is false, stage is spike/trial, github.release is true, or rollback.required is true without a readable rollback plan.',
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
  tag: stringSchema('Tag name from the configured pattern.'),
  tagRef: stringSchema('Full tag ref.'),
  evidenceRef: stringSchema('G7 evidence ref.'),
  stage: stringSchema('beta | production.'),
  bundlePath: stringSchema('Repository-relative bundle path, or empty when bundle is disabled.'),
  bundleHash: stringSchema('Bundle SHA-256, or empty when bundle is disabled.'),
  rollbackPlan: stringSchema('Rollback plan path, or empty when not required.'),
}, ['ok', 'id', 'generation', 'phase', 'version', 'tag', 'tagRef', 'evidenceRef', 'stage', 'bundlePath', 'bundleHash', 'rollbackPlan'])

/**
 * @param {ReturnType<typeof import('../config.js').normalizeConfig>} config
 */
export function createNodeReleaseTool(config) {
  return {
    name: 'node_release',
    description: DESCRIPTION,
    parameters: PARAMETERS,
    output: {
      schema: OUTPUT_SCHEMA,
      render(_args, value) {
        return textContent(`Released ${value.id}@${value.generation} as ${value.version} (${value.tagRef})`)
      },
    },
    timeoutMs: config.timeoutMs + 120_000,
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (config.role !== 'A1') fail('SCOPE_DENIED', 'node_release requires the A1 lead preset')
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
      const tag = releaseTagName(policy, version)
      const tagRef = releaseTagRef(policy, version)
      if (await git.oid(tagRef) !== null) fail('NODE_EXISTS', `release tag already exists: ${tagRef}`)
      const commit = await git.commitOid(state.node.workRef)
      if (commit === null) fail('SPEC_MISMATCH', `work ref is missing: ${state.node.workRef}`)

      const rollbackPlan = await resolveRollbackPlan(root, policy)
      const bundle = await prepareBundlePath(root, policy, version)
      const tagEnv = {
        GIT_AUTHOR_NAME: 'GAF Release',
        GIT_AUTHOR_EMAIL: 'gaf-release@local',
        GIT_COMMITTER_NAME: 'GAF Release',
        GIT_COMMITTER_EMAIL: 'gaf-release@local',
      }
      const tagMessage = [
        `GAF release ${version}`,
        '',
        `Node-Id: ${id}`,
        `Generation: ${state.node.generation}`,
        `Stage: ${policy.stage}`,
        `Spec-Hash: ${state.node.specHash}`,
        ...(rollbackPlan === '' ? [] : [`Rollback-Plan: ${rollbackPlan}`]),
        '',
        notes,
      ].join('\n')

      let bundleHash = ''
      try {
        await git.run(['tag', '-a', tag, commit, '-F', '-'], {
          input: `${tagMessage}\n`,
          env: tagEnv,
          timeoutMs: config.timeoutMs,
        })
        if (bundle !== null) {
          await fs.mkdir(path.dirname(bundle.absolute), { recursive: true })
          await git.run(['bundle', 'create', bundle.absolute, ...(policy.bundleIncludeNodes ? ['--all'] : [tagRef])], {
            timeoutMs: config.timeoutMs,
          })
          bundleHash = await hashFile(bundle.absolute)
        }
      } catch (error) {
        await cleanupRelease(git, tag, bundle?.absolute)
        throw error
      }

      const evidence = buildEvidence({
        node: state.node,
        gate: 'G7',
        role: 'A1',
        inputs: {
          version,
          stage: policy.stage,
          workRef: state.node.workRef,
          commit,
          tagPattern: policy.tagPattern,
          bundleEnabled: policy.bundleEnabled,
          rollbackRequired: policy.rollbackRequired,
          rollbackPlan,
        },
        outputs: {
          tag,
          tagRef,
          ...(bundle === null ? {} : { bundlePath: bundle.relative, bundleHash }),
        },
        result: { status: 'pass' },
        quality: {
          releaseNotes: notes,
          rollback: rollbackPlan === '' ? 'delete the local tag; evidence refs remain' : `follow ${rollbackPlan}`,
        },
      })
      let gate
      try {
        gate = await writeGateEvidence(git, {
          node: state.node,
          gate: 'G7',
          evidence,
          report: `G7 release ${id}@${state.node.generation}\nversion: ${version}\nstage: ${policy.stage}\ncommit: ${commit}\ntag: ${tag}${bundle === null ? '' : `\nbundle: ${bundle.relative} (${bundleHash})`}${rollbackPlan === '' ? '' : `\nrollback: ${rollbackPlan}`}`,
        })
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
        await cleanupRelease(git, tag, bundle?.absolute)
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
        bundlePath: bundle?.relative ?? '',
        bundleHash,
        rollbackPlan,
      }
    },
  }
}

/**
 * @param {string} root
 * @param {ReturnType<typeof parseReleasePolicy>} policy
 * @returns {Promise<string>}
 */
async function resolveRollbackPlan(root, policy) {
  if (!policy.rollbackRequired) return ''
  if (typeof policy.rollbackPlan !== 'string' || policy.rollbackPlan.trim() === '') {
    fail('GATE_FAILED', 'rollback.required is true but rollback.plan is missing')
  }
  const relative = safeRepoPath('rollback.plan', policy.rollbackPlan)
  const absolute = await resolveInsideRepo(root, relative, 'rollback.plan').catch(() => {
    fail('GATE_FAILED', `rollback plan is not readable: ${relative}`)
  })
  const stat = await fs.stat(absolute).catch(() => undefined)
  if (!stat?.isFile()) fail('GATE_FAILED', `rollback plan is not a readable file: ${relative}`)
  return relative
}

/**
 * @param {string} root
 * @param {ReturnType<typeof parseReleasePolicy>} policy
 * @param {string} version
 * @returns {Promise<{ relative: string; absolute: string } | null>}
 */
async function prepareBundlePath(root, policy, version) {
  if (!policy.bundleEnabled) return null
  const relative = `.dsh/releases/${version}.bundle`
  const absolute = path.resolve(root, relative)
  if (!absolute.startsWith(`${path.resolve(root)}${path.sep}`)) {
    fail('INVALID_PATH', `bundle path escapes the repository: ${relative}`)
  }
  await fs.mkdir(path.dirname(absolute), { recursive: true })
  return { relative, absolute }
}

/**
 * Best-effort rollback of a failed G7 attempt. Evidence refs are never touched.
 * @param {import('../git.js').GitStore} git
 * @param {string} tag
 * @param {string | undefined} bundlePath
 * @returns {Promise<void>}
 */
async function cleanupRelease(git, tag, bundlePath) {
  await git.run(['tag', '-d', tag], { allowFailure: true }).catch(() => {})
  if (bundlePath !== undefined) await fs.rm(bundlePath, { force: true }).catch(() => {})
}
