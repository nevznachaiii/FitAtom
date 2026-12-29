import { IconOptions } from './Icons'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { X, Check, Trash2, Pencil, PartyPopper, NotebookPen, Database as DbIcon, Users, RotateCcw } from 'lucide-react'
import { useCenter, type Dialog, type Client, type Activity, type Note, type Rental, type Lesson, type Invoice, type Command, format, money, total, time, matches, status, remaining, shift, iso, parse } from './model'
import { Customer, Empty, Filter, SymbolBox, activities, DateField, TimeField } from './ui'

type Values = Record<string,string>
function Form({children,save,submit='Сохранить',remove}:{children:ReactNode; save:(values:Values)=>void; submit?:string;remove?:{command:Command;title:string}}){
  const {open,run,busy}=useCenter()
  const [confirm,setConfirm]=useState(false)
  function send(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(!confirm) save(Object.fromEntries(new FormData(e.currentTarget)) as Values)
  }
  return <form onSubmit={send}>
    {children}
    {remove&&confirm?<div className="footer">
      <b>{remove.title}</b><span className="grow"/>
      <button type="button" className="outline" onClick={()=>setConfirm(false)}>Нет</button>
      <button type="button" className="danger" onClick={()=>run(remove.command,'Запись удалена')}>Удалить</button>
    </div>:<div className="footer">
      {remove&&<button type="button" title="Удалить" className="iconbtn remove" onClick={()=>setConfirm(true)}><Trash2/></button>}
      <span className="grow"/>
      <button type="button" className="outline" onClick={()=>open(null)}>Отмена</button>
      <button className="primary" type="submit" disabled={busy}>{submit}</button>
    </div>}
  </form>
}

function Rooms({initial,onChange}:{initial?:string;onChange?:(s:string)=>void}){
  const {db}=useCenter()
  const rooms=new Set([...db.clubs,...db.rentals,...db.lessons].map(a=>a.room))
  return <label>Площадка<input name="room" list="rooms" required defaultValue={initial} onChange={e=>onChange?.(e.target.value)} placeholder="Название зала или студии" maxLength={70}/>
    <datalist id="rooms">{[...rooms].map(s=><option key={s}>{s}</option>)}</datalist>
  </label>
}
function When({day,item,onChange}:{day:string;item?:Rental|Lesson;onChange?:(s:string)=>void}){
  return <div className="when">
    <label>Дата<DateField name="day" initial={day} onChange={onChange}/></label>
    <label>Начало<TimeField name="start" initial={item?.start}/></label>
    <label>Окончание<TimeField name="finish" initial={item?.finish}/></label>
  </div>
}
function RentalSlot({rental,day}:{rental?:Rental;day:string}){
  const {db}=useCenter()
  const [date,setDate]=useState(day)
  const [room,setRoom]=useState(rental?.room??'')
  const normalize=(s:string)=>s.toLowerCase().trim().replace(/\s+/g,' ')
  const occupied=[...db.rentals.filter(r=>r.id!==rental?.id),...db.lessons]
    .filter(r=>r.day===date&&normalize(r.room)===normalize(room)).sort((a,b)=>a.start.localeCompare(b.start))
  return <>
    <When day={day} item={rental} onChange={setDate}/>
    <Rooms initial={room} onChange={setRoom}/>
    {!!occupied.length&&<small className="occupied">Площадка занята · {occupied.map(r=>r.start+'–'+r.finish).join(', ')}</small>}
  </>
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
    <label>Представитель ребёнка<input name="guardian" placeholder="Если клиент — ребёнок" maxLength={120} defaultValue={client?.guardian}/></label>
  </>
}
function person(v:Values) {return {name:v.name,phone:v.phone,guardian:v.guardian}}
function ClientForm({client}:{client?:Client}){
  const {run,navigate}=useCenter()
  async function save(v:Values) {
    const data=await run({type:'client',id:client?.id,person:person(v)},'Клиент сохранён')
    if(data&&!client)navigate({section:'Спортзал',client:data.clients[0].id})
  }
  return <Form save={save}><PersonFields client={client}/></Form>
}

function SaleForm({client,club}:{client?:number;club?:number}){
  const {db,today,run,navigate,notify}=useCenter()
  const [fresh,setFresh]=useState(!db.clients.length)
  const [who,select]=useState(client)
  const [q,setQ]=useState('')
  const [start,setStart]=useState(today)
  const [days,setDays]=useState(30)
  const [direction,choose]=useState(club)
  const [limited,setLimited]=useState(!!club)
  const end=parse(start)
  end.setDate(end.getDate()+days-1)
  async function save(v:Values) {
    if(!fresh&&!who){notify('Выберите клиента из списка',true);return}
    const data=await run({type:'sale',client:fresh?null:who,person:fresh?person(v):null,club:direction,
      start,days,quota:limited?Number(v.quota):null,amount:Number(v.amount),payment:v.payment},'Продажа проведена')
    if(data)navigate({section:direction?'Группы':'Спортзал',client:data.passes[0].client,club:direction})
  }
  return <Form save={save} submit="Провести продажу">
    <div className="segments tabs"><button type="button" disabled={!db.clients.length} className={!fresh?'chosen':''} onClick={()=>setFresh(false)}>Из базы</button>
      <button type="button" className={fresh?'chosen':''} onClick={()=>setFresh(true)}>Новый клиент</button></div>
    {fresh?<PersonFields/>:who?<div className="between">
      <Customer client={db.clients.find(c=>c.id===who)!}/>
      <button type="button" className="textbtn" onClick={()=>select(undefined)}>Изменить</button>
    </div>:<div className="pick">
      <Filter value={q} onChange={setQ}/>
      <div>{db.clients.filter(c=>matches(c,q)).map(c=><button type="button" key={c.id} onClick={()=>select(c.id)}><Customer client={c}/></button>)}</div>
    </div>}
    <div className="fields">
      <label>Направление<select value={direction??''} onChange={e=>{choose(Number(e.target.value)||undefined);setLimited(!!e.target.value)}}>
        <option value="">Спортзал</option>{db.clubs.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>Тип абонемента<select value={limited?'limit':'infinite'} onChange={e=>setLimited(e.target.value==='limit')}>
        <option value="infinite">Безлимит</option><option value="limit">По посещениям</option></select></label>
    </div>
    <div className={limited?'when':'fields'}>
      <label>Дата начала<DateField label="Дата начала" initial={today} onChange={setStart}/></label>
      <label>Срок, дней<input type="number" defaultValue={days} min={1} max={3660} required onChange={e=>setDays(Number(e.target.value))}/></label>
      {limited&&<label>Посещений<input type="number" name="quota" defaultValue="8" min={1} max={9999} required/></label>}
    </div>
    {start&&days>0&&days<=3660&&<small>Действует до {format(iso(end))} включительно</small>}
    <div className="fields">
      <label>Стоимость, ₽<input type="number" required name="amount" min={1} max={99999999}/></label>
      <label>Оплата<select name="payment"><option value="card">Карта</option><option value="cash">Наличные</option></select></label>
    </div>
  </Form>
}

function ActivityFields({item}:{item?:Activity}){
  return <>
    <label>Название<input name="name" required defaultValue={item?.name} maxLength={80}/></label>
    <div className="fields">
      <label>Преподаватель<input name="teacher" required defaultValue={item?.teacher} maxLength={100}/></label>
      <Rooms initial={item?.room}/>
    </div>
    <div className="fields">
      <label>Количество мест<input type="number" name="capacity" min={1} max={500} required defaultValue={item?.capacity??10}/></label>
      <label>Значок<select name="icon" defaultValue={item?.icon??'fitness'}>{Object.entries(activities).map(([v,[,name]])=><option key={v} value={v}>{name}</option>)}</select></label>
    </div>
  </>
}
const activity=(v:Values)=>({name:v.name,teacher:v.teacher,room:v.room,capacity:Number(v.capacity),icon:v.icon})
function ClubForm({club}:{club?:Activity}){
  const {run}=useCenter()
  return <Form save={v=>run({type:'club',id:club?.id,activity:activity(v)},'Группа сохранена')}>
    <ActivityFields item={club}/>{club&&<small>Изменения применятся к новым занятиям. Существующее расписание сохранится.</small>}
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
    <label>Абонемент для входа<select value={id??''} onChange={e=>select(Number(e.target.value)||undefined)}>
      <option value="">Спортзал</option>{db.clubs.map(c=><option value={c.id} key={c.id}>{c.name}</option>)}</select></label>
    <When day={day} item={lesson}/>
    <ActivityFields key={id??0} item={item}/>
  </Form>
}

function Attendance({id}:{id:number}){
  const {db,open,run,today}=useCenter()
  const lesson=db.lessons.find(l=>l.id===id)!
  const [query,setQuery]=useState('')
  const visits=db.visits.filter(v=>v.lesson===id)
  const list=db.passes.flatMap(pass=>{
    if(pass.club!==lesson.club)return []
    const client=db.clients.find(c=>c.id===pass.client)!
    const visit=visits.find(v=>v.pass===pass.id)
    if(!matches(client,query)||(!visit&&status(db,pass,lesson.day)!=='Активен'))return []
    return [{pass,client,visit}]
  })
  return <>
    <div className="line"><SymbolBox item={lesson}/><div className="grow"><b>{lesson.name} · {lesson.room}</b><small>{format(lesson.day)} · {lesson.start} – {lesson.finish} · {lesson.teacher}</small></div>
      {!visits.length&&<button title="Изменить занятие" className="iconbtn" onClick={()=>open({kind:'lesson',lesson,day:lesson.day})}><Pencil/></button>}
    </div>
    <h3>Посещения · {visits.length} из {lesson.capacity}</h3>
    {lesson.day>today&&<small>Отметить посещение можно в день занятия или позже.</small>}
    {!!visits.length&&<small>Для изменения занятия сначала отмените все отметки.</small>}
    <Filter value={query} onChange={setQuery}/>
    <div className="roster">
      {!list.length&&<Empty icon={Users}>Нет клиентов с подходящим абонементом</Empty>}
      {list.map(({pass,client,visit})=><div className="between" key={pass.id}>
        <Customer client={client}/><span className="grow"/>{pass.quota&&<small>Ост. {remaining(db,pass)}</small>}
        {visit?<button className="textbtn" onClick={()=>run({type:'undo_visit',id:visit.id},'Посещение отменено',true)}><RotateCcw/>Отменить</button>:
          <button className="soft small" disabled={lesson.day>today||visits.length>=lesson.capacity} onClick={()=>run({type:'visit',pass:pass.id,lesson:id},'Посещение отмечено',true)}><Check/>Отметить</button>}
      </div>)}
    </div>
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

function ShiftForm(){
  const {db,run}=useCenter()
  const current=shift(db)
  const sales=db.passes.filter(p=>p.shift===current?.id)
  return <Form save={()=>run({type:current?'close_shift':'open_shift'},current?'Смена закрыта':'Смена открыта')} submit={current?'Закрыть смену':'Открыть смену'}>
    {current?<>
      <p>Смена № {current.id} открыта {format(current.opened)} в {time(current.opened)}. Продаж — {sales.length}.</p>
      <div className="between">Наличные<b>{money(total(sales,'cash'))}</b></div>
      <div className="between">Карта<b>{money(total(sales,'card'))}</b></div>
      <div className="between"><b>Итого</b><h2>{money(total(sales))}</h2></div>
    </>:<p>Откройте смену для оформления продаж. Суммы наличных и оплат по карте будут учитываться отдельно.</p>}
  </Form>
}

export default function Dialogs({dialog:d,children}:{dialog:Dialog;children:ReactNode}){
  const {db,open,run,demo,switchMode}=useCenter()
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{ref.current?.showModal()},[])
  const [title,content]=(():[string,ReactNode]=>{
    switch(d.kind){
      case 'note':return [d.rental?'Аренда на день рождения':d.note?'Заметка':'Новая запись',<NoteForm {...d}/>]
      case 'client':return [d.client?'Изменить данные':'Новый клиент',<ClientForm {...d}/>]
      case 'sale':return ['Новая продажа',<SaleForm {...d}/>]
      case 'club':return [d.club?'Изменить группу':'Новая группа',<ClubForm {...d}/>]
      case 'lesson':return [d.lesson?'Изменить занятие':'Новое занятие',<LessonForm {...d}/>]
      case 'attendance':return ['Занятие',<Attendance id={d.id}/>]
      case 'invoice':return [d.invoice?'Накладная':'Новая накладная',<InvoiceForm {...d}/>]
      case 'shift':return [shift(db)?'Закрытие смены':'Открытие смены',<ShiftForm/>]
      case 'confirm':return [d.title,<Form save={()=>run(d.command,d.success)} submit={d.button}><p>{d.message}</p></Form>]
      case 'mode':return ['Настройки',<><IconOptions/><Form save={switchMode} submit={demo?'Перейти в рабочую базу':'Включить деморежим'}>
        <div className="line"><DbIcon size={20}/><b>{demo?'Открыта демонстрационная база':'Открыта рабочая база'}</b></div>
        <p>Данные хранятся на этом компьютере. Базы разделены. При переключении все записи сохранятся в своей базе.</p>
      </Form></>]
    }
  })()
  return <dialog ref={ref} aria-label={title} onCancel={()=>open(null)} onClick={e=>{if(e.target===ref.current)open(null)}}>
    <div className="modal"><div className="between"><h2>{title}</h2><button className="iconbtn" aria-label="Закрыть" onClick={()=>open(null)}><X/></button></div>{content}</div>
    {children}
  </dialog>
}
