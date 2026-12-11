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
| E4 | 3 presets lead/node/verifier | done (basic) | `cordis.patch.yml`; M2/V4 scope refusal + `node_dispatch` |
| E5 | config snapshot + defaults | partial | `config-store.js` snapshots WISH/AGENTS/gaf.*/specs/docs and generates a minimal `gaf.config.yaml`; no WISH→REQ/ARCH translation yet |
| E6 | GitStore + read-only tools | done | `gaf_status`, `node_status`; unit + integration tests |
| E7 | state tree node/scope/evidence-index | done | `state.js`; integration test reads all three files back |
| E8 | `update-ref --stdin` CAS transaction | done | every create/work/verify/integrate uses one transaction; conflict test |
| E9 | 4-phase state machine | done (basic) | `specified → working → verified → released`; accepted CCR + `node_new_generation` opens N+1 with old refs read-only |
| E10 | spec/scope/coverage + specHash | done (basic) | `node_decompose` G4 coverage gap blocking; `node_governance` CIR/WC; work start auto-G4 |
| E11 | worktree add/lock | done | `worktree.js`; integration test |
| E12 | sparse-checkout scope | done | sparse patterns from `scope.sparse`; integration test |
| E13 | merge-tree integration | done | `node_integrate`; pass + conflict tests |
| E14 | tools/hooks/guard/restrict | partial | role-scoped tools; field-aware synchronous guard with structured denials + `gaf_status` counters; `turn/end` auto-publish + `agent/disposed` cleanup; `agent/created` scope marker/restrict pending |
| E15 | subagent cold start / commons | done (basic) | `commons_*` + `node_dispatch` local cold start + validated scope marker; no scheduler queue/cancel |
| E16 | G6 independent verification + quality | done (basic) | `node_verify` re-runs argv, checks tree hash + dirty tree, embeds `facts_check` in G6; no CIR/WC artifact yet |
| E17 | CCR / recovery / UI | partial | `ccr_submit/approve` + new-generation + `node_recover` + read-only GAF settings tab; CCR inbox/recovery drill pending |
| E18 | UI gate/CCR panels | partial | node/phase/gate-count + CCR inbox live in `settings.plugins.tab`; per-gate evidence links pending |
| E19 | release G7/tag/bundle | partial | local annotated tag + G7 gated by bound `gaf.release.yaml`; no bundle/push/rollback automation |
| E20 | demo/delivery | partial | `scripts/demo.mjs` + P0 acceptance report; install/uninstall regression, Windows/CI pending |

## Next increments

1. **Hook completion** — `agent/created` scope marker and per-role
   `ctx.tools.restrict`; `tools/pre-execute` CCR/ask path.
2. **Real GUI session** — select a GAF preset in a new session and run one
   real model-driven task.
4. **UI completion** — per-gate evidence links and a CCR inbox in the GAF tab;
   visual review in the connected page.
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
