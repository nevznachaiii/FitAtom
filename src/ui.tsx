import { useRef, useState, type ReactNode } from 'react'
import { Dumbbell, Palette, Bot, Music2, Flower2, GraduationCap, Search, CalendarDays, ChevronRight, Plus, UserRound } from 'lucide-react'
import { useCenter, initials, format, money, clubName, payment, time, iso, parse, type Pass, type Lesson, type Client, type Activity } from './model'

// Keep the familiar Russian input format even when WebView2 uses an English locale.
export function DateField({initial, onChange, name, label='Дата'}:{initial:string;onChange?:(value:string)=>void;name?:string;label?:string}){
  const [text,setText]=useState(format(initial))
  const input=useRef<HTMLInputElement>(null)
  const picker=useRef<HTMLInputElement>(null)
  const value=text.split('.').reverse().join('-')
  const valid=/^\d{4}-\d{2}-\d{2}$/.test(value)&&iso(parse(value))===value
  function change(s:string){
    const digits=s.replace(/\D/g,'').slice(0,8)
    const next=[digits.slice(0,2),digits.slice(2,4),digits.slice(4)].filter(Boolean).join('.')
    setText(next)
    const date=next.split('.').reverse().join('-')
    const ok=next.length===10&&iso(parse(date))===date
    input.current?.setCustomValidity(ok?'':'Введите дату в формате ДД.ММ.ГГГГ')
    onChange?.(ok?date:'')
  }
  return <span className="datefield">
    <input required ref={input} aria-label={label} placeholder="ДД.ММ.ГГГГ" value={text}
      onChange={e=>change(e.target.value)} onFocus={e=>e.target.select()}/>
    <input ref={picker} type="date" name={name} value={valid?value:''} tabIndex={-1} aria-hidden="true"
      onChange={e=>{if(e.target.value)change(format(e.target.value))}}/>
    <button className="iconbtn" type="button" aria-label="Открыть календарь" onClick={()=>picker.current?.showPicker()}><CalendarDays/></button>
  </span>
}

export function TimeField({initial,name}:{initial?:string;name:string}){
  const [text,setText]=useState(initial??'')
  return <input name={name} placeholder="ЧЧ:ММ" required value={text} onFocus={e=>e.target.select()}
    onChange={e=>{
      const digits=e.target.value.replace(/\D/g,'').slice(0,4)
      const next=digits.slice(0,2)+(digits.length>2?':'+digits.slice(2):'')
      setText(next)
      e.target.setCustomValidity(/^([01]\d|2[0-3]):[0-5]\d$/.test(next)?'':'Введите время от 00:00 до 23:59')
    }}/>
}

export const activities: Record<string, [typeof Dumbbell, string]> = {
  fitness: [Dumbbell,'Фитнес'], robot: [Bot,'Робототехника'], art: [Palette,'Творчество'],
  dance: [Music2,'Танцы и музыка'], yoga: [Flower2,'Йога'], study: [GraduationCap,'Обучение']
}
export function SymbolBox({item}:{item:Activity}) {
  const Icon = (activities[item.icon] ?? activities.study)[0]
  return <span className={'symbol '+item.icon}><Icon size={20}/></span>
}
export function Avatar({name}:{name:string}) {
  return <span className={'avatar av'+(name.charCodeAt(1)%5)}>{initials(name)}</span>
}
export function Empty({children,icon:Icon=CalendarDays}:{children:ReactNode;icon?:typeof CalendarDays}) {
  return <div className="empty"><Icon size={28}/>{children}</div>
}
export function Filter({value, onChange, hint='Поиск по имени, телефону или карте'}:{value:string; onChange:(s:string)=>void;hint?:string}) {
  return <label className="filter"><Search size={18}/><input type="search" value={value} onChange={e=>onChange(e.target.value)} placeholder={hint}/></label>
}
export function Customer({client}:{client:Client}) {
  return <span className="line"><Avatar name={client.name}/><span className="stack"><b>{client.name}</b><small>№ {client.id} · {client.phone}</small></span></span>
}
export function ClientButton({client,children}:{client:Client; children?:ReactNode}) {
  const {navigate,page}=useCenter()
  return <button className="row" onClick={()=>navigate({...page,client:client.id})}><Customer client={client}/><span className="grow"/>{children}<ChevronRight size={17}/></button>
}
export function Schedule({lessons,club,day}:{lessons:Lesson[];club?:number;day:string}) {
  const {db,open}=useCenter()
  const list = [...lessons].sort((a,b)=>(a.day+a.start).localeCompare(b.day+b.start))
  return <section className={club?"panel schedule":"panel agenda"}>
    <div className="panelhead"><div className="line"><h2>{club?'Ближайшие занятия':'Расписание'}</h2>
      {!club&&<span className="muted daylabel">{format(day,'day')}</span>}</div>
      <button className="soft" onClick={()=>open({kind:'lesson',day,club})}><Plus/>Добавить занятие</button>
    </div>
    {list.length===0 ? <Empty>Занятий пока нет</Empty>:<>
      {club&&<div className="lesson headings"><span>{club?'Дата и время':'Время'}</span><span>Занятие</span><span>Преподаватель</span><span>Место</span><span>Посещения</span></div>}
      {list.map(l=>!club?<button className="row event" key={l.id} onClick={()=>open({kind:"attendance",id:l.id})}>
        <b>{l.name}</b><span>{l.teacher}</span><span className="grow"/><b>{l.start}</b>
      </button>:<button key={l.id} className="lesson row" onClick={()=>open({kind:'attendance',id:l.id})}>
        <span className="duration">{club&&<small>{format(l.day,'day')}</small>}<b>{l.start}</b><span> – {l.finish}</span></span>
        <span className="line"><SymbolBox item={l}/><b>{l.name}</b></span>
        <span className="line teacher"><Avatar name={l.teacher}/>{l.teacher}</span>
        <span>{l.room}</span>
        <span className="count"><UserRound size={15}/><b>{db.visits.filter(v=>v.lesson===l.id).length}</b><span>/ {l.capacity}</span></span>
        <ChevronRight size={17}/>
      </button>)}
    </>}
  </section>
}
export function SalesList({sales}:{sales:Pass[]}) {
  const {db,page,navigate}=useCenter()
  return sales.length ? <>
    <div className="sale headings"><span>Дата и время</span><span>Клиент</span><span>Абонемент</span><span>Оплата</span><span>Сумма</span></div>
    {sales.map(s=>{
      const c=db.clients.find(c=>c.id===s.client)!
      return <button className="sale row" key={s.id} onClick={()=>navigate({...page,client:s.client})}>
        <span>{format(s.sold)}<small>{time(s.sold)}</small></span>
        <Customer client={c}/>
        <span>{clubName(db,s.club)}<small>{s.quota ? s.quota+' пос.':'Безлимит'}</small></span>
        <span>{payment[s.payment]}</span><b>{money(s.amount)}</b><ChevronRight size={16}/>
      </button>
    })}
  </> : <Empty>Продаж за этот период нет</Empty>
}
