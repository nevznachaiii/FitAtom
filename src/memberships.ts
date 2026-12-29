import { clubName, format, isFrozenOn, time, passStatus, useCenter, type Client, type Database, type Pass, type Visit } from './model'

export type DemoClock = { startedAt: number; now: number; reset: () => void }
export type DemoTimer = { leftMs: number; totalMs: number; deadline: number; repeat?: boolean; cycle?: number; restartInMs?: number }
export type Entry = {pass:Pass; name:string; status:ReturnType<typeof passStatus>; left:number; visits:Visit[]; demoTimer?:DemoTimer}
export type Row = {client:Client; entries:Entry[]}
export const current = (e:Entry) => e.status!=='Истёк' && e.status!=='Использован'
export const active = (e:Entry) => e.status==='Активен'
export const overdueLeft = (e:Entry) => e.status==='Истёк' && e.pass.quota!==null && e.left>0 ? e.left : 0
export const canCheckIn = (e:Entry) => active(e) || overdueLeft(e)>0
const priority = (e:Entry) => active(e)?0:current(e)?1:2

const DEMO_TIMERS: Record<number, { minutes: number; repeat?: boolean }> = {
  10019: { minutes: 1, repeat: true },
  10018: { minutes: 2 },
  10017: { minutes: 3 },
}
const DEMO_REPEAT_PAUSE_MS = 6_000

export function formatCountdown(ms: number) {
  const sec = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export function formatClockTime(ms: number) {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

function computeDemoTimer(clientId: number, clock: DemoClock): DemoTimer | undefined {
  const cfg = DEMO_TIMERS[clientId]
  if (!cfg) return undefined
  const activeMs = cfg.minutes * 60_000
  if (cfg.repeat) {
    const period = activeMs + DEMO_REPEAT_PAUSE_MS
    const elapsed = Math.max(0, clock.now - clock.startedAt)
    const cycle = Math.floor(elapsed / period) + 1
    const inCycle = elapsed % period
    const cycleStart = clock.startedAt + (cycle - 1) * period
    const deadline = cycleStart + activeMs
    if (inCycle < activeMs) {
      return { leftMs: deadline - clock.now, totalMs: activeMs, deadline, repeat: true, cycle }
    }
    return { leftMs: 0, totalMs: activeMs, deadline, repeat: true, cycle, restartInMs: cycleStart + period - clock.now }
  }
  const deadline = clock.startedAt + activeMs
  return { leftMs: Math.max(0, deadline - clock.now), totalMs: activeMs, deadline }
}

// Index the snapshot once, including visits on expired passes for the journal.
export function buildRows(db:Database, today:string, demoClock?:DemoClock, includeArchived=false) {
  const visits = new Map<number,Visit[]>()
  for (const v of db.visits) {
    if (!visits.has(v.pass)) visits.set(v.pass,[])
    visits.get(v.pass)!.push(v)
  }
  const byClient = new Map<number,Entry[]>()
  const names = new Map(db.clubs.map(c=>[c.id,c.name]))
  for (const pass of db.passes) {
    const log=visits.get(pass.id)??[]
    const left=pass.quota===null?Infinity:Math.max(0,pass.quota-log.length)
    const name=pass.club===null?'Спортзал':names.get(pass.club)??'Группа'
    const demoTimer=demoClock&&!isFrozenOn(pass,today)&&pass.start===today&&pass.finish===today
      ?computeDemoTimer(pass.client,demoClock)
      :undefined
    let status: ReturnType<typeof passStatus> = passStatus(pass,today,left)
    if (demoTimer && status==='Активен' && demoTimer.leftMs<=0) status='Истёк'
    if (!byClient.has(pass.client)) byClient.set(pass.client,[])
    byClient.get(pass.client)!.push({pass,name,left,status,visits:log,demoTimer})
  }
  return db.clients.filter(client=>includeArchived||client.active!==0).map(client=>{
    const entries=byClient.get(client.id)??[]
    entries.sort((a,b)=>priority(a)-priority(b)||Number(!!a.pass.club)-Number(!!b.pass.club)||
      (current(a)?a.pass.start.localeCompare(b.pass.start):b.pass.finish.localeCompare(a.pass.finish)))
    return {client,entries}
  })
}

export function useUndoVisit() {
  const {db,open}=useCenter()
  return (v:Visit)=>{
    const lesson=db.lessons.find(l=>l.id===v.lesson)
    const pass=db.passes.find(p=>p.id===v.pass)!
    const client=db.clients.find(c=>c.id===pass.client)!
    const name=lesson?.name??clubName(db,pass.club)
    const when=format(v.day)+' · '+time(v.recorded)
    open({kind:'confirm',title:'Отменить посещение?',
      message:client.name+' · '+name+' · '+when+'. Отметка будет удалена из журнала.'+(pass.quota?' Занятие вернётся в абонемент.':''),
      button:'Отменить посещение',command:{type:'undo_visit',id:v.id},success:'Посещение отменено'})
  }
}
