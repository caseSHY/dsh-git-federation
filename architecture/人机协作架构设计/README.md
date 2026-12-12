# 人机协作架构设计 · GAF 0.1.1-alpha.0

> 这是 **GAF 架构规范**的唯一目录。
> 可执行开发计划（20 个执行批次）在同级：
> [`../人机架构设计-DSH预设模式插件开发计划/README.md`](../人机架构设计-DSH预设模式插件开发计划/README.md)。
> 目录按“你想做什么”组织，而不是按文件类型堆在一起。

---

## 设计哲学

> **自治其内，契约其外；公地共治，证据放行。**

| 原则 | 含义 | 落地 |
|---|---|---|
| 意图先于实现 | 先把“要什么”说清楚，再谈技术 | `WISH` → `REQ` |
| 契约先于代码 | 没有 public/internal 契约不实现 | `spec.md` + `specHash` |
| 边界先于协作 | 先隔离，再协作；自治其内 | worktree + scope + guard |
| 公地共治 | 共享资产单独治理、单独审批 | `CommonsService` + C2/A1 |
| 证据先于信任 | 不靠“我觉得完成了” | evidence ref + G6 + V4 |
| 可逆先于效率 | 先保证能退，再追求快 | `release.enabled` + rollback + superseded |
| 无兼容 | 实验期不背历史包袱 | 新 generation，不迁移 |

工程句：**Ref 即状态，Worktree 即边界，Generation 即契约，Evidence 即放行。**

---

## 30 秒：我该看哪里？

| 你是 | 去哪里 | 你会得到 |
|---|---|---|
| 产品/老板/业务方 | [`01-许愿/`](01-许愿/README.md) | 只填一张许愿卡，不需要懂技术 |
| 架构师/A1/M2/V4 | [`02-设计/`](02-设计/README.md) | 5 个工件、字段模型、总架构、运行时 |
| 要配置/模板 | [`03-默认配置/`](03-默认配置/README.md) | 默认档、AGENTS、gaf.*、specs 模板 |
| 实现/查命令/写插件 | [`04-实现参考/`](04-实现参考/README.md) | CLI、命令注册表、schema、示例 |
| 看角色/排期 | [`05-角色与计划/`](05-角色与计划/README.md) | 谁负责什么、计划入口 |

---

## 目录

```text
人机协作架构设计/
  README.md                  ← 你在这里
  01-许愿/                   产品意向：只填 WISH
  02-设计/                   架构：模型/总架构/运行时/DSH 插件
  03-默认配置/               唯一默认档：AGENTS/gaf.*/specs/docs
  04-实现参考/               CLI/命令注册表/Schema/示例
  05-角色与计划/             角色底线/职责/实施计划
  MANIFEST.md                文件哈希清单
```

### 01-许愿

给非技术用户。核心只有两个文件：

- [`WISH-USER-GUIDE.md`](01-许愿/WISH-USER-GUIDE.md)：怎么把愿望说清楚；
- [`WISH.md`](01-许愿/WISH.md)：复制填写的许愿卡。

### 02-设计

给架构师和实现者。建议顺序：

1. [`PARADIGM.md`](02-设计/PARADIGM.md)：面向愿望的契约-证据编程（WOCEP），人类/AI 角色、模块与现代模式；
2. [`MODEL.md`](02-设计/MODEL.md)：唯一字段字典；
3. [`ARCHITECT-GUIDE.md`](02-设计/ARCHITECT-GUIDE.md)：5 工件、4 阶段、4 决策点；
4. [`GOVERNANCE.md`](02-设计/GOVERNANCE.md)：概念完整性/机制预算/愿望覆盖/证据质量/信任；
5. [`GAF-ARCHITECTURE.md`](02-设计/GAF-ARCHITECTURE.md)：总架构；
6. [`GAF-RUNTIME.md`](02-设计/GAF-RUNTIME.md)：Git refs/worktree/事务；
7. [`GAF-DSH-PLUGIN.md`](02-设计/GAF-DSH-PLUGIN.md)：DSH bundle/Hook/UI；
8. [`MAINTAINABILITY.md`](02-设计/MAINTAINABILITY.md)：长期项目的系统级证据、失败清理、模块边界、交付洁净；
9. [`CASE-GAMEVAULT.md`](02-设计/CASE-GAMEVAULT.md)：一个真实 ERP 案例的完成度、反馈与 GAF 接管边界。

### 03-默认配置

用户只给 `WISH.md` 时，系统从这里生成其余文件。核心是
[`DEFAULTS.yaml`](03-默认配置/DEFAULTS.yaml) 和 [`AGENTS.md`](03-默认配置/AGENTS.md)；
`gaf.*.yaml`、`specs/`、`docs/` 是默认内容，`overrides/` 是三个高级覆盖示例。

### 04-实现参考

- [`CLI/`](04-实现参考/CLI/README.md)：Git 契约、runner、parser、安全、命令注册表；
- [`schema/node.schema.json`](04-实现参考/schema/node.schema.json)：节点状态 Schema；
- [`examples/node.example.json`](04-实现参考/examples/node.example.json)：示例。

### 05-角色与计划

- [`CHARTER.md`](05-角色与计划/CHARTER.md)：0.1.1-alpha.0 底线；
- [`ROLES.md`](05-角色与计划/ROLES.md)：P0/A1/M2/C2/I3/V4；
- [`PLAN.md`](05-角色与计划/PLAN.md)：计划入口，指向 20 批次 AI 自主开发计划。

---

## 设计骨架（记住这 5 个词就够了）

```text
WISH ──► SPEC ──► WORK ──► EVIDENCE ──► RELEASE
意图      契约      隔离改动    独立证明      可回滚发布
```

其余 `gaf.*`、refs、worktree、CLI、DSH Hook、默认档，都是让这 5 个工件运行的实现。

---

## 版本

- 当前：**0.1.1-alpha.0**；
- 后续只递增第三位：`0.1.2-alpha.0`、`0.1.3-alpha.0`……；
- `0.1` 与后缀 `-alpha.0` 不变；
- 无兼容承诺、无迁移/弃用窗口；
- Schema 线：`gaf.*/0.1`、`dsh.node/0.1`。

---

## 边界

- 当前环境未安装 `git`/`gh`；命令依据 Git 2.40+/gh 2.50+ 官方文档，落地前必须实测。
- DSH Hook/API 名称以当前运行时为准；`turn/end`/post-execute/投影是已确认路径。
- `refs/dsh/**` 是唯一状态源；不要把状态写回配置文件或内存。
- 长期维护项目还必须满足 [`MAINTAINABILITY.md`](02-设计/MAINTAINABILITY.md) 的系统级证据与失败路径；
  节点全绿不等于系统可维护。
- 本目录只含 0.1.1-alpha.0 现行文件。
- 修改任一文件后重新生成 [`MANIFEST.md`](MANIFEST.md)。
