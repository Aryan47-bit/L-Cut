import {end,sample,type Project} from '../domain/editor'
export function resolveRenderPlan(p:Project,f:number){
 return [...p.tracks].sort((a,b)=>a.order-b.order).flatMap(t=>{
 const c=p.clips.find(i=>i.trackId===t.id&&i.start<=f&&end(i)>f)
 if(!c)return []
 const local=f-c.start,tr={...c.transform}
 for(const k of Object.keys(tr) as (keyof typeof tr)[])tr[k]=sample(c,'transform.'+k,local,tr[k])
 return [{c,tr,sourceFrame:c.sourceIn+local,visible:t.visible&&t.kind==='video',gain:t.muted||c.muted||!c.audioEnabled?0:10**(sample(c,'gainDb',local,c.gainDb)/20)}]
 })
}
