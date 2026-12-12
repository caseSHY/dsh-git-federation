# 开发完成度审计 — 2026-12-12

对照：`人机协作架构设计/`、`人机架构设计-DSH预设模式插件开发计划/`（E1–E20，P0-01–P0-14）。

## 总览

| 批次 | 状态 | 证据 / 剩余 |
|---|---|---|
| E1 API 核实 | done | `docs/API-VERIFICATION.md`、Inspect 查询 |
| E2 Git 原语/fixture | done | integration：update-ref/commit-tree/mktree/worktree/sparse/merge-tree |
| E3 bundle + Host | done | bundle 安装、preset 行 active |
| E4 3 preset | done (basic) | 3 inline preset active；M2/V4 `agent/created` 无 scope 拒绝启动，A1 `node_scope`/`node_dispatch` 冷启动 |
| E5 Default/Config | done (basic) | `gaf_bootstrap` 从 WISH 生成 AGENTS/REQ/ARCH/WC 模板 + config 快照 |
| E6 GitStore/只读 | done | `gaf_status`、`node_status` |
| E7 状态树 | done | `node.json/scope.json/evidence.index.json` |
| E8 CAS 事务 | done | `test/integration/cas.test.js` + 全链路事务 |
| E9 四阶段 | done (basic) | released/new-generation/superseded |
| E10 spec/coverage/CIR/WC | done (basic) | `node_decompose`（G4 coverage 缺口阻断）、`node_governance`（CIR/WC） |
| E11 worktree | done | lock/独立目录 |
| E12 sparse | done | scope sparse |
| E13 merge-tree | done | pass/conflict |
| E14 tools/hooks/guard/restrict | done (basic) | role tools、field guard、turn/end、disposed、agent/created scope+inject、post-execute；动态 restrict 由注册边界承担 |
| E15 subagent/commons | done (basic) | commons 完成；`node_dispatch` 冷启动 + scope marker 已在真实 DSH headless mock 验证；无独立 Scheduler 队列/取消 |
| E16 G6/EO/CG | done (basic) | G6/facts/quality + replay；commons `consumers` 清单 |
| E17 CCR/recovery/UI | done (basic) | CCR/new-generation/`node_recover`/只读面板+CCR inbox；恢复为 refs 校验；G6 失败清理已补 `node_verify_clean` |
| E18 UI gate/CCR | done (basic) | 节点/gate 计数 + gate ref title + CCR 收件箱；只读 |
| E19 G7/release/install | done (local) | tag/bundle/checksum/rollback plan + 卸载 refs 不变回归；不 push |
| E20 demo/delivery | done (basic) | demo + P0 report + delivery/ADR/risk + CI matrix example + uninstall regression；Windows CI 首跑未执行 |

## P0 验收

| ID | 状态 | 证据 / 缺口 |
|---|---|---|
| P0-01 状态树/字段 | done | integration + MODEL |
| P0-02 spec 双轨 + coverage | done | `coverageGaps`、`node_decompose`、work start G4 |
| P0-03 worktree/sparse | done | integration |
| P0-04 CAS 冲突 | done | `test/integration/cas.test.js` |
| P0-05 merge-tree 冲突 | done | `node_integrate` conflict test |
| P0-06 evidence 同事务 | done | node+evidence updateRefs |
| P0-07 release 关闭 | done | release tests |
| P0-08 重启恢复 | done (read-only) | `node_recover` hash/gate check |
| P0-09 Commons ref | done (basic) | publish/approve/non-self |
| P0-10 Hook/上下文 | done (basic) | guard/turn-end/disposed/agent-created+inject/post-execute 观测；`tools/restrict` 由注册边界承担 |
| P0-11 CIR | done (tool) | `node_governance` concept-review G4 |
| P0-12 Wish Coverage | done (tool) | `node_governance` wish-coverage G4 |
| P0-13 Evidence Quality | done | G6 quality/replay |
| P0-14 Release Stage | done | enabled/stage/rollback/bundle |

## 下一步（按风险/依赖）

1. E2E：mock 模型已跑通 M2 冷启动/scope 注入；仍缺真实模型下的 M2 工具执行与 turn/end 发布验证。
2. `ctx.tools.restrict` / `tools/post-execute`：角色可见性、只观测不改语义。
3. UI 逐 gate 证据链接；恢复/CCR 演练脚本。
4. E20 P0 报告、安装/卸载回归、Windows/CI 记录。
5. 安装/卸载残留回归、Windows/CI 矩阵；可选真实模型端到端。

> 结论：E1–E20 的**节点内闭环**已达到 basic/本地完成；GameVault 反馈暴露的**长期维护 WP16（M1–M6）**是新计划，当前只完成 M1 的 `node_verify_clean`，其余（能力证据/系统对账/模块边界/交付洁净/审批身份）仍在 `14-可维护性接管.md`。不要把节点内 basic 说成系统级可维护已完成。
