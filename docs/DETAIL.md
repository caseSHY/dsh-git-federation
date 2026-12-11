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

- `gaf.status` — read-only composition diagnostic;
- `facts.check` — read-only factcli consistency check, the fact-consistency
  evidence input.

The `node.*`/`ccr.*` tools and the ref state machine are being implemented in
the milestones tracked by [ROADMAP.md](ROADMAP.md); this page states only
capabilities that have been implemented and unit-tested.

## Usage

Select a `GAF Lead`, `GAF Node`, or `GAF Verifier` preset in a new session. Ask
for a status first:

```text
Run gaf.status and tell me which role/repository is active.
```

Then use `facts.check` before claiming fact consistency:

```text
Run facts.check for the files we edited and report drift/blocked slots.
```

## Limits

- Start with a **new empty session**: the preset is recorded at session start;
  existing sessions keep their composition.
- No compatibility layer: this bundle targets the current DSH bundle/preset
  system and Git ≥ 2.40. Legacy `presets/<id>/preset.yml` directories are not
  read.
- `facts.check` is read-only. It never runs `facts sync`; fixing drift is a
  write operation owned by the repository owner.
- No production SLA; the architecture is experimental and may make breaking
  changes between `0.1.x-alpha.0` generations.
