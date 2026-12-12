# CLI 安全与准确性准则

> 本文件回答两个问题：
> 1. 如何保证 Hook 调用的 CLI **结果准确**（不误判、不误放行、不误发布）；
> 2. 如何保证调用过程**不可注入、不可越界、不可泄漏**。

---

## 1. 威胁模型

| 威胁 | 例子 | 后果 |
|---|---|---|
| 命令注入 | 用户路径含 `; rm -rf`，被拼进 shell | 任意命令执行 |
| 选项注入 | 路径以 `--upload-pack=...` 开头 | 执行外部程序/越权 |
| 路径穿越 | `../../.ssh`、符号链接、junction | 读写作用域外 |
| TOCTOU | 校验后替换文件/链接 | 校验失效 |
| 恶意仓库配置 | `core.fsmonitor`、`diff.external`、`filter.*`、`alias.*` | 执行任意程序 |
| 恶意 Git hooks | commit/push 触发仓库 hooks | 任意命令执行 |
| 工具劫持 | PATH 中的假 `git`/`gh` | 凭据/代码泄漏 |
| 环境注入 | `GIT_DIR`、`GIT_CONFIG_*`、`GH_TOKEN` | 改仓库边界/配置/泄漏 |
| 输出欺骗 | 伪造状态文本、颜色/表格解析 | 门禁误判 |
| 解析漏洞 | 路径含空格/换行/NUL，字段错位 | 白名单绕过 |
| 密钥泄漏 | token 进 argv/日志/CR body | 账号被接管 |
| 网络中间人/重放 | 不校验 host/TLS/响应 | 读到伪造状态 |
| 依赖/工具供应链 | 未锁定 git/gh 版本/插件 | 行为漂移/后门 |

---

## 2. 准确性十条

### A1 只调用注册表中的命令

- 每个操作有固定 `commandId`；Hook 不得临场拼命令。
- 注册表包含 argv、模式、门禁、超时、输出上限、parser、退出码。
- 新增命令必须走变更评审 + 测试。

### A2 argv 数组，禁止 shell

- `spawn(tool, argv, { shell:false })`。
- 禁止 `exec`、`execSync`、`spawnSync` 的 shell 形式、`cmd /c`、`sh -c`、PowerShell `-Command`。
- 禁止字符串拼接/模板字符串生成整条命令。

### A3 占位符是单参数，不是字符串片段

- `{path}` 替换为一个 argv 元素；不得与前后文本拼成一个参数。
- 用户值不得以 `-` 开头；必要时放在 `--` 后。
- 禁止换行/NUL/CR；长度上限。
- 每个占位符有类型/正则/路径约束（见 git 契约 6.1）。

### A4 固定工作目录与仓库根

- `cwd = <ROOT>`；`git -C <ROOT>`。
- 校验 `rev-parse --show-toplevel` 等于 `<ROOT>` 的 realpath。
- 拒绝裸仓库、拒绝仓库根在符号链接后变化。
- 子进程不得通过 `cd` 改变目录；命令参数中不得含 `cd`。

### A5 稳定输出格式

- 只解析 `--porcelain=v2 -z`、`--name-status -z`、`--json` 等稳定格式。
- 不解析表格、彩色文本、默认 `status`/`log` 输出。
- NUL 分隔按字节切分；路径不 trim、不反转义。
- 解析失败即阻断。

### A6 明确退出码

- 只有注册表声明的“预期非零”可接受（如 `merge-base` 的 1）。
- 其他非零一律失败；不把 stderr 为空当成功。
- 写命令失败不自动重试；先读状态确认是否部分成功。

### A7 版本与工具固定

- 配置 `gitPath`/`ghPath` 绝对路径；禁止 PATH 搜索。
- 校验最低版本；记录版本到审计。
- 工具升级走受控变更；不在 Hook 中自动升级。
- 禁止使用 Git alias；只调用内置子命令完整名。

### A8 幂等与读后写

- 写操作前读取目标状态（tag/PR/release 是否存在）。
- 写操作后读取一次确认；失败不盲目重试。
- PR merge 必须 `--match-head-commit`；release 必须 `--verify-tag`。
- `git tag`/`gh release create` 重复即失败，不 `--force`。

### A9 哈希与快照

- 候选 commit/tree OID 是唯一事实；验证用 worktree 固定 OID。
- 验证前后重算 tree hash；不一致即作废。
- 证据绑定 commit/tree/spec hash；发布绑定同一 OID。
- 不把“工作区当前内容”当作已提交候选；脏工作区先冻结/提交或拒绝。

### A10 审计可回放

- 记录 commandId、argv redacted、cwd、版本、exit、耗时、输出哈希。
- 失败也记录；证据与发布记录关联。
- 审计不可由施工者修改；写入受保护目录。

---

## 3. 注入与逃逸防线

### 3.1 命令/选项注入

- 禁止 shell；argv 数组。
- 用户值不得以 `-` 开头；`--` 终止选项。
- `--` 后仍要校验路径；`--` 不是安全边界。
- 禁止 `-c`、`--config-env`、`--exec-path`、`--upload-pack`、`--git-dir`、`--work-tree`
  由用户控制。
- 禁止 `git -c alias.x=...`；禁止 `git x` 依赖 alias。

### 3.2 路径穿越

- `realpath` 根与目标；目标不存在时解析最近存在父目录再拼回。
- 统一分隔符/大小写；拒绝 `..`、UNC、设备路径、ADS、尾随空格/点。
- 符号链接/junction 解析最终真实路径；越界拒绝；白名单内记录审计。
- 硬链接/挂载点：路径无法完全防御，叠加沙箱/ACL/变更集。
- 批量/移动/删除/复制：所有源与目标逐一校验；任一越界整体拒绝。
- 大小写不敏感文件系统：比较时统一大小写；保留原始路径用于审计。

### 3.3 TOCTOU

- 校验后到执行前，目标可能被替换：
  - 对写操作，执行前重新 realpath + 哈希；
  - 对验证，使用 `git worktree add --detach <OID>` 的不可变快照；
  - 验证前后重算 tree hash；
  - 对配置/脚本，读取后校验哈希，再执行。
- 不接受“刚才校验过”作为唯一依据。

### 3.4 恶意仓库配置

Git 仓库可包含可执行配置：
- `core.fsmonitor`、`core.hooksPath`、`diff.external`、`filter.*`、`textconv`、`alias.*`；
- `include.path`/`includeIf` 可引入外部配置；
- `safe.directory` 可被滥用。

防线：
- `GIT_CONFIG_NOSYSTEM=1`、受控 `GIT_CONFIG_GLOBAL`；
- 只读命令带 `-c core.fsmonitor=false`、`--no-ext-diff --no-textconv`；
- 禁止 `--ext-diff`；禁止 `filter.*` 相关命令；
- 写命令的 hooks 是信任边界：只允许受信任仓库；禁止 `--no-verify`；
- 发现异常配置（hooksPath 指向仓库外、fsmonitor 非空）→ 阻断并上报。

### 3.5 工具劫持

- 使用绝对路径 `gitPath`/`ghPath`；校验文件哈希/签名（如组织要求）。
- `PATH` 最小化，不包含当前目录/用户可写目录。
- Windows 下校验 `.exe` 实际路径，防止同名 `git.exe` 劫持。
- `gh` 扩展（extensions）可能执行外部程序；Hook 中禁止 `gh extension`。

### 3.6 环境注入

- 不继承 `GIT_DIR`、`GIT_WORK_TREE`、`GIT_INDEX_FILE`、`GIT_OBJECT_DIRECTORY`、
  `GIT_ALTERNATE_OBJECT_DIRECTORIES`、`GIT_CONFIG_*`、`GIT_EXTERNAL_DIFF`、`GIT_ASKPASS`。
- 不继承 `GH_TOKEN` 到非 gh 子进程；只注入 gh 命令。
- 不继承 `LD_PRELOAD`、`DYLD_INSERT_LIBRARIES`、`NODE_OPTIONS`、`PYTHONPATH` 等可执行注入变量。
- 环境变量白名单化；值不含密钥（GH_TOKEN 例外，仅子进程环境）。

### 3.7 网络与认证

- 只允许 allowlist host；禁止 `--hostname` 任意值。
- TLS 校验开启；禁止 `GIT_SSL_NO_VERIFY`。
- `GH_TOKEN` 最小 scope；只读命令不要求写 scope。
- 401/403 不重试到其他账号；不自动刷新凭据。
- 限流退避；写操作不因 429 自动重试。
- 响应大小/分页上限；拒绝无限分页。

### 3.8 密钥与隐私

- token 只在环境；禁止 argv、日志、CR/PR body、证据。
- 提交消息/PR body 通过文件/管道，不内联到 argv。
- 审计 redact：`--body`、`--notes`、`--title`、`Authorization`、token、用户目录。
- 误报泄漏时：撤销 token、审计访问、通知安全负责人。

---

## 4. 平台差异

### 4.1 Windows

- 路径分隔符 `\`/`/` 混用；统一规范化为 `/`（repoPath）和原生路径（fsPath）。
- 大小写不敏感；比较时 `toLowerCase()`。
- junction/reparse point：`realpath` 解析；拒绝越界。
- ADS：`file.txt:stream`；拒绝。
- UNC/设备路径：`\\server\share`、`\\?\C:\...`；拒绝或显式 allowlist。
- 进程树：`taskkill /PID <pid> /T /F` 或 Job Object。
- 命令行长度限制：避免超长 argv；路径清单分批。
- `.cmd`/`.bat` 不是可执行文件？`spawn` 带 `.cmd` 在 Windows 需要 shell；因此只允许
  `.exe` 绝对路径，禁止 `.cmd`/`.bat` 包装器。

### 4.2 Linux/macOS

- 符号链接、硬链接、挂载点；`realpath` + 沙箱。
- 进程组 kill：`process.kill(-pid, 'SIGKILL')`。
- 大小写敏感；不要统一小写。
- 文件权限/ACL；沙箱（bubblewrap/seatbelt/容器）作为第二道防线。

---

## 5. 准确性检查清单

发布/实现前逐项确认：

- [ ] 所有命令来自注册表，无临场拼接；
- [ ] `shell:false`，argv 数组；
- [ ] 占位符类型/正则/路径校验；
- [ ] cwd 固定 `<ROOT>`，校验 `rev-parse --show-toplevel`；
- [ ] 只解析稳定格式（`-z`/`--json`）；
- [ ] 退出码按命令特例处理；
- [ ] 工具绝对路径 + 版本校验；
- [ ] 环境白名单，危险变量不继承；
- [ ] 路径 realpath/大小写/symlink/UNC/ADS/批量校验；
- [ ] 写命令授权、幂等、读后写；
- [ ] 候选 OID/tree hash 冻结，验证前后一致；
- [ ] 审计 redact，证据不可篡改；
- [ ] 网络 host/endpoint allowlist；
- [ ] 失败 Fail-Closed，不降级；
- [ ] 测试覆盖注入/穿越/解析/超时/限流/认证。
