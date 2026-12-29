import { createContext, useContext } from 'react'

export type Client = { id: number; name: string; phone: string; guardian: string; memo: string; birth: string; card: string; active: number }
export type Activity = { id: number; name: string; teacher: string; capacity: number; icon: string; active?: number }
export type ClubRule = { id: number; club: number; weekday: number; start: string; finish: string; teacher: string; capacity: number }
export type Lesson = Activity & { cancelled: number; day: string; start: string; finish: string; club: number | null; rule: number | null }
export type Rental = { id: number; day: string; start: string; finish: string; customer: string; phone: string; memo: string }
export type Note = { id: number; day: string; body: string; done: number }
export type Admin = { id: number; name: string; phone: string; color: number; active: number }
export type WorkShiftKind = 'full' | 'morning' | 'evening' | 'custom'
export type WorkShift = { id: number; day: string; admin: number; start: string; finish: string; kind: WorkShiftKind; note: string }
export type Holiday = { day: string; title: string; closed: number }
export type Shift = { id: number; opened: string; closed: string | null; opened_by: number | null; closed_by: number | null; close_status: '' | 'ok' | 'issue'; close_note: string }
export type Pass = { id: number; client: number; club: number | null; shift: number; sold: string; start: string; finish: string; frozen: string | null; frozen_until: string | null; quota: number | null; amount: number; payment: 'cash'|'card' }
export type Visit = { id: number; day: string; recorded: string; pass: number; lesson: number | null }
export type Invoice = { id: number; day: string; company: string; number: string; amount: number; memo: string }
export type Database = { revision: number; clients: Client[]; clubs: Activity[]; club_rules: ClubRule[]; lessons: Lesson[]; notes: Note[]; rentals: Rental[]; admins: Admin[]; shifts: Shift[]; work_shifts: WorkShift[]; holidays: Holiday[]; passes: Pass[]; visits: Visit[]; invoices: Invoice[] }

export type Section = 'Главная' | 'Клиенты' | 'Группы' | 'Смены' | 'Отчёты' | 'Документы'
export type Page = { section: Section; client?: number }
export type Command = { type: string; [key:string]: unknown }
export type Dialog =
  | { kind: 'note'; note?: Note; rental?: Rental; day: string }
  | { kind: 'sale'; client?: number; club?: number; newClient?: boolean }
  | { kind: 'client'; client?: Client }
  | { kind: 'club'; club?: Activity }
  | { kind: 'lesson'; lesson?: Lesson; day: string; club?: number }
  | { kind: 'clubRule'; club: number; day: string }
  | { kind: 'attendance'; id: number }
  | { kind: 'groupAttendance'; club: number }
  | { kind: 'confirm'; title: string; message: string; button: string; command: Command; success: string; onDone?: () => void }
  | { kind: 'freeze'; pass: Pass }
  | { kind: 'invoice'; invoice?: Invoice }
  | { kind: 'contract'; client: number; pass?: number }
  | { kind: 'workShift'; day: string; workShift?: WorkShift; preset?: WorkShiftKind }
  | { kind: 'holiday'; day: string; holiday?: Holiday }
  | { kind: 'admins' }
  | { kind: 'shift' | 'mode' }
export type Theme = 'dark' | 'light'
export type BackupItem = { name: string; path: string; created: string; size: number; safety: boolean }
export type BackupState = { folder: string; demo: boolean; items: BackupItem[] }
export type Store = {
  db: Database; demo: boolean; theme: Theme; today: string; day: string; page: Page; busy: boolean
  setDay: (day: string) => void; open: (dialog: Dialog | null) => void
  navigate: (page: Page) => void; switchMode: () => void; setTheme: (theme: Theme) => void
  replaceDB: (db: Database) => void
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
export const WEEKDAY_SHORT: Record<number, string> = { 1: 'Пн', 2: 'Вт', 3: 'Ср', 4: 'Чт', 5: 'Пт', 6: 'Сб', 7: 'Вс' }
export const weekdayNumber = (s: string) => {
  const d = parse(s).getDay()
  return d === 0 ? 7 : d
}
export function weekBounds(day: string) {
  const d = parse(day)
  const mon = new Date(d)
  mon.setDate(d.getDate() - (weekdayNumber(day) - 1))
  const sun = new Date(mon)
  sun.setDate(mon.getDate() + 6)
  return { start: iso(mon), end: iso(sun) }
}
export function groupRulesBySlot(rules: ClubRule[]) {
  const map = new Map<string, { key: string; start: string; finish: string; teacher: string; capacity: number; rules: ClubRule[] }>()
  for (const r of rules) {
    const key = [r.start, r.finish, r.teacher, r.capacity].join('|')
    const slot = map.get(key)
    if (slot) slot.rules.push(r)
    else map.set(key, { key, start: r.start, finish: r.finish, teacher: r.teacher, capacity: r.capacity, rules: [r] })
  }
  return Array.from(map.values())
    .map(g => ({ ...g, rules: [...g.rules].sort((a, b) => a.weekday - b.weekday) }))
    .sort((a, b) => a.rules[0].weekday - b.rules[0].weekday || a.start.localeCompare(b.start))
}
export function formatWeekdayList(days: number[]) {
  const sorted = [...new Set(days)].sort((a, b) => a - b)
  if (sorted.length === 7) return 'Каждый день'
  if (sorted.length === 5 && sorted[0] === 1 && sorted[4] === 5) return 'Пн–Пт'
  if (sorted.length === 2 && sorted[0] === 6 && sorted[1] === 7) return 'Сб–Вс'
  return sorted.map(d => WEEKDAY_SHORT[d]).join(', ')
}
export const money = (amount:number) => new Intl.NumberFormat('ru-RU').format(amount)+' ₽'
export const total = (items: Pass[], method?: Pass['payment']) => items.reduce((sum,p)=>sum+(!method||p.payment===method?p.amount:0),0)
export const shift = (db:Database) => db.shifts.find(s=>!s.closed)
export const payment = {cash:'Наличные', card:'Карта'}
export const clubName = (db:Database,id:number|null) => db.clubs.find(c=>c.id===id)?.name ?? 'Спортзал'
export const initials = (name:string) => name.split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase()
export const shortName = (name:string) => name.trim().split(/\s+/)[0] ?? name
export const adminById = (db:Database,id:number|null|undefined) => id ? db.admins.find(a=>a.id===id) : undefined
export const adminName = (db:Database,id:number|null|undefined) => adminById(db,id)?.name ?? 'Не указан'
export const SHIFT_PRESETS: Record<Exclude<WorkShiftKind,'custom'>, { label: string; short: string; start: string; finish: string }> = {
  morning: { label: '1-я смена (7 ч)', short: 'Утро', start: '08:00', finish: '15:00' },
  evening: { label: '2-я смена (7 ч)', short: 'Вечер', start: '15:00', finish: '22:00' },
  full: { label: 'Полная (14 ч)', short: 'Полная', start: '08:00', finish: '22:00' },
}
export function shiftMinutes(start: string, finish: string) {
  const [h1, m1] = start.split(':').map(Number)
  const [h2, m2] = finish.split(':').map(Number)
  if (!Number.isFinite(h1) || !Number.isFinite(m1) || !Number.isFinite(h2) || !Number.isFinite(m2)) return 0
  return Math.max(0, (h2 * 60 + m2) - (h1 * 60 + m1))
}
export function fmtHours(minutes: number) {
  const hrs = minutes / 60
  return (Number.isInteger(hrs) ? String(hrs) : hrs.toFixed(1).replace('.', ',')) + ' ч'
}
export function currentScheduledAdmin(db: Database, day: string, hhmm: string) {
  const hit = db.work_shifts.find(w => w.day === day && w.start <= hhmm && w.finish > hhmm)
    ?? db.work_shifts.find(w => w.day === day)
  return hit?.admin ?? db.admins.find(a => a.active)?.id
}
export const CLOSE_STATUS_LABEL: Record<'' | 'ok' | 'issue', string> = {
  '': 'Закрыта',
  ok: 'Штатно',
  issue: 'С замечанием',
}
export function matches(client: Client, q:string) {
  const s = q.trim().toLowerCase()
  const digits = /^[+\d\s()\-]+$/.test(s)?s.replace(/\D/g,''):''
  return !s || [client.name,client.guardian,client.phone,client.card,String(client.id)].some(v=>v.toLowerCase().includes(s))
    || (!!digits && client.phone.replace(/\D/g,'').includes(digits))
}
export function remaining(db: Database,p: Pass) {
  return p.quota===null ? Infinity : p.quota-db.visits.filter(v=>v.pass===p.id).length
}
export function status(db:Database, p: Pass, date:string) {
  return passStatus(p,date,remaining(db,p))
}
export function isFrozenOn(p: Pass, date: string) {
  if (!p.frozen) return false
  if (!p.frozen_until) return true
  return date >= p.frozen && date <= p.frozen_until
}
export function hasPendingFreeze(p: Pass, date: string) {
  return !!p.frozen && !!p.frozen_until && date < p.frozen
}
export function passStatus(p: Pass, date: string, left: number) {
  if (isFrozenOn(p, date)) return 'Заморожен'
  if (p.start>date) return 'Запланирован'
  if (left<=0) return 'Использован'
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
