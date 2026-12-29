import { useMemo, useState } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import {
  ChevronLeft, ChevronRight, Plus, Users, Sparkles, Clock, Download,
  LogIn, LogOut, X, Pencil, CheckCircle2, AlertTriangle, CalendarDays,
} from 'lucide-react'
import {
  adminById, adminName, CLOSE_STATUS_LABEL, downloadCSV, fmtHours, format,
  initials, iso, money, parse, shift as getOpenShift, shiftMinutes, shortName,
  SHIFT_PRESETS, time, total, useCenter, WEEKDAY_SHORT, weekdayNumber,
  type Admin, type Holiday, type Shift, type WorkShift, type WorkShiftKind,
} from './model'
import './shifts.css'

const MONTHS_GEN = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

type Tab = 'calendar' | 'closures'
type BrushPreset = 'morning' | 'evening' | 'full'

function shortDate(s: string) {
  const d = parse(s)
  return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`
}

function shortRange(start: string, finish: string) {
  return `${start.slice(0, 5)}–${finish.slice(0, 5)}`
}

function compactRange(start: string, finish: string) {
  const s = start.endsWith(':00') ? start.slice(0, 2) : start.slice(0, 5)
  const f = finish.endsWith(':00') ? finish.slice(0, 2) : finish.slice(0, 5)
  return `${s}–${f}`
}

function shiftKindLabel(ws: WorkShift) {
  const mins = shiftMinutes(ws.start, ws.finish)
  if (ws.kind === 'full') return `Полная · ${fmtHours(mins)}`
  if (ws.kind === 'morning') return `1-я · ${fmtHours(mins)}`
  if (ws.kind === 'evening') return `2-я · ${fmtHours(mins)}`
  return fmtHours(mins)
}

function monthGrid(year: number, month: number) {
  const first = new Date(year, month, 1, 12)
  const offset = (first.getDay() + 6) % 7
  const daysInMonth = new Date(year, month + 1, 0, 12).getDate()
  const count = Math.ceil((offset + daysInMonth) / 7) * 7
  const cells: { iso: string; day: number; outside: boolean; weekend: boolean }[] = []
  for (let i = 0; i < count; i++) {
    const d = new Date(year, month, 1 - offset + i, 12)
    const wd = d.getDay()
    cells.push({
      iso: iso(d),
      day: d.getDate(),
      outside: d.getMonth() !== month,
      weekend: wd === 0 || wd === 6,
    })
  }
  return cells
}

function AdminAvatar({ admin, lg }: { admin?: Admin; lg?: boolean }) {
  const color = admin ? admin.color % 5 : 0
  return (
    <span className={`shAdminAvatar shTint${color}${lg ? ' lg' : ''}`}>
      {admin ? initials(admin.name) : '?'}
    </span>
  )
}

function shiftDayStatus(shifts: Shift[]) {
  if (!shifts.length) return null
  if (shifts.some(s => !s.closed)) return 'open'
  if (shifts.some(s => s.close_status === 'issue')) return 'issue'
  if (shifts.some(s => s.close_status === 'ok')) return 'ok'
  return 'closed'
}

export default function Shifts() {
  const { db, today, open, run, busy, notify, demo } = useCenter()
  const [tab, setTab] = useState<Tab>('calendar')
  const [monthAnchor, setMonthAnchor] = useState(() => today.slice(0, 7) + '-01')
  const [selectedDay, setSelectedDay] = useState(today)
  const [brushAdmin, setBrushAdmin] = useState<number | null>(null)
  const [brushPreset, setBrushPreset] = useState<BrushPreset>('full')

  const ref = parse(monthAnchor)
  const year = ref.getFullYear()
  const month = ref.getMonth()
  const monthPrefix = monthAnchor.slice(0, 7)

  const activeAdmins = useMemo(
    () => [...db.admins].filter(a => a.active).sort((a, b) => a.id - b.id),
    [db.admins],
  )

  const workByDay = useMemo(() => {
    const map = new Map<string, WorkShift[]>()
    for (const ws of db.work_shifts) {
      const list = map.get(ws.day)
      if (list) list.push(ws)
      else map.set(ws.day, [ws])
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.start.localeCompare(b.start) || a.id - b.id)
    }
    return map
  }, [db.work_shifts])

  const holidaysByDay = useMemo(() => {
    const map = new Map<string, Holiday>()
    for (const h of db.holidays) map.set(h.day, h)
    return map
  }, [db.holidays])

  const cashByDay = useMemo(() => {
    const map = new Map<string, Shift[]>()
    for (const s of db.shifts) {
      const d = s.opened.slice(0, 10)
      const list = map.get(d)
      if (list) list.push(s)
      else map.set(d, [s])
      if (s.closed && s.closed.slice(0, 10) !== d) {
        const cd = s.closed.slice(0, 10)
        const cList = map.get(cd)
        if (cList) cList.push(s)
        else map.set(cd, [s])
      }
    }
    for (const list of map.values()) {
      list.sort((a, b) => b.opened.localeCompare(a.opened))
    }
    return map
  }, [db.shifts])

  const monthMinutesByAdmin = useMemo(() => {
    const map = new Map<number, number>()
    for (const ws of db.work_shifts) {
      if (!ws.day.startsWith(monthPrefix)) continue
      map.set(ws.admin, (map.get(ws.admin) ?? 0) + shiftMinutes(ws.start, ws.finish))
    }
    return map
  }, [db.work_shifts, monthPrefix])

  const monthShifts = useMemo(
    () => db.shifts
      .filter(s => s.opened.startsWith(monthPrefix) || (s.closed && s.closed.startsWith(monthPrefix)))
      .sort((a, b) => b.opened.localeCompare(a.opened)),
    [db.shifts, monthPrefix],
  )

  const cells = useMemo(() => monthGrid(year, month), [year, month])
  const openShift = getOpenShift(db)
  const selectedWork = workByDay.get(selectedDay) ?? []
  const selectedHoliday = holidaysByDay.get(selectedDay)
  const selectedCash = cashByDay.get(selectedDay) ?? []
  const selectedTotalMin = selectedWork.reduce((sum, w) => sum + shiftMinutes(w.start, w.finish), 0)
  const hasMorning = selectedWork.some(w => w.kind === 'morning' || w.kind === 'full')
  const hasEvening = selectedWork.some(w => w.kind === 'evening' || w.kind === 'full')
  const hasFull = selectedWork.some(w => w.kind === 'full')
  const brushAdminObj = brushAdmin ? adminById(db, brushAdmin) : undefined

  function stepMonth(delta: number) {
    const d = new Date(year, month + delta, 1, 12)
    setMonthAnchor(iso(d))
  }

  function goToday() {
    setMonthAnchor(today.slice(0, 7) + '-01')
    setSelectedDay(today)
  }

  async function quickAssign(dayIso: string, adminId: number, preset: BrushPreset) {
    const p = SHIFT_PRESETS[preset]
    const existing = workByDay.get(dayIso) ?? []
    const sameSlot = existing.find(w => w.kind === preset)
    const msg = `${shortName(adminName(db, adminId))} · ${p.start}–${p.finish}`
    await run({
      type: 'work_shift',
      id: sameSlot?.id,
      day: dayIso,
      admin: adminId,
      start: p.start,
      finish: p.finish,
      kind: preset,
      note: sameSlot?.note ?? '',
    }, sameSlot ? `Смена обновлена: ${msg}` : `Поставлена смена: ${msg}`)
  }

  function handleCellClick(dayIso: string) {
    setSelectedDay(dayIso)
    if (brushAdmin && brushAdminObj?.active) {
      if (busy) return
      void quickAssign(dayIso, brushAdmin, brushPreset)
    }
  }

  function openAddShift(preset: WorkShiftKind) {
    if (!activeAdmins.length) {
      open({ kind: 'admins' })
      notify('Сначала добавьте хотя бы одного администратора')
      return
    }
    open({ kind: 'workShift', day: selectedDay, preset })
  }

  async function exportClosuresCSV() {
    const rows: (string | number)[][] = [
      ['Дата', 'Смена', 'По графику', 'Открытие', 'Кто открыл', 'Закрытие', 'Кто закрыл', 'Статус', 'Комментарий', 'Наличные', 'Карта', 'Итого'],
      ...monthShifts.map(s => {
        const d = s.opened.slice(0, 10)
        const planned = (workByDay.get(d) ?? []).map(w => `${adminName(db, w.admin)} (${shortRange(w.start, w.finish)})`).join(', ')
        const items = db.passes.filter(p => p.shift === s.id)
        return [
          format(d),
          s.id,
          planned,
          time(s.opened),
          adminName(db, s.opened_by),
          s.closed ? `${format(s.closed)} ${time(s.closed)}` : 'Открыта',
          s.closed ? adminName(db, s.closed_by) : '',
          s.closed ? CLOSE_STATUS_LABEL[s.close_status] : 'В работе',
          s.close_note,
          total(items, 'cash'),
          total(items, 'card'),
          total(items),
        ]
      }),
    ]
    const csv = downloadCSV(rows)
    try {
      if (isTauri()) {
        const path = await invoke<string>('save_report', { csv, demo })
        notify('Файл сохранён в ' + path)
      } else {
        const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `fitatom-shifts-${monthPrefix}.csv`
        a.click()
        URL.revokeObjectURL(url)
        notify('CSV выгружен')
      }
    } catch (e) {
      notify(String(e), true)
    }
  }

  return (
    <div className="shWrap">
      {/* Toolbar + compact admin strip */}
      <section className="shPanel">
        <div className="shToolbar">
          <div className="shTitleGroup">
            <h1>Смены</h1>
            <div className="shDateNav">
              <button className="iconbtn" aria-label="Предыдущий месяц" onClick={() => stepMonth(-1)}>
                <ChevronLeft size={15} />
              </button>
              <span className="shDateLabel">{format(monthAnchor, 'month')}</span>
              <button className="iconbtn" aria-label="Следующий месяц" onClick={() => stepMonth(1)}>
                <ChevronRight size={15} />
              </button>
            </div>
            <button className="shTodayBtn" onClick={goToday}>Сегодня</button>
          </div>

          <div className="shControls">
            <button className="shLivePill" onClick={() => open({ kind: 'shift' })} title="Открыть или закрыть кассовую смену">
              <i className={'shDotPulse' + (openShift ? ' isOpen' : '')} />
              <span className="shLiveText">
                {openShift
                  ? <>№ {openShift.id}{openShift.opened_by ? ` · ${shortName(adminName(db, openShift.opened_by))}` : ''} · с {time(openShift.opened)}</>
                  : 'Смена закрыта'}
              </span>
            </button>

            <div className="shSegs" role="tablist" aria-label="Вид экрана смен">
              <button role="tab" aria-selected={tab === 'calendar'} className={tab === 'calendar' ? 'chosen' : ''} onClick={() => setTab('calendar')}>
                <CalendarDays size={13} />График
              </button>
              <button role="tab" aria-selected={tab === 'closures'} className={tab === 'closures' ? 'chosen' : ''} onClick={() => setTab('closures')}>
                <Clock size={13} />Закрытия
              </button>
            </div>

            {tab === 'closures' && (
              <button className="shActionBtn isIcon" onClick={exportClosuresCSV} title="Скачать журнал закрытий в CSV" aria-label="Скачать CSV">
                <Download />
              </button>
            )}

            <button className="shActionBtn shAdminsBtn" onClick={() => open({ kind: 'admins' })} title="Администраторы" aria-label="Администраторы">
              <Users /><span className="shAdminsLabel">Администраторы</span>
            </button>
          </div>
        </div>

        {tab === 'calendar' && (
          <div className="shAdminBar">
            <div className="shAdminChips">
              {activeAdmins.map(admin => {
                const mins = monthMinutesByAdmin.get(admin.id) ?? 0
                const chosen = brushAdmin === admin.id
                return (
                  <button
                    key={admin.id}
                    type="button"
                    className={`shAdminChip shTint${admin.color % 5}${chosen ? ' chosen' : ''}`}
                    title={chosen ? 'Снять быстрое назначение' : 'Нажмите, чтобы быстро проставлять смены по календарю'}
                    onClick={() => setBrushAdmin(chosen ? null : admin.id)}
                  >
                    <AdminAvatar admin={admin} />
                    <span>{shortName(admin.name)}</span>
                    <span className="shAdminHrs">{fmtHours(mins)}</span>
                  </button>
                )
              })}
              <button type="button" className="shAddAdminChip" onClick={() => open({ kind: 'admins' })} title="Добавить администратора">
                <Plus size={13} />{activeAdmins.length ? 'Ещё' : 'Добавить администратора'}
              </button>
            </div>

            {brushAdminObj ? (
              <div className="shPaintTools">
                <span className="shPaintHint">Клик по дню →</span>
                <div className="shSegs">
                  {(['morning', 'evening', 'full'] as const).map(p => (
                    <button key={p} className={brushPreset === p ? 'chosen' : ''} onClick={() => setBrushPreset(p)}>
                      {p === 'morning' ? '08–15 (7ч)' : p === 'evening' ? '15–22 (7ч)' : '08–22 (14ч)'}
                    </button>
                  ))}
                </div>
                <button className="shBrushOff" title="Выключить быстрое заполнение" aria-label="Выключить быстрое заполнение" onClick={() => setBrushAdmin(null)}>
                  <X size={14} />
                </button>
              </div>
            ) : (
              <span className="shPaintHint">
                {activeAdmins.length ? 'Нажмите на имя, чтобы быстро расставлять смены' : 'Добавьте администраторов для графика'}
              </span>
            )}
          </div>
        )}
      </section>

      {tab === 'calendar' ? (
        <div className="shMain">
          {/* Month Grid */}
          <section className="shPanel shCalPanel">
            <div className="shWeekHead">
              {WEEKDAYS.map((wd, idx) => (
                <span key={wd} className={idx >= 5 ? 'isWeekend' : ''}>{wd}</span>
              ))}
            </div>
            <div className={'shGrid' + (cells.length > 35 ? ' six' : '')}>
              {cells.map(cell => {
                const dayShifts = workByDay.get(cell.iso) ?? []
                const holiday = holidaysByDay.get(cell.iso)
                const cashShifts = cashByDay.get(cell.iso) ?? []
                const closeState = shiftDayStatus(cashShifts)
                const isSelected = cell.iso === selectedDay
                const isToday = cell.iso === today
                const visible = dayShifts.slice(0, 3)
                const hidden = dayShifts.length - visible.length
                const brushCls = brushAdminObj ? ` isBrush shTint${brushAdminObj.color % 5}` : ''
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    className={
                      'shCell' +
                      (cell.outside ? ' isOutside' : '') +
                      (holiday ? ' isHoliday' : '') +
                      (holiday?.closed ? ' isClosed' : '') +
                      (isSelected ? ' isSelected' : '') +
                      (isToday ? ' isToday' : '') +
                      brushCls
                    }
                    title={
                      format(cell.iso, 'weekday') +
                      (holiday ? ` · ${holiday.title}` : '') +
                      (dayShifts.length ? ` · Смен: ${dayShifts.length}` : '')
                    }
                    onClick={() => handleCellClick(cell.iso)}
                  >
                    <div className="shCellTop">
                      <span className="shDayNum">{cell.day}</span>
                      <span className="shCellIcons">
                        {holiday && <span className="shHolidayMark" title={holiday.title}><Sparkles size={11} /></span>}
                        {closeState && (
                          <i
                            className={`shCloseDot ${closeState}`}
                            title={
                              closeState === 'open' ? 'Смена открыта'
                                : closeState === 'issue' ? 'Закрыта с замечанием'
                                  : closeState === 'ok' ? 'Закрыта штатно'
                                    : 'Смена закрыта'
                            }
                          />
                        )}
                      </span>
                    </div>
                    <div className="shCellBody">
                      {!!holiday?.closed && !dayShifts.length && (
                        <span className="shClosedLabel">{holiday.title}</span>
                      )}
                      {visible.map(ws => {
                        const admin = adminById(db, ws.admin)
                        return (
                          <div key={ws.id} className={`shShiftBar shTint${(admin?.color ?? 0) % 5}${ws.kind === 'full' ? ' isFull' : ''}`}>
                            <span className="shShiftBarTime">{compactRange(ws.start, ws.finish)}</span>
                            <span className="shShiftBarName">{admin ? shortName(admin.name) : '?'}</span>
                          </div>
                        )
                      })}
                      {hidden > 0 && <span className="shMoreTag">+{hidden}</span>}
                    </div>
                  </button>
                )
              })}
            </div>
            <div className="shLegendBar">
              <span><i className="shCloseDot open" />Смена открыта</span>
              <span><i className="shCloseDot ok" />Закрыта штатно</span>
              <span><i className="shCloseDot issue" />С замечанием</span>
              <span><Sparkles size={12} color="var(--primary)" />Праздничный день</span>
            </div>
          </section>

          {/* Selected Day Details Panel */}
          <section className="shPanel shDetailPanel" aria-label="Детали выбранного дня">
            <div className="shDetailHead">
              <div>
                <h2>{format(selectedDay, 'day')}</h2>
                <small>{format(selectedDay, 'weekday').split(',')[0]}{selectedTotalMin > 0 ? ` · ${fmtHours(selectedTotalMin)}` : ''}</small>
              </div>
              <button
                type="button"
                className="shActionBtn"
                onClick={() => open({ kind: 'holiday', day: selectedDay, holiday: selectedHoliday })}
                title={selectedHoliday ? 'Изменить отметку праздника' : 'Отметить праздничный день'}
              >
                <Sparkles size={13} />{selectedHoliday ? 'Праздник' : 'Праздник'}
              </button>
            </div>

            <div className="shDetailScroll">
              {selectedHoliday && (
                <button
                  type="button"
                  className="shHolidayBanner"
                  onClick={() => open({ kind: 'holiday', day: selectedDay, holiday: selectedHoliday })}
                >
                  <div>
                    <b><Sparkles size={14} />{selectedHoliday.title}</b>
                    <small>{selectedHoliday.closed ? 'Центр закрыт (выходной)' : 'Праздничный рабочий день'}</small>
                  </div>
                  <Pencil size={14} color="var(--primary)" />
                </button>
              )}

              {/* Scheduled Shifts */}
              <div className="shSection">
                <div className="shSectionHead">
                  <h3>График на день</h3>
                  <small>{selectedWork.length ? `${selectedWork.length} зап.` : 'пусто'}</small>
                </div>

                {selectedWork.map(ws => {
                  const admin = adminById(db, ws.admin)
                  return (
                    <button
                      key={ws.id}
                      type="button"
                      className={`shShiftCard shTint${(admin?.color ?? 0) % 5}`}
                      onClick={() => open({ kind: 'workShift', day: selectedDay, workShift: ws })}
                    >
                      <AdminAvatar admin={admin} lg />
                      <div className="shShiftCardBody">
                        <div className="shShiftCardTop">
                          <b>{admin ? admin.name : 'Неизвестный администратор'}</b>
                          <span className="shShiftKindTag">{shiftKindLabel(ws)}</span>
                        </div>
                        <span className="shShiftMeta">{shortRange(ws.start, ws.finish)}</span>
                        {ws.note && <span className="shShiftNote">{ws.note}</span>}
                      </div>
                    </button>
                  )
                })}

                {!selectedWork.length && (
                  <div className="shEmptyBox">
                    {selectedHoliday?.closed
                      ? 'В этот праздничный день смен нет.'
                      : 'Смены на этот день ещё не проставлены.'}
                  </div>
                )}

                <div className="shQuickAdd">
                  {!hasMorning && (
                    <button type="button" className="shQuickBtn" onClick={() => openAddShift('morning')}>
                      <span><Plus size={13} />1-я смена</span>
                      <small>08:00–15:00 · 7 ч</small>
                    </button>
                  )}
                  {!hasEvening && (
                    <button type="button" className="shQuickBtn" onClick={() => openAddShift('evening')}>
                      <span><Plus size={13} />2-я смена</span>
                      <small>15:00–22:00 · 7 ч</small>
                    </button>
                  )}
                  {!hasFull && !selectedWork.length && (
                    <button type="button" className="shQuickBtn" onClick={() => openAddShift('full')}>
                      <span><Plus size={13} />Полная</span>
                      <small>08:00–22:00 · 14 ч</small>
                    </button>
                  )}
                  <button type="button" className="shQuickBtn" onClick={() => openAddShift('custom')}>
                    <span><Clock size={13} />Свои часы</span>
                    <small>Несколько часов</small>
                  </button>
                </div>
              </div>

              {/* Actual Cash Shift Open / Close */}
              <div className="shSection">
                <div className="shSectionHead">
                  <h3>Закрытие смены</h3>
                  {selectedDay === today && (
                    <button type="button" className="textbtn" onClick={() => open({ kind: 'shift' })}>
                      {openShift ? <><LogOut size={13} />Закрыть</> : <><LogIn size={13} />Открыть</>}
                    </button>
                  )}
                </div>

                {selectedCash.map(s => {
                  const sales = db.passes.filter(p => p.shift === s.id)
                  const st = !s.closed ? 'open' : s.close_status === 'issue' ? 'issue' : s.close_status === 'ok' ? 'ok' : 'closed'
                  const stLabel = !s.closed ? 'Открыта' : CLOSE_STATUS_LABEL[s.close_status]
                  return (
                    <div key={s.id} className="shCloseCard">
                      <div className="shCloseHead">
                        <b>Смена № {s.id}</b>
                        <span className={`shStatusBadge ${st}`}>
                          {st === 'ok' && <CheckCircle2 size={11} />}
                          {st === 'issue' && <AlertTriangle size={11} />}
                          {st === 'open' && <i className="shDotPulse isOpen" />}
                          {stLabel}
                        </span>
                      </div>
                      <div className="shCloseRows">
                        <div className="shCloseRow">
                          <span>Открыта</span>
                          <b>{shortDate(s.opened)} · {time(s.opened)}</b>
                        </div>
                        <div className="shCloseRow">
                          <span>Кто открыл</span>
                          <b>{adminName(db, s.opened_by)}</b>
                        </div>
                        {s.closed && (
                          <>
                            <div className="shCloseRow">
                              <span>Закрыта</span>
                              <b>{shortDate(s.closed)} · {time(s.closed)}</b>
                            </div>
                            <div className="shCloseRow">
                              <span>Кто закрыл</span>
                              <b>{adminName(db, s.closed_by)}</b>
                            </div>
                          </>
                        )}
                      </div>
                      {s.close_note && <div className="shCloseNote">{s.close_note}</div>}
                      <div className="shCloseMoney">
                        <div><small>Наличные</small><b>{money(total(sales, 'cash'))}</b></div>
                        <div><small>Карта</small><b>{money(total(sales, 'card'))}</b></div>
                        <div><small>Итого</small><b>{money(total(sales))}</b></div>
                      </div>
                    </div>
                  )
                })}

                {!selectedCash.length && (
                  <div className="shEmptyBox">
                    Кассовых смен за этот день нет.
                  </div>
                )}
              </div>
            </div>
          </section>
        </div>
      ) : (
        /* Closures Journal View */
        <section className="shPanel shJournalPanel">
          <div className="shJournalScroll">
            {monthShifts.length ? (
              <>
                <div className="shJRow isHead">
                  <span>Дата</span>
                  <span>Смена</span>
                  <span className="shJHideSm">По графику</span>
                  <span className="shJHideXs">Открытие / закрытие</span>
                  <span>Статус и итог</span>
                  <span className="num">Касса</span>
                </div>
                {monthShifts.map(s => {
                  const d = s.opened.slice(0, 10)
                  const planned = workByDay.get(d) ?? []
                  const sales = db.passes.filter(p => p.shift === s.id)
                  const st = !s.closed ? 'open' : s.close_status === 'issue' ? 'issue' : s.close_status === 'ok' ? 'ok' : 'closed'
                  const stLabel = !s.closed ? 'Открыта' : CLOSE_STATUS_LABEL[s.close_status]
                  const opener = adminById(db, s.opened_by)
                  const closer = adminById(db, s.closed_by)
                  return (
                    <div key={s.id} className="shJRow" onClick={() => { setSelectedDay(d); setTab('calendar') }}>
                      <div className="stack" style={{ gap: 1 }}>
                        <b>{shortDate(d)}</b>
                        <small>{WEEKDAY_SHORT[weekdayNumber(d)]}</small>
                      </div>
                      <b>№ {s.id}</b>
                      <div className="stack shJHideSm" style={{ gap: 3 }}>
                        {planned.length ? planned.map(ws => {
                          const adm = adminById(db, ws.admin)
                          return (
                            <span key={ws.id} className="shJMini">
                              <AdminAvatar admin={adm} />
                              <span>{adm ? shortName(adm.name) : '?'} <small style={{ display: 'inline' }}>· {compactRange(ws.start, ws.finish)}</small></span>
                            </span>
                          )
                        }) : <small>Не запланирована</small>}
                      </div>
                      <div className="stack shJHideXs" style={{ gap: 2 }}>
                        <span>{time(s.opened)} · {opener ? shortName(opener.name) : '—'}</span>
                        <small>{s.closed ? `Закр. ${time(s.closed)} · ${closer ? shortName(closer.name) : '—'}` : 'В работе'}</small>
                      </div>
                      <div className="stack" style={{ gap: 2 }}>
                        <span className={`shStatusBadge ${st}`}>
                          {st === 'ok' && <CheckCircle2 size={11} />}
                          {st === 'issue' && <AlertTriangle size={11} />}
                          {st === 'open' && <i className="shDotPulse isOpen" />}
                          {stLabel}
                        </span>
                        {s.close_note && <span className="shJNote">{s.close_note}</span>}
                      </div>
                      <div className="stack num" style={{ alignItems: 'flex-end', gap: 1 }}>
                        <b>{money(total(sales))}</b>
                        <small>н: {total(sales, 'cash').toLocaleString('ru-RU')} · к: {total(sales, 'card').toLocaleString('ru-RU')}</small>
                      </div>
                    </div>
                  )
                })}
              </>
            ) : (
              <div className="shEmptyBox" style={{ margin: 18 }}>
                За {format(monthAnchor, 'month').toLowerCase()} кассовых смен нет.
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
