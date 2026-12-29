import { sets, Style } from './Icons'
import { useContext } from 'react'
import { Check, ChevronLeft, ChevronRight, Plus, NotebookPen, Ellipsis } from 'lucide-react'
import { useCenter, format, iso, parse, type Rental } from './model'
import { Empty, Schedule } from './ui'

function Calendar() {
  const {db, today, day, setDay, open} = useCenter()
  const ref = parse(day)
  const first = new Date(ref.getFullYear(),ref.getMonth(),1,12)
  const offset = (first.getDay()+6)%7
  const days = new Date(first.getFullYear(),first.getMonth()+1,0).getDate()
  const n = Math.max(35,Math.ceil((days+offset)/7)*7)
  const move = (delta:number) => {
    const d = new Date(ref.getFullYear(),ref.getMonth()+delta+1,0,12)
    d.setDate(Math.min(ref.getDate(),d.getDate()))
    setDay(iso(d))
  }
  const bdays = new Set(db.rentals.map(r=>r.day))
  const notes = new Set(db.notes.map(n=>n.day))
  return <section className="calendar panel">
    <div className="panelhead">
      <div className="line"><h2>{format(day,'month')}</h2>
        <div className="pair">
          <button aria-label="Предыдущий месяц" className="iconbtn" onClick={()=>move(-1)}><ChevronLeft/></button>
          <button aria-label="Следующий месяц" className="iconbtn" onClick={()=>move(1)}><ChevronRight/></button>
        </div>
      </div>
      <button className="outline small" onClick={()=>setDay(today)}>Сегодня</button>
    </div>
    <div className="week">{['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(d=><span key={d}>{d}</span>)}</div>
    <div className={'grid days'+(n>35?' six':'')}>
      {Array.from({length:n},(_,i)=>{
        const d=new Date(first)
        d.setDate(i-offset+1)
        const s=iso(d), selected=day===s, birthday=bdays.has(s), noted=notes.has(s)
        const title=format(s,'weekday')+(birthday?' · Аренда на день рождения':'')+(noted?' · Заметки':'')+(selected?' · Добавить запись':'')
        return <button key={s} className={[d.getMonth()!==ref.getMonth()?'outside':'',birthday?'birthday':'',selected?'selected':'',today===s?'today':'',noted?'noted':''].join(' ')}
            title={title} aria-label={title} aria-pressed={selected} onClick={()=>selected?open({kind:'note',day:s}):setDay(s)}>
          <span>{d.getDate()}</span>
        </button>
      })}
    </div>
    <div className="legend"><span><i/>Заметка</span><span><i/>Аренда на день рождения</span></div>
  </section>
}

function Birthday({rental}:{rental:Rental}) {
  const Gift=sets[useContext(Style).index].Аренда
  const {open}=useCenter()
  return <button className="birthdayCard" title={rental.customer+' · '+rental.phone} onClick={()=>open({kind:'note',day:rental.day,rental})}>
    <span><span className="birthdayTitle">Аренда на день рождения</span>
      <b>{rental.start} – {rental.finish}</b>
    </span>
    <Gift size={26}/>
  </button>
}

function Notes() {
  const {db, day, open, run} = useCenter()
  const notes = db.notes.filter(n=>n.day===day).sort((a,b)=>a.done-b.done||a.id-b.id)
  const rentals = db.rentals.filter(r=>r.day===day).sort((a,b)=>a.start.localeCompare(b.start))
  return <section className="panel notes">
    <div className="panelhead">
      <div className="line"><h2>Заметки</h2><span className="muted daylabel">{format(day,'day')}</span></div>
      <button className="soft iconbtn" aria-label="Добавить заметку или бронь" title="Добавить заметку или бронь" onClick={()=>open({kind:'note',day})}><Plus/></button>
    </div>
    <div className="scrollNotes" key={day}>
      {rentals.map(r=><Birthday key={r.id} rental={r}/>)}
      {notes.map(n=><div key={n.id} className={'task '+(n.done?'done':'')}>
        <button className="check" role="checkbox" aria-label={n.body} aria-checked={!!n.done} onClick={()=>run({type:'toggle_note',id:n.id},n.done?'Задача возвращена':'Выполнено')}>
          {!!n.done&&<Check size={13} strokeWidth={3}/>}</button>
        <button className="taskText" onClick={()=>open({kind:'note',day,note:n})}><span>{n.body}</span><Ellipsis size={18}/></button>
      </div>)}
      {!(notes.length+rentals.length)&&<Empty icon={NotebookPen}>На этот день записей нет<button className="textbtn" onClick={()=>open({kind:'note',day})}>Добавить запись</button></Empty>}
    </div>
  </section>
}

export default function Home() {
  const {db,day}=useCenter()
  return <div className="fillStack"><div className="dash"><Calendar/><Notes/></div>
    <Schedule day={day} lessons={db.lessons.filter(l=>l.day===day)}/></div>
}
