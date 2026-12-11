# GAF 演示脚本

```sh
npm run demo
```

`scripts/demo.mjs` 在系统临时目录创建一个一次性 Git 仓库，并用真实 GAF 工具跑完：

1. 创建 `demo` 父节点与 `demo.entry` 子节点；
2. `node_decompose` 写 G4 coverage（输入/输出均映射到子节点）；
3. 创建两个 worktree、写实现、`node_work_commit`；
4. V4 `node_verify` 重跑真实命令并写 G6；
5. A1 `node_integrate` 用 `merge-tree` 组装父节点；
6. 再验父节点、`node_release` 打本地 G7 tag；
7. 打印临时仓库路径、tag、phase、gates 与全部 `refs/dsh/**`。

脚本不联网、不需要 DSH 会话，仓库保留供检查（系统临时目录）。输出示例：

```json
{
  "phase": "released",
  "gates": ["G1", "G3", "G4", "G6", "G7"],
  "tag": "dsh/releases/0.1.0-alpha.0"
}
```

它覆盖 E20 的可重复交付演示，不能替代 P0 的完整回归报告。
