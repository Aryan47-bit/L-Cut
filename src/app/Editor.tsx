import { Repository } from '../repo/Repository'
import { GitFork } from 'lucide-react'
import { History } from '../history/History'
import { checkout, type Revision } from '../persistence/store'
import { composite } from '../agent/composite'
import { generatePersonMask, correct } from '../roto/masks'
import { Brush } from '../roto/Brush'
import { Panel } from '../agent/Panel'
import type { Draft } from '../agent/planner'
import { Animation, kinds, addEffect } from '../ui/Animation'
import { useEffect, useState, useRef } from 'react'
import { create } from 'zustand'
import { Play, Pause, Undo2, Redo2, StepBack, StepForward } from 'lucide-react'
import {
  applyBatch,
  duration,
  end,
  makeClip,
  defaults,
  type Command,
  type Clip,
} from '../domain/editor'
import {
  load,
  save,
  revision,
  storeSource,
  uuid,
  type Session,
  type Source,
} from '../persistence/store'
import { Player } from '../media/player'
import { probe } from '../media/source'
import { Probe } from '../media/probe'
import { download } from '../export/capture'
import { Timeline } from '../ui/Timeline'
const useUI = create(() => ({ f: 0, id: '', mode: '' }))
const update = useUI.setState
const select = (id: string) => update({ id })
export function Editor() {
  const [session, set] = useState<Session>(),
    [msg, M] = useState('Opening local project…')
  useEffect(() => {
    load()
      .then((s) => {
        set(s)
        M('Local storage · keep your originals')
      })
      .catch((e) => M(String(e)))
  }, [])
  return session ? (
    <Workspace s={session} set={set} msg={msg} M={M} />
  ) : (
    <p>{msg}</p>
  )
}
function Workspace({
  s,
  set,
  msg,
  M,
}: {
  s: Session
  set: (s: Session) => void
  msg: string
  M: (m: string) => void
}) {
  const [repoOpen, openRepo] = useState(false)
  const [view, show] = useState<Revision>()
  function run(fn: () => Promise<Session>) {
    if (draft) return
    void task('Updating history', async () => {
      const next = await fn()
      set(next)
      show(undefined)
      update({
        id: '',
        f: Math.min(f, Math.max(0, duration(next.rev.snapshot) - 1)),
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
  function approve(fork?: string) {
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
            'agent-local',
          ),
          fork,
        ),
      )
      review()
      R('Inspector')
      M('Applied as one revision')
    })
  }
  const { f, id, mode } = useUI(),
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
  const sourceFrame = selected ? selected.sourceIn + f - selected.start : 0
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
  function stroke(alpha?: Uint8ClampedArray) {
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
    if (!busy) player.current!.draw(p, assets, f).catch(error)
  }, [p, f, busy])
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
      : f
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
    void task(record ? 'Recording' : 'Playing', async () => {
      try {
        const result = await player.current!.run(
          p,
          assets,
          record || f >= total - 1 ? 0 : f,
          record,
          (frame) => update({ f: frame }),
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
        if (record) update({ f })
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
      if (e.code === 'Space') {
        e.preventDefault()
        play()
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        seek(f + (e.key === 'ArrowLeft' ? -1 : 1))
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
          timelineFrame: f,
          rightClipId: uuid(),
        })
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <>
      <header>
        <strong>L Cut</strong>
        {p.name}
        <small>{mode || 'Saved locally'}</small>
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
        <button disabled={blocked} onClick={() => openRepo(true)}>
          <GitFork /> Repository
        </button>
        <button
          title="Undo"
          disabled={blocked || !rev.parents.length}
          onClick={() => commit('undo')}
        >
          <Undo2 />
        </button>
        <button
          title="Redo"
          disabled={blocked || !branch.redo.length}
          onClick={() => commit('redo')}
        >
          <Redo2 />
        </button>
        <span style={{ flex: 1 }} />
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
        <button disabled={busy} onClick={() => picker.current?.click()}>
          Import
        </button>
        <button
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
          {mode === 'Recording' ? 'Cancel recording' : 'Export'}
        </button>
      </header>
      {repoOpen && (
        <Repository
          s={s}
          close={() => openRepo(false)}
          update={(next) => {
            set(next)
            update({
              id: '',
              f: Math.min(f, Math.max(0, duration(next.rev.snapshot) - 1)),
            })
            M(next.branch.name + ' · ' + next.rev.label)
          }}
        />
      )}
      <main>
        <aside
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            ingest(Array.from(e.dataTransfer.files))
          }}
        >
          <nav>
            {['Media', 'Effects', 'Titles'].map((t) => (
              <button key={t} aria-pressed={tab === t} onClick={() => T(t)}>
                {t}
              </button>
            ))}
          </nav>
          {tab === 'Effects' ? (
            kinds.map((t) => (
              <button
                key={t}
                disabled={blocked || !selected}
                onClick={() => edit(addEffect(id, t))}
              >
                {t}
              </button>
            ))
          ) : tab === 'Titles' ? (
            <button disabled={blocked} onClick={() => add()}>
              Add title at playhead
            </button>
          ) : (
            <>
              <button
                className="drop"
                disabled={busy}
                onClick={() => picker.current?.click()}
              >
                Drop files or browse
              </button>
              {assets
                .filter((a) => a.kind !== 'mask')
                .map((a) => (
                  <div className="asset" key={a.id}>
                    {a.thumb && <img src={a.thumb} alt="" />}
                    {a.name}
                    <p>
                      {a.width ? a.width + ' × ' + a.height : 'Audio'} ·{' '}
                      {a.durationFrames
                        ? (a.durationFrames / 30).toFixed(2) + 's'
                        : 'Still'}
                    </p>
                    <button disabled={blocked} onClick={() => add(a)}>
                      Add to timeline
                    </button>
                  </div>
                ))}
              <details>
                <summary>Project manifest</summary>
                <p>Metadata only. Keep original media separately.</p>
                <button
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
              </details>
            </>
          )}
        </aside>
        <section>
          <nav>
            Program {view && '· ' + view.id.slice(0, 8)}{' '}
            {draft && (preview ? '· Draft' : '· Original')}{' '}
            <small>1280 × 720 · 30 fps</small>
          </nav>
          <canvas ref={canvas} width={1280} height={720} />
          <nav className="transport">
            <code>
              {time(f)} / {time(total)}
            </code>
            <button
              title="Previous frame"
              disabled={busy || !f}
              onClick={() => seek(f - 1)}
            >
              <StepBack />
            </button>
            <button
              title={mode === 'Playing' ? 'Pause' : 'Play'}
              disabled={!total || (busy && mode !== 'Playing')}
              onClick={() => play()}
            >
              {mode === 'Playing' ? <Pause /> : <Play />}
            </button>
            <button
              title="Next frame"
              disabled={busy || f >= 899}
              onClick={() => seek(f + 1)}
            >
              <StepForward />
            </button>
          </nav>
        </section>
        <aside>
          <nav>
            {['Inspector', 'Agent', 'History'].map((t) => (
              <button
                key={t}
                aria-pressed={right === t}
                disabled={(!!draft && t === 'History') || busy}
                onClick={() => {
                  if (t !== 'History') show(undefined)
                  R(t)
                }}
              >
                {t}
              </button>
            ))}
          </nav>
          {right === 'History' ? (
            <History
              key={branch.name + rev.id}
              {...{ s, run, show, view, busy }}
            />
          ) : right === 'Agent' ? (
            <Panel
              {...{
                s,
                selected,
                draft,
                preview,
                review,
                approve,
                roto,
                disabled: busy,
              }}
            />
          ) : selected ? (
            <fieldset key={rev.id + id} disabled={blocked}>
              <Inspector c={selected} edit={edit} />
              {video && (
                <>
                  <h4>Mask</h4>
                  {mask ? (
                    <>
                      <Field
                        label="Feather px"
                        value={mask.featherPx}
                        change={(v) =>
                          edit({
                            op: 'updateMask',
                            clipId: id,
                            values: { featherPx: +v },
                          })
                        }
                      />
                      <button
                        aria-pressed={mask.invert}
                        onClick={() =>
                          edit({
                            op: 'updateMask',
                            clipId: id,
                            values: { invert: !mask.invert },
                          })
                        }
                      >
                        Invert
                      </button>
                      <button
                        onClick={() =>
                          edit({
                            op: 'updateMask',
                            clipId: id,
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
                      <button
                        onClick={() => edit({ op: 'removeMask', clipId: id })}
                      >
                        Remove mask
                      </button>
                      {!blocked && f >= selected.start && f < end(selected) && (
                        <Brush
                          key={sourceFrame}
                          m={mask}
                          f={sourceFrame}
                          blob={video.blob}
                          save={stroke}
                        />
                      )}
                    </>
                  ) : (
                    <>
                      <button onClick={() => roto(false, false)}>
                        Isolate person
                      </button>
                      <button onClick={() => roto(false, true)}>
                        Manual ellipse
                      </button>
                    </>
                  )}
                </>
              )}
              <Animation c={selected} f={f} edit={edit} />
            </fieldset>
          ) : (
            <p>Select a clip to edit its properties.</p>
          )}
          <Probe />
        </aside>
      </main>
      <Timeline
        {...{ p, assets, f, selected, select, seek, edit, disabled: blocked }}
      />
      <footer role="status">
        {mode === 'Masking' && (
          <button onClick={() => job.current?.abort()}>Cancel mask</button>
        )}
        {msg}
      </footer>
    </>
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
  change,
}: {
  label: string
  value: number | string
  change: (v: string) => void
}) {
  return (
    <label>
      {label}
      <input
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
    </label>
  )
}
function Inspector({ c, edit }: { c: Clip; edit: (q: Command) => void }) {
  const clipId = c.id
  return (
    <>
      {c.kind === 'title' && (
        <>
          <h4>Title</h4>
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
            value={c.title.fontSize}
            change={(fontSize) =>
              edit({ op: 'setTitle', clipId, values: { fontSize: +fontSize } })
            }
          />
        </>
      )}
      <h4>Transform</h4>
      {Object.entries(c.transform).map(([k, value]) => (
        <Field
          key={k}
          label={k}
          value={value}
          change={(v) =>
            edit({ op: 'setTransform', clipId, values: { [k]: +v } })
          }
        />
      ))}
      <button
        onClick={() => edit({ op: 'setTransform', clipId, values: defaults })}
      >
        Reset transform
      </button>
      {c.kind === 'media' && (
        <>
          <h4>Audio</h4>
          <Field
            label="Gain dB"
            value={c.gainDb}
            change={(v) =>
              edit({ op: 'setAudio', clipId, values: { gainDb: +v } })
            }
          />
          <button
            aria-pressed={c.muted}
            onClick={() =>
              edit({ op: 'setAudio', clipId, values: { muted: !c.muted } })
            }
          >
            Mute
          </button>
        </>
      )}
    </>
  )
}
