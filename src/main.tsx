import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { Search, LogOut, BadgeCheck, CircleAlert, LogIn, UserRoundPlus, Minus, Square, X, Settings, PanelLeft } from 'lucide-react'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { sets, Style } from './Icons'
import { useContext } from 'react'
import '@fontsource-variable/manrope'
import './style.css'
import { useCenter, Context, type Store, type Database, type Page, type Dialog, type Theme, matches, iso, shift, parse } from './model'
import { mockCenter } from './browserMock'
import { Customer } from './ui'
import Home from './Home'
import Shifts from './Shifts'
import { Reports, Documents } from './Pages'
import Groups from './Groups'
import { Clients, useDirectory, type Directory } from './Clients'
import Dialogs from './Dialogs'

const sectionsMenu=['Главная','Клиенты','Группы','Смены','Отчёты','Документы'] as const
function fmtClock(d:Date){return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')}
function fmtFullDate(s:string){
  const d=parse(s)
  const date=d.toLocaleString('ru',{day:'numeric',month:'long'})
  const wd=d.toLocaleString('ru',{weekday:'long'})
  return `${date}, ${wd}`
}
function Sidebar() {
  const {db, page, navigate, today, open, setDay}=useCenter()
  const icons=sets[useContext(Style).index]
  const current=shift(db)
  const shiftTitle=current?'Закрыть смену':'Открыть смену'
  return <aside id="sidebar">
    <nav>
      {sectionsMenu.map(section=>{
        const Icon=icons[section]
        return <button className={page.section===section?'active':''} title={section} aria-label={section} key={section} onClick={()=>{if(section==='Главная'||section==='Группы') setDay(today);navigate({section})}}><Icon size={20}/><span>{section}</span></button>
      })}
    </nav>
    <div className="spacer"/>
    <div className="sideFoot">
      <button className="outline" title={shiftTitle} aria-label={shiftTitle} onClick={()=>open({kind:'shift'})}>{current?<LogOut/>:<LogIn/>}<span>{shiftTitle}</span></button>
    </div>
  </aside>
}

function QuickSearch({directory}:{directory?:Directory}){
  const {db,navigate,open,page}=useCenter()
  const input=useRef<HTMLInputElement>(null)
  const [query,setQuery]=useState('')
  const [show,setShow]=useState(false)
  const results=directory?directory.rows.slice(0,1).map(row=>row.client):db.clients.filter(c=>c.active!==0&&matches(c,query)).slice(0,7)
  function hide(){setShow(false);setQuery('');input.current?.blur()}
  function go(client:number){hide();navigate(directory?{...page,client}:{section:'Клиенты',client})}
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
    <div className="filter"><Search size={18}/><input ref={input} aria-label="Поиск клиента" placeholder={directory?'Имя, номер карты или телефон':'Поиск клиента'} value={directory?.query??query} onFocus={()=>setShow(!directory)}
      onChange={e=>directory?directory.setQuery(e.target.value):setQuery(e.target.value)} onKeyDown={e=>{
        if(e.key==='Escape'){directory?.setQuery('');hide()}
        if(e.key==='Enter'&&results.length) go(results[0].id)
      }}/>
      {directory?.query?<button className="clearQuery" aria-label="Очистить поиск" onClick={()=>{directory.setQuery('');input.current?.focus()}}><X size={15}/></button>:<kbd>Ctrl K</kbd>}
    </div>
    {!directory&&show&&<div className="panel results"><small>Имя, номер карты или телефон</small>
      {results.map(c=><button key={c.id} onClick={()=>go(c.id)}><Customer client={c}/></button>)}
      {!results.length&&<p>Клиент не найден</p>}
      <button className="textbtn" onClick={()=>{hide();open({kind:'client'})}}><UserRoundPlus size={17}/>Добавить клиента</button>
    </div>}
  </div>
}

function Titlebar({directory,collapsed,toggle}:{directory?:Directory;collapsed:boolean;toggle:()=>void}){
  const {today,open}=useCenter()
  const win=isTauri()?getCurrentWindow():null
  const [clock,setClock]=useState(()=>fmtClock(new Date()))
  useEffect(()=>{
    const t=setInterval(()=>setClock(fmtClock(new Date())),1000)
    return ()=>clearInterval(t)
  },[])
  const label=collapsed?'Развернуть меню':'Свернуть меню'
  return <header data-tauri-drag-region>
    <button className="iconbtn sidebarToggle" title={label} aria-label={label} aria-controls="sidebar" aria-expanded={!collapsed} onClick={toggle}><PanelLeft/></button>
    <div className="headTime" data-tauri-drag-region>
      <b className="clock">{clock}</b>
      <span className="headDate">{fmtFullDate(today)}</span>
    </div>
    <QuickSearch directory={directory}/>
    <button className="themeBtn" title="Настройки" aria-label="Настройки" onClick={()=>open({kind:'mode'})}>
      <Settings/>
    </button>
    <div className="controls">
      <button title="Свернуть" onClick={()=>win?.minimize()}><Minus/></button>
      <button title="Развернуть или восстановить" onClick={()=>win?.toggleMaximize()}><Square size={13}/></button>
      <button title="Закрыть" onClick={()=>win?.close()}><X/></button>
    </div>
  </header>
}
const sections={Главная:Home,Смены:Shifts,Отчёты:Reports,Документы:Documents}

function useSidebar(){
  const [compact,setCompact]=useState(()=>matchMedia('(max-width: 1050px)').matches)
  const [choice,setChoice]=useState(()=>localStorage.getItem('sidebar'))
  useEffect(()=>{
    const narrow=matchMedia('(max-width: 1050px)')
    const update=()=>setCompact(narrow.matches)
    narrow.addEventListener('change',update)
    return ()=>narrow.removeEventListener('change',update)
  },[])
  const collapsed=choice===null?compact:choice==='collapsed'
  function toggle(){
    const next=collapsed?'expanded':'collapsed'
    setChoice(next)
    localStorage.setItem('sidebar',next)
  }
  return {collapsed,toggle}
}

function App(){
  const [index,setIndex]=useState(()=>sets[Number(localStorage.getItem('iconStyle')??1)]?Number(localStorage.getItem('iconStyle')??1):1)
  function select(i:number){setIndex(i);localStorage.setItem('iconStyle',String(i))}
  const [demo,setDemo]=useState(()=>localStorage.getItem('database')!=='work')
  const [theme,setTheme]=useState<Theme>(()=>localStorage.getItem('theme')==='light'?'light':'dark')
  useEffect(()=>{
    document.documentElement.dataset.theme=theme
    localStorage.setItem('theme',theme)
  },[theme])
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
  const sidebar=useSidebar()
  const directory=useDirectory(page.section==='Клиенты'||page.client?db:undefined,today,demo)
  function notify(text:string,error=false){setToast({text,error})}
  useEffect(()=>{
    const tick=setInterval(()=>{const date=iso();if(date!==today){setToday(date);setDay(d=>d===today?date:d)}},1000)
    return ()=>clearInterval(tick)
  },[today])
  useEffect(()=>{
    if(!toast) return
    const t=setTimeout(()=>setToast(undefined),toast.error?6000:3500)
    return ()=>clearTimeout(t)
  },[toast])
  async function load(mode:boolean){
    try {
      const result=isTauri()?await invoke<Database>('center',{demo:mode}):await mockCenter(mode)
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
      const data=isTauri()?await invoke<Database>('center',{demo,action,revision:db?.revision}):await mockCenter(demo,action,db?.revision)
      setDB(data); if (!keep) open(null)
      notify(message)
      return data
    }catch(e){notify(String(e),true)}
    finally{lock.current=false;setBusy(false)}
  }
  if(!db) return <div className="loading"><h1>FitAtom</h1>{startup||'Открываем базу…'}</div>
  const Screen=page.client||page.section==='Клиенты'||page.section==='Группы'?null:sections[page.section]
  const notification=toast&&<button role="status" className={'toast'+(toast.error?' error':'')} onClick={()=>setToast(undefined)}>
    {toast.error?<CircleAlert/>:<BadgeCheck/>}{toast.text}</button>
  return <Context.Provider value={{db,day,today,setDay,page,navigate,demo,theme,setTheme,switchMode:()=>load(!demo),replaceDB:setDB,run,open,notify,busy}}>
    <Style.Provider value={{index,select}}>
    <div className={sidebar.collapsed?'app compactMenu':'app'}>
    <Titlebar directory={page.section==='Клиенты'&&!page.client?directory:undefined} {...sidebar}/><Sidebar/>
    <main ref={main}><div className="wrap">
      {page.section==='Группы'&&<div hidden={!!page.client}><Groups/></div>}
      {Screen&&<Screen key={JSON.stringify(page)}/>}
      {(page.client||page.section==='Клиенты')&&<Clients key={page.client??'list'} directory={directory}/>}
    </div></main>
    </div>
    {dialog ? <Dialogs dialog={dialog} key={dialog.kind}>{notification}</Dialogs> : notification}
    </Style.Provider>
  </Context.Provider>
}
createRoot(document.getElementById('root')!).render(<App/>)
