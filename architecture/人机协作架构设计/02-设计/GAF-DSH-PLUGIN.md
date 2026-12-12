# GAF 0.1.1-alpha.0 DSH 插件设计

> 用 DSH 开源插件能力实现 GAF 0.1.1-alpha.0：bundle patch + Host 服务 + 工具 + Hook + Client UI + Preset + Skills。
> 不修改 DSH 核心；不保留旧 preset/profile/schema 兼容。

---

## 0. 原则

1. **只用公开扩展点**：bundle、preset、Host plugin、Client plugin、tools、hooks、skills、slots。
2. **无兼容层**：旧 `agent.cordis.yml`、旧 profiles、旧 schemas 不加载。
3. **权限物理化**：`ctx.tools.guard/restrict` + 节点 scope，不靠提示词。
4. **状态在 Git**：Host 服务只做投影/事务，不维护第二事实源。
5. **可验证**：编码前用 `cordis_inspect_*`/源码核实 API；不写死未确认事件。

---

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

`package.json`：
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

`cordis.patch.yml`（示意）：
```yaml
- insert:
    - id: dsh-git-federation-host
      name: '@local/dsh-git-federation'
      config:
        gitPath: "/usr/bin/git"
        ghPath: "/usr/bin/gh"
        root: "/workspace"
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
```

- 用 `plugin_manager install_bundle` 安装；
- 新空白会话验证；旧会话不保证；
- 不手写 profile 的 `package.json`/`cordis.patch.yml`。

---

## 2. Host 服务

| 服务 | 职责 | 依赖 |
|---|---|---|
| `DefaultService` | 仅有 `WISH.md` 时套用 `wish-default-v1`，生成配置/REQ/ARCH/节点骨架 | `ConfigService` |
| `ConfigService` | 读取/校验/编译用户描述文件 → `refs/dsh/config/<configRevision>` | `GitStore` |
| `SpecService` | spec/scope/coverage commit、specHash | `GitStore` |
| `CommonsService` | `refs/dsh/commons` 资产/审批 | `GitStore` |
| `ReleaseService` | tag/bundle/push/release、rollback | `GitStore`, `GateService` |
| `GitStore` | `runCli` 封装；refs/objects/worktree/merge-tree | `04-实现参考/CLI/command-registry.yaml` |
| `NodeRegistry` | 读/写 `refs/dsh/nodes/<id>`；CAS 事务 | `GitStore` |
| `ScopeService` | node scope、sparse 路径、worktree 路径 | `GitStore` |
| `EvidenceService` | evidence commit/notes/index | `GitStore` |
| `CcrService` | CCR ref/状态/审批 | `GitStore`, `NodeRegistry` |
| `Scheduler` | 子 Agent/工作树/并发/预算 | DSH subagent/session |
| `GateService` | G0–G7 校验/状态转换 | 以上 |
| `UiProjection` | 节点图/时间线/门禁/CCR 投影 | `NodeRegistry` |

规则：
- 服务通过 Cordis 注入/`ctx.inject` 获取依赖（按当前 API）；
- 所有注册绑定 `ctx`/`agent.ctx`；`ctx.effect` 清理；
- 不放全局可变状态；并发会话隔离；
- 配置从 bundle `Config` 读取（root/gitPath/ghPath/limits/allowlist）。

---

## 3. 工具

| 工具 | 作用 | 角色 | 关键校验 |
|---|---|---|---|
| `gaf.bootstrap` | 愿望复述/模块图/变更协议 | A1 | WISH/模块 |
| `wish.confirm` | 人类/P0 愿望确认 | A1 | confirmedBy/session |
| `node.create` | 创建节点/初始 spec ref | A1/M2 | parent/generation/id |
| `node.spec.freeze` | 冻结 spec、generation | specOwner | 双轨/hash |
| `node.decompose` | 子节点 spec/coverage | M2 | coverage/无环 |
| `commons.publish` | 写公地资产 ref | C2/A1 | 资产/证据/审批 |
| `commons.approve` | 公地变更批准 | A1 | 非自审 |
| `node.work.start` | 创建 worktree/work ref | M2 | scope/sparse |
| `node.verify` | G6 worktree/测试/证据 | V4 | candidate tree |
| `node.verify.clean` | 清理失败 verify checkout | V4 | 仅 `.dsh/verify` |
| `node.change.plan` | 变更/重构计划 | A1/M2 | publicDelta/consumers/tests |
| `node.integrate` | merge-tree/父 work ref | 父 M2 | 只读子 public |
| `node.release` | tag/bundle/push/PR | A1 | G7/check/approval |
| `ccr.submit` | 写 CCR ref | 实现者 | spec conflict |
| `ccr.approve` | 审批/更新 spec generation | specOwner/A1 | 非自审 |
| `cli.exec` | 内部受控命令 | Host only | registry/role |

- 工具参数用 schema 校验；路径/ref 不允许裸字符串拼命令；
- 写工具必须在 GateService 事务内；
- 工具返回值包含 ref/OID/证据，不只“成功”。

---

## 4. Hook

### 4.1 `agent/created`

- 解析 nodeId/generation/phase/scope；
- 读 `refs/dsh/nodes/<id>`、`refs/dsh/specs/<id>/<generation>`；
- 校验 `configRef/configHash`、specHash/workTreeHash；
- 创建/绑定 worktree、scope；
- `agent.ctx.effect` 清理；
- 失败 → `unavailable`，不进入工具循环。

### 4.2 `ctx.tools.guard`

- 同步硬拒绝：refs/spec/worktree/sparse 路径；
- 与注册顺序无关；
- 路径 realpath/大小写/symlink/UNC/ADS。

### 4.3 `ctx.tools.restrict`

- I3：隐藏 Git/派发/全仓搜索；
- M2：隐藏公地写/发布；
- V4：隐藏写；
- 只读工具按节点 scope 限制。

### 4.4 `tools/pre-execute`

- 异步校验/需要确认的 CCR/跨边界请求；
- 不决策必须 `next()`；
- 不做写/网络。

### 4.5 `agent.inject`

- 注入最小上下文：AGENTS、spec public/internal、依赖 public 摘要、命令、质量档案；
- 不注入父/子/兄弟实现；
- 写入 session log，可回放。

### 4.6 `tools/post-execute`

- 观测工具结果/耗时/输出摘要；
- 不改语义、不写状态、不改返回值；
- 失败只记录，不阻断已成功的工具。

### 4.7 `turn/end`

- 读取 worktree 状态（`git status --porcelain=v2 -z`）；
- 计算变更集；
- 写 evidence ref；
- CAS 推进 node ref；
- 预算/锁/越界检查。

### 4.8 `agent/disposed`

- unlock/remove 自建 worktree；
- 释放锁/租约；
- 清理 `agent.ctx` 注册；
- 不删除 refs/证据。

---

## 5. 子 Agent / 上下文

- 每节点/阶段冷启动新空白会话；首个 turn 前挂载 `git-federation-node`/`git-federation-verifier`；
- 注入 scope marker：`nodeId/parent/generation/phase/specRef/specHash/worktree/scope`；
- `Scheduler` 负责创建/等待/取消；
- 子 Agent 只通过 refs/worktree/evidence 交接；
- 父节点等待子节点 `verified` 后 merge-tree 集成；
- 失败/blocked/CCR 结构化上报；
- 并发：每节点 worktree + ref CAS；兄弟节点可并行，父组装串行。

---

## 6. Client UI

- `dashboard`：节点树/状态/generation/ref 时间线；
- `node-graph`：父子/依赖/冲突；
- `gate-matrix`：G0–G7 状态/证据链接；
- `ccr-inbox`：待审批/影响/历史；
- `worktree-activity`：活跃 worktree/Agent/锁；
- 只读；写操作走 Host 工具/审批；
- 使用 DSH slots/theme tokens；不写 DOM/iframe。

---

## 7. Preset / Skills

Preset：
- `git-federation-lead`（用户可见，A1）；
- `git-federation-node`（内部，M2）；
- `git-federation-verifier`（内部，V4）。

Skills：
- `node-spec`：双轨 spec/覆盖证明；
- `ccr`：冲突/提案/审批；
- `git-evidence`：refs/commit/notes/bundle。

规则：
- 不再提供旧 `agent.cordis.yml` 兼容；
- 内部预设无 scope → unavailable；
- preset 只通过 bundle patch 声明。

---

## 8. 与 Git 的接线

- Host 服务只通过 `runCli(commandId)` 调 Git；
- `NodeRegistry.transition` 使用 `commit-tree` + `update-ref --stdin`；
- `Scheduler` 使用 `worktree add/lock/remove`；
- `GateService` 使用 `merge-tree`/`cat-file`/`ls-tree`；
- `EvidenceService` 使用 `hash-object -w`/`mktree`/`commit-tree`/`notes`；
- `ReleaseService` 使用 `tag`/`bundle`/`push --atomic`；
- 具体命令见 `04-实现参考/CLI/GIT-CLI.md` 与 `command-registry.yaml`。

---

## 9. 安全 / 清理

- 工具绝对路径 + 版本校验；
- 环境白名单；不继承 `GIT_DIR`/`GIT_CONFIG_*`；
- 禁止 shell；禁止 `--force`/`-f`/`--no-verify`；
- ref 名/路径严格校验；
- `ctx.effect` + `agent.ctx.effect` 双清理；
- 插件卸载不删除 refs/证据；
- 并发锁 lease/过期；
- 失败 Fail-Closed。

---

## 10. 编码前核实

- [ ] DSH bundle patch/preset 格式；
- [ ] Host/Client 插件注册方式；
- [ ] `agent/created`、`tools/pre-execute`、`tools/post-execute`、`turn/end`、`agent/disposed`；
- [ ] `ctx.tools.guard/restrict`、`agent.ctx.effect`、`agent.inject`；
- [ ] subagent 新会话/preset；
- [ ] `ctx.sessionProjections`/session log；
- [ ] slots/UI 注册；
- [ ] Git 2.40+ 的 `update-ref --stdin`/`merge-tree`/`worktree`/`sparse`；
- [ ] gh 2.50+ 的 `--json`/PR checks/release；
- [ ] Windows 路径/进程树/sandbox。

未核实项不得进入编码。
