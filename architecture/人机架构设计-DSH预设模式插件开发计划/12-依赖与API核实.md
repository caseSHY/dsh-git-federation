# 12 — 依赖与 API 核实

> **P0 不记录，不进入编码。** 以下每一项都要有出处（官方文档/源码位置/运行时输出）。

## 1. DSH bundle/preset

| ID | 问题 | 状态 | 结论/出处 |
|---|---|---|---|
| DSH-01 | bundle `package.json` 的 `dsh.bundle.patch` 格式 | 待核实 | |
| DSH-02 | `cordis.patch.yml` 的 insert/preset 字段 | 待核实 | |
| DSH-03 | `@deepseek-ai/dsh-agent-preset` 的 config 字段 | 待核实 | |
| DSH-04 | 新空白会话如何选择 preset | 待核实 | |
| DSH-05 | 旧 `presets/<id>/preset.yml` 是否完全不读 | 待核实 | 预期：不读 |
| DSH-06 | skills 如何随 bundle 打包/发现 | 待核实 | |
| DSH-07 | `sessionProjections`/session log 注册 | 待核实 | |

## 2. Host/Client 插件

| ID | 问题 | 状态 | 结论 |
|---|---|---|---|
| HOST-01 | Host 插件注册/依赖注入 API | 待核实 | |
| HOST-02 | `ctx.effect` 清理语义 | 待核实 | |
| HOST-03 | `agent.ctx` 生命周期 | 待核实 | |
| HOST-04 | 工具注册/参数 schema | 待核实 | |
| HOST-05 | `ctx.tools.guard` 同步/顺序 | 待核实 | |
| HOST-06 | `ctx.tools.restrict` 可见性 | 待核实 | |
| CLIENT-01 | Client 插件注册/slots | 待核实 | |
| CLIENT-02 | theme tokens/组件规范 | 待核实 | |
| CTX-01 | `systemPrompt.section` 注入 | 待核实 | |
| CTX-02 | `agent.ctx.effect` 清理语义 | 待核实 | |
| CTX-03 | `sessionProjections` 只读投影 | 待核实 | |
| CTX-04 | `agent.inject` 与子 Agent 上下文隔离 | 待核实 | |

## 3. Hook

| ID | 问题 | 状态 | 结论 |
|---|---|---|---|
| HOOK-01 | `agent/created` 签名/时机 | 待核实 | |
| HOOK-02 | `tools/pre-execute` 签名/next | 待核实 | |
| HOOK-03 | `tools/post-execute` 签名 | 待核实 | |
| HOOK-04 | `turn/end` 持久化时机 | 待核实 | |
| HOOK-05 | `agent/disposed` 清理 | 待核实 | |
| HOOK-06 | `agent.inject`/systemPrompt.section | 待核实 | |
| HOOK-07 | 是否存在 `agent/turn-stopping` | 待核实 | 预期：不确定，不依赖 |

## 4. Git

| ID | 命令/能力 | 验证 |
|---|---|---|
| GIT-01 | `git --version` ≥2.40 | 实机 |
| GIT-02 | `update-ref --stdin` start/prepare/commit | fixture |
| GIT-03 | `merge-tree --write-tree` 输出/exit | 冲突/干净 |
| GIT-04 | `worktree add/lock/remove` | Windows/Linux |
| GIT-05 | `sparse-checkout --cone` | 子集 |
| GIT-06 | `mktree -z`/`commit-tree`/`hash-object -w` | 状态/证据 |
| GIT-07 | `notes`/`bundle`/`tag -a` | 证据/发布 |
| GIT-08 | `push --atomic` | 多 ref |
| GIT-09 | reflog `core.logAllRefUpdates=always` | 恢复 |
| GIT-10 | NUL/中文/空格/长路径 | 路径安全 |

## 5. gh（可选）

| ID | 能力 | 验证 |
|---|---|---|
| GH-01 | `gh --version` ≥2.50 | 实机 |
| GH-02 | `gh auth status --json hosts` | 解析 hosts，不看 exit |
| GH-03 | `gh pr view --json statusCheckRollup` | JSON gate |
| GH-04 | `gh release create --verify-tag` | 发布 |
| GH-05 | 未认证/限流 | 失败路径 |

## 6. 环境

| ID | 问题 | 状态 |
|---|---|---|
| ENV-01 | Windows 路径/进程树/沙箱 | 待核实 |
| ENV-02 | Node 版本/包管理器 | 待核实 |
| ENV-03 | DSH 安装方式/profile | 待核实 |
| ENV-04 | 无 `git`/`gh` 时的降级 | 预期：Fail-Closed |
| ENV-05 | Chrome/浏览器不可用 | 记录 capability/skipped；required check 不得 verified |
| ENV-06 | factcli/facts.json5 缺失 | 记录 `unavailable/absent`；不得宣称事实一致 |
| ENV-07 | Windows/CI 首跑 | 矩阵 + 未验证清单；不能默认全绿 |

## 7. 治理控制核实

| ID | 问题 | 状态 |
|---|---|---|
| GOV-01 | `concept-review.json` 能否作为 G4/G7 evidence 一部分 | 待核实 |
| GOV-02 | `WISH-COVERAGE.md` 放 config 树还是 repo `specs/` | 待定 |
| GOV-03 | evidence `quality` 字段是否影响 G6 解析 | 待核实 |
| GOV-04 | release `stage` 是否影响 tag/PR 流程 | 待定 |
| GOV-05 | bundle checksum/签名由 DSH 还是插件自己校验 | 待核实 |

## 8. Go/No-Go

### Go

- bundle/preset/Hook/Client 至少各有一个可行路径；
- Git 事务/merge-tree/worktree 本机可跑；
- 不需要改 DSH 核心；
- P0 测试可构造。

### No-Go / 改计划

- bundle/preset 不可用 → 先做纯 Git 状态机库；
- Hook 关键事件缺失 → 用 turn/end + 工具包装替代；
- merge-tree 行为不符 → 只支持单节点，父组装延后；
- Windows 不可用 → 先 Linux，Windows 作为 P1。

## 8. 决策记录

| 日期 | 问题 | 决定 | 理由 | 批准 |
|---|---|---|---|---|
| | | | | |
