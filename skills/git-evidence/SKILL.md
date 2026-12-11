---
name: git-evidence
description: Use when a GAF node must be implemented, integrated, verified or released — worktree isolation, work refs, merge-tree integration, evidence commits, gate decisions, and recovery from refs.
---

# GAF Git evidence

The engineering sentence is the whole rule:

> **Ref 即状态，Worktree 即边界，Generation 即契约，Evidence 即放行。**

## Ref layout

```text
refs/dsh/config/<revision>
refs/dsh/nodes/<id>
refs/dsh/specs/<id>/<generation>
refs/dsh/work/<id>/<generation>
refs/dsh/evidence/<id>/<generation>/<gate>
refs/dsh/ccr/<id>/<seq>
refs/dsh/releases/<version>
refs/dsh/commons/<asset>/<generation>
```

- Only `refs/dsh/**` holds GAF state. Never write `refs/heads/*` or `refs/tags/*`
  as node state; never delete an evidence ref.
- State advances through one `update-ref --stdin` transaction with
  `start/prepare/commit`. The old OID is part of the update; a mismatch aborts
  the whole transaction. There is no force path.
- A failed transaction leaves no half state. CAS conflict → re-read, recompute,
  retry at most 3 times.

## Node state tree

```text
node.json            # id/parent/children/generation/phase/status/specRef/specHash/workRef/gates/ccr
scope.json           # read/write/readonly/deny/worktree/sparse
evidence.index.json  # gate → evidenceRef
```

`git log refs/dsh/nodes/<id>` is the event log (trailers: `Node-Id`,
`Generation`, `Phase`, `Gate`, `Spec-Hash`, `Evidence`).

## Worktree

- One worktree per node/generation: `.dsh/worktrees/<id>/<generation>`.
- Create detached at the node base, restrict sparse-checkout to scope + public,
  then lock it with a reason.
- Implementers write only in their worktree. Never touch the main working tree.
- Verification uses a separate `.dsh/verify/<id>/<generation>` checkout of the
  candidate; compare its tree hash and re-run the replay command.
- Clean up only worktrees this tool created; never `--force` a dirty worktree.

## Gates

| Gate | Check | Evidence |
|---|---|---|
| G0 | role/scope/tool capability | scope binding |
| G1 | node/spec/generation/base | `G1` |
| G2 | minimal context injected | `G2` |
| G3 | worktree/sparse/spec read-only | `G3` |
| G4 | spec/coverage/CIR/WC | `G4` |
| G5 | CAS/protected refs/evidence chain | `G5` |
| G6 | independent rerun + quality record | `G6` |
| G7 | release switch + tag/bundle/push | `G7` |

A gate passes only when its evidence ref exists. The node ref advance and the
evidence ref share the same transaction. No waiver, no downgrade: a failing
gate blocks.

## Evidence commit

```text
evidence.json   # schema, node, generation, gate, command, environment,
                # inputs, outputs, verifier, time, quality
report.txt      # human-readable
logs/           # optional
```

`quality` must include `replayCommand`, `independentRerun: true`, readability,
duplication and naming. A failed rerun is retained as block evidence; it is not
deleted.

## Release

`gaf.release.yaml` `enabled` is the only switch. `false` → G6 is the end;
`spike`/`trial` never tag. `true` and `beta|production` → G7 with notes, bundle
check and rollback evidence. Reversibility before speed.
