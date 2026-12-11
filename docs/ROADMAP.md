# Roadmap — GAF 0.1.1-alpha.0

> This is the executable slice of the 20-batch plan, not a human calendar.
> Each row advances only on evidence: a ref transaction, a test, or a verified
> artifact. No batch is "done" because time passed.

## Current position

| Batch | Deliverable | State | Evidence |
|---|---|---|---|
| E1 | API baseline (bundle/preset/tools/events) | done | `docs/API-VERIFICATION.md`, live Inspect queries |
| E2 | Git primitive verification + fixture | done | integration tests exercise `update-ref --stdin`, `commit-tree`, `mktree`, `worktree`, `sparse-checkout`, `merge-tree` |
| E3 | bundle + Host plugin entry | done | installed as `@local/dsh-git-federation`; preset rows active |
| E4 | 3 presets lead/node/verifier | done | `cordis.patch.yml`; `plugin_manager` rows `active` |
| E5 | config snapshot + defaults | partial | `config-store.js` snapshots WISH/AGENTS/gaf.*/specs/docs and generates a minimal `gaf.config.yaml`; no WISH→REQ/ARCH translation yet |
| E6 | GitStore + read-only tools | done | `gaf.status`, `node.status`; unit + integration tests |
| E7 | state tree node/scope/evidence-index | done | `state.js`; integration test reads all three files back |
| E8 | `update-ref --stdin` CAS transaction | done | every create/work/verify/integrate uses one transaction; conflict test |
| E9 | 4-phase state machine | partial | `specified → working → verified → released` and `blocked` wired; `superseded`/new-generation flow pending |
| E10 | spec/scope/coverage + specHash | done (basic) | `node.create` freezes spec; `node.spec.freeze` rejects mutation; coverage validated |
| E11 | worktree add/lock | done | `worktree.js`; integration test |
| E12 | sparse-checkout scope | done | sparse patterns from `scope.sparse`; integration test |
| E13 | merge-tree integration | done | `node.integrate`; pass + conflict tests |
| E14 | tools/hooks/guard/restrict | partial | role-scoped tools; synchronous `ctx.tools.guard`; no `agent/created` hook yet |
| E15 | subagent cold start / commons | partial | `commons.publish/approve` with non-self approval; no subagent cold start |
| E16 | G6 independent verification + quality | done (basic) | `node.verify` re-runs argv, checks tree hash + dirty tree, embeds `facts.check` in G6; no CIR/WC artifact yet |
| E17 | CCR / recovery / UI | partial | `ccr.submit/approve` with non-self approval; recovery and UI pending |
| E18 | UI gate/CCR panels | not started | — |
| E19 | release G7/tag/bundle | partial | local annotated tag + G7 gated by bound `gaf.release.yaml`; no bundle/push/rollback automation |
| E20 | demo/delivery | not started | — |

## Next increments

1. **New-generation flow** — after an accepted CCR, create a new
   spec/work generation and supersede the old one without mutating history.
2. **Hooks** — `agent/created` scope marker; `tools/pre-execute` CCR/ask path;
   `session/event` `turn/end` auto-commit (replacing the explicit
   `node.work.commit` stopgap).
3. **Release hardening** — bundle creation/checksum/rollback evidence; still
   never push by default.
4. **Client UI** — read-only node/gate/CCR dashboard using DSH slots and theme
   tokens.
5. **Verification hardening** — G4 coverage/CIR/WC checks; replay/archive
   tests; real factcli G6 fixture in CI.
6. **Cross-platform** — Windows path/worktree tests; CI matrix.

## Completion definition (per batch)

- [ ] Code/config in the bundle; DSH core untouched.
- [ ] New blank session can load the preset.
- [ ] Automated test or reproducible fixture.
- [ ] Evidence/log can locate a failure.
- [ ] Docs/commands match `MODEL.md`.
- [ ] Uninstall keeps `refs/dsh/**` and evidence.
- [ ] No old-version compatibility path.
