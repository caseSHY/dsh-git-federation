# CLI Runner 契约（runCli）

> 所有 Git/GitHub CLI 调用必须经过 `runCli()`。Hook、门禁、验证器**不得**直接 `spawn`、
> 不得使用 shell、不得自行拼接命令字符串。本文件定义 `runCli()` 的类型、校验、执行、
> 超时、解析、审计与测试要求。

---

## 0. 目标

1. **不可注入**：argv 数组 + 占位符白名单 + 禁止 shell。
2. **不可越界**：cwd/路径/命令/角色/门禁全部校验。
3. **可解析**：只接受注册表中的稳定输出格式；解析失败即失败。
4. **可复现**：环境、版本、超时、输出上限固定。
5. **可审计**：每次调用留下结构化记录，敏感信息 redact。
6. **可测试**：解析器/策略/超时/失败均可用 fixture 测试。

---

## 1. 类型定义（TypeScript 语义）

```ts
type CliTool = 'git' | 'gh';
type CliMode = 'read' | 'write';
type GateId = 'G0' | 'G1' | 'G2' | 'G3' | 'G4' | 'G5' | 'G6' | 'G7';

interface CommandSpec {
  id: string;                       // 例如 git.status.v2
  tool: CliTool;
  argv: string[];                   // 固定 argv 模板，含 {placeholder}
  mode: CliMode;
  gates: GateId[];                  // 允许在哪些门禁调用
  timeoutMs: number;
  maxStdoutBytes: number;
  maxStderrBytes: number;
  parser: string;                   // parser registry key
  exit: {
    ok: number[];                   // 通常 [0]
    expectedNonZero?: Record<number, string>; // 例如 1 => "not-ancestor"
  };
  stdin?: 'none' | 'bytes' | 'json'; // 是否需要 stdin
  env?: Record<string, string>;      // 仅允许白名单键
  approval?: 'none' | 'task' | 'a1' | 'v4';
  retry?: { max: number; on: string[]; backoffMs: number };
  cache?: 'none' | 'turn' | 'command';
  redact?: string[];                 // 额外 redact 的 argv 索引/键
}

interface RunContext {
  root: string;                      // 规范绝对路径
  role: 'A1' | 'M2' | 'C2' | 'I3' | 'V4' | 'P0';
  gate: GateId;
  taskId: string;
  crId?: string;
  actor: string;
  allowWrite: boolean;               // 由授权/CR/Grant 决定
  scope?: {
    read: string[];
    write: string[];
    readonly: string[];
    denied: string[];
  };
  signal?: AbortSignal;
}

interface CliResult<T = unknown> {
  commandId: string;
  exitCode: number;
  parsed: T;
  stdout: Buffer;
  stderr: Buffer;
  durationMs: number;
  truncated: boolean;
  auditId: string;
}

type CliErrorCode =
  | 'CLI_NOT_FOUND'
  | 'CLI_VERSION'
  | 'CLI_TIMEOUT'
  | 'CLI_EXIT'
  | 'CLI_PARSE'
  | 'CLI_OUTPUT_LIMIT'
  | 'CLI_AUTH'
  | 'CLI_NETWORK'
  | 'CLI_PERMISSION'
  | 'CLI_POLICY';
```

---

## 2. 调用生命周期

### 2.1 校验顺序（任一失败即拒绝）

1. **命令存在**：`spec.id` 在注册表；`tool` 在允许列表；`parser` 已注册。
2. **角色/门禁**：`ctx.gate ∈ spec.gates`；角色允许该命令 ID；写命令需 `ctx.allowWrite`。
3. **授权**：`spec.approval` 与 `ctx.crId`/任务/角色匹配；写命令必须有授权证据。
4. **参数**：占位符全部替换；每个值通过类型/正则/路径校验；禁止换行/NUL/前导 `-`（除固定 flags）。
5. **cwd**：规范绝对路径；必须在 `ctx.root` 或允许的临时根内。
6. **路径 scope**：对命令涉及的每个 path（含 argv 中的路径/`--` 后参数）做读/写/只读/denied 校验。
7. **工具版本**：`git --version`/`gh --version` 满足基线；缓存结果。
8. **环境**：只使用允许键；不继承 `GIT_DIR`/`GIT_WORK_TREE`/`GH_TOKEN` 等危险变量（除非显式）。
9. **输入**：`stdin` 大小/编码校验；JSON 需可解析。
10. **执行**。

### 2.2 占位符替换

- 占位符是**单个 argv 元素**，不得把多个占位符拼成一个字符串。
- 唯一例外：单个 OID 占位符 + 固定后缀 `^{commit}` / `^{tree}`；后缀必须来自注册表，
  用户不可控制；替换后按 `^(oid)\^\{commit\}$` 或 `^(oid)\^\{tree\}$` 校验。
- 替换后再次校验：长度上限、字符集、是否以 `-` 开头（用户值）、是否含 NUL/CR/LF。
- 路径占位符：先 `realpath`（目标不存在时解析最近存在父目录），再做前缀校验。
- `{paths...}` 展开为多个 argv，每个独立校验；数量上限。
- 未解析占位符、未知占位符 → `CLI_POLICY`。

### 2.3 工具路径

- 从配置读取 `gitPath`/`ghPath` 绝对路径；首次调用校验存在/可执行/版本。
- 禁止依赖 `PATH` 搜索（Windows 下尤其容易被同名程序劫持）。
- 版本不满足基线 → `CLI_VERSION`，阻断。
- 工具升级必须走受控变更，不在 Hook 中自动更新。

### 2.4 执行

```ts
const child = spawn(toolPath, spec.argv.map(resolve), {
  cwd: ctx.root,
  env: buildEnv(spec, ctx),
  shell: false,
  windowsHide: true,
  stdio: ['pipe', 'pipe', 'pipe'],
});
```

- `shell: false` 是硬性要求。
- stdin：按 `spec.stdin` 写入；写完后 `end()`；超出上限/报错即 kill。
- stdout/stderr：流式累计；超过上限 kill 并标记 `truncated`；依赖完整输出的命令直接失败。
- 超时：`setTimeout` → kill 进程树；返回 `CLI_TIMEOUT`。
- `AbortSignal`：外部取消同样 kill 进程树。
- Windows：使用 Job Object 或 `taskkill /PID <pid> /T /F`；Unix：`process.kill(-pid, 'SIGKILL')`（进程组）。
- 退出后等待 `close`，确保流关闭；不接受 `exit` 先于输出完成。

### 2.5 解析

- `parser` 是纯函数 `(stdout: Buffer, stderr: Buffer, exitCode: number) => T`。
- 解析器必须先检查 exit code 语义，再解析输出。
- 解析失败 → `CLI_PARSE`；不得返回部分结果。
- 解析结果必须通过 schema/形状校验（字段类型/枚举/长度）。
- 输出中的路径统一规范化为仓库相对路径（`/` 分隔），再做 scope 校验。

### 2.6 退出码

```ts
if (spec.exit.ok.includes(code)) return parsed;
if (spec.exit.expectedNonZero?.[code]) return { kind: spec.exit.expectedNonZero[code], parsed };
throw new CliExitError(code, stderr);
```

- 只有注册表声明的 expectedNonZero 才可接受。
- 写命令失败不自动重试。
- 读命令遇到网络错误可按 `retry` 重试；认证/权限/解析错误不重试。

---

## 3. 错误模型

```ts
class CliError extends Error {
  code: CliErrorCode;
  commandId: string;
  exitCode?: number;
  stderrDigest?: string;
  retryable: boolean;
  auditId: string;
}
```

| code | 含义 | 可重试 | 处理 |
|---|---|---|---|
| `CLI_NOT_FOUND` | 工具不存在 | 否 | 阻断；配置绝对路径 |
| `CLI_VERSION` | 版本过低 | 否 | 阻断；升级 |
| `CLI_TIMEOUT` | 超时 | 读：一次；写：否 | 杀进程树；记录 |
| `CLI_EXIT` | 非预期退出码 | 否 | 阻断；附 stderr 摘要 |
| `CLI_PARSE` | 输出格式错误 | 否 | 阻断；不得继续 |
| `CLI_OUTPUT_LIMIT` | 输出超限 | 否 | 阻断；需要分页/过滤 |
| `CLI_AUTH` | gh 认证失败 | 否 | 阻断；不切换账号 |
| `CLI_NETWORK` | 网络/5xx/限流 | 读：最多 2 次 | 退避；写先查状态 |
| `CLI_PERMISSION` | 沙箱/ACL 拒绝 | 否 | 阻断；不绕过 |
| `CLI_POLICY` | 命令/路径/授权不允许 | 否 | 阻断；记录违规 |

---

## 4. 环境构造

```ts
function buildEnv(spec: CommandSpec, ctx: RunContext): NodeJS.ProcessEnv {
  const base = {
    PATH: trustedPath,          // 仅系统目录 + 工具目录
    HOME: ctx.root,             // 避免用户全局配置
    TMPDIR: ctx.tempDir,
    LC_ALL: 'C',
    TZ: 'UTC',
    NO_COLOR: '1',
    ...spec.env,                // 仅允许白名单键
  };
  if (spec.tool === 'git') {
    Object.assign(base, {
      GIT_TERMINAL_PROMPT: '0',
      GIT_ASKPASS: 'echo',
      GIT_OPTIONAL_LOCKS: '0',
      GIT_PAGER: 'cat',
      PAGER: 'cat',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: controlledEmptyConfig,
    });
  }
  if (spec.tool === 'gh') {
    Object.assign(base, {
      GH_PROMPT_DISABLED: '1',
      GH_NO_UPDATE_NOTIFIER: '1',
      GH_HOST: ctx.host ?? 'github.com',
      // GH_TOKEN 由密钥注入，不在此处打印
    });
  }
  return base;
}
```

规则：
- 不继承 `GIT_DIR`、`GIT_WORK_TREE`、`GIT_INDEX_FILE`、`GIT_OBJECT_DIRECTORY`、
  `GIT_ALTERNATE_OBJECT_DIRECTORIES`、`GIT_CONFIG_*`、`GH_TOKEN`（除非显式注入并 redact）。
- `HOME` 指向受控目录，防止读用户 `.gitconfig`；需要作者身份时用 `-c user.*` 显式传入。
- `PATH` 最小化；工具用绝对路径。
- 环境变量值不得包含密钥；`GH_TOKEN` 例外但只经子进程环境传递，绝不 argv/日志。

---

## 5. 缓存

- `cache: 'turn'`：同一 turn 内复用只读结果；key 包含命令 ID + 参数 + 仓库 HEAD/状态摘要。
- 写操作后使相关缓存失效（status/diff/head/worktree）。
- 不缓存认证状态超过短 TTL（如 60s）；不缓存写操作。
- 缓存只缓存解析后的结构，不缓存原始敏感输出。

---

## 6. 审计

```ts
interface CliAudit {
  id: string;
  commandId: string;
  tool: 'git' | 'gh';
  toolVersion: string;
  argvRedacted: string[];
  cwd: string;
  mode: CliMode;
  gate: GateId;
  actor: string;
  taskId: string;
  crId?: string;
  exitCode: number;
  durationMs: number;
  stdoutDigest: string;
  stderrDigest: string;
  truncated: boolean;
  parseOk: boolean;
  at: string;
}
```

- `argvRedacted` 对 `--body`、`--notes`、`--title`、token、路径中的用户名做 redact；
- 原始 stdout/stderr 只在受控证据目录保留，按保留策略清理；
- 审计写入 `governance/evidence/cli/<date>/<auditId>.json`；
- 失败也写审计（不含敏感信息）。

---

## 7. 参考伪代码

```ts
async function runCli<T>(specId: string, params: Record<string, unknown>, ctx: RunContext): Promise<CliResult<T>> {
  const spec = registry.get(specId);
  assertSpec(spec);
  assertRoleGate(spec, ctx);
  assertApproval(spec, ctx);

  const argv = resolveArgv(spec, params);     // 单元素替换 + 校验
  const cwd = assertCwd(ctx.root, params);
  const paths = extractPaths(spec, argv, params);
  assertScope(paths, ctx.scope, spec.mode);
  assertToolVersion(spec.tool);

  const auditId = newAuditId();
  const started = now();
  const child = spawn(spec.toolPath, argv, { cwd, env: buildEnv(spec, ctx), shell: false, windowsHide: true });

  const out = collect(child, spec.maxStdoutBytes, spec.maxStderrBytes);
  const timer = setTimeout(() => killTree(child), spec.timeoutMs);
  const code = await waitClose(child);
  clearTimeout(timer);

  if (out.truncated && spec.requiresCompleteOutput) throw new CliError('CLI_OUTPUT_LIMIT', ...);
  const parsed = parse(spec.parser, out, code);
  audit(spec, argv, ctx, code, parsed, started);
  return { commandId: spec.id, exitCode: code, parsed, ... };
}
```

---

## 8. 测试要求

- 每个 parser 有 fixture：正常/空/特殊路径/重命名/超大/损坏。
- 每个 policy 有反例：错误角色、错误门禁、未授权写、路径越界、命令注入、cwd 越界。
- 每个命令有 fake executable：固定 stdout/stderr/exit code/超时。
- 不依赖真实网络/真实 GitHub；gh 写命令用 mock server 或 dry-run 设计。
- Windows/Unix 路径、大小写、空格、换行、Unicode 至少各一组。
- 进程树 kill、输出上限、超时、AbortSignal 必须有测试。
- 审计 redaction 测试：token/body 不出现在日志。

---

## 9. 与 Hook 的关系

- Hook 只调用 `runCli(commandId, params, ctx)`，不直接拼命令。
- `agent/created` 只调用只读命令（scope/status/worktree）；
- `tools/pre-execute` 只调用只读命令（路径/对象/祖先）；
- `turn/end` 只调用只读命令（status/diff）；
- `G6` 可调用 `worktree add/remove`（受控临时目录）；
- `G7` 可调用 tag/push/PR/release 写命令（A1 授权）；
- Hook 不得调用注册表外的命令；不得把用户输入拼进 `commandId`。
