/**
 * Synchronous, field-aware state-boundary guard.
 *
 * The GAF tools are the only supported writers of `refs/dsh/**`, `.git`
 * metadata and node worktrees. General-purpose tools may document or search
 * those names, but they may not target them:
 *
 * - `write` / `edit`: inspect ONLY `file_path`; document bodies are data.
 * - `bash`: lex the command into quoted tokens and redirections. Quoted data
 *   for data commands (`printf`, `echo`, ...) is not a file operation; real
 *   raw plumbing, worktree mutation, redirects into protected paths and
 *   `--force`/`--no-verify` are denied.
 *
 * It is a monotonic denial: no later policy can turn it back into permission.
 * This is defense in depth, not a sandbox; a code string handed to an arbitrary
 * interpreter is not fully analyzed.
 *
 * @module @local/dsh-git-federation/src/guard
 */

const ALLOWED_PREFIXES = ['node_', 'facts_', 'gaf_', 'ccr_', 'commons_']

/** Paths that are state, not ordinary files. */
const PATH_PATTERNS = [
  { key: 'refs-dsh', re: /refs\/dsh(?:\/|$)/i, label: 'refs/dsh/**', hint: 'use node_* tools; a document may mention refs/dsh, but a file target inside it is frozen' },
  { key: 'refs-heads', re: /refs\/(?:heads|tags)(?:\/|$)/i, label: 'refs/heads/** or refs/tags/**', hint: 'node state lives under refs/dsh; release through node_release' },
  { key: 'git', re: /(?:^|\/)\.git(?:\/|$)/i, label: '.git/', hint: 'use GAF tools instead of editing Git metadata' },
  { key: 'worktree', re: /(?:^|\/)\.dsh\/worktrees(?:\/|$)/i, label: '.dsh worktrees', hint: 'use node_work_start / node_work_commit to own a worktree' },
  { key: 'verify', re: /(?:^|\/)\.dsh\/verify(?:\/|$)/i, label: '.dsh verify checkouts', hint: 'verification is owned by node_verify' },
]

/** Raw plumbing writes objects/refs directly. Matched lowercase only. */
const RAW_PLUMBING = new Set([
  'update-ref', 'commit-tree', 'mktree', 'symbolic-ref', 'pack-refs',
  'filter-branch', 'fast-import', 'replace', 'gc', 'prune', 'repack',
])

/** Git subcommands that mutate worktrees and therefore bypass the GAF owner. */
const WORKTREE_WRITES = new Set(['add', 'remove', 'prune', 'lock', 'unlock', 'move', 'repair'])

/** Git subcommands that only read state. */
const GIT_READ_ONLY = new Set([
  'status', 'diff', 'log', 'show', 'rev-parse', 'rev-list', 'ls-tree', 'ls-files',
  'cat-file', 'for-each-ref', 'merge-tree', 'describe', 'name-rev', 'shortlog',
  'blame', 'grep', 'count-objects', 'check-ignore', 'archive', 'version', 'help',
])

/** Commands whose quoted arguments are data, not shell operations. */
const DATA_COMMANDS = new Set([
  'printf', 'echo', 'true', 'false', 'sleep', 'seq', 'yes', 'test', '[',
  'grep', 'egrep', 'fgrep', 'rg', 'cat', 'head', 'tail', 'less', 'more',
  'awk', 'cut', 'sort', 'uniq', 'wc', 'diff', 'cmp', 'ls', 'find', 'stat',
  'file', 'readlink', 'realpath', 'jq', 'yq', 'tree',
])

/** Commands that can write a filesystem path passed as an argument. */
const WRITE_COMMANDS = new Set([
  'rm', 'mv', 'cp', 'tee', 'touch', 'mkdir', 'rmdir', 'chmod', 'chown',
  'ln', 'truncate', 'dd', 'install', 'rsync', 'shred', 'unlink',
])

/** Commands that carry a protected path in a data field rather than a target. */
const DATA_OPTIONS = new Set([
  '-m', '--message', '-b', '--body', '-F', '--file', '--notes-file',
  '--author', '--committer', '--date', '--grep', '--format', '--pretty',
  '--template',
])

/** Options that are flags, not data options with a following value. */
const FORCE_FLAGS = new Set(['--force', '--force-with-lease', '--no-verify'])

/** Process-local counters exposed by gaf_status. */
export function createGuardStats() {
  return { denials: 0, byTool: {}, byPattern: {}, last: null }
}

/**
 * Build the guard for one preset.
 * @param {ReturnType<typeof createGuardStats>} [stats]
 * @returns {(execution: { name: string; arguments: unknown }) => undefined | { reason: string; info: Record<string, unknown> }}
 */
export function createGuard(stats) {
  return (execution) => {
    const name = execution?.name
    if (typeof name !== 'string' || ALLOWED_PREFIXES.some(prefix => name.startsWith(prefix))) {
      return undefined
    }
    const matches = []
    if (name === 'write' || name === 'edit') {
      const path = argument(execution.arguments, 'file_path')
      if (typeof path === 'string' && path !== '') {
        matches.push(...matchPath(path, 'file_path', 0))
      }
    } else if (name === 'bash') {
      const command = argument(execution.arguments, 'command')
      if (typeof command === 'string') matches.push(...scanBash(command))
    } else {
      // Field-aware: other tools cannot target refs/.git/worktrees through a
      // generic write path. Do not scan their prose or data arguments.
      return undefined
    }
    if (matches.length === 0) return undefined
    const first = matches[0]
    const extra = matches.length > 1 ? ` (+${matches.length - 1} more match${matches.length > 2 ? 'es' : ''})` : ''
    const reason = `GAF guard: ${name} blocked ${first.field} on ${first.pattern} (matched ${JSON.stringify(first.matchedText)})${extra}; ${first.hint}`
    if (stats !== undefined) {
      stats.denials += 1
      stats.byTool[name] = (stats.byTool[name] ?? 0) + 1
      for (const match of matches) stats.byPattern[match.pattern] = (stats.byPattern[match.pattern] ?? 0) + 1
      stats.last = { tool: name, field: first.field, pattern: first.pattern, matchedText: first.matchedText, at: new Date().toISOString() }
    }
    return {
      reason,
      info: {
        name: 'GAF_SCOPE_DENIED',
        code: 'SCOPE_DENIED',
        reason,
        field: first.field,
        pattern: first.pattern,
        matchedText: first.matchedText,
        offset: first.offset,
        hint: first.hint,
        matches,
      },
    }
  }
}

/**
 * @param {unknown} args
 * @param {string} key
 * @returns {unknown}
 */
function argument(args, key) {
  return args !== null && typeof args === 'object' && !Array.isArray(args) ? args[key] : undefined
}

/**
 * Match a filesystem target or a redirect target.
 * @param {string} value
 * @param {string} field
 * @param {number} [offset]
 */
function matchPath(value, field, offset = 0) {
  const normalized = value.replaceAll('\\', '/')
  const matches = []
  for (const pattern of PATH_PATTERNS) {
    const match = pattern.re.exec(normalized)
    if (match === null) continue
    matches.push({
      field,
      pattern: pattern.label,
      key: pattern.key,
      matchedText: match[0],
      offset: offset + match.index,
      hint: pattern.hint,
    })
  }
  return matches
}

/**
 * Lex one shell command into pipeline/list segments of tokens.
 * This is intentionally conservative: it understands quotes, backslash
 * escapes, comments, `;`, `|`, `&`, and output redirections. It does not
 * evaluate variables or command substitutions.
 * @param {string} command
 * @returns {Array<Array<{ text: string; quoted: boolean; redirect: null | 'out' }>>}
 */
export function lexShell(command) {
  const segments = []
  let tokens = []
  let token = ''
  let quoted = false
  let quote = null
  let escaped = false
  let pendingRedirect = null

  const pushToken = () => {
    if (token === '' && !quoted) return
    tokens.push({ text: token, quoted, redirect: pendingRedirect })
    token = ''
    quoted = false
    pendingRedirect = null
  }
  const pushSegment = () => {
    pushToken()
    if (tokens.length > 0) segments.push(tokens)
    tokens = []
  }

  for (let index = 0; index < command.length; index++) {
    const char = command[index]
    if (quote !== null) {
      if (escaped) {
        token += char
        escaped = false
        continue
      }
      if (char === '\\' && quote === '"') {
        escaped = true
        continue
      }
      if (char === quote) {
        quote = null
        continue
      }
      token += char
      quoted = true
      continue
    }
    if (escaped) {
      token += char
      quoted = true
      escaped = false
      continue
    }
    if (char === '\\') {
      escaped = true
      continue
    }
    if (char === "'" || char === '"') {
      quote = char
      quoted = true
      continue
    }
    if (char === '#' && token === '') {
      while (index < command.length && command[index] !== '\n') index++
      continue
    }
    if (char === '&' && command[index + 1] === '>') {
      pushToken()
      pendingRedirect = 'out'
      index++
      continue
    }
    if (char === '\n' || char === ';' || char === '|' || char === '&') {
      pushSegment()
      if ((char === '|' && command[index + 1] === '|') || (char === '&' && command[index + 1] === '&')) index++
      continue
    }
    if (char === '>') {
      pushToken()
      let operator = '>'
      if (command[index + 1] === '>') { operator += '>'; index++ }
      if (command[index + 1] === '|') { operator += '|'; index++ }
      pendingRedirect = 'out'
      continue
    }
    if (char === '<') {
      pushToken()
      if (command[index + 1] === '<') index++
      // Input redirects never write the target; continue without marking it.
      continue
    }
    if (/\s/.test(char)) {
      pushToken()
      continue
    }
    token += char
  }
  pushSegment()
  return segments
}

/**
 * Inspect a bash command.
 * @param {string} command
 * @returns {Array<Record<string, unknown>>}
 */
function scanBash(command) {
  const segments = lexShell(command)
  const matches = []
  for (let s = 0; s < segments.length; s++) {
    const tokens = segments[s]
    // Every output redirect target is a real write target.
    for (const token of tokens) {
      if (token.redirect === 'out' && token.text !== '') {
        matches.push(...matchPath(token.text, 'command redirect', command.indexOf(token.text)))
      }
    }
    const { commandName, args } = effectiveCommand(tokens)
    if (commandName === '') continue
    const dataCommand = DATA_COMMANDS.has(commandName)
    if (!dataCommand) {
      for (let index = 0; index < args.length; index++) {
        const token = args[index]
        if (!token.quoted && DATA_OPTIONS.has(token.text)) { index++; continue }
        if (!token.quoted && FORCE_FLAGS.has(token.text)) matches.push(forceMatch(token, command))
      }
    }
    if (dataCommand) {
      // `find` is read-only unless it deletes or executes a command.
      if (commandName === 'find' && args.some(token => ['-delete', '-exec', '-execdir', '-ok', '-okdir'].includes(token.text))) {
        for (const token of args) matches.push(...matchPath(token.text, 'command argument', command.indexOf(token.text)))
      }
      continue
    }

    if (commandName === 'git') {
      const parsed = gitSubcommand(args)
      if (parsed.subcommand === '') continue
      const subcommand = parsed.subcommand
      const rest = parsed.rest
      if (RAW_PLUMBING.has(subcommand) || (subcommand === 'hash-object' && rest.some(token => token.text === '-w'))) {
        matches.push(rawMatch(subcommand, command))
        continue
      }
      if (subcommand === 'worktree') {
        const mode = firstNonOption(rest)
        if (WORKTREE_WRITES.has(mode)) matches.push(rawMatch(`worktree ${mode}`, command))
        continue
      }
      if (subcommand === 'notes' || subcommand === 'reflog') {
        // Listing forms are read-only; anything else is a write.
        const mode = firstNonOption(rest)
        if (mode === '' || mode === 'list' || mode === 'show') continue
        matches.push(rawMatch(`${subcommand} ${mode}`, command))
        continue
      }
      if (GIT_READ_ONLY.has(subcommand)) {
        matches.push(...scanOutputOptions(rest, command))
        continue
      }
      // Unknown/write Git subcommand: quoted strings are usually commit
      // messages; only unquoted path-like tokens are treated as targets.
      for (let index = 0; index < rest.length; index++) {
        const token = rest[index]
        if (!token.quoted && DATA_OPTIONS.has(token.text)) { index++; continue }
        if (!token.quoted) matches.push(...matchPath(token.text, 'command argument', command.indexOf(token.text)))
      }
      continue
    }

    if (WRITE_COMMANDS.has(commandName)) {
      for (const token of args) matches.push(...matchPath(token.text, 'command argument', command.indexOf(token.text)))
      continue
    }

    if ((commandName === 'sed' && args.some(token => token.text === '-i' || token.text === '--in-place'))
      || (commandName === 'perl' && args.some(token => token.text === '-i' || token.text.startsWith('-i')))) {
      for (const token of args) matches.push(...matchPath(token.text, 'command argument', command.indexOf(token.text)))
      continue
    }

    if (commandName === 'bash' || commandName === 'sh' || commandName === 'zsh' || commandName === 'dash') {
      const codeIndex = args.findIndex(token => token.text === '-c')
      if (codeIndex !== -1 && args[codeIndex + 1] !== undefined) {
        matches.push(...scanBash(args[codeIndex + 1].text))
        continue
      }
      // A shell reading a pipe from a data producer would execute that data.
      const previous = segments[s - 1]
      if (previous !== undefined) {
        const data = previous.map(token => token.text).join(' ')
        // A shell reading a pipe executes that data: inspect it as code, not
        // as an exempt data argument.
        matches.push(...scanCode(data, command))
      }
      continue
    }

    if (commandName === 'eval') {
      matches.push(...scanBash(args.map(token => token.text).join(' ')))
      continue
    }

    if (commandName === 'python' || commandName === 'python3' || commandName === 'node' || commandName === 'ruby' || commandName === 'perl' || commandName === 'php') {
      const codeIndex = args.findIndex(token => token.text === '-c' || token.text === '-e')
      if (codeIndex !== -1 && args[codeIndex + 1] !== undefined) {
        matches.push(...scanCode(args[codeIndex + 1].text, command))
      }
      continue
    }

    // Unknown command: only unquoted tokens can be target-like; quoted data is
    // left alone to avoid the original false positives.
    for (const token of args) {
      if (!token.quoted) matches.push(...matchPath(token.text, 'command argument', command.indexOf(token.text)))
    }
  }
  return matches
}

/**
 * A code string (python -c / node -e) is allowed to mention protected paths
 * for analysis, but raw plumbing and obvious protected-path writes are denied.
 * @param {string} code
 * @param {string} command
 */
function scanCode(code, command) {
  const matches = []
  for (const keyword of RAW_PLUMBING) {
    const match = new RegExp(`\\b${escapeRegExp(keyword)}\\b`).exec(code)
    if (match !== null) matches.push(rawMatch(keyword, command))
  }
  if (/(?:refs\/dsh|\.dsh\/worktrees|\.dsh\/verify|\.git\/)/i.test(code)
    && /(?:open\s*\([^)]*['"][wa]|writeFile|writeFileSync|write_text|write_text_file|os\.system|subprocess\.|execSync|spawnSync)/i.test(code)) {
    matches.push(...matchPath(code, 'code string', command.indexOf(code)))
  }
  return matches
}

/**
 * Strip assignments and common wrappers to find the actual command.
 * @param {Array<{ text: string; quoted: boolean; redirect: null | 'out' }>} tokens
 */
function effectiveCommand(tokens) {
  const words = tokens.filter(token => token.redirect === null && token.text !== '')
  let index = 0
  while (index < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[index].text)) index++
  while (index < words.length && ['sudo', 'command', 'env', 'nohup', 'time'].includes(words[index].text)) {
    index++
    // Skip common wrapper options and their value.
    while (index < words.length && words[index].text.startsWith('-')) {
      const option = words[index].text
      index++
      if (['-u', '-g', '-p', '-C', '--user', '--group', '--chdir'].includes(option)) index++
    }
    while (index < words.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(words[index].text)) index++
  }
  const commandName = words[index]?.text ?? ''
  return { commandName, args: words.slice(index + 1) }
}

/**
 * Find Git's subcommand after global options such as `-C <dir>`.
 * @param {Array<{ text: string }>} tokens
 * @returns {{ subcommand: string; rest: Array<{ text: string }> }}
 */
function gitSubcommand(tokens) {
  let index = 0
  while (index < tokens.length) {
    const token = tokens[index]
    if (!token.text.startsWith('-')) return { subcommand: token.text, rest: tokens.slice(index + 1) }
    if (['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env', '--super-prefix'].includes(token.text)) index += 2
    else index += 1
  }
  return { subcommand: '', rest: [] }
}

/**
 * Read-only Git subcommands can still write a file through --output/-o.
 * @param {Array<{ text: string }>} tokens
 * @param {string} command
 * @returns {Array<Record<string, unknown>>}
 */
function scanOutputOptions(tokens, command) {
  const matches = []
  for (let index = 0; index < tokens.length; index++) {
    const text = tokens[index].text
    if ((text === '--output' || text === '-o') && tokens[index + 1] !== undefined) {
      matches.push(...matchPath(tokens[index + 1].text, 'command output', command.indexOf(tokens[index + 1].text)))
    } else if (text.startsWith('--output=')) {
      matches.push(...matchPath(text.slice('--output='.length), 'command output', command.indexOf(text)))
    }
  }
  return matches
}

/**
 * @param {Array<{ text: string }>} tokens
 * @returns {string}
 */
function firstNonOption(tokens) {
  return tokens.find(token => !token.text.startsWith('-') && token.text !== '')?.text ?? ''
}

/**
 * @param {{ text: string }} token
 * @param {string} command
 */
function forceMatch(token, command) {
  return { field: 'command', pattern: token.text, key: token.text, matchedText: token.text, offset: command.indexOf(token.text), hint: 'remove the force/bypass flag; use GAF tooling and its gates' }
}

/**
 * @param {string} text
 * @param {string} command
 */
function rawMatch(text, command) {
  return { field: 'command', pattern: 'raw Git plumbing', key: 'raw-plumbing', matchedText: text, offset: command.indexOf(text), hint: 'use node_* / evidence tools instead of raw Git plumbing' }
}

/**
 * @param {string} text
 * @returns {string}
 */
function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
