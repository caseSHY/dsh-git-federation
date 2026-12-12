# dsh-git-federation · GAF 0.1.1-alpha.0

> **Git 原生智能体联邦（Git-native Agent Federation, GAF）** 的 DSH 预设模式插件。
> 实验性架构 · 无兼容承诺 · 允许破坏性变更。
>
> **Ref 即状态，Worktree 即边界，Generation 即契约，Evidence 即放行。**

`dsh-git-federation` 把 GAF 的四个工件（WISH → SPEC → WORK → EVIDENCE）落成 DeepSeek Harness 的 bundle：

- **3 个预设模式 Agent**：`git-federation-lead`（A1）、`git-federation-node`（M2）、`git-federation-verifier`（V4）；
- **Host 侧 Git 状态机**：`refs/dsh/**` 原子 CAS 事务、`commit-tree`/`update-ref --stdin`、worktree/sparse、`merge-tree`；
- **模型侧工具**：`node.*` / `facts_check` / `ccr.*`（按角色限制）；
- **factcli 集成**：把事实一致性作为 GAF 证据的一部分（只读 `facts check`）。

本仓库只包含插件，不修改 DSH 核心；状态只写入 `refs/dsh/**`，不维护第二事实源。

---

## 状态

| 项 | 状态 |
|---|---|
| 架构版本 / 包版本 | `0.1.1-alpha.0` |
| DSH 验证版本 | `0.2.2-rc.5`（Desktop，macOS arm64） |
| Git 最低版本 | `2.40`（本机实测 `2.56.1`） |
| factcli | 可选，`0.0.11.a` 实测 |
| 预设 | 3 个（lead / node / verifier） |
| 工具 | 22 个工具定义（按角色注册，共 36 个挂载）：`gaf_bootstrap`、`gaf_status`、`facts_check`、`node.*`（create/spec.freeze/decompose/dispatch/governance/new-generation/status/work.start/work.commit/verify/verify.clean/integrate/release/recover/scope）、`ccr.*`、`commons.*` |
| 端到端验证 | 无真实 LLM 推理测试；已用本地 mock Messages API 跑通真实 DSH agent loop 的 `gaf_status`/`node_create` |
| 发布 | G7 本地 tag + 可选本地 Git bundle/checksum + rollback plan 校验；不 push、不建 GitHub Release |
| Client 面板 | Settings → Plugins → **GAF** 只读节点面板 + CCR 收件箱；Host 路由 `GET /gaf/status?root=...` |
| 兼容策略 | 无旧 preset / 旧 schema / 迁移窗口 |

> 交付与风险见 [`docs/DELIVERY.md`](docs/DELIVERY.md)；里程碑与每批完成定义见 [`docs/ROADMAP.md`](docs/ROADMAP.md)；当前 API 核实记录见 [`docs/API-VERIFICATION.md`](docs/API-VERIFICATION.md)。

---

## 安装

本包是**本地 bundle**（`private: true`），不发布 npm。用 DSH 的插件管理器安装工作区目录：

```text
Plugins → Add plugin → /absolute/path/to/dsh-git-federation
```

或在 DSH 内使用 `plugin_manager`：

```text
action: install_bundle
target: /absolute/path/to/dsh-git-federation
```

安装后在**新空白会话**的预设列表中选择 `GAF Lead` / `GAF Node` / `GAF Verifier`。
插件不修改 profile 的 `package.json`/`cordis.patch.yml`；卸载不删除 `refs/dsh/**` 与证据。

Dashboard：刷新页面后打开 **Settings → Plugins → GAF**，粘贴仓库绝对路径并点 **Refresh**。
它只调用 owner-authenticated 的只读 Host 路由 `GET /gaf/status?root=<absolute repo>`，显示节点/generation/phase/gate 计数，
不提供写操作。

### factcli（可选但推荐）

`facts_check` 默认从 `PATH` 解析 `facts`。安装方式：

```sh
go install github.com/caseSHY/factcli/cmd/facts@latest
# 或在预设 config 中把 factsPath 指到绝对路径
```

`facts_check` 只执行 `facts check`（只读），不会执行 `facts sync`、不会改目标文件。
没有 factcli 时工具返回 `state: "unavailable"`，不会阻塞其他 GAF 工具。

---

## 三个预设

| 预设 id | 角色 | 用途 | 写权限（设计） |
|---|---|---|---|
| `git-federation-lead` | A1 首席架构师 | 翻译 WISH、冻结 spec、拆分节点、批准公地/发布 | specs、commons、release |
| `git-federation-node` | M2 实现节点 | 在自己的 worktree 内实现、产出 work ref | worktree / work ref |
| `git-federation-verifier` | V4 独立验证者 | 独立重跑、写 G6 证据 | evidence ref |

角色不是提示词权限，而是**预设级工具注册**：V4 预设不注册写工具；M2 预设不注册发布工具。
节点/验证者预设的 session 需要节点 scope 才能做节点操作；无 scope 时工具返回
`SCOPE_DENIED`，而不是猜一个节点。

---

## 当前工具

### `gaf_status`

只读诊断：版本、角色、预设、仓库根、`refs` 命名空间、`factsPath`/`gitPath`、平台、
`guardDenials`/`lastGuard`、`toolCalls`/`toolErrors`/`lastTool`。
用于新会话确认插件加载正确。

### `node.*`

按角色注册（角色即权限边界）：

| 工具 | 角色 | 作用 |
|---|---|---|
| `node_create` | A1 / M2 | 冻结 spec、建 work base、写 G1 证据，一个 ref 事务 |
| `node_spec_freeze` | A1 | 校验 specHash；generation 内契约不可改 |
| `node_new_generation` | A1 | 凭已接受的 CCR 开启 N+1：新 spec/work ref、新 G1、`supersedes` 旧 ref |
| `node_status` | 全部 | 读节点/列节点 |
| `node_work_start` | M2 | 建锁定 worktree、sparse scope、写 G3 证据 |
| `node_work_commit` | M2 | 显式 checkpoint：提交 worktree 并 CAS 推进 work ref；正常收口由 `turn/end` 自动完成 |
| `node_verify` | V4 | 独立 checkout、argv 重跑、tree/clean 校验、写 G6 |
| `node_verify_clean` | V4 | 清理失败 G6 留下的 `.dsh/verify` checkout；force 仅限 verifier |
| `node_integrate` | A1 / M2 | `merge-tree --write-tree` 父组装，冲突不写状态 |
| `node_release` | A1 | 读绑定的 `gaf.release.yaml`；`enabled:true` + `beta/production` 才打本地 tag、可选本地 bundle/checksum、写 G7；不做 push/GitHub Release |

`node_release` 遵循绑定配置：`tagPattern` 决定 tag 名；`bundle.enabled` 时生成
`.dsh/releases/<version>.bundle` 与 SHA-256；`rollback.required` 时要求
`rollback.plan` 文件存在；`github.release: true` 被拒绝，因为这个路径只做本地发布。

G4 在进入 working 前自动检查 coverage；缺口会阻断（不会创建 worktree）。
G6 失败会保留 verifier checkout 供诊断；下一次重验前需用 `node_verify_clean` 清理，避免
`.dsh/verify` 残留把节点永久卡死。失败 block evidence 保留，successor 记录 attempt。
`node_governance` 把 CIR/Wish Coverage 写进同一 G4 evidence（`concept-review.json`、
`wish-coverage.json`），G4 通过后才可开始工作。`node_recover` 在重启后验证 refs
一致性与 gate 链，不写状态。

内部 M2/V4 预设通过 `.dsh/scope.json` 获得节点上下文；无 scope 时 `agent/created`
拒绝启动。A1 可用 `node_scope` 手工标记，或 `node_dispatch` 冷启动子 Agent。
详见 [`docs/SCOPE.md`](docs/SCOPE.md)。

### 工具命名

DeepSeek API 对模型侧工具名要求 `^[a-zA-Z0-9_-]+$`。架构文档里的 `node.create`
是逻辑名，运行时工具名用下划线：

| 设计文档 | 运行时 |
|---|---|
| `node.create` | `node_create` |
| `node.spec.freeze` | `node_spec_freeze` |
| `node.work.start` | `node_work_start` |
| `node.work.commit` | `node_work_commit` |
| `node.verify` | `node_verify` |
| `node.integrate` | `node_integrate` |
| `node.release` | `node_release` |
| `ccr.submit` / `ccr.approve` | `ccr_submit` / `ccr_approve` |
| `commons.publish` / `commons.approve` | `commons_publish` / `commons_approve` |
| `facts.check` | `facts_check` |
| `gaf.status` | `gaf_status` |

这不是兼容层：只有一套运行时名字；文档里的点号只作为架构逻辑名。

一个最短闭环：

```text
A1: node_create → node_spec_freeze
M2: node_work_start → (实现) → node_work_commit
V4: node_verify → node_verify_clean（失败重验前）
A1/M2: node_integrate
```

契约冲突：`ccr_submit` → 另一个 A1 Session `ccr_approve`（accepted）→
`node_new_generation` 开 N+1；旧 generation 的 spec/work/evidence ref 只读保留。

`node_work_commit` 仍可用于中途显式 checkpoint；正常收口由
`session/event` 的 `turn/end` hook 自动完成：仅当该 Session 通过
`node_work_start` 绑定过节点、turn 正常 `completed`、节点仍是同一 generation 的
`working` 状态时，hook 才自动 stage/commit 并 CAS 推进 work ref。worktree 干净时
是 no-op；hook 失败只写 Host stderr，不破坏已提交的 session append。可在预设 config
用 `autoCommitOnTurnEnd: false` 关闭。

`node_verify` 在候选树声明 `facts.json5`/`facts.json` 时会运行
factcli（`factsPolicy: block|report|off`，默认 block），并把结果写入 G6 证据。

### `ccr.*` / `commons.*`

| 工具 | 角色 | 作用 |
|---|---|---|
| `ccr_submit` | A1 / M2 | 写 `refs/dsh/ccr/<node>/<seq>`，登记为节点未决 CCR |
| `ccr_approve` | A1 | 接受/拒绝；**非自审**；接受只授权新 generation，不改写当前 spec |
| `commons_publish` | A1 / M2 | 把仓库内共享资产写成 pending 公地 ref |
| `commons_approve` | A1 | 批准/拒绝；**非自审**；同一 ref 历史前进，内容不变 |

### Client 面板

`client.js` 在 `settings.plugins.tab` 注册一个 root-scoped、只读的 **GAF** 页签；Host 行
`gaf-host` 注册唯一一条 `GET /gaf/status` 路由（三个预设行不注册路由，避免重复），并先经过
`connection.requestRejection` 的 owner 浏览器信任检查；无凭据请求返回 401。
面板输入仓库绝对路径后读取 `refs/dsh/**` 摘要：节点、generation、phase、status、gates、
spec/work/evidence/ccr/commons 计数。无 DOM/iframe 注入，不调用写接口。

### 权限护栏

预设级 `ctx.tools.guard` 是同步、**字段级**拒绝：

- `write`/`edit` 只看 `file_path`；文档正文里写 `refs/dsh/specs/**`、`MKTREE` 不会误报；
- `bash` 只检查命令、重定向和真实参数；`printf`/`echo`/`grep` 的引号数据、
  提交信息等 `-m` 值不当作路径；真实 `git update-ref`/`worktree add`/
  受保护重定向/`--force`/`--no-verify` 仍然拒绝；
- 其他工具不扫描参数，避免把 todo/文档数据当成写入；
- 拒绝结果带结构化字段与安全提示；`gaf_status.guardDenials` 可观测。

详见 [`docs/GUARD.md`](docs/GUARD.md)。这使“状态只经 GAF 工具写”不只靠提示词，
同时修掉了文档/脚本/`.gitignore` 的误报。

### `gaf_bootstrap`

A1 只有 `WISH.md` 时生成可审阅的默认文件（`AGENTS.md`、`docs/REQ-001.md`、
`docs/ARCH.md`、`docs/WISH-RESTATEMENT.md`、`specs/WISH-COVERAGE.md`、
`specs/MODULE-MAP.md`、`docs/CHANGE-PROTOCOL.md`、`gaf.config.yaml`、`gaf.release.yaml`）
并写一个 `refs/dsh/config/<n>` 快照。可选 `modules` 参数由 A1 提供模块图；
省略时从 must-have 生成候选模块（明确标记为候选）。不会替用户编造验收；
Wish Coverage 留空待 A1 用 `node_governance` 填 acceptance。

### `facts_check`

只读事实一致性检查（factcli 集成）：

```jsonc
{
  "paths": ["package.json"],   // 可选，仓库相对路径
  "fact": ["app.version"],     // 可选，事实 key
  "config": "facts.json5",     // 可选，仓库相对事实文件
  "cwd": "modules/tax",        // 可选，仓库内工作目录（如节点 worktree）
  "hook": false                // true = facts check --hook
}
```

返回 `state`（`consistent|drift|blocked|unavailable|error`）、`exitCode`、`summary`、
有界 `slots` 和下一步 `hint`。`drift`/`blocked` 不是工具崩溃，而是证据结论。

---

## 目录

```text
dsh-git-federation/
  package.json              dsh.bundle.patch -> cordis.patch.yml
  cordis.patch.yml          3 个预设声明 + GAF 插件挂载
  index.js                  apply(): Host 路由 / 角色提示词 + 工具注册
  client.js                 Settings → Plugins → GAF 只读面板
  src/
    config.js               预设配置规范化
    facts.js                factcli 适配器（check/describe/hook）
    prompt.js               角色提示词
    errors.js               稳定错误码
    git.js                  Git plumbing + CAS ref 事务
    config-store.js         config 快照（refs/dsh/config）
    model.js                节点/scope/coverage/canonical JSON
    state.js                state/spec/evidence commit
    worktree.js             worktree / sparse / cleanup
    publish.js              worktree → work ref 发布（工具与 hook 共用）
    exec.js                 无 shell argv 执行
    host-route.js           只读 /gaf/status 路由与快照
    hooks/turn-end.js       Session→节点绑定、turn/end 自动发布
    tools/
      common.js             工具参数/路径校验
      gaf-common.js         repo 上下文、状态事务、证据
      status.js             gaf_status
      facts-check.js        facts_check
      node-create.js        node_create
      node-spec-freeze.js   node_spec_freeze
      node-status.js        node_status
      node-work-start.js    node_work_start
      node-work-commit.js   node_work_commit
      node-verify.js        node_verify
      node-verify-clean.js  node_verify_clean
      node-integrate.js     node_integrate
  skills/                   GAF 技能（node-spec / git-evidence / facts-gate）
  docs/                     DETAIL / API-VERIFICATION / ROADMAP
  locale/                   en / zh
  icon.svg
  test/                     node --test
```

---

## 开发

```sh
node --check index.js
node --test
# 需要运行中的 DSH 安装（打包在 app.asar 内，普通 Node 读不到）：
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" scripts/validate-dsh-schemas.mjs
```

无构建步骤、无运行时依赖；Node.js ≥ 22.19。测试使用临时 Git 仓库与假 `facts`
可执行文件，不依赖网络。schema 校验用 DSH 自己的 `assertSupportedJsonSchema`，
能抓到 `maxLength` 这类 DSH 子集不支持的 JSON Schema 关键字。

---

## 设计哲学

| 原则 | 在插件中的落点 |
|---|---|
| 意图先于实现 | 预设提示词要求 WISH → REQ → spec，先冻结再实现 |
| 契约先于代码 | `specRef + specHash` 绑定；无 spec 不进入 working |
| 边界先于协作 | 每节点 worktree + scope；V4 只读候选 |
| 公地共治 | `commons_publish/approve`（C2/A1，非自审） |
| 证据先于信任 | G6 独立重跑；`facts_check` 是证据输入 |
| 可逆先于效率 | `release.enabled` 默认 false；旧 generation 只读 |
| 无兼容 | 只支持当前 DSH bundle 体系与 Git 2.40+ |

---

## 边界

- 不修改 DSH 核心，不写旧 `presets/<id>/preset.yml`；
- 不默认发布到 GitHub Release，不 push `refs/heads/*`；
- 不做多租户、云端后端、通用低代码；
- 不承诺生产级 SLA；实验期允许破坏性变更；
- Windows 路径与凭据隔离在 CI 与后续里程碑验证。

## License

MIT
