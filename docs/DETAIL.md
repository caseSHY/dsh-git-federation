# GAF preset bundle — detail

## What it does

`dsh-git-federation` is a DeepSeek Harness bundle for the GAF
(Git-native Agent Federation) architecture. It adds three preset-mode Agents,
each with a distinct contract-level role, and the Host-side plumbing that keeps
node state on Git refs instead of a private database.

- **Lead (A1)** — turns a WISH into specs, freezes a generation, decomposes a
  parent into children, approves commons, and can release only when the release
  switch is enabled.
- **Node (M2)** — implements one frozen spec inside its own worktree; returns a
  work ref plus reproducible evidence.
- **Verifier (V4)** — independently re-runs the candidate and writes the G6
  evidence; never edits implementation files.

## Current capability

This alpha currently registers:

- `gaf_status` — read-only composition diagnostic;
- `facts_check` — read-only factcli consistency check, the fact-consistency
  evidence input;
- `gaf_bootstrap` / `wish_confirm` — WISH → 愿望复述/模块图/变更协议，并记录人类/P0 确认；
- `node_create`, `node_spec_freeze`, `node_decompose`, `node_governance`, `node_change_plan`,
  `node_new_generation`, `node_status`, `node_work_start`, `node_work_commit`,
  `node_verify`, `node_verify_clean`, `node_integrate`, `node_release`, `node_recover`, `node_scope`,
  `node_dispatch` — the
  Git-ref node state machine: spec freeze, G4 coverage gap blocking, CIR/Wish
  Coverage records, isolated worktree, work ref CAS, independent G6
  verification with factcli evidence, `merge-tree` parent assembly, read-only
  restart recovery, scoped internal-preset cold start, and a
  release-switch-gated G7 local tag;
- `ccr_submit` / `ccr_approve` — contract change requests with non-self
  approval and a decision that only authorizes a new generation;
- `commons_publish` / `commons_approve` — shared assets in separately governed
  refs with non-self approval.

`wish_confirm` records the confirmer/channel/hash; it is an audit artifact, not
an identity service, and A1 cannot self-confirm. When `docs/WISH-RESTATEMENT.md`
exists, `node_create`/`node_spec_freeze` require a matching confirmation record. `node_change_plan` records a
refactor or public change as G4 `change-plan.json`; refactor requires
`publicDelta=none`, public change requires `specDiff`/consumers/contract tests.

The role boundary is physical: the V4 preset does not register a write tool,
the M2 preset does not register a release/approve tool, and A1 does not
register implementation tools. A synchronous guard rejects direct
`refs/dsh/**`, `.git/` and worktree access from the general-purpose tools.
When a Session has started a node worktree, a `turn/end` hook publishes its
changes automatically (clean turns are no-ops); the explicit
`node_work_commit` remains available for a checkpoint.
Hooks and the Client dashboard are tracked in [ROADMAP.md](ROADMAP.md); this
page states only capabilities that have been implemented and tested.

## Dashboard

After installing and refreshing the page, open **Settings → Plugins → GAF**.
Paste an absolute repository path and press **Refresh**. The tab calls the
host-only `GET /gaf/status?root=...` route and renders a read-only table of
nodes, generations, phases, gates and ref counts. It offers no write action.

## Usage

Select a `GAF Lead`, `GAF Node`, or `GAF Verifier` preset in a new session. Ask
for a status first:

```text
Run gaf_status and tell me which role/repository is active.
```

Then use `facts_check` before claiming fact consistency:

```text
Run facts_check for the files we edited and report drift/blocked slots.
```

A minimal node flow in one repository:

```text
Lead:   Run node_create for demo with this spec/scope, then node_spec_freeze.
Node:   Run node_work_start for demo; edit the files; run node_work_commit.
Verifier: Run node_verify for demo with ["npm","test"] and the quality record.
Lead:   Run node_integrate with parent and child ids.
Lead:   (if enabled) Run node_release with 0.1.<patch>-alpha.0.
```

G7 is local-only: the configured `tagPattern`, optional local Git bundle and
checksum, and an optional rollback plan are recorded in G7 evidence. It never
pushes and rejects `github.release: true`.

Contract conflicts use `ccr_submit` (implementer) and `ccr_approve` (a different
A1 Session). An accepted decision authorizes generation N+1; `node_new_generation`
creates the new spec/work refs, G1 evidence and `supersedes`, leaving every old
generation ref readable. Shared assets use `commons_publish` and
`commons_approve` (again a different Session).

`refs/dsh/nodes/<id>` is the state; the worktree is the only place to write
implementation files; a failed G6 keeps block evidence and does not advance the
node.

## Limits

- Start with a **new empty session**: the preset is recorded at session start;
  existing sessions keep their composition.
- No compatibility layer: this bundle targets the current DSH bundle/preset
  system and Git ≥ 2.40. Legacy `presets/<id>/preset.yml` directories are not
  read.
- `facts_check` is read-only. It never runs `facts sync`; fixing drift is a
  write operation owned by the repository owner.
- No production SLA; the architecture is experimental and may make breaking
  changes between `0.1.x-alpha.0` generations.
