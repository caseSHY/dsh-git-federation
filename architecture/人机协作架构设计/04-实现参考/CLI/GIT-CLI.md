# GIT-CLI — GAF 0.1.1-alpha.0

> 只用 Git ≥ 2.40 的现代能力；无旧版本兼容、无 legacy 命令回退。
> 目标：把 Git 当作状态机/对象库/沙箱，而不是“提交工具”。

---

## 0. 版本门槛

| 能力 | 最低 Git |
|---|---|
| `update-ref --stdin` 事务（start/prepare/commit） | 2.30 |
| `merge-tree --write-tree` | 2.38 |
| `worktree`/`sparse-checkout` | 2.25+ |
| `cat-file --batch-check` | 长期支持 |
| `notes`/`bundle`/`tag` | 长期支持 |

0.1.1-alpha.0 统一要求 **Git ≥ 2.40**；低于即拒绝启动。不做兼容分支。

---

## 1. 状态与 Ref

### 1.1 读取

```text
git for-each-ref --format="%(refname) %(objectname) %(objecttype)" refs/dsh/
git rev-parse --verify refs/dsh/nodes/<id>
git cat-file commit refs/dsh/nodes/<id>
git cat-file --batch-check
git log -g --format="%H %gs" refs/dsh/nodes/<id>   # reflog
```

- ref 名严格匹配 `^refs/dsh/[a-z0-9._/-]+$`；
- 禁止把用户输入直接拼 ref；
- `cat-file --batch-check` 每行 `<oid> <type> <size>`；
- `reflog` 依赖 `core.logAllRefUpdates=always`。

### 1.2 对象构造

```text
git hash-object -w --stdin                  # blob
git mktree -z                               # tree（stdin: mode SP type SP oid TAB path NUL）
git commit-tree <tree> -F <msg> -p <parent> # commit
```

- `hash-object -w` 写入对象库；输入来自受控 JSON/证据文件；
- `mktree -z` 输入必须 NUL 分隔、路径不裁剪；
- `commit-tree` 的 parent 必须是上一个状态/证据 commit；根 commit 不带 `-p`；
- 输出 OID 必须校验格式；失败不继续。

### 1.3 Ref 事务

```text
git update-ref --stdin
```

输入（换行格式）：
```text
start
update refs/dsh/nodes/<id> <new> <old>
update refs/dsh/evidence/<id>/<generation>/<gate> <newEv> <oldEv>
prepare
commit
```

规则：
- 新建节点：`create refs/dsh/nodes/<id> <new>`；
- 已有节点：`update ... <new> <old>`；old 必须是当前值；
- 禁止省略 old（会变成无条件覆盖）；
- 禁止 `--batch-updates`（允许部分成功）；
- 禁止 `--no-deref`；
- 事务失败：`abort`，重新读取 old 后重试；
- 只允许 `refs/dsh/**`；禁止 `refs/heads/**`、`refs/tags/**`（发布 tag 除外）。

---

## 2. Worktree / Sparse

```text
git worktree add --detach <WT> <baseWorkRef>
git -C <WT> sparse-checkout init --cone
git -C <WT> sparse-checkout set --cone <paths...>
git worktree lock --reason "node <id> generation <generation>" <WT>
git worktree list --porcelain -z
git worktree unlock <WT>
git worktree remove <WT>
```

- `<WT>` 必须在 `.dsh/worktrees/<id>/<generation>`；
- 路径不存在；不 `-f`；
- sparse 路径必须来自节点 scope；逐个校验；
- `lock` 防止 prune/移动；
- 只移除干净、自己创建的 worktree；不 `--force`。

---

## 3. 合并

```text
git merge-tree --write-tree <left> <right>
```

- 成功：exit 0，第一行输出 tree OID；
- 冲突：exit 1，输出 tree + conflicted file info + messages；
- 不读写工作区/索引；
- 冲突不自动解决；父节点 blocked/CCR/人工；
- 成功后：
```text
git commit-tree <tree> -F <msg> -p <left> -p <right>
git update-ref refs/dsh/work/<parent>/<generation> <new> <old>
```

- `merge-tree` 输出解析：只取第一行 tree OID；冲突信息只用于诊断，不猜测；
- 禁止用 `git merge` 替代（会写工作区/索引/hooks）。

---

## 4. 证据 / Notes

```text
git hash-object -w --stdin
git mktree -z
git commit-tree <tree> -F <evidence-msg>
git update-ref refs/dsh/evidence/<id>/<generation>/<gate> <new> <old>
git notes --ref=dsh/evidence add -F <approval.json> <stateCommit>
git notes --ref=dsh/evidence show <stateCommit>
```

- 证据 commit 树包含 `evidence.json`、`report.txt`、`logs/`；
- 证据 ref 与 node ref 同一事务更新；
- notes 只作为审批/备注，不作为唯一事实；
- 证据不可删除；`superseded` 保留。

---

## 5. 发布

```text
git tag -a dsh/releases/<version> -F <notes> <releaseCommit>
# 先 `git for-each-ref --format="%(refname)" refs/dsh/nodes/` 枚举，再逐个传 argv
git bundle create <file> refs/dsh/releases/<version> <nodeRef1> <nodeRef2> ...
git bundle verify <file>
git push --atomic <remote> refs/tags/dsh/releases/<version> refs/heads/<branch>
```

- `refs/dsh/nodes/**` 不是 shell 通配符；必须枚举后逐个传入；
- tag 必须 annotated；禁止 `-f`；
- bundle 是离线可复现快照；
- `push --atomic` 多 ref 原子；
- 禁止 force/delete；
- 发布证据写 `G7` ref。

---

## 6. 只读辅助

```text
git status --porcelain=v2 -z --branch --untracked-files=all
git diff --name-status -z --no-renames --no-ext-diff --no-textconv
git ls-tree -r -z --full-tree <tree>
git rev-parse --verify <rev>^{commit}
git rev-parse --verify <rev>^{tree}
git merge-base --is-ancestor <a> <b>
git range-diff <range>
git cat-file --batch-check
```

- 输出解析按 NUL/稳定格式；
- `range-diff` 只用于人工/审查，不做门禁唯一依据；
- 禁止默认 `status`/`diff` 人类输出。

---

## 7. 禁止

- 旧版本兼容/回退命令；
- `git merge`/`rebase`/`reset`/`clean`/`checkout`/`restore`/`stash`；
- `git worktree remove --force`、`git worktree prune`（实际删除）；
- `git update-ref` 非 CAS/非 `refs/dsh`；
- `git tag -f`、`git push --force/--delete`；
- `git gc`/`prune`/`repack`（维护窗口外）；
- `git filter-branch`/`replace`/`reflog expire`；
- shell/字符串拼接命令；
- 读写 `refs/heads/**` 作为节点状态。

---

## 8. 失败处理

| 场景 | 行为 |
|---|---|
| CAS old 不匹配 | 重新读取 → 重试（≤3）→ blocked |
| 事务 prepare 失败 | abort；不写任何 ref |
| merge-tree 冲突 | 父 blocked；CCR/人工；不自动解决 |
| worktree 路径冲突 | 拒绝；不 `-f` |
| 对象缺失 | 拒绝；不创建空对象 |
| 输出解析失败 | `CLI_PARSE`；阻断 |
| 版本不足 | `CLI_VERSION`；拒绝启动 |
| 超时 | 杀进程树；读可重试一次；写不重试 |

---

## 9. 审计

每次写 ref/对象记录：
```json
{
  "node": "order.pricing.tax",
  "generation": 3,
  "op": "transition",
  "oldRef": "refs/dsh/nodes/order.pricing.tax",
  "oldOid": "...",
  "newOid": "...",
  "refs": ["refs/dsh/nodes/...", "refs/dsh/evidence/.../G6"],
  "actor": "M2-tax",
  "at": "...",
  "txn": "start/prepare/commit"
}
```
- 记录 ref 名/OID/事务结果；不记录 token；
- 失败记录 abort 原因；
- 审计写入 `refs/dsh/evidence/<id>/<generation>/audit`。
