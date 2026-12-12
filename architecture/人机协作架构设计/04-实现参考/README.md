# 04-实现参考 — CLI / Schema / 示例

> 给实现者、插件开发者、验证者。这里只放“可执行/可校验”的参考。

## 内容

| 路径 | 作用 |
|---|---|
| [`CLI/README.md`](CLI/README.md) | CLI 参考索引与硬线 |
| [`CLI/GIT-CLI.md`](CLI/GIT-CLI.md) | Git refs/objects/事务/worktree/merge-tree/notes/bundle |
| [`CLI/CLI-RUNNER.md`](CLI/CLI-RUNNER.md) | `runCli` 执行/超时/审计/错误 |
| [`CLI/OUTPUT-PARSERS.md`](CLI/OUTPUT-PARSERS.md) | `status-v2`、`name-status -z`、`ls-tree -z`、gh JSON |
| [`CLI/SECURITY.md`](CLI/SECURITY.md) | 注入/穿越/TOCTOU/供应链 |
| [`CLI/command-registry.yaml`](CLI/command-registry.yaml) | 精确 argv、门禁、parser、退出码 |
| [`schema/node.schema.json`](schema/node.schema.json) | 节点状态 JSON Schema |
| [`examples/node.example.json`](examples/node.example.json) | 节点状态示例 |

## 硬线

1. 状态只走 `update-ref --stdin` 的 `start/prepare/commit` + CAS；
2. 集成只用 `merge-tree --write-tree`；
3. 证据 ref 与 node ref 同事务；
4. `release.enabled: false` 时不跑 G7；
5. 只支持 Git ≥ 2.40；gh 仅在需要 GitHub 时 ≥ 2.50。

## 相关设计

- 字段含义：[`../02-设计/MODEL.md`](../02-设计/MODEL.md)
- 运行时：[`../02-设计/GAF-RUNTIME.md`](../02-设计/GAF-RUNTIME.md)
- 默认配置：[`../03-默认配置/`](../03-默认配置/README.md)
