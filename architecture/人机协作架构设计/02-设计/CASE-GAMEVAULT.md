# 案例：GameVault 电玩店 ERP 对 GAF 的检验

> 目的：用一个真实交付物检验 GAF 0.1.1-alpha.0 的“可维护性接管”能力。
> 结论：GameVault 的业务模型与节点内契约是成功的；暴露的是 GAF 的**系统级、长期维护级对象缺失**，
> 不是“业务代码写得差”。本案例作为 [`MAINTAINABILITY.md`](MAINTAINABILITY.md) 的证据来源。

## 1. 输入与交付

- 输入：`erpnew.zip`（master `9d5bb9f`），用户最初的 WISH 与要求（店铺/房间/服务/商品/订单/库存/
  主机-账号-数字游戏/成本/利润/前台记录/后台管理/2022–2026 行业研究）。
- 交付：8 个实现节点 + 根节点；单店、零第三方依赖、SQLite、原生 ESM；7 个页面；
  275 项测试；G1/G3/G4/G6 证据；`release.enabled:false`，本地 trial 交付。
- 业务闭环：开台 → 计时 → 加服务/商品 → 关台 → 折扣/支付/会员储值 → 库存回写 → 交班 → 成本/利润。

## 2. 用户愿望 → 实现对照

| 愿望 | 结果 | 说明 |
|---|---|---|
| W-01 店铺数据 | 已实现 | `store` 单行 + API + 后台页 |
| W-02 房间数据 | 已实现 | 房型/房费/状态 |
| W-03 服务数据 | 已实现 | 主机类型/小时价/手柄价/计费策略 |
| W-04 商品数据 | 已实现 | 售价/成本/库存 |
| W-05 一单多服务 | 已实现 | 多服务/房费/商品，结算快照 |
| W-06 游戏库存 | 已实现 | 实体/数字分库存，开台占用 |
| W-07 主机-账号-数字游戏 | 已实现 | 绑定/解绑/可玩校验 |
| W-08 游戏账号 | 已实现 | 不存密码；授权 + 数字库存对账 |
| W-09 前台经营记录 | 已实现 | 开台/计时/结算/营业记录/交班 |
| W-10 后台商品管理 | 已实现 | 商品/服务/价格/库存维护 |
| W-11 成本核算 | 已实现（经营口径） | 商品成本、折旧、摊销、费用 |
| W-12 利润核算 | 已实现（经营口径） | 毛利/经营利润/日结/看板 |
| W-13 计费规则 | 已实现 | 31→60、91→120、手柄/房费/商品 |
| W-14 库存同步 | 已实现 | 实体库存占用/回写、数字可玩性 |
| W-15 合规/储值 | 已实现（基础） | 储值=预收款、消费确认收入、未成年提示 |
| W-16 成本可配置 | 已实现 | 主机/游戏参数可编辑 |
| W-17 经营效率 | 部分实现 | 折扣/交班/日结/审计有；预约/排队、扫码点单未做 |
| W-18 可用性 | 基本实现 | 单机/断网/中文/无构建；浏览器测试依赖环境 |

**结论**：原始 WISH 的 must-have 基本全部落地；未做的多为 WISH 中明确非目标
（登录/权限、多店、线上支付、团购核销、实名接口），或 W-17 的低优先级增强。

## 3. 评估反馈的合理部分

用户评估给出的 7.8/10 与分项判断基本成立：

- **强项**：领域模型贴合电玩店；价格/成本快照；储值与收入分离；库存流水；
  计费纯函数；零依赖；事务边界；计费边界测试；节点化交付。
- **弱项**：
  - 无登录/权限，操作人可伪造；局域网多设备场景不安全；
  - 财务收入构成是折前口径，与实际收入不能直接勾稽；
  - 商品库存没有独立流水；现金没有完整流水；
  - 游戏资产没有采购批次，分摊口径是经营简化；
  - 会员折扣/等级无历史权益；
  - UI 页面文件过大（front 1709 行、orders 页面 1108、inventory 1035），
    跨页重复逻辑；
  - 交付包混入 `.agents/`、`.dsh/`、`.git/`、`data/gamevault.db`；
  - UI 真实浏览器覆盖依赖本机 Chrome；测试存在环境/并发不稳定。

## 4. 本审计新增的验证

- 源码规模与报告一致：`server/services/orders.js` 1254 行，`web/js/front.js` 1709 行，
  `web/js/pages/orders.js` 1108 行，`inventory.js` 1035 行；36 个测试文件。
- **测试稳定性**：`node --test` 两次运行，一次 **274/275**（UI smoke 的 API fetch 偶发失败），
  一次 **275/275**。说明 275 不是稳定的“全绿”证据；浏览器/服务器竞态需要隔离或显式标记。
- **`gamevault.ui.core` 失败根因**：G6 的 replay 命令本身有 bug——`exportsOf` 对
  `export const api` 的 `slice(14)` 把 `api` 截成 `pi`，随后 route 解析
  `split(SQ)[1]` 又因 undefined 抛 TypeError。候选树并没有产品失败；这是
  **verifier harness bug**，但 `node_verify` 把它记成 candidate command failed。
  这暴露：replay command 自身必须先自测/版本化，不能“解析器 bug 算产品缺陷”。
- **浏览器/测试稳定性**：root G6 记录 275 pass/0 skipped，Chrome 截图约 167KB；
  本审计并发跑 `node --test` 时出现 1–2 项 UI smoke API fetch 失败，`--test-concurrency=1`
  全绿。说明测试 harness 存在并发/诊断不足；不是“0 失败造假”，但 G6 需要 repeat/flake 证据。
- **财务口径**：`server/services/finance.js` 注释明确“收入构成按折前口径”，
  而总收入用 `orders.total_cents`；两者不能直接相加勾稽，属于口径问题，不是简单 bug。
- **主机当前账号**：`GET /api/consoles` 未返回 `account_id`，前端 inventory 注释明确显示“—”；
  数据关系存在，展示层缺字段。
- **交付包**：ZIP 含开发过程目录和 SQLite 数据库；用户报告称数据库含演示会员联系方式/
  账号邮箱。本审计未展开读取数据库内容，但“开发包=发布包”本身是交付缺陷。
- **验证死锁现场**：ZIP 中存在 `.dsh/verify/gamevault.ui.core/1`；G6 因 verifier harness bug
  失败后保留 checkout，而 guard 拒绝 agent 直接清理 `.dsh/verify`，没有受支持的清理/重验路径。
  这是 GAF 插件缺陷（已修复，见下）；verifier harness bug 本身是验证器/产品测试代码缺陷。

## 5. 哪些是 GAF 插件缺陷

### 已确认并修复

1. **G6 失败后保留 verify checkout，但没有受支持的清理/重验路径**
   - 证据：`node_verify` 失败时 `cleanup:'kept'`；`createVerifyWorktree` 遇到已存在目录直接拒绝；
     guard 禁止 `bash` 访问 `.dsh/verify`；架构没有登记清理工具。
   - 结果：`gamevault.ui.core` 无法重验，只能换节点 `ui.op` 承接。
   - 修复：新增 V4 工具 `node_verify_clean`；失败提示明确；保留现场仍为默认，但可显式清理，
     clean 失败可 `force=true`（仅限 verifier throwaway）。测试覆盖“失败→保留→清理→重验通过”。

### 架构/插件仍有缺口（应进入计划，不冒充已修复）

2. `node_integrate` 只推进父 workRef，不写集成证据/不跑父契约测试；违反“无证据的状态转换”。
3. `node_verify` 不解析 skipped/testsCollected；浏览器测试被 skip 且命令 exit 0 仍可能 verified。
4. `node_release` 的 rollback plan 只检查文件可读，纸面计划即可 G7；与“rollback 必须演练”冲突。
5. evidence 只记录角色字符串，不记录 actor/session/approval；spec freeze/G4/G7 没有第二会话会签。
6. 交付包没有 include/exclude 清单、secret scan、日志脱敏；`--all` 可能带出开发 refs。
7. `agent/disposed` 只清 sessions，不登记/清理 GAF worktree 与 verify 残留。
8. blocked/evidence attempt 语义未统一：失败时写 node state，但架构文字说“门禁失败不写 node ref”。

### 不是插件缺陷

- `release.enabled:false` / 未打 G7 tag：**配置/阶段决定**，不是缺陷；
- `facts_check unavailable`：未声明 `facts.json5`、本机无 factcli，属于**能力缺失**；应记录为
  `unavailable`，不能宣称已做事实一致性；
- 主机列表“当前账号”为—：**产品 API/UI 缺字段**；
- 首版无登录/权限、多店、线上支付：**明确产品范围**；
- A1 自提 CCR 仍 open：**非自审规则正确**；缺的是“第二个 A1/评审会话”的编排与身份模型；
- verifier harness 自身解析 bug：**验证器代码缺陷**，不是产品缺陷，也不是 GAF guard 逻辑；
  但 GAF 应要求 replay command 自测/版本化，并区分 `VERIFIER_ERROR` 与候选失败；
- UI 测试偶发失败：**测试隔离/稳定性**问题，G6 需要 repeat/flake 证据。

## 6. GAF 应该接管什么

1. **跨模块系统不变量**（orders→inventory→finance 的账、库存、幂等、补偿、容差）。
2. **验证能力与证据完整性**（环境指纹、requiredCapabilities、skipped、testsCollected、repeat/flake）。
3. **失败路径**（失败→保留→受限清理→重验→block evidence→升级 CCR；不允许“现场死锁”）。
4. **模块边界与复杂度预算**（文件/公共接口/依赖/变更传播范围；拆分/重构节点）。
5. **审批独立性**（actor/session/approval；A1 提案需第二 A1/人类；spec/G4/G7 不自签）。
6. **交付物洁净度**（include/exclude、secret scan、干净演示数据、开发目录不进发布包）。
7. **证据的“可声称范围”**（claims/limitations；skipped≠pass；纸面回滚≠演练）。
8. **手术团队/沟通预算**（A1 概念裁决；小团队编组；handoff/context reset 指标；进度落后不加 Agent）。

## 7. 不应由 GAF 接管

- 具体业务规则（计费公式、财务政策、会员折扣、合规判断）；
- 产品范围决策（首版是否做权限、多店、线上支付）；
- 人类责任（发布批准、对外声明、真实经营数据审计）；
- 通用测试框架/浏览器安装；
- 生产级 SLA、云同步、支付清算。

## 8. 建议的优先顺序

1. 修失败路径（已完成 `node_verify_clean`；补 verifier harness 自测/`VERIFIER_ERROR`、
   integrate 证据/rollback 演练/attempt 语义）。
2. G6 能力与 skip 证据（先保证“没验证”不会被写成“已验证”）。
3. 系统不变量/对账（orders→inventory→finance 最小对账命令 + 容差）。
4. 模块边界/复杂度评审（先处理 orders.js、front.js、inventory.js）。
5. 审批独立性（actor/session，A1 提案第二人签署）。
6. 交付洁净度（发布 manifest + secret scan + 干净演示数据）。
8. 长期 ERP 默认档与 `spec.diff`/消费者迁移策略（产品先裁决“长期”）。
