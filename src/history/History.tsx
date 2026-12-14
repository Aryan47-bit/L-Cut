import { useEffect, useState } from 'react'
import { GitBranch, GitMerge, GitCommitHorizontal } from 'lucide-react'
import {
  db,
  checkout,
  integrate,
  type Session,
  type Revision,
} from '../persistence/store'
import { propose, diff, type Mode, type Choices, type Change } from './merge'

const short = (id: string) => id.slice(0, 8)
const display = (v: unknown) => (v === undefined ? 'absent' : JSON.stringify(v))

const BRANCH_COLORS = [
  '#A78BFA',
  '#77C9A0',
  '#60A5FA',
  '#E7B86B',
  '#F472B6',
  '#38BDF8',
]

function branchColor(name: string, idx: number) {
  if (name === 'main') return BRANCH_COLORS[0]
  return BRANCH_COLORS[((idx % (BRANCH_COLORS.length - 1)) + 1) % BRANCH_COLORS.length]
}

function formatTime(iso: string) {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  } catch {
    return ''
  }
}

function Row({ row }: { row: Change }) {
  const kind =
    row.before === undefined
      ? 'added'
      : row.after === undefined
        ? 'removed'
        : 'modified'
  return (
    <div className="diff-row">
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
        <span className={'diff-kind is-' + kind}>{kind}</span>
        <b>{row.path}</b>
      </div>
      <span className="diff-before">{display(row.before)}</span> →{' '}
      <span className="diff-after">{display(row.after)}</span>
    </div>
  )
}

export function History({
  s,
  run,
  show,
  view,
  busy,
}: {
  s: Session
  run: (fn: () => Promise<Session>) => void
  show: (r?: Revision) => void
  view?: Revision
  busy: boolean
}) {
  const [all, H] = useState<Revision[]>([]),
    [name, N] = useState(''),
    [target, T] = useState(''),
    [source, B] = useState(''),
    [mode, M] = useState<Mode>(),
    [choices, C] = useState<Choices>({}),
    [error, E] = useState('')

  useEffect(() => {
    db.revisions
      .where('projectId')
      .equals(s.rev.projectId)
      .sortBy('createdAt')
      .then((rows) => H(rows.reverse()))
      .catch((e) => E(String(e)))
  }, [s.rev.projectId])

  const selected = all.find((r) => r.id === target)
  const headBranches = new Map<string, { name: string; color: string }[]>()
  s.refs.forEach((b, idx) => {
    const list = headBranches.get(b.head) ?? []
    list.push({ name: b.name, color: branchColor(b.name, idx) })
    headBranches.set(b.head, list)
  })

  function choose(id: string, branch = '') {
    T(id)
    B(branch)
    M(undefined)
    C({})
    show()
  }

  function begin(mode?: Mode) {
    M(mode)
    C({})
    show()
  }

  let proposal: ReturnType<typeof propose> | undefined,
    problem = error
  if (selected && mode)
    try {
      proposal = propose(all, s.rev, selected, mode, s.assets, choices)
    } catch (e) {
      problem = String(e)
    }

  const rows =
    proposal?.changes ??
    (selected ? diff(s.rev.snapshot, selected.snapshot) : [])

  return (
    <fieldset className="history" disabled={busy}>
      <div className="agent-context-bar">
        <span className="agent-context-chip">
          <GitBranch style={{ width: 12, height: 12, color: 'var(--accent)' }} />
          {s.branch.name} · {short(s.rev.id)}
        </span>
        <span className="panel-meta">{all.length} revs</span>
      </div>

      <form
        className="history-form"
        onSubmit={(e) => {
          e.preventDefault()
          run(() => checkout(s, name, true))
        }}
      >
        <input
          placeholder="New branch"
          aria-label="New branch"
          value={name}
          onChange={(e) => N(e.target.value)}
          maxLength={40}
        />
        <button disabled={!name}>Create branch</button>
      </form>

      <span className="history-section-title">Branch heads</span>
      <div className="branch-list">
        {s.refs.map((b, idx) => {
          const color = branchColor(b.name, idx)
          return (
            <button
              key={b.name}
              type="button"
              className={
                'branch-chip' + (b.name === s.branch.name ? ' is-current' : '')
              }
              disabled={b.name === s.branch.name}
              aria-pressed={source === b.name}
              onClick={() => choose(b.head, b.name)}
            >
              <span
                className="branch-dot"
                style={{ background: color }}
                aria-hidden="true"
              />
              {b.name} · {short(b.head)}
            </button>
          )
        })}
      </div>

      {problem && <p role="alert">{problem}</p>}

      {selected && (
        <div className="compare-card">
          <div className="sys-kv">
            <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
              {s.branch.name} → {source || short(selected.id)}
            </span>
            <span>{rows.length} changes</span>
          </div>

          <div className="agent-compare-tabs">
            <button
              type="button"
              aria-pressed={!view}
              onClick={() => show()}
            >
              A · Current
            </button>
            <button
              type="button"
              aria-pressed={view?.id === target}
              onClick={() => show(selected)}
            >
              B · Incoming
            </button>
          </div>

          {!mode ? (
            <div className="insp-actions-row">
              {source && (
                <button type="button" onClick={() => begin('merge')}>
                  <GitMerge style={{ width: 12, height: 12 }} /> Preview merge
                </button>
              )}
              {selected.parents.length === 1 && (
                <button type="button" onClick={() => begin('pick')}>
                  Cherry-pick
                </button>
              )}
              <button type="button" onClick={() => begin('restore')}>
                Restore
              </button>
            </div>
          ) : (
            <>
              {proposal?.conflicts.map((row) => (
                <div
                  key={row.path}
                  style={{ display: 'flex', flexDirection: 'column', gap: 5 }}
                >
                  <Row row={row} />
                  <div className="insp-actions-row">
                    {(['ours', 'theirs'] as const).map((v) => (
                      <button
                        type="button"
                        key={v}
                        aria-pressed={choices[row.path] === v}
                        onClick={() => {
                          show()
                          C({ ...choices, [row.path]: v })
                        }}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {proposal?.error && <p role="alert">{proposal.error}</p>}
              {proposal && !proposal.error && (
                <div className="insp-actions-row">
                  <button
                    type="button"
                    onClick={() =>
                      show({
                        ...selected,
                        id: 'proposed',
                        snapshot: proposal.snapshot,
                      })
                    }
                  >
                    Show result
                  </button>
                  <button
                    type="button"
                    className="primary"
                    onClick={() =>
                      run(() =>
                        integrate(
                          s,
                          target,
                          mode,
                          choices,
                          mode === 'merge' ? source : undefined,
                        ),
                      )
                    }
                  >
                    Confirm {proposal.fast ? 'fast-forward' : mode}
                  </button>
                </div>
              )}
              <button type="button" onClick={() => begin()}>
                Cancel
              </button>
            </>
          )}

          <details className="sys-details" open={rows.length <= 4}>
            <summary>
              <span>Changed fields</span>
              <span className="panel-meta">{rows.length}</span>
            </summary>
            <div className="sys-details-body">
              {rows.map((row) => (
                <Row key={row.path} row={row} />
              ))}
            </div>
          </details>
        </div>
      )}

      <span
        className="history-section-title"
        style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
      >
        <GitCommitHorizontal style={{ width: 12, height: 12 }} />
        Revisions · parents
      </span>

      <div className="rev-graph">
        {all.map((r) => {
          const refsHere = headBranches.get(r.id) ?? []
          const ops = r.batch.map((b) => b.op)
          const opsSummary =
            ops.length > 0
              ? ops.slice(0, 3).join(', ') +
                (ops.length > 3 ? ` +${ops.length - 3}` : '')
              : ''
          return (
            <button
              type="button"
              className={'revision' + (r.id === s.rev.id ? ' is-head' : '')}
              key={r.id}
              aria-pressed={r.id === target}
              onClick={() => choose(r.id)}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  width: '100%',
                }}
              >
                <span className="rev-top">
                  {r.label} · {r.author}
                </span>
                <span className="rev-meta">{formatTime(r.createdAt)}</span>
              </div>
              {refsHere.length > 0 && (
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 2 }}>
                  {refsHere.map((ref) => (
                    <span
                      key={ref.name}
                      className="rev-ref-tag"
                      style={{
                        borderColor: ref.color,
                        color: ref.color,
                      }}
                    >
                      {ref.name === s.branch.name ? `HEAD:${ref.name}` : ref.name}
                    </span>
                  ))}
                </div>
              )}
              <span className="rev-meta">
                {short(r.id)} ← {r.parents.map(short).join(' + ') || 'root'}
                {r.cherryPickedFrom && ' · picked ' + short(r.cherryPickedFrom)}
                {opsSummary && ' · ' + opsSummary}
              </span>
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
