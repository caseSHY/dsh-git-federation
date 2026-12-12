# MODEL — GAF 0.1.1-alpha.0 唯一字段字典

> 本文件是 Node/Spec/Scope/Coverage/Evidence/Config/Ref 的**唯一权威字段定义**。
> 其他文档只链接到这里，不重复字段表。版本线：`0.1`；当前文档版本 `0.1.1-alpha.0`。

---

## 0. 词汇

| 词 | 定义 |
|---|---|
| `generation` | 节点契约世代；每次 public/spec/work 变化 +1 |
| `configRevision` | 用户配置快照世代；配置变化 +1 |
| `releaseVersion` | 发布版本 `0.1.<patch>-alpha.0`；第三位递增 |
| `architectureVersion` | 当前 `0.1.1-alpha.0`；只出现在文档/发布，不进 node |
| `state` | `refs/dsh/nodes/<id>` 指向的 commit |
| `config` | `refs/dsh/config/<configRevision>` 指向的 commit |
| `spec` | `refs/dsh/specs/<id>/<generation>` |
| `work` | `refs/dsh/work/<id>/<generation>` |
| `evidence` | `refs/dsh/evidence/<id>/<generation>/<gate>` |

---

## 1. Node

`refs/dsh/nodes/<id>` 指向的 `node.json`：

| 字段 | 类型 | 必填 | 存储/派生 | 说明 |
|---|---|---|---|---|
| `schema` | const | 是 | 存储 | `dsh.node/0.1` |
| `id` | string | 是 | 存储 | 点分路径，`^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$` |
| `parent` | string/null | 是 | 存储 | 父节点 id |
| `children` | string[] | 是 | 存储 | 子节点 id |
| `generation` | int | 是 | 存储 | 契约世代，>=0 |
| `phase` | enum | 是 | 存储 | `specified/working/verified/released/superseded` |
| `status` | enum | 是 | 存储 | `active/blocked/failed` |
| `configRef` | ref | 是 | 存储 | `refs/dsh/config/<configRevision>` |
| `configHash` | hash | 是 | 存储 | 配置 commit 内容哈希 |
| `specRef` | ref | 是 | 存储 | `refs/dsh/specs/<id>/<generation>` |
| `specHash` | hash | 是 | 存储 | spec commit 内容哈希 |
| `workRef` | ref | 是 | 存储 | `refs/dsh/work/<id>/<generation>` |
| `workTreeHash` | hash | 否 | **派生** | `workRef^{tree}` 的哈希；缓存，可重算 |
| `gates` | map | 是 | 存储 | `{G0..G7: evidenceRef}` |
| `ccr` | ref/null | 是 | 存储 | 未决 CCR |
| `supersedes` | string/null | 是 | 存储 | 被取代的 generation/ref |
| `updatedAt` | datetime | 是 | 存储 | ISO-8601 |

状态树只含：

```text
node.json
scope.json
evidence.index.json
```

`node.json.specRef` 是 spec 的唯一指针。

---

## 2. Spec

`refs/dsh/specs/<id>/<generation>` 的树：

```text
spec.md          # Public / Internal 双轨
scope.json       # 该 generation 的 scope 快照
coverage.json    # 复合节点必需；叶子可空
spec.diff.md     # 可选：public 变化/消费者影响
```

`spec.md` 必须包含：

- `## Public`：职责、输入、输出、错误、非功能、示例；
- `## Internal`：实现约束、不变量、设计说明；
- `## Children`（复合节点）：子节点 public ref + 覆盖职责。

变更规则：public/internal 任一变化 → `generation + 1`；旧 generation 只读。

---

## 3. Scope

`scope.json`（也允许 `scope.yaml` 编辑，编译为 JSON）：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `schema` | const | 是 | `gaf.scope/0.1` |
| `node` | string | 是 | 节点 id |
| `generation` | int | 是 | 对应节点 generation |
| `read` | string[] | 是 | 允许读的路径/资产 |
| `write` | string[] | 是 | 允许写的路径 |
| `readonly` | string[] | 是 | 只读（spec/WISH/refs） |
| `deny` | string[] | 是 | 显式拒绝（兄弟/公共内部） |
| `worktree` | path | 是 | `.dsh/worktrees/<id>/<generation>` |
| `sparse` | string[] | 是 | worktree 物理子集 |

默认拒绝；未列即不可。父目录白名单必须排除子节点 `src/tests`。

---

## 4. Coverage

`coverage.json`：

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `schema` | const | 是 | `gaf.coverage/0.1` |
| `parent` | string | 是 | 父节点 id |
| `children` | string[] | 是 | 子节点 id |
| `inputs` | array | 是 | 父输入 → 子/编排覆盖 |
| `outputs` | array | 是 | 父输出 → 子/编排覆盖 |
| `errors` | array | 是 | 父错误 → 子错误映射 |
| `invariants` | array | 是 | 父不变量 → 子/编排 |
| `nonFunctional` | array | 是 | 延迟/吞吐/资源分解 |
| `orchestration` | string[] | 是 | 父负责的组合 |
| `undeclaredState` | string[] | 是 | 必须为空 |

---

## 5. Evidence

`refs/dsh/evidence/<id>/<generation>/<gate>` 的 commit：

```text
evidence.json    # 命令/环境/输入/输出哈希/验证者/时间/质量
report.txt       # 人类可读报告
logs/            # 可选日志
```

`evidence.json` 的 `quality` 至少含：

- `replayCommand`：另一个 Agent 可重跑的命令；
- `independentRerun`：V4 独立重跑为 true；
- `readability` / `duplication` / `naming`：质量审查结果。

没有 `quality` 或重跑失败 → 不得 `verified`。

`evidence.json` 增补（长期维护档，0.1.2 计划；见 `MAINTAINABILITY.md`）：

- `actor`：`{ role, session }`，实际签署者；
- `capability`：`required/available/skipped/testsCollected/repeats/environmentFingerprint`；
- `claims`/`limitations`：这条证据能/不能声称什么；
- `attempt`/`supersedes`：失败重验的证据链。

规则：
- required capability 缺失或 required check skipped → 不得 `verified`；
- 人工豁免必须写入 evidence 并由 A1/人类签署；
- `testsCollected=0`、全部 skipped、命令未真正执行 → 不得 `verified`。

### 5.1 可维护性扩展（0.1.2 计划）

以下是长期项目需要的字段，**当前 0.1.1 实现未全部写入**，实施前必须加 schema 测试：

| 对象 | 字段 | 用途 |
|---|---|---|
| Node | `blockedBy` | gate/CCR/agent 阻塞原因 |
| Node | `evidenceAttempts` | gate → 失败/成功 attempt 链 |
| Spec | `systemInvariants` | 跨模块不变量（也可 `specs/system-invariants.json`） |
| Evidence | `actor`, `capability`, `claims`, `limitations`, `attempt`, `supersedes` | 见上 |
| Release | `deliveryManifest`, `secretScan`, `rollbackDrill` | 交付洁净/回滚演练 |
| Verify | `verifyState` | `kept/cleaned/failed` |

`systemInvariants` 至少包含：id、statement、涉及节点、check command、tolerance、failure action。
详见 [`MAINTAINABILITY.md`](MAINTAINABILITY.md)。

`gates` 的 4 个决策点（实现仍用 G0–G7 检查）：

| 决策 | 检查 |
|---|---|
| 能否开始 | G0 权限 + G1 范围 |
| 能否行动 | G3 行动 + G4 结构 |
| 能否验证 | G5 完整性 + G6 独立验证 |
| 能否发布 | G7 发布 |

`G5` 是横切完整性检查，不是独立阶段门。

---

## 6. Config

`refs/dsh/config/<configRevision>` 的树：

```text
WISH.md
AGENTS.md
gaf.config.yaml
gaf.policy.yaml
gaf.commands.yaml
gaf.ownership.yaml
gaf.release.yaml
specs/**
docs/**
```

`gaf.config.yaml` 关键字段（完整模板见 `../03-默认配置/gaf.config.yaml`）：

| 字段 | 必填 | 说明 |
|---|---|---|
| `schema` | 是 | `gaf.config/0.1` |
| `configRevision` | 是 | 配置世代 |
| `project` | 是 | name/root/defaultBranch |
| `roles` | 是 | a1/m2/c2/v4 |
| `budgets` | 是 | maxDepth/maxAgents/maxTurns/maxWallClockMinutes/maxCost |
| `cli` | 是 | gitPath/ghPath/require/hostAllowlist |
| `refs` | 是 | namespace/worktreeRoot |
| `policies` | 是 | default/commands/ownership/release |

`cli.gitPath/ghPath` 锁定前必须是绝对路径；`auto` 只允许在 bootstrap 阶段，
由 `ConfigService` 解析后写回。

---

## 7. Ref 布局

```text
refs/dsh/config/<configRevision>
refs/dsh/nodes/<id>
refs/dsh/specs/<id>/<generation>
refs/dsh/work/<id>/<generation>
refs/dsh/evidence/<id>/<generation>/<gate>
refs/dsh/ccr/<id>/<seq>
refs/dsh/releases/<releaseVersion>
refs/dsh/commons/<asset>/<generation>
```

- 状态转换：`commit-tree` + `update-ref --stdin` 的 `start/prepare/commit` + CAS；
- 证据 ref 与 node ref 同一事务；
- 失败 attempt 写 block evidence，不覆盖 pass gate ref；成功 successor 引用旧 attempt；
- 禁止 `--batch-updates`/`--no-deref`/force；唯一例外：`node_verify_clean force=true`
  仅用于 `.dsh/verify` throwaway checkout；
- 发布 tag：`dsh/releases/<releaseVersion>`（如 `0.1.1-alpha.0`）。

---

## 8. 发布版本

- `releaseVersion` 格式：`0.1.<patch>-alpha.0`；
- 当前 `0.1.1-alpha.0`；后续只递增第三位：`0.1.2-alpha.0`、`0.1.3-alpha.0`……
- 发布 tag：`dsh/releases/<releaseVersion>`；
- 版本变化不保证兼容；旧 release 只读保留。
