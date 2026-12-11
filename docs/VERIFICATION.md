# Verification record — 2026-12-12

Environment:

- DSH `@deepseek-ai/dsh` **0.2.2-rc.5** (Desktop, macOS arm64)
- Node.js **26.14.0**
- Git **2.56.1**
- factcli **0.0.11.a**
- Profile: `desktop`; bundle `@local/dsh-git-federation` `0.1.1-alpha.0`
  installed from this workspace and selected in the profile.

## 1. Automated tests

```sh
node --test
```

Result: **40 tests passed, 0 failed**. Coverage of the executable contract:

- config validation and role→preset mapping;
- fake-factcli parsing, `--hook`, missing executable, slot cap;
- `facts.check` happy path, path traversal rejection, unknown arguments,
  missing factcli degradation;
- role-scoped tool registration (A1/M2/V4), guard denial;
- full node flow: `node.create` (parent/child), `node.work.start` (locked
  sparse worktree + G3), `node.work.commit` (CAS), `node.verify`
  (pass/block + G6), `node.integrate` (pass + conflict);
- CCR submit/accept/reject, one-open-CCR rule, non-self approval;
- commons publish/approve, non-self approval, duplicate generation;
- release switch false, beta tag, trial refusal.

## 2. DSH schema acceptance

The installed `@deepseek-ai/dsh-tools` `assertSupportedJsonSchema` accepted all
**24 role-scoped tool registrations** (14 unique definitions) — parameters and
output — across the three roles.
`validateJsonSchemaValue` accepted the live results from create/start/commit/
verify/integrate/status/ccr/release/commons flows. This catches the DSH
schema-subset pitfalls that a plain JSON-Schema linter misses (e.g. `maxLength`
is unsupported).

## 3. Preset activation

A temporary diagnostic bundle (removed afterwards) called the Host
`agentPresets.compositionInventory()` and wrote the result to `/tmp/gaf-diag.json`.
After fixing the required `tool-fs-search.sampleOverCapGlobResults` config:

```
git-federation-lead     broken=None   gaf row fiberState=2 (ACTIVE)
git-federation-node     broken=None   gaf row fiberState=2 (ACTIVE)
git-federation-verifier broken=None   gaf row fiberState=2 (ACTIVE)
```

This proves the three preset rows load the bundle and the GAF plugin activates
in each preset scope under the running Desktop profile.

## 4. Real factcli integration

`facts.check` with the real factcli binary (`$FACTS_BIN`, built from
`github.com/caseSHY/factcli`) against the factcli repository returned:

```json
{
  "state": "consistent",
  "exitCode": 0,
  "summary": { "ok": 11, "drift": 0, "blocked": 0 }
}
```

The tool is read-only; no managed file was changed.

## 5. GitHub

- Repository: <https://github.com/caseSHY/dsh-git-federation>
- Initial skeleton: `f949955`
- Node state machine + evidence: `cd5b921`
- `main` tracks `origin/main`.

## 6. Not yet verified / known limits

- **No live model-driven tool call in a GAF preset** has been recorded yet;
  activation and tool schemas are verified, but a full GUI/headless session
  that calls `node.create`/`node.verify` end-to-end is still a manual/new-session
  check. This is the main remaining verification gap.
- Client UI (node/gate/CCR dashboard) is not implemented.
- New-generation/superseded flow after an accepted CCR is not implemented; the
  decision currently authorizes generation N+1 without creating it.
- Hooks (`agent/created` scope marker, `turn/end` auto-commit) are not
  implemented; `node.work.commit` is the explicit stopgap.
- Windows paths/worktrees are not tested in this environment.
- Release bundle/push/rollback automation is not implemented; G7 is a local
  annotated tag only.
