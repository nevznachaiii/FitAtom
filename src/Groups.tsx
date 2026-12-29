import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Clock3, Pencil, Plus, Repeat,
  Search, Trash2, UserRoundCheck, Users, X
} from 'lucide-react'
import { MeditationIcon } from '@solar-icons/react/bold-duotone/meditation'
import { DumbbellLargeIcon } from '@solar-icons/react/bold-duotone/dumbbell-large'
import { PaletteIcon } from '@solar-icons/react/bold-duotone/palette'
import { MusicNotesIcon } from '@solar-icons/react/bold-duotone/music-notes'
import { CpuBoltIcon } from '@solar-icons/react/bold-duotone/cpu-bolt'
import { SquareAcademicCapIcon } from '@solar-icons/react/bold-duotone/square-academic-cap'
import { Avatar, CheckInButton, DateField, Empty, LessonActions, SaleButton, visitTimesLabel } from './ui'
import { format, formatWeekdayList, groupRulesBySlot, iso, parse, shift, time, useCenter, WEEKDAY_SHORT } from './model'
import { canCheckIn, overdueLeft, useUndoVisit } from './memberships'
import { groupIndex, searchGroups, views, type Group, type Member, type Session, type View } from './groupIndex'
import './groups.css'

const icons:Record<string,typeof MeditationIcon>={
  yoga:MeditationIcon,fitness:DumbbellLargeIcon,robot:CpuBoltIcon,art:PaletteIcon,dance:MusicNotesIcon,study:SquareAcademicCapIcon
}
const passForms={one:'активный абонемент',few:'активных абонемента',many:'активных абонементов'}
const plural=new Intl.PluralRules('ru')
function passLabel(count:number){
  const form=plural.select(count) as keyof typeof passForms
  return count+' '+passForms[form]
}

function DayPicker({setDay}:{setDay:(date:string)=>void}){
  const {day,today}=useCenter()
  function step(delta:number){
    const d=parse(day)
    d.setDate(d.getDate()+delta)
    setDay(iso(d))
  }
  return <div className="line groupDay">
    <button className="iconbtn" aria-label="Предыдущий день" onClick={()=>step(-1)}><ChevronLeft/></button>
    <DateField key={day} initial={day} restoreOnBlur label="Дата занятий" onChange={date=>{if(date)setDay(date)}}/>
    <button className="iconbtn" aria-label="Следующий день" onClick={()=>step(1)}><ChevronRight/></button>
    <button className="textbtn" disabled={day===today} onClick={()=>setDay(today)}>Сегодня</button>
  </div>
}

// Keep the search global even when the list is very large. Only mount rows as they approach the viewport.
function Batch<T>({items,render}:{items:T[];render:(item:T)=>ReactNode}){
  const [limit,setLimit]=useState(50)
  const more=useRef<HTMLButtonElement>(null)
  useEffect(()=>{
    if(!more.current)return
    const observer=new IntersectionObserver(([entry])=>{
      if(entry.isIntersecting)setLimit(n=>n+50)
    },{rootMargin:'320px'})
    observer.observe(more.current)
    return ()=>observer.disconnect()
  },[limit,items.length])
  return <>{items.slice(0,limit).map(render)}
    {limit<items.length&&<button ref={more} className="soft batchMore" onClick={()=>setLimit(n=>n+50)}>Показать ещё</button>}
  </>
}

function Mark({member,lesson}:{member:Member;lesson?:Session}){
  const {run,busy,today,day}=useCenter()
  const undo=useUndoVisit()
  const id=lesson?.id??null
  const records=member.marked.get(id)??[]
  const latest=records[records.length-1]
  const totalToday=Array.from(member.marked.values()).reduce((sum,arr)=>sum+arr.length,0)
  const entry=canCheckIn(member.entry)?member.entry:(latest?.entry??member.entry)
  const {pass,left,status}=entry
  const full=!!lesson&&lesson.count>=lesson.capacity&&records.length===0
  const limitReached=totalToday>=24
  const overdue=overdueLeft(entry)>0
  const hadOverdueVisit=records.some(r=>r.visit.day>r.entry.pass.finish)
  const reason=lesson?.cancelled?'Отменено':!canCheckIn(entry)?status:day!==today?'Только сегодня':full?'Мест нет':limitReached?'Лимит 24':''
  const canAdd=!reason
  const context=member.client.name+' · '+entry.name
  const times=visitTimesLabel(records.map(r=>r.visit))
  return <div className="markSlot">
    <span className="stack">
      {records.length?<b className="marked" title={times.full}><Check size={14}/>{records.length===1?'Отмечено в '+times.short:records.length+' сегодня · '+times.short}{hadOverdueVisit&&<span className="overdueBadge">После срока</span>}</b>:
        <b>{lesson?lesson.start+' – '+lesson.finish:'Без расписания'}</b>}
      <small>{lesson?<>{records.length>0&&'План '+lesson.start+' · '}{lesson.teacher}</>:
        records.length>0?'Без расписания':'Текущее время'}</small>
    </span>
    <span className="stack markBalance">
      <b className={overdue?'overdueText':undefined}>{pass.quota===null?'По сроку':left+' из '+pass.quota}</b>
      <small className={overdue?'overdueText':undefined}>{overdue?'До '+format(pass.finish)+' (просрочен)':pass.quota?'Осталось':'До '+format(pass.finish)}</small>
    </span>
    <CheckInButton
      count={records.length}
      canAdd={canAdd}
      reason={reason}
      busy={busy}
      markTitle={overdue?`Отметить после срока (истёк ${format(pass.finish)}) · ${context}`:records.length?`Добавить ещё отметку (${records.length+1}) · ${context}`:`Отметить · ${context}`}
      undoTitle={latest?`Отменить отметку в ${time(latest.visit.recorded)} · ${context}`:undefined}
      onMark={()=>run({type:'visit',pass:pass.id,lesson:id},overdue?`Отмечено (после срока) · ${context}`:records.length?`Отметка №${records.length+1} · ${context}`:'Посещение отмечено · '+context)}
      onUndo={latest?()=>undo(latest.visit):undefined}
    />
  </div>
}

function ParticipantRow({group,member,quick=false}:{group:Group;member:Member;quick?:boolean}){
  const {navigate,page,day,today}=useCenter()
  const {client,entry}=member
  const {club,sessions}=group
  return <div className={'participant'+(quick?' crossGroup':'')}>
    <button className="line memberLink" onClick={()=>navigate({...page,client:client.id})}>
      <Avatar name={client.name}/><span className="stack"><b>{client.name}</b>
        <small>№ {client.card||client.id} · {client.phone}</small></span>
    </button>
    {quick&&<b className="participantGroup">{club.name}</b>}
    <div>
      {(member.marked.has(null)||(!sessions.length&&day===today))&&<Mark member={member}/>}
      {sessions.map(l=><Mark key={l.id} member={member} lesson={l}/>)}
      {!sessions.length&&day!==today&&!member.marked.has(null)&&<small>{entry.status} · Нет занятий</small>}
    </div>
  </div>
}

function GroupDetails({group}:{group:Group}){
  const {db,open,day,run,busy}=useCenter()
  const {club,members,schedule}=group
  const [showSchedule,setSchedule]=useState(false)
  const rules=useMemo(()=>groupRulesBySlot(db.club_rules.filter(r=>r.club===club.id)),[db.club_rules,club.id])
  function removeGroup(){
    const hasHistory=db.passes.some(p=>p.club===club.id)||db.lessons.some(l=>l.club===club.id&&db.visits.some(v=>v.lesson===l.id))
    open({
      kind:'confirm',
      title:`Удалить группу «${club.name}»?`,
      message:hasHistory
        ?'Группа исчезнет из списка и расписания, будущие занятия без отметок удалятся. История продаж и посещений сохранится.'
        :'Группа и все её занятия без отметок будут удалены.',
      button:'Удалить группу',
      command:{type:'delete_club',id:club.id},
      success:hasHistory?'Группа удалена (история сохранена)':'Группа удалена',
    })
  }
  return <div className="groupDetails" id={'details-'+club.id}>
    <div className="between detailTools">
      <div className="line groupTabs">
        <button aria-pressed={!showSchedule} onClick={()=>setSchedule(false)}>Участники <span>{members.length}</span></button>
        <button aria-pressed={showSchedule} onClick={()=>setSchedule(true)}>Расписание</button>
      </div>
      <div className="line">
        <button className="soft small" onClick={()=>open(shift(db)?{kind:'sale',club:club.id}:{kind:'shift'})}><Plus/>Абонемент</button>
        <button className="soft small" onClick={()=>open({kind:'clubRule',club:club.id,day})}><Repeat/>По неделям</button>
        <button className="soft small" onClick={()=>open({kind:'lesson',day,club:club.id})}><Plus/>Занятие</button>
        <button className="iconbtn" aria-label="Изменить группу" title="Изменить группу" onClick={()=>open({kind:'club',club})}><Pencil/></button>
        <button className="iconbtn deleteBtn" aria-label="Удалить группу" title="Удалить группу" onClick={removeGroup}><Trash2/></button>
      </div>
    </div>
    {showSchedule?<div>
      <div className="rulesBox">
        <div className="between rulesHead">
          <span className="line"><Repeat size={14}/><b>Постоянное расписание</b></span>
          <button className="textbtn" onClick={()=>open({kind:'clubRule',club:club.id,day})}><Plus size={14}/>Добавить дни</button>
        </div>
        {!rules.length?<small className="rulesEmpty">Правил по дням недели пока нет — добавьте на неделю или на все недели.</small>:
          <div className="rulesList">
            {rules.map(slot=><div className="ruleRow" key={slot.key}>
              <div className="ruleMain">
                <b className="ruleTime">{slot.start} – {slot.finish}</b>
                <span className="ruleDays">{formatWeekdayList(slot.rules.map(r=>r.weekday))}</span>
                <small>{slot.teacher}</small>
              </div>
              <div className="rulePills">
                {slot.rules.map(r=><button key={r.id} type="button" className="rulePill" disabled={busy}
                  title={`Убрать «${WEEKDAY_SHORT[r.weekday]}» из постоянного расписания`}
                  aria-label={`Убрать ${WEEKDAY_SHORT[r.weekday]} ${r.start}`}
                  onClick={()=>run({type:'delete_club_rule',id:r.id},`Убран день: ${WEEKDAY_SHORT[r.weekday]} ${r.start}`)}>
                  <span>{WEEKDAY_SHORT[r.weekday]}</span><X size={11}/>
                </button>)}
              </div>
            </div>)}
          </div>}
      </div>
      {!schedule.length&&<Empty>С выбранного дня занятий пока нет</Empty>}
      <Batch items={schedule} render={l=><div key={l.id} className="scheduledRow">
        <button onClick={()=>open({kind:'attendance',id:l.id})}>
          <span className="stack"><b>{format(l.day)}</b><small>{l.start} – {l.finish}</small></span>
          <span className="stack"><b>{l.name}</b><small>{l.teacher}</small></span>
          {l.cancelled?<span className="cancelledLesson">Отменено</span>:<Capacity lesson={l}/>}
        </button>
        {!l.count?<LessonActions lesson={l} compact/>:<button className="iconbtn" title="Посещения" onClick={()=>open({kind:'attendance',id:l.id})}><ChevronRight/></button>}
      </div>}/>
    </div>:<div>
      {!members.length&&<Empty icon={Users}>Участники появятся после продажи абонемента</Empty>}
      <Batch items={members} render={m=><ParticipantRow key={m.client.id} group={group} member={m}/>}/>
    </div>}
  </div>
}

function Capacity({lesson:l}:{lesson:Session}){
  return <span className="capacity" title={'Отмечено '+l.count+' из '+l.capacity}>
    <span className="line"><Users size={15}/><b>{l.count}</b> из {l.capacity}</span>
    <span className="capacityTrack"><i style={{width:100*l.count/l.capacity+'%'}}/></span>
  </span>
}

function GroupRow({group,expanded,toggle}:{group:Group;expanded:boolean;toggle:()=>void}){
  const {day,today,open}=useCenter()
  const {club,sessions,schedule,activeCount}=group
  const Icon=icons[club.icon]??icons.study
  const next=sessions.length?null:schedule.find(l=>!l.cancelled)
  const row=useRef<HTMLElement>(null)
  function toggleRow(){
    const item=row.current
    if(expanded&&item){
      const scroller=item.parentElement!
      const offset=item.getBoundingClientRect().top-scroller.getBoundingClientRect().top
      if(offset<0)scroller.scrollTop+=offset
    }
    toggle()
  }
  useLayoutEffect(()=>{
    if(expanded&&row.current){
      const parent=row.current.parentElement!
      const rect=row.current.getBoundingClientRect()
      const box=parent.getBoundingClientRect()
      if(rect.top<box.top||rect.top>box.bottom-240)parent.scrollTop+=rect.top-box.top
    }
  },[expanded])
  return <article ref={row} className={'groupRow'+(expanded?' expanded':'')}>
    <div className={'groupSummary'+(expanded&&sessions.length<=2?' pinnedGroup':'')}>
      <button className="groupToggle" aria-expanded={expanded} aria-controls={expanded?'details-'+club.id:undefined} onClick={toggleRow}>
        <span className={'groupIcon '+club.icon}><Icon size={28}/></span>
        <span className="stack"><b>{club.name}</b><small>{passLabel(activeCount)}</small></span>
        <ChevronDown className="rowArrow" size={19}/>
      </button>
      <div className="groupSessions">
        {sessions.map(l=><div className="groupSlot" key={l.id}>
          <span className="stack">
            <b><Clock3 size={15}/>{l.start} – {l.finish}</b>
            <small>{l.teacher}</small>
          </span>
          {l.cancelled?<span className="cancelledLesson">Отменено</span>:<Capacity lesson={l}/>}
          <button className="soft small" title={l.name+' · '+l.start} onClick={()=>open({kind:'attendance',id:l.id})}>
            {l.cancelled||day!==today?<><CalendarDays/>Занятие</>:l.count>=l.capacity?<><Users/>Список</>:<><UserRoundCheck/>Отметить</>}
          </button>
        </div>)}
        {!sessions.length&&<div className="groupSlot noSession">
          <span className="stack"><b>{day===today?'Без расписания':'Нет занятий'}</b>
            <small>{group.directCount?'Отмечено · '+group.directCount:next?'Ближайшее · '+format(next.day)+' в '+next.start:'Занятия не запланированы'}</small>
          </span>
          {day===today?<button className="soft small" onClick={()=>open({kind:'groupAttendance',club:club.id})}><UserRoundCheck/>Отметить</button>:
            <button className="soft small" onClick={()=>open({kind:'lesson',day,club:club.id})}><Plus/>Занятие</button>}
        </div>}
      </div>
    </div>
    {expanded&&<GroupDetails group={group}/>}
  </article>
}

export default function Groups(){
  const {db,day,open,page,today,setDay}=useCenter()
  const [view,setView]=useState<View>(()=>day===today?'Быстрая отметка':'По расписанию')
  const [query,setQuery]=useState('')
  const [selectedClub,setSelectedClub]=useState<number>()
  const [expanded,setExpanded]=useState<number>()
  const search=useRef<HTMLInputElement>(null)
  const list=useRef<HTMLDivElement>(null)
  const index=useMemo(()=>groupIndex(db,day),[db,day])
  const activeClubCount=index.list.length
  const {groups,people,quickClubs}=useMemo(()=>searchGroups(index,view,query,selectedClub),[index,view,query,selectedClub])
  const quick=view==='Быстрая отметка'
  useLayoutEffect(()=>{list.current!.scrollTop=0},[day,query,view,selectedClub])
  useEffect(()=>{
    function shortcut(e:KeyboardEvent){
      if(e.key==='/'&&!page.client&&!document.querySelector('dialog')&&!(e.target instanceof HTMLInputElement)){
        e.preventDefault()
        search.current?.focus()
      }
    }
    window.addEventListener('keydown',shortcut)
    return ()=>window.removeEventListener('keydown',shortcut)
  },[page.client])
  function clear(){setQuery('');search.current?.focus()}
  return <section className="panel fillPanel groupsPanel">
    <div className="groupToolbar">
      <div className="groupHead">
        <div className="line"><h1>Группы и кружки</h1><span className="clientCount">{activeClubCount}</span></div>
        <DayPicker setDay={date=>{
          if(quick&&date!==today){setView('Все группы');setSelectedClub(undefined)}
          setDay(date)
        }}/>
        <div className="line">
          <button className="soft" onClick={()=>open({kind:'club'})}><Plus/>Создать группу</button>
          <SaleButton/>
        </div>
      </div>
      <div className="groupFilters">
        <div className="filter">
          <Search size={17}/><input ref={search} value={query} aria-label="Поиск групп и участников"
            placeholder="Группа, преподаватель, имя, карта или телефон" onChange={e=>setQuery(e.target.value)}
            onKeyDown={e=>{if(e.key==='Escape')clear()}}/>
          {query?<button className="clearQuery" aria-label="Очистить поиск" onClick={clear}><X size={16}/></button>:<kbd>/</kbd>}
        </div>
        <div className="segments" role="group" aria-label="Вид списка">
          {views.map(v=><button className={view===v?'chosen':''} aria-pressed={view===v} key={v} onClick={()=>{
            setView(v)
            if(v==='Быстрая отметка'){setDay(today);search.current?.focus()}
            else setSelectedClub(undefined)
          }}>{v==='Быстрая отметка'&&<UserRoundCheck/>}{v}</button>)}
        </div>
      </div>
      {quick&&quickClubs.length>0&&<div className="quickGroupFilter" role="group" aria-label="Фильтр по группе">
        <button type="button" className={'groupChip'+(selectedClub===undefined?' chosen':'')}
          aria-pressed={selectedClub===undefined} onClick={()=>setSelectedClub(undefined)}>
          <span>Все</span>
        </button>
        {quickClubs.map(c=><button type="button" key={c.id}
          className={'groupChip'+(selectedClub===c.id?' chosen':'')}
          aria-pressed={selectedClub===c.id}
          onClick={()=>setSelectedClub(prev=>prev===c.id?undefined:c.id)}>
          <span>{c.name}</span><small>{c.count}</small>
        </button>)}
      </div>}
    </div>
    <div className="panelScroll groupList" ref={list}>
      {!activeClubCount?<Empty icon={Users}>Добавьте первую группу или кружок</Empty>:!groups.length&&!people.length?
        <Empty icon={query||selectedClub!==undefined?Search:CalendarDays}>{query||selectedClub!==undefined?'Совпадений нет':quick?'Нет участников для отметки в этот день':'В этот день нет занятий'}
          <button className="textbtn" onClick={()=>{if(selectedClub!==undefined)setSelectedClub(undefined);else setView('Все группы');setQuery('')}}>Показать все группы</button>
        </Empty>:<>
        {!!people.length&&<div className="personResults">
          <div className="rosterLabels crossGroup"><span>Участник</span><span>Группа</span><span>Посещения · {format(day,'day')}</span></div>
          <Batch key={view+query+day+(selectedClub??'all')} items={people} render={({group,member})=>
            <ParticipantRow key={group.club.id+'-'+member.client.id} group={group} member={member} quick/>}/>
        </div>}
        <Batch items={groups} render={g=><GroupRow key={g.club.id} group={g} expanded={expanded===g.club.id}
          toggle={()=>setExpanded(id=>id===g.club.id?undefined:g.club.id)}/>}/>
      </>}
    </div>
  </section>
}
