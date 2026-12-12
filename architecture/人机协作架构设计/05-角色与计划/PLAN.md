# GAF 0.1.1-alpha.0 计划入口

> 完整开发计划（20 个执行批次、WBS、覆盖矩阵、测试、风险、每日清单）在
> [`../../人机架构设计-DSH预设模式插件开发计划/README.md`](../../人机架构设计-DSH预设模式插件开发计划/README.md)。
> 本文只保留架构层的阶段/里程碑摘要，不重复计划细节。

## 四个阶段

| 阶段 | 执行批次 | 目标 | 出口 |
|---|---|---|---|
| P0 可行性 | E1–E2 | API/CLI 核实、fixture、Go/No-Go | M0 |
| P1 骨架 | E3–E6 | bundle/preset/Host/配置/只读 CLI | M1 |
| P2 状态机 | E7–E10 | refs/CAS/spec/evidence | M2 |
| P3 执行与验证 | E11–E16 | worktree/merge/G6/子 Agent/Commons | M3 |
| P4 交付 | E17–E20 | G7/UI/测试/安装 | M4 |

## 里程碑

| ID | 批次 | 验收 |
|---|---|---|
| M0 | E2 | 每个 API/命令有出处；不支持项有替代 |
| M1 | E6 | 新空白会话加载 bundle/preset |
| M2 | E10 | 状态机/CAS/证据/恢复 |
| M3 | E16 | 三级节点/worktree/merge/G6 |
| M4 | E20 | 安装/演示/P0 14 条 + M1–M6/回滚 |

## 测试分层

- P0：14 条，见计划 `08-测试与验收.md`；W1–W6 见 `15`；
- M1–M6：维护性验收（失败清理/能力/skip/对账/模块/交付）；
- P1：parser 边界/gh/Windows/并发/审计/flake/依赖。

> 计数唯一来源是计划 `08`；架构/角色文档不再写“10 条”。

## 不做

- 不读取旧 `agent.cordis.yml`/profiles/schemas；
- 不提供 SemVer/弃用/迁移；
- 不 `git merge`/`reset`/`clean`/通用 `worktree remove --force`；
  唯一例外是 `node_verify_clean force=true` 清 `.dsh/verify`；
- 不在 Hook 中跑 `git gc`；
- 不把 refs 状态放内存；
- 不把“提示词约束”当隔离。

## 参考

- 完整计划：[`../../人机架构设计-DSH预设模式插件开发计划/`](../../人机架构设计-DSH预设模式插件开发计划/README.md)
- 覆盖矩阵：[`13-架构需求覆盖矩阵.md`](../../人机架构设计-DSH预设模式插件开发计划/13-架构需求覆盖矩阵.md)
- 可维护性接管：[`14-可维护性接管.md`](../../人机架构设计-DSH预设模式插件开发计划/14-可维护性接管.md)
- 愿望编程工程化：[`15-愿望编程工程化.md`](../../人机架构设计-DSH预设模式插件开发计划/15-愿望编程工程化.md)
