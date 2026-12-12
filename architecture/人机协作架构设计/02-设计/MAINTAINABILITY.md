# GAF 可维护性接管（长期项目增补）

> 适用：GameVault 这类“单店起步、会持续加功能、要长期维护”的项目。
> 定位：不是新增阶段/门禁，而是给现有 G4/G6/G7 与运行时补**系统级对象**。
> 证据来源：[`CASE-GAMEVAULT.md`](CASE-GAMEVAULT.md)。

---

## 0. 一句话

GAF 当前擅长“**一个节点内部的契约与证据**”；长期项目还需要三样东西：

1. **谁签的**（Actor/Session/Approval）；
2. **在什么能力下验的**（Capability/Environment）；
3. **整体账对不对**（System/Invariant/Reconciliation）。

没有这三样，节点都绿了，系统仍可能不可维护。

---

## 1. 三条修正原则

### 1.1 系统级证据 > 节点级证据

节点 G6 通过只证明“这个节点的候选树在该命令下通过”，不证明：
订单金额 = 库存扣减 = 财务收入；跨模块幂等；补偿/冲正；跨模块数据可追溯。

因此需要**系统不变量（system invariant）**和**对账 evidence**，与节点 evidence 并列，不替代。

### 1.2 可声称边界 > 通过/失败

G6/G7 不只要回答“是否 pass”，还要回答：

- 在什么环境、什么能力下 pass；
- 哪些检查被 skipped；
- 测试收集数/重复次数；
- 这条证据**不证明什么**（claims / limitations / verifiedScope）。

**skipped 不能算 pass；纸面 rollback 不能算演练。**

### 1.3 失败路径是一等路径

验证失败 → 保留现场用于诊断，但必须有：
**受支持的清理 → 重验 → 证据 successor → 次数上限 → 升级 CCR/blocked**。
不能出现“guard 禁止清理，所以节点永远无法重验”的死锁。

---

## 2. 三个一等对象

### 2.1 Actor / Session / Approval

| 字段 | 位置 | 用途 |
|---|---|---|
| `actorRole` | evidence/approval | A1/M2/V4/... |
| `actorSession` | evidence/approval | 实际签的 Session id |
| `approverSession` | CIR/G4/G7/CCR | 与提案/实现不同的 Session |
| `approvalKind` | approval | `self` / `peer-A1` / `human` |
| `proposalSession` | CCR/Commons | 非自审比较 |

规则：
- 施工者不能签自己的 G6；
- A1 提案的 CCR 需要**另一个 A1 Session 或人类**裁决；
- spec freeze、G4 CIR/WC、G7 发布都要记录 session，不能只写 `"A1"`；
- 没有第二 A1 时，CCR 保持 open，节点保持 blocked；不得为了结项自批。

### 2.2 Capability / Environment

`evidence.json` 增：

```json
{
  "actor": {"role": "V4", "session": "..."},
  "capability": {
    "environmentFingerprint": "node26/darwin-arm64/chrome-.../git-2.40",
    "required": ["unit-tests", "contract-tests", "browser-chrome", "factcli"],
    "available": ["unit-tests", "contract-tests", "browser-chrome"],
    "skipped": ["factcli"],
    "testsCollected": 275,
    "repeats": 2
  },
  "claims": ["G6 证明候选树在...通过"],
  "limitations": ["未验证 Windows", "未做真实支付"]
}
```

规则：
- `required` 中任一 missing/skipped → 不得 `verified`，除非 A1/人类显式签署
  **已知未验证豁免**（写入 evidence，不能默认）；
- `testsCollected=0`、全部 skipped、command 未真正执行 → 不得 verified；
- 高风险/UI 项目至少重复 2 次；flaky 必须记录并隔离，不能只取一次绿色；
- `independentRerun=true` 必须由不同 Session 产生，不能硬编码。

### 2.3 System / Invariant / Reconciliation

在 spec 或 config 增加系统不变量（建议 `specs/system-invariants.json`）：

```json
{
  "schema": "gaf.system-invariants/0.1",
  "id": "gamevault.ledger",
  "owner": "A1",
  "invariants": [
    {
      "id": "order-total-equals-lines",
      "statement": "订单 total = 未取消明细 amount 之和 - 折扣",
      "nodes": ["gamevault.orders", "gamevault.finance"],
      "check": ["node", "scripts/check-ledger.mjs"],
      "tolerance": "0",
      "failure": "block-release"
    }
  ]
}
```

规则：
- 跨模块的关键账必须有一条可执行 check，不接受“人工看一眼”；
- 对账 evidence 与 G6/G7 同事务，失败不得 release；
- 容差必须显式（0 或业务允许值）；
- 系统不变量是 A1 签的，V4 只执行/报告，不修改；
- 没有系统不变量的项目至少要有“订单→库存→财务”的最小对账。

---

## 3. 六个控制（不加新门禁编号）

| ID | 控制 | 挂载 | 产物 | 失败模式 | 退役条件 |
|---|---|---|---|---|---|
| MBR | 模块边界/规模评审 | G4 | `module-review.json` | 单文件无限膨胀、修改传播不可控 | 规模阈值自动化且稳定 |
| DCR | 系统不变量/对账 | G4/G6 | `system-invariants.json` + `reconciliation.json` | 账/库存/报表对不上 | 对账进入常驻测试且零漂移 |
| EC | 证据能力/完整性 | G6 | evidence capability/claims | skipped 被当成 pass | 测试协议统一且自动采集 |
| FR | 失败恢复/清理 | 运行时 | `verify-clean` 记录/残留清单 | 失败 checkout 死锁 | checkout 完全临时化 |
| DC | 交付洁净度 | G7 | `delivery-manifest.json` + scan | 开发目录/密钥/演示 DB 进发布包 | 构建器强制隔离 |
| RI | 审批独立性 | G4/G7/CCR | actor/session/approvals | 自己签自己/第二 A1 缺失 | 身份服务自动化 |

所有控制都挂到现有 G4/G6/G7，不新增 G8/G9。

### 3.1 MBR：模块边界与规模评审

检查：
- 单文件/单模块规模（建议行数、函数数、公共导出数、依赖数）；
- 依赖方向（orders 不得反向依赖 finance；UI 不复制计费）；
- 公共接口稳定性（public API 变化必须有 `spec.diff.md` + 消费者）；
- 所有权（`gaf.ownership.yaml` 能表达模块 owner）；
- 拆分触发：超过阈值 → 拆分/重构节点，不是继续加功能。

产出：`module-review.json`（模块、规模、依赖、public API 数、owner、决定、后续节点）。

拆分不是“为了少行数”，而是**减少修改传播范围**。

### 3.2 DCR：系统不变量与对账

最小检查（长期 ERP 默认）：
- 订单金额 = 明细合计 - 折扣；
- 订单库存扣减/回滚 = 库存流水；
- 财务收入/成本/利润可从订单/资产/费用重算；
- 会员储值：充值≠收入，消费才确认收入；
- 幂等键/重复提交；补偿/冲正有记录。

产出：`system-invariants.json`（A1 签）+ `reconciliation.json`（V4/测试执行，含 command/结果/容差/失败动作）。

### 3.3 EC：证据能力与完整性

见 §2.2。额外要求：
- `quality` 不能只写“pass”；要带 skip/collect/repeat；
- 命令输出必须保留（有上限/脱敏）；
- `requiredCapabilities` 不满足时，输出 blocked，不是 verified；
- 发布前必须有“未验证清单”，不能用“全绿”掩盖 skipped。

### 3.4 FR：失败恢复与清理

协议：

```text
G6 fail
  → 保留 .dsh/verify/<id>/<gen>（诊断）
  → 记录 block evidence（attempt=1）
  → 显式 node_verify_clean（默认 clean；必要时 force=true，仅限 verifier checkout）
  → 重验（attempt=2）
  → 最多 N 次；仍失败 → CCR/新 generation/blocked
```

规则：
- 清理工具必须登记在工具表与架构；
- `force` 只允许 verifier throwaway，不允许 node worktree；
- 清理失败要登记残留，不静默；
- 旧 block evidence 保留，successor 引用 old attempt；
- `agent/disposed` 不得删除 refs/证据；worktree 残留要有清单。

### 3.5 DC：交付洁净度

发布包必须：
- 有 include/exclude 清单；
- 排除 `.agents/`、`.dsh/`、`.git/`、开发日志、worktree、真实数据库；
- 用干净演示数据（无真实联系方式/账号/密钥）；
- secret scan（token/key/密码/连接串）；
- evidence 日志脱敏；
- 生成 `delivery-manifest.json`（文件、SHA-256、来源、许可证）；
- release notes 写“可声称/不可声称”。

### 3.6 RI：审批独立性

- evidence/approval 记录 `actorSession`；
- G6、CIR、G4、G7 不自签；
- A1 提交的 CCR 由第二 A1/人类裁决；
- 人类会签只用于不可逆/高风险（发布、合规、真实数据），不是每个节点都签；
- 没有第二 A1 时，CCR 保持 open，不得“为了结项”自批。

---

## 4. 建议的字段扩展（0.1.2 计划）

| 对象 | 字段 | 说明 |
|---|---|---|
| Node | `blockedBy` | 阻塞原因（gate/CCR/agent） |
| Node | `evidenceAttempts` | gate → attempt 链/旧 evidence |
| Spec | `systemInvariants` | 可选；跨模块不变量 |
| Evidence | `actor`, `capability`, `claims`, `limitations`, `attempt`, `supersedes` | 见 §2 |
| Release | `deliveryManifest`, `secretScan`, `rollbackDrill` | 交付洁净度 |
| Verify | `verifyState` | `kept/cleaned/failed` |

> 这些是**增补**，不改变 0.1.1-alpha.0 的主字段；实施前先加 schema 测试，避免“文档先于实现”。

---

## 5. 《人月神话》映射

| 布鲁克斯概念 | GAF 落点 | 反模式 |
|---|---|---|
| 概念完整性 | A1 唯一契约裁决；CIR；MODEL 单一模型 | 多 Agent 各写一套 public |
| 外科手术队伍 | A1 + 小而高带宽 M2/V4；support agents 不参与核心设计 | 用更多 Agent 掩盖沟通问题 |
| 沟通成本 n(n−1)/2 | refs/evidence 交接；CB 指标；handoff 最小化 | 频繁开会/把上下文塞给所有 Agent |
| 第二系统效应 | 机制预算 MB；MBR；不新增无 failure 的机制 | 为“以后可能”加一堆门禁/服务 |
| 计划抛弃 | generation/no compatibility；spike/trial | 把原型直接当 production |
| 没有银弹 | GAF 只降低偶然复杂度；不承诺全自动 | 宣称“有了 GAF 就不会出错” |
| 巴比伦塔 | glossary/spec/coverage/证据；统一语言 | 各节点术语不同、文档不更新 |
| 里程碑 | gate/evidence 而非百分比 | “90% 完成”但没有 ref |

---

## 6. GAF 接管 / 不接管

| 事项 | 接管 | 接管层 |
|---|---|---|
| 跨模块账/库存/财务对账 | 是 | 架构 A1 定不变量；V4/测试执行；G6/G7 阻断 |
| 验证环境/能力/skip | 是 | 架构 + 插件 G6 |
| 失败清理/重验 | 是 | 运行时 + V4 工具 |
| 模块规模/边界/重构 | 是（规则与证据） | A1 + MBR；产品定稳定等级 |
| 审批身份/非自审 | 是 | actor/session + 工具约束 |
| 交付包洁净/密钥 | 是（扫描/清单） | G7 + 发布工具 |
| 具体计费/财务政策 | 否 | 产品/财务/人类 |
| 是否做权限/多店/支付 | 否 | 产品 P0 |
| 真实经营数据审计 | 否 | 人类/合规 |
| 云/多租户/SLA | 否（本期 OOS） | 未来架构 |

---

## 7. 验收与指标

### 7.1 验收（维护性 M1–M6）

- M1：失败 G6 → 保留 → clean → 重验 → 通过；清理失败有残留记录；
- M2：required capability 缺失/skipped → 不得 verified；
- M3：跨模块最小对账失败 → 不得 release；
- M4：模块规模/依赖超阈值 → G4 blocked/拆分节点；
- M5：A1 提案的 CCR 无第二会话 → 保持 open，不得自批；
- M6：发布包无开发目录/真实 DB/密钥；manifest 可校验。

### 7.2 指标

- skipped-required 次数；
- evidence replay/flake 率；
- 失败清理残留数/恢复时间；
- 跨模块对账失败数；
- 超阈值模块数/重构节点数；
- 自审拒绝次数；
- 发布包扫描问题数；
- handoff/context reset 次数（不用于考核 Agent）。

### 7.3 反指标

LOC 减少、提交数、Agent 数、审批数——都不是可维护性目标本身。
目标只是**修改传播范围更小、证据更可信、失败可恢复**。
