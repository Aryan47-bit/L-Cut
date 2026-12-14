import { Repository } from '../repo/Repository'
import {
  GitFork,
  GitBranch,
  Play,
  Pause,
  Undo2,
  Redo2,
  StepBack,
  StepForward,
  Upload,
  Download,
  Film,
  Wand2,
  Type,
  SlidersHorizontal,
  Sparkles,
  History as HistoryIcon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Maximize2,
  Minimize2,
  ChevronDown,
  ChevronRight,
  Move,
  Eye,
  Volume2,
  VolumeX,
  ScanFace,
  RotateCcw,
  Trash2,
  FileJson,
  Music,
} from 'lucide-react'
import { History } from '../history/History'
import { checkout, type Revision } from '../persistence/store'
import { composite } from '../agent/composite'
import { generatePersonMask, correct } from '../roto/masks'
import { Brush } from '../roto/Brush'
import { Panel } from '../agent/Panel'
import type { Draft } from '../agent/planner'
import { Animation, kinds, addEffect } from '../ui/Animation'
import { useEffect, useId, useState, useRef } from 'react'
import { create } from 'zustand'
import {
  applyBatch,
  duration,
  end,
  makeClip,
  defaults,
  type Command,
  type Clip,
  type Project,
} from '../domain/editor'
import {
  load,
  save,
  revision,
  storeSource,
  uuid,
  workspace,
  clearWorkspace,
  type Session,
  type Source,
} from '../persistence/store'
import { address } from '../repo/client'
import { seedDemoWorkspace } from '../demo/demo'
import { Player } from '../media/player'
import { probe } from '../media/source'
import { Probe } from '../media/probe'
import { download } from '../export/capture'
import { Timeline } from '../ui/Timeline'

const useUI = create(() => ({ f: 0, id: '', mode: '' }))
const update = useUI.setState
const select = (id: string) => update({ id })
const useFrame = () => useUI((s) => s.f)
const getFrame = () => useUI.getState().f

function BrandMark() {
  return (
    <svg
      className="brand-mark"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="1.5"
        y="1.5"
        width="21"
        height="21"
        rx="4"
        fill="#1C1F26"
        stroke="#343842"
        strokeWidth="1.25"
      />
      <path d="M7 5.5H10V15.5H17.5V18.5H7V5.5Z" fill="#F5F5F7" />
      <path d="M14 5.5H17.5V13L14 10.2V5.5Z" fill="#A78BFA" />
    </svg>
  )
}

export function Editor() {
  const [session, set] = useState<Session>(),
    [msg, M] = useState('Opening local project…')
  useEffect(() => {
    let active = true
    ;(async () => {
      const s = await load()
      if (!active) return
      if (workspace === 'demo' && !s.assets.length && !s.rev.snapshot.clips.length) {
        const seeded = await seedDemoWorkspace(s, (m) => active && M(m))
        if (!active) return
        set(seeded.session)
        update({ id: seeded.primaryClipId, f: 0 })
        M('Demo project ready · 4.5s subject & audio loaded')
      } else {
        set(s)
        M(
          workspace === 'demo'
            ? 'Demo workspace · isolated from home project'
            : 'Local storage · keep your originals',
        )
      }
    })().catch((e) => M(String(e)))
    return () => {
      active = false
    }
  }, [])
  return session ? (
    <Workspace s={session} set={set} msg={msg} M={M} />
  ) : (
    <div
      style={{
        display: 'grid',
        placeItems: 'center',
        height: '100dvh',
        background: 'var(--bg-app)',
        color: 'var(--text-secondary)',
      }}
    >
      <p>{msg}</p>
    </div>
  )
}

function PreviewSync({
  player,
  p,
  assets,
  busy,
  onError,
}: {
  player: React.RefObject<Player | null>
  p: Project
  assets: Source[]
  busy: boolean
  onError: (e: unknown) => void
}) {
  const f = useFrame()
  useEffect(() => {
    if (!busy && player.current) player.current.draw(p, assets, f).catch(onError)
  }, [player, p, assets, f, busy, onError])
  return null
}

function Transport({
  total,
  busy,
  mode,
  seek,
  play,
}: {
  total: number
  busy: boolean
  mode: string
  seek: (f: number) => void
  play: (record?: boolean) => void
}) {
  const f = useFrame()
  return (
    <nav className="transport">
      <div className="transport-time">
        <code>
          {time(f)} / {time(total)}
        </code>
      </div>
      <div className="transport-controls">
        <button
          type="button"
          title="Previous frame"
          disabled={busy || !f}
          onClick={() => seek(f - 1)}
        >
          <StepBack />
        </button>
        <button
          type="button"
          className={'play-btn' + (mode === 'Playing' ? ' is-playing' : '')}
          title={mode === 'Playing' ? 'Pause' : 'Play'}
          disabled={!total || (busy && mode !== 'Playing')}
          onClick={() => play()}
        >
          {mode === 'Playing' ? <Pause /> : <Play />}
        </button>
        <button
          type="button"
          title="Next frame"
          disabled={busy || f >= 899}
          onClick={() => seek(f + 1)}
        >
          <StepForward />
        </button>
      </div>
      <div className="transport-right">
        <span>f{f}</span>
        <span>·</span>
        <span>{total}f total</span>
      </div>
    </nav>
  )
}

function ClipFrameBridge({
  selected,
  video,
  mask,
  blocked,
  stroke,
  edit,
  roto,
}: {
  selected: Clip
  video?: Source
  mask?: Extract<Clip, { kind: 'media' }>['mask']
  blocked: boolean
  stroke: (sourceFrame: number, alpha?: Uint8ClampedArray) => void
  edit: (q: Command) => void
  roto: (full: boolean, manual: boolean) => void
}) {
  const f = useFrame()
  const sourceFrame = selected.sourceIn + f - selected.start
  return (
    <>
      {video && (
        <CollapsibleSection
          title="Mask"
          icon={<ScanFace style={{ width: 13, height: 13 }} />}
          meta={mask ? mask.mode : 'None'}
        >
          {mask ? (
            <>
              <Field
                label="Feather px"
                unit="px"
                value={mask.featherPx}
                change={(v) =>
                  edit({
                    op: 'updateMask',
                    clipId: selected.id,
                    values: { featherPx: +v },
                  })
                }
              />
              <div className="insp-actions-row">
                <button
                  type="button"
                  aria-pressed={mask.invert}
                  onClick={() =>
                    edit({
                      op: 'updateMask',
                      clipId: selected.id,
                      values: { invert: !mask.invert },
                    })
                  }
                >
                  Invert
                </button>
                <button
                  type="button"
                  onClick={() =>
                    edit({
                      op: 'updateMask',
                      clipId: selected.id,
                      values: {
                        mode:
                          mask.mode === 'foreground'
                            ? 'background'
                            : 'foreground',
                      },
                    })
                  }
                >
                  {mask.mode}
                </button>
              </div>
              <button
                type="button"
                className="danger"
                onClick={() => edit({ op: 'removeMask', clipId: selected.id })}
              >
                <Trash2 style={{ width: 12, height: 12 }} /> Remove mask
              </button>
              {!blocked && f >= selected.start && f < end(selected) && (
                <Brush
                  key={sourceFrame}
                  m={mask}
                  f={sourceFrame}
                  blob={video.blob}
                  save={(alpha) => stroke(sourceFrame, alpha)}
                />
              )}
            </>
          ) : (
            <div className="insp-actions-row">
              <button
                type="button"
                className="primary"
                onClick={() => roto(false, false)}
              >
                Isolate person
              </button>
              <button type="button" onClick={() => roto(false, true)}>
                Manual ellipse
              </button>
            </div>
          )}
        </CollapsibleSection>
      )}
      <Animation c={selected} f={f} edit={edit} />
    </>
  )
}

function AgentBridge({
  s,
  selected,
  draft,
  preview,
  review,
  approve,
  revert,
  canRevert,
  disabled,
  generateMask,
  registerAssets,
  onStatus,
}: {
  s: Session
  selected?: Clip
  draft?: Draft
  preview: boolean
  review: (d?: Draft, show?: boolean) => void
  approve: (fork?: string, author?: string) => void
  revert: () => void
  canRevert: boolean
  disabled: boolean
  generateMask: (
    clip: Clip,
    video: Source,
    manual: boolean,
    signal: AbortSignal,
  ) => Promise<Source>
  registerAssets: (newAssets: Source[]) => void
  onStatus: (msg: string) => void
}) {
  const f = useFrame()
  return (
    <Panel
      {...{
        s,
        selected,
        playheadFrame: f,
        draft,
        preview,
        review,
        approve,
        revert,
        canRevert,
        disabled,
        generateMask,
        registerAssets,
        onStatus,
      }}
    />
  )
}

function Workspace({
  s,
  set,
  msg,
  M,
}: {
  s: Session
  set: React.Dispatch<React.SetStateAction<Session | undefined>>
  msg: string
  M: (m: string) => void
}) {
  const [repoOpen, openRepo] = useState(false)
  const [view, show] = useState<Revision>()
  const [leftCollapsed, setLeftCollapsed] = useState(false)
  const [rightCollapsed, setRightCollapsed] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [exportRes, setExportRes] = useState<'720p' | '1080p'>('720p')
  const monitorRef = useRef<HTMLElement>(null)

  function run(fn: () => Promise<Session>) {
    if (draft) return
    if (player.current?.running) player.current.stop()
    void task('Updating history', async () => {
      const next = await fn()
      set(next)
      show(undefined)
      update({
        id: '',
        f: Math.min(getFrame(), Math.max(0, duration(next.rev.snapshot) - 1)),
      })
      M(next.branch.name + ' · ' + next.rev.label)
    })
  }

  const [draft, D] = useState<Draft>(),
    [preview, V] = useState(false),
    [right, R] = useState('Inspector')
  const { rev, assets, branch } = s,
    p = view?.snapshot ?? (preview && draft ? draft.snapshot : rev.snapshot)

  function review(d?: Draft, show = false) {
    D(d)
    V(show)
  }

  function approve(fork?: string, author = 'agent-local') {
    if (!draft || draft.base !== rev.id) {
      M('Stale draft. Discard and rebuild.')
      return
    }
    void task('Saving', async () => {
      const result = applyBatch(rev.snapshot, draft.batch, assets)
      set(
        await save(
          s,
          revision(
            result.snapshot,
            [draft.base],
            draft.batch,
            'Local edit plan',
            author,
          ),
          fork,
        ),
      )
      review()
      R('Inspector')
      M('Applied as one revision')
    })
  }

  const id = useUI((st) => st.id),
    mode = useUI((st) => st.mode),
    selected = p.clips.find((c) => c.id === id),
    total = duration(p),
    busy = !!mode,
    blocked = busy || !!draft || !!view

  const canvas = useRef<HTMLCanvasElement>(null),
    player = useRef<Player | null>(null),
    picker = useRef<HTMLInputElement>(null)
  const job = useRef<AbortController | null>(null)

  const video =
    selected?.kind === 'media'
      ? assets.find((a) => a.id === selected.assetId && a.kind === 'video')
      : undefined
  const mask = selected?.kind === 'media' ? selected.mask : undefined

  async function generateMaskForAgent(
    clip: Clip,
    vid: Source,
    manual: boolean,
    signal: AbortSignal,
  ) {
    if (useUI.getState().mode) throw Error('Wait for the current task to finish')
    const controller = (job.current = new AbortController())
    const onAbort = () => controller.abort()
    signal.addEventListener('abort', onAbort, { once: true })
    update({ mode: 'Masking' })
    try {
      const asset = await generatePersonMask(
        clip,
        vid,
        controller.signal,
        M,
        manual,
      )
      controller.signal.throwIfAborted()
      return asset
    } finally {
      signal.removeEventListener('abort', onAbort)
      job.current = null
      update({ mode: '' })
    }
  }

  function roto(full: boolean, manual: boolean) {
    void task('Masking', async () => {
      if (!video || !selected || mask)
        throw Error('Select an unmasked video first')
      if (
        full &&
        (selected.trackId !== 'V1' ||
          selected.effects.length ||
          selected.keyframes.length ||
          selected.duration < 2 ||
          p.clips.some(
            (c) =>
              ['V2', 'V3'].includes(c.trackId) &&
              end(c) > selected.start &&
              c.start < end(selected),
          ))
      )
        throw Error(
          'Use a plain V1 video and clear V2 and V3 for the composite.',
        )
      const controller = (job.current = new AbortController())
      const asset = await generatePersonMask(
        selected,
        video,
        controller.signal,
        M,
        manual,
      )
      controller.signal.throwIfAborted()
      const d = composite(selected, p, assets, rev.id, asset, full)
      set({ ...s, assets: [...assets, asset] })
      review(d, true)
      R('Agent')
    })
  }

  function stroke(sourceFrame: number, alpha?: Uint8ClampedArray) {
    if (!mask || blocked) return
    void task('Saving', async () => {
      const asset = await correct(mask, sourceFrame, alpha)
      const next = { ...s, assets: [...assets, asset] }
      const batch: Command[] = [
        {
          op: 'updateMask',
          clipId: id,
          values: { correctionAssetId: asset.id },
        },
      ]
      set(
        await save(
          next,
          revision(
            applyBatch(p, batch, next.assets).snapshot,
            [rev.id],
            batch,
            'Correct frame ' + sourceFrame,
          ),
        ),
      )
      M('Saved correction · source frame ' + sourceFrame)
    })
  }

  const [tab, T] = useState('Media')

  function error(e: unknown) {
    M(e instanceof Error ? e.message : String(e))
  }

  useEffect(() => {
    const engine = (player.current = new Player(canvas.current!))
    engine.draw(p, assets, getFrame()).catch(error)
    function hidden() {
      if (document.hidden && engine.running) {
        engine.stop()
        M('Playback or recording interrupted by hidden tab')
      }
    }
    document.addEventListener('visibilitychange', hidden)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      engine.dispose()
    }
  }, [])

  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  async function task(name: string, fn: () => Promise<void>) {
    if (useUI.getState().mode) return
    update({ mode: name })
    try {
      await fn()
    } catch (e) {
      error(e)
    } finally {
      update({ mode: '' })
    }
  }

  function commit(q: Command[] | 'undo' | 'redo') {
    if (view) return
    if (draft) {
      M('Apply or discard the draft first')
      return
    }
    void task('Saving', async () => {
      const next = await save(
        s,
        typeof q === 'string'
          ? q
          : revision(applyBatch(p, q, assets).snapshot, [rev.id], q, q[0].op),
      )
      set(next)
      M(next.rev.label + ' · saved locally')
    })
  }

  const edit = (q: Command) => commit([q])

  function add(a?: Source) {
    const trackId = a?.kind === 'audio' ? 'A1' : a ? 'V1' : 'V2'
    const start = a
      ? Math.max(0, ...p.clips.filter((c) => c.trackId === trackId).map(end))
      : getFrame()
    const clip = makeClip(
      uuid(),
      trackId,
      start,
      a?.durationFrames ?? 90,
      a?.id,
    )
    edit({ op: 'insertClip', clip })
    update({ id: clip.id, f: Math.min(899, start) })
  }

  function ingest(files: File[]) {
    void task('Importing', async () => {
      const list = [...assets]
      for (const file of files) {
        const a = await probe(file)
        await storeSource(a)
        list.push(a)
        set({ ...s, assets: [...list] })
        M('Imported ' + a.name)
      }
      T('Media')
      setLeftCollapsed(false)
    })
  }

  function seek(frame: number) {
    if (mode === 'Playing') player.current!.stop()
    if (!busy || mode === 'Playing')
      update({ f: Math.min(899, Math.max(0, frame)) })
  }

  function play(record = false) {
    if (mode === 'Playing') {
      player.current!.stop()
      return
    }
    if (!total) return
    const curF = getFrame()
    void task(record ? 'Recording' : 'Playing', async () => {
      try {
        const result = await player.current!.run(
          p,
          assets,
          record || curF >= total - 1 ? 0 : curF,
          record,
          (frame) => update({ f: frame }),
          record ? { resolution: exportRes } : undefined,
        )
        if (result) {
          const { blob, elapsed, skipped, corrections } = result
          download(
            blob,
            branch.name +
              '-' +
              rev.id.slice(0, 8) +
              (blob.type.includes('mp4') ? '.mp4' : '.webm'),
          )
          M(
            'Recorded ' +
              (elapsed / 1000).toFixed(2) +
              's · ' +
              skipped +
              ' skipped timeline frames · ' +
              corrections +
              ' drift corrections',
          )
        }
      } finally {
        if (record) update({ f: curF })
      }
    })
  }

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (repoOpen) return
      if (
        (e.target as Element).closest('textarea,input,select,[contenteditable]')
      )
        return
      const curF = getFrame()
      if (e.code === 'Space') {
        e.preventDefault()
        play()
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        seek(curF + (e.key === 'ArrowLeft' ? -1 : 1))
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey ? branch.redo.length : rev.parents.length)
          commit(e.shiftKey ? 'redo' : 'undo')
      } else if (selected && e.key === 'Delete')
        edit({ op: 'removeClip', clipId: id })
      else if (
        selected &&
        e.key.toLowerCase() === 's' &&
        !e.ctrlKey &&
        !e.metaKey
      )
        edit({
          op: 'splitClip',
          clipId: id,
          timelineFrame: curF,
          rightClipId: uuid(),
        })
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  function toggleFullscreen() {
    if (!monitorRef.current) return
    if (document.fullscreenElement) {
      void document.exitFullscreen()
    } else {
      void monitorRef.current.requestFullscreen().catch(() => {})
    }
  }

  const userAssets = assets.filter((a) => a.kind !== 'mask')
  const mainClass =
    'workspace-main' +
    (leftCollapsed ? ' left-collapsed' : '') +
    (rightCollapsed ? ' right-collapsed' : '')

  const railTabs = [
    { id: 'Media', icon: Film },
    { id: 'Effects', icon: Wand2 },
    { id: 'Titles', icon: Type },
  ] as const

  const rightTabs = [
    { id: 'Inspector', icon: SlidersHorizontal },
    { id: 'Agent', icon: Sparkles },
    { id: 'History', icon: HistoryIcon },
  ] as const

  return (
    <>
      <PreviewSync
        player={player}
        p={p}
        assets={assets}
        busy={busy}
        onError={error}
      />

      <header className="topbar">
        <div className="topbar-group">
          <div className="brand">
            <BrandMark />
            <span className="brand-wordmark">
              L <span>CUT</span>
            </span>
          </div>
          <span className="v-divider" />
          <div className="project-title-wrap">
            <span className="project-name">{p.name}</span>
            <span className={'save-badge' + (mode ? ' is-busy' : '')}>
              <span className="status-dot" />
              {mode || 'Saved locally'}
            </span>
          </div>
          <span className="v-divider" />
          <div className="branch-select-wrap">
            <GitBranch />
            <select
              aria-label="Current branch"
              disabled={busy || !!draft}
              value={branch.name}
              onChange={(e) => {
                const name = e.target.value
                run(() => checkout(s, name))
              }}
            >
              {s.refs.map((b) => (
                <option key={b.name}>{b.name}</option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={blocked}
            onClick={() => openRepo(true)}
            title="Open repository & collaboration"
          >
            <GitFork /> Repository
          </button>
          {workspace === 'demo' && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  await clearWorkspace('demo')
                  location.assign(address('demo'))
                }}
                title="Reset demo project without affecting other projects"
              >
                <RotateCcw style={{ width: 12, height: 12 }} /> Reset demo
              </button>
              <button
                type="button"
                className="ghost"
                disabled={busy}
                onClick={() => location.assign(address(''))}
                title="Return to home workspace"
              >
                Exit demo
              </button>
            </>
          )}
        </div>

        <div className="topbar-group">
          <div className="topbar-btn-group">
            <button
              type="button"
              className="icon-btn"
              title="Undo"
              disabled={blocked || !rev.parents.length}
              onClick={() => commit('undo')}
            >
              <Undo2 />
            </button>
            <button
              type="button"
              className="icon-btn"
              title="Redo"
              disabled={blocked || !branch.redo.length}
              onClick={() => commit('redo')}
            >
              <Redo2 />
            </button>
          </div>
          <span className="v-divider" />
          <div className="topbar-btn-group">
            <button
              type="button"
              className="icon-btn ghost"
              title={leftCollapsed ? 'Show browser panel' : 'Hide browser panel'}
              onClick={() => setLeftCollapsed(!leftCollapsed)}
            >
              {leftCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </button>
            <button
              type="button"
              className="icon-btn ghost"
              title={
                rightCollapsed ? 'Show inspector panel' : 'Hide inspector panel'
              }
              onClick={() => setRightCollapsed(!rightCollapsed)}
            >
              {rightCollapsed ? <PanelRightOpen /> : <PanelRightClose />}
            </button>
          </div>
          <span className="v-divider" />
          <input
            ref={picker}
            hidden
            type="file"
            multiple
            accept="video/*,audio/*,image/*"
            onChange={(e) => {
              ingest(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => picker.current?.click()}
          >
            <Upload /> Import
          </button>
          <select
            aria-label="Export resolution"
            title="Export resolution"
            disabled={busy}
            value={exportRes}
            onChange={(e) => setExportRes(e.target.value as '720p' | '1080p')}
            style={{ width: 76, fontFamily: 'var(--font-mono)', fontSize: 11 }}
          >
            <option value="720p">720p</option>
            <option value="1080p">1080p</option>
          </select>
          <button
            type="button"
            className="primary"
            disabled={
              !!view || !!draft || (busy && mode !== 'Recording') || !total
            }
            onClick={() => {
              if (mode === 'Recording') {
                player.current!.stop()
                M('Recording cancelled')
              } else play(true)
            }}
          >
            <Download />
            {mode === 'Recording' ? 'Cancel recording' : 'Export'}
          </button>
        </div>
      </header>

      {repoOpen && (
        <Repository
          s={s}
          close={() => openRepo(false)}
          update={(next) => {
            set(next)
            update({
              id: '',
              f: Math.min(
                getFrame(),
                Math.max(0, duration(next.rev.snapshot) - 1),
              ),
            })
            M(next.branch.name + ' · ' + next.rev.label)
          }}
        />
      )}

      <main className={mainClass}>
        <nav className="left-rail" aria-label="Workspace sections">
          {railTabs.map(({ id: t, icon: Icon }) => (
            <button
              type="button"
              key={t}
              className="rail-btn"
              title={t}
              aria-pressed={!leftCollapsed && tab === t}
              onClick={() => {
                T(t)
                setLeftCollapsed(false)
              }}
            >
              <Icon />
              <span>{t}</span>
            </button>
          ))}
        </nav>

        {!leftCollapsed && (
          <aside
            className="panel"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              ingest(Array.from(e.dataTransfer.files))
            }}
          >
            <div className="panel-header">
              <span className="panel-title">{tab}</span>
              <span className="panel-meta">
                {tab === 'Media'
                  ? `${userAssets.length} items`
                  : tab === 'Effects'
                    ? `${kinds.length} filters`
                    : 'Overlay'}
              </span>
            </div>

            <div className="panel-body">
              {tab === 'Effects' ? (
                <div className="effect-grid">
                  {kinds.map((t) => (
                    <button
                      type="button"
                      className="effect-item"
                      key={t}
                      disabled={blocked || !selected}
                      onClick={() => edit(addEffect(id, t))}
                    >
                      <span>{t}</span>
                      <span className="panel-meta">
                        {selected ? '+ Apply' : 'Select clip'}
                      </span>
                    </button>
                  ))}
                  {!selected && (
                    <p style={{ marginTop: 4 }}>
                      Select a clip on the timeline to apply an effect.
                    </p>
                  )}
                </div>
              ) : tab === 'Titles' ? (
                <div className="title-preset-card">
                  <div className="title-preview-box">L CUT</div>
                  <button
                    type="button"
                    className="primary"
                    style={{ width: '100%' }}
                    disabled={blocked}
                    onClick={() => add()}
                  >
                    Add title at playhead
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    className="drop"
                    disabled={busy}
                    onClick={() => picker.current?.click()}
                  >
                    <Upload style={{ width: 16, height: 16, color: 'var(--accent)' }} />
                    <span>Drop files or browse</span>
                    <span className="drop-sub">Video, audio, or image · max 30s</span>
                  </button>

                  {workspace !== 'demo' && !userAssets.length && (
                    <div className="demo-cta-card">
                      <div className="sys-kv">
                        <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                          Instant sample workspace
                        </span>
                        <span>4.5s</span>
                      </div>
                      <p>
                        Loads synthetic moving-subject footage, audio score, and baseline commit in an isolated demo workspace.
                      </p>
                      <button
                        type="button"
                        className="primary"
                        disabled={busy}
                        onClick={() => location.assign(address('demo'))}
                      >
                        <Sparkles style={{ width: 13, height: 13 }} />
                        Try Demo Project
                      </button>
                    </div>
                  )}

                  <div className="asset-list">
                    {userAssets.map((a) => (
                      <div className="asset" key={a.id}>
                        {a.thumb ? (
                          <div className="asset-thumb-wrap">
                            <img src={a.thumb} alt="" />
                            <span className="asset-kind-badge">{a.kind}</span>
                            <span className="asset-badge">
                              {a.durationFrames
                                ? (a.durationFrames / 30).toFixed(2) + 's'
                                : 'Still'}
                            </span>
                          </div>
                        ) : (
                          <div className="asset-audio-placeholder">
                            <Music style={{ width: 16, height: 16 }} />
                          </div>
                        )}
                        <div className="asset-name">{a.name}</div>
                        <div className="asset-meta">
                          {a.width ? a.width + ' × ' + a.height : 'Audio'} ·{' '}
                          {a.durationFrames
                            ? (a.durationFrames / 30).toFixed(2) + 's'
                            : 'Still'}
                        </div>
                        <button
                          type="button"
                          disabled={blocked}
                          onClick={() => add(a)}
                        >
                          Add to timeline
                        </button>
                      </div>
                    ))}
                  </div>

                  <details className="sys-details">
                    <summary>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <FileJson style={{ width: 13, height: 13 }} /> Project
                        manifest
                      </span>
                    </summary>
                    <div className="sys-details-body">
                      <p>Metadata only. Keep original media separately.</p>
                      <button
                        type="button"
                        onClick={() =>
                          download(
                            new Blob([
                              JSON.stringify({
                                rev,
                                assets: assets.map(
                                  ({ blob, thumb, ...meta }) => meta,
                                ),
                              }),
                            ]),
                            'manifest.json',
                          )
                        }
                      >
                        Download JSON
                      </button>
                    </div>
                  </details>
                </>
              )}
            </div>
          </aside>
        )}

        <section className="monitor" ref={monitorRef}>
          <div className="monitor-bar">
            <div className="monitor-title-group">
              <span className="panel-title">Program</span>
              {view && (
                <span className="monitor-pill is-view">
                  View · {view.id.slice(0, 8)}
                </span>
              )}
              {draft && (
                <span className="monitor-pill">
                  {preview ? 'Draft' : 'Original'}
                </span>
              )}
            </div>
            <div className="monitor-title-group">
              <span className="monitor-specs">1280 × 720 · 30 fps</span>
              <button
                type="button"
                className="icon-btn ghost"
                title={fullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
                onClick={toggleFullscreen}
              >
                {fullscreen ? <Minimize2 /> : <Maximize2 />}
              </button>
            </div>
          </div>

          <div className="monitor-stage">
            <canvas ref={canvas} width={1280} height={720} />
          </div>

          <Transport
            total={total}
            busy={busy}
            mode={mode}
            seek={seek}
            play={play}
          />
        </section>

        {!rightCollapsed && (
          <aside className="panel">
            <div className="panel-tabs">
              {rightTabs.map(({ id: t, icon: Icon }) => (
                <button
                  type="button"
                  key={t}
                  aria-pressed={right === t}
                  disabled={(!!draft && t === 'History') || busy}
                  onClick={() => {
                    if (t !== 'History') show(undefined)
                    R(t)
                  }}
                >
                  <Icon style={{ width: 13, height: 13 }} />
                  {t}
                </button>
              ))}
            </div>

            <div className="panel-body">
              {right === 'History' ? (
                <History
                  key={branch.name + rev.id}
                  {...{ s, run, show, view, busy }}
                />
              ) : right === 'Agent' ? (
                <AgentBridge
                  s={s}
                  selected={selected}
                  draft={draft}
                  preview={preview}
                  review={review}
                  approve={approve}
                  revert={() => commit('undo')}
                  canRevert={
                    !blocked &&
                    rev.parents.length > 0 &&
                    rev.author.startsWith('agent-')
                  }
                  disabled={busy}
                  generateMask={generateMaskForAgent}
                  registerAssets={(newAssets) =>
                    set((prev) => {
                      if (!prev) return prev
                      const seen = new Set(prev.assets.map((a) => a.id))
                      const fresh = newAssets.filter((a) => !seen.has(a.id))
                      return fresh.length
                        ? { ...prev, assets: [...prev.assets, ...fresh] }
                        : prev
                    })
                  }
                  onStatus={M}
                />
              ) : selected ? (
                <fieldset
                  className="inspector-stack"
                  key={rev.id + id}
                  disabled={blocked}
                >
                  <div className="inspector-header-card">
                    <span className="inspector-clip-name">
                      {selected.kind === 'title'
                        ? selected.title.text
                        : assets.find((a) => a.id === selected.assetId)?.name ??
                          selected.id}
                    </span>
                    <span className="inspector-clip-meta">
                      {selected.trackId} · {(selected.duration / 30).toFixed(2)}s
                    </span>
                  </div>

                  <Inspector c={selected} edit={edit} />

                  <ClipFrameBridge
                    selected={selected}
                    video={video}
                    mask={mask}
                    blocked={blocked}
                    stroke={stroke}
                    edit={edit}
                    roto={roto}
                  />
                </fieldset>
              ) : (
                <div className="empty-state">
                  <SlidersHorizontal
                    style={{ width: 18, height: 18, color: 'var(--text-disabled)' }}
                  />
                  <p>Select a clip to edit its properties.</p>
                </div>
              )}

              <Probe />
            </div>
          </aside>
        )}
      </main>

      <Timeline
        {...{
          p,
          assets,
          useFrame,
          getFrame,
          selected,
          select,
          seek,
          edit,
          disabled: blocked,
        }}
      />

      <footer className="statusbar">
        <div className="statusbar-left" role="status">
          {mode === 'Masking' && (
            <button
              type="button"
              style={{ height: 18, padding: '0 6px', fontSize: 10.5 }}
              onClick={() => job.current?.abort()}
            >
              Cancel mask
            </button>
          )}
          <span>{msg}</span>
        </div>
        <div className="statusbar-right">
          <span>
            <span className="kbd">Space</span> Play
          </span>
          <span>
            <span className="kbd">S</span> Split
          </span>
          <span>
            <span className="kbd">←/→</span> Frame
          </span>
          <span>
            <span className="kbd">Del</span> Remove
          </span>
        </div>
      </footer>
    </>
  )
}

function CollapsibleSection({
  title,
  icon,
  meta,
  defaultOpen = true,
  children,
}: {
  title: string
  icon?: React.ReactNode
  meta?: string
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="insp-section">
      <button
        type="button"
        className="insp-section-head"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="insp-section-head-left">
          {open ? <ChevronDown /> : <ChevronRight />}
          {icon}
          {title}
        </span>
        {meta && <span className="panel-meta">{meta}</span>}
      </button>
      {open && <div className="insp-section-body">{children}</div>}
    </div>
  )
}

function time(f: number) {
  return [0, Math.floor(f / 1800), Math.floor(f / 30) % 60, f % 30]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}

export function Field({
  label,
  value,
  unit,
  change,
}: {
  label: string
  value: number | string
  unit?: string
  change: (v: string) => void
}) {
  const inputId = useId()
  return (
    <div className="insp-row">
      <label className="insp-label" htmlFor={inputId}>
        {label}
      </label>
      <div className={'insp-input-wrap' + (!unit ? ' no-unit' : '')}>
        <input
          id={inputId}
          type={typeof value === 'number' ? 'number' : 'text'}
          step="any"
          defaultValue={value}
          onKeyDown={(e) => {
            if (e.key === 'Escape') e.currentTarget.value = String(value)
            if (['Enter', 'Escape'].includes(e.key)) e.currentTarget.blur()
          }}
          onBlur={(e) => {
            const v = e.target.value
            e.target.value = String(value)
            if (v && v !== String(value)) change(v)
          }}
        />
        {unit && (
          <span className="insp-unit" aria-hidden="true">
            {unit}
          </span>
        )}
      </div>
    </div>
  )
}

function Inspector({ c, edit }: { c: Clip; edit: (q: Command) => void }) {
  const clipId = c.id
  const transformUnits: Record<string, string | undefined> = {
    x: 'px',
    y: 'px',
    scale: '×',
    rotation: '°',
  }

  return (
    <>
      {c.kind === 'title' && (
        <CollapsibleSection
          title="Title"
          icon={<Type style={{ width: 13, height: 13 }} />}
        >
          <Field
            label="Text"
            value={c.title.text}
            change={(text) =>
              edit({ op: 'setTitle', clipId, values: { text } })
            }
          />
          <Field
            label="Color"
            value={c.title.color}
            change={(color) =>
              edit({ op: 'setTitle', clipId, values: { color } })
            }
          />
          <Field
            label="Size"
            unit="px"
            value={c.title.fontSize}
            change={(fontSize) =>
              edit({ op: 'setTitle', clipId, values: { fontSize: +fontSize } })
            }
          />
        </CollapsibleSection>
      )}

      <CollapsibleSection
        title="Transform"
        icon={<Move style={{ width: 13, height: 13 }} />}
      >
        {(['x', 'y', 'scale', 'rotation'] as const).map((k) => (
          <Field
            key={k}
            label={k}
            unit={transformUnits[k]}
            value={c.transform[k]}
            change={(v) =>
              edit({ op: 'setTransform', clipId, values: { [k]: +v } })
            }
          />
        ))}
        <button
          type="button"
          onClick={() =>
            edit({ op: 'setTransform', clipId, values: defaults })
          }
        >
          <RotateCcw style={{ width: 12, height: 12 }} /> Reset transform
        </button>
      </CollapsibleSection>

      <CollapsibleSection
        title="Opacity"
        icon={<Eye style={{ width: 13, height: 13 }} />}
        meta={Math.round(c.transform.opacity * 100) + '%'}
      >
        <Field
          label="opacity"
          value={c.transform.opacity}
          change={(v) =>
            edit({ op: 'setTransform', clipId, values: { opacity: +v } })
          }
        />
      </CollapsibleSection>

      {c.kind === 'media' && (
        <CollapsibleSection
          title="Audio"
          icon={
            c.muted ? (
              <VolumeX style={{ width: 13, height: 13 }} />
            ) : (
              <Volume2 style={{ width: 13, height: 13 }} />
            )
          }
          meta={c.muted ? 'Muted' : `${c.gainDb} dB`}
        >
          <Field
            label="Gain dB"
            unit="dB"
            value={c.gainDb}
            change={(v) =>
              edit({ op: 'setAudio', clipId, values: { gainDb: +v } })
            }
          />
          <button
            type="button"
            aria-pressed={c.muted}
            onClick={() =>
              edit({ op: 'setAudio', clipId, values: { muted: !c.muted } })
            }
          >
            {c.muted ? <VolumeX /> : <Volume2 />}
            Mute
          </button>
        </CollapsibleSection>
      )}
    </>
  )
}
