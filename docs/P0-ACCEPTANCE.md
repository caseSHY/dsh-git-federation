# P0 验收记录

对照：`人机架构设计-DSH预设模式插件开发计划/08-测试与验收.md`。
执行：`node --test`（当前 **90 tests, 0 failed**）。

| ID | 用例 | 结果 | 证据 |
|---|---|---|---|
| P0-01 | 状态树/字段 | PASS | `test/integration/node-flow.test.js`；`src/state.js` |
| P0-02 | spec 双轨 + coverage 缺口阻断 | PASS | `test/integration/governance.test.js`；`coverageGaps` + G4 |
| P0-03 | worktree/sparse 隔离 | PASS | `node-flow`、`governance` worktree 断言 |
| P0-04 | CAS 冲突 | PASS | `test/integration/cas.test.js` |
| P0-05 | merge-tree 冲突 | PASS | `node-flow` conflict 用例 |
| P0-06 | evidence 同事务 | PASS | `node-flow` G6 + evidence updateRefs |
| P0-07 | release 关闭 | PASS | `test/integration/release.test.js` |
| P0-08 | 重启恢复 | PASS | `test/integration/governance.test.js` / `node_recover` |
| P0-09 | Commons ref | PASS | `test/integration/commons.test.js` |
| P0-10 | Hook/上下文 | PASS (basic) | `agent-created` scope/inject；`tools/post-execute` observe-only；`test/unit/post-execute.test.js` |
| P0-11 | CIR 概念完整性 | PASS (tool) | `node_governance` concept-review G4；governance test |
| P0-12 | Wish Coverage | PASS (tool) | `node_governance` wish-coverage G4；缺 acceptance 拒绝 |
| P0-13 | Evidence Quality | PASS | `node_verify` quality + replay；node-flow |
| P0-14 | Release Stage | PASS | release tests：trial/spike 不打 tag，beta 需 G7/rollback plan |

## 愿望/变更补充（W1/W3/W4）

- `wish_confirm` 记录人类/P0 确认；A1 自签被拒；有 restatement 时 `node_create`/`node_spec_freeze` 强制校验。
- `node_change_plan` 记录重构/公共变更计划；公共变更强制 specDiff/consumers/contractTests。
- 对应测试 `test/integration/wish-confirm.test.js`、`test/integration/change-plan.test.js`。

## 维护性补充（M1）

- `node_verify` 失败保留 checkout；`node_verify_clean`（V4）清理后重验；
  测试 `test/integration/verify-clean.test.js` 覆盖失败→保留→清理→重验、脏 checkout force。
- 该用例属于 WP16/M1，不混入 P0 14 条计数。

## 未覆盖/说明

- P0-10 的 `ctx.tools.restrict` 角色隐藏仍由“注册即权限”实现，没有额外的动态
  restrict hook；P0-10 要求的 post-execute 不改语义与 agent.inject 已满足。
- 真实 DSH 预设冷启动的端到端（`node_dispatch`）尚未在真实模型会话中跑通；
  当前用 fake subagents 激活 spec 测试 + 真实 Git/G4/G6 测试。
- Windows/CI 矩阵、安装/卸载残留回归仍属于 E20 交付项。

## 复现

```sh
cd /Users/ownfile/Documents/allyouneed/dsh-git-federation
node --test
ELECTRON_RUN_AS_NODE=1 "/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness" \
  scripts/validate-dsh-schemas.mjs
npm run demo
```
