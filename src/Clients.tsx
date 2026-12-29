import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft, CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Flame, History,
  Pencil, Play, Plus, Printer, ReceiptText, RotateCcw, Snowflake, StickyNote, Trash2, UserRound, UserRoundPlus, Users
} from 'lucide-react'
import { DumbbellLargeIcon } from '@solar-icons/react/bold-duotone/dumbbell-large'
import { MeditationIcon } from '@solar-icons/react/bold-duotone/meditation'
import { Avatar, CheckInButton, Empty, SaleButton, activities, visitTimesLabel } from './ui'
import {
  format, hasPendingFreeze, isFrozenOn, iso, matches, money, parse, payment, shift, time, total, useCenter,
  type Database, type Visit
} from './model'
import {
  active, buildRows, canCheckIn, current, formatClockTime, formatCountdown, overdueLeft, useUndoVisit,
  type DemoClock, type Entry, type Row
} from './memberships'
import './clients.css'

const filters = ['Все', 'Спортзал', 'Группы', 'Без доступа'] as const
type Filter = typeof filters[number]
export function useDirectory(db:Database|undefined, today:string, demo=false) {
  const [query,setQuery]=useState('')
  const [filter,setFilter]=useState<Filter>('Все')
  const [startedAt,setStartedAt]=useState(()=>Date.now())
  const [now,setNow]=useState(()=>Date.now())
  const scroll=useRef(0)
  useEffect(()=>{
    if(!demo||!db)return
    const t=setInterval(()=>setNow(Date.now()),1000)
    return ()=>clearInterval(t)
  },[demo,db])
  const resetDemo=()=> {
    const t=Date.now()
    setStartedAt(t)
    setNow(t)
  }
  const demoClock:DemoClock|undefined=useMemo(
    ()=>demo?{startedAt,now,reset:resetDemo}:undefined,
    [demo,startedAt,now]
  )
  const all=useMemo(()=>db?buildRows(db,today,demoClock):[],[db,today,demoClock])
  const rows=useMemo(()=>all.filter(({client,entries})=>{
    if (!matches(client,query)) return false
    if (filter==='Все') return true
    if (filter==='Без доступа') return !entries.some(active)
    return entries.some(e=>active(e) && (filter==='Спортзал')===(e.pass.club===null))
  }),[all,query,filter])
  useEffect(()=>{
    if(!db){setQuery('');setFilter('Все');scroll.current=0}
  },[db])
  function search(text:string){scroll.current=0;setQuery(text)}
  return {all,rows,query,setQuery:search,filter,setFilter,scroll,demoClock}
}
export type Directory=ReturnType<typeof useDirectory>

const compactDate=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short'})
function dateLabel(date:string,today:string,full=false) {
  if(full)return format(date,'day')+(date.slice(0,4)!==today.slice(0,4)?' '+date.slice(0,4):'')
  if(date.slice(0,4)!==today.slice(0,4))return format(date)
  return compactDate.format(parse(date)).replace(/\.$/,'')
}
function quotaLabel(e:Entry) {
  return e.pass.quota===null?'По сроку':'Осталось '+e.left+' из '+e.pass.quota
}
function demoHint(e:Entry) {
  const t=e.demoTimer!
  if (active(e)) {
    return t.repeat
      ? 'Через '+formatCountdown(t.leftMs)+' · цикл '+t.cycle+' (повтор)'
      : 'Через '+formatCountdown(t.leftMs)+' · до '+formatClockTime(t.deadline)
  }
  if (t.restartInMs!==undefined) {
    return 'Истёк · заново через '+Math.max(1,Math.ceil(t.restartInMs/1000))+' с'
  }
  return 'Истёк в '+formatClockTime(t.deadline)
}
function Access({entries, gym, soon}:{entries:Entry[];gym:boolean;soon:string}) {
  const {today}=useCenter()
  const relevant=entries.filter(e=>(e.pass.club===null)===gym)
  const present=relevant.filter(current)
  if(!relevant.length)return <span className="accessNone">—</span>
  return <span className="accessList">
    {(present.length?present:relevant.slice(0,1)).map(e=>{
      const {pass:p,status,demoTimer}=e
      const frozenNow=isFrozenOn(p,today)
      const frozenSoon=hasPendingFreeze(p,today)
      const overdue=overdueLeft(e)
      const expiring=active(e)&&(e.left===1||p.finish<=soon||(demoTimer!==undefined&&demoTimer.leftMs<=60_000))
      const tone=expiring?'ending':active(e)?'valid':frozenNow?'paused':current(e)?'later':overdue?'burned':'inactive'
      const label=gym?status:e.name
      const expiry=dateLabel(p.finish,today)
      const hint=demoTimer?demoHint(e):
        frozenNow?(p.frozen_until
          ?(gym?'':'Заморожен ')+dateLabel(p.frozen!,today)+' – '+dateLabel(p.frozen_until,today)
          :(gym?'С ':'Заморожен с ')+dateLabel(p.frozen!,today)):
        active(e)?(p.quota===null?'До '+expiry:quotaLabel(e)+' · до '+expiry)+(frozenSoon?' · заморозка с '+dateLabel(p.frozen!,today):''):
        status==='Запланирован'?'С '+dateLabel(p.start,today):
        status==='Использован'?(gym?quotaLabel(e):'Использован'):
        overdue?(gym?'Ост. ':'Истёк '+expiry+' · ост. ')+overdue+' из '+p.quota:
        (gym?'':'Истёк ')+expiry
      return <span className="stack" key={p.id}>
        <span className={'accessTitle '+tone}>
          {frozenNow?<Snowflake size={14}/>:status==='Запланирован'||(demoTimer&&active(e))?<Clock3 size={14}/>:<i/>}
          {label}
        </span>
        <small>{hint}</small>
      </span>
    })}
  </span>
}

const dayForms={one:'день',few:'дня',many:'дней',other:'дней'}
const ruPlural=new Intl.PluralRules('ru')
const daysLabel=(n:number)=>`${n} ${dayForms[ruPlural.select(n) as keyof typeof dayForms]??'дней'}`
const diffDays=(a:string,b:string)=>Math.round((parse(b).getTime()-parse(a).getTime())/86400000)

function ClientTable({directory:d}:{directory:Directory}) {
  const {open,navigate,today}=useCenter()
  const list=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{list.current!.scrollTop=d.scroll.current},[d.filter,d.query,d.scroll])
  const until=parse(today)
  until.setDate(until.getDate()+7)
  const soon=iso(until)
  return <section className="panel fillPanel clientTable">
    <div className="directoryHead">
      <div className="line"><h1>Клиенты</h1><span className="clientCount">{d.rows.length}</span></div>
      <div className="segments" role="group" aria-label="Доступ сегодня">
        {filters.map(f=><button key={f} aria-pressed={d.filter===f} className={d.filter===f?'chosen':''}
          onClick={()=>{d.scroll.current=0;d.setFilter(f)}}>{f}</button>)}
      </div>
      <div className="line directoryActions">
        {d.demoClock&&<button className="soft" title="Сбросить таймеры на 1, 2 и 3 минуты" onClick={d.demoClock.reset}><RotateCcw/>Сбросить 1–3 мин</button>}
        <button className="soft" onClick={()=>open({kind:'client'})}><UserRoundPlus/>Добавить клиента</button>
        <SaleButton/>
      </div>
    </div>
    <div className="panelScroll" ref={list} onScroll={event=>{d.scroll.current=event.currentTarget.scrollTop}}>
      <div className="directoryGrid directoryLabels">
        <span>Клиент</span><span><DumbbellLargeIcon size={18}/>Спортзал</span><span><Users size={16}/>Группы</span>
      </div>
      {!d.rows.length&&<Empty icon={Users}>{d.all.length?'Клиенты не найдены':'Добавьте первого клиента или оформите продажу'}</Empty>}
      {d.rows.map(({client,entries})=><button key={client.id} className="directoryGrid directoryRow"
        onClick={()=>navigate({section:'Клиенты',client:client.id})}>
        <span className="line"><Avatar name={client.name}/><span className="stack">
          <b>{client.name}</b><small>{client.card?'Карта № '+client.card:'№ '+client.id}</small>
        </span></span>
        <Access entries={entries} gym soon={soon}/><Access entries={entries} gym={false} soon={soon}/>
        <ChevronRight size={17}/>
      </button>)}
    </div>
  </section>
}

function GroupVisits({entry,clientVisits}:{entry:Entry;clientVisits:Visit[]}) {
  const {db,today,busy,run}=useCenter()
  const undo=useUndoVisit()
  const {pass:p,visits}=entry
  const lessons=db.lessons.filter(l=>l.club===p.club&&l.day===today).sort((a,b)=>a.start.localeCompare(b.start))
  const activeLessons=lessons.filter(l=>!l.cancelled)
  const direct=visits.some(v=>v.lesson===null&&v.day===today)
  const slots=direct||!activeLessons.length?[null,...lessons]:lessons
  const passClient=new Map(db.passes.map(other=>[other.id,other.client]))
  const clubDaily=clientVisits.filter(v=>v.day===today&&db.passes.find(other=>other.id===v.pass)?.club===p.club).length
  return <>{slots.map(l=>{
    if(l?.cancelled) return <div key={l.id} className="lessonAction"><small>Сегодня · {l.start} · Занятие отменено</small></div>
    const id=l?.id??null
    const slotVisits=visits.filter(v=>v.lesson===id&&v.day===today)
      .sort((a,b)=>a.recorded.localeCompare(b.recorded)||a.id-b.id)
    const latest=slotVisits[slotVisits.length-1]
    const otherPassMarked=clientVisits.some(v=>v.lesson===id&&v.day===today&&v.pass!==p.id&&
      (id!==null||db.passes.find(other=>other.id===v.pass)?.club===p.club))
    if(!slotVisits.length&&(!canCheckIn(entry)||otherPassMarked))return null
    const lessonClientCount=l?new Set(db.visits.filter(v=>v.lesson===l.id).map(v=>passClient.get(v.pass)).filter(Boolean)).size:0
    const full=!!l&&lessonClientCount>=l.capacity&&slotVisits.length===0
    const times=visitTimesLabel(slotVisits)
    const overdue=overdueLeft(entry)>0
    const hadOverdue=slotVisits.some(v=>v.day>p.finish)
    const reason=!canCheckIn(entry)?entry.status:full?'Мест нет':clubDaily>=24?'Лимит 24':''
    return <div key={id??'direct'} className="lessonAction">
      <span className={slotVisits.length?'valid':''} title={times.full||undefined}>
        {slotVisits.length?<Check/>:<Clock3/>}
        {slotVisits.length?(slotVisits.length===1?'Отмечено в '+times.short:slotVisits.length+' сегодня · '+times.short):l?'Сегодня · '+l.start:'Без расписания'}
        {hadOverdue&&<span className="overdueBadge">После срока</span>}
      </span>
      <CheckInButton
        count={slotVisits.length}
        canAdd={!reason}
        reason={reason}
        busy={busy}
        markTitle={overdue?`Отметить после срока (истёк ${format(p.finish)})`:slotVisits.length?`Добавить ещё отметку (${slotVisits.length+1})`:'Отметить посещение'}
        undoTitle={latest?`Отменить отметку в ${time(latest.recorded)}`:undefined}
        onMark={()=>run({type:'visit',pass:p.id,lesson:id},overdue?'Отмечено (после срока)':slotVisits.length?`Отметка №${slotVisits.length+1}`:'Посещение отмечено')}
        onUndo={latest?()=>undo(latest):undefined}
      />
    </div>
  })}</>
}

function Ticket({entry:e,clientVisits}:{entry:Entry;clientVisits:Visit[]}) {
  const {db,open,today}=useCenter()
  const {pass:p,status,name,demoTimer}=e
  const club=db.clubs.find(c=>c.id===p.club)
  const Icon=!club?DumbbellLargeIcon:club.icon==='yoga'?MeditationIcon:(activities[club.icon]??activities.study)[0]
  const end=dateLabel(p.finish,today,true)
  const frozenNow=isFrozenOn(p,today)
  const frozenSoon=hasPendingFreeze(p,today)
  const canUnfreeze=frozenNow||frozenSoon
  const totalDays=Math.max(1,diffDays(p.start,p.finish)+1)
  const daysLeft=demoTimer?0:
    frozenNow&&p.frozen?Math.max(0,diffDays(p.frozen,p.finish)+1):
    p.start>today?totalDays:
    p.finish<today?0:
    diffDays(today,p.finish)+1
  const timeRatio=demoTimer
    ?Math.max(0,Math.min(1,demoTimer.leftMs/demoTimer.totalMs))
    :Math.max(0,Math.min(1,daysLeft/totalDays))
  const expiring=active(e)&&(demoTimer!==undefined?demoTimer.leftMs<=60_000:daysLeft<=7)
  const timeTone=demoTimer
    ?(demoTimer.leftMs<=0?'expired':demoTimer.leftMs<=60_000?'ending':'valid')
    :frozenNow?'paused'
    :p.start>today?'later'
    :p.finish<today?'expired'
    :daysLeft<=7?'ending':'valid'
  const timeLabel=demoTimer
    ?(demoTimer.leftMs<=0?'Время вышло':'Осталось '+formatCountdown(demoTimer.leftMs))
    :frozenNow?'На паузе · ост. '+daysLabel(daysLeft)
    :p.start>today?'Начнётся через '+daysLabel(diffDays(today,p.start))
    :p.finish<today?'Истёк '+daysLabel(diffDays(p.finish,today))+' назад'
    :daysLeft===1?'Последний день'
    :'Осталось '+daysLabel(daysLeft)
  const period=demoTimer?demoHint(e):
    frozenNow?(p.frozen_until
      ?'Заморожен с '+format(p.frozen!)+' по '+format(p.frozen_until)
      :'Заморожен с '+format(p.frozen!)):
    p.start>today?'С '+format(p.start)+' по '+format(p.finish):
    frozenSoon?'До '+end+' · заморозка '+format(p.frozen!)+' – '+format(p.frozen_until!):
    'До '+end
  const freeze=frozenNow?'Разморозить':frozenSoon?'Снять заморозку':'Заморозить'
  const toggle=()=>{
    if(canUnfreeze){
      const reserved=p.frozen&&p.frozen_until
        ?Math.round((parse(p.frozen_until).getTime()-parse(p.frozen).getTime())/86400000)+1:0
      const used=frozenNow&&p.frozen_until
        ?Math.max(0,Math.round((parse(today).getTime()-parse(p.frozen!).getTime())/86400000)):0
      const message=frozenSoon
        ?'Запланированная заморозка с '+format(p.frozen!)+' по '+format(p.frozen_until!)+' будет отменена. Срок абонемента уменьшится на '+reserved+' дн.'
        :p.frozen_until
          ?'Заморозка будет снята досрочно. Зачтётся '+used+' дн. вместо '+reserved+' дн., срок действия скорректируется.'
          :'Срок абонемента увеличится на число дней заморозки.'
      open({kind:'confirm',title:freeze+'?',message,button:freeze,command:{type:'freeze',id:p.id},
        success:frozenSoon?'Заморозка снята':'Абонемент разморожен'})
    } else {
      open({kind:'freeze',pass:p})
    }
  }
  return <article className={'membership '+(club?.icon??'gym')} aria-label={name}>
    <div className="ticketArt" aria-hidden="true"><Icon size={76}/></div>
    <div className="ticketTop">
      <span className={'ticketStatus '+(expiring?'ending':active(e)?'valid':frozenNow?'paused':current(e)?'later':status==='Истёк'?'burned':'inactive')}><i/>{status}</span>
      <h2>{name}</h2><span>{period}</span>
    </div>
    <div className={'ticketTime '+timeTone}>
      <span className="ticketTimeLabel"><Clock3 size={14}/>{timeLabel}</span>
      <span className="ticketTrack" role="progressbar" aria-label="Оставшееся время" aria-valuenow={Math.round(timeRatio*100)} aria-valuemin={0} aria-valuemax={100}>
        <i style={{width:timeRatio*100+'%'}}/>
      </span>
    </div>
    {p.quota!==null&&<div className="ticketBalance">
      <b aria-live="polite">{quotaLabel(e)}</b>
      {p.quota<=20?
        <span className="ticketSegments" aria-hidden="true">{Array.from({length:p.quota},(_,i)=><i key={i} className={i<e.left?'left':''}/>)}</span>:
        <span className="ticketTrack"><i style={{width:100*e.left/p.quota+'%'}}/></span>}
    </div>}
    <div className="ticketFooter">
      <div className="ticketTools">
        {(active(e)||canUnfreeze)&&<button aria-label={freeze} title={freeze} onClick={toggle}>{canUnfreeze?<Play/>:<Snowflake/>}<span>{freeze}</span></button>}
        <button aria-label="Договор" title="Печать договора" onClick={()=>open({kind:'contract',client:p.client,pass:p.id})}><Printer/><span>Договор</span></button>
      </div>
      {club&&<div className="ticketLessons"><GroupVisits entry={e} clientVisits={clientVisits}/></div>}
    </div>
  </article>
}

const tabs = [
  ['История оплат',ReceiptText],['Заметки',StickyNote],['Данные',UserRound],['Посещения',History]
] as const

function ClientDetails({row,visits}:{row:Row;visits:Visit[]}) {
  const {db,run,busy,open}=useCenter()
  const {client:c,entries}=row
  const [tab,setTab]=useState('История оплат')
  const [memo,setMemo]=useState(c.memo)
  const undo=useUndoVisit()
  const sales=[...entries].sort((a,b)=>b.pass.sold.localeCompare(a.pass.sold))
  return <>
    <div className="profileTabs" role="group" aria-label="Раздел карточки">
      {tabs.map(([label,Icon])=><button key={label} aria-pressed={tab===label} onClick={()=>setTab(label)}>
        <Icon size={16}/>{label}{label==='Заметки'&&memo.trim()&&<i/>}
      </button>)}
    </div>
    {tab==='История оплат'&&<div>
      {!sales.length?<Empty icon={ReceiptText}>Покупок пока нет</Empty>:sales.map(e=>{
        const {pass:p,name,status}=e
        const overdue=overdueLeft(e)
        return <div className="profileRow" key={p.id}>
          <small>{format(p.sold)}</small>
          <div className="stack grow"><b>{name}</b>
            <small>{format(p.start)} — {format(p.finish)}{p.quota?' · '+p.quota+' пос.':''}{status!=='Активен'?' · '+status:''}{overdue>0&&<span className="overdueText"> · ост. {overdue} из {p.quota}</span>}</small>
          </div>
          <small>{payment[p.payment]}</small><b>{money(p.amount)}</b>
          <button className="iconbtn" title="Печать договора" onClick={()=>open({kind:'contract',client:c.id,pass:p.id})}><Printer size={16}/></button>
        </div>})}
      {!!sales.length&&<div className="profileTotal">Всего оплачено <b>{money(total(sales.map(e=>e.pass)))}</b></div>}
    </div>}
    {tab==='Заметки'&&<div className="memoEditor">
      <textarea aria-label="Заметки о клиенте" placeholder="Добавьте заметку о клиенте…" maxLength={3000} rows={5} value={memo} onChange={e=>setMemo(e.target.value)}/>
      <button className="primary small" disabled={busy||memo.trim()===c.memo} onClick={()=>run({type:'memo',id:c.id,body:memo},'Заметки сохранены')}>Сохранить</button>
    </div>}
    {tab==='Данные'&&<div className="profileData">
      {Object.entries({'ФИО':c.name,'Телефон':c.phone,'Карта':c.card||'—','Дата рождения':c.birth?format(c.birth):'—','Представитель':c.guardian||'—'}).map(([field,value])=>
        <div className="stack" key={field}><small>{field}</small><b>{value}</b></div>)}
      <div className="line profileDataActions">
        <button className="soft" onClick={()=>open({kind:'client',client:c})}><Pencil/>Изменить</button>
      </div>
    </div>}
    {tab==='Посещения'&&<div>
      {!visits.length?<Empty icon={CalendarDays}>Посещений пока нет</Empty>:visits.map(v=>{
        const lesson=db.lessons.find(l=>l.id===v.lesson)
        const entry=entries.find(e=>e.pass.id===v.pass)
        const overdue=!!entry&&v.day>entry.pass.finish
        return <div className="profileRow" key={v.id}>
          <small>{format(v.day)} · {time(v.recorded)}</small>
          <b className="grow line">{lesson?.name??entry?.name}{overdue&&<span className="overdueBadge">После срока</span>}</b>
          <button className="soft small" onClick={()=>undo(v)}><RotateCcw/>Отменить</button>
        </div>
      })}
    </div>}
  </>
}

export function Clients({directory:d}:{directory:Directory}) {
  const {page,db,navigate,open,today}=useCenter()
  if(!page.client)return <ClientTable directory={d}/>
  const fromList=page.section==='Клиенты'
  const activeRows=d.rows.some(r=>r.client.id===page.client)?d.rows:d.all
  const index=activeRows.findIndex(r=>r.client.id===page.client)
  const archivedRow=index<0?buildRows(db,today,d.demoClock,true).find(r=>r.client.id===page.client):undefined
  const rows=index>=0?activeRows:(archivedRow?[archivedRow]:[])
  const row=index>=0?activeRows[index]:archivedRow
  if(!row){
    return <section className="panel clientProfile">
      <div className="between profileNav">
        <button className="textbtn" onClick={()=>navigate({section:'Клиенты'})}><ArrowLeft/>Все клиенты</button>
      </div>
      <Empty icon={UserRound}>Клиент не найден</Empty>
    </section>
  }
  const {client:c,entries}=row
  const visits=entries.flatMap(e=>e.visits).sort((a,b)=>b.day.localeCompare(a.day)||b.recorded.localeCompare(a.recorded))
  // Keep the last visit reversible even if it just exhausted the pass.
  const tickets=entries.filter(e=>current(e)||overdueLeft(e)>0||e.demoTimer!==undefined||(e.pass.club!==null&&e.visits.some(v=>v.day===today)))
  const move=(by:number)=>navigate({...page,client:rows[(index+by+rows.length)%rows.length].client.id})
  const overduePasses=tickets.filter(e=>overdueLeft(e)>0)
  function removeClient(){
    const hasHistory=db.passes.some(p=>p.client===c.id)
    open({
      kind:'confirm',
      title:`Удалить клиента «${c.name}»?`,
      message:hasHistory
        ?'Клиент исчезнет из списка и групп. История оплат, договоры и посещения сохранятся.'
        :'Карточка клиента будет удалена без возможности восстановления.',
      button:'Удалить клиента',
      command:{type:'delete_client',id:c.id},
      success:hasHistory?'Клиент удалён (история сохранена)':'Клиент удалён',
      onDone:()=>navigate({section:'Клиенты'}),
    })
  }
  return <section className="panel clientProfile">
    <div className="between profileNav">
      <button className="textbtn" onClick={()=>navigate({...page,client:undefined})}><ArrowLeft/>{fromList?'Все клиенты':'Назад'}</button>
      {fromList&&rows.length>1&&<div className="line">
        <button className="iconbtn soft" aria-label="Предыдущий клиент" onClick={()=>move(-1)}><ChevronLeft/></button>
        <small>{index+1} из {rows.length}</small>
        <button className="iconbtn soft" aria-label="Следующий клиент" onClick={()=>move(1)}><ChevronRight/></button>
      </div>}
    </div>
    <div className="profileHeader">
      <Avatar name={c.name}/>
      <div className="stack grow"><h1>{c.name}{c.active===0&&<small className="archivedTag"> · удалён</small>}</h1>
        <small>{c.phone} · {c.card?'Карта № '+c.card:'№ '+c.id}</small>
      </div>
      {d.demoClock&&tickets.some(e=>e.demoTimer!==undefined)&&<button className="soft small" onClick={d.demoClock.reset}><RotateCcw/>Сбросить 1–3 мин</button>}
      {!tickets.length&&<button className="soft small" onClick={()=>open({kind:'contract',client:c.id})}><Printer/>Договор</button>}
      {c.active!==0&&<button className="iconbtn deleteBtn" aria-label="Удалить клиента" title="Удалить клиента" onClick={removeClient}><Trash2/></button>}
      {c.active!==0&&<button className="primary small" onClick={()=>open(shift(db)?{kind:'sale',client:c.id}:{kind:'shift'})}><Plus/>Абонемент</button>}
    </div>
    {tickets.length?<div className="ticketGrid">
      {tickets.map(e=><Ticket key={e.pass.id} entry={e} clientVisits={visits}/>)}
    </div>:<div className="noAccess">Нет действующих абонементов</div>}
    {overduePasses.length>0&&<div className="burnedNote">
      {overduePasses.map(e=><span key={e.pass.id}><Flame size={15}/><b>{e.name}:</b> срок истёк {format(e.pass.finish)}, осталось {e.left} из {e.pass.quota} зан. — отметить можно с пометкой «После срока»</span>)}
    </div>}
    <ClientDetails row={row} visits={visits}/>
  </section>
}
