import { useState } from 'react'
import { ChevronRight, Plus, FileText } from 'lucide-react'
import { format, money, useCenter } from './model'
import { Empty, Filter } from './ui'

export { Reports } from './Reports'

export function Documents(){
  const {db,open}=useCenter()
  const [q,setQ]=useState('')
  const entries=db.invoices.filter(i=>(i.number+' '+i.company+' '+i.memo).toLowerCase().includes(q.trim().toLowerCase()))
  return <section className="panel fillPanel">
    <div className="panelhead"><h2>Входящие накладные</h2><button className="soft" onClick={()=>open({kind:'invoice'})}><Plus/>Добавить накладную</button></div>
    <div className="pad"><Filter value={q} onChange={setQ} hint="Номер, поставщик или описание"/></div>
    <div className="panelScroll">
      {entries.map(i=><button className="row" key={i.id} onClick={()=>open({kind:'invoice',invoice:i})}>
        <FileText size={20}/><span className="stack grow"><b>№ {i.number} от {format(i.day)}</b><small>{i.company}</small></span>
        <b>{money(i.amount)}</b><ChevronRight size={17}/>
      </button>)}
      {!entries.length&&<Empty icon={FileText}>Накладных не найдено</Empty>}
    </div>
  </section>
}
