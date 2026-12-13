# GAF：让“许愿”变成可维护的软件

> **Git-native Agent Federation** · DeepSeek Harness 预设模式插件
> 版本 `0.1.1-alpha.0` · 实验性 · 无兼容承诺
>
> **状态：已停止维护（2026-12-13）** · 本仓库放弃继续更新，后续转向研究官方代码评审插件
>
> **Ref 即状态，Worktree 即边界，Generation 即契约，Evidence 即放行。**

---

## 我们为什么做这个插件

我们一开始只是想让 AI 帮忙写代码。

后来发现，真正让人疲惫的不是“代码写不出来”，而是：

- 需求还没说清，Agent 已经写了一大半；
- 写完的东西看起来能跑，但没有人知道它到底验证了什么；
- 一个模块改完，另一个模块悄悄坏了；
- 三个 Agent 并行，最后合并出一套互相矛盾的设计；
- 失败之后，现场没人敢清理，也没人知道怎么重来；
- 交付包里混着开发目录、临时数据库和真实数据。

这些问题不是“模型不够聪明”，而是**缺少一套让人类愿望、Agent 执行和证据交接对齐的工程结构**。

GAF 就是为这件事做的。

它不是一个“更强的代码生成器”，而是一个 **Git 原生的协作底座**：

- 让愿望先被复述、确认；
- 让契约先于代码；
- 让每个模块有自己的边界；
- 让实现发生在隔离的 worktree；
- 让独立验证者决定“能不能信”；
- 让失败可清理、可重验；
- 让发布包干净、可回滚。

我们把它背后的方法论叫做 **WOCEP**：

> **Wish-Oriented Contract-Evidence Programming**
> 面向愿望的契约-证据编程。

一句话：

> **愿望是输入，契约是编译产物，代码是投影，证据是放行条件，generation 是演化单位。**

---

## 我们相信的几件事

1. **愿望不是一句话，而是一份可确认的意图。**
   必须有结果、用户、必须有、明确不做、验收例子和底线。

2. **代码不是第一公民。**
   代码是实现；契约是承诺；证据是信任的来源。

3. **模块不是文件夹，是变化单位。**
   一个模块应该能独立修改、独立验证，只通过 public 面被依赖。

4. **证据不是“测试绿了”。**
   证据要能回答：在什么环境、跑了什么、跳过了什么、能声称什么、不能声称什么。

5. **失败是正常路径。**
   失败要保留现场，也要有受支持的清理与重验，而不是把节点永久卡死。

6. **人类只在不可逆的地方签字。**
   愿望、范围取舍、合规、真实数据、发布。日常实现交给 Agent，但签字要有记录。

7. **不为了“以后可能”过度设计。**
   每个门禁、工具、抽象都要回答：它消除什么具体失败？没有 failure 的机制不新增。

---

## 一个愿望的旅程

假设你说：

> “我想做一个电玩店 ERP，能开台计时、卖饮料、管会员，最好还能看利润。”

在 GAF 里，它不是直接变成代码，而是走过这样一段路。

### 1. 先复述愿望

A1 不会马上写代码。它先读 `WISH.md`，生成一份《愿望复述》：

- 你要的结果是什么；
- 哪些是必须有，哪些明确不做；
- 每条 must-have 的验收例子；
- 哪些是假设，需要你纠正；
- 哪些是不可逆/高风险点。

这份复述要由你确认。A1 不能替你确认。

```text
gaf_bootstrap  →  docs/WISH-RESTATEMENT.md
wish_confirm   →  docs/wish-confirmation.json
```

确认之后，愿望才算“编译通过”。

### 2. 把愿望编译成契约

A1 把复述翻译成：

- `docs/REQ-001.md`：需求基线；
- `docs/ARCH.md`：架构；
- `specs/MODULE-MAP.md`：模块图；
- 每个节点的 `spec.md` / `scope.json` / `coverage.json`；
- `specs/WISH-COVERAGE.md`：愿望覆盖矩阵；
- G4 的 CIR/覆盖证明。

没有 public/internal、没有验收例子、没有覆盖证明，就不进入实现。

### 3. 把契约拆成模块

模块不是按 controller/service/repo 拆，而是按**变化原因**拆：

- 订单、库存、财务、会员、UI 各自是变化单位；
- 每个模块只通过 public 面被依赖；
- 模块之间不能读 internal；
- 父节点只组装 public，不读子模块源码。

`specs/MODULE-MAP.md` 记录：

```text
Module | Responsibility | Public | Depends on | WISH must-haves
```

### 4. 在隔离的 worktree 里实现

M2 拿到的是：

- `specRef` / `specHash`；
- `scope`（能读/能写/不能碰）；
- worktree 路径；
- G4 证据；
- 验收标准。

它只在自己的 worktree 里写，提交 `workRef`。它不能改 spec，不能发布，也不能验证自己。

### 5. 让独立的人来验证

V4 拿到候选 `workRef`，在全新的 checkout 里：

- 重跑命令；
- 对比 tree/hash；
- 检查 dirty；
- 记录 facts/quality/capability；
- 写 G6 证据。

它可以说“不通过”，但不能改实现。

如果验证失败，现场会保留，供诊断；重验前用 `node_verify_clean` 清理。
**失败不是死路，失败要有下一步。**

### 6. 组装、发布，或者退回

A1 用 `merge-tree` 把 verified 子节点组装到父节点。

可以发布时：

- G6 通过；
- G7 条件满足；
- 有 rollback 演练；
- 交付包干净；
- 有本地 tag/bundle/checksum。

不能发布时，就 blocked/CCR，进入新 generation。

---

## 三个角色，一支手术团队

GAF 的角色不是“三个聊天机器人”，而是《人月神话》里“外科手术队伍”的工程化：

| 角色 | 像谁 | 负责什么 |
|---|---|---|
| **A1 Lead** | 首席架构师/主刀 | 概念完整性、契约、模块图、裁决、发布 |
| **M2 Node** | 手术医生 | 在自己的 worktree 实现、测试、交 workRef |
| **V4 Verifier** | 独立监理 | 重跑、证据、block，不改实现 |
| **Support Agents** | 护士/麻醉/检验 | 测试、环境、日志、检索、机械改动 |
| **Human P0** | 产品负责人 | 愿望、取舍、不可逆决定、验收 |

我们刻意不让“更多 Agent”成为进度手段。

沟通成本不是线性的。每多一个 Agent，就多一条需要同步的契约。进度落后时，先缩范围、拆小任务、补证据，而不是加人。

---

## 五种工件，三个循环

```text
WISH ──编译──► CONTRACT ──实现──► WORK ──证明──► EVIDENCE ──放行──► RELEASE
```

### 三个循环

1. **编译循环**：WISH → REQ/ARCH/模块图/SPEC/WC → 人类确认 → G4；
2. **实现循环**：CONTRACT → worktree/模块 → 本地测试 → workRef；
3. **演化循环**：EVIDENCE/RELEASE → 反馈 → CCR/新 generation → 重编译。

不是瀑布。你可以在 spike/trial 里快速试；但进入 `working` 前契约要冻结。

---

## 模块怎么拼，怎么改

### 拼接

- 只依赖 public，不依赖 internal；
- 模块图无环；
- 组合优于继承；
- 公共 seam 用契约测试保护；
- 父节点只组装 public，不读子源码。

### 修改

修改分两类：

| 类型 | public 变化 | 必须提供 | 版本 |
|---|---|---|---|
| **行为保持重构** | 不变 | 原契约测试 + 新测试；module-review；G6 | 新 generation，`publicDelta=none` |
| **公共变更** | 变 | `spec.diff.md` + 消费者清单 + 迁移例子 + 契约测试 | 新 generation，消费者 rebase |

`node_change_plan` 把这件事变成 G4 证据：

```text
kind=refactor  → publicDelta=none，contractTests 非空
kind=public    → publicDelta=changed，specDiff/consumers/contractTests 非空
```

它不替你改代码，只逼你把“为什么改、影响谁、怎么验证”说清楚。

我们吸收的现代设计模式，都是为具体失败服务的：

- 信息隐藏（Parnas）→ public/internal + scope；
- 端口/适配器/六边形 → 领域契约与 UI/DB/CLI 适配器分离；
- 依赖倒置 → 父依赖子 public；
- 模块化单体 → 单仓多模块，不先拆微服务；
- 契约测试/消费者驱动 → spec.diff + consumers；
- 策略/纯函数 → 计费/定价等易变规则独立；
- 绞杀者/新 generation → 旧模块只读，新模块逐步替代；
- Saga/补偿 → 跨模块动作 + 对账/冲正证据；
- ADR → 重大取舍留痕；
- 微服务/事件总线/DI 容器 → 没有 failure/scale 证据不引入。

**模式不是装饰，是消除具体失败的工具。**

---

## 失败不是终点

GAF 对失败有一条完整路径：

```text
G6 fail
  → 保留 .dsh/verify/<id>/<gen>（诊断）
  → 写 block evidence（attempt=N）
  → node_verify_clean（清理 verifier checkout）
  → 重验（attempt=N+1）
  → 超限/能力缺失/契约问题 → CCR / blocked / 新 generation
```

- 失败证据不删除；
- 重验成功后写 successor，引用旧 attempt；
- `force` 只允许清 verifier throwaway，不允许 node worktree；
- guard 不开放通用 `.dsh/verify` 清理，避免误删；
- 清理失败要登记残留，不静默。

`safe failure` 比“永远成功”的叙事更重要。

---

## 你能得到什么

如果你在 DSH 里用 GAF：

- 新会话可以选择 **GAF Lead / GAF Node / GAF Verifier**；
- 节点状态、契约、工作、证据都存在 Git refs；
- 每个节点有自己的 worktree 和 scope；
- 验证者独立重跑，不能自审；
- 契约冲突走 CCR，不静默扩大范围；
- 失败可清理、可重验；
- 发布默认关闭，打开后可生成本地 tag/bundle/checksum；
- 有一个只读面板看节点、gate、CCR。

它不是：

- 一个自动写完整产品的魔法按钮；
- 一个完整沙箱；
- 一个云平台/多租户系统；
- 一个替代 OOP/FP/TDD 的编码风格；
- 一个“有了它就不会出错”的银弹。

---

## 快速开始

### 1. 安装

本包是本地 bundle（`private: true`），用 DSH 插件管理器安装工作区目录：

```text
Plugins → Add plugin → /absolute/path/to/dsh-git-federation
```

或在 DSH 内：

```text
plugin_manager install_bundle target=/absolute/path/to/dsh-git-federation
```

安装后重启 DSH，在**新空白会话**选择 `GAF Lead`。

### 2. 只有 WISH 也能开始

在仓库里放一张 `WISH.md`，用 A1 会话运行：

```text
gaf_bootstrap
```

它会生成：

```text
AGENTS.md
WISH.md
docs/REQ-001.md
docs/ARCH.md
docs/WISH-RESTATEMENT.md
docs/CHANGE-PROTOCOL.md
specs/WISH-COVERAGE.md
specs/MODULE-MAP.md
gaf.config.yaml
gaf.release.yaml
```

如果 A1 已经想清楚模块，可以传：

```json
{
  "modules": [
    {
      "id": "orders",
      "responsibility": "订单生命周期与结算",
      "public": "createOrder/settleOrder",
      "must_haves": ["开台计时", "结算"]
    }
  ]
}
```

### 3. 确认愿望

```text
wish_confirm { confirmedBy: "店主", channel: "human-chat" }
```

A1 不能自己确认。确认记录里会有 `WISH.md` 和《愿望复述》的 hash。
有 `docs/WISH-RESTATEMENT.md` 时，`node_create` / `node_spec_freeze` 会拒绝未确认或 hash 已过期的节点。

### 4. 冻结契约

```text
node_create / node_spec_freeze / node_decompose / node_governance
```

G4 通过后，契约才可进入实现。

### 5. 实现与验证

```text
M2: node_work_start → 实现 → node_work_commit
V4: node_verify
失败: node_verify_clean → 重验
A1/M2: node_integrate
A1: node_release（enabled:true + beta/production）
```

### 6. 修改模块

```text
node_change_plan { kind: "refactor" | "public", ... }
```

- 重构：public 不变，契约测试必须通过；
- 公共变更：spec.diff + consumers + migration，进入新 generation；
- 不静默改 public，不把重构混进功能节点。

---

## 工具地图

| 工具 | 角色 | 一句话 |
|---|---|---|
| `gaf_bootstrap` | A1 | 从 WISH 生成愿望复述/模块图/变更协议 |
| `wish_confirm` | A1 | 记录人类/P0 确认，A1 不能自签 |
| `gaf_status` | 全部 | 只读诊断与计数 |
| `node_create` | A1/M2 | 创建节点、冻结初始 spec、写 G1 |
| `node_spec_freeze` | A1 | 冻结 specHash |
| `node_decompose` | A1/M2 | 校验 coverage 缺口并写 G4 |
| `node_governance` | A1 | CIR/WC/coverage 治理 |
| `node_change_plan` | A1/M2 | 记录重构/公共变更计划 |
| `node_work_start` | M2 | 建 worktree/sparse，写 G3 |
| `node_work_commit` | M2 | 显式 checkpoint |
| `node_verify` | V4 | 独立重跑，写 G6 |
| `node_verify_clean` | V4 | 清理失败 verify checkout |
| `node_integrate` | A1/M2 | merge-tree 父组装 |
| `node_release` | A1 | 本地 G7 tag/bundle/checksum |
| `node_recover` | 全部 | 重启/残留/证据校验 |
| `node_scope` / `node_dispatch` | A1 | scope marker / 冷启动 M2/V4 |
| `ccr_submit` / `ccr_approve` | A1/M2、A1 | 非自审契约变更 |
| `commons_publish` / `commons_approve` | A1/M2、A1 | 公地发布/非自审批准 |
| `facts_check` | 全部 | factcli 只读一致性 |
| `node_status` | 全部 | 节点状态 |

完整契约看 [`docs/DETAIL.md`](docs/DETAIL.md)。

---

## 边界与诚实

GAF 是 **契约与证据护栏**，不是安全沙箱：

- 它能阻止通用工具直接写 `refs/dsh`、`.git`、worktree，但不能阻止所有恶意代码；
- 它能让 skipped/能力缺失显式化，但需要验证者/项目自己声明；
- 它能记录 actor/session，但真正的人类身份需要外部认证；
- 它能让发布包可扫描，但不能代替合规审计；
- 它能让失败可清理，但不能保证第一次就成功；
- 它不替你做产品取舍（权限、多店、支付、合规）。

我们尽量把“不知道/没验证/有风险”写出来，而不是藏在绿色测试后面。

---

## 现在到哪一步

| 项 | 状态 |
|---|---|
| 架构版本 / 包版本 | `0.1.1-alpha.0` |
| DSH 验证 | `0.2.2-rc.5` Desktop（macOS arm64） |
| Git | ≥2.40；本机实测 2.56.1 |
| 预设 | 3 个：lead / node / verifier |
| 工具 | 24 个定义 / 39 个角色挂载 |
| 测试 | 90 tests, 0 failed |
| DSH schema | 39 个角色注册 / 24 个唯一工具通过 |
| 端到端 | headless mock 已验证 `node_dispatch` 冷启动/scope 注入；未用真实模型跑完整 M2 |
| 发布 | 本地 tag/bundle/checksum；默认 `release.enabled:false`；不 push/GitHub Release |
| 未完成 | WP16 M2–M6（能力/对账/模块/交付）、WP17 W5/W6（system_verify/delivery_check 等） |

---

## 手册与文档

- [`docs/DETAIL.md`](docs/DETAIL.md)：工具、Hook、权限、证据字段的详细手册；
- [`docs/SCOPE.md`](docs/SCOPE.md)：scope marker 与冷启动；
- [`docs/GUARD.md`](docs/GUARD.md)：字段级 guard 的边界与安全写法；
- [`docs/DELIVERY.md`](docs/DELIVERY.md)：交付、ADR、风险与验证；
- [`docs/P0-ACCEPTANCE.md`](docs/P0-ACCEPTANCE.md)：P0/M1 验收记录；
- [`docs/VERIFICATION.md`](docs/VERIFICATION.md)：测试与 DSH schema 证据；
- [`docs/COMPLETION-AUDIT.md`](docs/COMPLETION-AUDIT.md)：完成度审计与残余风险；
- [`docs/ROADMAP.md`](docs/ROADMAP.md)：里程碑与未完成项。

架构与方法论保存在仓库内的独立目录：

- [`architecture/README.md`](architecture/README.md)：快照索引与同步说明；
- [`architecture/人机协作架构设计/02-设计/PARADIGM.md`](architecture/人机协作架构设计/02-设计/PARADIGM.md)：WOCEP 范式；
- [`architecture/人机协作架构设计/02-设计/MAINTAINABILITY.md`](architecture/人机协作架构设计/02-设计/MAINTAINABILITY.md)：长期维护控制；
- [`architecture/人机架构设计-DSH预设模式插件开发计划/15-愿望编程工程化.md`](architecture/人机架构设计-DSH预设模式插件开发计划/15-愿望编程工程化.md)：WP17 路线。

> 架构文档与代码分开存放：改架构时先改源目录，再同步到 `architecture/`，并用嵌套 MANIFEST 校验。

如果你只读一篇，读这里；如果你要改插件，读 `docs/DETAIL.md`。

---

## 许可

MIT。实验性项目，无兼容承诺；旧 refs 只读保留，不做迁移层。

> **不要让“写代码”成为唯一真实发生的事。**
> 让愿望被理解，让模块有边界，让证据说话，让失败可恢复。
