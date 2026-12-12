# GAF 0.1.1-alpha.0 角色

| 角色 | 职责 | V0.1 关键动作 |
|---|---|---|
| P0 产品负责人 | 目标/范围/预算/发布决策 | 决定 generation 是否值得推进；接受破坏性变更 |
| A1 首席架构师 | 架构/generation/ref 命名/公地批准 | 冻结 spec ref；批准新 generation；G7 |
| M2 节点架构师 | 节点 spec/worktree/实现/子节点 | 创建 worktree；写 work ref；`merge-tree` 组装 |
| C2 公地架构师 | `refs/dsh/commons` | 公地资产 ref/证据；无兼容窗口 |
| I3 实现者 | 单 worktree/单工作单元 | 只在节点 worktree 写；提交 work ref |
| V4 验证者 | G6/G7 证据 | 干净 worktree/哈希/测试/签署 |

## 决策权

| 动作 | 决定 | 执行 | 验证 |
|---|---|---|---|
| 创建/冻结 spec | A1/specOwner | M2 | V4（高风险） |
| 新 generation | A1 | M2/C2 | V4 |
| worktree 实现 | M2 | I3/M2 | M2 |
| 父组装 | 父 M2 | 父 M2 | V4/父 |
| 公地变更 | A1 | C2 | V4 |
| 发布（如启用） | A1/P0 | A1 | V4 |
| 系统不变量/对账 | A1 | M2/V4 | V4/测试 |
| 模块拆分/重构 | A1 | M2 | V4 |
| A1 提案的 CCR | 第二 A1/人类 | A1 | V4 |

## 小团队

- **P0 是产品责任，不是执行 Agent**；P0+A1 可协作，但不可逆决定（发布/合规/真实数据）必须有 P0/人类签署；
- **A1 提案的 CCR/G4/G7** 需要第二个 A1 Session 或人类复核；没有第二签署时保持 open；
- M2+C2 可合并但不得自批；V4 不得由施工者兼任；
- I3 可为 AI Agent，仅 worktree 权限；
- 所有角色只通过 refs/证据交接，不靠聊天记忆；
- evidence/approval 记录 `actorRole + actorSession`，不能只写角色名。

## 手术团队编组

- **核心小队**：A1 + 1 个 M2 + 1 个 V4，保持高带宽、少 handoff；
- **support agents**：只做检索、测试、格式、机械改动，不参与 public 契约设计；
- **不按人数扩进度**：进度落后先缩范围/补证据；增加 Agent 只在任务可独立分解时；
- **概念裁决**：public/术语/跨模块不变量由 A1 保留唯一裁决权，避免委员会设计；
- **沟通预算**：handoff/context reset 次数必须可观测；超过阈值先降低并发/拆小任务。
