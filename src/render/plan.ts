import { end, sample, type Project } from '../domain/editor'
export function resolveRenderPlan(p: Project, f: number) {
  return [...p.tracks]
    .sort((a, b) => a.order - b.order)
    .flatMap((t) => {
      const c = p.clips.find(
        (i) => i.trackId === t.id && i.start <= f && end(i) > f,
      )
      if (!c) return []
      const local = f - c.start,
        tr = { ...c.transform }
      for (const k of Object.keys(tr) as (keyof typeof tr)[])
        tr[k] = sample(c, 'transform.' + k, local, tr[k])
      const filter =
        ['blur', 'brightness', 'contrast', 'saturation']
          .flatMap((type) =>
            c.effects
              .filter((e) => e.type === type && e.enabled)
              .map((e) => {
                const value = sample(
                  c,
                  'effects.' + e.id + '.value',
                  local,
                  e.value,
                )
                return (
                  (type === 'saturation' ? 'saturate' : type) +
                  '(' +
                  value +
                  (type === 'blur' ? 'px' : '') +
                  ')'
                )
              }),
          )
          .join(' ') || 'none'
      return [
        {
          c,
          tr,
          filter,
          sourceFrame: c.sourceIn + local,
          visible: t.visible && t.kind === 'video',
          gain:
            t.muted || c.muted || !c.audioEnabled
              ? 0
              : 10 ** (sample(c, 'gainDb', local, c.gainDb) / 20),
        },
      ]
    })
}
