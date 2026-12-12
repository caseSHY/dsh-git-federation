# 输出解析器契约（Output Parsers）

> Git/GitHub CLI 的输出解析必须**按字节、按稳定格式**进行。
> 本文件定义 `runCli()` 使用的 parser 名称、语法、边界与失败规则。
> 原则：解析失败宁可阻断，不得“尽力猜”。

---

## 0. 通用规则

1. **Buffer 优先**：先收 `Buffer`，再按 parser 需要解码；不要先 `toString()` 再切分。
2. **NUL 分隔**：凡是 `-z` 输出，按 `0x00` 切分；不得按 `\n` 切分。
3. **不裁剪路径**：路径可含空格、制表符、换行、引号、非 ASCII；不得 `trim()`。
4. **不反转义**：`-z` 输出不做 C 风格反转义；非 `-z` 输出才可能有引号/转义。
5. **路径规范化**：解析后同时产出：
   - `repoPath`：仓库相对、`/` 分隔、无 `..`；
   - `fsPath`：`path.resolve(root, repoPath)`，用于文件系统校验。
6. **未知即失败**：未知记录类型、未知状态、缺字段、字段类型不符 → `CLI_PARSE`。
7. **顺序不保证**：`status`/`diff` 记录顺序不保证；解析后按路径排序，便于比较。
8. **重复处理**：同一路径多条记录（如 rename + modify）必须保留并去重规则明确；
   路径白名单校验以“所有出现的路径”为准。
9. **大小写**：Windows 下比较路径大小写不敏感；解析保留原始大小写，比较时规范化。
10. **编码**：Git 路径按字节；UTF-8 无效时，若路径不在 ASCII 白名单内则拒绝（`CLI_PARSE`），
    避免 Unicode 规范化绕过。

---

## 1. 基础 parser

| parser | 输入 | 输出 | 失败 |
|---|---|---|---|
| `text` | 任意文本 | `string`（不 trim） | 超长/含 NUL |
| `text.path` | 单行绝对路径 | `string`（规范绝对路径） | 非绝对/不存在 |
| `oid` | 40/64 位十六进制 | `string` 小写 | 不匹配 |
| `int` | 十进制整数 | `number` | 非整数/负数（按需） |
| `text.enum` | 单行枚举 | `string`（allowlist） | 不在枚举 |
| `exit-only` | 无输出 | `{ ok: boolean }` | 输出非空可忽略 |
| `exit-bool` | 无输出 | `boolean`（0/1） | 其他退出码 |
| `lines` | 换行文本 | `string[]`（保留空行规则） | 含 NUL |
| `json` | JSON | `unknown` | 解析失败 |

---

## 2. `status-v2`

命令：
```text
git ... status --porcelain=v2 -z --branch --untracked-files=all
```

### 2.1 输出结构

记录以 NUL 分隔。记录类型：

```text
# branch.oid <commit> | (initial)
# branch.head <branch> | (detached)
# branch.upstream <upstream>
# branch.ab +<ahead> -<behind>
1 <XY> <sub> <mH> <mI> <mW> <hH> <hI> <path>
2 <XY> <sub> <mH> <mI> <mW> <hH> <hI> <X><score> <path>\0<origPath>
u <XY> <sub> <m1> <m2> <m3> <mW> <h1> <h2> <h3> <path>
? <path>
! <path>
```

说明：
- `1`：普通变更；
- `2`：重命名/复制；`-z` 下 `<path>` 与 `<origPath>` 由 NUL 分隔（注意：整个记录以 NUL
  结束，因此一个 `2` 记录会占用两个 NUL 分隔片段）；
- `u`：未合并冲突；
- `?`：未跟踪；
- `!`：忽略（仅 `--ignored` 时出现；本契约默认不启用）；
- `#`：头部，忽略未知头。

### 2.2 解析算法

```text
tokens = splitNul(stdout)
i = 0
while i < tokens.length:
  t = tokens[i]
  if t == "": i++; continue
  if t.startsWith("# "): parseHeader(t); i++; continue
  kind = t[0]
  if kind == "1": parseOrdinary(t); i++
  else if kind == "2": parseRename(t, tokens[++i]); i++
  else if kind == "u": parseUnmerged(t); i++
  else if kind == "?": parseUntracked(t); i++
  else if kind == "!": parseIgnored(t); i++
  else: fail("unknown status record")
```

`parseOrdinary`：
- 以空格分割前 8 个字段，剩余整体为 path；
- 字段：`1`、`XY`、`sub`、`mH`、`mI`、`mW`、`hH`、`hI`、path；
- path 可含空格；不得用 `split(/\s+/)` 丢字段。

`parseRename`：
- 第一个 token 中，前 8 个字段 + `Xscore` + `path`；
- 第二个 token 是 `origPath`；
- 两者都要校验；白名单对两者都生效（防止“改名绕过”）。

`parseUnmerged`：
- 前 10 个字段 + path；保留 stage OID。

### 2.3 输出模型

```ts
interface StatusV2 {
  branch: { oid: string | null; head: string | null; upstream?: string; ahead?: number; behind?: number };
  entries: Array<{
    kind: 'ordinary' | 'rename' | 'unmerged' | 'untracked' | 'ignored';
    xy: string;
    path: string;          // repoPath
    origPath?: string;     // rename 的源
    sub?: string;
    modeH?: string; modeI?: string; modeW?: string;
    oidH?: string; oidI?: string;
    stages?: Array<{ mode: string; oid: string }>;
  }>;
}
```

### 2.4 边界

- `# branch.oid (initial)`：`oid=null`；
- `# branch.head (detached)`：`head=null`；
- 路径含空格/换行/制表符：保留；
- 路径为 `-` 开头：保留，但在下游 argv 中必须放在 `--` 之后；
- 子模块状态：`sub` 字段保留，不解析内部；
- 冲突记录 `u`：不得当作普通修改；节点验证应阻断或显式处理。

---

## 3. `name-status`

命令：
```text
git ... diff --name-status -z --no-renames --no-ext-diff --no-textconv [--cached] <range>
```

### 3.1 格式

无重命名（`--no-renames`）：
```text
<status>\0<path>\0<status>\0<path>\0...
```
`status` 为 `A/C/D/M/R/T/U/X/B` 之一（按 diff-filter）；`--no-renames` 下不会出现 R/C。

若启用重命名：
```text
R100\0<oldPath>\0<newPath>\0...
```

### 3.2 解析

```text
tokens = splitNul(stdout)
i = 0
while i < tokens.length:
  status = tokens[i++]
  if status startsWith "R" or "C":
    old = tokens[i++]; new = tokens[i++]
    entry = { status, oldPath: old, path: new }
  else:
    path = tokens[i++]
    entry = { status, path }
```

规则：
- `status` 必须在 allowlist；
- 空 token 结束；
- 路径数量不匹配 → `CLI_PARSE`；
- 排序后输出；保留 source/target 两路径供 scope 校验。

### 3.3 模型

```ts
interface NameStatusEntry {
  status: 'A'|'C'|'D'|'M'|'R'|'T'|'U'|'X'|'B';
  path: string;       // 新路径/唯一路径
  oldPath?: string;   // rename/copy 源
}
```

---

## 4. `ls-tree`

命令：
```text
git ... ls-tree -r -z --full-tree <tree>
```

格式：
```text
<mode> SP <type> SP <oid> TAB <path> NUL
```
示例：
```text
100644 blob a1b2...\tmodules/order/src/a.ts\0
040000 tree c3d4...\tmodules/order/src\0
```

解析：
- 按 NUL 切分；
- 每条按第一个 TAB 分成 `meta` 与 `path`；
- `meta` 按空格分成 3 段：mode/type/oid；
- `type` 允许 `blob`/`tree`/`commit`；
- `mode` 保留字符串（前导零）；
- path 保留原始；不 trim；
- 排序后输出。

模型：
```ts
interface TreeEntry { mode: string; type: 'blob'|'tree'|'commit'; oid: string; path: string }
```

---

## 5. `worktree-list`

命令：
```text
git ... worktree list --porcelain -z
```

格式（每个属性一行，NUL 分隔；空 token 结束一条记录）：
```text
worktree <path>
HEAD <oid>
branch <ref>
detached
locked [reason]
prunable [reason]
<blank>
```

解析：
- 按 NUL 切分；
- 遇到空 token 结束当前记录；
- 第一条必须是 `worktree `；
- `HEAD` 必须是 OID；
- `branch` 可选；`detached` 与 `branch` 互斥；
- `locked`/`prunable` 可带原因（含空格，保留剩余文本）；
- path 用 `text.path` 规范化；不要求存在（prunable 可能不存在）。

模型：
```ts
interface WorktreeEntry {
  path: string;
  head?: string;
  branch?: string;
  detached?: boolean;
  locked?: { reason?: string };
  prunable?: { reason?: string };
}
```

---

## 6. `ls-files` / `check-ignore` / `commit-object`

### 6.1 `ls-files -z --stage`

格式：
```text
<mode> SP <oid> SP <stage> TAB <path> NUL
```
解析同 `ls-tree`，`stage` 为 0–3；path 保留。模型：
```ts
interface IndexEntry { mode: string; oid: string; stage: number; path: string }
```

### 6.2 `check-ignore -z --stdin`

输入：NUL 分隔路径；输出：命中的路径（NUL 分隔），未命中无输出。
退出码 0=有命中，1=无命中。
解析：按 NUL 切分，返回 `Set<string>`；空输出且 exit 1 → 空集合。

### 6.3 `commit-object`

命令：
```text
git ... cat-file commit <commit>
```
格式：
```text
tree <oid>
parent <oid>
parent <oid>
author ...
committer ...

<message>
```
解析：
- 头部按行；`tree` 必须 1 个；`parent` 0..n；
- 空行后全部为 message（保留换行）；
- 不解析 author/committer 的时区细节，除非需要；
- message 中解析 Trailers：从末尾连续 `Key: Value` 行提取，遇到非 trailer 行停止；
- 缺 `tree` → `CLI_PARSE`。

模型：
```ts
interface CommitObject {
  tree: string;
  parents: string[];
  message: string;
  trailers: Record<string, string[]>;
}
```

---

## 7. GitHub JSON parser

### 7.1 通用

- 输入必须是 UTF-8 JSON；
- `--json` 输出对象/数组；`--jq` 输出可能是标量/数组；
- 先 `JSON.parse`，再按命令 schema 校验；
- 未知字段允许（向前兼容），但必需字段缺失/类型错误 → `CLI_PARSE`。

### 7.2 `gh.pr.view`

必需字段：
```text
number:number, state:string, headRefOid:string, baseRefName:string,
mergeable:string, mergeStateStatus:string, reviewDecision:string|null,
statusCheckRollup:array, url:string
```
校验：
- `headRefOid` 匹配 OID；
- `state` ∈ {OPEN, CLOSED, MERGED}；
- `mergeable` ∈ {MERGEABLE, CONFLICTING, UNKNOWN}；
- `statusCheckRollup` 元素至少含 `status`/`conclusion`/`state` 之一；按项目策略判定。

### 7.3 `gh.run.list` / `gh.run.view`

- `databaseId` 数字；`status`/`conclusion` 字符串；
- `headSha` 匹配 OID；
- `jobs` 数组，元素字段防御式读取；
- 未知状态 → 阻断或按策略（不得默认成功）。

### 7.4 `gh.auth.status --json hosts`

- 结构包含 `hosts`；每个 host 含账号列表/active 标记/state；
- **不能只看 exit code**（官方文档说明 JSON 模式可能 0 退出）；
- 必须确认目标 host 有 active 且 state 正常；否则 `CLI_AUTH`。
- 具体字段以实际版本为准；解析器必须记录原始 JSON 哈希，字段不匹配即失败。

### 7.5 `gh.api`

- GET 返回 JSON；按 endpoint 注册 schema；
- 分页 `--paginate` 输出多个 JSON 值；使用 `--slurp` 或逐页解析；
- 禁止把任意用户输入作为 endpoint；只允许注册表 allowlist。

---

## 8. 失败与测试向量

### 8.1 失败

| 场景 | 结果 |
|---|---|
| NUL 输出被按行切分 | `CLI_PARSE`（记录数/字段不符） |
| 路径含空格被 `split` 丢字段 | `CLI_PARSE` |
| rename 的第二个路径缺失 | `CLI_PARSE` |
| 未知 status 记录 | `CLI_PARSE` |
| JSON 缺 `headRefOid` | `CLI_PARSE` |
| `gh auth status --json` 0 退出但无 active | `CLI_AUTH` |
| 超长输出被截断 | `CLI_OUTPUT_LIMIT` |
| 无效 UTF-8 路径 | `CLI_PARSE`（除非白名单） |

### 8.2 必测向量

- 普通修改/新增/删除；
- 重命名（源+目标）；
- 路径含空格、制表符、换行、中文、emoji；
- 未跟踪目录/文件；
- 冲突 `u` 记录；
- 子模块 `sub` 字段；
- 初始分支/ detached HEAD；
- `ls-tree` 含 tree/blob/子模块；
- `worktree list` 含 locked/prunable；
- `gh pr view` checks 为空/成功/失败/未知；
- `gh auth status` 未登录/多账号/过期；
- 输出超限/超时/被 kill。

---

## 9. 参考

- `git-status(1)` porcelain v2 格式；
- `git-diff(1)` `--name-status -z`；
- `git-ls-tree(1)` 输出格式；
- `git-worktree(1)` porcelain 输出；
- `gh pr view` / `gh run view` / `gh auth status` JSON Fields。
