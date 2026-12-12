# 03-默认配置 — 许愿式编程默认档（GAF 0.1.1-alpha.0）

> 当用户只提供 [`../01-许愿/WISH.md`](../01-许愿/WISH.md)（甚至只口述愿望）时，用本目录的默认内容启动。
> 这是**有观点的默认**，不是“万能模板”：A1 必须在《愿望复述》里列出假设，用户可纠正。
> 默认档没有兼容承诺；变更 = 新 `configRevision` / `generation`。

## 1. 默认档 `wish-default-v1`

假设用户想要一个“小而能用”的产品：

- 单用户、本地优先、手机网页；
- 无登录、无云端、无支付、无外部集成；
- 无个人敏感数据、数据量小；
- 先做最小可用版本，实验期不保证兼容；
- 先本地试用，不默认对外发布。

默认架构：

- 模块化单体（modular monolith），浏览器原生 ESM；
- 一个“必须有”的能力 ≈ 一个模块；
- 模块内分层（interface/application/domain/infrastructure）；
- 共享能力放 `commons/`；模块私有复用放 `modules/<id>/shared/`；
- 本地存储适配器；无后端、无网络；
- 默认无框架（vanilla ESM），需要时 A1 可替换；
- 默认质量：基础安全/可靠/性能；有 UI 则 a11y AA；
- 默认发布：本地 bundle/试用版；不默认 GitHub Release。

## 2. 默认值总表

| 项 | 默认值 | 何时改 |
|---|---|---|
| 用户模型 | 单用户 | WISH 说多用户/登录 |
| 身份 | 无登录 | 需要权限/多用户 |
| 数据 | 本地 localStorage/IndexedDB | 需要云/多设备/备份 |
| 网络 | 无外部网络 | 需要 API/第三方 |
| 后端 | 无 | 需要云/多用户/支付 |
| 平台 | 手机网页 | 需要 App/桌面/小程序 |
| 技术栈 | 原生 ESM，无框架 | 用户指定/复杂度需要 |
| 模块粒度 | 一个必须有能力一个模块 | 能力过大/过小 |
| 预算 | 深度 3 / 4 Agent / 30 轮 / 120 分钟 | 项目更大/更小 |
| 质量 | 基础安全/可靠/性能；UI a11y AA | 行业/合规要求 |
| 发布 | 本地 bundle/试用；不默认 GitHub | 用户要求正式发布 |
| 兼容 | 无；新 generation 覆盖 | 实验期允许破坏 |

## 3. 自动填充算法

```text
1. 读 WISH.md；缺项记为空。
2. 空项用本目录默认值填充。
3. 识别“改变默认档”的约束：多用户/云/支付/个人信息/App/外部系统/合规。
4. 生成《愿望复述》：目标、必须有、不要、默认假设、待确认问题。
5. 只问 1–3 个高影响问题；其余按默认，写进假设。
6. 生成 REQ/ARCH/config/policy/commands/ownership/release/spec/scope。
7. 校验 → refs/dsh/config/<configRevision> 锁定。
8. 用户确认《构建计划》后开工。
```

## 4. 覆盖顺序

1. `WISH.md` 的明确要求；
2. 用户显式提供的高级文件（`gaf.*`/specs）；
3. 本默认档；
4. V0.1 floor（不可关闭）。

冲突时：更严格/更安全者生效；无法裁决 → A1 问用户或 Fail-Closed。

## 5. WISH 约束 → 默认档变化

| WISH 说 | 默认档变化 | 必须问用户 |
|---|---|---|
| 多用户/登录 | 加 users/auth 模块、会话、权限、安全评审 | 谁能看谁的数据 |
| 云端/多设备 | 加后端/API/数据库、网络 allow、部署/备份 | 数据放哪/谁能访问 |
| 支付 | 加支付适配器、合规评审、禁止默认发布 | 支付渠道/退款/对账 |
| 个人信息 | 隐私档案、最小收集、保留期、加密 | 收集什么/留多久 |
| 移动 App | 平台档案；原生/跨端方案 | iOS/Android/上架 |
| 外部系统 | 集成模块、API 契约、重试/幂等 | 接口/账号/限流 |
| 离线 | 本地优先、同步/冲突策略 | 多设备冲突怎么处理 |
| 合规/审计 | 日志/保留/审批/证据增强 | 哪个法规/审计范围 |
| 性能/规模 | 性能档案；可能需要后端/缓存 | 目标 QPS/延迟 |
| 必须兼容旧数据 | 数据迁移/导入；V0.1 代码不兼容 | 旧格式/数据量 |

## 5.1 长期维护档 `long-lived-erp-v1`

当项目明确“长期维护、持续加功能、跨模块账务”时，不能只套 `wish-default-v1`：

| 维度 | 默认档 | 长期维护档 |
|---|---|---|
| 系统不变量 | 无 | 必填（订单→库存→财务/会员） |
| 证据能力 | 基础 | required capability/skipped/claims |
| 模块预算 | 无 | 文件/导出/依赖阈值 + 拆分触发 |
| 交付 | 本地 bundle | manifest + secret scan + 干净数据 |
| 审批 | A1 | A1 + 第二 A1/人类（不可逆决定） |
| 兼容 | 无 | 仍无兼容；但 public 变化必须有 spec.diff/消费者迁移证据 |

长期档不是“更重的门禁”，而是把系统级失败模式显式化；
产品范围（是否做权限/多店/支付）仍由 P0 决定。详见
[`../02-设计/MAINTAINABILITY.md`](../02-设计/MAINTAINABILITY.md)。

## 6. 文件

| 文件 | 默认内容 |
|---|---|
| `WISH.md` | 许愿卡（用户填写；模板在 [`../01-许愿/WISH.md`](../01-许愿/WISH.md)） |
| `AGENTS.md` | 工程宪法（本地优先/无网络/无登录/证据） |
| `gaf.config.yaml` | 角色/预算/refs/CLI 默认 |
| `gaf.policy.yaml` | G5/G6/G7、质量、deny 路径、无网络 |
| `gaf.commands.yaml` | 只读 + ref 事务 + worktree/merge；无 push/release |
| `gaf.ownership.yaml` | A1/M2/C2/V4 所有权 |
| `gaf.release.yaml` | `stage: trial`、本地 bundle、GitHub 关闭 |
| `specs/REQ.template.md` | 从 WISH 生成需求 |
| `specs/ARCH.template.md` | 模块化单体/ESM/本地存储 |
| `specs/nodes/*.template.*` | 节点 spec/scope/coverage/policy |
| `docs/glossary.md` | 最小术语表 |
| `docs/style.md` | ESM/无框架/a11y/令牌 |
| `changes/CCR.template.md` | 变更提案 |
| `overrides/` | 3 个高级覆盖示例（发布/所有权/AGENTS） |

## 7. 边界

- 默认档只适合“小、单用户、本地、无合规”的第一版；
- 用户说“多用户/云/支付/个人信息/上架”时，A1 必须升级默认档并重新估算；
- 默认档不能关闭 V0.1 floor；
- 默认档无兼容承诺；旧数据需单独迁移。
