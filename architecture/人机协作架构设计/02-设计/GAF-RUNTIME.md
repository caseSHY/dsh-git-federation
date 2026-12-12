# GAF 0.1.1-alpha.0 运行时：Git Refs / Worktree / 事务

> 本文是 `GAF-ARCHITECTURE.md` 的实现级附录：定义 ref 布局、状态 commit、`update-ref --stdin`
> 事务、worktree/sparse、merge-tree、notes/bundle、恢复与安全。
> 只依赖 Git ≥ 2.40；不提供旧版本兼容。

---

## 0. 命令总则

- 所有命令经 `runCli` 执行：argv 数组、`shell:false`、固定 `cwd`、超时、输出上限；
- 统一前缀：
```text
git -C <ROOT> --no-pager --no-optional-locks
    -c core.fsmonitor=false -c core.quotepath=false
    -c core.logAllRefUpdates=always
    -c color.ui=false -c advice.detachedHead=false
    <subcommand> ...
```
- `core.logAllRefUpdates=always`：为 `refs/dsh/**` 也写 reflog，便于恢复；
- 禁止 `--no-deref`、`-f`、`--force`、`--no-verify`；唯一例外：
  `node_verify_clean force=true` 只能删除 `.dsh/verify/<id>/<gen>` 的 verifier throwaway checkout，
  不得用于 node worktree/refs；
- 所有 ref 名必须匹配 `^refs/dsh/[a-z0-9._/-]+$`，禁止 `..`、`@{`、空白、`~^:?*[\\`。

---

## 1. Ref 布局

```text
refs/dsh/config/<configRevision>              用户配置 commit
refs/dsh/nodes/<id>                        当前状态 commit
refs/dsh/specs/<id>/<generation>                规约 commit
refs/dsh/work/<id>/<generation>                 实现 commit
refs/dsh/evidence/<id>/<generation>/<gate>      门禁证据 commit
refs/dsh/ccr/<id>/<seq>                    CCR commit
refs/dsh/releases/<version>                  发布 commit（附 annotated tag）
refs/dsh/commons/<asset>/<generation>           公地资产 commit
refs/notes/dsh/evidence                    证据 notes（可选）
```

规则：
- `<id>` 点分路径：`^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$`；
- `<generation>` 非负整数，单调递增；
- `<gate>` ∈ `G0..G7`；
- `refs/dsh/**` 只由受控服务写；人类只读；
- 不删除 refs；`superseded` 只改状态/新增 ref。

---

## 2. 状态 commit

### 2.1 树结构

```text
node.json
scope.json
evidence.index.json
```

### 2.2 node.json

```json
{
  "schema": "dsh.node/0.1",
  "id": "order.pricing.tax",
  "parent": "order.pricing",
  "children": [],
  "generation": 3,
  "phase": "working",
  "status": "active",
  "configRef": "refs/dsh/config/1",
  "configHash": "sha256:...",
  "specRef": "refs/dsh/specs/order.pricing.tax/3",
  "specHash": "sha256:...",
  "workRef": "refs/dsh/work/order.pricing.tax/3",
  "workTreeHash": "sha256:...",
  "gates": {
    "G1": "refs/dsh/evidence/order.pricing.tax/3/G1",
    "G5": "refs/dsh/evidence/order.pricing.tax/3/G5"
  },
  "ccr": null,
  "supersedes": null,
  "updatedAt": "2026-12-11T06:00:00Z"
}
```

### 2.3 commit message

```text
node: <id> generation <generation> <phase>

Node-Id: <id>
Generation: <generation>
Phase: <phase>
Spec-Hash: sha256:...
Gate: G5
Evidence: refs/dsh/evidence/<id>/<generation>/G5
```

- 状态 commit 的 parent：上一个状态 commit（初始无 parent）；
- `git log refs/dsh/nodes/<id>` 即事件日志；
- `git cat-file commit <oid>` 读取完整消息与 tree。

---

### 2.4 配置树

`refs/dsh/config/<configRevision>` 的 commit 树由用户描述文件编译而来：

```text
WISH.md
AGENTS.md
gaf.config.yaml
gaf.policy.yaml
gaf.commands.yaml
gaf.ownership.yaml
gaf.release.yaml
specs/**
docs/**
```

- 节点创建时读取当前 config ref，写入 `node.json.configRef/configHash`；
- 运行中不热更新；配置变更 = 新 configRevision + 新 ref；
- 旧节点继续绑定旧 configRef，直到 `superseded`/显式 rebase；
- 配置只能加严 0.1.1-alpha.0 floor，不能关闭证据/CAS/隔离/不自批。

---

## 3. 状态转换事务

### 3.1 算法

```text
function transition(nodeId, nextPhase, evidence):
  nodeRef = "refs/dsh/nodes/" + nodeId
  old = tryResolve(nodeRef)                         # null if absent
  state = old ? readJson(old, "node.json") : initialNode(nodeId)

  assert allowed(state.phase, nextPhase)
  assert evidence covers required gates
  assert generation matches spec/work refs
  assert configRef(configRevision) hash matches state.configHash

  newState = state + { phase: nextPhase, gates: merge, updatedAt: now }
  tree = buildStateTree(newState, evidence)
  msg = renderCommitMessage(newState, evidence)
  newCommit = commitTree(tree, msg, old)

  ops = []
  if old: ops.push("update " + nodeRef + " " + newCommit + " " + old)
  else:   ops.push("create " + nodeRef + " " + newCommit)
  for ev in evidence:
     ops.push("update " + ev.ref + " " + ev.newOid + " " + ev.oldOid)
  ops = ["start", ...ops, "prepare", "commit"]

  run("git update-ref --stdin", stdin=ops.join("\n"))
  emit("node.transition", { nodeId, old, newCommit, nextPhase })
```

### 3.2 `update-ref --stdin` 事务

```text
start
update refs/dsh/nodes/order.pricing.tax <newState> <oldState>
update refs/dsh/evidence/order.pricing.tax/3/G6 <newEvG6> <oldEvG6>
prepare
commit
```

- `start/prepare/commit`：所有 ref 一起校验/提交；任一 old 不匹配 → 整体失败；
- 新建节点用 `create refs/dsh/nodes/<id> <new>`；
- 禁止 `--batch-updates`（它允许部分成功，违反原子性）；
- 禁止省略 old（会变成无条件覆盖，失去 CAS）；
- 失败：`abort` 或直接退出；重新读取 old 后重试；
- 事务中所有 ref 必须属于同一节点/同一 generation，禁止跨节点大事务（父+子可在一个事务，但需 A1 批准）。

### 3.3 并发

- CAS 失败 = 其他人先改了；重读 → 重新校验 → 重试；
- 重试上限 3 次；仍失败 → `blocked`，上报；
- 父组装事务读取子节点状态 ref；子节点变化使父计划失效；
- 所有写操作串行化到节点 ref；worktree 内实现可并行（不同文件）。

---

## 4. Worktree / Sparse

### 4.1 创建

```text
git worktree add --detach <WT> <baseWorkRef>
git -C <WT> sparse-checkout init --cone
git -C <WT> sparse-checkout set <scope paths...>
git worktree lock --reason "node <id> generation <generation>" <WT>
```

- `<WT>`：`.dsh/worktrees/<id>/<generation>`；
- `baseWorkRef`：父 work ref / 节点基线；
- `sparse-checkout` 只保留本节点 scope + 依赖 public；
- `lock` 防止 prune/移动；
- 失败不 `-f`；路径必须不存在。

### 4.2 实现与写回

```text
# 在 <WT> 内实现并提交
git -C <WT> add -- <explicit paths>
git -C <WT> commit -F <messageFile>
NEW=$(git -C <WT> rev-parse HEAD)

git update-ref refs/dsh/work/<id>/<generation> <NEW> <OLD>
```

- 只 add 显式路径；禁止 `-A`/`.`；
- 提交消息带 `Node-Id`/`Generation`/`Spec-Hash`；
- 写回 work ref 用 CAS；失败说明其他人已推进，重新 rebase/合并。

### 4.3 清理（node worktree）

```text
git worktree unlock <WT>
git worktree remove <WT>
```

- 只移除干净、自己创建的 worktree；
- 通用路径不 `--force`；不干净保留现场；
- `git worktree prune --dry-run` 仅检查；
- `agent/disposed` 只释放锁/登记残留，不删除 refs/证据。

### 4.4 验证 checkout 生命周期

```text
verify add --detach .dsh/verify/<id>/<gen> <candidate>
run replay; compare tree/hash; collect capability/skip
pass → remove; fail → keep (diagnostic)
fail → block evidence attempt=N
explicit node_verify_clean → re-verify attempt=N+1
```

- 失败保留是默认策略，便于诊断，不是“不可恢复”；
- 重验前必须清理；不能直接 `worktree add` 到已存在目录；
- `node_verify_clean` 默认 clean；`force=true` 仅移除 verifier checkout，
  且必须由 GAF 工具执行；
- 清理失败：返回 `GATE_FAILED`/residue，不静默；重复失败升级 CCR；
- 旧 block evidence 保留，successor 引用 attempt/supersedes。

---

## 5. 父组装：merge-tree

### 5.1 合并

```text
TREE=$(git merge-tree --write-tree <parentWork> <childWork>)
# exit 0 = clean; exit 1 = conflict
if conflict:
  block(parent, "MERGE_CONFLICT", conflictInfo)
else:
  NEW=$(git commit-tree "$TREE" -F msg -p <parentWork> -p <childWork>)
  git update-ref refs/dsh/work/<parent>/<generation> "$NEW" <parentWork>
```

- `merge-tree` 不读写工作区/索引；
- 成功输出第一行是 tree OID；冲突输出含 conflicted file info；
- 冲突不自动解决；父节点 blocked / CCR / 人工；
- 合并后的父 worktree 可重新 checkout 到新 work ref（受控）。

### 5.2 父组装约束

- 只合并子节点 work ref（public 面）；
- 不读子 `src/`；sparse-checkout 已限制；
- 合并后的树必须通过父契约测试；
- 子节点冲突 → 退回子节点，不由父改子代码。

---

## 6. 证据 / Notes / Bundle

### 6.1 证据 commit

```text
tree = mktree({
  "evidence.json": canonicalJson(evidence),
  "report.txt": report,
  "logs/": ...
})
ev = commit-tree(tree, -F evidence-msg)
update-ref refs/dsh/evidence/<id>/<generation>/<gate> <ev> <old>
```

- 证据 commit 不可变；`evidence.json` 含命令/环境/输入/输出哈希/验证者；
- 增补：`actorSession`、`capability`（required/available/skipped/testsCollected/repeats）、
  `claims`/`limitations`、`attempt`/`supersedes`；
- required capability 缺失或 required check skipped → 不得 verified（人工豁免写 evidence）；
- 门禁 ref 与 node ref 同一事务更新；
- 证据不删除；`superseded` 保留。

### 6.2 Notes（可选）

```text
git notes --ref=dsh/evidence add -F approval.json <stateCommit>
git notes --ref=dsh/evidence show <stateCommit>
```

- 用于审批签名/人类备注；不作为唯一事实；
- notes ref 只允许受控服务写。

### 6.3 发布

`gaf.release.yaml` 的 `enabled` 是发布开关：

- `false`（默认）：只做本地试用构建；不跑 G7，不要求 tag/rollback；
- `true`：跑 G7，生成 notes/bundle/rollback，才允许 tag/push。

```text
git tag -a dsh/releases/<version> -F release-notes.md <releaseCommit>
# 先枚举 refs，避免 shell 通配符（runCli 不走 shell）
git for-each-ref --format="%(refname)" refs/dsh/nodes/
git bundle create dist/<version>.bundle refs/dsh/releases/<version> <nodeRef1> <nodeRef2> ...
git bundle verify dist/<version>.bundle
git push --atomic <remote> refs/tags/dsh/releases/<version> refs/heads/<branch>
```

- `refs/dsh/nodes/**` 不是 bash 通配符；必须由 `git.refs.list` 枚举后逐个作为 argv；
- 发布 tag 只读；不 `-f`；
- bundle 是可离线复现的完整快照；
- `push --atomic` 保证多 ref 一起成功/失败；
- 发布证据写 `G7` ref；
- G7 增补：`delivery-manifest.json`（include/exclude、文件 SHA-256、来源）、
  secret scan、干净演示数据、rollback drill evidence；
- 开发目录（`.agents/`、`.dsh/`、`.git/`）与真实数据库不得进入发布包；
- 纸面 rollback plan 不算演练，不能通过 G7。

---

## 7. 恢复 / GC

### 7.1 恢复

1. 读 `refs/dsh/nodes/<id>`；损坏/缺失 → 从 spec/work/evidence refs 重建；
2. `git log -g --format="%H %gs" refs/dsh/nodes/<id>`（`core.logAllRefUpdates=always`）；
3. 校验 specHash/workTreeHash/evidence refs；
4. 从最近一致状态 commit 恢复；
5. 重新创建 worktree/Agent；
6. 记录恢复事件。

### 7.1.1 证据重放与残留

- `node_recover` 应检查：specHash/workTreeHash/gate refs、`.dsh/verify`/`.dsh/worktrees` 残留、
  block evidence 是否悬挂；
- `replayCommand` 必须可再次执行；失败要记录为 replay failure，不能只写“已恢复”；
- verify 残留必须有清单/清理入口，不能因 guard 永久卡住。

### 7.2 GC

- Hook 中禁止 `git gc`/`prune`/`repack`；
- 维护由受控脚本在维护窗口执行；
- 不删除 `refs/dsh/**`；`superseded` 保留；
- bundle 作为长期归档。

---

## 8. 安全

- `safe.directory` 异常 → Fail-Closed，不覆盖；
- 禁止 `--no-deref`/`-f`/`--force`；唯一例外是 `node_verify_clean force=true`
  （仅 `.dsh/verify` throwaway），不允许 node worktree；
- `update-ref` 只允许 `refs/dsh/**` 且必须 CAS；
- ref 名严格正则；禁止用户输入直接拼 ref；
- worktree 路径 realpath，必须在允许根内；
- sparse 路径逐个校验，禁止 `..`/symlink 逃逸；
- `core.logAllRefUpdates=always` 产生 reflog，但不能替代证据；
- 所有命令经 `runCli`，禁止 shell。

---

## 9. 命令清单（runtimes）

| 用途 | 命令 |
|---|---|
| 状态读取 | `rev-parse`、`cat-file commit`、`for-each-ref`、`reflog show` |
| 状态写入 | `hash-object -w`、`mktree -z`、`commit-tree`、`update-ref --stdin` |
| worktree | `worktree add/lock/unlock/remove/list --porcelain -z` |
| sparse | `sparse-checkout init --cone`、`set --cone` |
| 合并 | `merge-tree --write-tree`、`commit-tree`、`update-ref` |
| 证据 | `hash-object -w`、`mktree`、`commit-tree`、`notes add/show` |
| 发布 | `tag -a`、`bundle create/verify`、`push --atomic` |
| 校验 | `cat-file --batch-check`、`ls-tree -r -z`、`rev-parse`、`merge-base` |
