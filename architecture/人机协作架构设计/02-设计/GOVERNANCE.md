# 设计治理补强（GAF 0.1.1-alpha.0）

> 本文把 P0/P1/P2 评审意见落成可执行控制。原则：
> **只加能消除具体失败的控制；每个机制必须有失败模式、产物、退休条件。**
> 控制不是新门禁编号，而是挂到现有 G0–G7 与 4 个决策点上。

---

## 0. 控制总表

| ID | 控制 | 挂载点 | 产物 | 失败 |
|---|---|---|---|---|
| CIR | 概念完整性评审 | G4 / G7 | `concept-review.json` | 拒绝 |
| MB | 机制预算 | 每版规划 | `docs/mechanisms.md` | 拒绝新增 |
| WC | 愿望覆盖矩阵 | G1 / G4 | `specs/WISH-COVERAGE.md` | 不得 specified |
| WCR | 愿望确认 | G1 / G4 | `docs/WISH-RESTATEMENT.md` + 人类确认 | 不得 freeze |
| EQ | 证据质量 | G6 | `evidence.json.quality` | 不得 verified |
| RS | 原型/发布阶段 | G7 | `gaf.release.stage` | 不得发布 |
| CB | 协作预算 | 全程 | 指标/审计 | 暂停派发 |
| CD | 契约差异/消费者影响 | G4 / G6 | `spec.diff.md` | 不得 freeze |
| CG | 公地治理 | G4 / G5 | `commons.json` | 不得 publish |
| CE | CCR 经济学 | CCR | `ccr.json.impact` | 不得批准 |
| TM | 信任模型 | 安装/CLI | 校验和/allowlist | 拒绝启动 |
| MBR | 模块边界/规模评审 | G4 | `module-review.json` | 拒绝 freeze/要求拆节点 |
| DCR | 系统不变量/对账 | G4/G6 | `system-invariants.json` + `reconciliation.json` | 不得 release |
| EC | 证据能力/完整性 | G6 | evidence capability/claims | 不得 verified |
| FR | 失败恢复/清理 | 运行时 | verify-clean/residue | 不得重验/升级 CCR |
| DC | 交付洁净度 | G7 | `delivery-manifest.json` + scan | 不得发布 |
| RI | 审批独立性 | G4/G7/CCR | actor/session/approvals | 不自批保持 open |

> 新增控制都必须有 failure/owner/cost/retire，详见 [`MAINTAINABILITY.md`](MAINTAINABILITY.md) §3。

---

## 1. P0-1 概念完整性评审（CIR）

### 何时

- spec freeze（G4）前；
- release（G7）前；
- 任何 CCR 改变 public 契约后。

### 谁

- A1 签；M2/V4 提供输入；不得自批。

### 检查

- [ ] 术语只来自 `docs/glossary.md`，没有同义新词；
- [ ] public 命名/错误码/边界风格与现有节点一致；
- [ ] 没有重复概念/重复 public 类型；
- [ ] 消费者清单完整（谁依赖这个 public）；
- [ ] 新能力没有破坏 `MODEL.md` 的唯一模型。

### 产物

`refs/dsh/evidence/<id>/<generation>/G4/concept-review.json`：

```json
{
  "schema": "gaf.concept-review/0.1",
  "node": "order.pricing.tax",
  "generation": 3,
  "terms": ["tax", "line"],
  "consumers": ["order.pricing"],
  "duplicates": [],
  "decision": "pass",
  "reviewer": "A1",
  "at": "2026-12-11T06:00:00Z"
}
```

失败 → 不 freeze；不得用“先实现后补”绕过。

---

## 2. P0-2 机制预算（MB）

每个服务/工具/门禁/配置项都必须在 `docs/mechanisms.md` 登记：

| 字段 | 说明 |
|---|---|
| `id` | 服务/工具/门禁 ID |
| `failure` | 它消除的具体失败模式 |
| `owner` | 负责角色 |
| `cost` | 维护/认知/运行成本 |
| `retire` | 什么条件下删除/合并 |

规则：

1. 答不出 `failure` 的机制不得新增；
2. 每版新增机制前，必须先合并/删除一个旧机制，或给出“为什么不能”；
3. 版本评审时检查“僵尸机制”：无证据使用、无 owner、无 failure；
4. 机制预算优先于功能预算。

> 目的：防止 GAF 自己变成“流程第二系统”。

---

## 3. P0-3 愿望覆盖矩阵（WC）

`specs/WISH-COVERAGE.md` 由 A1 生成：

| WISH 必须有 | REQ | 节点 spec | 验收例子 | 证据 |
|---|---|---|---|---|
| 记一笔收支 | REQ-001 | `entry.create` | 输入 200 → 保存 | G6 |
| 月汇总 | REQ-001 | `report.monthly` | 3 笔求和 | G6 |

规则：

- 每条“必须有”至少一个验收例子；
- 没有验收例子的条目不得进入 `specified`；
- 非目标不进入矩阵，但要在 REQ 保留；
- 用户确认《愿望复述》后才 freeze。

---

## 3.1 P0-3a 愿望确认（WCR）

- 触发：spec freeze 前；只有 WISH 时；
- 谁：P0 人类/产品负责人确认；A1 生成《愿望复述》，不能自己确认；
- 检查：
  - 每条 must-have 有验收例子；
  - 非目标明确；
  - 假设/默认档写明；
  - 风险/不可逆点写明；
  - 用户确认记录（session/时间/渠道）；
- 产物：`docs/WISH-RESTATEMENT.md` + `wish-confirmation.json`（或 evidence 附件）；
- 规则：没有确认记录不得 `specified`/freeze；A1 不能代替用户确认；
  当前插件由 `node_create`/`node_spec_freeze` 在有 `docs/WISH-RESTATEMENT.md` 时强制校验；
- failure：做错方向；retire：愿望确认被集成到交互式模板后可简化，但保留记录。

## 4. P0-4 证据质量（EQ）

G6 的 `evidence.json` 增加 `quality`：

```json
{
  "schema": "gaf.evidence/0.1",
  "node": "order.pricing.tax",
  "generation": 3,
  "gate": "G6",
  "command": "make test",
  "environment": "node20/win32",
  "inputs": {"tree": "..."},
  "outputs": {"exit": 0},
  "quality": {
    "replayCommand": "make test",
    "independentRerun": true,
    "readability": "pass",
    "duplication": "none",
    "naming": "pass"
  },
  "verifier": "V4",
  "at": "..."
}
```

规则：

- `replayCommand` 必须可由另一个 Agent 重跑；
- `independentRerun` 必须由 V4 执行，施工者不能自签；
- 可读性/重复/命名由审查清单判断，不靠“测试绿”；
- 缺 `quality` 或重跑失败 → 不得 `verified`。

---

## 5. P0-5 原型/发布阶段（RS）

`gaf.release.yaml` 增加 `stage`：

| stage | 含义 | 允许 tag | 要求 |
|---|---|---|---|
| `spike` | 丢弃原型 | 否 | 验证后删除/隔离 |
| `trial` | 本地试用 | 否 | `release.enabled:false` |
| `beta` | 受控试用 | 是 | G6 + G7 + rollback |
| `production` | 正式 | 是 | beta + 演练 + A1 |

规则：

- `spike` 永远不得打 release tag；
- `trial` 不跑 G7；
- `beta/production` 必须 G7 + rollback 演练；
- rollback 必须实际执行过一次，不是纸面计划。

---

## 6. P1-6 协作预算（CB）

记录每个节点/批次：

- handoff 次数（父→子、子→父）；
- context reset 次数（新会话/重新注入）；
- 跨节点等待时间；
- 参与 Agent 数。

规则：

- 只有独立 scope 的任务可并行；
- 进度落后时**不得加 Agent**（布鲁克斯法则的 AI 版）；
- `maxAgents` 是上限，不是目标；
- 协调成本超过阈值 → 降并发/拆小任务，而不是加人。

---

## 7. P1-7 契约差异/消费者影响（CD）

public 变化时，spec commit 增加 `spec.diff.md`：

- 改了什么（public 字段/错误码/行为）；
- 谁受影响（消费者节点/REQ）；
- 需要哪些契约测试；
- 是否需要新 generation。

规则：

- 没有 `spec.diff.md` 的 public 变化不得 freeze；
- 消费者清单为空也要显式写“无”；
- 用 `range-diff` 做审查辅助，不作为唯一证据。

---

## 8. P1-8 公地治理（CG）

`refs/dsh/commons/<asset>/<generation>` 增加 `commons.json`：

```json
{
  "schema": "gaf.commons/0.1",
  "asset": "money-kit",
  "generation": 2,
  "owner": "C2",
  "approver": "A1",
  "consumers": ["order.pricing.tax"],
  "publicApi": ["roundHalfUp"],
  "removal": "only after consumers migrate"
}
```

规则：

- 公地发布前列出消费者；
- 节点只读公地，不写；
- 公地变更需 A1 批准；
- 删除/替换需消费者迁移证据。

---

## 9. P1-9 CCR 经济学（CE）

`ccr.json` 增加 `impact`：

```json
{
  "impact": {
    "scope": "parent+2 children",
    "time": "2 batches",
    "risk": "medium",
    "alternatives": ["defer", "split"],
    "secondSystemCheck": "does not add a new mechanism"
  }
}
```

规则：

- 每个 CCR 必须给影响/替代/不处理后果；
- 允许 `reject/defer`，不是所有 CCR 都要做；
- 触发“第二系统”检查：是否只是加功能/加机制；
- 决定要记录理由，不只记录结果。

---

## 10. P1-10 信任模型（TM）

信任边界：

| 边界 | 信任 | 控制 |
|---|---|---|
| DSH 核心 | 可信 | 不修改 |
| bundle | 需验证 | checksum/签名/allowlist |
| preset | 需验证 | 来源/版本/权限 |
| CLI | 需验证 | 绝对路径/版本/allowlist |
| 仓库 | 半可信 | scope/guard/evidence |
| 外部网络 | 不可信 | host allowlist/无默认网络 |

规则：

- 安装 bundle 校验 checksum；
- 依赖 pin 版本，禁止浮动 latest；
- secret 扫描；不把 token 写入 refs/evidence；
- `gh`/网络仅在 allowlist；
- 任何“跳过校验”的开关都不提供。

---

## 10.1 P0-10a 模块边界/规模（MBR）

- 挂 G4；检查单文件/模块规模、依赖方向、public API 数量、消费者、owner；
- 超阈值 → 拆节点/重构节点，不允许“继续加功能”；
- 产出 `module-review.json`；详细阈值见 [`MAINTAINABILITY.md`](MAINTAINABILITY.md) §3.1；
- failure：修改传播范围不可控；retire：规模阈值自动化且稳定。

## 10.2 P0-10b 系统不变量/对账（DCR）

- 挂 G4/G6；跨模块订单→库存→财务/会员/报表必须有可执行 check；
- `system-invariants.json` 由 A1 签；`reconciliation.json` 由 V4/测试执行；
- 容差必须显式；失败不得 release；见 [`MAINTAINABILITY.md`](MAINTAINABILITY.md) §2.3/§3.2。

## 10.3 P0-10c 证据能力/完整性（EC）

- 挂 G6；evidence 写入 `capability.required/available/skipped/testsCollected/repeats`、
  `claims`/`limitations`；
- required check skipped 或能力缺失 → 不得 verified；
- 人工豁免必须写入 evidence 并由 A1/人类签署；
- 见 [`MAINTAINABILITY.md`](MAINTAINABILITY.md) §2.2/§3.3。

## 10.4 P0-10d 失败恢复/清理（FR）

- G6 失败保留 verify checkout；必须通过 `node_verify_clean` 清理后重验；
- `force` 只允许 verifier throwaway；旧 block evidence 保留并 successor 引用；
- 清理失败登记 residue；重验超限/能力缺失 → CCR/新 generation；
- 见 [`GAF-RUNTIME.md`](GAF-RUNTIME.md) §4.4 与 [`MAINTAINABILITY.md`](MAINTAINABILITY.md) §3.4。

## 10.5 P0-10e 交付洁净度（DC）

- G7 必须生成 `delivery-manifest.json`、include/exclude、secret scan；
- 排除 `.agents/.dsh/.git`、开发日志、worktree、真实数据库；
- 干净演示数据；release notes 带未验证清单；
- 见 [`MAINTAINABILITY.md`](MAINTAINABILITY.md) §3.5。

## 10.6 P0-10f 审批独立性（RI）

- evidence/approval 记录 actorSession；G6/CIR/G4/G7 不自签；
- A1 提案的 CCR 由第二 A1/人类裁决；没有第二人就保持 open；
- 见 [`MAINTAINABILITY.md`](MAINTAINABILITY.md) §2.1/§3.6。

## 11. P2-11 指标

在现有 4 个指标外增加领先指标：

- spec churn（每版 public 变化数）；
- cross-node contract breaks；
- handoff/context reset 次数；
- evidence replay failure；
- CCR reject/defer 比例；
- mechanism count / retired count。

指标用于发现问题，不用于考核 Agent。

---

## 12. P2-12 保留/GC

- `refs/dsh/**` 不自动删除；
- evidence/bundle 保留期由 `docs/retention.md` 定义；
- 维护窗口执行 GC/repack，不在 Hook 中做；
- 恢复演练每 5 批一次；
- 旧 generation 只读，不迁移。

---

## 13. P2-13 ADR/概念地图

- `docs/adr/`：每个重大取舍一页（背景/选项/决定/后果/失效条件）；
- `docs/concept-map.md`：一张图把 WISH/SPEC/WORK/EVIDENCE/RELEASE 与 refs 对应起来；
- ADR 变更不覆盖旧 ADR，新增编号。

---

## 14. P2-14 版本变更说明

每个 `0.1.<patch>-alpha.0` 版本必须有：

- 改了什么；
- 谁需要重放/重跑；
- 哪些 public/contract 变了；
- 哪些机制新增/退休；
- 已知风险。

无兼容，但不能无说明。

---

## 15. 执行顺序

```text
E2  WC + CIR 模板 + MB 登记
E10 CIR 首次执行 + CD/CE 试点
E16 EQ 独立重跑 + CG 公地清单
E20 RS 发布阶段 + TM 校验 + P2 指标/ADR/变更说明
M*  MBR/DCR/EC/FR/DC/RI（见 14 号计划，挂 E10/E16/E17/E19/E20）
WCR + W1–W6（见 15 号计划；WCR 挂 G1/G4）
```

控制失败 → 停在当前批次，不进入下一批；不得“先发布后补”。
