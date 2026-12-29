import { createContext, useContext } from 'react'

export type Client = { id: number; name: string; phone: string; guardian: string; memo: string }
export type Activity = { id: number; name: string; room: string; teacher: string; capacity: number; icon: string }
export type Lesson = Activity & { day: string; start: string; finish: string; club: number | null }
export type Rental = { id: number; day: string; start: string; finish: string; room: string; customer: string; phone: string; memo: string }
export type Note = { id: number; day: string; body: string; done: number }
export type Shift = { id: number; opened: string; closed: string | null }
export type Pass = { id: number; client: number; club: number | null; shift: number; sold: string; start: string; finish: string; frozen: string | null; quota: number | null; amount: number; payment: 'cash'|'card' }
export type Visit = { id: number; day: string; recorded: string; pass: number; lesson: number | null }
export type Invoice = { id: number; day: string; company: string; number: string; amount: number; memo: string }
export type Database = { revision: number; clients: Client[]; clubs: Activity[]; lessons: Lesson[]; notes: Note[]; rentals: Rental[]; shifts: Shift[]; passes: Pass[]; visits: Visit[]; invoices: Invoice[] }

export type Section = 'Главная' | 'Спортзал' | 'Группы' | 'Отчёты' | 'Документы' | 'Продажи'
export type Page = { section: Section; client?: number; club?: number }
export type Command = { type: string; [key:string]: unknown }
export type Dialog =
  | { kind: 'note'; note?: Note; rental?: Rental; day: string }
  | { kind: 'sale'; client?: number; club?: number; newClient?: boolean }
  | { kind: 'client'; client?: Client }
  | { kind: 'club'; club?: Activity }
  | { kind: 'lesson'; lesson?: Lesson; day: string; club?: number }
  | { kind: 'attendance'; id: number }
  | { kind: 'confirm'; title: string; message: string; button: string; command: Command; success: string }
  | { kind: 'invoice'; invoice?: Invoice }
  | { kind: 'shift' | 'mode' }
export type Store = {
  db: Database; demo: boolean; today: string; day: string; page: Page; busy: boolean
  setDay: (day: string) => void; open: (dialog: Dialog | null) => void
  navigate: (page: Page) => void; switchMode: () => void
  notify: (text: string, error?: boolean) => void
  run: (command: Command, message: string, keepDialog?: boolean) => Promise<Database | undefined>
}
export const Context = createContext<Store>(null!)
export const useCenter = () => useContext(Context)
export const iso = (d = new Date()) => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-')
export const parse = (s:string) => new Date(s.slice(0,10)+'T12:00')
export const upper = (s:string) => s[0].toUpperCase()+s.slice(1)
export function format(s:string, style: 'month' | 'full' | 'day' | 'short' | 'weekday' = 'short') {
  const d = parse(s)
  if (style==='short') return d.toLocaleDateString('ru-RU')
  if (style==='month') return upper(d.toLocaleDateString('ru-RU',{month:'long'}))+' '+d.getFullYear()
  const day = d.toLocaleDateString('ru-RU',{day:'numeric', month:'long'})
  if (style==='day') return day
  return upper(d.toLocaleDateString('ru-RU',{weekday:'long'}))+', '+day+(style==='full'?' '+d.getFullYear():'')
}
export const time = (s:string) => s.slice(11,16)
export const money = (amount:number) => new Intl.NumberFormat('ru-RU').format(amount)+' ₽'
export const total = (items: Pass[], method?: Pass['payment']) => items.reduce((sum,p)=>sum+(!method||p.payment===method?p.amount:0),0)
export const shift = (db:Database) => db.shifts.find(s=>!s.closed)
export const payment = {cash:'Наличные', card:'Карта'}
export const clubName = (db:Database,id:number|null) => db.clubs.find(c=>c.id===id)?.name ?? 'Спортзал'
export const initials = (name:string) => name.split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase()
export function matches(client: Client, q:string) {
  const s = q.trim().toLowerCase()
  const digits = s.replace(/\D/g,'')
  return !s || [client.name,client.guardian,client.phone,String(client.id)].some(v=>v.toLowerCase().includes(s))
    || (!!digits && client.phone.replace(/\D/g,'').includes(digits))
}
export function remaining(db: Database,p: Pass) {
  return p.quota===null ? Infinity : p.quota-db.visits.filter(v=>v.pass===p.id).length
}
export function status(db:Database, p: Pass, date:string) {
  if (p.frozen) return 'Заморожен'
  if (p.start>date) return 'Запланирован'
  if (!remaining(db,p)) return 'Использован'
  return p.finish<date?'Истёк':'Активен'
}
export function downloadCSV(rows: (string|number)[][]) {
  const escape = (cell: string|number) => {
    const s = String(cell)
    const prefix = /^\s*[=+@-]/.test(s) ? "'" : ''
    return '"'+prefix+s.replaceAll('"','""')+'"'
  }
  return rows.map(row=>row.map(escape).join(';')).join('\r\n')
}
