# 面向愿望的契约-证据编程（WOCEP）

> **Wish-Oriented Contract-Evidence Programming**
> 中文简称：**愿望编程**；工程名：**契约-证据编程**。
> 这是 GAF 0.1.1-alpha.0 的方法论层：不替代 OOP/FP/DDD/TDD，而是规定“人类愿望如何变成可维护的软件”。

---

## 0. 一句话

**愿望是输入，契约是编译产物，代码是投影，证据是放行条件，generation 是演化单位。**

> 命名说明：用户口语可叫“**愿望编程**”；工程名用 **WOCEP**，避免被误解为“许愿就行”。
> 不叫“提示词编程”，因为提示词只是输入方式；不叫“证据编程”，因为证据只是后半程；
> 不叫“面向对象编程”，因为对象/函数只是实现层，WOCEP 管的是意图与契约。

传统开发把“代码”当第一公民；愿望编程把 **Wish、Contract、Evidence** 当第一公民，代码只是实现之一。

---

## 1. 为什么需要新范式

### 1.1 现有范式的盲区

| 范式 | 擅长 | 不解决 |
|---|---|---|
| OOP/FP | 代码组织、抽象、复用 | 谁决定契约、证据是否可信、跨 Agent 如何交接 |
| DDD | 领域模型/边界 | 愿望到模型的翻译责任、发布治理、长期证据 |
| TDD | 测试驱动实现 | 需求是否正确、测试是否被跳过、跨模块是否对账 |
| DevOps | 构建/部署/可观测 | 人类愿望、概念完整性、多 Agent 的权责 |
| 传统项目管理 | 进度/资源 | AI Agent 的冷启动、上下文、证据、自审 |

人机协作的新 failure 不是“代码不会写”，而是：

1. 愿望没澄清就开写；
2. 契约被实现者偷偷扩大/缩小；
3. 多 Agent 各写一套，概念不一致；
4. 测试绿了但关键检查被 skip；
5. 失败后现场无法清理/重验；
6. 模块越改越耦合，最后没人敢动；
7. 交付包混入开发过程/真实数据。

### 1.2 布鲁克斯的提醒

- 概念完整性比功能数量重要（第 16 章）；
- 大型系统需要“外科手术队伍”，不是人海（第 15 章）；
- 沟通成本按 n(n−1)/2 增长，向落后项目加人只会更慢（第 7 章）；
- 第二系统容易画蛇添足（第 17 章）；
- 计划抛弃原型，不要把它直接发布（第 23 章）；
- 没有银弹：本质复杂度不会因工具消失（第 28 章）；
- 少数关键文档是项目管理的枢轴（第 22 章）；
- 整体集成/测试是独立问题（第 25 章）；
- 坏消息要早说，别让“一天一天”拖成灾难（第 26 章）。

WOCEP 把这些原则落成**角色、契约、门禁、证据与模块演化**，而不是口号。

---

## 2. 范式定义

### 2.1 五个一等工件

```text
WISH ──编译──► CONTRACT ──实现──► WORK ──证明──► EVIDENCE ──放行──► RELEASE
```

| 工件 | 内容 | 负责人 | 完成标志 |
|---|---|---|---|
| WISH | 结果、用户、必须有、非目标、例子、底线、验收 | 人类 P0 | 人类确认《愿望复述》 |
| CONTRACT | REQ/ARCH、模块图、node spec、scope、coverage、WC、CIR | A1 | G4 通过，specHash 冻结 |
| WORK | 隔离 worktree 内的实现与测试 | M2 | workRef + 变更集 |
| EVIDENCE | 独立 replay、tree/hash、quality、capability、claims | V4 | G6 通过，claims 明确 |
| RELEASE | tag/bundle/manifest/rollback drill | A1/P0 | G7 通过，可回滚 |

### 2.2 三个循环

```text
编译循环：WISH → REQ/ARCH/模块图/SPEC/WC → 人类确认 → G4
实现循环：CONTRACT → worktree/模块 → 本地测试 → workRef
演化循环：EVIDENCE/RELEASE → 反馈 → CCR/新 generation → 重编译
```

不是瀑布：编译循环可以在 spike/trial 中快速迭代；但**进入 working 前契约必须冻结**。

### 2.3 六条法则

1. **愿望先于代码**：没有《愿望复述》不写 spec；
2. **契约先于实现**：没有 public/internal + 验收不实现；
3. **模块先于拼接**：先定义模块 public seam，再组装；
4. **证据先于信任**：没有可复现证据不 verified；
5. **代际先于兼容**：变化用新 generation，不背旧兼容层；
6. **人类拥有不可逆决定**：发布/合规/真实数据/范围取舍必须人类签署。

### 2.4 “不是愿望思维”

WOCEP 不是“用户随便说，AI 猜着做”。愿望必须被编译成：

- 可执行验收例子；
- 明确的非目标；
- 可检查的模块边界；
- 可复现的证据命令；
- 明确的未验证清单。

---

## 3. 人机协作：手术团队，不是 Agent 人海

### 3.1 角色编组

```text
P0 人类产品负责人
  └─ A1 首席架构师/概念完整性
       ├─ M2 节点实现者（主刀）
       ├─ V4 独立验证者（监理）
       └─ Support Agents（测试/检索/文档/机械改动）
```

| 布鲁克斯角色 | GAF 映射 | 职责 |
|---|---|---|
| 外科医生/首席程序员 | M2 | 亲自实现、测试、交付 workRef |
| 副手 | 第二个 M2/工具 Agent | 备份、独立小任务 |
| 护士/麻醉 | Support Agents | 测试、环境、日志、格式、检索 |
| 结构师 | A1 | 概念完整性、契约、模块边界、裁决 |
| 测试小组 | V4 | 独立验证、证据、block |
| 产品负责人 | P0 人类 | 愿望、取舍、不可逆决定 |

### 3.2 决策权

| 决定 | 谁决定 | 谁执行 | 谁验证 |
|---|---|---|---|
| Wish 与非目标 | P0 人类 | A1 编译 | V4 检查可验收性 |
| 概念/术语/public 契约 | A1 | M2 | V4/CIR |
| 模块拆分/重构 | A1 | M2 | V4/MBR |
| 系统不变量/对账容差 | A1 | M2/V4 | V4/DCR |
| 节点实现方案 | M2 | M2 | V4 |
| G6 通过/阻塞 | V4 | V4 | A1 复核 |
| 发布/合规/真实数据 | P0 人类 + A1 | A1 | V4/G7 |
| CCR 裁决 | 第二 A1/人类 | A1 | 记录 |

### 3.3 沟通预算

- 只通过 refs/契约/证据交接，不靠聊天记忆；
- 每次 handoff 必须有“交接包”，不是“你看一下”；
- 记录 handoff/context reset 次数；
- **进度落后不加 Agent**：先缩范围、拆小任务、补证据；
- `maxAgents` 是上限，不是目标。

---

## 4. 模块化拼接：模块是变化单位

### 4.1 模块定义

一个模块 = **一个可独立修改、独立验证、公共契约可描述的变化单位**。

```text
Module = {
  id,
  responsibility,
  public,        // 其他模块只能依赖这个面
  internal,      // 私有实现/数据
  dependsOn,     // 只依赖其他模块 public
  mustHaves,     // 对应 WISH
  invariants,    // 本模块与跨模块不变量
  tests          // contract tests + unit tests
}
```

### 4.2 拼接原则

- **信息隐藏**：只暴露 public，internal 不作为依赖；
- **依赖倒置**：父/消费者依赖抽象契约，不依赖实现；
- **无环依赖**：模块图必须可拓扑排序；
- **组合优于继承**：通过 public 组合，不共享内部状态；
- **契约测试**：消费者对 public 的假设必须可执行；
- **公共 seam**：每个模块都有稳定的 public 面，重构不破坏消费者。

### 4.3 模块修改：两类变化

| 类型 | public 变化 | 证据要求 | 版本 |
|---|---|---|---|
| 行为保持重构 | 不变 | 原契约测试 + 新测试；module-review；G6 | 新 generation，`publicDelta=none` |
| 公共变更 | 变 | `spec.diff.md` + 消费者清单 + 迁移例子 + 契约测试 | 新 generation，消费者 rebase |

规则：

- 修改前先写 **change intent**：为什么改、影响谁、不做什么；
- 修改后必须过 **MBR**（规模/依赖/所有权）与 **DCR**（系统不变量）；
- 禁止“顺手重构”混进功能节点；重构单独节点；
- 禁止静默扩大 public；契约不对就 CCR；
- 旧 generation 只读，不迁移旧代码。

### 4.4 现代设计模式的取舍

| 模式 | 在 GAF 中的落点 | 是否默认 |
|---|---|---|
| 信息隐藏（Parnas） | public/internal + scope | 必须 |
| 端口/适配器、六边形 | domain contract 与 UI/DB/CLI adapter 分离 | 必须 |
| 依赖倒置 | 父依赖子 public；模块图无环 | 必须 |
| 策略/纯函数 | 计费/定价等易变规则独立模块 | 推荐 |
| 契约测试/消费者驱动 | spec.diff + 消费者 + WC | 必须 |
| 模块化单体 | 单仓 + 模块 public，不先拆微服务 | 默认 |
| 绞杀者/新 generation | 旧模块保留只读，新模块逐步替代 | 推荐 |
| Saga/补偿 | 跨模块业务动作 + 对账/冲正证据 | 有跨模块事务时 |
| Repository/Unit of Work | 产品数据访问边界；GAF 只管契约/证据 | 产品选择 |
| ADR | 重大取舍记录 | 推荐 |
| 事件溯源/CQRS | refs 是事件日志；不默认引入消息总线 | 谨慎 |
| 微服务/事件总线/DI 容器 | 没有 failure/scale 证据不引入 | 不默认 |
| 特性开关 | release.enabled/stage/spike/trial | 仅发布治理 |

> 原则：**模式是消除具体 failure 的工具，不是架构装饰**。答不出 failure 的模式不引入（机制预算）。

---

## 5. 许愿式编程的工程化

### 5.1 Wish 必须可编译

WISH 最少包含：

- 结果（谁在什么场景得到什么）；
- 必须有（must-have）；
- 明确不做（non-goals）；
- 一个可执行例子；
- 底线（安全/隐私/合规/预算）；
- 验收人。

A1 输出《愿望复述》：

- 逐条复述 + 假设；
- 每条 must-have 的验收例子；
- 非目标；
- 模块候选图；
- 风险/不可逆点；
- 需要人类确认的问题（最多 3 个）。

### 5.2 从 WISH 到模块图

```text
WISH must-haves
  → 业务能力
    → 模块候选（一个变化单位）
      → public/internal
        → 依赖图（无环）
          → node spec/scope/coverage
```

模块不是按技术层拆（controller/service/repo），而是按**变化原因**拆。

### 5.3 从模块图到节点

- 一个模块可以对应一个 node；
- 复合 node 用 coverage 证明父职责被完整覆盖；
- commons 是跨模块共享的 public 资产，单独审批；
- 父节点只组装 public，不读子 internal；
- 每个 node 的 scope/sparse 是模块边界在文件系统上的投影。

### 5.4 从修改到新 generation

```text
change intent
  → impact analysis（消费者/公共 API/系统不变量）
  → module-review（规模/依赖）
  → spec.diff + consumer migration
  → new generation
  → worktree implementation
  → G6 + DCR
  → release/hold
```

---

## 6. 工程化控制：可维护性不是口号

WOCEP 用六个控制把“可维护”变成可执行：

| 控制 | 问题 | 产物 |
|---|---|---|
| MBR | 模块是否膨胀/耦合？ | `module-review.json` |
| DCR | 跨模块账/库存/报表是否对得上？ | `system-invariants.json` + `reconciliation.json` |
| EC | 是否真的验了？skip 了吗？ | capability/skipped/claims |
| FR | 失败后能否清理/重验？ | `node_verify_clean` + attempt/residue |
| DC | 发布包是否干净？ | manifest + secret scan |
| RI | 谁签的？是否自审？ | actor/session/approvals |

详见 [`MAINTAINABILITY.md`](MAINTAINABILITY.md)。

---

## 7. 插件如何支撑 WOCEP

### 7.1 已具备

- `gaf_bootstrap`：WISH → AGENTS/REQ/ARCH/WC/config；新增模块图/愿望复述/变更协议模板；
- `wish_confirm`：记录人类/P0 确认；A1 不能自签；
- `node_create`/`node_spec_freeze`/`node_decompose`/`node_governance`：契约、覆盖、CIR/WC；
- `node_change_plan`：重构/公共变更计划，强制 publicDelta/consumers/contractTests/specDiff；
- `node_work_start`/`node_work_commit`：worktree/工作提交；
- `node_verify`/`node_verify_clean`：独立验证、失败清理；
- `ccr_submit`/`ccr_approve`：契约变更；
- `node_dispatch`/`node_scope`：冷启动/scope；
- `node_recover`/`gaf_status`：恢复/诊断；
- 只读 dashboard：节点、gate、CCR。

### 7.2 还应补

| 能力 | 工具/产物 | 状态 |
|---|---|---|
| 模块变更计划 | `node_change_plan`/`change-plan.json` | 已实现（W3/W4 第一版） |
| 愿望确认 | `wish_confirm`/`docs/wish-confirmation.json`；`node_create`/`node_spec_freeze` 强制校验 | 已实现（W1） |
| 系统对账 | `system_verify`/`reconciliation.json` | 计划（W5/M3） |
| 交付检查 | `delivery_check`/manifest+scan | 计划（W6/M6） |
| 证据能力 | evidence capability/claims | 计划（M2） |
| 模块图/影响分析 | dashboard/`module-review.json` | 模板已生成，分析待做（M4） |

---

## 8. 与现有范式的关系

| 范式 | 关系 |
|---|---|
| OOP/FP | 实现层；WOCEP 不规定类/函数怎么写 |
| DDD | 领域建模层；WOCEP 用模块/public 契约表达边界 |
| TDD | 证据层的一种；WOCEP 要求可执行验收，但不强制红绿 |
| 契约式设计（DbC） | 近亲；WOCEP 把契约提升到跨 Agent/发布治理 |
| DevOps | 交付层；WOCEP 用 G7/DC 约束发布洁净 |
| 敏捷 | WOCEP 不反对迭代；但用 generation 管理变化，不靠口头故事 |

**一句话**：OOP/FP 管“代码怎么组织”，WOCEP 管“人类愿望如何安全地变成可维护系统”。

---

## 9. 反模式

1. **愿望思维**：只写 WISH，不确认验收，直接开写。
2. **流程表演**：门禁很多，但没有证据；文档勾选代替 ref。
3. **Agent 人海**：用更多 Agent 掩盖沟通/契约问题。
4. **第二系统**：为“以后可能”加微服务/事件总线/通用平台。
5. **模块按技术层拆**：controller/service/repo 各一个 node，变化仍跨层。
6. **静默重构**：功能节点里顺手改 public。
7. **证据剧场**：测试被 skip 仍写“全绿”。
8. **发布包混装**：开发目录/真实数据库/密钥进交付。
9. **自审闭环**：A1 自己提案、自己批准。
10. **无清理失败路径**：失败 checkout 永久卡住。

---

## 10. 落地路线（与计划对应）

| 阶段 | 交付 |
|---|---|
| W1 | 愿望复述/模块图/变更协议模板（`gaf_bootstrap` 已部分实现） |
| W2 | `node_change_plan` + spec.diff/消费者/契约测试 |
| W3 | `system_verify` + DCR 最小对账 |
| W4 | capability/claims/skipped + G6 策略 |
| W5 | MBR/模块预算/重构节点 |
| W6 | delivery manifest/scan；第二 A1/人类签署 |

完整任务见 [`../../人机架构设计-DSH预设模式插件开发计划/15-愿望编程工程化.md`](../../人机架构设计-DSH预设模式插件开发计划/15-愿望编程工程化.md)。

---

## 11. 验收标准（WOCEP）

- 每条 must-have 有可执行验收例子；
- 每个模块有 public/internal/依赖/owner；
- 每次 public 变化有 spec.diff + 消费者 + 迁移例子；
- 每次 G6 有 capability/skipped/claims，不只 pass；
- 失败 G6 可清理/重验；
- 跨模块最小对账通过；
- 发布包干净、可回滚；
- 审批有 actor/session，非自审；
- 人类只在不可逆点签字，但签字有记录。
