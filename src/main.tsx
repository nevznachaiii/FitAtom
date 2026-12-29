import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { Search, Plus, Banknote, CreditCard, LogOut, BadgeCheck, CircleAlert, LogIn, UserRoundPlus, Ellipsis, Minus, Square, X } from 'lucide-react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { sets, Style } from './Icons'
import { useContext } from 'react'
import '@fontsource-variable/manrope'
import './style.css'
import { useCenter, Context, type Store, type Database, type Page, type Dialog, matches, money, total, iso, shift, parse } from './model'
import { Customer } from './ui'
import Home from './Home'
import { Gym, Groups, ClubPage, ClientPage, Reports, Documents } from './Pages'
import Dialogs from './Dialogs'

const sectionsMenu=['Спортзал','Группы','Отчёты','Документы','Продажи'] as const
function Sidebar() {
  const {db, page, navigate, today, open, setDay}=useCenter()
  const icons=sets[useContext(Style).index]
  const current=shift(db)
  const sales=db.passes.filter(p=>p.shift===current?.id)
  return <aside>
    <nav>
      <button className={'homebtn '+(page.section==='Главная'?'active':'')} onClick={()=>{setDay(today);navigate({section:'Главная'})}}>
        <span className="daytile"><b>{Number(today.slice(-2))}</b>{parse(today).toLocaleString('ru',{month:'short'}).replace('.','')}</span>
        <span className="register">{current?<><span title="Наличные"><Banknote/>{money(total(sales,'cash'))}</span>
          <span title="Карта"><CreditCard/>{money(total(sales,'card'))}</span></>:<>Смена закрыта</>}</span>
        <span>Главная</span>
      </button>
      {sectionsMenu.map(section=>{
        const Icon=icons[section]
        return <button className={page.section===section?'active':''} key={section} onClick={()=>navigate({section})}><Icon size={21}/>{section}</button>
      })}
    </nav>
    <div className="spacer"/>
    <button className="outline" onClick={()=>open({kind:'shift'})}>{current?<LogOut/>:<LogIn/>}{current?'Закрыть':'Открыть'} смену</button>
  </aside>
}

function QuickSearch(){
  const {db,navigate,open,page}=useCenter()
  const input=useRef<HTMLInputElement>(null)
  const [query,setQuery]=useState('')
  const [show,setShow]=useState(false)
  const results=db.clients.filter(c=>matches(c,query)).slice(0,7)
  function hide(){setShow(false);setQuery('');input.current?.blur()}
  function go(client:number){hide();navigate({...page,client})}
  useEffect(()=>{
    function shortcut(e:KeyboardEvent){
      if ((e.ctrlKey||e.metaKey)&&e.code==='KeyK'&&!document.querySelector('dialog')) {
        e.preventDefault(); input.current?.focus()
      }
    }
    window.addEventListener('keydown',shortcut)
    return ()=>window.removeEventListener('keydown',shortcut)
  },[])
  return <div className="quick" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)) setShow(false)}}>
    <div className="filter"><Search size={18}/><input ref={input} placeholder="Поиск клиента" value={query} onFocus={()=>setShow(true)}
      onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{
        if(e.key==='Escape') hide()
        if(e.key==='Enter'&&results.length) go(results[0].id)
      }}/>
      <kbd>Ctrl K</kbd>
    </div>
    {show&&<div className="panel results"><small>Имя, номер карты или телефон</small>
      {results.map(c=><button key={c.id} onClick={()=>go(c.id)}><Customer client={c}/></button>)}
      {!results.length&&<p>Клиент не найден</p>}
      <button className="textbtn" onClick={()=>{hide();open({kind:'client'})}}><UserRoundPlus size={17}/>Добавить клиента</button>
    </div>}
  </div>
}

function Titlebar(){
  const {open,demo}=useCenter()
  const win=getCurrentWindow()
  return <header data-tauri-drag-region>
    <button className="iconbtn" title="Настройки" aria-label="Настройки" onClick={()=>open({kind:'mode'})}><Ellipsis/></button>
    <button className="mode" onClick={()=>open({kind:'mode'})}>{demo?'Демо':'Рабочая база'}</button>
    <b data-tauri-drag-region>FitAtom</b>
    <QuickSearch/>
    <div className="controls">
      <button title="Свернуть" onClick={()=>win.minimize()}><Minus/></button>
      <button title="Развернуть или восстановить" onClick={()=>win.toggleMaximize()}><Square size={13}/></button>
      <button title="Закрыть" onClick={()=>win.close()}><X/></button>
    </div>
  </header>
}
function SaleButton(){
  const {db,page,open}=useCenter()
  return <button className="primary small" title="Новая продажа" onClick={()=>open(shift(db)?{kind:'sale',client:page.client,club:page.club}:{kind:'shift'})}><Plus/>Новая продажа</button>
}

const sections={Главная:Home,Спортзал:Gym,Группы:Groups,Отчёты:Reports,Документы:Documents,Продажи:Reports}

function App(){
  const [index,setIndex]=useState(()=>sets[Number(localStorage.getItem('iconStyle')??1)]?Number(localStorage.getItem('iconStyle')??1):1)
  function select(i:number){setIndex(i);localStorage.setItem('iconStyle',String(i))}
  const [demo,setDemo]=useState(()=>localStorage.getItem('database')!=='work')
  const [db,setDB]=useState<Database>()
  const [startup,setStartup]=useState('')
  const [day,setDay]=useState(iso())
  const [today,setToday]=useState(iso())
  const [page,setPage]=useState<Page>({section:'Главная'})
  const [dialog,open]=useState<Dialog|null>(null)
  const [busy,setBusy]=useState(false)
  const [toast,setToast]=useState<{text:string;error:boolean}>()
  const lock=useRef(false)
  const main=useRef<HTMLElement>(null)
  function notify(text:string,error=false){setToast({text,error})}
  useEffect(()=>{
    const tick=setInterval(()=>{const date=iso();if(date!==today){setToday(date);setDay(d=>d===today?date:d)}},15000)
    return ()=>clearInterval(tick)
  },[today])
  useEffect(()=>{
    if(!toast) return
    const t=setTimeout(()=>setToast(undefined),toast.error?6000:3500)
    return ()=>clearTimeout(t)
  },[toast])
  async function load(mode:boolean){
    if (!isTauri()) {setStartup('Запустите FitAtom в окне Tauri командой pnpm desktop.');return}
    try {
      const result=await invoke<Database>('center',{demo:mode})
      localStorage.setItem('database',mode?'demo':'work')
      setDB(result);setDemo(mode)
      setDay(iso());navigate({section:'Главная'})
    } catch(e) {if(db) notify(String(e),true);else setStartup(String(e))}
  }
  useEffect(()=>{void load(demo)},[])
  function navigate(dest:Page){open(null);setPage(dest);main.current?.scrollTo(0,0)}
  const run:Store['run']=async(action,message,keep=false)=>{
    if(lock.current) return
    lock.current=true;setBusy(true)
    try{
      const data=await invoke<Database>('center',{demo,action,revision:db?.revision})
      setDB(data); if (!keep) open(null)
      notify(message)
      return data
    }catch(e){notify(String(e),true)}
    finally{lock.current=false;setBusy(false)}
  }
  if(!db) return <div className="loading"><h1>FitAtom</h1>{startup||'Открываем базу…'}</div>
  const Screen=page.client?ClientPage:page.club?ClubPage:sections[page.section]
  const notification=toast&&<button role="status" className={'toast'+(toast.error?' error':'')} onClick={()=>setToast(undefined)}>
    {toast.error?<CircleAlert/>:<BadgeCheck/>}{toast.text}</button>
  return <Context.Provider value={{db,day,today,setDay,page,navigate,demo,switchMode:()=>load(!demo),run,open,notify,busy}}>
    <Style.Provider value={{index,select}}>
    <Titlebar/><Sidebar/>
    <main ref={main}><div className="wrap">
      {!page.client&&!page.club&&['Продажи','Спортзал','Группы'].includes(page.section)&&<div className="between"><h2>{page.section}</h2><SaleButton/></div>}
      <Screen key={JSON.stringify(page)}/>
    </div></main>
    {dialog ? <Dialogs dialog={dialog} key={dialog.kind}>{notification}</Dialogs> : notification}
    </Style.Provider>
  </Context.Provider>
}
createRoot(document.getElementById('root')!).render(<App/>)
