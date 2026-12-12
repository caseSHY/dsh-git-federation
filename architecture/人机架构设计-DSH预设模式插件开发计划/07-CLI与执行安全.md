# 07 — CLI 与执行安全

## 1. 命令注册表

以 [`../人机协作架构设计/04-实现参考/CLI/command-registry.yaml`](../人机协作架构设计/04-实现参考/CLI/command-registry.yaml) 为准。
本计划只实现 beta 所需子集：

| 能力 | 命令 ID |
|---|---|
| 读 refs | `git.refs.list`/`git.ref.resolve`/`git.commit.read` |
| 读对象 | `git.tree.list`/`git.object.exists`/`git.cat.batch` |
| 写对象 | `git.hash.write`/`git.tree.write`/`git.commit.write` |
| ref 事务 | `git.ref.txn` |
| worktree | `git.worktree.*` |
| sparse | `git.sparse.*` |
| merge | `git.merge.tree` |
| 状态/diff | `git.status.v2`/`git.diff.name.status`/`git.rev.parse` |
| 证据 | `git.notes.add`/`git.notes.show` |
| 发布（可选） | `git.tag.create`/`git.bundle.*`/`git.push.atomic` |
| GitHub（可选） | `gh.auth.status`/`gh.pr.view`/`gh.release.create` |

## 2. runCli 规则

```text
runCli(commandId, args):
  spec = registry[commandId]
  assert role/tool allowed
  assert gates satisfied
  assert placeholders validated
  argv = [spec.bin, ...prefix, ...render(spec.argv, args)]
  spawn(argv, {shell:false, cwd, env, timeout, maxBuffer})
  parse(spec.parser)
  audit(...)
```

- `shell:false`；
- 固定 `cwd`；
- 白名单 env，不继承 `GIT_DIR`/`GIT_CONFIG_*`；
- 超时/输出上限；
- 写命令不重试；读命令最多一次；
- 失败 Fail-Closed。

## 3. 版本门槛

| 工具 | 最低 | 检查 |
|---|---|---|
| Git | 2.40 | `git --version` |
| gh | 2.50（可选） | `gh --version` + `hostAllowlist` |

- 版本不足 → `CLI_VERSION`；
- gh 未认证 → `CLI_AUTH`；
- `gh auth status --json hosts` 要解析 JSON，不能只看 exit code。

## 4. Git 硬规则

- 状态用 `update-ref --stdin` 的 `start/prepare/commit` + CAS；
- 禁止 `--batch-updates`/`--no-deref`/force；
- 集成只用 `merge-tree --write-tree`；
- 禁止 `git merge/rebase/reset/clean/checkout/restore/stash`；
- 禁止 `worktree remove --force`/`worktree prune`（实际删除）；
- 禁止 Hook 中 `git gc/prune/repack`；
- 发布 tag 只读；禁止 `-f`。

## 5. 路径与 ref 安全

- ref 名严格正则；禁止用户输入直接拼 ref；
- worktree 路径 realpath 必须在允许根；
- sparse 路径逐个校验，禁止 `..`/symlink/junction 逃逸；
- Windows：大小写、UNC、ADS、长路径、保留名；
- 禁止写 `.git/**`、`.env`、`secrets/**`。

## 6. 权限

- `ctx.tools.guard` 同步拒绝越界；
- `ctx.tools.restrict` 隐藏未授权工具；
- I3 不可见 Git/派发/全仓搜索；
- V4 只读候选+证据；
- 写命令必须 `approval`；
- 发布仅 A1。

## 7. 审计

- 记录 commandId、argv 摘要、exit、耗时、ref/OID；
- 不记录 token/密钥；
- 失败记录 stderr 摘要；
- 写入 evidence/audit。

## 8. 禁止

- 任意 shell/字符串拼接；
- 读旧 `agent.cordis.yml`/旧 profiles/schemas；
- 兼容分支/降级；
- 把 refs 状态写内存；
- 绕过 `runCli` 直接 spawn。
