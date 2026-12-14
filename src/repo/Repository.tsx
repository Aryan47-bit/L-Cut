import { useEffect, useRef, useState } from 'react'
import {
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
  Users,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  X,
} from 'lucide-react'
import { checkout, workspace, type Session } from '../persistence/store'
import { diff, propose, type Choices } from '../history/merge'
import {
  api,
  hosted,
  commit,
  connection,
  create,
  join,
  pull,
  push,
  workspaces,
  address,
  clone,
} from './client'
import type { Repo, Request } from './protocol'
import './repository.css'

const short = (id: string) => id.slice(0, 8)
const person = (r: Repo, id: string) =>
  r.members.find((m) => m.id === id)?.name ?? 'Former collaborator'
type Action = (
  input: Record<string, unknown>,
  success: string,
) => Promise<boolean>

export function Repository({
  s,
  close,
  update,
}: {
  s: Session
  close: () => void
  update: (next: Session) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [tab, T] = useState('Changes'),
    [repo, R] = useState<Repo>(),
    [busy, W] = useState(false),
    [note, N] = useState(''),
    [error, E] = useState('')
  const [name, A] = useState(localStorage.getItem('lcut.author') || ''),
    [message, M] = useState(''),
    [remoteName, B] = useState(''),
    [invite, I] = useState(''),
    [branch, F] = useState(''),
    [role, L] = useState('editor'),
    [code, C] = useState(''),
    [copies, D] = useState<Record<string, string>>({})
  const [creationKey, setCreationKey] = useState('')
  const link = connection(),
    local = s.branch.name,
    owner = repo?.me.role === 'owner',
    readOnly = repo?.me.role === 'reviewer'
  const head = repo?.refs.find((b) => b.name === local)?.head
  const author = repo?.me.name ?? name
  const locked = repo?.protected && local === 'main' && !!head
  async function run(fn: () => Promise<void>) {
    W(true)
    N('')
    E('')
    try {
      await fn()
      return true
    } catch (e) {
      E(e instanceof Error ? e.message : String(e))
      return false
    } finally {
      W(false)
    }
  }
  async function action(input: Record<string, unknown>, success: string) {
    return run(async () => {
      R(await api(input))
      N(success)
    })
  }
  const refresh = () => action({ action: 'state' }, 'Remote refreshed')
  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    if (connection()) void refresh()
    return () => d.close()
  }, [])
  function navigate(tab: string) {
    T(tab)
    E('')
    N('')
  }
  const tabs = [
    ['Changes', GitCommitHorizontal],
    ['Branches', GitBranch],
    ['Pull requests', GitPullRequest],
    ['People', Users],
  ] as const
  return (
    <dialog
      ref={dialog}
      className="repo"
      aria-label="Repository"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <div className="repoTop">
        <GitBranch />
        <strong>{link?.name || 'Local repository'}</strong>
        <code>
          {local} · {short(s.rev.id)}
        </code>
        <span className="spacer" />
        {repo && (
          <small>
            {repo.me.name} · {repo.me.role}
          </small>
        )}
        {link && (
          <button title="Refresh repository" disabled={busy} onClick={refresh}>
            <RefreshCw />
          </button>
        )}
        <button title="Close repository" disabled={busy} onClick={close}>
          <X />
        </button>
      </div>
      <nav>
        {tabs.map(([label, Icon]) => (
          <button
            key={label}
            disabled={
              busy || (!repo && ['Pull requests', 'People'].includes(label))
            }
            aria-pressed={tab === label}
            onClick={() => navigate(label)}
          >
            <Icon /> {label}
            {label === 'Pull requests' && repo
              ? ' · ' + repo.requests.filter((p) => p.status === 'open').length
              : ''}
          </button>
        ))}
        <button
          disabled={busy}
          aria-pressed={tab === 'Connect'}
          onClick={() => navigate('Connect')}
        >
          Connect
        </button>
      </nav>
      <fieldset disabled={busy} className="repoBody">
        {tab === 'Changes' && (
          <>
            <h3>Commit to {local}</h3>
            <p>
              Edits autosave locally. A named commit marks this revision in
              History. Push separately to share it.
            </p>
            {!repo && (
              <label>
                Author
                <input
                  maxLength={40}
                  value={name}
                  onChange={(e) => A(e.target.value)}
                />
              </label>
            )}
            <div className="line">
              <input
                aria-label="Commit message"
                placeholder="Describe the edit"
                maxLength={240}
                value={message}
                onChange={(e) => M(e.target.value)}
              />
              <button
                className="primary"
                disabled={!author.trim() || !message.trim()}
                onClick={() =>
                  run(async () => {
                    const next = await commit(s, message, author)
                    localStorage.setItem('lcut.author', author)
                    M('')
                    update(next)
                    N('Committed ' + short(next.rev.id) + ' locally')
                  })
                }
              >
                Commit
              </button>
            </div>
            <div className="line">
              <code>{short(s.rev.id)}</code>
              <b>{s.rev.label}</b>
              <span>{s.rev.author}</span>
            </div>
            {repo ? (
              <>
                <h3>Remote · {repo.name}</h3>
                <p>
                  {head
                    ? 'Remote head ' + short(head)
                    : 'Branch has not been published.'}{' '}
                  {head === s.rev.id ? 'Up to date.' : ''}
                </p>
                {readOnly ? (
                  <p>
                    Reviewer access allows pulling, commenting and approving.
                  </p>
                ) : locked ? (
                  <p>
                    Main is protected. Create a branch from this revision, push
                    it and open a pull request.
                  </p>
                ) : !repo.refs.length && local !== 'main' ? (
                  <p>Switch to main to publish the initial branch.</p>
                ) : (
                  <>
                    <p>
                      Push shares the entire branch history, including
                      previously used footage and masks, with this server and
                      its members. Only share media you have permission to
                      distribute.
                    </p>
                    <button
                      className="primary"
                      disabled={head === s.rev.id}
                      onClick={() =>
                        run(async () => {
                          R(await push(s, repo, N))
                          N('Pushed ' + local)
                        })
                      }
                    >
                      <ArrowUp /> Push {local}
                    </button>
                  </>
                )}
                <button onClick={() => navigate('Branches')}>
                  Browse &amp; pull
                </button>
                <h3>Recent remote commits</h3>
                {repo.revisions
                  .slice(-8)
                  .reverse()
                  .map((r) => (
                    <div key={r.id} className="repoRow">
                      <code>{short(r.id)}</code>
                      <span>{r.label}</span>
                      <small>pushed by {person(repo, r.pushedBy!)}</small>
                    </div>
                  ))}
              </>
            ) : (
              <>
                <p>
                  {link
                    ? 'Remote unavailable. You can still commit locally.'
                    : 'Create a shared repository or join one with an invitation.'}
                </p>
                <button onClick={() => navigate('Connect')}>
                  Set up collaboration
                </button>
              </>
            )}
          </>
        )}
        {tab === 'Connect' && (
          <>
            <h3>Workspaces</h3>
            <p>
              Each joined project opens in its own local workspace. Access is
              stored in this browser profile.
            </p>
            <div className="line">
              {workspace && <a href={address('')}>Home workspace</a>}
              {workspaces().map((w) => (
                <a key={w.workspace} href={address(w.workspace)}>
                  {w.name}
                </a>
              ))}
            </div>
            {!link && (
              <>
                <h3>Create a shared repository</h3>
                {hosted && (
                  <label>
                    Creation key
                    <input
                      type="password"
                      autoComplete="off"
                      placeholder="From the deployment owner"
                      value={creationKey}
                      onChange={(e) => setCreationKey(e.target.value)}
                    />
                  </label>
                )}
                <p>
                  Hosted on this L Cut server. No footage is sent until you
                  push.
                </p>
                <label>
                  Repository name
                  <input
                    maxLength={80}
                    value={remoteName}
                    onChange={(e) => B(e.target.value)}
                  />
                </label>
              </>
            )}
            <label>
              Display name
              <input
                maxLength={40}
                value={name}
                onChange={(e) => A(e.target.value)}
              />
            </label>
            {!link && (
              <button
                disabled={!name.trim() || !remoteName.trim()}
                onClick={() =>
                  run(async () => {
                    R(
                      await create(
                        name,
                        remoteName,
                        s.rev.projectId,
                        hosted ? creationKey : undefined,
                      ),
                    )
                    setCreationKey('')
                    navigate('Changes')
                    N('Created. Push main to start sharing.')
                  })
                }
              >
                Create repository
              </button>
            )}
            <h3>Join another repository</h3>
            <label>
              Invitation code
              <input
                autoComplete="off"
                type="password"
                value={invite}
                onChange={(e) => I(e.target.value)}
              />
            </label>
            <button
              disabled={!name.trim() || !invite.trim()}
              onClick={() =>
                run(async () => {
                  N('Downloading main…')
                  await join(name, invite)
                })
              }
            >
              Join &amp; clone
            </button>
            {workspaces()
              .filter((w) => w.workspace && w.workspace !== workspace)
              .map((w) => (
                <button
                  key={w.workspace}
                  onClick={() =>
                    run(async () => {
                      await clone(connection(w.workspace)!)
                    })
                  }
                >
                  Retry pull · {w.name}
                </button>
              ))}
          </>
        )}
        {tab === 'Branches' && (
          <>
            <h3>Local branches</h3>
            <div className="line">
              <input
                placeholder="New branch"
                aria-label="Branch name"
                value={branch}
                maxLength={40}
                onChange={(e) => F(e.target.value)}
              />
              <button
                disabled={!branch}
                onClick={() =>
                  run(async () => {
                    update(await checkout(s, branch, true))
                    F('')
                    N('Switched to ' + branch)
                  })
                }
              >
                Create branch
              </button>
            </div>
            {s.refs.map((b) => (
              <div className="repoRow" key={b.name}>
                <b>{b.name}</b>
                <code>{short(b.head)}</code>
                <button
                  disabled={local === b.name}
                  onClick={() =>
                    run(async () => update(await checkout(s, b.name)))
                  }
                >
                  {local === b.name ? 'Current' : 'Switch'}
                </button>
              </div>
            ))}
            {repo && (
              <>
                <h3>Remote branches</h3>
                <p>
                  Pull downloads the branch and switches to it. If histories
                  diverge, use a new local name and combine them in History.
                </p>
                {repo.refs.map((b) => {
                  const dest = copies[b.name] ?? b.name
                  return (
                    <div className="repoRow" key={b.name}>
                      <b>{b.name}</b>
                      <code>{short(b.head)}</code>
                      <input
                        aria-label={'Local name for ' + b.name}
                        value={dest}
                        onChange={(e) =>
                          D({ ...copies, [b.name]: e.target.value })
                        }
                      />
                      <button
                        disabled={!dest}
                        onClick={() =>
                          run(async () => {
                            const next = await pull(
                              repo,
                              b.name,
                              dest,
                              undefined,
                              undefined,
                              N,
                            )
                            if (next) update(next)
                            N('Pulled ' + b.name + ' into ' + dest)
                          })
                        }
                      >
                        <ArrowDown /> Pull {b.name}
                      </button>
                    </div>
                  )
                })}
                {owner && (
                  <label>
                    <input
                      type="checkbox"
                      checked={repo.protected}
                      onChange={(e) =>
                        action(
                          { action: 'protect', enabled: e.target.checked },
                          'Protection updated',
                        )
                      }
                    />
                    Protect main · require a reviewed pull request
                  </label>
                )}
              </>
            )}
          </>
        )}
        {tab === 'People' && repo && (
          <>
            <h3>Collaborators</h3>
            {repo.members.map((m) => (
              <div className="repoRow" key={m.id}>
                <b>{m.name}</b>
                <small>{m.role}</small>
                {owner && m.role !== 'owner' && (
                  <button
                    onClick={() => {
                      if (
                        confirm(
                          'Revoke access for ' +
                            m.name +
                            '? Downloaded copies will remain.',
                        )
                      )
                        void action(
                          { action: 'revoke', member: m.id },
                          'Access revoked',
                        )
                    }}
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
            {owner && (
              <>
                <h3>One-time invitation</h3>
                <p>
                  Editors can push branches. Reviewers can pull all project
                  media, comment and approve. Only the owner merges requests.
                  Codes expire after 24 hours.
                </p>
                <div className="line">
                  <select
                    aria-label="Invitation role"
                    value={role}
                    onChange={(e) => L(e.target.value)}
                  >
                    <option value="editor">Editor</option>
                    <option value="reviewer">Reviewer</option>
                  </select>
                  <button
                    disabled={!repo.refs.length}
                    onClick={() =>
                      run(async () => {
                        C(
                          (
                            await api<{ code: string }>({
                              action: 'invite',
                              role,
                            })
                          ).code,
                        )
                      })
                    }
                  >
                    Generate invitation
                  </button>
                </div>
                {!repo.refs.length && <p>Push main first.</p>}
                {code && (
                  <>
                    <p>
                      Send this code privately. Open the same server in another
                      browser profile and select Repository → Connect. A
                      localhost address only works on this computer.
                    </p>
                    <div className="line">
                      <input
                        readOnly
                        aria-label="One-time code"
                        value={code}
                        onFocus={(e) => e.currentTarget.select()}
                      />
                      <button
                        onClick={() =>
                          run(async () => {
                            await navigator.clipboard.writeText(code)
                            N('Invitation copied')
                          })
                        }
                      >
                        Copy
                      </button>
                    </div>
                  </>
                )}
              </>
            )}
          </>
        )}
        {tab === 'Pull requests' && repo && (
          <Requests repo={repo} local={local} action={action} />
        )}
      </fieldset>
      <div className="repoStatus" role={error ? 'alert' : 'status'}>
        {error ||
          note ||
          (busy
            ? 'Working…'
            : link
              ? 'Repository host · ' + location.host
              : 'Local workspace')}
      </div>
    </dialog>
  )
}

function Requests({
  repo: r,
  local,
  action,
}: {
  repo: Repo
  local: string
  action: Action
}) {
  const [src, S] = useState(
      r.refs.find((b) => b.name === local && local !== 'main')?.name ??
        r.refs.find((b) => b.name !== 'main')?.name ??
        '',
    ),
    [dst, D] = useState('main'),
    [title, T] = useState('')
  return (
    <>
      {r.me.role !== 'reviewer' &&
        (r.refs.length < 2 ? (
          <p>Push a second branch to open a pull request.</p>
        ) : (
          <>
            <h3>Open a pull request</h3>
            <div className="line">
              {(
                [
                  ['Source', src, S],
                  ['Target', dst, D],
                ] as const
              ).map(([label, value, set]) => (
                <label key={label}>
                  {label}
                  <select
                    aria-label={label}
                    value={value}
                    onChange={(e) => set(e.target.value)}
                  >
                    {r.refs.map((b) => (
                      <option key={b.name}>{b.name}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <div className="line">
              <input
                placeholder="Request title"
                aria-label="Request title"
                value={title}
                maxLength={140}
                onChange={(e) => T(e.target.value)}
              />
              <button
                disabled={!title.trim() || src === dst || !src}
                onClick={() =>
                  action(
                    { action: 'open', source: src, target: dst, title },
                    'Request opened',
                  )
                }
              >
                Open pull request
              </button>
            </div>
          </>
        ))}
      {r.requests.map((pr) => (
        <Review
          key={[
            pr.id,
            ...r.refs
              .filter((b) => b.name === pr.source || b.name === pr.target)
              .map((b) => b.head),
          ].join('/')}
          {...{ r, pr, action }}
        />
      ))}
      {!r.requests.length && <p>No pull requests yet.</p>}
    </>
  )
}
function Review({ r, pr, action }: { r: Repo; pr: Request; action: Action }) {
  const [comment, C] = useState(''),
    [choices, P] = useState<Choices>({})
  const owner = r.me.role === 'owner'
  const head = (name: string) => r.refs.find((x) => x.name === name)!.head
  const tip = pr.tip ?? head(pr.source),
    base = pr.base ?? head(pr.target)
  const request = { number: pr.id, tip, base }
  const source = r.revisions.find((v) => v.id === tip)!,
    target = r.revisions.find((v) => v.id === base)!
  let error = '',
    proposal
  try {
    proposal = propose(r.revisions, target, source, 'merge', r.assets, choices)
  } catch (e) {
    error = String(e)
  }
  const rows = diff(target.snapshot, source.snapshot)
  return (
    <section className="request">
      <h3>
        #{pr.id} {pr.title} · {pr.status}
      </h3>
      <span>
        {person(r, pr.author)} · {pr.source} {short(tip)} → {pr.target}{' '}
        {short(base)}
      </span>
      {pr.status === 'open' && (
        <p>
          For a visual comparison, pull both branches under separate local names
          and use History → A / B.
        </p>
      )}
      {pr.result && <p>Merged as {short(pr.result)}</p>}
      <details>
        <summary>{rows.length} branch differences</summary>
        {rows.map((row) => (
          <p key={row.path}>
            {row.path}
            <br />
            {JSON.stringify(row.before) ?? 'absent'} →{' '}
            {JSON.stringify(row.after) ?? 'absent'}
          </p>
        ))}
      </details>
      {pr.comments.map((c, i) => (
        <div key={i}>
          <b>{person(r, c.by)}</b> · {new Date(c.at).toLocaleString()}
          <p>{c.text}</p>
        </div>
      ))}
      <small>
        Approved by{' '}
        {pr.approvals.map((id) => person(r, id)).join(', ') || 'no one yet'}
      </small>
      {pr.status === 'open' && (
        <>
          <div className="line">
            <input
              aria-label={'Comment on #' + pr.id}
              value={comment}
              maxLength={2000}
              placeholder="Leave a review"
              onChange={(e) => C(e.target.value)}
            />
            <button
              disabled={!comment.trim()}
              onClick={async () => {
                if (
                  await action(
                    { ...request, action: 'comment', text: comment },
                    'Comment added',
                  )
                )
                  C('')
              }}
            >
              Comment
            </button>
          </div>
          {proposal?.conflicts.map((row) => (
            <div key={row.path}>
              {row.path}
              <p>
                {JSON.stringify(row.before) ?? 'absent'} /{' '}
                {JSON.stringify(row.after) ?? 'absent'}
              </p>
              {owner &&
                (['ours', 'theirs'] as const).map((v) => (
                  <button
                    key={v}
                    aria-pressed={choices[row.path] === v}
                    onClick={() => P({ ...choices, [row.path]: v })}
                  >
                    {v === 'ours' ? pr.target : pr.source}
                  </button>
                ))}
            </div>
          ))}
          {(error || proposal?.error) && <p>{error || proposal?.error}</p>}
          {proposal && !proposal.error && (
            <details>
              <summary>
                {proposal.changes.length} changes to {pr.target}
              </summary>
              {proposal.changes.map((row) => (
                <p key={row.path}>
                  {row.path} → {JSON.stringify(row.after) ?? 'absent'}
                </p>
              ))}
            </details>
          )}
          <div className="line">
            {r.me.id !== pr.author && !pr.approvals.includes(r.me.id) && (
              <button
                onClick={() =>
                  action({ ...request, action: 'approve' }, 'Approved')
                }
              >
                Approve
              </button>
            )}
            {owner && (
              <button
                className="primary"
                disabled={
                  !proposal ||
                  !!proposal.error ||
                  (r.protected && pr.target === 'main' && !pr.approvals.length)
                }
                onClick={() =>
                  action(
                    { ...request, action: 'merge', choices },
                    'Merged remotely. Pull ' +
                      pr.target +
                      ' to update your local timeline.',
                  )
                }
              >
                Merge pull request
              </button>
            )}
            {(owner || r.me.id === pr.author) && (
              <button
                onClick={() =>
                  action({ ...request, action: 'close' }, 'Request closed')
                }
              >
                Close request
              </button>
            )}
          </div>
        </>
      )}
    </section>
  )
}
