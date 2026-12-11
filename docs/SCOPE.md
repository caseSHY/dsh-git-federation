# Scope marker 与冷启动

## 目标

内部预设 `git-federation-node`（M2）和 `git-federation-verifier`（V4）不能凭空
获得节点上下文；没有有效 scope 时 `agent/created` 直接失败。

## 流程

```text
A1: node_create / node_spec_freeze
A1: node_work_start id        # 建 worktree + G3/G4
A1: node_scope id             # 写 <worktree>/.dsh/scope.json
A1: node_dispatch id role=M2|V4 prompt=...
      → 读取 node ref，校验 worktree
      → 写 scope marker（若尚未写）
      → subagents.startActivation({ agentPreset, cwd: worktree, ... })
M2/V4: agent/created
      → 校验 marker 的 node/generation/specHash/worktree 与 refs 一致
      → 注入最小 scope context
M2: 实现 → node_work_commit 或 turn/end 自动发布
V4: node_verify → G6 evidence
```

`node_dispatch` 使用 `delivery: caller`，等待子 Agent 结束后把最终文本返回给
A1；子 Agent 是独立预设/独立会话，不继承父对话历史。

## Marker

```json
{
  "schema": "gaf.scope-marker/0.1",
  "repoRoot": "/abs/repo",
  "node": "demo.entry",
  "generation": 1,
  "specHash": "…",
  "worktree": "/abs/repo/.dsh/worktrees/demo.entry/1",
  "parent": "demo",
  "phase": "working",
  "createdAt": "…"
}
```

- 位置：`<worktree>/.dsh/scope.json`；
- `.dsh/` 自动加入 `.git/info/exclude`，不会被 `turn/end` 发布进 work ref；
- marker 只提供上下文，**不是授权**；工具仍显式接收 node id，guard 仍保护 refs。

## 配置

```yaml
config:
  role: A1
  subagentProvider: spawn
  nodePreset: git-federation-node
  verifierPreset: git-federation-verifier
```

没有 `subagents` 服务时 `node_dispatch` 返回 `UNAVAILABLE`；手工启动 M2/V4
会话仍可用 `node_scope` 写 marker。
