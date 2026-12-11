/**
 * Client half of the GAF bundle: one read-only Settings → Plugins tab.
 *
 * The page fetches the Host row's `GET /gaf/status?root=...` route. It never
 * reads `document.body`, other plugins' DOM, or session internals.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-git-federation',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const TOKEN_TEXT = 'var(--dsw-alias-text-primary, currentColor)'
    const TOKEN_MUTED = 'var(--dsw-alias-text-secondary, rgba(127,127,127,.9))'
    const TOKEN_BG = 'var(--dsw-alias-bg-secondary, rgba(127,127,127,.08))'
    const TOKEN_BORDER = 'var(--dsw-alias-border, rgba(127,127,127,.28))'

    const PHASE_COLOR = {
      specified: '#2f81f7',
      working: '#bf8700',
      verified: '#1a7f37',
      released: '#8250df',
      superseded: 'rgba(127,127,127,.9)',
    }

    function readStoredRoot() {
      try { return window.localStorage.getItem('gaf.dashboard.root') ?? '' } catch { return '' }
    }

    function storeRoot(value) {
      try { window.localStorage.setItem('gaf.dashboard.root', value) } catch { /* storage may be blocked */ }
    }

    /** One small label + value pair in the counts row. */
    function Count(props) {
      return h('span', {
        style: {
          display: 'inline-flex', alignItems: 'baseline', gap: 6,
          padding: '3px 9px', borderRadius: 999, background: TOKEN_BG,
          color: TOKEN_MUTED, fontSize: 12,
        },
      }, h('b', { style: { color: TOKEN_TEXT, fontWeight: 600 } }, String(props.value)), props.label)
    }

    function Phase(props) {
      const color = PHASE_COLOR[props.phase] ?? TOKEN_MUTED
      return h('span', {
        style: {
          display: 'inline-block', padding: '1px 7px', borderRadius: 999,
          color, border: `1px solid ${color}`, fontSize: 11,
        },
      }, props.phase)
    }

    function GafDashboard() {
      const [root, setRoot] = React.useState(readStoredRoot)
      const [state, setState] = React.useState({ status: 'idle', data: null, error: '' })

      const load = React.useCallback(async (value) => {
        const target = value.trim()
        if (target === '') {
          setState({ status: 'idle', data: null, error: 'Enter an absolute repository path first.' })
          return
        }
        setState(previous => ({ ...previous, status: 'loading', error: '' }))
        try {
          const response = await fetch(`/gaf/status?root=${encodeURIComponent(target)}`, {
            headers: { accept: 'application/json' },
          })
          const body = await response.json().catch(() => null)
          if (!response.ok || body?.ok !== true) {
            const message = body?.error?.message ?? `HTTP ${response.status}`
            throw new Error(message)
          }
          storeRoot(target)
          setState({ status: 'ready', data: body, error: '' })
        } catch (error) {
          setState({ status: 'error', data: null, error: error instanceof Error ? error.message : String(error) })
        }
      }, [])

      React.useEffect(() => {
        if (root.trim() !== '') void load(root)
        // The initial load only uses the stored root; later loads are explicit.
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [])

      const submit = (event) => {
        event.preventDefault()
        void load(root)
      }

      const data = state.data
      return h('div', { style: { display: 'grid', gap: 14, color: TOKEN_TEXT, fontSize: 13, maxWidth: 960 } },
        h('div', { style: { display: 'grid', gap: 4 } },
          h('h2', { style: { margin: 0, fontSize: 16, fontWeight: 600 } }, 'Git-native Agent Federation'),
          h('p', { style: { margin: 0, color: TOKEN_MUTED, lineHeight: 1.5 } },
            'Read-only view of refs/dsh/**. Nodes are contracts, generations and evidence in Git; this panel never writes.'),
        ),
        h('form', { onSubmit: submit, style: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } },
          h('input', {
            value: root,
            onChange: event => setRoot(event.target.value),
            placeholder: '/absolute/path/to/repository',
            spellCheck: false,
            style: {
              flex: '1 1 360px', minWidth: 240, padding: '6px 9px', borderRadius: 6,
              border: `1px solid ${TOKEN_BORDER}`, background: 'transparent', color: 'inherit',
              font: 'inherit',
            },
          }),
          h('button', {
            type: 'submit',
            disabled: state.status === 'loading',
            style: {
              padding: '6px 13px', borderRadius: 6, border: `1px solid ${TOKEN_BORDER}`,
              background: TOKEN_BG, color: TOKEN_TEXT, font: 'inherit', cursor: 'pointer',
            },
          }, state.status === 'loading' ? 'Reading…' : 'Refresh'),
        ),
        state.error !== '' && h('div', {
          role: 'alert',
          style: { padding: '7px 10px', borderRadius: 6, border: '1px solid #d1242f', color: '#d1242f', background: 'rgba(209,36,47,.06)' },
        }, state.error),
        data !== null && h(React.Fragment, null,
          h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
            h(Count, { label: 'nodes', value: data.counts.nodes }),
            h(Count, { label: 'specs', value: data.counts.specs }),
            h(Count, { label: 'work', value: data.counts.works }),
            h(Count, { label: 'evidence', value: data.counts.evidence }),
            h(Count, { label: 'ccr', value: data.counts.ccrs }),
            h(Count, { label: 'commons', value: data.counts.commons }),
          ),
          h('div', { style: { color: TOKEN_MUTED, fontSize: 12 } },
            `${data.nodes.length}${data.truncated ? '+' : ''} node(s) · ${data.root} · ${data.generatedAt}`),
          data.nodes.length === 0
            ? h('div', { style: { color: TOKEN_MUTED } }, 'No refs/dsh/nodes/* refs yet. Create a node with the GAF Lead preset.')
            : h('div', { style: { overflowX: 'auto', border: `1px solid ${TOKEN_BORDER}`, borderRadius: 8 } },
                h('table', { style: { borderCollapse: 'collapse', width: '100%', fontSize: 12 } },
                  h('thead', null,
                    h('tr', null,
                      ['node', 'gen', 'phase', 'status', 'gates', 'updated'].map(label =>
                        h('th', {
                          key: label,
                          style: { textAlign: 'left', padding: '7px 10px', borderBottom: `1px solid ${TOKEN_BORDER}`, color: TOKEN_MUTED, fontWeight: 500, whiteSpace: 'nowrap' },
                        }, label)))),
                  h('tbody', null,
                    data.nodes.map(node => h('tr', { key: node.ref },
                      h('td', { style: cell() }, node.id),
                      h('td', { style: cell() }, String(node.generation)),
                      h('td', { style: cell() }, h(Phase, { phase: node.phase })),
                      h('td', { style: cell() }, node.status),
                      h('td', { style: cell() }, Object.keys(node.gates ?? {}).join(', ') || '—'),
                      h('td', { style: { ...cell(), color: TOKEN_MUTED, whiteSpace: 'nowrap' } }, new Date(node.updatedAt).toLocaleString()),
                    ))),
                ),
              ),
        ),
      )
    }

    function cell() {
      return { padding: '7px 10px', borderBottom: `1px solid ${TOKEN_BORDER}`, verticalAlign: 'middle' }
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('settings.plugins.tab', () => ctx.slots.register({
          name: 'settings.plugins.tab',
          id: 'gaf',
          order: 55,
          label: () => 'GAF',
        }, GafDashboard))
      },
    }
  },
})
