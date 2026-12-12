# 06 — 工具与 Hook 清单

> 表中的“角色”都是 **AI Agent 角色**，不是人员编制；工具由 Host 注册、按角色限制。

## 1. 工具契约

所有工具：
- 参数 schema 校验；
- 路径/ref 不接受裸字符串拼接；
- 写操作必须在 GateService 事务内；
- 返回 ref/OID/证据，不只返回“成功”。

| 工具 | 输入 | 输出 | 角色 | 门禁 | 幂等/失败 |
|---|---|---|---|---|---|
| `node.create` | parent,id,kind | nodeRef,generation | A1/M2 | G0/G1 | 已存在则冲突 |
| `node.spec.freeze` | id,spec,scope | specRef/specHash | specOwner | G1/G4 | 同 hash 幂等 |
| `node.decompose` | id,children | coverageRef | M2 | G4 | 缺口则拒绝 |
| `commons.publish` | asset,generation | commonsRef | C2/A1 | G4/G5 | 已存在则冲突 |
| `commons.approve` | commonsRef,decision | approvalRef | A1 | — | 自批拒绝 |
| `node.work.start` | id,base | workRef/worktree | M2 | G3 | 已存在则复用/拒绝 |
| `node.verify` | id,candidate,quality,capability | evidenceRef | V4 | G5/G6 | 失败保留；能力/skip 显式；可重跑需先 clean |
| `node.verify.clean` | id,force? | removed/residue | V4 | — | 只清 `.dsh/verify`；force 受限；失败登记 |
| `node.recover` | id | hash/gate/residue/replay | 全部 | G5 | 只读；不改状态 |
| `node.integrate` | parent,child | workRef + integration evidence | 父 M2 | G5 | 冲突则 blocked；必须留证据 |
| `node.release` | id,version | tag/bundle/manifest | A1 | G7 | 版本存在则拒绝；纸面 rollback 拒绝 |
| `ccr.submit` | node,reason | ccrRef | I3/M2 | G4 | 可重复提交新 seq |
| `ccr.approve` | ccrRef,decision | newGeneration | specOwner/A1 | — | 自批拒绝 |
| `cli.exec` | commandId,args | stdout/exit | Host | 按 registry | 不重试写 |

## 2. 工具错误码

| 码 | 含义 | 可重试 |
|---|---|---|
| `NODE_NOT_FOUND` | ref 不存在 | 否 |
| `NODE_EXISTS` | 已存在 | 否 |
| `CAS_CONFLICT` | old 不匹配 | 是（重读） |
| `GATE_FAILED` | 证据不足 | 否 |
| `SCOPE_DENIED` | 越界 | 否 |
| `MERGE_CONFLICT` | merge-tree 冲突 | 否 |
| `SPEC_MISMATCH` | hash/契约不一致 | 否 |
| `CLI_VERSION` | Git/gh 版本不足 | 否 |
| `CLI_AUTH` | gh 未认证 | 否 |
| `CLI_PARSE` | 输出解析失败 | 否 |
| `TIMEOUT` | 超时 | 读可重试一次 |
| `VERIFIER_ERROR` | 验证器/harness 自身失败 | 修 harness 后重验 |
| `CAPABILITY_MISSING` | 所需能力/工具不可用 | 不得 verified；补环境/显式豁免 |

## 3. Hook 矩阵

| Hook | 同步/异步 | 触发 | 职责 | 失败 |
|---|---|---|---|---|
| `agent/created` | async? | 新 Agent | 解析 node/generation/phase；校验 config/spec；绑定 worktree | unavailable |
| `ctx.tools.guard` | sync | 每次工具 | 硬拒绝 refs/path/spec/scope | 拒绝 |
| `ctx.tools.restrict` | sync | 注册工具 | 按角色隐藏工具 | 隐藏 |
| `tools/pre-execute` | async | 工具前 | CCR/确认/跨边界 | 阻断 |
| `tools/post-execute` | async | 工具后 | 观测结果/耗时/摘要；不改语义 | 记录 |
| `agent.inject` + `systemPrompt.section` | async? | 上下文 | 注入 spec/public/deps/commands | 拒绝/降级 |
| `sessionProjections` | async | 会话投影 | 节点/ref/门禁/CCR 只读视图 | 降级 |
| `turn/end` | async | turn 结束 | 读 worktree、变更集、evidence、CAS | blocked |
| `agent/disposed` | async | 销毁 | 释放锁、登记 worktree/verify 残留 | 记录，不删 refs |

> 事件名/签名以 P0 核实为准；未确认前不写死。

## 4. 权限矩阵

| 角色 | 读 | 写 worktree | ref 事务 | 发布 | 公地 |
|---|---|---|---|---|---|
| P0 | 摘要 | 否 | 否 | 审批 | 否 |
| A1 | 全部 | 可选 | 是 | 是 | 批准 |
| M2 | 本节点+public | 是 | 是（本节点） | 否 | 否 |
| C2 | 公地 | 公地 | 公地 ref | 否 | 是 |
| I3 | 本节点 | 是 | 否 | 否 | 否 |
| V4 | 候选+证据 | 验证 worktree | 证据 ref | 否 | 否 |

## 5. Hook 关键规则

- `ctx.tools.guard` 必须同步；不要依赖注册顺序；
- `tools/pre-execute` 不决策必须 `next()`，不做写/网络；
- `agent.inject` 只注入摘要，不注入父/子/兄弟实现；
- `turn/end` 是持久化边界；不在这里跑长任务；
- `agent/disposed` 不删除 refs/证据；
- 所有 Hook 失败 Fail-Closed。

## 6. 工具命名

- 对外：`node.*`、`ccr.*`；
- Git/CLI：`git.*`/`gh.*` 只作为 Host 内部 `runCli` 命令 ID，不直接暴露给 I3；
- 不提供任意 shell/任意命令工具。

## 7. 审计

每次写：
```json
{
  "tool": "node.verify",
  "node": "order.pricing.tax",
  "generation": 3,
  "gate": "G6",
  "refs": ["refs/dsh/nodes/...", "refs/dsh/evidence/..."],
  "oldOid": "...",
  "newOid": "...",
  "actor": "V4",
  "at": "..."
}
```
- 记录 ref/OID/事务结果；
- 不记录 token/密钥；
- 失败记录原因。
