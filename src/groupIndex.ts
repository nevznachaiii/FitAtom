import { buildRows, canCheckIn, active, type Entry } from './memberships'
import { matches, type Activity, type Client, type Database, type Lesson, type Visit } from './model'

export type Session = Lesson & {count:number}
export type MarkedVisit = {visit:Visit;entry:Entry}
export type Member = {
  client:Client
  entry:Entry
  marked:Map<number|null,MarkedVisit[]>
}
export type Group = {
  club:Activity
  schedule:Session[]
  sessions:Session[]
  members:Member[]
  directCount:number
  activeCount:number
}
type Participant = {group:Group; member:Member}
const eligible=(m:Member)=>canCheckIn(m.entry)||m.marked.size>0
const alpha=new Intl.Collator('ru',{numeric:true,sensitivity:'base'}).compare

// The club is a template. Each scheduled session owns its teacher and capacity.
export function groupIndex(db:Database,day:string) {
  const groups=new Map<number,Group>()
  for(const club of db.clubs) {
    if(club.active===0) continue
    groups.set(club.id,{club,schedule:[],sessions:[],members:[],directCount:0,activeCount:0})
  }
  const passClient=new Map<number,number>()
  for(const p of db.passes) passClient.set(p.id,p.client)
  const lessonClients=new Map<number,Set<number>>()
  for(const v of db.visits) {
    if(v.lesson!==null && v.day>=day) {
      const cid=passClient.get(v.pass)
      if(cid===undefined) continue
      let set=lessonClients.get(v.lesson)
      if(!set){set=new Set();lessonClients.set(v.lesson,set)}
      set.add(cid)
    }
  }
  for(const l of db.lessons) {
    if(l.club!==null && l.day>=day) groups.get(l.club)?.schedule.push({...l,count:lessonClients.get(l.id)?.size??0})
  }
  const people:Participant[]=[]
  const directClients=new Map<number,Set<number>>()
  for(const {client,entries} of buildRows(db,day)) {
    const byClub=new Map<number,Member>()
    for(const entry of entries) {
      const id=entry.pass.club
      if(id===null) continue
      const group=groups.get(id)
      if(!group) continue
      if(active(entry)) group.activeCount++
      // Entries are ordered by validity. A day's visit can belong to a previous, exhausted pass.
      let member=byClub.get(id)
      if(!member) {
        member={client,entry,marked:new Map()}
        byClub.set(id,member)
        group.members.push(member)
        people.push({group,member})
      }
      for(const visit of entry.visits) {
        if(visit.day!==day)continue
        if(visit.lesson===null){
          let set=directClients.get(id)
          if(!set){set=new Set();directClients.set(id,set)}
          set.add(client.id)
        }
        const list=member.marked.get(visit.lesson)
        if(list) list.push({visit,entry})
        else member.marked.set(visit.lesson,[{visit,entry}])
      }
    }
  }
  for(const [clubId,set] of directClients) {
    const group=groups.get(clubId)
    if(group) group.directCount=set.size
  }
  const list=Array.from(groups.values())
  for(const group of list) {
    group.schedule.sort((a,b)=>alpha(a.day,b.day)||alpha(a.start,b.start))
    group.sessions=group.schedule.filter(l=>l.day===day)
    group.members.sort((a,b)=>Number(eligible(b))-Number(eligible(a))||alpha(a.client.name,b.client.name))
    for(const m of group.members) {
      for(const arr of m.marked.values()) {
        arr.sort((a,b)=>a.visit.recorded.localeCompare(b.visit.recorded)||a.visit.id-b.visit.id)
      }
    }
  }
  list.sort((a,b)=>alpha(a.sessions[0]?.start??'99:99',b.sessions[0]?.start??'99:99')||alpha(a.club.name,b.club.name))
  people.sort((a,b)=>alpha(a.member.client.name,b.member.client.name)||alpha(a.group.club.name,b.group.club.name))
  return {list,people}
}

export const views=['Быстрая отметка','По расписанию','Все группы'] as const
export type View=typeof views[number]
export function searchGroups(index:ReturnType<typeof groupIndex>,view:View,query:string,clubId?:number) {
  const q=query.trim().toLowerCase()
  const quick=view==='Быстрая отметка'
  const contains=(s:string)=>s.toLowerCase().includes(q)
  const sessionMatch=(l:Activity)=>contains(l.teacher)||contains(l.name)
  if(quick){
    // Filter the actual time slots, including when only one teacher is covering a second class.
    const available=new Map<Group,Group>()
    const matching=new Map<Group,Group>()
    for(const group of index.list){
      const sessions=group.sessions.filter(l=>!l.cancelled)
      if(!sessions.length&&group.sessions.length)continue
      const filtered={...group,sessions}
      available.set(group,filtered)
      if(contains(group.club.name))matching.set(group,filtered)
      else{
        const selected=sessions.filter(sessionMatch)
        if(selected.length)matching.set(group,{...group,sessions:selected})
      }
    }
    const clubCounts=new Map<number,number>()
    const allPeople:Participant[]=[]
    for(const {group,member} of index.people){
      if(!available.has(group))continue
      const byClient=!!q&&matches(member.client,q)
      const result=byClient?available.get(group):matching.get(group)
      if(result&&(byClient||eligible(member))){
        allPeople.push({group:result,member})
        clubCounts.set(group.club.id,(clubCounts.get(group.club.id)??0)+1)
      }
    }
    const quickClubs=index.list
      .filter(g=>available.has(g)&&clubCounts.has(g.club.id))
      .map(g=>({id:g.club.id,name:g.club.name,count:clubCounts.get(g.club.id)??0}))
      .sort((a,b)=>alpha(a.name,b.name))
    const people=(clubId!==undefined?allPeople.filter(p=>p.group.club.id===clubId):allPeople)
      .sort((a,b)=>alpha(a.group.club.name,b.group.club.name)||alpha(a.member.client.name,b.member.client.name))
    return {groups:[],people,quickClubs}
  }
  const scheduled=view==='По расписанию'
  const groups=index.list.filter(({club,sessions})=>{
    if(scheduled&&!sessions.length)return false
    return !q||contains(club.name)||(sessions.length?sessions:[club]).some(sessionMatch)
  })
  const people=q?index.people.filter(({member,group})=>
    (!scheduled||group.sessions.length>0)&&matches(member.client,q)
  ):[]
  return {groups,people,quickClubs:[]}
}
