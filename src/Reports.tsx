import { useMemo, useState } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import {
  BarChart3, ChevronLeft, ChevronRight,
  CreditCard, Download, Maximize2, Minimize2, Search, TrendingUp,
  Users, Wallet, ReceiptText, ArrowLeft,
} from 'lucide-react'
import {
  adminName, CLOSE_STATUS_LABEL, clubName, downloadCSV, format, iso, money, parse, payment,
  shift as getOpenShift, shortName, time, total, useCenter, type Pass,
} from './model'
import { Avatar, DateField, SaleButton } from './ui'
import './reports.css'

type Preset = 'today' | '7d' | '30d' | 'month' | 'custom'
type Metric = 'revenue' | 'sales' | 'visits'
type ChartStyle = 'area' | 'bars'
type Tab = 'sales' | 'days' | 'shifts'
type PayFilter = 'all' | 'card' | 'cash'

type Bucket = {
  key: string
  label: string
  shortLabel: string
  title: string
  revenue: number
  cash: number
  card: number
  sales: number
  visits: number
  rentals: number
  isToday?: boolean
  drillDay?: string
}

const MONTHS_GEN = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
const WD_SHORT = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']
const DIR_COLORS = [
  'var(--primary)',
  'var(--rd-green)',
  'var(--rd-blue)',
  'var(--rd-amber)',
  'var(--text-secondary)',
]

function addDays(s: string, delta: number) {
  const d = parse(s)
  d.setDate(d.getDate() + delta)
  return iso(d)
}

function diffDaysInclusive(from: string, to: string) {
  const ms = parse(to).getTime() - parse(from).getTime()
  return Math.max(1, Math.round(ms / 86400000) + 1)
}

function shortDate(s: string) {
  const d = parse(s)
  return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`
}

function compactNumber(n: number) {
  if (n >= 1000000) return `${(n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 1)}М`
  if (n >= 1000) {
    const k = n / 1000
    return `${k >= 10 || Number.isInteger(k) ? Math.round(k) : k.toFixed(1).replace('.', ',')}к`
  }
  return String(Math.round(n))
}

function niceMax(raw: number) {
  if (raw <= 0) return 4
  const pow = Math.pow(10, Math.floor(Math.log10(raw)))
  const norm = raw / pow
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10
  return step * pow
}

function periodBounds(preset: Preset, anchor: string, customFrom: string, customTo: string, today: string) {
  if (preset === 'today') return { from: anchor, to: anchor }
  if (preset === '7d') return { from: addDays(anchor, -6), to: anchor }
  if (preset === '30d') return { from: addDays(anchor, -29), to: anchor }
  if (preset === 'month') {
    const d = parse(anchor)
    const start = new Date(d.getFullYear(), d.getMonth(), 1, 12)
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 12)
    return { from: iso(start), to: iso(end) }
  }
  return { from: customFrom || today, to: customTo || today }
}

function rangeLabel(preset: Preset, from: string, to: string, today: string) {
  if (from === to) {
    if (from === today) return shortDate(from)
    if (from === addDays(today, -1)) return `Вчера, ${shortDate(from)}`
    return `${shortDate(from)} · ${WD_SHORT[parse(from).getDay()]}`
  }
  if (preset === 'month') return format(from, 'month')
  const f = parse(from)
  const t = parse(to)
  if (f.getMonth() === t.getMonth() && f.getFullYear() === t.getFullYear()) {
    return `${f.getDate()} – ${shortDate(to)}`
  }
  return `${shortDate(from)} – ${shortDate(to)}`
}

function smoothPath(points: { x: number; y: number }[], minY: number, maxY: number) {
  if (!points.length) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`
  const clamp = (v: number) => Math.max(minY, Math.min(maxY, v))
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[Math.min(points.length - 1, i + 2)]
    const cp1x = p1.x + (p2.x - p0.x) / 6
    const cp1y = clamp(p1.y + (p2.y - p0.y) / 6)
    const cp2x = p2.x - (p3.x - p1.x) / 6
    const cp2y = clamp(p2.y - (p3.y - p1.y) / 6)
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
  }
  return d
}

function InteractiveChart({
  buckets, metric, style, height = 210, onDrill,
}: {
  buckets: Bucket[]
  metric: Metric
  style: ChartStyle
  height?: number
  onDrill?: (day: string) => void
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const W = 720
  const H = height
  const padL = 42
  const padR = 14
  const padT = 16
  const padB = 26
  const innerW = W - padL - padR
  const innerH = H - padT - padB
  const baseline = padT + innerH

  const valueOf = (b: Bucket) => metric === 'revenue' ? b.revenue : metric === 'sales' ? b.sales : b.visits
  const rawMax = Math.max(0, ...buckets.map(valueOf))
  const yMax = niceMax(rawMax)
  const yTicks = [0, yMax * 0.25, yMax * 0.5, yMax * 0.75, yMax]
  const color = metric === 'revenue' ? 'var(--primary)' : metric === 'sales' ? 'var(--rd-blue)' : 'var(--rd-green)'
  const gradId = `rdGrad-${metric}-${buckets.length}`

  const n = Math.max(1, buckets.length)
  const slotW = innerW / n
  const barW = Math.max(4, Math.min(28, slotW * 0.62))

  const pts = buckets.map((b, i) => {
    const val = valueOf(b)
    const x = style === 'area' && n > 1 ? padL + (i / (n - 1)) * innerW : padL + slotW * (i + 0.5)
    const y = baseline - (val / yMax) * innerH
    return { x, y, val }
  })

  const labelStep = n <= 10 ? 1 : n <= 16 ? 2 : n <= 24 ? 3 : 5
  const active = hoverIdx !== null ? buckets[hoverIdx] : null
  const activePt = hoverIdx !== null ? pts[hoverIdx] : null
  const lineD = style === 'area' ? smoothPath(pts, padT, baseline) : ''
  const areaD = style === 'area' && pts.length
    ? `${lineD} L ${pts[pts.length - 1].x.toFixed(1)} ${baseline} L ${pts[0].x.toFixed(1)} ${baseline} Z`
    : ''

  return (
    <div className="rdChartBox" onMouseLeave={() => setHoverIdx(null)}>
      <svg className="rdChartSvg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="График динамики">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yTicks.map((tick, i) => {
          const y = baseline - (tick / yMax) * innerH
          return (
            <g key={i}>
              <line x1={padL} x2={W - padR} y1={y} y2={y} className="rdGridLine" />
              <text x={padL - 8} y={y + 3.5} textAnchor="end" className="rdAxisText">
                {metric === 'revenue' ? compactNumber(tick) : Math.round(tick)}
              </text>
            </g>
          )
        })}

        {style === 'area' && pts.length > 0 && (
          <>
            <path d={areaD} fill={`url(#${gradId})`} />
            <path d={lineD} fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
            {activePt && (
              <line
                x1={activePt.x} x2={activePt.x}
                y1={padT} y2={baseline}
                stroke={color} strokeOpacity={0.35} strokeWidth={1.2} strokeDasharray="3 3"
              />
            )}
            {pts.map((p, i) => {
              const isHover = hoverIdx === i
              const showDot = isHover || (n <= 12 && p.val > 0) || (n === 1)
              if (!showDot) return null
              return (
                <circle
                  key={buckets[i].key}
                  cx={p.x} cy={p.y}
                  r={isHover ? 5 : 3.2}
                  fill={isHover ? color : 'var(--bg-panel)'}
                  stroke={color}
                  strokeWidth={isHover ? 2.2 : 2}
                />
              )
            })}
          </>
        )}

        {style === 'bars' && buckets.map((b, i) => {
          const p = pts[i]
          const h = Math.max(p.val > 0 ? 4 : 1.5, baseline - p.y)
          const y = baseline - h
          const isHover = hoverIdx === i
          const dim = hoverIdx !== null && !isHover
          return (
            <rect
              key={b.key}
              x={p.x - barW / 2}
              y={y}
              width={barW}
              height={h}
              rx={Math.min(5, barW / 2)}
              fill={p.val > 0 ? color : 'var(--bg-control)'}
              opacity={p.val > 0 ? (isHover ? 1 : 0.86) : 0.5}
              className={'rdBarRect' + (dim && p.val > 0 ? ' isDimmed' : '')}
            />
          )
        })}

        {rawMax === 0 && (
          <text
            x={padL + innerW / 2}
            y={padT + innerH / 2 + 4}
            textAnchor="middle"
            className="rdAxisText"
            style={{ fontSize: 12, opacity: 0.75 }}
          >
            {metric === 'visits' ? 'Посещений за этот период пока нет' : 'Продаж за этот период пока нет'}
          </text>
        )}

        {buckets.map((b, i) => {
          const isStep = i % labelStep === 0
          const lastStep = Math.floor((n - 1) / labelStep) * labelStep
          const showLast = i === n - 1 && (n - 1 - lastStep >= Math.max(1, Math.round(labelStep * 0.6)))
          if (!isStep && !showLast) return null
          return (
            <text
              key={`lbl-${b.key}`}
              x={pts[i].x}
              y={H - 7}
              textAnchor="middle"
              className={'rdAxisText' + (b.isToday ? ' isToday' : '')}
            >
              {b.shortLabel}
            </text>
          )
        })}

        {buckets.map((b, i) => {
          const xStart = style === 'area' && n > 1
            ? (i === 0 ? padL : (pts[i - 1].x + pts[i].x) / 2)
            : padL + slotW * i
          const xEnd = style === 'area' && n > 1
            ? (i === n - 1 ? W - padR : (pts[i].x + pts[i + 1].x) / 2)
            : padL + slotW * (i + 1)
          const clickable = !!(b.drillDay && onDrill)
          return (
            <rect
              key={`hit-${b.key}`}
              x={xStart}
              y={padT}
              width={Math.max(1, xEnd - xStart)}
              height={innerH + padB}
              className={'rdHitZone' + (clickable ? '' : ' noClick')}
              onMouseEnter={() => setHoverIdx(i)}
              onClick={() => clickable && b.drillDay && onDrill?.(b.drillDay)}
            />
          )
        })}
      </svg>

      {active && activePt && (
        <div
          className="rdTooltip"
          style={
            activePt.x / W > 0.62
              ? { right: `${Math.max(1, (1 - activePt.x / W) * 100 + 2)}%` }
              : { left: `${Math.min(72, (activePt.x / W) * 100 + 2)}%` }
          }
        >
          <div className="rdTooltipDate">{active.title}</div>
          <div className="rdTooltipRow"><span>Выручка</span><b>{money(active.revenue)}</b></div>
          <div className="rdTooltipRow"><span>Продаж</span><b>{active.sales}</b></div>
          {(active.card > 0 || active.cash > 0) && (
            <>
              <div className="rdTooltipRow"><span>Карта</span><b>{money(active.card)}</b></div>
              <div className="rdTooltipRow"><span>Наличные</span><b>{money(active.cash)}</b></div>
            </>
          )}
          <div className="rdTooltipRow"><span>Посещений</span><b>{active.visits}</b></div>
          {active.rentals > 0 && (
            <div className="rdTooltipRow"><span>Брони ДР</span><b>{active.rentals}</b></div>
          )}
          {active.drillDay && onDrill && <div className="rdTooltipHint">Нажмите, чтобы открыть день</div>}
        </div>
      )}
    </div>
  )
}

function PaymentDonut({ sales }: { sales: Pass[] }) {
  const sum = total(sales)
  const card = total(sales, 'card')
  const cash = total(sales, 'cash')
  const cardItems = sales.filter(s => s.payment === 'card')
  const cashItems = sales.filter(s => s.payment === 'cash')
  const cardPct = sum > 0 ? Math.round((card / sum) * 100) : 0
  const cashPct = sum > 0 ? 100 - cardPct : 0

  const r = 46
  const C = 2 * Math.PI * r
  const cardLen = sum > 0 ? (card / sum) * C : 0
  const cashLen = sum > 0 ? (cash / sum) * C : 0

  return (
    <div className="rdDonutLayout">
      <div className="rdDonutWrap">
        <svg viewBox="0 0 120 120" aria-label="Структура оплаты">
          <circle cx="60" cy="60" r={r} fill="none" stroke="var(--bg-recessed)" strokeWidth="14" />
          {sum > 0 && card > 0 && (
            <circle
              cx="60" cy="60" r={r} fill="none"
              stroke="var(--rd-card-bar)" strokeWidth="14"
              strokeDasharray={`${Math.max(0, cardLen - (cash > 0 ? 3 : 0))} ${C}`}
              strokeLinecap="butt"
            />
          )}
          {sum > 0 && cash > 0 && (
            <circle
              cx="60" cy="60" r={r} fill="none"
              stroke="var(--rd-cash-bar)" strokeWidth="14"
              strokeDasharray={`${Math.max(0, cashLen - (card > 0 ? 3 : 0))} ${C}`}
              strokeDashoffset={-cardLen}
              strokeLinecap="butt"
            />
          )}
        </svg>
        <div className="rdDonutCenter">
          <b>{sum > 0 ? compactNumber(sum) + ' ₽' : '0 ₽'}</b>
          <small>{sales.length} прод.</small>
        </div>
      </div>

      <div className="rdDonutLegend">
        <div className="rdDonutItem">
          <div className="rdDonutItemHead">
            <span><i className="rdDot card" />Карта</span>
            <b>{cardPct}% · {cardItems.length} шт.</b>
          </div>
          <span className="rdDonutItemSub">{money(card)}</span>
        </div>
        <div className="rdDonutItem">
          <div className="rdDonutItemHead">
            <span><i className="rdDot cash" />Наличные</span>
            <b>{cashPct}% · {cashItems.length} шт.</b>
          </div>
          <span className="rdDonutItemSub">{money(cash)}</span>
        </div>
      </div>
    </div>
  )
}

export function Reports() {
  const { db, today, navigate, open, notify, demo } = useCenter()

  const [preset, setPreset] = useState<Preset>('today')
  const [anchor, setAnchor] = useState(today)
  const [customFrom, setCustomFrom] = useState(() => addDays(today, -6))
  const [customTo, setCustomTo] = useState(today)
  const [expanded, setExpanded] = useState(false)
  const [returnView, setReturnView] = useState<{ preset: Preset; anchor: string } | null>(null)

  const [metric, setMetric] = useState<Metric>('revenue')
  const [chartStyle, setChartStyle] = useState<ChartStyle>('bars')
  const [sideTab, setSideTab] = useState<'dirs' | 'pay'>('dirs')
  const [tab, setTab] = useState<Tab>('sales')
  const [payFilter, setPayFilter] = useState<PayFilter>('all')
  const [query, setQuery] = useState('')

  const { from, to } = periodBounds(preset, anchor, customFrom, customTo, today)
  const invalid = !from || !to || from > to
  const singleDay = !invalid && from === to
  const detailed = expanded || preset !== 'today'
  const showDaysTab = !singleDay

  const activeTab: Tab = tab === 'days' && !showDaysTab ? 'sales' : tab
  const between = (s: string) => !invalid && s.slice(0, 10) >= from && s.slice(0, 10) <= to

  const data = useMemo(() => {
    if (invalid) {
      return {
        sales: [] as Pass[],
        yesterdaySalesCount: 0,
        yesterdayRevenue: 0,
        visitsCount: 0,
        yesterdayVisitsCount: 0,
        rentalsCount: 0,
        invoicesSum: 0,
        newClients: 0,
        avgCheck: 0,
        dayRows: [] as Bucket[],
        chartBuckets: [] as Bucket[],
        directions: [] as { id: string; name: string; amount: number; count: number; share: number }[],
        bestDay: null as Bucket | null,
        shifts: db.shifts.slice(0, 0),
        periodDays: 1,
      }
    }

    const sales = db.passes
      .filter(p => between(p.sold))
      .sort((a, b) => b.sold.localeCompare(a.sold))
    const visits = db.visits.filter(v => between(v.day))
    const rentals = db.rentals.filter(r => between(r.day))
    const invoices = db.invoices.filter(i => between(i.day))
    const shifts = db.shifts.filter(s => between(s.opened)).sort((a, b) => b.opened.localeCompare(a.opened))

    // Previous day context for calm single-day reference
    const prevDay = addDays(from, -1)
    const yesterdaySales = db.passes.filter(p => p.sold.slice(0, 10) === prevDay)
    const yesterdayVisitsCount = db.visits.filter(v => v.day.slice(0, 10) === prevDay).length

    // First-time clients inside period
    const earliestSale = new Map<number, string>()
    for (const p of db.passes) {
      const prevDate = earliestSale.get(p.client)
      if (!prevDate || p.sold < prevDate) earliestSale.set(p.client, p.sold)
    }
    let newClients = 0
    for (const [, firstSold] of earliestSale) {
      if (between(firstSold)) newClients++
    }

    // Group by direction (club)
    const dirMap = new Map<string, { id: string; name: string; amount: number; count: number }>()
    const rev = total(sales)
    for (const p of sales) {
      const key = p.club === null ? 'gym' : String(p.club)
      const label = clubName(db, p.club)
      const item = dirMap.get(key) ?? { id: key, name: label, amount: 0, count: 0 }
      item.amount += p.amount
      item.count += 1
      dirMap.set(key, item)
    }
    const directions = Array.from(dirMap.values())
      .sort((a, b) => b.amount - a.amount)
      .map(d => ({ ...d, share: rev > 0 ? Math.round((d.amount / rev) * 100) : 0 }))

    // Day-by-day buckets
    const periodDays = diffDaysInclusive(from, to)
    const dayRows: Bucket[] = []
    const byDaySales = new Map<string, Pass[]>()
    const byDayVisits = new Map<string, number>()
    const byDayRentals = new Map<string, number>()

    for (const p of sales) {
      const d = p.sold.slice(0, 10)
      const arr = byDaySales.get(d)
      if (arr) arr.push(p)
      else byDaySales.set(d, [p])
    }
    for (const v of visits) {
      const d = v.day.slice(0, 10)
      byDayVisits.set(d, (byDayVisits.get(d) ?? 0) + 1)
    }
    for (const r of rentals) {
      const d = r.day.slice(0, 10)
      byDayRentals.set(d, (byDayRentals.get(d) ?? 0) + 1)
    }

    // Cap chart day generation safely if user picks huge custom range
    const safeDays = Math.min(periodDays, 366)
    for (let i = 0; i < safeDays; i++) {
      const dIso = addDays(from, i)
      const dt = parse(dIso)
      const daySales = byDaySales.get(dIso) ?? []
      dayRows.push({
        key: dIso,
        label: shortDate(dIso),
        shortLabel: periodDays <= 7
          ? `${WD_SHORT[dt.getDay()]} ${dt.getDate()}`
          : String(dt.getDate()),
        title: format(dIso, 'weekday'),
        revenue: total(daySales),
        cash: total(daySales, 'cash'),
        card: total(daySales, 'card'),
        sales: daySales.length,
        visits: byDayVisits.get(dIso) ?? 0,
        rentals: byDayRentals.get(dIso) ?? 0,
        isToday: dIso === today,
        drillDay: dIso,
      })
    }

    // Chart buckets: hourly for single day, daily for multi-day
    let chartBuckets: Bucket[] = dayRows
    if (singleDay) {
      const hours = new Map<number, { sales: Pass[]; visits: number }>()
      let minH = 8
      let maxH = 21
      for (const p of sales) {
        const h = Number(p.sold.slice(11, 13))
        if (Number.isFinite(h)) {
          minH = Math.min(minH, h)
          maxH = Math.max(maxH, h)
          const item = hours.get(h) ?? { sales: [], visits: 0 }
          item.sales.push(p)
          hours.set(h, item)
        }
      }
      for (const v of visits) {
        const h = Number(v.recorded.slice(11, 13))
        if (Number.isFinite(h)) {
          minH = Math.min(minH, h)
          maxH = Math.max(maxH, h)
          const item = hours.get(h) ?? { sales: [], visits: 0 }
          item.visits += 1
          hours.set(h, item)
        }
      }
      chartBuckets = []
      for (let h = minH; h <= maxH; h++) {
        const item = hours.get(h)
        const hh = String(h).padStart(2, '0')
        chartBuckets.push({
          key: `h-${hh}`,
          label: `${hh}:00`,
          shortLabel: `${hh}`,
          title: `${shortDate(from)} · ${hh}:00–${hh}:59`,
          revenue: item ? total(item.sales) : 0,
          cash: item ? total(item.sales, 'cash') : 0,
          card: item ? total(item.sales, 'card') : 0,
          sales: item ? item.sales.length : 0,
          visits: item ? item.visits : 0,
          rentals: 0,
        })
      }
    }

    const bestDay = dayRows.reduce<Bucket | null>(
      (best, row) => (!best || row.revenue > best.revenue ? row : best),
      null,
    )

    return {
      sales,
      yesterdaySalesCount: yesterdaySales.length,
      yesterdayRevenue: total(yesterdaySales),
      visitsCount: visits.length,
      yesterdayVisitsCount,
      rentalsCount: rentals.length,
      invoicesSum: invoices.reduce((s, i) => s + i.amount, 0),
      newClients,
      avgCheck: sales.length ? Math.round(rev / sales.length) : 0,
      dayRows,
      chartBuckets,
      directions,
      bestDay: bestDay && bestDay.revenue > 0 ? bestDay : null,
      shifts,
      periodDays,
    }
  }, [db, from, to, invalid, singleDay, today])

  const rev = total(data.sales)
  const cardSum = total(data.sales, 'card')
  const cashSum = total(data.sales, 'cash')
  const cardPct = rev > 0 ? Math.round((cardSum / rev) * 100) : 0
  const cashPct = rev > 0 ? 100 - cardPct : 0
  const openShift = getOpenShift(db)
  const openShiftSales = openShift ? db.passes.filter(p => p.shift === openShift.id) : []
  const maxDayRev = Math.max(1, ...data.dayRows.map(d => d.revenue))

  const filteredSales = useMemo(() => {
    const q = query.trim().toLowerCase()
    return data.sales.filter(s => {
      if (payFilter !== 'all' && s.payment !== payFilter) return false
      if (!q) return true
      const c = db.clients.find(cl => cl.id === s.client)
      const dir = clubName(db, s.club)
      return [c?.name ?? '', c?.phone ?? '', c?.card ?? '', String(s.client), dir].some(v => v.toLowerCase().includes(q))
    })
  }, [data.sales, payFilter, query, db])

  function selectPreset(next: Preset) {
    setReturnView(null)
    setPreset(next)
    if (next === 'today') {
      setAnchor(today)
      setExpanded(false)
    } else if (next === '7d' || next === '30d' || next === 'month') {
      setAnchor(today)
      setChartStyle(next === '7d' ? 'bars' : 'area')
    } else {
      setCustomFrom(from)
      setCustomTo(to)
      setChartStyle('area')
    }
  }

  function stepPeriod(dir: -1 | 1) {
    setReturnView(null)
    if (preset === 'today') {
      setAnchor(a => addDays(a, dir))
    } else if (preset === '7d') {
      setAnchor(a => addDays(a, dir * 7))
    } else if (preset === '30d') {
      setAnchor(a => addDays(a, dir * 30))
    } else if (preset === 'month') {
      const d = parse(anchor)
      d.setDate(1)
      d.setMonth(d.getMonth() + dir)
      setAnchor(iso(d))
    } else if (!invalid) {
      const len = diffDaysInclusive(from, to)
      setCustomFrom(addDays(from, dir * len))
      setCustomTo(addDays(to, dir * len))
    }
  }

  function drillIntoDay(dayIso: string) {
    if (preset !== 'today') {
      setReturnView({ preset, anchor })
    }
    setPreset('today')
    setAnchor(dayIso)
    setChartStyle('bars')
    setTab('sales')
  }

  function backToPeriod() {
    if (!returnView) return
    setPreset(returnView.preset)
    setAnchor(returnView.anchor)
    setChartStyle(returnView.preset === '7d' ? 'bars' : 'area')
    setReturnView(null)
  }

  async function exportCSV() {
    const body = activeTab === 'shifts'
      ? [
          ['Смена', 'Открытие', 'Закрытие', 'Наличные, руб.', 'Карта, руб.', 'Итого, руб.'],
          ...data.shifts.map(s => {
            const items = db.passes.filter(p => p.shift === s.id)
            return [s.id, s.opened, s.closed ?? '', total(items, 'cash'), total(items, 'card'), total(items)]
          }),
        ]
      : activeTab === 'days'
        ? [
            ['Дата', 'Продаж', 'Посещений', 'Брони ДР', 'Наличные, руб.', 'Карта, руб.', 'Итого, руб.'],
            ...data.dayRows.map(r => [r.key, r.sales, r.visits, r.rentals, r.cash, r.card, r.revenue]),
          ]
        : [
            ['Продажа', 'Дата', 'Смена', 'Карта клиента', 'Абонемент', 'Начало', 'Окончание', 'Оплата', 'Сумма, руб.'],
            ...filteredSales.map(p => [p.id, p.sold, p.shift, p.client, clubName(db, p.club), p.start, p.finish, payment[p.payment], p.amount]),
          ]
    const csv = downloadCSV(body)
    try {
      if (isTauri()) {
        const path = await invoke<string>('save_report', { csv, demo })
        notify('Файл сохранён в ' + path)
      } else {
        const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `fitatom-${from}-${to}.csv`
        a.click()
        URL.revokeObjectURL(url)
        notify('CSV выгружен')
      }
    } catch (e) {
      notify(String(e), true)
    }
  }

  const metricHeadline = metric === 'revenue'
    ? money(rev)
    : metric === 'sales'
      ? `${data.sales.length} прод.`
      : `${data.visitsCount} пос.`

  const metricHint = singleDay
    ? 'по часам'
    : metric === 'revenue'
      ? `в среднем ${money(Math.round(rev / Math.max(1, data.periodDays)))} / день`
      : metric === 'sales'
        ? `в среднем ${(data.sales.length / Math.max(1, data.periodDays)).toFixed(1).replace('.', ',')} / день`
        : `в среднем ${(data.visitsCount / Math.max(1, data.periodDays)).toFixed(1).replace('.', ',')} / день`

  const nextDisabled = (preset === 'today' && anchor >= today)
    || ((preset === '7d' || preset === '30d') && anchor >= today)
    || (preset === 'month' && from.slice(0, 7) >= today.slice(0, 7))

  const visibleDirs = detailed ? data.directions : data.directions.slice(0, 4)

  return (
    <div className="rdWrap">
      {/* Unified Header Toolbar */}
      <section className="rdPanel">
        <div className="rdToolbar">
          <div className="rdTitleGroup">
            <h1>Отчёты</h1>
            {returnView && (
              <button className="rdBackBtn" onClick={backToPeriod}>
                <ArrowLeft size={13} />К периоду
              </button>
            )}
            <div className="rdDateNav">
              <button className="iconbtn" aria-label="Предыдущий период" onClick={() => stepPeriod(-1)}>
                <ChevronLeft size={15} />
              </button>
              <span className="rdDateLabel">{invalid ? 'Период' : rangeLabel(preset, from, to, today)}</span>
              <button className="iconbtn" aria-label="Следующий период" disabled={nextDisabled} onClick={() => stepPeriod(1)}>
                <ChevronRight size={15} />
              </button>
            </div>
          </div>

          <div className="rdControls">
            <div className="rdPeriods" role="tablist" aria-label="Период отчёта">
              {([
                ['today', 'Сегодня'],
                ['7d', '7 дней'],
                ['30d', '30 дней'],
                ['month', 'Месяц'],
                ['custom', 'Период'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  role="tab"
                  aria-selected={preset === key}
                  className={preset === key ? 'chosen' : ''}
                  onClick={() => selectPreset(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            {preset === 'today' && (
              <button
                className={'rdActionBtn' + (expanded ? ' isActive' : '')}
                onClick={() => setExpanded(e => !e)}
                title={expanded ? 'Вернуться к компактному виду' : 'Открыть подробную аналитику'}
              >
                {expanded ? <Minimize2 /> : <Maximize2 />}
                {expanded ? 'Компактно' : 'Подробнее'}
              </button>
            )}

            <button className="rdActionBtn isIcon" disabled={invalid} onClick={exportCSV} title="Скачать таблицу в CSV" aria-label="Скачать CSV">
              <Download />
            </button>

            <SaleButton />
          </div>
        </div>

        {preset === 'custom' && (
          <div className="rdRangeRow">
            <div className="rdRangeFields">
              <span className="rdRangeLabel">С</span>
              <DateField key={`from-${customFrom}`} label="С" initial={customFrom} onChange={setCustomFrom} />
              <span className="rdRangeLabel">по</span>
              <DateField key={`to-${customTo}`} label="По" initial={customTo} onChange={setCustomTo} />
            </div>
            <div className="rdQuickChips">
              <button className="rdChip" onClick={() => { setCustomFrom(addDays(today, -13)); setCustomTo(today) }}>14 дней</button>
              <button className="rdChip" onClick={() => {
                const d = parse(today)
                const s = new Date(d.getFullYear(), d.getMonth() - 1, 1, 12)
                const e = new Date(d.getFullYear(), d.getMonth(), 0, 12)
                setCustomFrom(iso(s)); setCustomTo(iso(e))
              }}>Прошлый месяц</button>
              <button className="rdChip" onClick={() => {
                const d = parse(today)
                setCustomFrom(iso(new Date(d.getFullYear(), d.getMonth(), 1, 12)))
                setCustomTo(today)
              }}>С начала месяца</button>
            </div>
          </div>
        )}
      </section>

      {invalid ? (
        <section className="rdPanel rdEmptyBox">Проверьте границы периода — дата начала позже даты окончания.</section>
      ) : (
        <>
          {/* Hero KPI Row */}
          <div className="rdKpis">
            <section className="rdKpi isHero">
              <div className="rdKpiHead">
                <span className="rdKpiLabel"><Wallet />Выручка</span>
                {singleDay && from === today && (
                  <span className="rdDelta flat">
                    {openShift ? `смена с ${time(openShift.opened)}` : 'смена закрыта'}
                  </span>
                )}
              </div>
              <div className="rdKpiValue">{money(rev)}</div>
              <div className="rdKpiSub">
                {data.sales.length > 0
                  ? <>Средний чек <b>{money(data.avgCheck)}</b></>
                  : singleDay && data.yesterdayRevenue > 0
                    ? <>Вчера: <b>{money(data.yesterdayRevenue)}</b></>
                    : 'Пока без продаж'}
              </div>
            </section>

            <section className="rdKpi">
              <div className="rdKpiHead">
                <span className="rdKpiLabel"><ReceiptText />Продажи</span>
              </div>
              <div className="rdKpiValue">{data.sales.length}</div>
              <div className="rdKpiSub">
                {singleDay
                  ? data.yesterdaySalesCount > 0
                    ? <>Вчера: <b>{data.yesterdaySalesCount}</b> ({money(data.yesterdayRevenue)})</>
                    : 'Вчера продаж не было'
                  : <>В среднем <b>{(data.sales.length / data.periodDays).toFixed(1).replace('.', ',')}</b> / день</>}
              </div>
            </section>

            <section className="rdKpi">
              <div className="rdKpiHead">
                <span className="rdKpiLabel"><Users />Посещения</span>
              </div>
              <div className="rdKpiValue">{data.visitsCount}</div>
              <div className="rdKpiSub">
                {data.rentalsCount > 0
                  ? <>Брони ДР: <b>{data.rentalsCount}</b></>
                  : singleDay && data.yesterdayVisitsCount > 0
                    ? <>Вчера: <b>{data.yesterdayVisitsCount}</b></>
                    : 'Броней ДР нет'}
              </div>
            </section>

            <section className="rdKpi">
              <div className="rdKpiHead">
                <span className="rdKpiLabel"><CreditCard />Оплата</span>
                <span className="rdDelta flat">{rev > 0 ? `${cardPct}% карта` : 'нет оплат'}</span>
              </div>
              <div className="rdSplitBar" aria-label={`Карта ${cardPct}%, Наличные ${cashPct}%`}>
                {rev > 0 && (
                  <>
                    <div className="rdSplitSeg card" style={{ width: `${cardPct}%` }} />
                    <div className="rdSplitSeg cash" style={{ width: `${cashPct}%` }} />
                  </>
                )}
              </div>
              <div className="rdSplitLegend">
                <div className="rdSplitItem">
                  <span className="rdSplitKey"><i className="rdDot card" />Карта</span>
                  <span className="rdSplitAmt">{money(cardSum)}</span>
                </div>
                <div className="rdSplitItem right">
                  <span className="rdSplitKey"><i className="rdDot cash" />Наличные</span>
                  <span className="rdSplitAmt">{money(cashSum)}</span>
                </div>
              </div>
            </section>
          </div>

          {/* Analytics Section: Single compact Bento row (minimal scroll!) */}
          {!detailed ? (
            <div className="rdCompactGrid">
              <section className="rdCard">
                <div className="rdCardHead">
                  <div className="rdCardTitle">
                    <h2>Активность дня</h2>
                    <span className="rdCardHint">{metricHint}</span>
                  </div>
                  <div className="rdMiniSegs">
                    <button className={metric === 'revenue' ? 'chosen' : ''} onClick={() => setMetric('revenue')}>₽</button>
                    <button className={metric === 'visits' ? 'chosen' : ''} onClick={() => setMetric('visits')}>Пос.</button>
                  </div>
                </div>
                <InteractiveChart
                  buckets={data.chartBuckets}
                  metric={metric === 'sales' ? 'revenue' : metric}
                  style="bars"
                  height={146}
                />
              </section>

              <section className="rdCard">
                <div className="rdCardHead">
                  <div className="rdCardTitle">
                    <h2>Направления</h2>
                    {data.directions.length > 0 && (
                      <span className="rdCardHint">{data.directions.length} шт.</span>
                    )}
                  </div>
                  {data.directions.length > 4 && (
                    <button className="textbtn" onClick={() => setExpanded(true)}>Все</button>
                  )}
                </div>

                {visibleDirs.length > 0 ? (
                  <div className="rdDirList">
                    {visibleDirs.map((d, i) => (
                      <div key={d.id} className="rdDirItem">
                        <div className="rdDirHead">
                          <span className="rdDirName">{d.name} <small>· {d.count}</small></span>
                          <span className="rdDirVal"><b>{money(d.amount)}</b><small>{d.share}%</small></span>
                        </div>
                        <div className="rdTrack">
                          <div
                            className="rdTrackFill"
                            style={{ width: `${Math.max(4, d.share)}%`, background: DIR_COLORS[i % DIR_COLORS.length] }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rdDirEmpty">Сегодня продаж по направлениям нет</div>
                )}

                <button className="rdShiftPill" onClick={() => open({ kind: 'shift' })}>
                  <span className="rdShiftStatus">
                    <i className={'rdPulse' + (openShift ? ' isOpen' : '')} />
                    {openShift ? `Смена № ${openShift.id} · с ${time(openShift.opened)}` : 'Смена закрыта'}
                  </span>
                  <span className="rdShiftRight">
                    {openShift ? money(total(openShiftSales)) : 'Открыть'}
                  </span>
                </button>
              </section>
            </div>
          ) : (
            <div className="rdBentoGrid">
              <section className="rdCard">
                <div className="rdCardHead">
                  <div className="rdCardTitle">
                    <h2>{metricHeadline}</h2>
                    <span className="rdCardHint">{metricHint}</span>
                  </div>
                  <div className="line" style={{ gap: 6, flexWrap: 'wrap' }}>
                    <div className="rdMiniSegs">
                      <button className={metric === 'revenue' ? 'chosen' : ''} onClick={() => setMetric('revenue')}>₽</button>
                      <button className={metric === 'sales' ? 'chosen' : ''} onClick={() => setMetric('sales')}>Прод.</button>
                      <button className={metric === 'visits' ? 'chosen' : ''} onClick={() => setMetric('visits')}>Пос.</button>
                    </div>
                    <div className="rdMiniSegs">
                      <button
                        className={chartStyle === 'area' ? 'chosen' : ''}
                        title="График"
                        aria-label="График"
                        onClick={() => setChartStyle('area')}
                      >
                        <TrendingUp />
                      </button>
                      <button
                        className={chartStyle === 'bars' ? 'chosen' : ''}
                        title="Столбцы"
                        aria-label="Столбцы"
                        onClick={() => setChartStyle('bars')}
                      >
                        <BarChart3 />
                      </button>
                    </div>
                  </div>
                </div>
                <InteractiveChart
                  buckets={data.chartBuckets}
                  metric={metric}
                  style={chartStyle}
                  height={166}
                  onDrill={singleDay ? undefined : drillIntoDay}
                />
              </section>

              <section className="rdCard">
                <div className="rdCardHead">
                  <div className="rdCardTitle">
                    <h2>{sideTab === 'dirs' ? 'Направления' : 'Оплата'}</h2>
                  </div>
                  <div className="rdMiniSegs">
                    <button className={sideTab === 'dirs' ? 'chosen' : ''} onClick={() => setSideTab('dirs')}>Группы</button>
                    <button className={sideTab === 'pay' ? 'chosen' : ''} onClick={() => setSideTab('pay')}>Оплата</button>
                  </div>
                </div>
                {sideTab === 'pay' ? (
                  <PaymentDonut sales={data.sales} />
                ) : data.directions.length > 0 ? (
                  <div className="rdDirList">
                    {data.directions.slice(0, 5).map((d, i) => (
                      <div key={d.id} className="rdDirItem">
                        <div className="rdDirHead">
                          <span className="rdDirName">{d.name} <small>· {d.count}</small></span>
                          <span className="rdDirVal"><b>{money(d.amount)}</b><small>{d.share}%</small></span>
                        </div>
                        <div className="rdTrack">
                          <div
                            className="rdTrackFill"
                            style={{ width: `${Math.max(4, d.share)}%`, background: DIR_COLORS[i % DIR_COLORS.length] }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rdDirEmpty">Продаж за период нет</div>
                )}
              </section>

              <section className="rdCard">
                <div className="rdCardHead">
                  <div className="rdCardTitle"><h2>Сводка</h2></div>
                </div>
                <div className="rdSummaryList">
                  <div className="rdSummaryRow">
                    <span className="rdSummaryKey">Средний чек</span>
                    <span className="rdSummaryVal">{data.sales.length ? money(data.avgCheck) : '—'}</span>
                  </div>
                  <div className="rdSummaryRow">
                    <span className="rdSummaryKey">Новые клиенты</span>
                    <span className="rdSummaryVal">{data.newClients}</span>
                  </div>
                  <div className="rdSummaryRow">
                    <span className="rdSummaryKey">Брони ДР</span>
                    <span className="rdSummaryVal">{data.rentalsCount}</span>
                  </div>
                  {!singleDay && (
                    <div className="rdSummaryRow">
                      <span className="rdSummaryKey">Лучший день</span>
                      <span className="rdSummaryVal">
                        {data.bestDay ? (
                          <button className="rdSummaryLink" onClick={() => drillIntoDay(data.bestDay!.key)}>
                            {shortDate(data.bestDay.key)} · {compactNumber(data.bestDay.revenue)} ₽
                          </button>
                        ) : '—'}
                      </span>
                    </div>
                  )}
                  <div className="rdSummaryRow isNegative">
                    <span className="rdSummaryKey">Накладные</span>
                    <span className="rdSummaryVal">{data.invoicesSum > 0 ? `−${money(data.invoicesSum)}` : '0 ₽'}</span>
                  </div>
                  <div className="rdSummaryRow isNet">
                    <span className="rdSummaryKey">Остаток</span>
                    <span className="rdSummaryVal">{money(rev - data.invoicesSum)}</span>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* Unified Register Panel */}
          <section className="rdPanel rdTablePanel">
            <div className="rdTableHead">
              <div className="rdTabs">
                <button className={activeTab === 'sales' ? 'chosen' : ''} onClick={() => setTab('sales')}>
                  Продажи <span className="rdTabCount">{data.sales.length}</span>
                </button>
                {showDaysTab && (
                  <button className={activeTab === 'days' ? 'chosen' : ''} onClick={() => setTab('days')}>
                    По дням <span className="rdTabCount">{data.dayRows.length}</span>
                  </button>
                )}
                <button className={activeTab === 'shifts' ? 'chosen' : ''} onClick={() => setTab('shifts')}>
                  Смены <span className="rdTabCount">{data.shifts.length}</span>
                </button>
              </div>

              {activeTab === 'sales' && (
                <div className="rdTableTools">
                  <div className="rdMiniSegs">
                    <button className={payFilter === 'all' ? 'chosen' : ''} onClick={() => setPayFilter('all')}>Все</button>
                    <button className={payFilter === 'card' ? 'chosen' : ''} onClick={() => setPayFilter('card')}>Карта</button>
                    <button className={payFilter === 'cash' ? 'chosen' : ''} onClick={() => setPayFilter('cash')}>Наличные</button>
                  </div>
                  {(data.sales.length > 3 || query) && (
                    <label className="filter rdSearch">
                      <Search size={14} />
                      <input
                        type="search"
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        placeholder="Клиент или группа"
                      />
                    </label>
                  )}
                </div>
              )}
            </div>

            <div className="rdTableScroll">
              {activeTab === 'sales' && (
                filteredSales.length ? (
                  <>
                    <div className="rdCols sales isHead">
                      <span>Время</span>
                      <span>Клиент</span>
                      <span>Абонемент</span>
                      <span>Оплата</span>
                      <span className="num">Сумма</span>
                      <span />
                    </div>
                    {filteredSales.map(s => {
                      const c = db.clients.find(cl => cl.id === s.client)
                      return (
                        <button
                          key={s.id}
                          className="rdCols sales"
                          onClick={() => navigate({ section: 'Клиенты', client: s.client })}
                        >
                          <span className="stack" style={{ gap: 1 }}>
                            <b>{singleDay ? time(s.sold) : shortDate(s.sold)}</b>
                            {!singleDay && <small>{time(s.sold)}</small>}
                          </span>
                          <span className="rdClientCell">
                            {c && <Avatar name={c.name} />}
                            <span className="stack" style={{ gap: 1 }}>
                              <b>{c?.name ?? `Клиент № ${s.client}`}</b>
                              <small>№ {s.client}</small>
                            </span>
                          </span>
                          <span className="stack" style={{ gap: 1 }}>
                            <span>{clubName(db, s.club)}</span>
                            <small>{s.quota ? `${s.quota} пос.` : `до ${format(s.finish)}`}</small>
                          </span>
                          <span>
                            <span className={`rdPayBadge ${s.payment}`}>
                              <i className={`rdDot ${s.payment}`} />
                              {payment[s.payment]}
                            </span>
                          </span>
                          <b className="num">{money(s.amount)}</b>
                          <ChevronRight size={15} />
                        </button>
                      )
                    })}
                  </>
                ) : (
                  <div className="rdEmptyBox">
                    <span>{query || payFilter !== 'all' ? 'По фильтру продаж не найдено' : 'Продаж за этот период нет'}</span>
                  </div>
                )
              )}

              {activeTab === 'days' && (
                <>
                  <div className="rdCols daily isHead">
                    <span>Дата</span>
                    <span className="num">Продаж</span>
                    <span className="num">Посещ.</span>
                    <span className="num rdColBday">ДР</span>
                    <span className="num">Наличные</span>
                    <span className="num">Карта</span>
                    <span className="num">Итого</span>
                    <span />
                  </div>
                  {[...data.dayRows].reverse().map(row => (
                    <button key={row.key} className="rdCols daily" onClick={() => drillIntoDay(row.key)}>
                      <span className="rdDayMeta">
                        <b>{shortDate(row.key)}</b>
                        <small>{WD_SHORT[parse(row.key).getDay()]}</small>
                        {row.isToday && <span className="rdTodayTag">сегодня</span>}
                      </span>
                      <span className="num">{row.sales || '—'}</span>
                      <span className="num">{row.visits || '—'}</span>
                      <span className="num rdColBday">{row.rentals || '—'}</span>
                      <span className="num">{row.cash ? money(row.cash) : '—'}</span>
                      <span className="num">{row.card ? money(row.card) : '—'}</span>
                      <span className="rdDayTotalCell">
                        <b>{row.revenue ? money(row.revenue) : '0 ₽'}</b>
                        <span className="rdMiniTrack">
                          <i style={{ width: `${row.revenue ? Math.max(4, (row.revenue / maxDayRev) * 100) : 0}%` }} />
                        </span>
                      </span>
                      <ChevronRight size={15} />
                    </button>
                  ))}
                </>
              )}

              {activeTab === 'shifts' && (
                data.shifts.length ? (
                  <>
                    <div className="rdCols shifts isHead">
                      <span>Смена</span>
                      <span>Открытие / закрытие</span>
                      <span>Статус</span>
                      <span className="num rdHideSm">Наличные</span>
                      <span className="num rdHideSm">Карта</span>
                      <span className="num">Итого</span>
                    </div>
                    {data.shifts.map(s => {
                      const items = db.passes.filter(p => p.shift === s.id)
                      const opener = s.opened_by ? shortName(adminName(db, s.opened_by)) : ''
                      const closer = s.closed_by ? shortName(adminName(db, s.closed_by)) : ''
                      const badgeCls = !s.closed ? 'open' : s.close_status === 'issue' ? 'issue' : 'closed'
                      const badgeText = !s.closed ? 'Открыта' : CLOSE_STATUS_LABEL[s.close_status]
                      return (
                        <div key={s.id} className="rdCols shifts">
                          <b>№ {s.id}</b>
                          <span className="stack" style={{ gap: 1 }}>
                            <span>{shortDate(s.opened)} · {time(s.opened)}{opener ? ` · ${opener}` : ''}</span>
                            <small>{s.closed ? `Закрыта ${shortDate(s.closed)} в ${time(s.closed)}${closer ? ` · ${closer}` : ''}` : 'В работе'}</small>
                            {s.close_note && <small>{s.close_note}</small>}
                          </span>
                          <span>
                            <span className={`rdPayBadge ${badgeCls}`}>
                              <i className={'rdPulse' + (s.closed ? '' : ' isOpen')} />
                              {badgeText}
                            </span>
                          </span>
                          <span className="num rdHideSm">{money(total(items, 'cash'))}</span>
                          <span className="num rdHideSm">{money(total(items, 'card'))}</span>
                          <b className="num">{money(total(items))}</b>
                        </div>
                      )
                    })}
                  </>
                ) : (
                  <div className="rdEmptyBox">Смен за выбранный период нет</div>
                )
              )}
            </div>
          </section>
        </>
      )}
    </div>
  )
}
