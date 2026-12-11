/**
 * Client half of the GAF bundle: one read-only Settings → Plugins tab.
 *
 * The page fetches the Host row's authenticated `GET /gaf/status?root=...`
 * route. It never reads `document.body`, other plugins' DOM, or session
 * internals, and it never writes.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-git-federation',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const TOKEN = {
      text: 'var(--dsw-alias-label-primary, currentColor)',
      muted: 'var(--dsw-alias-label-secondary, currentColor)',
      bg: 'var(--dsw-alias-bg-layer-2, transparent)',
      border: 'var(--dsw-alias-border-l1, rgba(127,127,127,.32))',
      borderStrong: 'var(--dsw-alias-border-l2, rgba(127,127,127,.5))',
      error: 'var(--dsw-alias-state-error-primary, #d1242f)',
      brand: 'var(--dsw-alias-brand-primary, #2f81f7)',
      idle: 'var(--dsw-alias-state-idle-primary, rgba(127,127,127,.9))',
      warn: 'var(--dsw-alias-state-warn-primary, #bf8700)',
      success: 'var(--dsw-alias-state-success-primary, #1a7f37)',
    }
    const RADIUS = 'var(--dsw-radius-md, 6px)'
    const PHASE_COLOR = {
      specified: TOKEN.brand,
      working: TOKEN.warn,
      verified: TOKEN.success,
      released: TOKEN.brand,
      superseded: TOKEN.idle,
    }
    const STORAGE_KEY = 'gaf.dashboard.root'
    const REQUEST_TIMEOUT_MS = 15_000

    const EN = {
      tab: 'GAF',
      title: 'Git-native Agent Federation',
      intro: 'Read-only view of refs/dsh/**. Nodes are contracts, generations and evidence in Git; this panel never writes.',
      repo: 'Repository path',
      hint: 'Absolute path to a Git repository containing refs/dsh/**.',
      load: 'Load status',
      refresh: 'Refresh',
      reading: 'Reading…',
      loaded: 'Loaded',
      showing: 'Showing',
      of: 'of',
      nodesWord: 'node(s).',
      emptyTitle: 'No repository loaded',
      emptyBody: 'Enter the absolute path of a GAF repository above, then load its refs. This view is read-only.',
      noRoot: 'Enter an absolute repository path first.',
      timeout: 'The status request timed out. The last snapshot is kept.',
      unexpected: 'The GAF status route is unavailable or returned a non-JSON response.',
      errorLabel: 'GAF status error',
      counts: { nodes: 'nodes', specs: 'specs', work: 'work', evidence: 'evidence', ccr: 'ccr', ccrsOpen: 'open CCR', commons: 'commons' },
      table: { node: 'node', gen: 'gen', phase: 'phase', status: 'status', gates: 'gates', updated: 'updated', caption: 'GAF nodes' },
      ccr: { title: 'CCR inbox', empty: 'No CCRs recorded.', open: 'open', decided: 'decided', by: 'by', severity: 'severity' },
      noNodes: 'No refs/dsh/nodes/* refs yet. Create a node with the GAF Lead or Node preset.',
      rootLine: 'root',
      generated: 'generated',
    }
    const ZH = {
      tab: 'GAF',
      title: 'Git 原生智能体联邦',
      intro: '只读查看 refs/dsh/**。节点是 Git 中的契约、generation 与证据；本面板不写入。',
      repo: '仓库路径',
      hint: '包含 refs/dsh/** 的 Git 仓库绝对路径。',
      load: '加载状态',
      refresh: '刷新',
      reading: '读取中…',
      loaded: '已加载',
      showing: '显示',
      of: '/',
      nodesWord: '个节点。',
      emptyTitle: '尚未加载仓库',
      emptyBody: '在上方输入 GAF 仓库的绝对路径，然后加载 refs。本视图只读。',
      noRoot: '请先输入仓库绝对路径。',
      timeout: '状态请求超时，保留上次快照。',
      unexpected: 'GAF 状态路由不可用，或返回了非 JSON 响应。',
      errorLabel: 'GAF 状态错误',
      counts: { nodes: '节点', specs: '规格', work: '工作', evidence: '证据', ccr: '变更请求', ccrsOpen: '待审 CCR', commons: '公地' },
      table: { node: '节点', gen: '代', phase: '阶段', status: '状态', gates: '门禁', updated: '更新', caption: 'GAF 节点' },
      ccr: { title: 'CCR 收件箱', empty: '还没有 CCR。', open: '待审', decided: '已决', by: '提出', severity: '严重度' },
      noNodes: '还没有 refs/dsh/nodes/*。用 GAF Lead 或 GAF Node 预设创建节点。',
      rootLine: '根',
      generated: '生成于',
    }

    function flatten(dict) {
      const out = {}
      for (const [key, value] of Object.entries(dict)) {
        if (typeof value === 'string') out[key] = value
        else for (const [inner, text] of Object.entries(value)) out[`${key}.${inner}`] = text
      }
      return out
    }
    const EN_DICT = flatten(EN)
    const ZH_DICT = flatten(ZH)

    function readStoredRoot() {
      try { return window.localStorage.getItem(STORAGE_KEY) ?? '' } catch { return '' }
    }

    function storeRoot(value) {
      try { window.localStorage.setItem(STORAGE_KEY, value) } catch { /* storage may be blocked */ }
    }

    function niceDate(value) {
      if (typeof value !== 'string' || value === '') return '—'
      const date = new Date(value)
      return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString()
    }

    function number(value) {
      return Number.isFinite(value) ? value : 0
    }

    function normalizeStatus(body) {
      const counts = body?.counts ?? {}
      return {
        root: typeof body?.root === 'string' ? body.root : '',
        generatedAt: typeof body?.generatedAt === 'string' ? body.generatedAt : '',
        truncated: body?.truncated === true,
        nodes: Array.isArray(body?.nodes) ? body.nodes.filter(node => node !== null && typeof node === 'object' && typeof node.id === 'string') : [],
        ccrs: Array.isArray(body?.ccrs) ? body.ccrs.filter(ccr => ccr !== null && typeof ccr === 'object' && typeof ccr.node === 'string') : [],
        counts: {
          nodes: number(counts.nodes), specs: number(counts.specs), works: number(counts.works),
          evidence: number(counts.evidence), ccrs: number(counts.ccrs), ccrsOpen: number(counts.ccrsOpen), commons: number(counts.commons),
        },
      }
    }

    function Count(props) {
      return h('span', {
        style: {
          display: 'inline-flex', alignItems: 'baseline', gap: 6,
          padding: '3px 9px', borderRadius: 999, background: TOKEN.bg,
          color: TOKEN.muted, fontSize: 12,
        },
      }, h('b', { style: { color: TOKEN.text, fontWeight: 600 } }, String(props.value)), props.label)
    }

    function Phase(props) {
      const color = PHASE_COLOR[props.phase] ?? TOKEN.muted
      return h('span', {
        style: {
          display: 'inline-block', padding: '1px 7px', borderRadius: 999,
          color, border: `1px solid ${color}`, fontSize: 11, whiteSpace: 'nowrap',
        },
      }, String(props.phase))
    }

    function GafDashboard(props) {
      const t = props.t
      const [root, setRoot] = React.useState(readStoredRoot)
      const [state, setState] = React.useState({ status: 'idle', data: null, error: '' })
      const requestRef = React.useRef(null)

      const load = React.useCallback(async (value) => {
        const target = value.trim()
        if (target === '') {
          setState(previous => ({ ...previous, status: 'idle', error: t('noRoot') }))
          return
        }
        requestRef.current?.abort()
        const controller = new AbortController()
        requestRef.current = controller
        const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
        setState(previous => ({ ...previous, status: 'loading', error: '' }))
        try {
          const response = await fetch(`/gaf/status?root=${encodeURIComponent(target)}`, {
            headers: { accept: 'application/json' },
            signal: controller.signal,
          })
          const type = response.headers.get('content-type') ?? ''
          if (!type.toLowerCase().includes('application/json')) throw new Error(t('unexpected'))
          const body = await response.json().catch(() => null)
          if (!response.ok || body?.ok !== true) {
            const code = body?.error?.code ? ` (${body.error.code})` : ''
            throw new Error(`${body?.error?.message ?? `HTTP ${response.status}`}${code}`)
          }
          if (requestRef.current !== controller) return
          storeRoot(target)
          setState({ status: 'ready', data: normalizeStatus(body), error: '' })
        } catch (error) {
          if (requestRef.current !== controller) return
          if (error?.name === 'AbortError') {
            setState(previous => ({ ...previous, status: previous.data === null ? 'idle' : 'ready', error: t('timeout') }))
            return
          }
          setState(previous => ({
            ...previous,
            status: 'error',
            error: error instanceof Error ? error.message : String(error),
          }))
        } finally {
          clearTimeout(timer)
          if (requestRef.current === controller) requestRef.current = null
        }
      }, [t])

      React.useEffect(() => {
        if (root.trim() !== '') void load(root)
        return () => { requestRef.current?.abort() }
        // Initial load only; later loads are explicit.
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [])

      const submit = (event) => {
        event.preventDefault()
        void load(root)
      }

      const data = state.data
      const counts = data?.counts
      const loading = state.status === 'loading'
      const empty = data === null && !loading && state.error === ''
      const stale = loading && data !== null

      return h('div', { style: { display: 'grid', gap: 14, color: TOKEN.text, fontSize: 13, maxWidth: 760 } },
        h('div', { style: { display: 'grid', gap: 4 } },
          h('h2', { style: { margin: 0, fontSize: 16, fontWeight: 600 } }, t('title')),
          h('p', { style: { margin: 0, color: TOKEN.muted, lineHeight: 1.5 } }, t('intro')),
        ),
        h('form', { onSubmit: submit, style: { display: 'grid', gap: 6 } },
          h('label', { htmlFor: 'gaf-root', style: { fontWeight: 500 } }, t('repo')),
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
            h('input', {
              id: 'gaf-root',
              value: root,
              onChange: event => setRoot(event.target.value),
              placeholder: '/absolute/path/to/repository',
              spellCheck: false,
              'aria-describedby': 'gaf-root-hint',
              'aria-invalid': state.status === 'idle' && state.error !== '' ? true : undefined,
              style: {
                flex: '1 1 340px', minWidth: 240, padding: '6px 9px', borderRadius: RADIUS,
                border: `1px solid ${TOKEN.borderStrong}`, background: 'transparent', color: 'inherit',
                font: 'inherit',
              },
            }),
            h('button', {
              type: 'submit',
              disabled: loading || root.trim() === '',
              style: {
                padding: '6px 13px', borderRadius: RADIUS, border: `1px solid ${TOKEN.borderStrong}`,
                background: TOKEN.bg, color: TOKEN.text, font: 'inherit',
                cursor: loading || root.trim() === '' ? 'default' : 'pointer',
                opacity: loading || root.trim() === '' ? 0.65 : 1,
              },
            }, loading ? t('reading') : data === null ? t('load') : t('refresh')),
          ),
          h('div', { id: 'gaf-root-hint', style: { color: TOKEN.muted, fontSize: 12 } }, t('hint')),
        ),
        state.error !== '' && h('div', {
          role: 'alert',
          'aria-label': t('errorLabel'),
          style: { padding: '7px 10px', borderRadius: RADIUS, border: `1px solid ${TOKEN.error}`, color: TOKEN.error, background: 'transparent' },
        }, state.error),
        h('div', { role: 'status', 'aria-live': 'polite', style: { color: TOKEN.muted, fontSize: 12, minHeight: 16 } },
          loading ? t('reading') : data !== null ? `${t('loaded')} ${data.nodes.length} ${t('nodesWord')}` : ''),
        empty && h('div', {
          style: { padding: '12px 14px', borderRadius: RADIUS, border: `1px dashed ${TOKEN.border}`, background: TOKEN.bg },
        },
          h('div', { style: { fontWeight: 600, marginBottom: 3 } }, t('emptyTitle')),
          h('div', { style: { color: TOKEN.muted, lineHeight: 1.5 } }, t('emptyBody')),
        ),
        data !== null && h('div', {
          'aria-busy': loading ? true : undefined,
          style: { display: 'grid', gap: 10, opacity: stale ? 0.62 : 1 },
        },
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
            h(Count, { label: t('counts.nodes'), value: counts.nodes }),
            h(Count, { label: t('counts.specs'), value: counts.specs }),
            h(Count, { label: t('counts.work'), value: counts.works }),
            h(Count, { label: t('counts.evidence'), value: counts.evidence }),
            h(Count, { label: t('counts.ccr'), value: counts.ccrs }),
            h(Count, { label: t('counts.ccrsOpen'), value: counts.ccrsOpen }),
            h(Count, { label: t('counts.commons'), value: counts.commons }),
          ),
          h('div', { style: { color: TOKEN.muted, fontSize: 12 } },
            `${t('showing')} ${data.nodes.length} ${t('of')} ${counts.nodes} ${t('nodesWord')} · ${t('rootLine')} ${data.root} · ${t('generated')} ${niceDate(data.generatedAt)}`,
            data.truncated ? ` · ${t('showing')} ${data.nodes.length} (truncated)` : '',
          ),
          data.nodes.length === 0
            ? h('div', { style: { color: TOKEN.muted } }, t('noNodes'))
            : h('div', { style: { overflowX: 'auto', border: `1px solid ${TOKEN.border}`, borderRadius: RADIUS } },
                h('table', { 'aria-label': t('table.caption'), style: { borderCollapse: 'collapse', width: '100%', fontSize: 12 } },
                  h('caption', { style: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' } }, t('table.caption')),
                  h('thead', null,
                    h('tr', null,
                      ['node', 'gen', 'phase', 'status', 'gates', 'updated'].map(key =>
                        h('th', {
                          key,
                          scope: 'col',
                          style: { textAlign: 'left', padding: '7px 10px', borderBottom: `1px solid ${TOKEN.borderStrong}`, color: TOKEN.muted, fontWeight: 500, whiteSpace: 'nowrap' },
                        }, t(`table.${key}`))))),
                  h('tbody', null,
                    data.nodes.map(node => h('tr', { key: node.ref ?? `${node.id}@${node.generation}` },
                      h('td', { style: cell() }, node.id),
                      h('td', { style: cell() }, String(node.generation)),
                      h('td', { style: cell() }, h(Phase, { phase: node.phase })),
                      h('td', { style: cell() }, String(node.status ?? '—')),
                      h('td', { style: cell() }, Object.keys(node.gates ?? {}).length === 0 ? '—' : Object.entries(node.gates).map(([gate, ref]) => h('span', { key: gate, title: String(ref), style: { display: 'inline-block', marginRight: 5, borderBottom: `1px dotted ${TOKEN.borderStrong}`, color: TOKEN.text } }, gate))),
                      h('td', { style: { ...cell(), color: TOKEN.muted, whiteSpace: 'nowrap' } }, niceDate(node.updatedAt)),
                    ))),
                ),
              ),
          h('section', { style: { display: 'grid', gap: 7, border: `1px solid ${TOKEN.border}`, borderRadius: RADIUS, padding: '10px 12px', background: TOKEN.bg } },
            h('div', { style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 } },
              h('h3', { style: { margin: 0, fontSize: 13, fontWeight: 600 } }, t('ccr.title')),
              h('span', { style: { color: TOKEN.muted, fontSize: 12 } }, `${counts.ccrsOpen} ${t('ccr.open')}`),
            ),
            data.ccrs.length === 0
              ? h('div', { style: { color: TOKEN.muted, fontSize: 12 } }, t('ccr.empty'))
              : h('div', { style: { display: 'grid', gap: 6 } },
                  data.ccrs.map(ccr => h('div', {
                    key: ccr.ref ?? `${ccr.node}/${ccr.seq}`,
                    style: { display: 'grid', gap: 3, padding: '7px 9px', border: `1px solid ${TOKEN.border}`, borderRadius: RADIUS },
                  },
                    h('div', { style: { display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'baseline' } },
                      h('b', { style: { fontWeight: 600 } }, `${ccr.node}@${ccr.generation}`),
                      h('span', { style: { color: ccr.status === 'open' ? TOKEN.warn : TOKEN.muted, fontSize: 11 } }, ccr.status === 'open' ? t('ccr.open') : t('ccr.decided')),
                      h('span', { style: { color: TOKEN.muted, fontSize: 11 } }, `${ccr.type} · ${ccr.severity}`),
                      ccr.newGeneration !== null && ccr.newGeneration !== undefined
                        ? h('span', { style: { color: TOKEN.brand, fontSize: 11 } }, `→ gen ${ccr.newGeneration}`)
                        : null,
                    ),
                    h('div', { style: { color: TOKEN.muted, fontSize: 12, lineHeight: 1.45 } }, String(ccr.summary ?? '')),
                    h('div', { style: { color: TOKEN.muted, fontSize: 11 } }, `${t('ccr.by')} ${ccr.proposedBy ?? '—'} · ${niceDate(ccr.createdAt)}`),
                  ))),
                ),
          ),
        )
    }

    function cell() {
      return { padding: '7px 10px', borderBottom: `1px solid ${TOKEN.border}`, verticalAlign: 'middle' }
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register('gaf.dashboard', 'en', EN_DICT), 'gaf.locale.en')
        ctx.effect(() => ctx.locale.register('gaf.dashboard', 'zh', ZH_DICT), 'gaf.locale.zh')
        const t = ctx.locale.bind('gaf.dashboard')
        const Page = () => h(GafDashboard, { t })
        ctx.slots.inject('settings.plugins.tab', () => ctx.slots.register({
          name: 'settings.plugins.tab',
          id: 'gaf',
          order: 55,
          label: () => t('tab'),
        }, Page))
      },
    }
  },
})
