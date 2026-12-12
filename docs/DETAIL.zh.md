# GAF 预设插件 — 详情

## 它做什么

`dsh-git-federation` 是 Git 原生智能体联邦（GAF）的 DeepSeek Harness bundle。
它提供三个预设模式 Agent，并把节点状态放在 Git refs 而不是私有数据库里。

- **Lead（A1）**：把 WISH 变成 spec、冻结 generation、拆分节点、批准公地，
  在发布开关允许时发布。
- **Node（M2）**：只在自己的 worktree 里实现一个已冻结的 spec，返回 work ref
  和可复现证据。
- **Verifier（V4）**：独立重跑候选，写 G6 证据，从不修改实现文件。

## 当前能力

当前注册：

- `gaf_bootstrap` / `wish_confirm` — 愿望复述与人类确认；
- `gaf_status` — 只读组合诊断；
- `facts_check` — 只读 factcli 一致性检查，作为事实证据输入；
- `node_create / node_spec_freeze / node_decompose / node_governance / node_change_plan /
  node_new_generation / node_status / node_work_start / node_work_commit /
  node_verify / node_verify_clean / node_integrate / node_release / node_recover / node_scope /
  node_dispatch` — Git ref 节点状态机：
  spec 冻结、G4 覆盖缺口阻断、CIR/Wish Coverage、隔离 worktree、work ref CAS、
  带 factcli 的独立 G6、`merge-tree` 父组装、重启只读恢复、scope 冷启动、受发布开关约束的
  本地标签、可选本地 bundle/checksum 和 rollback plan；
- `ccr_submit / ccr_approve` — 契约变更请求，非自审；批准只授权新 generation；
- `commons_publish / commons_approve` — 公地资产，独立 ref、非自审。

角色边界是物理的：V4 预设不注册写工具，M2 不注册发布/批准工具，A1 不注册实现工具。
同步 guard 拒绝通用工具直接访问 `refs/dsh/**`、`.git/` 和 worktree。Session 启动
worktree 后，`turn/end` hook 自动发布改动；`node_work_commit` 仍用于显式 checkpoint。

## 使用

安装并刷新页面后，打开 **设置 → 插件 → GAF**，粘贴仓库绝对路径并点加载。
面板通过只读 Host 路由 `GET /gaf/status?root=...` 显示节点、generation、phase、
gates 和 ref 计数，不提供写操作。

在**新空白会话**中选择 `GAF Lead` / `GAF Node` / `GAF Verifier`。最小流程：

```text
Lead:     node_create → node_spec_freeze
Node:     node_work_start → (实现) → node_work_commit（或等 turn/end 自动发布）
Verifier: node_verify
Lead/M2:  node_integrate
Lead:     （若启用）node_release
```

契约冲突走 `ccr_submit` → 另一个 A1 Session `ccr_approve` → `node_new_generation`。
公地资产走 `commons_publish` → 另一个 Session `commons_approve`。

## 限制

- 从**新空白会话**开始：preset 在会话开始时记录；已有会话保持原组合。
- 无兼容层：只支持当前 DSH bundle/preset 体系和 Git ≥ 2.40。
- `facts_check` 只读；不执行 `facts sync`，修 drift 由仓库所有者完成。
- G7 只做本地 tag/bundle；不 push、不创建 GitHub Release。
- 实验性 alpha，不承诺生产 SLA。
