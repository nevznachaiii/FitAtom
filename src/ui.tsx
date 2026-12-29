import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type KeyboardEvent } from 'react'
import { Dumbbell, Palette, Bot, Music2, Flower2, GraduationCap, Search, CalendarDays, ChevronRight, ChevronLeft, ChevronDown, Check, Plus, CalendarX2, RotateCcw, Pencil } from 'lucide-react'
import { useCenter, initials, format, money, clubName, payment, time, iso, parse, shift, type Pass, type Lesson, type Client, type Activity, type Visit } from './model'

// Keep the familiar Russian input format even when WebView2 uses an English locale.
export type SelectOption = { value: string; label: string; icon?: typeof Dumbbell }
export function SelectField({
  options, value, defaultValue, onChange, name, compact=false, placeholder='Выберите…', 'aria-label': ariaLabel
}: {
  options: SelectOption[]; value?: string; defaultValue?: string; onChange?: (value: string) => void
  name?: string; compact?: boolean; placeholder?: string; 'aria-label'?: string
}) {
  const controlled = value !== undefined
  const [inner, setInner] = useState(defaultValue ?? options[0]?.value ?? '')
  const current = controlled ? value : inner
  const [open, setOpen] = useState(false)
  const [mounted, setMounted] = useState(false)
  const [closing, setClosing] = useState(false)
  const [activeIdx, setActiveIdx] = useState(0)
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; width: number; up: boolean }>({ left: 0, width: 160, up: false })
  const wrapRef = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const closeTimer = useRef<number>(0)

  const selected = options.find(o => o.value === current)

  function show() {
    window.clearTimeout(closeTimer.current)
    const idx = Math.max(0, options.findIndex(o => o.value === current))
    setActiveIdx(idx)
    setClosing(false)
    setMounted(true)
    setOpen(true)
  }

  function hide() {
    if (!open && !mounted) return
    setOpen(false)
    setClosing(true)
    window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => {
      setMounted(false)
      setClosing(false)
    }, 125)
  }

  function pick(val: string) {
    if (!controlled) setInner(val)
    onChange?.(val)
    hide()
    btnRef.current?.focus()
  }

  useLayoutEffect(() => {
    if (!mounted || !btnRef.current) return
    const rect = btnRef.current.getBoundingClientRect()
    const spaceBelow = window.innerHeight - rect.bottom - 10
    const spaceAbove = rect.top - 10
    const estHeight = Math.min(260, options.length * 36 + 12)
    const up = spaceBelow < estHeight && spaceAbove > spaceBelow
    setPos(up
      ? { bottom: window.innerHeight - rect.top + 6, left: rect.left, width: rect.width, up: true }
      : { top: rect.bottom + 6, left: rect.left, width: rect.width, up: false }
    )
  }, [mounted, options.length])

  useEffect(() => {
    if (!open) return
    function onDown(e: PointerEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) hide()
    }
    function onScroll(e: Event) {
      if (menuRef.current?.contains(e.target as Node)) return
      hide()
    }
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('resize', hide)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('resize', hide)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open])

  useEffect(() => () => window.clearTimeout(closeTimer.current), [])

  function onKey(e: KeyboardEvent) {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        show()
      }
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      hide()
      btnRef.current?.focus()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIdx(i => (i + 1) % options.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx(i => (i - 1 + options.length) % options.length)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (options[activeIdx]) pick(options[activeIdx].value)
    } else if (e.key === 'Tab') {
      hide()
    }
  }

  const SelectedIcon = selected?.icon
  return <div ref={wrapRef} className={'selWrap' + (open ? ' isOpen' : '') + (compact ? ' isCompact' : '')}>
    {name && <input type="hidden" name={name} value={current} />}
    <button
      ref={btnRef}
      type="button"
      className="selTrigger"
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-label={ariaLabel}
      onClick={() => open ? hide() : show()}
      onKeyDown={onKey}
    >
      <span className="selValue">
        {SelectedIcon && <SelectedIcon size={16} />}
        <span>{selected ? selected.label : placeholder}</span>
      </span>
      <ChevronDown size={15} className="selChevron" />
    </button>
    {mounted && (
      <div
        ref={menuRef}
        role="listbox"
        className={'selMenu' + (closing ? ' isClosing' : '') + (pos.up ? ' isUp' : '')}
        style={{ top: pos.top, bottom: pos.bottom, left: pos.left, width: pos.width }}
        onKeyDown={onKey}
      >
        {options.map((opt, idx) => {
          const OptIcon = opt.icon
          const isSel = opt.value === current
          return <button
            key={opt.value}
            type="button"
            role="option"
            aria-selected={isSel}
            className={'selOption' + (isSel ? ' isSelected' : '') + (idx === activeIdx ? ' isActive' : '')}
            onMouseEnter={() => setActiveIdx(idx)}
            onClick={() => pick(opt.value)}
          >
            <span className="selValue">
              {OptIcon && <OptIcon size={16} />}
              <span>{opt.label}</span>
            </span>
            {isSel && <Check size={14} className="selCheck" />}
          </button>
        })}
      </div>
    )}
  </div>
}

const WEEKDAYS = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс']
const MONTHS_LONG = ['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь']
const MONTHS_SHORT = ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек']

function buildCalendarGrid(year: number, month: number) {
  const first = new Date(year, month, 1, 12)
  const startOffset = (first.getDay() + 6) % 7
  const daysInMonth = new Date(year, month + 1, 0, 12).getDate()
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7
  const cells: { iso: string; day: number; outside: boolean }[] = []
  for (let i = 0; i < totalCells; i++) {
    const d = new Date(year, month, 1 - startOffset + i, 12)
    cells.push({ iso: iso(d), day: d.getDate(), outside: d.getMonth() !== month })
  }
  return cells
}

export function DateField({initial, onChange, name, label='Дата', optional=false, restoreOnBlur=false}:{initial:string;onChange?:(value:string)=>void;name?:string;label?:string;optional?:boolean;restoreOnBlur?:boolean}){
  const [text,setText]=useState(initial?format(initial):'')
  const [open,setOpen]=useState(false)
  const [mounted,setMounted]=useState(false)
  const [closing,setClosing]=useState(false)
  const [pickingMonth,setPickingMonth]=useState(false)
  const [view,setView]=useState(()=>{
    const base=initial&&/^\d{4}-\d{2}-\d{2}$/.test(initial)?parse(initial):new Date()
    return {year:base.getFullYear(),month:base.getMonth()}
  })
  const [pos,setPos]=useState<{top?:number;bottom?:number;left:number;up:boolean}>({left:0,up:false})
  const wrapRef=useRef<HTMLSpanElement>(null)
  const input=useRef<HTMLInputElement>(null)
  const popRef=useRef<HTMLDivElement>(null)
  const closeTimer=useRef<number>(0)

  const value=text.split('.').reverse().join('-')
  const valid=/^\d{4}-\d{2}-\d{2}$/.test(value)&&iso(parse(value))===value
  const todayIso=iso()

  function change(s:string){
    const digits=s.replace(/\D/g,'').slice(0,8)
    const next=[digits.slice(0,2),digits.slice(2,4),digits.slice(4)].filter(Boolean).join('.')
    setText(next)
    if(!next&&optional){
      input.current?.setCustomValidity('')
      onChange?.('')
      return
    }
    const date=next.split('.').reverse().join('-')
    const ok=next.length===10&&iso(parse(date))===date
    input.current?.setCustomValidity(ok?'':'Введите дату в формате ДД.ММ.ГГГГ')
    onChange?.(ok?date:'')
  }

  function show(){
    window.clearTimeout(closeTimer.current)
    const base=valid?parse(value):new Date()
    setView({year:base.getFullYear(),month:base.getMonth()})
    setPickingMonth(false)
    setClosing(false)
    setMounted(true)
    setOpen(true)
  }

  function hide(){
    if(!open&&!mounted) return
    setOpen(false)
    setClosing(true)
    window.clearTimeout(closeTimer.current)
    closeTimer.current=window.setTimeout(()=>{
      setMounted(false)
      setClosing(false)
    },125)
  }

  function pickDate(dIso:string){
    change(format(dIso))
    hide()
    input.current?.focus()
  }

  function clearDate(){
    change('')
    hide()
    input.current?.focus()
  }

  function stepMonth(delta:number){
    setView(v=>{
      const d=new Date(v.year,v.month+delta,1,12)
      return {year:Math.min(2200,Math.max(1900,d.getFullYear())),month:d.getMonth()}
    })
  }

  useLayoutEffect(()=>{
    if(!mounted||!wrapRef.current) return
    const rect=wrapRef.current.getBoundingClientRect()
    const popW=264
    const estH=308
    const spaceBelow=window.innerHeight-rect.bottom-10
    const spaceAbove=rect.top-10
    const up=spaceBelow<estH&&spaceAbove>spaceBelow
    const left=Math.max(10,Math.min(rect.right-popW,window.innerWidth-popW-10))
    setPos(up
      ?{bottom:window.innerHeight-rect.top+6,left,up:true}
      :{top:rect.bottom+6,left,up:false}
    )
  },[mounted])

  useEffect(()=>{
    if(!open) return
    function onDown(e:PointerEvent){
      if(!wrapRef.current?.contains(e.target as Node)) hide()
    }
    function onScroll(e:Event){
      if(popRef.current?.contains(e.target as Node)) return
      hide()
    }
    function onKey(e:globalThis.KeyboardEvent){
      if(e.key==='Escape'){
        e.preventDefault()
        e.stopPropagation()
        hide()
        input.current?.focus()
      }
    }
    document.addEventListener('pointerdown',onDown)
    window.addEventListener('resize',hide)
    window.addEventListener('scroll',onScroll,true)
    window.addEventListener('keydown',onKey,true)
    return ()=>{
      document.removeEventListener('pointerdown',onDown)
      window.removeEventListener('resize',hide)
      window.removeEventListener('scroll',onScroll,true)
      window.removeEventListener('keydown',onKey,true)
    }
  },[open])

  useEffect(()=>()=>window.clearTimeout(closeTimer.current),[])

  const grid=buildCalendarGrid(view.year,view.month)

  return <span ref={wrapRef} className={'datefield'+(open?' isOpen':'')}>
    <input required={!optional} ref={input} aria-label={label} placeholder="ДД.ММ.ГГГГ" value={text}
      onChange={e=>change(e.target.value)} onFocus={e=>e.target.select()}
      onBlur={()=>{if(restoreOnBlur&&!valid)change(format(initial))}}/>
    {name&&<input type="hidden" name={name} value={valid?value:''}/>}
    <button className="iconbtn" type="button" aria-label="Открыть календарь" aria-expanded={open} onClick={()=>open?hide():show()}><CalendarDays/></button>
    {mounted&&(
      <div
        ref={popRef}
        className={'dpMenu'+(closing?' isClosing':'')+(pos.up?' isUp':'')}
        style={{top:pos.top,bottom:pos.bottom,left:pos.left}}
      >
        <div className="dpHead">
          <button type="button" className="dpMonthBtn" onClick={()=>setPickingMonth(p=>!p)}>
            {pickingMonth?`${view.year}`:`${MONTHS_LONG[view.month]} ${view.year}`}
            <ChevronDown size={14} className={'dpCaret'+(pickingMonth?' isFlipped':'')}/>
          </button>
          <div className="dpNav">
            <button type="button" className="iconbtn" aria-label={pickingMonth?'Предыдущий год':'Предыдущий месяц'}
              onClick={()=>pickingMonth?setView(v=>({...v,year:Math.max(1900,v.year-1)})):stepMonth(-1)}><ChevronLeft size={15}/></button>
            <button type="button" className="iconbtn" aria-label={pickingMonth?'Следующий год':'Следующий месяц'}
              onClick={()=>pickingMonth?setView(v=>({...v,year:Math.min(2200,v.year+1)})):stepMonth(1)}><ChevronRight size={15}/></button>
          </div>
        </div>
        {pickingMonth?(
          <div className="dpMonthsWrap">
            <div className="dpYearRow">
              <button type="button" className="dpChip" onClick={()=>setView(v=>({...v,year:Math.max(1900,v.year-10)}))}>−10</button>
              <input type="number" className="dpYearInput" min={1900} max={2200} value={view.year}
                onChange={e=>{
                  const y=Number(e.target.value)
                  if(y>=1900&&y<=2200) setView(v=>({...v,year:y}))
                }} aria-label="Год"/>
              <button type="button" className="dpChip" onClick={()=>setView(v=>({...v,year:Math.min(2200,v.year+10)}))}>+10</button>
            </div>
            <div className="dpMonths">
              {MONTHS_SHORT.map((m,idx)=>(
                <button key={m} type="button" className={'dpMonthCell'+(idx===view.month?' isSelected':'')}
                  onClick={()=>{setView(v=>({...v,month:idx}));setPickingMonth(false)}}>{m}</button>
              ))}
            </div>
          </div>
        ):(
          <>
            <div className="dpWeek">{WEEKDAYS.map(w=><span key={w}>{w}</span>)}</div>
            <div className="dpDays">
              {grid.map(cell=>(
                <button
                  key={cell.iso}
                  type="button"
                  className={'dpDay'+(cell.outside?' isOutside':'')+(cell.iso===todayIso?' isToday':'')+(valid&&cell.iso===value?' isSelected':'')}
                  onClick={()=>pickDate(cell.iso)}
                >{cell.day}</button>
              ))}
            </div>
          </>
        )}
        <div className="dpFoot">
          <button type="button" className="dpFootBtn" onClick={()=>pickDate(todayIso)}>Сегодня</button>
          {optional&&text&&<button type="button" className="dpFootBtn" onClick={clearDate}>Очистить</button>}
        </div>
      </div>
    )}
  </span>
}

export function TimeField({initial,name,onChange}:{initial?:string;name?:string;onChange?:(value:string)=>void}){
  const [text,setText]=useState(initial??'')
  return <input name={name} placeholder="ЧЧ:ММ" required value={text} onFocus={e=>e.target.select()}
    onChange={e=>{
      const digits=e.target.value.replace(/\D/g,'').slice(0,4)
      const next=digits.slice(0,2)+(digits.length>2?':'+digits.slice(2):'')
      setText(next)
      onChange?.(next)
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
export function SaleButton(){
  const {db,page,open}=useCenter()
  return <button className="primary small" title="Новая продажа" onClick={()=>open(shift(db)?{kind:'sale',client:page.client}:{kind:'shift'})}><Plus/>Новая продажа</button>
}
export function Filter({value, onChange, hint='Поиск по имени, телефону или карте'}:{value:string; onChange:(s:string)=>void;hint?:string}) {
  return <label className="filter"><Search size={18}/><input type="search" value={value} onChange={e=>onChange(e.target.value)} placeholder={hint}/></label>
}
export function Customer({client}:{client:Client}) {
  return <span className="line"><Avatar name={client.name}/><span className="stack"><b>{client.name}</b><small>№ {client.id} · {client.phone}</small></span></span>
}
export function LessonActions({lesson,compact=false}:{lesson:Lesson;compact?:boolean}) {
  const {open}=useCenter()
  const cancel=!lesson.cancelled
  const label=cancel?'Отменить занятие':'Восстановить занятие'
  const details=lesson.name+' · '+format(lesson.day)+' · '+lesson.start+' · '+lesson.teacher
  function confirm() {
    open({kind:'confirm',title:label+'?',button:label,
      message:details+(cancel?'. Преподаватель освободится. Запись останется в расписании.':'. Приложение проверит доступность преподавателя.'),
      command:{type:'set_lesson_cancelled',id:lesson.id,cancelled:cancel},
      success:cancel?'Занятие отменено':'Занятие восстановлено'})
  }
  return <div className="line lessonControls">
    <button className="iconbtn" aria-label="Изменить занятие" title="Изменить занятие"
      onClick={()=>open({kind:'lesson',lesson,day:lesson.day})}><Pencil/></button>
    <button className={compact?'iconbtn':'soft small'} title={label} aria-label={label} onClick={confirm}>
      {cancel?<CalendarX2/>:<RotateCcw/>}{!compact&&label}
    </button>
  </div>
}

export function visitTimesLabel(visits: Visit[]) {
  if (!visits.length) return { short: '', full: '' }
  const times = visits.map(v => time(v.recorded))
  const full = times.join(', ')
  if (times.length <= 3) return { short: full, full }
  return { short: `${times[0]}, …, ${times[times.length - 1]}`, full }
}

export function CheckInButton({
  count, canAdd, reason, busy, onMark, onUndo, undoTitle, markTitle, className = '',
}: {
  count: number; canAdd: boolean; reason?: string; busy: boolean
  onMark: () => void; onUndo?: () => void; undoTitle?: string; markTitle?: string; className?: string
}) {
  if (!count) {
    if (!canAdd) return reason ? <small className={reason === 'Отменено' ? 'cancelledLesson' : ''}>{reason}</small> : null
    return <button type="button" className={'soft small markVisit ' + className} disabled={busy} title={markTitle} onClick={onMark}>
      <Check size={14}/>Отметить
    </button>
  }
  return <span className={'checkInGroup ' + className}>
    {canAdd ? (
      <button type="button" className="soft small checkInCount" disabled={busy}
        title={markTitle ?? `Отмечено ${count} — нажать, чтобы добавить ещё`} onClick={onMark}>
        <Check size={13}/><b>{count}</b>
      </button>
    ) : (
      <span className="checkInBadge" title={reason ? `Отмечено ${count} · ${reason}` : `Отмечено ${count}`}>
        <Check size={13}/><b>{count}</b>
      </span>
    )}
    {onUndo && <button type="button" className="iconbtn checkInUndo" disabled={busy}
      title={undoTitle ?? 'Отменить последнюю отметку'} aria-label={undoTitle ?? 'Отменить последнюю отметку'} onClick={onUndo}>
      <RotateCcw size={14}/>
    </button>}
  </span>
}

export function Schedule({lessons,day}:{lessons:Lesson[];day:string}) {
  const {db,open,run,busy,today}=useCenter()
  const list = [...lessons].sort((a,b)=>a.start.localeCompare(b.start))
  const passClient = new Map<number, number>()
  for (const p of db.passes) passClient.set(p.id, p.client)
  const visitClients = new Map<number, Set<number>>()
  for (const v of db.visits) {
    if (v.lesson === null) continue
    const cid = passClient.get(v.pass)
    if (cid === undefined) continue
    let set = visitClients.get(v.lesson)
    if (!set) { set = new Set(); visitClients.set(v.lesson, set) }
    set.add(cid)
  }
  const isToday = day === today
  function toggleCancel(e: React.MouseEvent, l: Lesson) {
    e.stopPropagation()
    const cancel = !l.cancelled
    run(
      { type: 'set_lesson_cancelled', id: l.id, cancelled: cancel },
      cancel ? `Отменено: ${l.name} (${l.start})` : `Восстановлено: ${l.name} (${l.start})`,
    )
  }
  return <section className="panel agenda">
    <div className="panelhead"><div className="line"><h2>Расписание</h2>
      <span className="muted daylabel">{format(day,'day')}</span></div>
      <button className="soft" onClick={()=>open({kind:'lesson',day})}><Plus/>Добавить занятие</button>
    </div>
    <div className="panelScroll agendaList">
      {!list.length?<Empty><span>Занятий пока нет</span></Empty>:list.map(l=>{
        const visited = visitClients.get(l.id)?.size ?? 0
        return <div className={'row event'+(l.cancelled?' isCancelled':'')} key={l.id} role="button" tabIndex={0}
          onClick={()=>open({kind:'attendance',id:l.id})}
          onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open({kind:'attendance',id:l.id})}}}>
          <b className="eventName">{l.name}</b>
          <span className="eventMeta">{l.teacher}</span>
          <span className="grow"/>
          {!!l.cancelled&&<span className="cancelledBadge">{isToday?'Сегодня не будет':'Не будет'}</span>}
          {!visited&&<>
            <button type="button" className="iconbtn eventEdit" aria-label="Изменить занятие" title="Изменить занятие"
              onClick={e=>{e.stopPropagation();open({kind:'lesson',lesson:l,day:l.day})}}><Pencil size={15}/></button>
            <button type="button" className={'eventToggle'+(l.cancelled?' isRestore':'')} disabled={busy}
              title={l.cancelled?'Вернуть занятие в расписание':'Отменить занятие на этот день'}
              onClick={e=>toggleCancel(e,l)}>
              {l.cancelled?<><RotateCcw size={13}/>Вернуть</>:<><CalendarX2 size={13}/>Не будет</>}
            </button>
          </>}
          {visited>0&&<span className="eventVisits">{visited} / {l.capacity}</span>}
          <b className="eventTime">{l.start}</b>
        </div>
      })}
    </div>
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
        <span>{clubName(db,s.club)}<small>{s.quota ? s.quota+' пос.':'до '+format(s.finish)}</small></span>
        <span>{payment[s.payment]}</span><b>{money(s.amount)}</b><ChevronRight size={16}/>
      </button>
    })}
  </> : <Empty>Продаж за этот период нет</Empty>
}
