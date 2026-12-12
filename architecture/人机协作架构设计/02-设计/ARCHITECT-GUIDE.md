# ARCHITECT-GUIDE — GAF 0.1.1-alpha.0

> 读者：A1 架构师、M2 节点架构师、C2 公地架构师、V4 验证者。
> 非技术用户看 [`WISH-USER-GUIDE.md`](../01-许愿/WISH-USER-GUIDE.md)；字段定义看 [`MODEL.md`](MODEL.md)。
> 版本：`0.1.1-alpha.0`；后续只递增第三位（`0.1.2-alpha.0`…）；无兼容承诺。
> 方法论：先读 [`PARADIGM.md`](PARADIGM.md)（WOCEP），再读本手册。

---

## 0. 一句话

**WISH → SPEC → WORK → EVIDENCE → RELEASE**。
A1 负责把愿望翻译成契约；M2 负责在隔离 worktree 实现；V4 负责独立证据；
Git refs 是唯一状态源。

---

## 1. 五个工件

| 工件 | 产物 | 负责人 | 完成标志 |
|---|---|---|---|
| WISH | `WISH.md` + 《愿望复述》 | P0/A1 | 用户确认 |
| SPEC | `specs/REQ`、`ARCH`、节点 `spec/scope/coverage` | A1/M2 | public/internal + 验收 |
| WORK | worktree + `refs/dsh/work/<id>/<generation>` | M2/I3 | 干净提交 |
| EVIDENCE | `refs/dsh/evidence/<id>/<generation>/<gate>` | V4 | 可复现证据 |
| RELEASE | `refs/dsh/releases/<version>` + tag/bundle | A1 | G7 + 回滚 |

其余 `gaf.*`、refs、CLI、DSH Hook 都是实现；不要把它们当产品目标。

---

## 2. 四个阶段（不是六个）

```text
specified ──► working ──► verified ──► released
                                      └──► superseded
```

- 子节点 `verified` 后，父节点才能集成；
- 任何 public/internal 变化 → `generation + 1`；
- 旧 generation 只读，不迁移。

---

## 3. 四个决策点（八道检查）

| 决策 | 检查 | 证据 |
|---|---|---|
| 能否开始？ | G0 权限 + G1 范围 | scope/config |
| 能否行动？ | G3 行动 + G4 结构 | tree/spec/coverage |
| 能否验证？ | G5 完整性 + G6 独立验证 | evidence hash/test |
| 能否发布？ | G7 发布 | tag/bundle/rollback |

G5 是横切不变量（ref/tree/hash 一致），不是阶段门。
实现可以保留 G0–G7 编号，但文档只教 4 个决策。

---

## 4. WISH → SPEC 翻译

A1 从 `WISH.md` 提取：

1. **结果** → `specs/REQ` 的目标；
2. **必须有** → 一个模块/节点（一个能力一个节点）；
3. **不要/以后** → REQ 非目标 + ARCH 边界；
4. **例子** → Given-When-Then 验收；
5. **底线** → `gaf.policy`/`gaf.ownership`/`release`；
6. **拍板/验收** → 审批矩阵；
7. **优先级** → 范围/预算取舍。

不确定的写进《愿望复述》的“默认假设”，只问 1–3 个高影响问题。
详见 [`03-默认配置/README.md`](../03-默认配置/README.md) 的自动填充算法。

---

## 5. 节点契约

每个节点至少：

```text
specs/nodes/<id>/spec.md       # Public / Internal / Children
specs/nodes/<id>/scope.yaml    # read/write/readonly/deny/worktree/sparse
specs/nodes/<id>/policy.yaml   # 可选，覆盖默认质量
specs/nodes/<id>/coverage.json # 复合节点必需
```

规则：
- `Public` 不泄漏 internal 类型/字段；
- 每个输入/输出有类型/单位/约束；
- 每个错误有 code/分类/可重试；
- 父节点只读子 `public`；
- 叶子节点无子契约；复合节点必须有 coverage；
- `coverage.undeclaredState` 必须为空。

字段见 [`MODEL.md`](MODEL.md) §1–4。

---

## 6. 配置与默认档

用户只给 `WISH.md` 时，A1 使用 [`03-默认配置/`](../03-默认配置/README.md)：

- `wish-default-v1`：单用户/本地/手机网页/无登录/无云/无支付；
- 默认预算：深度 3、4 Agent、30 轮、120 分钟；
- 默认命令：只读 + ref/对象/证据 + worktree/merge；不 push、不发 Release；
- 默认质量：安全/可靠/性能/a11y；p99 300ms；
- 默认发布：`release.enabled: false`（试用构建，不跑 G7）。

用户显式提供 `gaf.*` 时，按“WISH > 显式文件 > 默认档 > floor”合并。
字段/默认值只在 `MODEL.md` 与 `03-默认配置/` 定义，不在本手册重复。

### 6.1 治理控制

以下控制挂到现有 G0–G7，不新增门禁编号；详见 [`GOVERNANCE.md`](GOVERNANCE.md)：

| 控制 | 时点 | 产物 |
|---|---|---|
| CIR 概念完整性 | G4/G7 | `concept-review.json` |
| MB 机制预算 | 每版 | `docs/mechanisms.md` |
| WC 愿望覆盖 | G1/G4 | `specs/WISH-COVERAGE.md` |
| EQ 证据质量 | G6 | `evidence.json.quality` |
| RS 发布阶段 | G7 | `gaf.release.stage` |
| CB 协作预算 | 全程 | handoff/context 指标 |
| CD 契约差异 | G4/G6 | `spec.diff.md` |
| CG 公地治理 | G4/G5 | `commons.json` |
| CE CCR 经济学 | CCR | `ccr.json.impact` |
| TM 信任模型 | 安装/CLI | checksum/allowlist |
| MBR 模块边界/规模 | G4 | `module-review.json` |
| DCR 系统不变量/对账 | G4/G6 | `system-invariants.json` / `reconciliation.json` |
| EC 证据能力/完整性 | G6 | capability/claims/skipped |
| FR 失败清理/重验 | 运行时 | verify-clean/residue |
| DC 交付洁净度 | G7 | delivery-manifest/scan |
| RI 审批独立性 | G4/G7/CCR | actor/session/approvals |

规则：控制失败停在当前批次；不得“先发布后补”。

---

## 7. 实现隔离

- 每个节点/ generation 一个 worktree：`.dsh/worktrees/<id>/<generation>`；
- `sparse-checkout --cone` 只放 scope + 依赖 public；
- `worktree lock --reason` 防清理；
- I3 只写本节点 worktree；
- 禁止 `git merge/reset/clean/checkout/rebase`；
- 集成只用 `merge-tree --write-tree`；
- 冲突 → blocked/CCR/人工，不自动解决。

命令见 [`GAF-RUNTIME.md`](GAF-RUNTIME.md) 与 [`04-实现参考/CLI/README.md`](../04-实现参考/CLI/README.md)。

---

## 8. 证据与发布

- 每次状态转换一个 evidence commit；
- evidence 与 node ref 同一 `update-ref --stdin` 事务；
- V4 独立验证 G6；施工者不自签；
- 发布 `release.enabled: true` 才跑 G7；
- G7 证据：release notes、bundle、rollback；
- tag `dsh/releases/<releaseVersion>`；禁止 `-f`；
- 旧 release 只读保留。

---

## 9. 变更

- public/internal 变化 → 新 `generation`；
- spec 冲突 → CCR → specOwner/A1 裁决 → 新 generation；
- 配置变化 → 新 `configRevision`；节点可重绑或保持旧配置；
- 版本变化 → `0.1.<patch>-alpha.0` 第三位 +1；不保证兼容；
- 不删除 refs/证据；`superseded` 只读保留。

---

## 10. 检查清单

开工前：
- [ ] `WISH.md` 已确认；
- [ ] `specs/WISH-COVERAGE.md` 每条 must-have 有验收例子；
- [ ] REQ 有非目标 + 可观测验收；
- [ ] 节点 public/internal 完整；
- [ ] scope 默认拒绝、无兄弟内部；
- [ ] coverage 无缺口；
- [ ] CIR 概念完整性评审通过；
- [ ] `gaf.config` 的 `configRevision`/路径/预算正确；
- [ ] `WISH-RESTATEMENT.md` 已由 P0/人类确认；
- [ ] 模块图/变更协议已生成；
- [ ] `release.enabled`/`stage` 明确；
- [ ] 失败清理/重验路径存在（`node_verify_clean`）；
- [ ] required capability/skipped 不会被算作 verified；
- [ ] 跨模块系统不变量/对账命令已声明；
- [ ] 模块规模/依赖/公共接口在预算内；
- [ ] 发布包 include/exclude 与 secret scan 明确；
- [ ] 审批 session 不是提案/实现同一 Session。

长期项目另见 [`MAINTAINABILITY.md`](MAINTAINABILITY.md)。

提交前：
- [ ] worktree 干净；
- [ ] 只改 scope 内文件；
- [ ] 测试/证据可复现，`quality` 齐全；
- [ ] public 变化有 `spec.diff.md` + 消费者清单；
- [ ] node/evidence ref 同事务；
- [ ] 旧 generation 未被改写。

发布前：
- [ ] G6 通过；
- [ ] G7 证据齐全；
- [ ] `stage` 为 beta/production；
- [ ] tag/bundle 可验证，checksum/allowlist 通过；
- [ ] 回滚方案已演练。

---

## 11. 参考

- 字段：[`MODEL.md`](MODEL.md)
- 总架构：[`GAF-ARCHITECTURE.md`](GAF-ARCHITECTURE.md)
- 运行时：[`GAF-RUNTIME.md`](GAF-RUNTIME.md)
- DSH 插件：[`GAF-DSH-PLUGIN.md`](GAF-DSH-PLUGIN.md)
- 默认档：[`03-默认配置/README.md`](../03-默认配置/README.md)
- CLI：[`04-实现参考/CLI/README.md`](../04-实现参考/CLI/README.md)
- 计划：[`05-角色与计划/PLAN.md`](../05-角色与计划/PLAN.md)
