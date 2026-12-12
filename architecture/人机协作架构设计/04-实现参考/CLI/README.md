# 04-实现参考/CLI — GAF 0.1.1-alpha.0

> 实现者/安全读者的 CLI 参考。命令以 [`command-registry.yaml`](command-registry.yaml) 为准；
> 所有调用经 `runCli`（argv 数组、`shell:false`、固定 cwd、超时、输出上限）。

## 文件

| 文件 | 内容 |
|---|---|
| [`GIT-CLI.md`](GIT-CLI.md) | Git refs/objects/`update-ref` 事务/worktree/sparse/merge-tree/notes/bundle |
| [`CLI-RUNNER.md`](CLI-RUNNER.md) | `runCli` 类型、执行、超时、审计、错误分类 |
| [`OUTPUT-PARSERS.md`](OUTPUT-PARSERS.md) | `status --porcelain=v2`、`diff --name-status -z`、`ls-tree -z`、`merge-tree`、gh JSON |
| [`SECURITY.md`](SECURITY.md) | 注入/路径穿越/TOCTOU/供应链/环境隔离 |
| [`command-registry.yaml`](command-registry.yaml) | 精确 argv、门禁、parser、退出码 |

## 硬线

1. 状态只走 `update-ref --stdin` 的 `start/prepare/commit` + CAS；
2. 集成只用 `merge-tree --write-tree`；禁止工作区 merge/reset/clean；
3. 对象/证据只写不可变对象；证据 ref 与 node ref 同事务；
4. 写命令必须 `approval`；`release.enabled:false` 时不跑 G7；
5. 只支持 Git ≥ 2.40；gh 仅在需要 GitHub 时要求。

## 版本

- 文档/架构：`0.1.1-alpha.0`；后续只递增第三位；
- Schema：`gaf.*/0.1`；
- 不提供旧命令兼容/回退。
