# GAF 0.1.1-alpha.0 交付说明

## 交付内容

| 项 | 位置 |
|---|---|
| DSH bundle / preset | `package.json`、`cordis.patch.yml`、`index.js` |
| 三个 preset | `git-federation-lead`（A1）、`-node`（M2）、`-verifier`（V4） |
| 工具 | 24 个定义 / 39 个角色挂载（`README.md` 表格） |
| 状态与证据 | `refs/dsh/**`；`src/model.js`、`state.js`、`git.js`、`hooks/` |
| 治理 | coverage G4、CIR/Wish Coverage、CCR、Commons、release G7 |
| 冷启动 | `node_scope` marker、`node_dispatch` + `agent/created` |
| 面板 | Settings → Plugins → GAF：节点、gates、CCR 收件箱（只读） |
| 演示 | `npm run demo`（真实 Git 临时仓库，G4→G7） |
| P0 报告 | [`docs/P0-ACCEPTANCE.md`](P0-ACCEPTANCE.md) |
| 完成度审计 | [`docs/COMPLETION-AUDIT.md`](COMPLETION-AUDIT.md) |
| 架构与方法论快照 | [`architecture/README.md`](../architecture/README.md) |

## 验证

- `node --test`：**90 tests, 0 failed**；
- DSH schema：39 个 role-scoped 注册（24 个唯一工具）通过
  `assertSupportedJsonSchema`；
- 真实 DSH headless + mock Messages API：
  - 父 A1 调 `node_dispatch`；
  - 子 M2 preset `agent/created` 读到 effective worktree cwd，注入 scope；
  - 子 Agent 完成，父工具结果 `completed`；
- 插件卸载回归：`apply` + dispose 前后 `refs/dsh` 列表不变；
- 演示脚本可重复跑通 G4 coverage → worktree → G6 → merge-tree → G7 tag。

## 风险与已知限制

> GameVault 案例新增：长期维护 WP16（M1–M6）尚未全部实现；当前只完成 G6 失败清理 `node_verify_clean`。

| 风险 | 状态 | 处理 |
|---|---|---|
| Windows 路径/长路径/UNC | 未在本机执行 | `docs/ci.yml.example` 矩阵包含 Windows；需 CI 首跑 |
| 真实模型驱动 M2 实现 | 未验证 | mock 已验证冷启动/scope；真实模型需桌面/CI 会话 |
| 动态 `ctx.tools.restrict` | 未加 | 角色边界由“注册即权限”实现；V4 无写工具 |
| `node_dispatch` 队列/取消 | 基本 | 依赖 subagent service 的 activation 生命周期；无独立 Scheduler |
| release push/GitHub Release | 明确不做 | 本地 tag/bundle/checksum/rollback plan；无远端写入 |
| 静态 guard | 非沙箱 | 见 [`GUARD.md`](GUARD.md)；真正边界是 scope/worktree/Git 事务 |
| G6 失败清理 | 已修 | `node_verify_clean`；失败保留仍为默认，重验前显式清理 |

## ADR 摘要

1. **Git refs 是唯一状态源**：node/spec/work/evidence/config/ccr/commons 全部有 ref；不引入数据库。
2. **四阶段 + generation**：`specified → working → verified → released`；契约变更走 CCR + 新 generation，不做兼容层。
3. **证据同事务**：node 状态与 evidence ref 在一个 `update-ref --stdin` 事务中推进；失败不留半状态。
4. **worktree 是唯一实现边界**：节点只写自己的 worktree/sparse scope；父节点不读子 src。
5. **field-aware guard**：`write/edit` 只看 `file_path`，bash 只把真实命令/重定向当操作；文档/数据不误报。
6. **scope marker + 冷启动**：M2/V4 无有效 marker 不启动；A1 `node_dispatch` 用 preset 子 Agent，不继承父对话。

## 指标

- 单节点全流程测试 ~1s 级（本地小仓）；
- 80 个测试覆盖 CAS/merge/worktree/coverage/CIR/WC/scope/release/guard；
- 演示一次创建 16 个 refs（含 G1/G3/G4/G6/G7）。
