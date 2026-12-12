# 04 — DSH 插件与预设设计

> 目标：用 DSH bundle 提供 3 个 preset、Host 服务、工具、Hook、Client UI。
> 所有具体 API 名称在 P0 核实；本文给结构与职责。
> preset 名称中的“架构师/节点/验证者”是 **AI Agent 角色**，不是人类岗位。

## 1. Bundle 结构

```text
packages/dsh-git-federation/
  package.json
  cordis.patch.yml
  src/
    host/
      index.ts
      config.ts
      services/
        default-service.ts
        config-service.ts
        git-store.ts
        spec-service.ts
        commons-service.ts
        node-registry.ts
        scope-service.ts
        evidence-service.ts
        ccr-service.ts
        scheduler.ts
        gate-service.ts
        release-service.ts
        ui-projection.ts
      tools/
        node-create.ts
        node-spec-freeze.ts
        node-decompose.ts
        node-work-start.ts
        node-verify.ts
        node-verify-clean.ts
        node-recover.ts
        node-governance.ts
        node-dispatch.ts
        node-integrate.ts
        node-release.ts
        commons-publish.ts
        commons-approve.ts
        ccr-submit.ts
        ccr-approve.ts
      hooks/
        agent-created.ts
        pre-execute.ts
        post-execute.ts
        turn-end.ts
        disposed.ts
      prompts/
        constitution.md
        roles.md
        node-rules.md
        ccr-rules.md
    client/
      index.ts
      dashboard.tsx
      node-graph.tsx
      ref-timeline.tsx
      gate-matrix.tsx
      ccr-inbox.tsx
      worktree-activity.tsx
  preset/
    git-federation-lead/
    git-federation-node/
    git-federation-verifier/
  skills/
    node-spec/SKILL.md
    ccr/SKILL.md
    git-evidence/SKILL.md
```

## 2. `package.json`

```json
{
  "name": "@local/dsh-git-federation",
  "version": "0.1.1-alpha.0",
  "private": true,
  "type": "module",
  "dsh": { "bundle": { "patch": "./cordis.patch.yml" } }
}
```

> npm 包与架构版本统一为 `0.1.1-alpha.0`；不再区分 `a` 后缀。

## 3. `cordis.patch.yml`

```yaml
- insert:
    - id: dsh-git-federation-host
      name: '@local/dsh-git-federation'
      config:
        gitPath: auto
        ghPath: auto
        root: .
        defaultProfile: wish-default-v1
    - id: preset-git-federation-lead
      name: '@deepseek-ai/dsh-agent-preset'
      config:
        id: git-federation-lead
        name: Git 联邦架构师
        description: GAF 0.1.1-alpha.0 主入口
        order: 50
        plugins:
          - id: persona
            name: '@deepseek-ai/dsh-persona'
            config: { prefix: 你在 GAF 0.1.1-alpha.0 下工作…… }
          - id: dsh-git-federation
            name: '@local/dsh-git-federation'
    - id: preset-git-federation-node
      name: '@deepseek-ai/dsh-agent-preset'
      config:
        id: git-federation-node
        name: Git 联邦节点
        description: 内部节点实现
        order: 60
        plugins:
          - id: dsh-git-federation
            name: '@local/dsh-git-federation'
    - id: preset-git-federation-verifier
      name: '@deepseek-ai/dsh-agent-preset'
      config:
        id: git-federation-verifier
        name: Git 联邦验证者
        description: G6 独立验证
        order: 70
        plugins:
          - id: dsh-git-federation
            name: '@local/dsh-git-federation'
```

规则：
- 只用 bundle patch；不写旧 `presets/<id>/preset.yml`；
- 三个 preset 都是新空白会话入口；
- node/verifier preset 无 scope 时不可用；
- 不修改 DSH 核心。

## 4. 服务注册

| 服务 | 注册/依赖 | 生命周期 |
|---|---|---|
| `DefaultService` | `ConfigService` | `ctx.effect` 清理 |
| `ConfigService` | `GitStore` | 会话/节点 |
| `GitStore` | registry/config | 单例/会话 |
| `SpecService` | `GitStore` | 节点 |
| `CommonsService` | `GitStore` | 单例 |
| `NodeRegistry` | `GitStore` | 单例 |
| `ScopeService` | `GitStore` | 节点 |
| `EvidenceService` | `GitStore` | 单例 |
| `CcrService` | `NodeRegistry` | 单例 |
| `Scheduler` | subagent/session | 会话 |
| `GateService` | 以上 | 单例 |
| `ReleaseService` | `GitStore`, `GateService` | 会话/发布 |
| `UiProjection` | `NodeRegistry` | Client |

- 使用 Cordis 注入/`ctx.inject`（以运行时为准）；
- 所有注册绑定 `ctx`/`agent.ctx`；
- 清理用 `ctx.effect`/`agent.ctx.effect`；
- 不放全局可变状态。

## 5. 工具

| 工具 | 作用 | 角色 | 关键校验 |
|---|---|---|---|
| `node.create` | 创建节点/初始 spec ref | A1/M2 | parent/generation/id |
| `node.spec.freeze` | 冻结 spec/generation | specOwner | 双轨/hash |
| `node.decompose` | 子节点/coverage | M2 | coverage 无缺口 |
| `commons.publish` | 公地资产 ref | C2/A1 | 资产/证据/审批 |
| `commons.approve` | 公地变更批准 | A1 | 非自审 |
| `node.work.start` | worktree/work ref | M2 | scope/sparse |
| `node.verify` | G6 证据 | V4 | 候选 tree/测试/能力/skip |
| `node.verify.clean` | 清理失败的 verifier checkout | V4 | 仅 `.dsh/verify`；force 受限 |
| `node.recover` | 启动/恢复只读校验 | 全部 | hash/gate/残留 |
| `node.governance` | CIR/WC/系统不变量/模块评审 | A1 | G4 |
| `node.dispatch` | 冷启动 M2/V4 | A1 | scope/subagent |
| `node.integrate` | merge-tree/父 work ref | 父 M2 | 只读子 public |
| `node.release` | tag/bundle/push（可选） | A1 | `release.enabled` |
| `ccr.submit` | CCR ref | 实现者 | 冲突证据 |
| `ccr.approve` | 审批/新 generation | specOwner/A1 | 非自审 |
| `cli.exec` | 内部受控命令 | Host only | registry/role |

## 6. Hook

| Hook | 职责 | 失败行为 |
|---|---|---|
| `agent/created` | 解析 node/generation/phase/scope；校验 config/spec | `unavailable` |
| `ctx.tools.guard` | 同步硬拒绝 refs/path/spec | 拒绝 |
| `ctx.tools.restrict` | I3/M2/V4 工具可见性 | 隐藏 |
| `tools/pre-execute` | 异步校验/CCR/确认 | 阻断 |
| `tools/post-execute` | 观测结果/耗时/摘要，不改语义 | 记录 |
| `agent.inject` | 最小上下文 | 降级/拒绝 |
| `turn/end` | 状态读取/evidence/CAS；失败写 block evidence | blocked |
| `agent/disposed` | 释放锁/登记 worktree/verify 残留 | 记录，不删 refs/证据 |

## 7. Client UI

- `dashboard`：节点树/状态/generation；
- `node-graph`：父子/依赖/冲突；
- `ref-timeline`：ref 事件；
- `gate-matrix`：G0–G7；
- `ccr-inbox`：待审批；
- `worktree-activity`：活跃 worktree/锁/Agent；
- 只读；写操作走 Host 工具/审批；
- 使用 DSH slots/theme tokens，不写 DOM/iframe。

## 8. 安装与验证

1. `plugin_manager install_bundle` 安装本地包；
2. 开新空白会话，选择 `git-federation-lead`；
3. 检查 Host 服务/工具注册；
4. 运行只读命令；
5. 卸载，确认 refs/证据保留、worktree/lock 清理。

## 9. 版本

- bundle：`0.1.1-alpha.0`；
- 架构：`0.1.1-alpha.0`；
- 每次架构第三位递增，包版本同步：`0.1.2-alpha.0`、`0.1.3-alpha.0`……
- 不提供旧 preset/旧 schema 兼容。

## 10. 待核实

- bundle patch/preset 字段；
- Host/Client 插件注册 API；
- Hook 事件名/签名/顺序；
- `ctx.tools.guard/restrict`、`agent.ctx.effect`、`agent.inject`；
- subagent 新会话/preset；
- session projections/slots；
- UI 组件注册方式。
