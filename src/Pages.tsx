import { useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ArrowLeft, ChevronRight, Plus, Pencil, Check, Snowflake, Play, Download, FileText, Wallet, Banknote, CreditCard, Users, RotateCcw, UserRoundPlus, Dumbbell, BookUser } from 'lucide-react'
import { format, time, money, total, status, remaining, payment, matches, shift, iso, parse, clubName, useCenter, downloadCSV, type Pass } from './model'
import { ClientButton, Empty, Filter, SymbolBox, SalesList, Schedule, DateField } from './ui'

function Badge({pass}:{pass?:Pass}){
  const {db,today}=useCenter()
  const label=pass?status(db,pass,today):'Без абонемента'
  return <span className={'badge '+(label==='Активен'?'green':label==='Заморожен'?'blue':label==='Запланирован'?'purple':'')}>{label}</span>
}
export function Gym(){
  const {db,today,open}=useCenter()
  const [query,filter]=useState('')
  const [all,setAll]=useState(false)
  const clients=db.clients.filter(c=>matches(c,query)).map(c=>{
    const passes = db.passes.filter(p=>p.client===c.id)
    const gym=passes.filter(p=>!p.club)
    const pass=gym.find(p=>status(db,p,today)==='Активен')??gym[0]
    return {c,pass,show:all||!passes.length||!!pass}
  }).filter(item=>item.show)
  return <section className="panel">
    <div className="panelhead">
      <div className="segments"><button className={!all?'chosen':''} onClick={()=>setAll(false)}><Dumbbell/>Спортзал</button><button className={all?'chosen':''} onClick={()=>setAll(true)}><BookUser/>Все клиенты</button></div>
      <button className="soft" onClick={()=>open({kind:'client'})}><UserRoundPlus/>Добавить клиента</button>
    </div>
    <div className="pad"><Filter value={query} onChange={filter}/></div>
    {clients.length===0&&<Empty icon={Users}>Клиенты не найдены</Empty>}
    {clients.map(({c,pass})=><ClientButton client={c} key={c.id}>
      {!all&&<>{pass&&<small>до {format(pass.finish)}</small>}<Badge pass={pass}/></>}
    </ClientButton>)}
  </section>
}

function Freeze({p,compact=false}:{p:Pass;compact?:boolean}){
  const {open}=useCenter()
  return <button className={compact?'outline iconbtn':'outline small'} title={p.frozen?'Разморозить':'Заморозить'} onClick={()=>open({kind:'confirm',title:p.frozen?'Разморозить абонемент?':'Заморозить абонемент?',
        message:p.frozen?'Срок абонемента увеличится на число дней заморозки.':'Пока абонемент заморожен, по нему нельзя отмечать посещения.',
        button:p.frozen?'Разморозить':'Заморозить', command:{type:'freeze',id:p.id},success:p.frozen?'Абонемент разморожен':'Абонемент заморожен'})}>
        {p.frozen?<Play/>:<Snowflake/>}{!compact&&(p.frozen?'Разморозить':'Заморозить')}
      </button>
}

function ActivePass({p,compact=false}:{p:Pass;compact?:boolean}){
  const {db,run,today}=useCenter()
  const existing=db.visits.find(v=>v.day===today&&v.pass===p.id&&!v.lesson)
  return <div className="pass">
    <div className="between"><b>{clubName(db,p.club)}</b><Badge pass={p}/></div>
    <p>{format(p.start)} — {format(p.finish)} · {p.quota?'Осталось '+remaining(db,p)+' из '+p.quota:'Безлимит'}</p>
    {p.frozen&&<small>Заморожен с {format(p.frozen)}. Срок продлится при разморозке.</small>}
    {p.start<=today&&<div className="line actions">
      {!p.club&&!p.frozen&&<button className="primary small" disabled={!!existing} onClick={()=>run({type:'visit',pass:p.id},'Посещение отмечено')}><Check/>{existing?'Сегодня отмечен':'Отметить посещение'}</button>}
      {p.club&&!p.frozen&&<small>Посещения отмечаются в расписании</small>}
      {!compact&&<Freeze p={p}/>}
    </div>}
  </div>
}

export function ClientPage(){
  const {db,page,navigate,open,today,run}=useCenter()
  const client=db.clients.find(c=>c.id===page.client)!
  const [memo,setMemo]=useState(client.memo)
  const passes=db.passes.filter(p=>p.client===client.id)
  const active=passes.filter(p=>!['Истёк','Использован'].includes(status(db,p,today)))
  const visits=db.visits.filter(v=>passes.some(p=>p.id===v.pass))
  const first=active.find(p=>p.start<=today&&!p.club)??active.find(p=>p.start<=today)
  const sell=()=>open(shift(db)?{kind:'sale',client:client.id}:{kind:'shift'})
  return <>
    <section className="panel clientHead">
      <div className="between">
        <button className="line" title="Назад" onClick={()=>navigate({...page,client:undefined})}><ArrowLeft size={18}/><b>№ {client.id}</b></button>
        <span>{client.phone}</span>
      </div>
      <h1>{client.name}</h1>
      {client.guardian&&<p>Представитель — {client.guardian}</p>}
    </section>
    <div className="clientGrid">
      <div>
        <div className="line tools">
          <button className="outline iconbtn" title="Оформить абонемент" onClick={sell}><Plus/></button>
          {first&&active.length===1&&<Freeze p={first} compact/>}
          <button className="outline iconbtn" title="Изменить данные клиента" onClick={()=>open({kind:'client',client})}><Pencil/></button>
        </div>
      <section className="panel"><div className="panelhead"><h2>Заметки</h2></div>
        <div className="pad stack"><textarea rows={11} value={memo} onChange={e=>setMemo(e.target.value)} placeholder="Добавьте заметку…" maxLength={3000}/>
          <button className="outline small" disabled={client.memo===memo.trim()} onClick={()=>run({type:'memo',id:client.id,body:memo},'Заметки сохранены')}>Сохранить</button></div>
      </section>
      </div>
      <div>
        <section className="panel">
          <div className="panelhead"><h2>{active.length>1?'Абонементы':active[0]?.start>today?'Запланированный абонемент':'Активный абонемент'}</h2></div>
          {active.map(p=><ActivePass key={p.id} p={p} compact={first===p&&active.length===1}/>)}
          {!active.length&&<Empty>Нет активных абонементов<button className="textbtn" onClick={sell}>Оформить абонемент</button></Empty>}
        </section>
    <section className="panel"><div className="panelhead"><h2>История абонементов</h2></div>
      {!passes.length&&<Empty>Покупок пока нет</Empty>}
      {passes.map(p=><div key={p.id} className="row">
        <span className="stack grow"><b>{clubName(db,p.club)}</b><small>{format(p.start)} — {format(p.finish)}</small></span>
        <Badge pass={p}/><span>{payment[p.payment]}</span><b>{money(p.amount)}</b>
      </div>)}
    </section>
    <section className="panel"><div className="panelhead"><h2>Посещения</h2></div>
      {!visits.length&&<Empty>Посещений пока нет</Empty>}
      {visits.map(v=><div key={v.id} className="row">
        <span>{format(v.day)}</span><b className="grow">{db.lessons.find(l=>l.id===v.lesson)?.name??'Спортзал'}</b>
        <button className="textbtn" onClick={()=>open({kind:'confirm',title:'Отменить посещение?',message:'Отметка будет удалена из журнала, а занятие вернётся в абонемент.',button:'Отменить посещение',command:{type:'undo_visit',id:v.id},success:'Посещение отменено'})}><RotateCcw/>Отменить отметку</button>
      </div>)}
    </section>
      </div>
    </div>
  </>
}

export function Groups(){
  const {db,navigate,open,today}=useCenter()
  return <section className="panel">
    <div className="panelhead"><h2>Группы и кружки</h2><button className="soft" onClick={()=>open({kind:'club'})}><Plus/>Создать группу</button></div>
    {!db.clubs.length&&<Empty icon={Users}>Добавьте первую группу или кружок</Empty>}
    {db.clubs.map(c=><button key={c.id} className="row" onClick={()=>navigate({section:'Группы',club:c.id})}>
      <SymbolBox item={c}/><span className="stack grow"><b>{c.name}</b><small>{c.teacher} · {c.room}</small></span>
      <span className="line"><Users size={16}/> Активных абонементов — {db.passes.filter(p=>p.club===c.id&&status(db,p,today)==='Активен').length}</span>
      <ChevronRight size={17}/>
    </button>)}
  </section>
}

export function ClubPage(){
  const {db,page,navigate,today,open}=useCenter()
  const club=db.clubs.find(c=>c.id===page.club)!
  const passes=db.passes.filter(p=>p.club===club.id)
  const people=db.clients.filter(c=>passes.some(p=>p.client===c.id))
  return <>
    <button className="textbtn" onClick={()=>navigate({section:'Группы'})}><ArrowLeft/>Все группы</button>
    <section className="panel identity">
      <SymbolBox item={club}/><div className="grow"><h2>{club.name}</h2><p>{club.teacher} · {club.room} · Мест на занятии — {club.capacity}</p></div>
      <button className="outline small" onClick={()=>open({kind:'club',club})}><Pencil/>Изменить</button>
    </section>
    <Schedule day={today} club={club.id} lessons={db.lessons.filter(l=>l.club===club.id&&l.day>=today)}/>
    <section className="panel"><div className="panelhead"><h2>Участники</h2>
      <button className="soft" onClick={()=>open(shift(db)?{kind:'sale',club:club.id}:{kind:'shift'})}><Plus/>Оформить абонемент</button></div>
      {!people.length&&<Empty icon={Users}>Участники появятся после продажи абонемента</Empty>}
      {people.map(c=><ClientButton client={c} key={c.id}><Badge pass={passes.find(p=>p.client===c.id&&status(db,p,today)==='Активен')??passes.find(p=>p.client===c.id)}/></ClientButton>)}
    </section>
  </>
}

export function Reports(){
  const {db,page,today,notify,demo}=useCenter()
  const reports=page.section==='Отчёты'
  const first=parse(today)
  first.setDate(1)
  const [from,setFrom]=useState(reports?iso(first):today)
  const [to,setTo]=useState(today)
  const [history,setHistory]=useState(false)
  const between=(s:string)=>s.slice(0,10)>=from&&s.slice(0,10)<=to
  const sales=db.passes.filter(p=>between(p.sold)).sort((a,b)=>b.sold.localeCompare(a.sold))
  const shifts=db.shifts.filter(s=>between(s.opened))
  async function save(){
    const body=history?[
      ['Смена','Открытие','Закрытие','Наличные, руб.','Карта, руб.','Итого, руб.'],
      ...shifts.map(s=>{
        const items=db.passes.filter(p=>p.shift===s.id)
        return [s.id,s.opened,s.closed??'',total(items,'cash'),total(items,'card'),total(items)]
      })
    ]:[
      ['Продажа','Дата','Смена','Карта клиента','Абонемент','Начало','Окончание','Оплата','Сумма, руб.'],
      ...sales.map(p=>[p.id,p.sold,p.shift,p.client,clubName(db,p.club),p.start,p.finish,payment[p.payment],p.amount])
    ]
    try{
      const path=await invoke<string>('save_report',{csv:downloadCSV(body),demo})
      notify('Файл сохранён в '+path)
    } catch(e){notify(String(e),true)}
  }
  return <>
    <section className="panel panelhead">
      <div className="line"><b>Период</b><DateField label="С" initial={reports?iso(first):today} onChange={setFrom}/> — <DateField label="По" initial={today} onChange={setTo}/></div>
      <button disabled={!from||!to||from>to} className="outline small" onClick={save}><Download/>Скачать CSV</button>
    </section>
    {!from||!to||from>to?<p>Проверьте границы периода</p>:<>
      <div className="totals">
        <section className="panel"><Wallet/>Продажи · {sales.length}<h2>{money(total(sales))}</h2></section>
        <section className="panel"><Banknote/>Наличные<h2>{money(total(sales,'cash'))}</h2></section>
        <section className="panel"><CreditCard/>Карта<h2>{money(total(sales,'card'))}</h2></section>
      </div>
      {reports&&<section className="panel row">
        <span className="grow">Посещений — <b>{db.visits.filter(v=>between(v.day)).length}</b></span>
        <span>Броней на день рождения — <b>{db.rentals.filter(r=>between(r.day)).length}</b></span>
      </section>}
      <section className="panel">
        <div className="panelhead">{reports?<div className="segments">
          <button className={!history?'chosen':''} onClick={()=>setHistory(false)}>Продажи</button>
          <button className={history?'chosen':''} onClick={()=>setHistory(true)}>Смены</button>
        </div>:<h2>Журнал продаж</h2>}{history&&<small>По дате открытия смены</small>}</div>
        {!history?<SalesList sales={sales}/>:shifts.length?shifts.map(s=>{
          const items=db.passes.filter(p=>p.shift===s.id)
          return <div key={s.id} className="row"><b>№ {s.id}</b><span className="stack grow">{format(s.opened)} · {time(s.opened)}
            <small>{s.closed?'Закрыта '+format(s.closed)+' в '+time(s.closed):'Открыта'}</small></span>
            <span>Наличные · {money(total(items,'cash'))}</span><span>Карта · {money(total(items,'card'))}</span><b>{money(total(items))}</b></div>
        }):<Empty>Смен за период нет</Empty>}
      </section>
    </>}
  </>
}

export function Documents(){
  const {db,open}=useCenter()
  const [q,setQ]=useState('')
  const entries=db.invoices.filter(i=>(i.number+' '+i.company+' '+i.memo).toLowerCase().includes(q.trim().toLowerCase()))
  return <section className="panel">
    <div className="panelhead"><h2>Входящие накладные</h2><button className="soft" onClick={()=>open({kind:'invoice'})}><Plus/>Добавить накладную</button></div>
    <div className="pad"><Filter value={q} onChange={setQ} hint="Номер, поставщик или описание"/></div>
    {entries.map(i=><button className="row" key={i.id} onClick={()=>open({kind:'invoice',invoice:i})}>
      <FileText size={20}/><span className="stack grow"><b>№ {i.number} от {format(i.day)}</b><small>{i.company}</small></span>
      <b>{money(i.amount)}</b><ChevronRight size={17}/>
    </button>)}
    {!entries.length&&<Empty icon={FileText}>Накладных не найдено</Empty>}
  </section>
}
