# GAF 0.1.1-alpha.0 实验宪章

> 本文件是 V0.1 的唯一全局底线。**不兼容任何旧版。**
> 优先级：安全 > ref/证据完整性 > 节点 scope > 任务 > 风格。

## 0. 四句话

- **Ref 即状态**：节点状态只在 `refs/dsh/nodes/<id>`；不在内存/聊天/临时文件。
- **Worktree 即边界**：每个节点/generation 一个 worktree；不写主工作区，不写兄弟 worktree。
- **Generation 即契约**：没有 SemVer/兼容/弃用；契约由 `specRef + specHash + generation` 固定。
- **Evidence 即放行**：G0–G7 证据 ref 齐全才允许状态转换；施工者不自签。

## 1. 硬性规则

- **V0.1-01** 禁止加载/读取旧版 profiles/schemas/preset、旧 `agent.cordis.yml`。
- **V0.1-02** 只允许 `refs/dsh/**` 作为节点状态；禁止用 `refs/heads/*` 存节点状态。
- **V0.1-03** 状态转换必须 `update-ref --stdin` 的 `start/prepare/commit` + CAS old OID；禁止无条件覆盖/`--no-deref`/`--batch-updates`。
- **V0.1-04** 禁止通用 `git worktree remove --force`、`git worktree prune`（实际删除）、`git gc`/`prune`/`repack`。
  唯一例外：`node_verify_clean force=true` 只能删除 `.dsh/verify/<id>/<generation>` 的 verifier throwaway checkout，
  不得用于 node worktree、主工作区或 refs。
- **V0.1-05** 禁止 `git merge`/`rebase`/`reset`/`clean`/`checkout`/`restore`/`stash`；集成只用 `merge-tree --write-tree`。
- **V0.1-06** 禁止修改 spec/work/evidence ref；新契约必须新 generation；旧 generation 只读 `superseded`。
- **V0.1-07** 禁止把实现写在 `.dsh/worktrees/<other>` 或主工作区；I3 只写本节点 worktree。
- **V0.1-08** 禁止跨节点读 `src/`；父组装只读子 public/sparse 范围。
- **V0.1-09** 禁止无证据的状态转换；G0–G7 证据 ref 必须与 node ref 同事务。
- **V0.1-10** 禁止自批/自验；高风险节点 V4 独立验证。
- **V0.1-11** 禁止 shell/字符串拼接；只经 `runCli(commandId)`；Git ≥ 2.40；gh 仅在需要 GitHub 时 ≥ 2.50。
- **V0.1-12** 禁止兼容/弃用/迁移代码；破坏性变更直接新 generation。
- **V0.1-13** 证据必须写 capability（required/available/skipped/testsCollected/repeats）与
  claims/limitations；required check skipped 或能力缺失不得 `verified`，人工豁免必须写入证据。
- **V0.1-14** 跨模块订单→库存→财务/会员/报表必须有系统不变量与对账证据；
  对账失败不得 release；不能只靠节点 G6 全绿。
- **V0.1-15** 交付包必须 include/exclude、secret scan、干净演示数据；
  `.agents/`、`.dsh/`、`.git/`、真实数据库不得进入发布包。
- **V0.1-16** G6/CIR/G4/G7 不自签；A1 提案的 CCR 需第二 A1/人类裁决；
  没有第二签署时保持 open，不得为了结项自批。
- **V0.1-17** 没有《愿望复述》与 P0/人类确认记录，不得 `specified`/freeze；A1 不能代替用户确认。

## 2. 节点规则

- `spec.md`（Public/Internal）+ `scope.json` + 复合节点 `coverage.json` 齐全才 `specified`；
- 复合节点先有子 spec + coverage 才 `working`；
- 父组装只经 `merge-tree`；冲突 → blocked/CCR/人工；
- 原子单元：无子节点、单职责、单文件/函数/类型、可独立测试；
- 节点状态 commit 的 parent 是上一个状态 commit；历史即事件日志。

## 3. 公地

- `refs/dsh/commons/<asset>/<generation>`；节点只读；
- 公地变更由 C2 + A1 批准；无兼容窗口；
- 公地不得依赖节点；不得有可变运行时状态；
- 旧公地 generation 只读保留。

## 4. 失败

- CAS 失败 → 重读/重试 ≤3 → blocked；
- G6 失败 → 保留 verify checkout → `node_verify_clean` → 重验 → attempt 超限/能力缺失 → blocked/CCR；
- merge-tree 冲突 → blocked；不自动解决；
- 证据缺失/哈希不匹配/required capability 缺失 → 拒绝转换；
- CLI 版本/认证/解析失败 → Fail-Closed；
- 插件卸载/Agent disposed → 清理/登记 worktree/lock/verify 残留，不删 refs/证据。

## 5. 越界

立即停止并上报：无法解析 node/ref/generation；worktree 越界；spec/ref 被改；CAS 持续失败；
证据不可复现；需要兼容层才能继续。
