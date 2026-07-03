import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import alasql from 'alasql'
import {
  Network, Sparkles, Send, X, Trash2, ArrowRight, Users, ShoppingCart, Package,
  KeyRound, Loader2, AlertCircle, Info, DollarSign, PieChart, BarChart3, CalendarDays,
} from 'lucide-react'
import { getTargetDB } from '../data/mockData'

const STORAGE_KEY = 'dqa_data_model_tiles'

const EXAMPLE_QUESTIONS = [
  'Which country has the most Laptop orders?',
  'Top 5 customers by total order value',
  'Average order value by region',
  'How many orders does each product category have?',
]

const SYSTEM_PROMPT = `You are a SQL generator for an AlaSQL in-memory engine. Output ONLY one SQL SELECT
query inside a single \`\`\`sql code block — no explanation, no extra text before or after.

Rules:
- SELECT-only. Never write INSERT/UPDATE/DELETE/DROP/ALTER/CREATE.
- Use exactly these tables and columns:
    target_customers(id, name, email, phone, country, join_date, status, age)
    target_orders(order_id, customer_id, product, qty, price, order_date, region)
    target_products(product_id, name, category, price, stock, sku)
- Join target_orders.customer_id = target_customers.id for customer attributes.
- target_orders.product is free text with no real foreign key to target_products — join with
  LOWER(target_orders.product) = LOWER(target_products.name) only if the question needs
  product attributes (category, stock, sku); for simple product-name filters/grouping, just
  filter or GROUP BY target_orders.product directly.
- price may already be numeric, or may still be a string like "$25.00" depending on what
  cleaning has run. If a question needs arithmetic on price, use
  CAST(REPLACE(price, '$', '') AS NUMBER) rather than assuming it is already numeric.
- Never alias a column AS total, count, key, date, or value — AlaSQL fails to parse those as
  aliases. Use cnt, row_count, key_val, dt, val instead.
- Prefer GROUP BY + ORDER BY ... DESC for "highest/most/top" questions, with a LIMIT if the
  question asks for a single top result or "top N".`

// ── SQL helpers ─────────────────────────────────────────────────────────────

function extractSQL(text) {
  if (typeof text !== 'string') return null
  let m = text.match(/```sql\n?([\s\S]*?)```/i)
  if (!m) m = text.match(/```\n?([\s\S]*?)```/)
  if (m) return m[1].trim()
  const trimmed = text.trim()
  return /^select\b/i.test(trimmed) ? trimmed : null
}

function isSafeSelect(sql) {
  const s = sql.trim().replace(/;+\s*$/, '')
  if (!/^select\b/i.test(s)) return false
  if (/\b(insert|update|delete|drop|alter|create|attach|truncate)\b/i.test(s)) return false
  return true
}

function runQuery(sql, tables) {
  Object.entries(tables).forEach(([name, data]) => {
    if (!alasql.tables[name]) alasql(`CREATE TABLE ${name}`)
    alasql.tables[name].data = data.map(row => ({ ...row }))
  })
  const rows = alasql(sql.trim().replace(/;+\s*$/, ''))
  if (!Array.isArray(rows)) throw new Error('Query did not return rows')
  return { columns: rows.length ? Object.keys(rows[0]) : [], rows }
}

const isNumeric = v => v != null && v !== '' && !isNaN(Number(v))

function classifyResult(columns, rows) {
  if (!rows.length) return 'empty'
  if (rows.length === 1 && columns.length <= 4) return 'kpi'
  const labelCol = columns[0]
  const numCols = columns.slice(1).filter(c => rows.every(r => isNumeric(r[c])))
  if (columns.length === 2 && numCols.length === 1 && !rows.every(r => isNumeric(r[labelCol]))) return 'bars'
  return 'table'
}

function buildHeadline(columns, rows) {
  if (!rows.length) return 'No matching records.'
  const row = rows[0]
  if (rows.length === 1 && columns.length === 1) return `${columns[0].replace(/_/g, ' ')}: ${row[columns[0]]}`
  const labelCol = columns.find(c => !isNumeric(row[c])) || columns[0]
  const numCol = columns.find(c => c !== labelCol && isNumeric(row[c]))
  if (numCol) return `${row[labelCol]} leads with ${row[numCol]} (${numCol.replace(/_/g, ' ')})`
  return columns.map(c => `${c.replace(/_/g, ' ')} = ${row[c]}`).join(', ')
}

// ── Real-data helpers for the permanent dashboard widgets ───────────────────

const parsePriceLoose = v => parseFloat(String(v ?? '0').replace(/[^0-9.\-]/g, '')) || 0
const fmtMoney = n => '$' + Math.round(n).toLocaleString('en-US')

const _MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 }
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function parseDateLoose(v) {
  if (!v) return null
  const s = String(v).trim()
  let m
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)))   return new Date(+m[1], +m[2] - 1, +m[3])
  if ((m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/))) return new Date(+m[3], +m[1] - 1, +m[2])
  if ((m = s.match(/^(\d{4})\/(\d{2})\/(\d{2})$/))) return new Date(+m[1], +m[2] - 1, +m[3])
  if ((m = s.match(/^([A-Za-z]{3})\s+(\d{1,2}),?\s*(\d{4})$/))) {
    const mo = _MONTHS[m[1].toLowerCase()]
    return mo == null ? null : new Date(+m[3], mo, +m[2])
  }
  return null
}

function buildMonthlySeries(rows, field) {
  const buckets = {}
  rows.forEach(r => {
    const d = parseDateLoose(r[field])
    if (!d) return
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    buckets[key] = (buckets[key] || 0) + 1
  })
  return Object.keys(buckets).sort().map(key => ({ key, label: MONTH_LABELS[+key.slice(5, 7) - 1], count: buckets[key] }))
}

function groupCount(rows, field, fallbackLabel = 'Unknown') {
  const counts = {}
  rows.forEach(r => { const k = r[field] || fallbackLabel; counts[k] = (counts[k] || 0) + 1 })
  return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, value]) => ({ label, value }))
}

// ── Permanent dashboard widgets ──────────────────────────────────────────────

function StatTile({ Icon, tone, label, value }) {
  const tones = {
    blue:   'bg-accent-blue/15 text-accent-blue',
    green:  'bg-accent-green/15 text-accent-green',
    orange: 'bg-accent-orange/15 text-accent-orange',
    purple: 'bg-accent-purple/15 text-accent-purple',
  }
  return (
    <div className="panel p-4 flex items-center gap-3 min-w-0">
      <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${tones[tone]}`}>
        <Icon size={16} />
      </div>
      <div className="min-w-0">
        <div className="text-[10px] text-gray-500 uppercase tracking-wide truncate">{label}</div>
        <div className="text-lg font-bold text-white truncate">{value}</div>
      </div>
    </div>
  )
}

const DONUT_COLORS = ['#58a6ff', '#3fb950', '#d29922', '#bc8cff']

function TableShareDonut({ data }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1
  let acc = 0
  const stops = data.flatMap((d, i) => {
    const pct = (d.value / total) * 100
    const from = acc + (i === 0 ? 0 : 0.5)
    acc += pct
    return [`${d.color} ${from.toFixed(1)}% ${acc.toFixed(1)}%`]
  })
  return (
    <div className="flex items-center gap-5">
      <div className="relative shrink-0" style={{ width: 116, height: 116 }}>
        <div style={{ width: '100%', height: '100%', borderRadius: '50%', background: `conic-gradient(${stops.join(', ')})` }} />
        <div className="absolute rounded-full bg-surface-800 flex flex-col items-center justify-center" style={{ inset: '22%' }}>
          <span className="text-lg font-bold text-white leading-none">{total}</span>
          <span className="text-[9px] text-gray-500 mt-0.5">records</span>
        </div>
      </div>
      <div className="space-y-1.5 flex-1 min-w-0">
        {data.map(d => {
          const pct = Math.round((d.value / total) * 100)
          return (
            <div key={d.label} className="flex items-center gap-2 text-[11px]">
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: d.color }} />
              <span className="text-gray-300 flex-1 truncate">{d.label}</span>
              <span className="text-gray-400 font-semibold">{d.value}</span>
              <span className="text-gray-600 w-9 text-right shrink-0">{pct}%</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function GroupedBars({ data, color = '#58a6ff' }) {
  const max = Math.max(...data.map(d => d.value), 1)
  return (
    <div className="space-y-2">
      {data.map(d => (
        <div key={d.label} className="grid grid-cols-[6.5rem_1fr_2.5rem] gap-2 items-center">
          <span className="text-[11px] text-gray-300 truncate text-right" title={d.label}>{d.label}</span>
          <div className="h-3 bg-surface-700 rounded-full overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${(d.value / max) * 100}%`, background: color }} />
          </div>
          <span className="text-[11px] text-gray-400 font-semibold text-right">{d.value}</span>
        </div>
      ))}
    </div>
  )
}

function AreaChart({ series, color = '#58a6ff' }) {
  if (series.length < 2) {
    return <div className="text-[11px] text-gray-500 py-8 text-center">Not enough dated records yet to chart a trend.</div>
  }
  const w = 420, h = 130, pad = 8
  const max = Math.max(...series.map(s => s.count), 1)
  const pts = series.map((s, i) => [
    pad + (i / (series.length - 1)) * (w - pad * 2),
    pad + (1 - s.count / max) * (h - pad * 2),
  ])
  const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${h - pad} L${pts[0][0].toFixed(1)},${h - pad} Z`
  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" style={{ height: h }}>
        <defs>
          <linearGradient id="dm-area-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.35" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#dm-area-grad)" stroke="none" />
        <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.5" fill={color} />)}
      </svg>
      <div className="flex justify-between text-[9px] text-gray-600 mt-1 px-1">
        {series.map(s => <span key={s.key}>{s.label}</span>)}
      </div>
    </div>
  )
}

function PanelHeader({ Icon, title }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <Icon size={13} className="text-accent-blue" />
      <span className="text-[10px] font-semibold uppercase tracking-widest text-gray-500">{title}</span>
    </div>
  )
}

// ── Ad-hoc query result visualizations (Ask box tiles) ───────────────────────

function KPIRow({ row, columns }) {
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0,1fr))` }}>
      {columns.map(c => (
        <div key={c} className="rounded-lg border border-surface-600 bg-surface-700/40 p-3 text-center min-w-0">
          <div className="text-[10px] text-gray-500 uppercase tracking-wide mb-1 truncate">{c.replace(/_/g, ' ')}</div>
          <div className="text-xl font-bold text-accent-blue truncate">{String(row[c])}</div>
        </div>
      ))}
    </div>
  )
}

function BarList({ columns, rows }) {
  const [labelCol, numCol] = columns
  const max = Math.max(...rows.map(r => Number(r[numCol]) || 0), 1)
  return (
    <div className="space-y-1.5">
      {rows.slice(0, 10).map((r, i) => (
        <div key={i} className="grid grid-cols-[7rem_1fr_4rem] gap-2 items-center">
          <span className="text-[11px] text-gray-300 truncate text-right" title={String(r[labelCol])}>{String(r[labelCol])}</span>
          <div className="h-2.5 bg-surface-700 rounded-full overflow-hidden">
            <div className="h-full bg-accent-blue/70 rounded-full" style={{ width: `${(Number(r[numCol]) / max) * 100}%` }} />
          </div>
          <span className="text-[11px] text-gray-400 font-semibold text-right truncate" title={String(r[numCol])}>{r[numCol]}</span>
        </div>
      ))}
    </div>
  )
}

function ResultTable({ columns, rows }) {
  return (
    <div className="overflow-x-auto max-h-64">
      <table className="w-full text-[11px]">
        <thead>
          <tr className="text-gray-500 border-b border-surface-600">
            {columns.map(c => <th key={c} className="text-left font-medium px-2 py-1.5 truncate max-w-[10rem]">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 50).map((r, i) => (
            <tr key={i} className="border-b border-surface-700/60">
              {columns.map(c => <td key={c} className="px-2 py-1 text-gray-300 truncate max-w-[10rem]">{String(r[c] ?? '')}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Tile({ tile, onRemove }) {
  return (
    <div className="panel p-4 relative">
      <button onClick={() => onRemove(tile.id)} className="absolute top-3 right-3 text-gray-600 hover:text-accent-red transition-colors">
        <X size={13} />
      </button>
      <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Question</div>
      <div className="text-xs text-gray-300 mb-3 pr-6">{tile.question}</div>
      {tile.error ? (
        <div className="flex items-start gap-2 text-[11px] text-accent-orange leading-relaxed">
          <AlertCircle size={13} className="shrink-0 mt-0.5" /> {tile.error}
        </div>
      ) : (
        <>
          <div className="text-sm font-semibold text-white mb-3 pr-6">{tile.headline}</div>
          {tile.viz === 'kpi'   && <KPIRow row={tile.rows[0]} columns={tile.columns} />}
          {tile.viz === 'bars'  && <BarList columns={tile.columns} rows={tile.rows} />}
          {tile.viz === 'table' && <ResultTable columns={tile.columns} rows={tile.rows} />}
          {tile.viz === 'empty' && <div className="text-[11px] text-gray-500">No matching records.</div>}
        </>
      )}
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function DataModel() {
  const navigate = useNavigate()
  const [targetDB, setTargetDB] = useState(getTargetDB)
  const [question, setQuestion] = useState('')
  const [loading, setLoading] = useState(false)
  const [tiles, setTiles] = useState(() => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') } catch { return [] }
  })

  useEffect(() => {
    const refresh = () => setTargetDB(getTargetDB())
    window.addEventListener('target-db-updated', refresh)
    return () => window.removeEventListener('target-db-updated', refresh)
  }, [])

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(tiles)) } catch {}
  }, [tiles])

  const customers = targetDB.customers || []
  const orders    = targetDB.orders    || []
  const products  = targetDB.products  || []
  const hasAnyData = customers.length > 0 || orders.length > 0 || products.length > 0

  const tablesForQuery = useMemo(() => {
    const t = {}
    if (customers.length) t.target_customers = customers
    if (orders.length)    t.target_orders    = orders
    if (products.length)  t.target_products  = products
    return t
  }, [customers, orders, products])

  const totalOrderValue = useMemo(
    () => orders.reduce((s, o) => s + parsePriceLoose(o.price) * (Number(o.qty) || 0), 0),
    [orders]
  )

  const tableShareData = useMemo(() => ([
    { label: 'Customers', value: customers.length, color: DONUT_COLORS[0] },
    { label: 'Orders',    value: orders.length,    color: DONUT_COLORS[1] },
    { label: 'Products',  value: products.length,  color: DONUT_COLORS[2] },
  ].filter(d => d.value > 0)), [customers, orders, products])

  // Pick whichever grouping is actually available — orders.region first, then
  // customers.country, then products.category — so partial TargetDB still charts.
  const groupedBarData = useMemo(() => {
    if (orders.length)    return { title: 'Orders by Region',      data: groupCount(orders, 'region') }
    if (customers.length) return { title: 'Customers by Country',  data: groupCount(customers, 'country') }
    if (products.length)  return { title: 'Products by Category',  data: groupCount(products, 'category') }
    return null
  }, [customers, orders, products])

  const trendData = useMemo(() => {
    if (orders.length)    return { title: 'Orders by Month',         series: buildMonthlySeries(orders, 'order_date') }
    if (customers.length) return { title: 'New Customers by Month',  series: buildMonthlySeries(customers, 'join_date') }
    return null
  }, [customers, orders])

  const ask = async (text) => {
    const q = (text != null ? text : question).trim()
    if (!q || loading) return
    setLoading(true)

    const tileBase = { id: Date.now() + '-' + Math.random().toString(36).slice(2), question: q }

    let fullText
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: q }] }),
      })
      if (!res.ok) throw new Error('backend error')

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      fullText = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop()
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          try {
            const data = JSON.parse(line.slice(6))
            if (data.type === 'chunk') fullText += data.content
            if (data.type === 'error') throw new Error(data.message)
          } catch {}
        }
      }
    } catch {
      setTiles(prev => [{ ...tileBase, error: 'Backend not reachable. Make sure the Python backend is running (.venv\\Scripts\\python api/server.py).' }, ...prev])
      setLoading(false)
      setQuestion('')
      return
    }

    const sql = extractSQL(fullText)
    if (!sql || !isSafeSelect(sql)) {
      setTiles(prev => [{ ...tileBase, error: "Couldn't turn that into a safe query — try rephrasing." }, ...prev])
      setLoading(false)
      setQuestion('')
      return
    }

    try {
      const { columns, rows } = runQuery(sql, tablesForQuery)
      const viz = classifyResult(columns, rows)
      const headline = buildHeadline(columns, rows)
      setTiles(prev => [{ ...tileBase, columns, rows, viz, headline }, ...prev])
    } catch {
      setTiles(prev => [{ ...tileBase, error: "Couldn't answer that with the current TargetDB data — try rephrasing or publish more tables." }, ...prev])
    } finally {
      setLoading(false)
      setQuestion('')
    }
  }

  const removeTile = id => setTiles(prev => prev.filter(t => t.id !== id))
  const clearAll = () => setTiles([])

  return (
    <div className="flex flex-col gap-4 h-full overflow-y-auto">

      {/* Header bar */}
      <div className="rounded-xl border border-surface-600 bg-surface-800 px-4 py-3 flex items-center gap-4">
        <Network size={15} className="text-accent-blue shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="text-xs font-semibold text-white">Data Model — TargetDB Relationships & Business Q&A</div>
          <div className="text-[11px] text-gray-500 mt-0.5">
            How customers, orders, and products connect — ask a business question and see the answer right here.
          </div>
        </div>
      </div>

      {!hasAnyData ? (
        <div className="panel p-8 flex flex-col items-center text-center gap-3">
          <Info size={20} className="text-gray-500" />
          <div className="text-sm font-semibold text-white">No data in TargetDB yet</div>
          <div className="text-[11px] text-gray-500 max-w-md">
            Publish at least one cleaned table from the Transformation Workbench before asking business questions here.
          </div>
          <button onClick={() => navigate('/transform')} className="btn-primary mt-1">
            <ArrowRight size={12} /> Open Transformation Workbench
          </button>
        </div>
      ) : (
        <>
          {/* KPI row */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatTile Icon={Users}        tone="blue"   label="Customers"          value={customers.length} />
            <StatTile Icon={ShoppingCart} tone="green"  label="Orders"             value={orders.length} />
            <StatTile Icon={Package}      tone="orange" label="Products"          value={products.length} />
            <StatTile Icon={DollarSign}   tone="purple" label="Total Order Value"  value={fmtMoney(totalOrderValue)} />
          </div>

          {/* Relationship caption */}
          <div className="flex items-center justify-center flex-wrap gap-2 text-[10px] text-gray-500">
            <span className="flex items-center gap-1"><KeyRound size={9} className="text-accent-orange" /> customers.id</span>
            <ArrowRight size={10} />
            <span>orders.customer_id</span>
            <span className="text-gray-700">·</span>
            <span>orders.product</span>
            <ArrowRight size={10} />
            <span>products.name <span className="text-gray-700">(text match, not a real FK)</span></span>
          </div>

          {/* Donut + grouped bar row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="panel p-4">
              <PanelHeader Icon={PieChart} title="Records by Table" />
              <TableShareDonut data={tableShareData} />
            </div>
            {groupedBarData && (
              <div className="panel p-4">
                <PanelHeader Icon={BarChart3} title={groupedBarData.title} />
                <GroupedBars data={groupedBarData.data} />
              </div>
            )}
          </div>

          {/* Trend row */}
          {trendData && (
            <div className="panel p-4">
              <PanelHeader Icon={CalendarDays} title={trendData.title} />
              <AreaChart series={trendData.series} />
            </div>
          )}

          {/* Ask box */}
          <div className="rounded-xl border border-accent-purple/25 bg-accent-purple/[0.04] p-4">
            <div className="flex items-center gap-2 mb-2.5">
              <Sparkles size={13} className="text-accent-purple" />
              <span className="text-xs font-semibold text-white">Ask a business question</span>
            </div>
            <form onSubmit={e => { e.preventDefault(); ask() }} className="flex items-center gap-2 mb-2.5">
              <input
                value={question}
                onChange={e => setQuestion(e.target.value)}
                placeholder='e.g. "Which country has the most Laptop orders?"'
                disabled={loading}
                className="flex-1 bg-surface-700 border border-surface-600 rounded-lg text-[11px] text-gray-200 px-3 py-2 outline-none focus:border-accent-purple/50 placeholder:text-gray-600 disabled:opacity-50"
              />
              <button type="submit" disabled={loading || !question.trim()} className="btn-primary px-3 py-2 text-[11px] flex items-center gap-1 shrink-0 disabled:opacity-40">
                {loading ? <Loader2 size={11} className="animate-spin" /> : <Send size={11} />} Ask
              </button>
            </form>
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLE_QUESTIONS.map(eq => (
                <button key={eq} type="button" onClick={() => ask(eq)} disabled={loading}
                  className="text-[10px] text-gray-400 bg-surface-700/60 hover:bg-surface-700 border border-surface-600 rounded-full px-2.5 py-1 disabled:opacity-40">
                  {eq}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Tile dashboard — stays visible even if TargetDB is later cleared, since these are pinned past answers */}
      {tiles.length > 0 && (
        <>
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-gray-500">Dashboard</span>
            <button onClick={clearAll} className="flex items-center gap-1 text-[11px] text-gray-500 hover:text-accent-red transition-colors">
              <Trash2 size={11} /> Clear dashboard
            </button>
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {tiles.map(tile => <Tile key={tile.id} tile={tile} onRemove={removeTile} />)}
          </div>
        </>
      )}
    </div>
  )
}
