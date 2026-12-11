# Guard：文档提及与真实访问

> 对应报告：`/Users/ownfile/Documents/TodoNew/docs/GAF-GUARD-ERRORS.md`
> 修复版本：GAF `0.1.1-alpha.0`，guard 字段级重写

## 结论

旧 guard 把整个工具参数 JSON 拼成一段文本扫描，导致文档正文、脚本源码、
`printf` 数据、`.gitignore` 内容都被当成真实路径操作。新 guard 按**工具字段**
检查：

| 工具 | 检查对象 | 不检查 |
|---|---|---|
| `write` | `file_path` | `content` 正文 |
| `edit` | `file_path` | `old_string` / `new_string` |
| `bash` | `command` 的命令与重定向 | `printf`/`echo`/`grep` 的引号数据；提交信息等 `-m` 值 |
| 其他工具 | 不扫描 | 工具参数里的文档/数据 |

## 拒绝规则

- **路径目标**：`.git/`、`.dsh/worktrees/`、`.dsh/verify/`、`refs/dsh/`、
  `refs/heads/`、`refs/tags/`。
- **bash 真实操作**：
  - `git update-ref`、`commit-tree`、`mktree`、`hash-object -w`、
    `symbolic-ref`、`pack-refs`、`filter-branch`、`fast-import`、`gc`、`prune`、
    `repack` 等 raw plumbing；
  - `git worktree add/remove/prune/lock/unlock/move/repair`；
  - `git notes` / `git reflog` 的写形式；
  - `--force`、`--force-with-lease`、`--no-verify`；
  - 输出重定向到受保护路径（`> refs/dsh/x`、`2> .git/config`）；
  - `rm`/`mv`/`cp`/`tee`/`sed -i` 等写命令的路径参数；
  - shell/interpreter 代码中的 raw plumbing 或明显的受保护路径写入。
- 只读 Git 命令（`log`、`show`、`diff`、`status`、`rev-parse`、`cat-file`、
  `worktree list`、`notes list` 等）可以读取受保护 ref；`--output` 仍会检查。

## 报告验收项

| 验收项 | 测试 |
|---|---|
| `write` 在 `docs/**` 写 `refs/dsh/specs/**` 不拒 | `test/unit/guard.test.js` |
| `bash` 的 `printf` 数据含 `.dsh/worktrees/` 不拒 | 同上 |
| 真实 `git update-ref refs/dsh/nodes/x` 仍拒 | 同上 |
| `write` 含大写 `MKTREE` 不拒 | 同上 |
| `write` 目标 `.dsh/worktrees/x/file` 仍拒 | 同上 |
| 多模式命中返回全部匹配 | `denials carry structure...` |
| `gaf_status` 报告 guard 计数 | `test/unit/status.test.js` |

## 结构化错误

拒绝原因包含工具、字段、模式、匹配文本、偏移与安全提示；`info.matches`
包含本次所有命中项：

```text
GAF guard: bash blocked command on raw Git plumbing (matched "update-ref");
use node_* / evidence tools instead of raw Git plumbing
```

`gaf_status` 新增：

- `guardDenials`：当前预设生命周期内的拒绝次数；
- `lastGuard`：最近一次拒绝摘要（tool/pattern/time）。

## 真实 DSH 验证

一次性 headless profile 挂载本 bundle，mock Messages API 让真实 DSH agent loop 调用 `write`：

| 场景 | 结果 |
|---|---|
| `file_path=/tmp/gaf-guard-e2e/docs/README.md`，正文含 `refs/dsh/specs/** MKTREE` | `tool_result status=completed`，文件写入成功 |
| `file_path=/tmp/gaf-guard-e2e/.dsh/worktrees/x/file` | `status=error`，`GAF_SCOPE_DENIED`，结构化 `field/pattern/matchedText/offset/hint`，目标文件不存在 |

这证明修复在真实 DSH 工具管线中生效，而不只是单元测试桩。

## 安全边界

这是**防误写护栏**，不是沙箱。无法静态求值的变量、命令替换、heredoc 数据段
或任意解释器代码可能超出静态检查范围；真正的权限边界仍是 scope/worktree +
GAF 工具的 Git 事务。未知 shell 命令只检查未加引号的 token，以避免再次把
文档数据当成命令。
