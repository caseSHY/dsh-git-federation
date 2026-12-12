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

Result: **90 tests passed, 0 failed**. Coverage of the executable contract:

- config validation and role→preset mapping;
- fake-factcli parsing, `--hook`, missing executable, slot cap;
- `facts_check` happy path, path traversal rejection, unknown arguments,
  missing factcli degradation;
- role-scoped tool registration (A1/M2/V4), guard denial;
- host-mode route registration and `/gaf/status` read-only snapshot/rejection paths;
- wish confirmation/change-plan G4 evidence; WCR enforced on node_create/node_spec_freeze;
- failed G6 checkout cleanup: keep → `node_verify_clean` → retry; force limited to verifier checkout;
- internal preset scope: `node_scope` marker, `agent/created` rejection/injection,
  `node_dispatch` activation spec, marker exclusion from publish;
- guard regression matrix: document bodies, quoted shell data, raw plumbing,
  worktree mutations, protected redirects, force/bypass flags, read-only Git
  access, structured denials and counters;
- full node flow: `node_create` (parent/child), `node_work_start` (locked
  sparse worktree + G3), `node_work_commit` (CAS), `node_verify`
  (pass/block + G6), `node_integrate` (pass + conflict);
- CCR submit/accept/reject, one-open-CCR rule, non-self approval;
- commons publish/approve, non-self approval, duplicate generation;
- release switch false, beta tag, trial refusal; release tagPattern, local
  bundle + SHA-256, and rollback.plan enforcement;
- accepted-CCR new-generation: refuses without authorization, opens N+1,
  inherits the old work commit, keeps old spec/G6 refs readable, and records
  `supersedes`;
- `turn/end` hook: completed turn auto-publishes dirty worktree; clean turn,
  blocked turn and `autoCommitOnTurnEnd: false` are no-ops.

## 1.1 Tool-name normalization

A live GAF session failed with `Invalid 'tools[1].name'` because the
architecture's dotted names are not accepted by the DeepSeek tools API. All
model-facing names now match `^[a-zA-Z0-9_-]+$` (for example `node_create`,
`facts_check`, `gaf_status`). The architecture names remain documentation-only;
no dual names are registered. This is verified by the registration test and by
enumerating all 15 names against the pattern.

## 2. DSH schema acceptance

The installed `@deepseek-ai/dsh-tools` `assertSupportedJsonSchema` accepted all
**39 role-scoped tool registrations** (24 unique definitions) — parameters and
output — across the three roles.
`validateJsonSchemaValue` accepted the live results from create/start/commit/
verify/integrate/status/ccr/release/commons/new-generation/decompose/governance/recover/scope/dispatch/bootstrap/wish-confirm/change-plan flows. This catches the DSH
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

`facts_check` with the real factcli binary (`$FACTS_BIN`, built from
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

## 6. Live DSH agent-loop call (mock model)

A disposable headless profile (`gaf-e2e`, removed afterwards) mounted this
bundle globally with role A1 and pointed the DeepSeek Messages provider at a
local mock server. The mock returned one `tool_use` block for `node_create`
(first request) and a final text (second request). The real DSH agent loop
executed the tool:

```jsonl
{"type":"tool_call","callId":"toolu_mock_create","tool":"node_create","input":{"id":"e2e.node","spec":"# e2e node...","scope":{"read":["src"],"write":["src"]}}}
{"type":"tool_result","callId":"toolu_mock_create","status":"completed","result":"Created e2e.node@1 (specified); spec sha256:936e..."}
{"type":"final","reason":{"kind":"completed"},"text":"GAF node_create executed successfully."}
```

The call created the actual refs in a disposable repository:

```text
refs/dsh/config/1
refs/dsh/evidence/e2e.node/1/G1
refs/dsh/nodes/e2e.node
refs/dsh/specs/e2e.node/1
refs/dsh/work/e2e.node/1
```

`node.json` was readable with `phase: specified`, `gates.G1`, `specHash`,
`workRef`, and `configRef`. A separate run called `gaf_status` and rendered
`GAF 0.1.1-alpha.0 · A1 · git-federation-lead · root /private/tmp`.

This verifies the DSH tool pipeline (registration → model schema → tool call
execution → result rendering → next step) with the plugin, **not** the quality
of a real model's reasoning. The mock server and test profile are not part of
the repo.

## 6.1 Live guard verification

A disposable headless profile mounted the bundle and a mock model invoked the
real `write` tool:

- `/tmp/gaf-guard-e2e/docs/README.md` with body `refs/dsh/specs/** MKTREE` →
  `status: completed`, file created;
- `/tmp/gaf-guard-e2e/.dsh/worktrees/x/file` → `status: error`,
  `GAF_SCOPE_DENIED` with `field=file_path`, `pattern=.dsh worktrees`,
  `matchedText`, `offset` and `hint`; the file was not created.

The headless profile, mock server and repository were removed afterwards.

## 6.2 Live subagent cold start

A disposable headless profile mounted the A1 plugin globally and registered a
`git-federation-node` preset, then drove a mock model through the real
`node_dispatch` tool. The spawned child session recorded:

- `working-directory/change` to `.dsh/worktrees/dispatch.node/1`;
- `agent/inbox/spliced` with `GAF scope: node=dispatch.node generation=1 ...`;
- child preset system prompt (`GAF-NODE-CHILD`) and `completed` result.

Parent tool result: `M2 dispatch.node@1: completed`. The temporary profile,
repository and mock server were removed afterwards.

## 7. Client dashboard

The client half registered a `settings.plugins.tab` occupant:

```json
{"registrant":"WC","id":"gaf","order":55,"priority":0,"active":true}
```

The Host row `gaf-host` is active and owns exactly one exact route,
`GET /gaf/status?root=<absolute repo>`. It now calls
`connection.requestRejection` before reading Git; a live unauthenticated
request returns `401 {"code":"UNAUTHORIZED"}` instead of data. It is unit-tested
for 200 snapshot, 401 rejection, 400 missing/relative root and 405 wrong
method, and performs no writes. Visual rendering of the tab has **not** been
reviewed in a connected page; only the live slot registration and bundle
syntax were verified.

UI review fixes applied: real `--dsw-alias-*` tokens and state colors; input
label/hint, idle empty state, dynamic Load/Refresh, `aria-busy`/live status,
table caption/`scope`, date fallback; abort/timeout plus stale snapshot
retention; bounded-concurrency node reads; 5xx for internal Git failures;
bilingual client dictionaries and a Chinese detail page.

## 8. Not yet verified / known limits

- No real-LLM reasoning test in a GAF preset; the mock run above proves the
  plumbing, and the preset roster is active, but a human should still select
  `GAF Lead` in a new session and run one real task.
- `agent/created` scope marker and per-role `ctx.tools.restrict` are not
  implemented. The `turn/end` auto-publish handler is unit-tested and the
  listener is registered in the live preset (diagnostic showed `broken=None`),
  but no real session has yet produced a `turn/end` after a worktree mutation;
  a human should confirm that path in a real GAF session.
- Visual review of the GAF settings tab is pending (tokens, focus rings,
  light/dark, 390/760 px widths, two-tab vs single-tab fallback).
- Windows paths/worktrees are not tested in this environment.
- Release bundle/push/rollback automation is not implemented; G7 is a local
  annotated tag only.
