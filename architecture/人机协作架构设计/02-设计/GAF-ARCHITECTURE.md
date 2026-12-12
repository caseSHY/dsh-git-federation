# Git 原生智能体联邦（Git-native Agent Federation, GAF）0.1.1-alpha.0

> **实验性架构 · 无兼容承诺 · 允许破坏性变更**
> 一句话：**Ref 即状态，Worktree 即边界，Generation 即契约，Evidence 即放行。**

- 状态：Experimental；**无兼容、不迁移、不提供双轨 API**
- 运行前提：DSH 当前 bundle 插件体系；Git ≥ 2.40（`merge-tree --write-tree`、`update-ref --stdin` 事务）；gh ≥ 2.50
- 适用：单仓/多 worktree 的 Agent 协作、递归节点拆分、强证据/可回放；
  长期维护项目需额外启用 `MAINTAINABILITY.md` 的系统级证据（仍无兼容层，但 public 变更必须有
  `spec.diff.md`/消费者迁移证据）

---

## 0. 实验宪章

### 0.1 为什么无兼容

兼容层、SemVer/弃用窗口、双 API/双目录会让 Agent 在两套规则间漂移，并让测试矩阵翻倍。
对实验性项目，这些是负担：

- 兼容层让“旧路径”继续存在，Agent 会在两套规则间漂移；
- SemVer/弃用窗口让破坏性变更变慢，阻碍架构演进；
- 双 API/双目录让测试矩阵翻倍，门禁难以覆盖；
- 旧预设格式不是当前 DSH 的主路径。

0.1.1-alpha.0 的选择：
- **单一架构版本**：`0.1.1-alpha.0`；后续只递增第三位（`0.1.2-alpha.0`…）；旧 generation 只读保留；
- **内容寻址**：契约由 `specRef + specHash` 固定，不存在“版本范围”；
- **破坏性变更默认允许**：不设弃用窗口；消费者按 commit/ref 重放；
- **拒绝兼容层**：不读取旧 preset、不加载旧 profiles、不提供旧 schema 适配。

### 0.2 非目标

- 不兼容任何旧版目录、profile、schema、命令 ID；
- 不提供迁移工具、弃用窗口、双版本 API；
- 不支持旧版 DSH/Git/gh；
- 不把 Git 当作“可选版本控制”，而是当作**运行时数据库**。

### 0.3 硬性版本门槛

| 组件 | 最低版本 | 原因 |
|---|---|---|
| DSH | 当前 bundle 插件体系 | `cordis.patch.yml` 预设、Host/Client 插件、`agent.ctx`、`ctx.tools.guard` |
| Git | 2.40 | `merge-tree --write-tree`、`update-ref --stdin` 事务、`worktree`、`sparse-checkout` |
| gh | 2.50（仅远程 PR/Release 时需要） | `--json` 字段、`pr view statusCheckRollup`、`release create --verify-tag` |
| Node.js | DSH 运行时要求 | 插件/工具执行 |

启动时校验；不满足即 Fail-Closed，**不降级**。

---

## 1. 设计哲学与公理

> 方法论层见 [`PARADIGM.md`](PARADIGM.md)：**面向愿望的契约-证据编程（WOCEP）**。
> 本架构是 WOCEP 的运行时：Wish 编译成契约，契约投影成 worktree，worktree 产出证据，证据放行 release。


> **自治其内，契约其外；公地共治，证据放行。**

| 哲学 | 对应公理 |
|---|---|
| 意图先于实现 | WISH → REQ/SPEC，先翻译再编码 |
| 契约先于代码 | public/internal + generation，无契约不实现 |
| 边界先于协作 | worktree/scope/guard 物理隔离 |
| 公地共治 | CommonsService + C2/A1 审批 |
| 证据先于信任 | evidence ref/G6/V4，不自签 |
| 可逆先于效率 | release 开关/rollback/superseded |
| 无兼容 | 新 generation，不背历史包袱 |

### 1.1 Git 原生

Git 已经提供了运行时需要的东西：
- **内容寻址对象**：commit/tree/blob 不可变，天然是证据；
- **refs**：可原子比较交换（CAS），是状态机的“寄存器”；
- **worktree**：每个节点独立工作区，天然隔离；
- **merge-tree**：不碰工作区就能做三方合并，适合父节点组装；
- **notes/bundle/tag**：审批、证据、发布、离线交付；
- **reflog/log**：事件日志与恢复。

0.1.1-alpha.0 不再维护“文件系统状态 + 内存状态 + 外部 DB”三套事实，而是：
**Git 对象 = 事实；ref = 当前状态；worktree = 执行沙箱；DSH 会话 = 投影。**

### 1.2 DSH 原生

DSH 提供 Agent 运行时：
- bundle patch 安装预设/插件，不改核心；
- Host 插件提供服务、工具、Hook、生命周期；
- Client 插件提供节点图/审批面板；
- `agent.ctx`/`ctx.effect` 做作用域与清理；
- `ctx.tools.guard/restrict` 做物理权限；
- `agent.inject`/`systemPrompt.section` 注入最小上下文；
- session log/projection 做可回放视图。

0.1.1-alpha.0 不再用“提示词 + 文件白名单”模拟隔离，而是：
**DSH 管 Agent 与权限，Git 管状态与证据。**

### 1.3 无兼容

- 只有 `refs/dsh/**` 一个命名空间；
- 只有 `generation` 一个契约世代；
- 只有 `bundle patch` 一种安装方式；
- 只有 `runCli` 一种 CLI 入口；
- 旧 generation 只读，不参与运行。

### 1.4 长期维护与手术团队（0.1.1-alpha.0 增补）

GAF 不是“多 Agent 功能堆叠”，而是布鲁克斯“外科手术队伍”的工程化：

- **A1 = 概念完整性负责人**：唯一契约裁决；CIR/MODEL 保证没有“设计委员会”；
- **M2/V4 = 小核心团队**：高带宽、少交接；support Agent 不参与核心设计；
- **refs/evidence = 共同语言**：不靠聊天记忆；handoff 次数是成本，不是进度；
- **进度落后不加 Agent**：先重排范围/证据，避免 n(n−1)/2 沟通成本爆炸。

长期维护还需要三个当前模型没有的一等对象：Actor/Session、Capability/Environment、
System/Invariant。详见 [`MAINTAINABILITY.md`](MAINTAINABILITY.md)。

### 1.5 第二系统与机制预算

GAF 自身也会触发“第二系统效应”。每新增一个门禁/工具/字段，必须回答：
failure（消除什么失败）、owner、cost、retire。答不出 failure 的机制不得新增；
能合并的控制不新增门禁编号。MBR/DCR/EC/FR/DC/RI 都挂在现有 G4/G6/G7，不新增 G8/G9。

---

## 2. 核心模型

### 2.1 节点（Node）

```text
Node = {
  id, parent, children,
  generation,
  configRef, configHash,
  specRef, specHash,
  workRef, workTreeHash,
  scope,
  gates,
  ccr,
  createdAt, updatedAt
}
```

- `id`：点分路径（`order.pricing.tax`）；
- `generation`：节点契约世代，每次 public/spec/work 变化 +1；**没有 SemVer**；
- `configRef`/`configHash`：节点创建时绑定的用户配置快照（`refs/dsh/config/<configRevision>`）；
- `specRef`：`refs/dsh/specs/<id>/<generation>`；
- `workRef`：`refs/dsh/work/<id>/<generation>`；
- `scope`：读/写/只读/denied/worktree/sparse 路径；
- `gates`：G0–G7 的证据 ref；
- `ccr`：当前未决 CCR ref。

### 2.2 Generation

- `generation` 是契约世代，不是语义化版本；
- 任何契约/实现变化都递增 generation；
- 消费者**只认 `specRef + specHash`**，不认“兼容范围”；
- 没有 deprecation，只有 `superseded`；
- 破坏性变更不需要主版本/迁移窗口；消费者 rebase 到新 generation。

### 2.3 Ref 命名空间

| Ref | 内容 | 写权限 |
|---|---|---|
| `refs/dsh/config/<configRevision>` | 用户配置 commit（AGENTS/config/policy/commands/ownership/release/specs） | ConfigService（编译） |
| `refs/dsh/nodes/<id>` | 节点状态 commit（node.json + scope + evidence index） | NodeRegistry（CAS） |
| `refs/dsh/specs/<id>/<generation>` | 规约 commit（spec.md + scope.json + coverage.json） | SpecOwner |
| `refs/dsh/work/<id>/<generation>` | 实现 commit（worktree 产物） | Node owner |
| `refs/dsh/evidence/<id>/<generation>/<gate>` | 门禁证据 commit | GateService |
| `refs/dsh/ccr/<id>/<seq>` | CCR commit | 提案/审批服务 |
| `refs/dsh/releases/<version>` | 发布 commit/tag | ReleaseService |
| `refs/dsh/commons/<asset>/<generation>` | 公地资产 commit | CommonsService |

规则：
- 禁止写 `refs/heads/*`、`refs/tags/*` 作为节点状态（发布除外）；
- 禁止删除 `refs/dsh/**`（保留审计）；`superseded` 只标记；
- 禁止在 ref 名中使用未校验的用户输入；`id` 必须匹配点分路径正则。

### 2.4 状态 commit

`refs/dsh/nodes/<id>` 指向的 commit 树：
```text
node.json
scope.json
evidence.index.json
```
`node.json`：
```json
{
  "schema": "dsh.node/0.1",
  "id": "order.pricing.tax",
  "parent": "order.pricing",
  "children": [],
  "generation": 3,
  "phase": "working",
  "status": "active",
  "configRef": "refs/dsh/config/1",
  "configHash": "sha256:...",
  "specRef": "refs/dsh/specs/order.pricing.tax/3",
  "specHash": "sha256:...",
  "workRef": "refs/dsh/work/order.pricing.tax/3",
  "workTreeHash": "sha256:...",
  "gates": {
    "G1": "refs/dsh/evidence/order.pricing.tax/3/G1",
    "G5": "refs/dsh/evidence/order.pricing.tax/3/G5"
  },
  "ccr": null,
  "updatedAt": "2026-12-11T06:00:00Z"
}
```

- commit message 必须带 Trailers：`Node-Id`、`Generation`、`Phase`、`Gate`、`Spec-Hash`、`Evidence`；
- 状态 commit 的 parent 是上一个状态 commit；**历史即事件日志**；
- `git log refs/dsh/nodes/<id>` 可回放全部状态转换。

---

## 3. Git 原生状态机

### 3.1 阶段

0.1.1-alpha.0 使用 4 个阶段：

```text
specified → working → verified → released
                                  └──► superseded
```

- `specified`：spec ref 冻结、双轨完整；
- `working`：worktree 实现/子节点组装；
- `verified`：G6 证据通过；
- `released`：G7 发布（仅 `release.enabled: true`）；
- `superseded`：被新 generation 取代（不删除）。

`status`：`active | blocked | failed`；phase 不被 blocked 覆盖。

**blocked/attempt 语义（增补）：**

- 门禁失败保留 phase，但 `status=blocked`，并写 **block evidence**（attempt=1）；
  这不是“推进 node phase”，而是记录失败尝试；
- 失败 evidence 只进 `evidence.index`/attempt 链，不覆盖 `node.gates.<gate>` 的 pass ref；
- 重验成功后写 successor evidence（`attempt=2`、`supersedes=旧 attempt`），
  再推进 `node.gates`；
- blocked 升级：重验次数超限/能力缺失/需要契约变更 → CCR/新 generation，不静默重试。

### 3.2 状态转换算法

```text
transition(nodeId, nextPhase, evidenceRefs, message):
  old = resolveRef("refs/dsh/nodes/" + nodeId)      # 可能不存在
  state = readJson(old, "node.json")
  assert allowed(state.phase, nextPhase)
  assert gatesSatisfied(state, nextPhase, evidenceRefs)

  newState = state with { phase: nextPhase, gates: merge(...), updatedAt: now }
  tree = buildTree({
    "node.json": canonicalJson(newState),
    "scope.json": canonicalJson(scope),
    "evidence.index.json": canonicalJson(evidenceIndex)
  })
  newCommit = commit-tree(tree, -F messageFile, -p old)   # 无 old 时无 -p

  txn = [
    "start",
    "update refs/dsh/nodes/" + nodeId + " " + newCommit + " " + old,
    ...evidenceRefs.map(r => "update " + r.newRef + " " + r.newOid + " " + r.oldOid),
    "prepare",
    "commit"
  ]
  run("git update-ref --stdin", stdin=txn.join("\n"))
  emit("node.transition", { nodeId, old, newCommit, phase: nextPhase })
```

- `update-ref --stdin` 的 `start/prepare/commit` 保证多 ref 原子；任一 old 不匹配则整体失败；
- 失败 → 重新读取 old，重新计算，不覆盖他人；
- 没有“强制更新”选项；不允许 `--no-deref` 绕过。

### 3.3 并发

- 每个节点只有一个状态 ref；CAS 解决并发；
- 同一节点多 Agent 同时转换：只有一个成功，其他重读后重试/放弃；
- 父节点组装前读取所有子节点状态 ref；子节点变化导致父组装失效；
- 跨节点事务（父+子+证据）用同一个 `update-ref --stdin`；
- 事务失败不留下半状态。

### 3.4 事件与回放

- 状态 commit 历史 = 事件日志；
- `git log --format` + Trailers 解析为事件；
- `git cat-file commit` 读取完整消息；
- 回放：从任意状态 commit 重新计算 node.json/evidence；
- 不需要外部 DB；会话日志只是投影。

---

## 4. Worktree 隔离

### 4.1 每节点一个 worktree

```text
.dsh/worktrees/<node-id>/<generation>/
```

创建：
```text
git worktree add --detach .dsh/worktrees/<id>/<generation> <baseWorkRef>
git -C .dsh/worktrees/<id>/<generation> sparse-checkout init --cone
git -C .dsh/worktrees/<id>/<generation> sparse-checkout set <scope paths>
git worktree lock --reason "node <id> generation <generation>" .dsh/worktrees/<id>/<generation>
```

- `baseWorkRef`：父 work ref 或节点基线；
- sparse-checkout 只保留本节点 scope + 依赖 public 面；
- worktree 锁定，防止被 prune/移动；
- 实现 Agent 只在此 worktree 写；不碰主工作区。

### 4.2 工作提交

- 在 worktree 内提交，提交 OID 通过 `git update-ref refs/dsh/work/<id>/<generation> <new> <old>` CAS 写回；
- work ref 的树哈希 = `git rev-parse <workRef>^{tree}`；
- 提交消息带 `Node-Id`、`Generation`、`Work-Unit`、`Spec-Hash`；
- 不允许把 work 提交直接推到 `refs/heads/*`。

### 4.3 父节点组装

```text
tree = git merge-tree --write-tree <parentWork> <childWork>
if exit != 0: conflict -> block / CCR / 人工
newCommit = git commit-tree <tree> -F msg -p <parentWork> -p <childWork>
git update-ref refs/dsh/work/<parent>/<generation> <newCommit> <parentWork>
```

- `merge-tree` 不碰工作区/索引；冲突退出 1，输出 conflict info；
- 子节点只提供 work ref（public 面已在 sparse scope 内）；
- 父节点不读子 `src/`；合并结果由 Git 对象决定；
- 冲突 → 父节点 blocked；不得手工改子节点代码。

### 4.4 验证 worktree

```text
git worktree add --detach .dsh/verify/<id>/<generation> <candidateTreeOrCommit>
# 运行测试/质量命令
git rev-parse HEAD^{tree}  # 与候选 tree 比对
git worktree remove .dsh/verify/<id>/<generation>
```

- 验证后树哈希必须等于候选；
- 失败**默认保留现场**用于诊断；成功清理；
- 失败后必须能通过受支持的 `node_verify_clean` 清理，再重验；
  通用 shell/guard 不提供 `.dsh/verify` 清理路径；
- `node_verify_clean` 的 `force=true` 只允许 verifier throwaway checkout，
  不允许 node worktree；见 §4.6；
- 清理失败必须登记残留，不得静默。

### 4.5 清理（node worktree）

- `git worktree list --porcelain -z` 找本工具创建；
- `git worktree unlock` + `git worktree remove`；
- 只清理自己创建的；不碰其他 Agent/主工作区；
- 失败登记，不阻断父流程。

### 4.6 验证失败 / 清理 / 重验协议

```text
G6 fail
  → keep .dsh/verify/<id>/<gen>（诊断）
  → block evidence attempt=N
  → node_verify_clean（默认 clean；必要时 force=true，仅 verifier checkout）
  → re-verify attempt=N+1（successor 引用旧 attempt）
  → 超限/能力缺失/契约问题 → CCR / blocked / 新 generation
```

- 旧 block evidence 不删除；新 evidence 通过 `supersedes`/attempt 链引用旧 evidence；
- `force` 必须由 V4/GAF 工具执行，不允许通用 bash/force worktree remove；
- 清理失败写 residue 清单，由 `node_recover`/dashboard 可见；
- 不允许“因为 guard 阻止清理，所以节点永远无法重验”的死锁。


---

## 5. 契约与 Generation

### 5.0 用户配置树

用户提供的描述文件（`WISH.md`、`AGENTS.md`、`gaf.config.yaml`、`gaf.policy.yaml`、`gaf.commands.yaml`、
`gaf.ownership.yaml`、`gaf.release.yaml`、`specs/**`、`docs/**`）在会话/节点创建时编译为：

```text
refs/dsh/config/<configRevision> -> commit(
  WISH.md
  AGENTS.md
  gaf.config.yaml
  gaf.policy.yaml
  gaf.commands.yaml
  gaf.ownership.yaml
  gaf.release.yaml
  specs/**
  docs/**
)
```

- `configHash` = 该 commit 的内容哈希；
- 每个节点在 `node.json` 记录 `configRef`/`configHash`，实现“规则与执行同源”；
- 运行中不热更新；配置变更 = 新 `configRevision` + 新 ref；
- 旧节点继续绑定旧 configRef，直到被 `superseded` 或显式 rebase；
- 用户只能加严 0.1.1-alpha.0 floor，不能关闭证据/CAS/隔离/不自批。

详见 [`ARCHITECT-GUIDE.md`](ARCHITECT-GUIDE.md)。

### 5.0.1 产品意向与默认设计

**用户只提供 `WISH.md`**（非技术、许愿式）：
结果、谁用/场景、必须有、以后再说/不要、一个例子、底线、拍板/验收、优先级。

**A1 负责翻译**：
- `WISH.md` → `specs/REQ`（验收/非目标）→ `specs/ARCH`（边界/契约）→ 节点 `spec/scope`；
- 技术字段（命令/refs/worktree/门禁）由 A1/模式补默认，不让非技术用户填 YAML。

**架构预置的默认设计**（可加严，不可关闭）：

| 默认 | 值 |
|---|---|
| 角色 | P0/A1/M2/C2/I3/V4 |
| 模块拆分 | 按业务能力，不按技术层 |
| 节点最小集 | spec + scope + worktree + evidence |
| 门禁 | G0–G7；G6 独立验证 |
| 预算 | maxDepth 3、maxAgents 4、maxTurns 30、wallClock 120min |
| CLI | 只读为主；写仅 G6/G7 + 授权 |
| 质量 | 基础安全/可靠性/性能；UI 加 a11y |
| 隐私 | 默认本地/不外发；上云/第三方必须明确确认 |
| 变更 | 新 generation；无兼容/弃用窗口 |
| 发布 | 默认 `release.enabled:false`；启用后才跑 G7 |

**只问用户的 5 类问题**：取舍、不可逆/高风险、法律/隐私/安全、只有用户知道的领域规则、
愿望互相矛盾。其余由 A1 按默认补，并在《愿望复述》里列出假设让用户纠正。

详见 [`WISH-USER-GUIDE.md`](../01-许愿/WISH-USER-GUIDE.md)。

默认内容实体在 [`03-默认配置/`](../03-默认配置/README.md)：`wish-default-v1`（单用户/本地/
无登录/无云/手机网页）。用户只给 `WISH.md` 时，`ConfigService/DefaultService` 以它为基线，
WISH 的显式约束覆盖默认；偏离默认时 A1 必须在《愿望复述》中标注。

### 5.1 Spec 树

`refs/dsh/specs/<id>/<generation>` 的 commit 树：
```text
spec.md          # 叙述化 public/internal/children
scope.json       # 该 generation 的 scope 快照
coverage.json    # 复合节点的覆盖证明
```

- `spec.md` 是契约权威；`scope.json`/`coverage.json` 是机器读取的边界/覆盖；
- 三者与 `specHash` 绑定，不一致则阻断；
- 子节点 spec ref 写入父 `children`；
- 不允许“未版本化的 spec 文件”。

### 5.2 无 SemVer

- 没有 `major/minor/patch`；
- 没有“兼容范围”“弃用窗口”“迁移指南”；
- 只有 `generation` + `specHash` + `workTreeHash`；
- 消费者 pin `specRef` 的 OID/hash；不匹配即拒绝；
- 破坏性变更 = 新 generation；消费者 rebase/重放，或继续用旧 ref（只读）。

### 5.3 覆盖证明

`coverage.json` 映射父 public/internal 到子 spec：
- inputs/outputs/errors/invariants/nonFunctional；
- orchestration（父节点负责的组合）；
- `undeclaredState` 必须为空；
- 覆盖缺口 → 不得进入 `working`。

### 5.4 公共面

- public = 父/消费者可见的输入输出/错误/非功能/示例；
- internal = 仅本节点实现者可见；
- 父组装只读子 public（sparse scope + ref 内容）；
- 无兼容承诺：public 可在新 generation 变化；但长期维护档必须有
  `spec.diff.md` + 消费者清单/迁移证据，不能“静默破坏”。

---

## 6. DSH 插件架构

### 6.1 Bundle

```text
packages/dsh-git-federation/
  package.json                 dsh.bundle.patch -> ./cordis.patch.yml
  cordis.patch.yml             preset + Host/Client 插件
  src/host/
    index.ts                   apply(ctx)
    services/git-store.ts
    services/node-registry.ts
    services/scope.ts
    services/evidence.ts
    services/ccr.ts
    services/scheduler.ts
    services/gates.ts
    tools/*.ts
    hooks/*.ts
    prompts.ts
  src/client/
    dashboard.tsx              节点图/ref 时间线/门禁/CCR
    node-detail.tsx
  preset/                       # 仅由 bundle patch 声明
  skills/
    node-spec/SKILL.md
    ccr/SKILL.md
    git-evidence/SKILL.md
```

### 6.2 Host 服务

| 服务 | 职责 |
|---|---|
| `GitStore` | 只通过 `runCli` 执行注册表命令；ref/object/tree |
| `NodeRegistry` | 读/写节点状态 ref；CAS 事务 |
| `ScopeService` | 节点 scope、worktree、sparse 路径 |
| `EvidenceService` | 证据 commit/notes/tree |
| `CcrService` | CCR ref/状态/审批 |
| `Scheduler` | 子 Agent/worktree/并发 |
| `GateService` | G0–G7 校验与状态转换 |

- 所有服务绑定 `ctx`/`agent.ctx`；用 `ctx.effect` 清理；
- 不向全局暴露可变状态；
- 服务通过 Cordis 注入/`ctx.inject` 获取依赖（按当前 API）。

### 6.3 工具

| 工具 | 作用 | 权限 |
|---|---|---|
| `gaf.bootstrap` | WISH → 愿望复述/模块图/变更协议 | A1 |
| `wish.confirm` | 记录人类/P0 愿望确认（WCR） | A1 |
| `node.create` | 创建节点/spec ref | A1/M2 |
| `node.spec.freeze` | 冻结 spec/generation | specOwner |
| `node.decompose` | 子节点 spec/覆盖 | M2 |
| `node.work.start` | 创建 worktree/work ref | M2 |
| `node.verify` | G6 worktree/测试/证据 | V4 |
| `node.verify.clean` | 清理失败 verify checkout | V4 |
| `node.change.plan` | 重构/公共变更计划（G4） | A1/M2 |
| `node.recover` | 恢复/残留/证据校验 | 全部 |
| `node.integrate` | merge-tree/父 work ref | 父 M2 |
| `node.release` | tag/bundle/push/PR | A1 |
| `ccr.submit` | 写 CCR ref | 实现者 |
| `ccr.approve` | 审批/更新 spec generation | specOwner/A1 |
| `cli.exec` | 内部受控命令 | Host only |

### 6.4 Hook

| Hook | 动作 |
|---|---|
| `agent/created` | 解析 node/generation/ref，绑定 scope/worktree，`agent.ctx.effect` |
| `ctx.tools.guard` | 硬拒绝路径/ref/spec 写入 |
| `ctx.tools.restrict` | 按角色隐藏工具 |
| `tools/pre-execute` | 异步校验/CCR/ask |
| `agent.inject` | 注入 spec/public/evidence 摘要（最小） |
| `tools/post-execute` | 观测结果，不改语义 |
| `turn/end` | 计算 worktree 变更，写证据 ref，CAS 状态 |
| `agent/disposed` | unlock/remove worktree，释放锁 |
| `ctx.effect` | 插件卸载清理 |

### 6.5 Client UI

- 节点树/依赖图（refs/dsh/nodes）；
- ref 时间线（状态 commit 历史）；
- 门禁矩阵（G0–G7 证据 ref）；
- CCR 收件箱/审批；
- worktree/Agent 活跃状态；
- 只读展示；写操作通过 Host 工具/审批。

### 6.6 Preset

- `git-federation-lead`（A1，用户可见）；
- `git-federation-node`（M2，内部）；
- `git-federation-verifier`（V4，内部）；
- 不再使用旧 `presets/<id>/agent.cordis.yml`；只通过 bundle patch 声明。

---

## 7. 门禁即 Ref 事务

文档层只呈现 4 个决策；G0–G7 是实现检查：

| 决策 | 检查 |
|---|---|
| 能否开始？ | G0 权限 + G1 范围 |
| 能否行动？ | G3 行动 + G4 结构 |
| 能否验证？ | G5 完整性 + G6 独立验证 |
| 能否发布？ | G7 发布 |

| 门禁 | 检查 | 产物 |
|---|---|---|
| G0 能力 | DSH 工具 restrict/guard；角色/节点绑定 | scope 绑定记录 |
| G1 范围 | node ref/spec ref/generation/worktree | `evidence/<id>/<generation>/G1` |
| G2 语境 | inject spec/public/evidence 摘要 | `G2` |
| G3 行动 | worktree/sparse/路径/spec 只读 | `G3` |
| G4 结构 | spec/coverage/依赖 + CIR/WC/CD | `G4` |
| G5 完整性 | ref CAS/受保护 ref/证据链 | `G5` |
| G6 验证 | 候选 tree/worktree/测试/哈希 + quality | `G6` |
| G7 发布 | tag/bundle/push/PR/release + stage | `G7` |

规则：
- 每个门禁通过 → 写 evidence ref，并在同一 `update-ref` 事务里推进 node ref；
- G4 无 CIR/WC 不通过；G6 无 `quality`/独立重跑/能力记录不通过；G7 `stage`/回滚演练不通过；
- 门禁失败 → 不写 node ref；写 block evidence；
- 无“豁免/降级”通道；实验性变更直接新 generation；
- 证据 ref 不可删除；`superseded` 保留历史。

### 7.1 发布开关

`gaf.release.yaml` 的 `enabled` 决定是否进入发布路径：

| enabled | stage | 行为 | 证据 |
|---|---|---|---|
| `false` | `spike/trial` | 本地试用/丢弃原型；不跑 G7 | G6 即可 |
| `true` | `beta/production` | 跑 G7：notes/bundle/rollback/tag | G6 + G7 |

G7 的 `required` 只在 `enabled: true` 且 `stage` 为 beta/production 时生效。
`spike` 永远不得打 release tag；`trial` 不发布。
`gh` 只在需要远程 PR/Release 时校验；`hostAllowlist` 为空时 gh 可选。

### 7.2 可声称边界（claims / limitations）

G6/G7 evidence 不只写 pass/fail，还必须写：

- `capability.required/available/skipped`：验了什么、没验什么；
- `testsCollected` / `repeats`：是否真有测试执行、是否 repeat；
- `claims`：这条证据能声称什么；
- `limitations`：不能声称什么。

规则：

- required capability 缺失或 required check skipped → **不得 verified**；
  人工豁免必须写入 evidence 并由 A1/人类签署，不能默认；
- 纸面 rollback plan 不算演练；G7 需要 rollback drill evidence；
- 发布 notes 必须带“未验证清单”，不允许用“全绿”掩盖 skipped。


---

## 8. CLI 0.1.1-alpha.0

### 8.1 必须使用的 Git 能力

- `update-ref --stdin` 事务；
- `commit-tree`/`mktree`/`hash-object -w` 构造状态/证据对象；
- `worktree add/lock/remove`、`sparse-checkout`；
- `merge-tree --write-tree`；
- `cat-file --batch-check`/`ls-tree -r -z`/`rev-parse`；
- `notes --ref=dsh/evidence`；
- `tag -a`、`bundle create`、`push --atomic`；
- `for-each-ref`、`rev-list`、`range-diff`。

### 8.2 禁止

- 旧版兼容命令/回退路径；
- `git update-ref` 非 CAS 覆盖；
- `git worktree remove --force`；
- `git merge`/`rebase`/`reset`/`clean`/`checkout` 在 Hook 中；
- SemVer/弃用窗口命令；
- 旧 preset/旧 profile/旧 schema 适配。

### 8.3 版本

- Git ≥ 2.40；低于即拒绝启动；
- gh ≥ 2.50（仅远程 PR/Release）；
- 不做版本兼容矩阵；只支持当前 generation。

---

## 9. 度量

- 节点周期：specified→released；
- ref CAS 冲突率；
- G0–G7 失败率；
- 证据回放成功率；
- worktree 创建/清理失败率；
- merge-tree 冲突率；
- generation 变更频率；
- 子 Agent 冷启动数/成本；
- 人工介入次数；
- 事故恢复时间（从 ref 回放）；
- skipped-required 次数、evidence replay/flake 率；
- 失败清理残留数、重验成功率；
- 跨模块对账失败数；
- 超阈值模块数/重构节点数；
- 自检拒绝/第二签署次数。

反指标：LOC、提交数、Agent 数、审批数。

---

## 10. 实现计划入口

完整计划（20 个执行批次、WBS、覆盖矩阵、测试、风险）在：
[`../../人机架构设计-DSH预设模式插件开发计划/README.md`](../../人机架构设计-DSH预设模式插件开发计划/README.md)。

架构层只保留里程碑：

| 阶段 | 批次 | 目标 |
|---|---|---|
| P0 | E1–E2 | API/CLI 核实、fixture、Go/No-Go |
| P1 | E3–E6 | bundle/preset/Host/配置/只读 CLI |
| P2 | E7–E10 | refs/CAS/spec/evidence |
| P3 | E11–E16 | worktree/merge/G6/子 Agent/Commons |
| P4 | E17–E20 | G7/UI/测试/安装 |

验收：节点 ref 事务、worktree 隔离、父组装 merge-tree、证据回放、无兼容层。

---

## 11. 实验治理

- **破坏性变更默认允许**；任何 public/spec 变化 → generation+1；
- **无弃用窗口**；旧 generation 只读保留；
- **无迁移工具**；消费者 rebase/重放；
- **Version Reset**：架构不兼容时开新架构版本（`0.1.<patch>-alpha.0`），旧 refs 只读保留；
- **唯一例外**：安全/数据损坏可以强制 `superseded`，保留证据；
- 所有变更仍要 A1 批准 + V4 证据；实验不等于无治理。

---

## 12. 最小示例

```text
# 1. 冻结 spec
refs/dsh/specs/order.pricing.tax/3 -> commit(spec.md, scope.json, coverage.json)

# 2. 创建 worktree
git worktree add --detach .dsh/worktrees/order.pricing.tax/3 <baseWork>
git sparse-checkout init --cone
git sparse-checkout set modules/order/pricing/tax commons/money-kit/public
git worktree lock --reason "node tax generation 3" .dsh/worktrees/order.pricing.tax/3

# 3. 实现后提交 work ref
git update-ref refs/dsh/work/order.pricing.tax/3 <workCommit> <oldWork>

# 4. G6 验证
git worktree add --detach .dsh/verify/tax/3 <workCommit>
# tests...
git rev-parse HEAD^{tree} == candidate tree
git worktree remove .dsh/verify/tax/3

# 5. 状态事务
git update-ref --stdin <<EOF
start
update refs/dsh/nodes/order.pricing.tax <newState> <oldState>
update refs/dsh/evidence/order.pricing.tax/3/G6 <evG6> <oldEvG6>
prepare
commit
EOF
```

---

（完）
