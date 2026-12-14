import { useEffect, useState } from 'react'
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
function Row({ row }: { row: Change }) {
  return (
    <p>
      <b>{row.path}</b>
      <br />
      {display(row.before)} → {display(row.after)}
    </p>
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
      <form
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
      <h4>Branch heads</h4>
      {s.refs.map((b) => (
        <button
          key={b.name}
          disabled={b.name === s.branch.name}
          aria-pressed={source === b.name}
          onClick={() => choose(b.head, b.name)}
        >
          {b.name} · {short(b.head)}
        </button>
      ))}
      {problem && <p role="alert">{problem}</p>}
      {selected && (
        <>
          <h4>
            {s.branch.name} → {source || short(selected.id)} · {rows.length}{' '}
            changes
          </h4>
          <button aria-pressed={!view} onClick={() => show()}>
            A · Current
          </button>
          <button
            aria-pressed={view?.id === target}
            onClick={() => show(selected)}
          >
            B · Incoming
          </button>
          {!mode ? (
            <div>
              {source && (
                <button onClick={() => begin('merge')}>Preview merge</button>
              )}
              {selected.parents.length === 1 && (
                <button onClick={() => begin('pick')}>Cherry-pick</button>
              )}
              <button onClick={() => begin('restore')}>Restore</button>
            </div>
          ) : (
            <>
              {proposal?.conflicts.map((row) => (
                <div key={row.path}>
                  <Row row={row} />
                  {(['ours', 'theirs'] as const).map((v) => (
                    <button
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
              ))}
              {proposal?.error && <p role="alert">{proposal.error}</p>}
              {proposal && !proposal.error && (
                <>
                  <button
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
                </>
              )}
              <button onClick={() => begin()}>Cancel</button>
            </>
          )}
          <details open={rows.length <= 4}>
            <summary>Changed fields</summary>
            {rows.map((row) => (
              <Row key={row.path} row={row} />
            ))}
          </details>
        </>
      )}
      <h4>Revisions · parents</h4>
      {all.map((r) => (
        <button
          className="revision"
          key={r.id}
          aria-pressed={r.id === target}
          onClick={() => choose(r.id)}
        >
          {r.label} · {r.author}
          <br />
          <small>
            {short(r.id)} ← {r.parents.map(short).join(' + ') || 'root'}{' '}
            {r.cherryPickedFrom && ' · picked ' + short(r.cherryPickedFrom)}
          </small>
        </button>
      ))}
    </fieldset>
  )
}
