import { ContractView } from './Contract'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { X, Trash2, PartyPopper, NotebookPen, Users, Sun, Moon, Printer, FolderOpen, Archive, RotateCcw, Plus, Pencil, Check, CheckCircle2, AlertTriangle } from 'lucide-react'
import { useCenter, type Admin, type BackupItem, type BackupState, type Dialog, type Client, type Visit, type Activity, type Note, type Rental, type Lesson, type Invoice, type Pass, type Command, type Database, type WorkShift, type WorkShiftKind, type Holiday, adminById, adminName, currentScheduledAdmin, fmtHours, format, initials, money, total, time, matches, shift, shiftMinutes, shortName, SHIFT_PRESETS, iso, parse, weekBounds, weekdayNumber, WEEKDAY_SHORT } from './model'
import { mockCreateBackup, mockListBackups, mockRestoreBackup } from './browserMock'
import { active, buildRows, canCheckIn, overdueLeft, type Entry } from './memberships'
import { Customer, Empty, Filter, SymbolBox, LessonActions, CheckInButton, visitTimesLabel, activities, DateField, TimeField, SelectField } from './ui'

type Values = Record<string,string>
function Form({children,save,submit='Сохранить',remove}:{children:ReactNode; save:(values:Values)=>void; submit?:string;remove?:{command:Command;title:string;success?:string;onDone?:()=>void}}){
  const {open,run,busy}=useCenter()
  const [confirm,setConfirm]=useState(false)
  function send(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(!confirm) save(Object.fromEntries(new FormData(e.currentTarget)) as Values)
  }
  async function handleRemove(){
    if(!remove) return
    if(await run(remove.command,remove.success??'Запись удалена')) remove.onDone?.()
  }
  return <form onSubmit={send}>
    {children}
    {remove&&confirm?<div className="footer">
      <b>{remove.title}</b><span className="grow"/>
      <button type="button" className="outline" onClick={()=>setConfirm(false)}>Нет</button>
      <button type="button" className="danger" disabled={busy} onClick={handleRemove}>Удалить</button>
    </div>:<div className="footer">
      {remove&&<button type="button" title="Удалить" className="iconbtn remove" onClick={()=>setConfirm(true)}><Trash2/></button>}
      <span className="grow"/>
      <button type="button" className="outline" onClick={()=>open(null)}>Отмена</button>
      <button className="primary" type="submit" disabled={busy}>{submit}</button>
    </div>}
  </form>
}

function When({day,item,onChange}:{day:string;item?:Rental|Lesson;onChange?:(s:string)=>void}){
  return <div className="when">
    <label>Дата<DateField name="day" initial={day} onChange={onChange}/></label>
    <label>Начало<TimeField name="start" initial={item?.start}/></label>
    <label>Окончание<TimeField name="finish" initial={item?.finish}/></label>
  </div>
}
function RentalSlot({rental,day}:{rental?:Rental;day:string}){
  return <When day={day} item={rental}/>
}
function NoteForm({day,note,rental}:{day:string;note?:Note;rental?:Rental}){
  const {run,setDay}=useCenter()
  const [isRent,choose]=useState(!!rental)
  const item=rental??note
  async function save(v:Values){
    const command=isRent?{...v,type:'rental',id:rental?.id}:{...v,type:'note',id:note?.id}
    if(await run(command,isRent?'Бронь сохранена':'Заметка сохранена'))setDay(v.day)
  }
  return <>
    {!item&&<div className="segments tabs">
      <button className={!isRent?'chosen':''} onClick={()=>choose(false)}><NotebookPen/>Заметка</button>
      <button className={isRent?'chosen':''} onClick={()=>choose(true)}><PartyPopper/>Аренда на день рождения</button>
    </div>}
    <Form key={String(isRent)} save={save} submit={isRent&&!rental?'Забронировать':'Сохранить'}
      remove={item&&{command:{type:isRent?'delete_rental':'delete_note',id:item.id},title:isRent?'Снять бронь?':'Удалить заметку?'}}>
      {isRent?<>
        <RentalSlot day={day} rental={rental}/>
        <div className="fields">
          <label>Заказчик<input required name="customer" defaultValue={rental?.customer} maxLength={100}/></label>
          <label>Телефон<input type="tel" required name="phone" defaultValue={rental?.phone} placeholder="+7" maxLength={30}/></label>
        </div>
        <label>Комментарий<textarea name="memo" rows={3} defaultValue={rental?.memo} placeholder="Число гостей, пожелания по подготовке" maxLength={1000}/></label>
      </>:<>
        <label>Дата<DateField name="day" initial={day}/></label>
        <label>Заметка для администратора<textarea name="body" rows={4} required autoFocus defaultValue={note?.body} maxLength={500}/></label>
      </>}
    </Form>
  </>
}

function PersonFields({client}:{client?:Client}){
  return <>
    <div className="fields">
      <label>ФИО клиента<input name="name" required maxLength={120} defaultValue={client?.name}/></label>
      <label>Телефон<input type="tel" name="phone" required maxLength={30} placeholder="+7" defaultValue={client?.phone}/></label>
    </div>
    <div className="fields">
      <label>Дата рождения<DateField name="birth" label="Дата рождения" optional initial={client?.birth??''}/></label>
      <label>Номер клубной карты<input name="card" maxLength={60} placeholder="Например, 1042" defaultValue={client?.card}/></label>
    </div>
    <label>Представитель ребёнка<input name="guardian" placeholder="Если клиент — ребёнок" maxLength={120} defaultValue={client?.guardian}/></label>
  </>
}
function person(v:Values) {return {name:v.name,phone:v.phone,guardian:v.guardian,birth:v.birth??'',card:v.card??''}}
function ClientForm({client}:{client?:Client}){
  const {db,run,navigate,open,busy}=useCenter()
  const printAfter=useRef(false)
  const [confirm,setConfirm]=useState(false)
  const hasHistory=!!client&&db.passes.some(p=>p.client===client.id)
  async function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if(confirm) return
    const v=Object.fromEntries(new FormData(e.currentTarget)) as Values
    const data=await run({type:'client',id:client?.id,person:person(v)},'Клиент сохранён')
    if(data){
      const id=client?.id??data.clients[0].id
      navigate({section:'Клиенты',client:id})
      if(printAfter.current) open({kind:'contract',client:id})
    }
  }
  async function remove(){
    if(!client) return
    const ok=await run({type:'delete_client',id:client.id},hasHistory?'Клиент удалён (история сохранена)':'Клиент удалён')
    if(ok) navigate({section:'Клиенты'})
  }
  return <form onSubmit={save}>
    <PersonFields client={client}/>
    {client&&confirm?<div className="footer">
      <b>{hasHistory?'Удалить клиента? История оплат сохранится.':'Удалить клиента?'}</b><span className="grow"/>
      <button type="button" className="outline" onClick={()=>setConfirm(false)}>Нет</button>
      <button type="button" className="danger" disabled={busy} onClick={remove}>Удалить</button>
    </div>:<div className="footer">
      {client&&client.active!==0&&<button type="button" title="Удалить клиента" aria-label="Удалить клиента" className="iconbtn remove" onClick={()=>setConfirm(true)}><Trash2/></button>}
      <span className="grow"/>
      <button type="button" className="outline" onClick={()=>open(null)}>Отмена</button>
      <button type="submit" className="outline" disabled={busy} onClick={()=>{printAfter.current=true}}><Printer/>Сохранить и печатать</button>
      <button type="submit" className="primary" disabled={busy} onClick={()=>{printAfter.current=false}}>Сохранить</button>
    </div>}
  </form>
}

function SaleForm({client,club}:{client?:number;club?:number}){
  const {db,today,run,navigate,notify,page}=useCenter()
  const activeClients=useMemo(()=>db.clients.filter(c=>c.active!==0),[db.clients])
  const activeClubs=useMemo(()=>db.clubs.filter(c=>c.active!==0),[db.clubs])
  const [fresh,setFresh]=useState(!activeClients.length)
  const [who,select]=useState(client)
  const [q,setQ]=useState('')
  const [start,setStart]=useState(today)
  const [days,setDays]=useState(club?60:30)
  const [direction,choose]=useState(club)
  const isGroup=direction!==undefined
  const limited=isGroup
  const end=parse(start)
  end.setDate(end.getDate()+days-1)
  async function save(v:Values) {
    if(!fresh&&!who){notify('Выберите клиента из списка',true);return}
    const data=await run({type:'sale',client:fresh?null:who,person:fresh?person(v):null,club:direction,
      start,days,quota:limited?Number(v.quota):null,amount:Number(v.amount),payment:v.payment},'Продажа проведена')
    if(data){
      const client=data.passes[0].client
      navigate(page.section==='Группы'&&direction ? {section:'Группы',client} : {section:'Клиенты',client})
    }
  }
  return <Form save={save} submit="Провести продажу">
    <div className="segments tabs"><button type="button" disabled={!activeClients.length} className={!fresh?'chosen':''} onClick={()=>setFresh(false)}>Из базы</button>
      <button type="button" className={fresh?'chosen':''} onClick={()=>setFresh(true)}>Новый клиент</button></div>
    {fresh?<PersonFields/>:who?<div className="between">
      <Customer client={db.clients.find(c=>c.id===who)!}/>
      <button type="button" className="textbtn" onClick={()=>{select(undefined);setQ('')}}>Изменить</button>
    </div>:<div className="pick" onKeyDown={e=>{
      if(e.key==='Enter'){
        e.preventDefault()
        const hit=q.trim()?activeClients.find(c=>matches(c,q)):undefined
        if(hit) select(hit.id)
      }
    }}>
      <Filter value={q} onChange={setQ} hint="Имя, телефон или номер карты"/>
      {q.trim() && (()=>{
        const found=activeClients.filter(c=>matches(c,q)).slice(0,7)
        return found.length
          ? <div>{found.map(c=><button type="button" key={c.id} onClick={()=>select(c.id)}><Customer client={c}/></button>)}</div>
          : <small className="pickHint">Клиент не найден</small>
      })()}
    </div>}
    <div className="fields">
      <label>Направление<SelectField value={String(direction??'')} onChange={v=>{const next=Number(v)||undefined;choose(next);setDays(next?60:30)}}
        options={[{value:'',label:'Спортзал'},...activeClubs.map(c=>({value:String(c.id),label:c.name}))]}/></label>
      <label>Тип абонемента<div className="fieldStatic">{isGroup?'По посещениям':'По сроку'}</div></label>
    </div>
    <div className={limited?'when':'fields'}>
      <label>Дата начала<DateField label="Дата начала" initial={today} onChange={setStart}/></label>
      <label>Срок, дней<input type="number" value={days||''} min={1} max={3660} required onChange={e=>setDays(Number(e.target.value))}/></label>
      {limited&&<label>Посещений<input type="number" name="quota" defaultValue="8" min={1} max={9999} required/></label>}
    </div>
    {start&&days>0&&days<=3660&&<small>Действует до {format(iso(end))} включительно{isGroup&&limited?'. Неиспользованные занятия сгорают после этой даты.':''}</small>}
    <div className="fields">
      <label>Стоимость, ₽<input type="number" required name="amount" min={1} max={99999999}/></label>
      <label>Оплата<SelectField name="payment" defaultValue="card"
        options={[{value:'card',label:'Карта'},{value:'cash',label:'Наличные'}]}/></label>
    </div>
  </Form>
}

function ActivityFields({item}:{item?:Activity}){
  return <>
    <label>Название<input name="name" required defaultValue={item?.name} maxLength={80}/></label>
    <label>Преподаватель<input name="teacher" required defaultValue={item?.teacher} maxLength={100}/></label>
    <div className="fields">
      <label>Количество мест<input type="number" name="capacity" min={1} max={500} required defaultValue={item?.capacity??10}/></label>
      <label>Значок<SelectField name="icon" defaultValue={item?.icon??'fitness'}
        options={Object.entries(activities).map(([v,[Icon,name]])=>({value:v,label:name,icon:Icon}))}/></label>
    </div>
  </>
}
const activity=(v:Values)=>({name:v.name,teacher:v.teacher,capacity:Number(v.capacity),icon:v.icon})
function ClubForm({club}:{club?:Activity}){
  const {db,run}=useCenter()
  const hasHistory=!!club&&(db.passes.some(p=>p.club===club.id)||db.lessons.some(l=>l.club===club.id&&db.visits.some(v=>v.lesson===l.id)))
  return <Form save={v=>run({type:'club',id:club?.id,activity:activity(v)},'Группа сохранена')}
    remove={club&&{
      command:{type:'delete_club',id:club.id},
      title:hasHistory?'Удалить группу? История продаж и посещений сохранится.':'Удалить группу?',
      success:hasHistory?'Группа удалена (история сохранена)':'Группа удалена',
    }}>
    <ActivityFields item={club}/>
    <small>Эти данные подставятся в новые занятия. Для каждой даты можно выбрать другого преподавателя и число мест.{club?' Текущее расписание сохранится.':''}</small>
  </Form>
}

function ClubRuleForm({club:clubId,day}:{club:number;day:string}){
  const {db,run,notify}=useCenter()
  const club=db.clubs.find(c=>c.id===clubId)!
  const [days,setDays]=useState<number[]>(()=>[weekdayNumber(day)])
  const [scope,setScope]=useState<'all'|'week'>('all')
  const bounds=weekBounds(day)
  function toggle(wd:number){
    setDays(prev=>prev.includes(wd)?prev.filter(x=>x!==wd):[...prev,wd].sort((a,b)=>a-b))
  }
  async function save(v:Values){
    if(!days.length){notify('Выберите хотя бы один день недели',true);return}
    await run({
      type:'add_club_rule',
      club:clubId,
      weekdays:days,
      start:v.start,
      finish:v.finish,
      teacher:v.teacher,
      capacity:Number(v.capacity),
      scope,
      day,
    },scope==='all'?'Постоянное расписание добавлено':'Занятия добавлены на неделю')
  }
  return <Form save={save} submit={scope==='all'?'Добавить на все недели':'Добавить на неделю'}>
    <div className="segments tabs">
      <button type="button" className={scope==='all'?'chosen':''} onClick={()=>setScope('all')}>На все недели</button>
      <button type="button" className={scope==='week'?'chosen':''} onClick={()=>setScope('week')}>Только на неделю</button>
    </div>
    <small>{scope==='all'
      ?'Занятия автоматически появятся во всех ближайших неделях. Отменённые на конкретный день («Не будет») не перезапишутся.'
      :`Занятия добавятся только на неделю с ${format(bounds.start,'day')} по ${format(bounds.end,'day')}.`}</small>
    <div className="weekdayPicker">
      <div className="between">
        <span className="fieldCaption">Дни недели</span>
        <div className="weekdayQuick">
          <button type="button" className="textbtn" onClick={()=>setDays([1,2,3,4,5,6,7])}>Каждый день</button>
          <button type="button" className="textbtn" onClick={()=>setDays([1,2,3,4,5])}>Будни</button>
          <button type="button" className="textbtn" onClick={()=>setDays([6,7])}>Выходные</button>
        </div>
      </div>
      <div className="weekdayPills">
        {[1,2,3,4,5,6,7].map(wd=><button key={wd} type="button"
          className={'dayPill'+(days.includes(wd)?' chosen':'')}
          aria-pressed={days.includes(wd)}
          onClick={()=>toggle(wd)}>{WEEKDAY_SHORT[wd]}</button>)}
      </div>
    </div>
    <div className="fields">
      <label>Начало<TimeField name="start" initial="16:00"/></label>
      <label>Окончание<TimeField name="finish" initial="17:00"/></label>
    </div>
    <div className="fields">
      <label>Преподаватель<input name="teacher" required defaultValue={club.teacher} maxLength={100}/></label>
      <label>Количество мест<input type="number" name="capacity" min={1} max={500} required defaultValue={club.capacity}/></label>
    </div>
  </Form>
}

function LessonForm({lesson,day,club}:{lesson?:Lesson;day:string;club?:number}){
  const {db,run,setDay}=useCenter()
  const [id,select]=useState(lesson?.club??club)
  const item=lesson&&(lesson.club??undefined)===id?lesson:db.clubs.find(c=>c.id===id)
  async function save(v:Values){
    if(await run({type:'lesson',id:lesson?.id,club:id,day:v.day,start:v.start,finish:v.finish,activity:activity(v)},'Занятие сохранено'))setDay(v.day)
  }
  return <Form save={save} remove={lesson&&{command:{type:'delete_lesson',id:lesson.id},title:'Удалить занятие?'}}>
    <small>Преподаватель и время меняются только для этого занятия.</small>
    <label>Абонемент для входа<SelectField value={String(id??'')} onChange={v=>select(Number(v)||undefined)}
      options={[{value:'',label:'Спортзал'},...db.clubs.filter(c=>c.active!==0||c.id===lesson?.club).map(c=>({value:String(c.id),label:c.name}))]}/></label>
    {!!lesson?.cancelled&&<small>Занятие отменено. После изменения его можно восстановить в расписании.</small>}
    <When day={day} item={lesson}/>
    <ActivityFields key={id??0} item={item}/>
  </Form>
}

function Attendance({id,club}:{id:number|null;club?:number}){
  const {db,run,today,busy}=useCenter()
  const lesson=id===null?undefined:db.lessons.find(l=>l.id===id)
  const item=lesson??db.clubs.find(c=>c.id===club)!
  const day=lesson?.day??today
  const group=lesson?lesson.club:club
  const [query,setQuery]=useState('')
  const roster=useMemo(()=>lesson?.cancelled?[]:buildRows(db,day).flatMap<{client:Client;entry:Entry;visits:Visit[];dailyTotal:number}>(({client,entries})=>{
    const passes=entries.filter(e=>e.pass.club===group)
    const visits=passes.flatMap(e=>e.visits.filter(v=>v.lesson===id&&v.day===day))
      .sort((a,b)=>a.recorded.localeCompare(b.recorded)||a.id-b.id)
    const dailyTotal=passes.reduce((sum,e)=>sum+e.visits.filter(v=>v.day===day).length,0)
    const eligibleEntry=passes.find(active)??passes.find(canCheckIn)
    if(eligibleEntry) return [{entry:eligibleEntry,client,visits,dailyTotal}]
    if(visits.length) {
      const lastPass=visits[visits.length-1].pass
      const lastEntry=passes.find(e=>e.pass.id===lastPass)??passes[0]
      return [{entry:lastEntry,client,visits,dailyTotal}]
    }
    return []
  }),[db,lesson,group,day,id])
  const list=roster.filter(({client})=>matches(client,query))
  const count=roster.filter(row=>row.visits.length>0).length
  const full=!!lesson&&count>=lesson.capacity
  return <>
    <div className="line"><SymbolBox item={item}/><div className="grow">
      <b>{item.name}</b>
      <small>{lesson?format(day)+' · '+lesson.start+' – '+lesson.finish+' · '+lesson.teacher:'Без расписания · Сегодня, по текущему времени'}</small>
    </div></div>
    <div className="between">
      {lesson?.cancelled?<b className="cancelledLesson">Занятие отменено</b>:<b>Посещения · {count}{lesson&&' из '+lesson.capacity}</b>}
      {lesson&&!count&&<LessonActions lesson={lesson}/>}
    </div>
    {!lesson?.cancelled&&<>
      {lesson&&!!count&&<small>Для изменения или отмены занятия сначала отмените все отметки.</small>}
      {day!==today&&<small>Новые посещения отмечаются только сегодня, по текущему времени.</small>}
      <Filter value={query} onChange={setQuery}/>
      <div className="roster">
        {!list.length&&<Empty icon={Users}>Нет клиентов с подходящим абонементом</Empty>}
        {list.map(({entry,client,visits,dailyTotal})=>{
          const {pass,left,status}=entry
          const latest=visits[visits.length-1]
          const times=visitTimesLabel(visits)
          const blockedFull=full&&visits.length===0
          const overdue=overdueLeft(entry)>0
          const hadOverdue=visits.some(v=>v.day>pass.finish)
          const reason=!canCheckIn(entry)?status:day!==today?'Только сегодня':blockedFull?'Мест нет':dailyTotal>=24?'Лимит 24':''
          return <div className="between" key={pass.id}>
            <Customer client={client}/><span className="grow"/>
            <span className="stack">
              {visits.length>0&&<small title={times.full}>{visits.length===1?'В '+times.short:times.short}{hadOverdue&&<> <span className="overdueBadge">После срока</span></>}</small>}
              {pass.quota&&<small className={overdue?'overdueText':undefined}>{overdue?'Просрочен · ост. ':'Ост. '}{left} из {pass.quota}</small>}
            </span>
            <CheckInButton
              count={visits.length}
              canAdd={!reason}
              reason={reason}
              busy={busy}
              markTitle={overdue?`Отметить после срока (истёк ${format(pass.finish)})`:visits.length?`Добавить ещё отметку (${visits.length+1})`:'Отметить посещение'}
              undoTitle={latest?`Отменить отметку в ${time(latest.recorded)}`:undefined}
              onMark={()=>run({type:'visit',pass:pass.id,lesson:id},overdue?'Отмечено (после срока)':visits.length?`Отметка №${visits.length+1}`:'Посещение отмечено',true)}
              onUndo={latest?()=>run({type:'undo_visit',id:latest.id},'Посещение отменено',true):undefined}
            />
          </div>
        })}
      </div>
    </>}
  </>
}

function InvoiceForm({invoice:i}:{invoice?:Invoice}){
  const {run,today}=useCenter()
  if(i)return <div className="stack"><b>№ {i.number} от {format(i.day)}</b><p>{i.company}</p><p>{i.memo}</p><h2>{money(i.amount)}</h2></div>
  return <Form save={v=>run({type:'invoice',...v,amount:Number(v.amount)},'Накладная добавлена')}>
    <div className="fields"><label>Номер<input name="number" required maxLength={80}/></label><label>Дата<DateField name="day" initial={today}/></label></div>
    <label>Поставщик<input name="company" required maxLength={150}/></label>
    <label>Сумма, ₽<input name="amount" type="number" required min={1} max={99999999}/></label>
    <label>Описание<textarea name="memo" rows={3} maxLength={1000}/></label>
  </Form>
}

const freezeDayForms = { one: 'день', few: 'дня', many: 'дней', other: 'дней' }
const freezePlural = new Intl.PluralRules('ru')
function freezeDaysLabel(n: number) {
  return `${n} ${freezeDayForms[freezePlural.select(n) as keyof typeof freezeDayForms] ?? 'дней'}`
}
function FreezeForm({pass}:{pass:Pass}){
  const {today,run,busy,open}=useCenter()
  const [from,setFrom]=useState(today)
  const defaultTo=useMemo(()=>{
    const d=parse(today); d.setDate(d.getDate()+6); return iso(d)
  },[today])
  const [to,setTo]=useState(defaultTo)
  const validRange=!!from&&!!to&&from<=to&&from>=pass.start&&from<=pass.finish
  const days=validRange?Math.round((parse(to).getTime()-parse(from).getTime())/86400000)+1:0
  const validDays=days>=1&&days<=365
  const newEnd=useMemo(()=>{
    if(!validRange||!validDays) return ''
    const d=parse(pass.finish); d.setDate(d.getDate()+days); return iso(d)
  },[pass.finish,days,validRange,validDays])
  const err=!from||!to?'Укажите обе даты заморозки':
    from>to?'Дата окончания раньше даты начала':
    from<pass.start?'Дата начала раньше старта абонемента ('+format(pass.start)+')':
    from>pass.finish?'Дата начала позже окончания абонемента ('+format(pass.finish)+')':
    !validDays?'Можно заморозить не более чем на 365 дней':''
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(err) return
    await run({type:'freeze',id:pass.id,from,to},'Абонемент заморожен')
  }
  return <form onSubmit={save}>
    <div className="fields">
      <label>С<DateField label="Начало заморозки" initial={today} onChange={setFrom}/></label>
      <label>По<DateField label="Окончание заморозки" initial={defaultTo} onChange={setTo}/></label>
    </div>
    {err?<p className="fieldError">{err}</p>:
      <div className="freezeSummary">
        <div className="between"><span>Дней заморозки</span><b>{freezeDaysLabel(days)}</b></div>
        <div className="between"><span>Текущий срок</span><span>до {format(pass.finish)}</span></div>
        <div className="between"><span>Новый срок</span><b>до {format(newEnd)}</b></div>
      </div>}
    <p>Пока действует заморозка, по абонементу нельзя отмечать посещения.</p>
    <div className="footer">
      <span className="grow"/>
      <button type="button" className="outline" onClick={()=>open(null)}>Отмена</button>
      <button className="primary" type="submit" disabled={busy||!!err}>Заморозить</button>
    </div>
  </form>
}

function ShiftForm(){
  const {db,today,run}=useCenter()
  const current=shift(db)
  const activeAdmins=useMemo(()=>[...db.admins].filter(a=>a.active).sort((a,b)=>a.id-b.id),[db.admins])
  const nowHHMM=()=>{const d=new Date();return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')}
  const [adminId,setAdminId]=useState<string>(()=>{
    const guess=currentScheduledAdmin(db,today,nowHHMM())??current?.opened_by
    return guess?String(guess):''
  })
  const [closeStatus,setCloseStatus]=useState<'ok'|'issue'>('ok')
  const [closeNote,setCloseNote]=useState('')
  const sales=db.passes.filter(p=>p.shift===current?.id)
  const plannedToday=useMemo(()=>db.work_shifts.filter(w=>w.day===today).sort((a,b)=>a.start.localeCompare(b.start)),[db.work_shifts,today])
  const adminOptions=[
    {value:'',label:'Не указан'},
    ...activeAdmins.map(a=>({value:String(a.id),label:a.name})),
  ]
  if(current?.opened_by&&!activeAdmins.some(a=>a.id===current.opened_by)){
    const prev=adminById(db,current.opened_by)
    if(prev) adminOptions.push({value:String(prev.id),label:prev.name+' (архив)'})
  }
  function save(){
    const selectedAdmin=adminId?Number(adminId):null
    if(current){
      return run({type:'close_shift',admin:selectedAdmin,close_status:closeStatus,close_note:closeNote},'Смена закрыта')
    }
    return run({type:'open_shift',admin:selectedAdmin},'Смена открыта')
  }
  return <Form save={save} submit={current?'Закрыть смену':'Открыть смену'}>
    {current?<>
      <p>
        Смена № {current.id} открыта {format(current.opened)} в {time(current.opened)}
        {current.opened_by?` · ${adminName(db,current.opened_by)}`:''}. Продаж — {sales.length}.
      </p>
      {plannedToday.length>0&&<small>По графику сегодня: {plannedToday.map(w=>`${shortName(adminName(db,w.admin))} (${w.start}–${w.finish})`).join(', ')}</small>}
      <div className="between">Наличные<b>{money(total(sales,'cash'))}</b></div>
      <div className="between">Карта<b>{money(total(sales,'card'))}</b></div>
      <div className="between"><b>Итого</b><h2>{money(total(sales))}</h2></div>
      {adminOptions.length>1&&<label>Кто закрывает смену<SelectField value={adminId} onChange={setAdminId} options={adminOptions}/></label>}
      <div className="segments tabs">
        <button type="button" className={closeStatus==='ok'?'chosen':''} onClick={()=>setCloseStatus('ok')}><CheckCircle2 size={15}/>Штатно</button>
        <button type="button" className={closeStatus==='issue'?'chosen':''} onClick={()=>setCloseStatus('issue')}><AlertTriangle size={15}/>Есть замечание</button>
      </div>
      <label>Комментарий к закрытию<textarea rows={2} maxLength={500} value={closeNote} onChange={e=>setCloseNote(e.target.value)} placeholder="Например: касса сведена, ключи переданы"/></label>
    </>:<>
      <p>Откройте смену для оформления продаж. Суммы наличных и оплат по карте будут учитываться отдельно.</p>
      {plannedToday.length>0&&<small>По графику сегодня: {plannedToday.map(w=>`${shortName(adminName(db,w.admin))} (${w.start}–${w.finish})`).join(', ')}</small>}
      {adminOptions.length>1&&<label>Кто открывает смену<SelectField value={adminId} onChange={setAdminId} options={adminOptions}/></label>}
    </>}
  </Form>
}

function WorkShiftForm({day,workShift,preset}:{day:string;workShift?:WorkShift;preset?:WorkShiftKind}){
  const {db,run,notify}=useCenter()
  const activeAdmins=useMemo(()=>[...db.admins].filter(a=>a.active).sort((a,b)=>a.id-b.id),[db.admins])
  const initialKind:WorkShiftKind=workShift?.kind??preset??'full'
  const [kind,setKind]=useState<WorkShiftKind>(initialKind)
  const [start,setStart]=useState(workShift?.start??(initialKind==='custom'?'10:00':SHIFT_PRESETS[initialKind].start))
  const [finish,setFinish]=useState(workShift?.finish??(initialKind==='custom'?'14:00':SHIFT_PRESETS[initialKind].finish))
  const [admin,setAdmin]=useState<number|undefined>(workShift?.admin??activeAdmins[0]?.id)
  const [note,setNote]=useState(workShift?.note??'')
  const [timeKey,setTimeKey]=useState(0)

  const pickAdmins=[...activeAdmins]
  if(workShift&&!pickAdmins.some(a=>a.id===workShift.admin)){
    const old=adminById(db,workShift.admin)
    if(old) pickAdmins.push(old)
  }

  function applyPreset(next:WorkShiftKind){
    setKind(next)
    if(next!=='custom'){
      setStart(SHIFT_PRESETS[next].start)
      setFinish(SHIFT_PRESETS[next].finish)
      setTimeKey(k=>k+1)
    }
  }

  async function save(v:Values){
    if(!admin){notify('Выберите администратора',true);return}
    await run({
      type:'work_shift',
      id:workShift?.id,
      day:v.day||day,
      admin,
      start:v.start||start,
      finish:v.finish||finish,
      kind,
      note:note.trim(),
    },workShift?'Смена обновлена':'Смена добавлена')
  }

  const mins=shiftMinutes(start,finish)
  return <Form save={save} submit={workShift?'Сохранить':'Поставить смену'}
    remove={workShift&&{command:{type:'delete_work_shift',id:workShift.id},title:'Удалить смену из графика?'}}>
    <div className="shiftPresets">
      {([
        ['morning','1-я смена','08–15 · 7ч'],
        ['evening','2-я смена','15–22 · 7ч'],
        ['full','Полная','08–22 · 14ч'],
        ['custom','Свои часы','произвольно'],
      ] as const).map(([k,lbl,sub])=>(
        <button key={k} type="button" className={'shiftPresetBtn'+(kind===k?' chosen':'')} onClick={()=>applyPreset(k)}>
          <span>{lbl}</span>
          <small>{sub}</small>
        </button>
      ))}
    </div>
    <div className="when" key={timeKey}>
      <label>Дата<DateField name="day" initial={workShift?.day??day}/></label>
      <label>Начало<TimeField name="start" initial={start} onChange={setStart}/></label>
      <label>Окончание<TimeField name="finish" initial={finish} onChange={setFinish}/></label>
    </div>
    {mins>0&&<small>Длительность смены: {fmtHours(mins)}</small>}
    <div className="stack" style={{gap:8}}>
      <span className="fieldCaption">Администратор</span>
      <div className="adminQuickGrid">
        {pickAdmins.map(a=>(
          <button key={a.id} type="button" className={`adminPickBtn shTint${a.color%5}${admin===a.id?' chosen':''}`} onClick={()=>setAdmin(a.id)}>
            <span className={`shAdminAvatar shTint${a.color%5}`}>{initials(a.name)}</span>
            <span>{a.name}{!a.active?' (архив)':''}</span>
          </button>
        ))}
      </div>
    </div>
    <label>Комментарий<input maxLength={300} value={note} onChange={e=>setNote(e.target.value)} placeholder="Например: замена, сокращённый день"/></label>
  </Form>
}

function HolidayForm({day,holiday}:{day:string;holiday?:Holiday}){
  const {run}=useCenter()
  const [title,setTitle]=useState(holiday?.title??'Праздничный день')
  const [closed,setClosed]=useState(holiday?!!holiday.closed:false)
  return <Form save={()=>run({type:'set_holiday',day,title,closed},holiday?'Праздник обновлён':'День отмечен как праздничный')}
    submit="Сохранить"
    remove={holiday&&{command:{type:'delete_holiday',day},title:'Убрать отметку праздника?'}}>
    <p>Дата: <b>{format(day,'weekday')}</b></p>
    <label>Название<input required maxLength={120} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Например: Новый год, 8 Марта"/></label>
    <label className="toggleRow">
      <span>Центр закрыт (выходной день)</span>
      <input type="checkbox" checked={closed} onChange={e=>setClosed(e.target.checked)}/>
    </label>
    <small>{closed?'Календарь отметит день как выходной.':'День отметится значком праздника, смены на него можно ставить как обычно.'}</small>
  </Form>
}

const ADMIN_COLOR_NAMES=['Синий','Фиолетовый','Бирюзовый','Малиновый','Янтарный']
function AdminsManager(){
  const {db,run,busy}=useCenter()
  const [editing,setEditing]=useState<Admin|null>(null)
  const [name,setName]=useState('')
  const [phone,setPhone]=useState('')
  const [color,setColor]=useState(()=>db.admins.length%5)
  const sorted=useMemo(()=>[...db.admins].sort((a,b)=>b.active-a.active||a.id-b.id),[db.admins])

  function startEdit(a:Admin){
    setEditing(a)
    setName(a.name)
    setPhone(a.phone)
    setColor(a.color%5)
  }
  function resetForm(){
    setEditing(null)
    setName('')
    setPhone('')
    setColor(db.admins.length%5)
  }
  async function save(e:FormEvent){
    e.preventDefault()
    if(!name.trim()) return
    const ok=await run({type:'admin',id:editing?.id,name:name.trim(),phone:phone.trim(),color,active:editing?!!editing.active:true},editing?'Администратор обновлён':'Администратор добавлен',true)
    if(ok) resetForm()
  }
  return <div className="stack" style={{gap:16,alignItems:'stretch'}}>
    <form onSubmit={save} style={{display:'flex',flexDirection:'column',gap:12}}>
      <div className="fields">
        <label>Имя<input required maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder="Например: Анна Соколова"/></label>
        <label>Телефон (необязательно)<input maxLength={30} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+7"/></label>
      </div>
      <div className="between" style={{flexWrap:'wrap',gap:10}}>
        <div className="colorSwatches" role="radiogroup" aria-label="Цвет в календаре">
          {ADMIN_COLOR_NAMES.map((label,idx)=>(
            <button key={idx} type="button" className={`colorSwatch shTint${idx}${color===idx?' chosen':''}`} title={label} aria-label={label} onClick={()=>setColor(idx)}>
              {color===idx&&<Check size={14} strokeWidth={3}/>}
            </button>
          ))}
        </div>
        <div className="line" style={{gap:8}}>
          {editing&&<button type="button" className="outline small" onClick={resetForm}>Отмена</button>}
          <button type="submit" className="primary small" disabled={busy}>
            {editing?'Сохранить':<><Plus size={14}/>Добавить</>}
          </button>
        </div>
      </div>
    </form>

    <div className="adminList">
      {!sorted.length&&<small className="muted" style={{padding:'12px 4px'}}>Администраторов пока нет — добавьте первого выше.</small>}
      {sorted.map(a=>(
        <div key={a.id} className={'adminRow'+(a.active?'':' isArchived')}>
          <span className={`shAdminAvatar lg shTint${a.color%5}`}>{initials(a.name)}</span>
          <div className="stack grow" style={{gap:1}}>
            <b>{a.name}{!a.active?' · архив':''}</b>
            {a.phone&&<small>{a.phone}</small>}
          </div>
          <button type="button" className="iconbtn" title="Изменить" aria-label="Изменить" onClick={()=>startEdit(a)}><Pencil size={15}/></button>
          {a.active?(
            <button type="button" className="iconbtn" title="Убрать (или в архив, если есть смены)" aria-label="Убрать" onClick={()=>run({type:'delete_admin',id:a.id},'Список администраторов обновлён',true)}><Trash2 size={15}/></button>
          ):(
            <button type="button" className="iconbtn" title="Вернуть из архива" aria-label="Вернуть" onClick={()=>run({type:'admin',id:a.id,name:a.name,phone:a.phone,color:a.color,active:true},'Администратор восстановлен',true)}><RotateCcw size={15}/></button>
          )}
        </div>
      ))}
    </div>
  </div>
}

function fmtBytes(bytes:number){
  if(bytes<1024) return `${bytes} Б`
  if(bytes<1024*1024) return `${Math.max(1,Math.round(bytes/1024))} КБ`
  return `${(bytes/(1024*1024)).toFixed(1).replace('.',',')} МБ`
}
function fmtStamp(s:string){
  if(!s) return '—'
  const date=format(s,'short')
  const clock=s.slice(11,19)
  return clock?`${date}, ${clock}`:date
}
function SettingsView(){
  const {demo,theme,setTheme,replaceDB,notify}=useCenter()
  const [state,setState]=useState<BackupState>()
  const [loading,setLoading]=useState(true)
  const [working,setWorking]=useState(false)
  const [confirmName,setConfirmName]=useState<string|null>(null)
  useEffect(()=>{
    let alive=true
    ;(async()=>{
      try{
        const next=isTauri()?await invoke<BackupState>('list_backups',{demo}):await mockListBackups(demo)
        if(alive) setState(next)
      }catch(e){if(alive) notify(String(e),true)}
      finally{if(alive) setLoading(false)}
    })()
    return ()=>{alive=false}
  },[demo])
  async function createBackup(){
    if(working) return
    setWorking(true)
    try{
      const res=isTauri()
        ?await invoke<{item:BackupItem;state:BackupState}>('create_backup',{demo})
        :await mockCreateBackup(demo)
      setState(res.state)
      setConfirmName(null)
      notify(`Копия сохранена: ${res.item.name}`)
    }catch(e){notify(String(e),true)}
    finally{setWorking(false)}
  }
  async function restoreBackup(name:string){
    if(working) return
    setWorking(true)
    try{
      const res=isTauri()
        ?await invoke<{db:Database;state:BackupState}>('restore_backup',{demo,name})
        :await mockRestoreBackup(demo,name)
      replaceDB(res.db)
      setState(res.state)
      setConfirmName(null)
      notify('База восстановлена. Предыдущее состояние сохранено в копию.')
    }catch(e){notify(String(e),true)}
    finally{setWorking(false)}
  }
  async function openFolder(){
    if(!isTauri()){notify('Открытие папки доступно в установленном приложении');return}
    try{await invoke<string>('open_backup_folder')}
    catch(e){notify(String(e),true)}
  }
  return <div className="settingsView">
    <div className="options">
      <h3>Тема оформления</h3>
      <div className="segments tabs">
        <button type="button" className={theme==='dark'?'chosen':''} onClick={()=>setTheme('dark')}><Moon/>Тёмная</button>
        <button type="button" className={theme==='light'?'chosen':''} onClick={()=>setTheme('light')}><Sun/>Светлая</button>
      </div>
    </div>
    <div className="backupSection">
      <div className="between">
        <div className="stack">
          <h3>Резервные копии</h3>
          <small>{demo?'Демонстрационная база':'Рабочая база'}</small>
        </div>
        <button type="button" className="soft small" onClick={openFolder}><FolderOpen/>Открыть папку</button>
      </div>
      <div className="backupPath" title={state?.folder}>{state?.folder??(loading?'Загружаем…':'—')}</div>
      <button type="button" className="primary backupCreate" disabled={working||loading} onClick={createBackup}><Archive/>{working?'Выполняем…':'Создать копию'}</button>
      <div className="backupList">
        {loading?<small className="muted">Загружаем список копий…</small>
          :!state?.items.length?<small className="muted">Копий пока нет</small>
          :state.items.map(item=><div className="backupRow" key={item.name}>
            {confirmName===item.name?<div className="backupConfirm">
              <p>Восстановить копию от {fmtStamp(item.created)}? Текущая база предварительно сохранится.</p>
              <div className="line">
                <span className="grow"/>
                <button type="button" className="outline small" disabled={working} onClick={()=>setConfirmName(null)}>Отмена</button>
                <button type="button" className="danger small" disabled={working} onClick={()=>restoreBackup(item.name)}>Восстановить</button>
              </div>
            </div>:<div className="between">
              <div className="stack">
                <div className="line backupTitle">
                  <b>{fmtStamp(item.created)}</b>
                  {item.safety&&<span className="backupTag">Перед восстановлением</span>}
                </div>
                <small>{item.name} · {fmtBytes(item.size)}</small>
              </div>
              <button type="button" className="soft small" disabled={working} onClick={()=>setConfirmName(item.name)}><RotateCcw/>Восстановить</button>
            </div>}
          </div>)}
      </div>
    </div>
  </div>
}

export default function Dialogs({dialog:d,children}:{dialog:Dialog;children:ReactNode}){
  const {db,open,run}=useCenter()
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{ref.current?.showModal()},[])
  if(d.kind==='contract'){
    const c=db.clients.find(x=>x.id===d.client)
    if(!c) return null
    return <dialog ref={ref} className="contract-dialog" aria-label="Договор (Оферта)" onCancel={()=>open(null)} onClick={e=>{if(e.target===ref.current)open(null)}}>
      <ContractView client={c} initialPassId={d.pass}/>
      {children}
    </dialog>
  }
  const [title,content]=(():[string,ReactNode]=>{
    switch(d.kind){
      case 'note':return [d.rental?'Аренда на день рождения':d.note?'Заметка':'Новая запись',<NoteForm {...d}/>]
      case 'client':return [d.client?'Изменить данные':'Новый клиент',<ClientForm {...d}/>]
      case 'sale':return ['Новая продажа',<SaleForm {...d}/>]
      case 'club':return [d.club?'Изменить группу':'Новая группа',<ClubForm {...d}/>]
      case 'clubRule':return ['Расписание · '+(db.clubs.find(c=>c.id===d.club)?.name??'Группа'),<ClubRuleForm club={d.club} day={d.day}/>]
      case 'lesson':return [d.lesson?'Изменить занятие':'Новое занятие',<LessonForm {...d}/>]
      case 'groupAttendance':return ['Отметить посещение',<Attendance id={null} club={d.club}/>]
      case 'attendance':return ['Занятие',<Attendance id={d.id}/>]
      case 'invoice':return [d.invoice?'Накладная':'Новая накладная',<InvoiceForm {...d}/>]
      case 'shift':return [shift(db)?'Закрытие смены':'Открытие смены',<ShiftForm/>]
      case 'workShift':return [d.workShift?'Изменить смену':'Новая смена',<WorkShiftForm day={d.day} workShift={d.workShift} preset={d.preset}/>]
      case 'holiday':return ['Праздничный день',<HolidayForm day={d.day} holiday={d.holiday}/>]
      case 'admins':return ['Администраторы',<AdminsManager/>]
      case 'freeze':return ['Заморозка абонемента',<FreezeForm pass={d.pass}/>]
      case 'confirm':return [d.title,<Form save={async()=>{if(await run(d.command,d.success))d.onDone?.()}} submit={d.button}><p>{d.message}</p></Form>]
      case 'mode':return ['Настройки',<SettingsView/>]
    }
  })()
  return <dialog ref={ref} aria-label={title} onCancel={()=>open(null)} onClick={e=>{if(e.target===ref.current)open(null)}}>
    <div className="modal"><div className="between"><h2>{title}</h2><button className="iconbtn" aria-label="Закрыть" onClick={()=>open(null)}><X/></button></div>{content}</div>
    {children}
  </dialog>
}
