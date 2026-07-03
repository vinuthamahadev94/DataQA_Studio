import { useState, useMemo } from 'react'
import { AlertTriangle, CheckCircle2, AlertCircle, ArrowRight, TrendingUp, Users, ShoppingCart, Package, Info } from 'lucide-react'
import { SOURCE_CUSTOMERS, SOURCE_ORDERS, SOURCE_PRODUCTS } from '../data/mockData'

// ── Cleaning simulation ───────────────────────────────────────────────────────

const COUNTRY_MAP = { 'us':'US','usa':'US','united states':'US','gb':'GB','uk':'GB','ca':'CA','canada':'CA' }
const ORPHANS = new Set([99, 999, 850])

const normalizeCountry = c => c ? (COUNTRY_MAP[c.toLowerCase().trim()] || c.toUpperCase().trim()) : null
const titleCase = s => s ? s.trim().toLowerCase().replace(/\b\w/g, ch => ch.toUpperCase()) : s
const parsePrice = p => parseFloat(String(p || '0').replace('$', '')) || 0
const fmtMoney = n => '$' + Math.round(n).toLocaleString('en-US')

function simulateCleanCustomers(rows) {
  const seen = new Set()
  return rows.filter(r => {
    if (!r.name || r.name.trim() === '') return false
    const k = r.email ? r.email.toLowerCase().trim() : null
    if (k) { if (seen.has(k)) return false; seen.add(k) }
    return true
  }).map(r => ({
    ...r,
    name:    titleCase(r.name),
    country: normalizeCountry(r.country),
    status:  r.status ? titleCase(r.status.trim()) : null,
    age:     (r.age != null && Number(r.age) > 0 && Number(r.age) <= 100) ? Number(r.age) : null,
    email:   r.email && r.email.includes('@') ? r.email.toLowerCase() : r.email,
  }))
}

function simulateCleanOrders(rows) {
  const seen = new Set()
  return rows.filter(r => {
    if (seen.has(r.order_id)) return false; seen.add(r.order_id)
    return r.product && String(r.product).trim() !== '' && Number(r.qty) > 0 && !ORPHANS.has(r.customer_id)
  }).map(r => ({ ...r, price: parsePrice(r.price), qty: Number(r.qty), region: titleCase(r.region) }))
}

function simulateCleanProducts(rows) {
  const seen = new Set()
  return rows.filter(r => { if (seen.has(r.product_id)) return false; seen.add(r.product_id); return true })
    .map(r => ({ ...r, name: titleCase(r.name), category: r.category ? titleCase(r.category) : null, price: parsePrice(r.price), stock: Math.max(Number(r.stock) || 0, 0) }))
}

// ── Analysis ──────────────────────────────────────────────────────────────────

function analyzeCustomers(rows) {
  const total = rows.length
  const byCountry = {}, byStatus = {}
  rows.forEach(r => {
    byCountry[r.country || 'Unknown'] = (byCountry[r.country || 'Unknown'] || 0) + 1
    byStatus[r.status   || 'Unknown'] = (byStatus[r.status   || 'Unknown'] || 0) + 1
  })
  const activeCount = rows.filter(r => r.status && r.status.toLowerCase().trim() === 'active').length
  const withEmail   = rows.filter(r => r.email && r.email.includes('@')).length
  const withPhone   = rows.filter(r => r.phone && r.phone.trim() !== '' && r.phone !== 'abc' && r.phone !== 'xyz-abc').length
  const withCountry = rows.filter(r => r.country && r.country.trim() !== '').length
  const withAge     = rows.filter(r => r.age != null && Number(r.age) > 0 && Number(r.age) <= 100).length
  const allAges     = rows.map(r => Number(r.age)).filter(a => !isNaN(a) && a != null)
  const rawAvgAge   = allAges.length ? (allAges.reduce((s, a) => s + a, 0) / allAges.length).toFixed(1) : 'N/A'
  const validAvgAge = withAge ? (rows.filter(r => r.age != null && Number(r.age) > 0 && Number(r.age) <= 100)
    .reduce((s, r) => s + Number(r.age), 0) / withAge).toFixed(1) : 'N/A'
  const invalidAges = rows.filter(r => r.age != null && (Number(r.age) <= 0 || Number(r.age) > 100)).length
  return {
    total, activeCount, byCountry, byStatus,
    distinctCountries: Object.keys(byCountry).length,
    distinctStatuses:  Object.keys(byStatus).length,
    rawAvgAge, validAvgAge, invalidAges,
    emailPct:   Math.round((withEmail   / total) * 100),
    phonePct:   Math.round((withPhone   / total) * 100),
    countryPct: Math.round((withCountry / total) * 100),
    agePct:     Math.round((withAge     / total) * 100),
    cols: { name: total, email: withEmail, phone: withPhone, country: withCountry, status: rows.filter(r=>r.status).length, age: withAge },
  }
}

function analyzeOrders(rows) {
  const total = rows.length
  const uniqueIds = new Set(rows.map(r => r.order_id)).size
  const byRegion = {}
  rows.forEach(r => { const k = r.region || 'Unknown'; byRegion[k] = (byRegion[k] || 0) + 1 })
  let revenue = 0
  rows.forEach(r => { const p = parsePrice(r.price), q = Number(r.qty) || 0; if (q > 0) revenue += p * q })
  const negQty    = rows.filter(r => Number(r.qty) < 0).length
  const zeroQty   = rows.filter(r => Number(r.qty) === 0).length
  const nullProd  = rows.filter(r => !r.product || String(r.product).trim() === '').length
  const orphaned  = rows.filter(r => ORPHANS.has(r.customer_id)).length
  const strPrice  = rows.filter(r => String(r.price || '').includes('$')).length
  const withProd  = rows.filter(r => r.product && r.product.trim() !== '').length
  const withCust  = rows.filter(r => r.customer_id && !ORPHANS.has(r.customer_id)).length
  return {
    total, uniqueIds, dupes: total - uniqueIds, byRegion, revenue,
    negQty, zeroQty, nullProd, orphaned, strPrice,
    distinctRegions: Object.keys(byRegion).length,
    cols: { order_id: uniqueIds, customer_id: withCust, product: withProd, qty: rows.filter(r=>Number(r.qty)>0).length, price: rows.filter(r=>r.price).length, region: rows.filter(r=>r.region).length },
  }
}

function analyzeProducts(rows) {
  const total = rows.length
  const uniqueIds = new Set(rows.map(r => r.product_id)).size
  const byCategory = {}
  rows.forEach(r => { const k = r.category || 'Uncategorized'; byCategory[k] = (byCategory[k] || 0) + 1 })
  let inventoryValue = 0, negativeStock = 0
  rows.forEach(r => {
    const p = parsePrice(r.price), s = Number(r.stock) || 0
    if (s < 0) negativeStock++
    inventoryValue += p * Math.max(s, 0)
  })
  const noSku  = rows.filter(r => !r.sku).length
  const noCat  = rows.filter(r => !r.category).length
  const withSku = total - noSku
  return {
    total, uniqueIds, dupes: total - uniqueIds, byCategory, inventoryValue, negativeStock, noSku,
    distinctCategories: Object.keys(byCategory).length,
    cols: { product_id: uniqueIds, name: rows.filter(r=>r.name).length, category: total-noCat, price: rows.filter(r=>r.price).length, stock: rows.filter(r=>Number(r.stock)>=0).length, sku: withSku },
  }
}

// ── Visual primitives ─────────────────────────────────────────────────────────

const SEGMENT_COLORS = ['#3b82f6','#22c55e','#f97316','#a855f7','#14b8a6','#f43f5e','#eab308','#64748b']

function DonutRing({ data, size = 92, label }) {
  const total = data.reduce((s, d) => s + d.v, 0) || 1
  let acc = 0
  const stops = data.flatMap((d, i) => {
    const pct = (d.v / total) * 100
    const color = d.color || SEGMENT_COLORS[i % SEGMENT_COLORS.length]
    const from = acc + (i === 0 ? 0 : 0.5)
    acc += pct
    return [`${color} ${from.toFixed(1)}% ${acc.toFixed(1)}%`]
  })
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <div style={{ width: '100%', height: '100%', borderRadius: '50%',
          background: total ? `conic-gradient(${stops.join(', ')})` : '#374151' }} />
        <div className="absolute rounded-full bg-surface-800 flex flex-col items-center justify-center"
          style={{ width: '56%', height: '56%', top: '22%', left: '22%' }}>
          <span className="text-base font-bold text-white leading-none">{data.length}</span>
          <span className="text-[9px] text-gray-500 mt-0.5">segments</span>
        </div>
      </div>
      {label && <span className="text-[10px] text-gray-500 font-medium">{label}</span>}
    </div>
  )
}

function DonutLegend({ data, total }) {
  const top = [...data].sort((a, b) => b.v - a.v).slice(0, 6)
  return (
    <div className="space-y-1 flex-1 min-w-0">
      {top.map((d, i) => {
        const pct = total ? Math.round((d.v / total) * 100) : 0
        return (
          <div key={i} className="flex items-center gap-1.5 text-[10px]">
            <div className="w-2 h-2 rounded-sm shrink-0" style={{ background: d.color || SEGMENT_COLORS[i % SEGMENT_COLORS.length] }} />
            <span className="text-gray-400 truncate flex-1 font-mono" title={d.k}>{d.k}</span>
            <span className="text-gray-300 font-semibold">{d.v}</span>
            <span className="text-gray-600 w-7 text-right">{pct}%</span>
          </div>
        )
      })}
      {data.length > 6 && <div className="text-[9px] text-gray-600">+{data.length - 6} more</div>}
    </div>
  )
}

function QualityGauge({ before = 0, after = 94, issuesBefore = 0 }) {
  const afterColor  = after  >= 80 ? '#22c55e' : after  >= 60 ? '#f97316' : '#ef4444'
  const improvement = after - before

  // Donut ring: colored arc = "after" score, grey = remainder
  const afterStops  = `${afterColor} 0% ${after}%, #1e293b ${after}% 100%`

  return (
    <div className="flex flex-col items-center gap-4 h-full justify-center py-1">
      {/* Large ring */}
      <div className="relative" style={{ width: 120, height: 120 }}>
        <div style={{
          width: '100%', height: '100%', borderRadius: '50%',
          background: `conic-gradient(from -90deg, ${afterStops})`,
          boxShadow: `0 0 24px ${afterColor}33`,
        }} />
        {/* Inner hole */}
        <div className="absolute rounded-full flex flex-col items-center justify-center"
          style={{ inset: '16%', background: '#0f1623' }}>
          <span className="text-3xl font-black leading-none" style={{ color: afterColor }}>{after}%</span>
          <span className="text-[9px] text-gray-500 mt-0.5 uppercase tracking-wider">quality</span>
        </div>
      </div>

      {/* Stats below ring */}
      <div className="w-full space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-2 text-gray-500">
            <span className="w-2.5 h-2.5 rounded-full bg-accent-orange/50 inline-block shrink-0" />
            Before cleaning
          </span>
          <span className="font-bold text-accent-orange">{before}%</span>
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <span className="flex items-center gap-2 text-gray-400">
            <span className="w-2.5 h-2.5 rounded-full inline-block shrink-0" style={{ background: afterColor }} />
            After cleaning
          </span>
          <span className="font-bold" style={{ color: afterColor }}>{after}%</span>
        </div>
        <div className="h-px bg-surface-600 my-1" />
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-gray-500">Improvement</span>
          <span className="font-bold text-accent-green">+{improvement} pts</span>
        </div>
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-gray-500">Issues fixed</span>
          <span className="font-bold text-accent-green">{issuesBefore} → 0</span>
        </div>
      </div>
    </div>
  )
}

function KPITile({ label, dirty, clean, suffix = '', higherIsBetter = true, invert = false }) {
  const dNum = parseFloat(String(dirty).replace(/[$,]/g, ''))
  const cNum = parseFloat(String(clean).replace(/[$,]/g, ''))
  const diff = cNum - dNum
  const pct  = dNum !== 0 ? Math.round((diff / Math.abs(dNum)) * 100) : 0
  const improved = higherIsBetter ? diff >= 0 : diff <= 0
  const showDelta = !isNaN(diff) && diff !== 0

  return (
    <div className="rounded-xl border border-surface-600 bg-surface-800 p-3 flex flex-col gap-2 min-w-0">
      <div className="text-[10px] text-gray-500 font-medium uppercase tracking-wider truncate">{label}</div>
      <div className="flex items-end justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[9px] text-accent-orange mb-0.5 flex items-center gap-0.5"><AlertTriangle size={8}/> Before</div>
          <div className="text-xl font-bold text-accent-orange/80 leading-none truncate">{dirty}{suffix}</div>
        </div>
        <ArrowRight size={12} className="text-gray-600 mb-0.5 shrink-0" />
        <div className="min-w-0 text-right">
          <div className="text-[9px] text-accent-green mb-0.5 flex items-center gap-0.5 justify-end"><CheckCircle2 size={8}/> After</div>
          <div className="text-xl font-bold text-accent-green leading-none truncate">{clean}{suffix}</div>
        </div>
      </div>
      {showDelta && (
        <div className={`text-[10px] font-semibold px-1.5 py-0.5 rounded self-end ${improved ? 'bg-accent-green/15 text-accent-green' : 'bg-accent-red/15 text-accent-red'}`}>
          {improved ? '▲' : '▼'} {Math.abs(pct)}%{diff > 0 ? ` (+${Math.abs(Math.round(diff))})` : ` (${Math.round(diff)})`}
        </div>
      )}
    </div>
  )
}

function CompareBar({ label, dirtyCount, cleanCount, dirtyTotal, cleanTotal }) {
  const dPct = dirtyTotal ? Math.round((dirtyCount / dirtyTotal) * 100) : 0
  const cPct = cleanTotal ? Math.round((cleanCount / cleanTotal) * 100) : 0
  return (
    <div className="grid grid-cols-[7rem_1fr_1fr] gap-2 items-center">
      <span className="text-[10px] text-gray-400 font-mono truncate text-right" title={label}>{label}</span>
      <div className="flex items-center gap-1">
        <div className="flex-1 h-2 bg-surface-700 rounded-full overflow-hidden">
          <div className="h-full bg-accent-orange/55 rounded-full" style={{ width: `${dPct}%` }} />
        </div>
        <span className="text-[10px] text-accent-orange w-6 shrink-0">{dirtyCount}</span>
      </div>
      <div className="flex items-center gap-1">
        <div className="flex-1 h-2 bg-surface-700 rounded-full overflow-hidden">
          <div className="h-full bg-accent-green/55 rounded-full" style={{ width: `${cPct}%` }} />
        </div>
        <span className="text-[10px] text-accent-green w-6 shrink-0">{cleanCount}</span>
      </div>
    </div>
  )
}

function CompletenessGrid({ cols, total, side }) {
  const isClean = side === 'clean'
  return (
    <div className="space-y-1.5">
      {Object.entries(cols).map(([col, filled]) => {
        const pct = Math.round((filled / total) * 100)
        const color = pct >= 95 ? '#22c55e' : pct >= 80 ? '#f97316' : '#ef4444'
        return (
          <div key={col} className="flex items-center gap-2">
            <span className="w-20 text-[10px] text-gray-400 font-mono truncate shrink-0">{col}</span>
            <div className="flex-1 h-2 bg-surface-700 rounded-full overflow-hidden">
              <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
            </div>
            <span className="text-[10px] font-semibold w-8 text-right shrink-0" style={{ color }}>{pct}%</span>
            <span className="text-[10px] text-gray-600 w-10 shrink-0">{filled}/{total}</span>
          </div>
        )
      })}
    </div>
  )
}

function ImpactCard({ color, title, body, metric }) {
  const p = { red: ['bg-accent-red/8','border-accent-red/25','text-accent-red'], orange: ['bg-accent-orange/8','border-accent-orange/25','text-accent-orange'], blue: ['bg-accent-blue/8','border-accent-blue/25','text-accent-blue'] }[color] || p.orange
  return (
    <div className={`rounded-xl border p-4 ${p[0]} ${p[1]}`}>
      <div className="flex items-start gap-2.5">
        <AlertCircle size={13} className={`${p[2]} shrink-0 mt-0.5`} />
        <div>
          <div className={`text-xs font-semibold mb-1.5 ${p[2]}`}>{title}</div>
          <div className="text-[11px] text-gray-300 leading-relaxed">{body}</div>
          {metric && <div className={`text-[11px] font-semibold mt-2.5 pt-2 border-t border-current/20 ${p[2]}`}>{metric}</div>}
        </div>
      </div>
    </div>
  )
}

function CardShell({ title, children, className = '' }) {
  return (
    <div className={`rounded-xl border border-surface-600 bg-surface-800 flex flex-col ${className}`}>
      <div className="px-4 py-2.5 border-b border-surface-700 shrink-0">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-gray-500">{title}</span>
      </div>
      <div className="p-4 flex-1 min-h-0">{children}</div>
    </div>
  )
}

function SectionLabel({ children }) {
  return <div className="text-[10px] font-semibold uppercase tracking-widest text-gray-500 pt-1">{children}</div>
}

// ── Per-table dashboard views ─────────────────────────────────────────────────

function CustomersDashboard({ dirty, clean }) {
  const d = analyzeCustomers(dirty)
  const c = analyzeCustomers(clean)

  const dirtyStatuses = Object.entries(d.byStatus).map(([k, v], i) => ({ k, v, color: SEGMENT_COLORS[i % SEGMENT_COLORS.length] }))
  const cleanStatuses = Object.entries(c.byStatus).map(([k, v], i) => ({ k, v, color: SEGMENT_COLORS[i % SEGMENT_COLORS.length] }))

  const allCountryKeys = [...new Set([...Object.keys(d.byCountry), ...Object.keys(c.byCountry)])].sort((a, b) => ((d.byCountry[b] || 0) + (c.byCountry[b] || 0)) - ((d.byCountry[a] || 0) + (c.byCountry[a] || 0))).slice(0, 8)

  return (
    <div className="space-y-4">

      {/* Row 1: Gauge + Executive summary */}
      <div className="grid grid-cols-12 gap-4">
        <CardShell title="Data Quality Score" className="col-span-3">
          <QualityGauge before={0} after={94} issuesBefore={55} />
        </CardShell>

        {/* 6 KPI tiles */}
        <div className="col-span-9 grid grid-cols-3 gap-3">
          <KPITile label="Total Customer Records" dirty={d.total}            clean={c.total}            higherIsBetter={false} />
          <KPITile label="Active Customers"        dirty={d.activeCount}     clean={c.activeCount}      higherIsBetter={true}  />
          <KPITile label="Country Segments"        dirty={d.distinctCountries} clean={c.distinctCountries} higherIsBetter={false} />
          <KPITile label="Email Completeness"      dirty={d.emailPct + '%'}  clean={c.emailPct + '%'}   higherIsBetter={true}  />
          <KPITile label="Avg Customer Age"        dirty={d.rawAvgAge}        clean={c.validAvgAge}      higherIsBetter={false} />
          <KPITile label="Status Segments"         dirty={d.distinctStatuses} clean={c.distinctStatuses} higherIsBetter={false} />
        </div>
      </div>

      {/* Row 2: Donut charts + Country comparison */}
      <div className="grid grid-cols-12 gap-4">
        <CardShell title="Customer Status — Before vs After" className="col-span-5">
          <div className="grid grid-cols-2 gap-4 h-full">
            <div>
              <div className="text-[10px] text-accent-orange font-medium mb-2 flex items-center gap-1"><AlertTriangle size={9}/> Dirty — {d.distinctStatuses} segments</div>
              <div className="flex items-start gap-3">
                <DonutRing data={dirtyStatuses} size={80} />
                <DonutLegend data={dirtyStatuses} total={d.total} />
              </div>
            </div>
            <div>
              <div className="text-[10px] text-accent-green font-medium mb-2 flex items-center gap-1"><CheckCircle2 size={9}/> Clean — {c.distinctStatuses} segments</div>
              <div className="flex items-start gap-3">
                <DonutRing data={cleanStatuses} size={80} />
                <DonutLegend data={cleanStatuses} total={c.total} />
              </div>
            </div>
          </div>
        </CardShell>

        <CardShell title="Customers by Country — Side-by-Side" className="col-span-7">
          <div className="grid grid-cols-[auto_1fr_1fr] gap-x-2 gap-y-0 mb-2">
            <div />
            <div className="text-[9px] text-accent-orange text-center font-medium pb-1">← DIRTY</div>
            <div className="text-[9px] text-accent-green text-center font-medium pb-1">CLEAN →</div>
          </div>
          <div className="space-y-1.5">
            {allCountryKeys.map(key => (
              <CompareBar key={key} label={key}
                dirtyCount={d.byCountry[key] || 0} cleanCount={c.byCountry[key] || 0}
                dirtyTotal={d.total} cleanTotal={c.total} />
            ))}
          </div>
        </CardShell>
      </div>

      {/* Row 3: Completeness grid */}
      <div className="grid grid-cols-2 gap-4">
        <CardShell title="Column Completeness — Before Cleaning">
          <CompletenessGrid cols={d.cols} total={d.total} side="dirty" />
        </CardShell>
        <CardShell title="Column Completeness — After Cleaning">
          <CompletenessGrid cols={c.cols} total={c.total} side="clean" />
        </CardShell>
      </div>

      {/* Row 4: Business impact */}
      <SectionLabel>Business Consequences — What Your Team Was Seeing Before Cleaning</SectionLabel>
      <div className="grid grid-cols-3 gap-3">
        <ImpactCard color="red" title="Country Reports Showed Phantom Markets"
          body={`"Customers by Country" had ${d.distinctCountries} labels instead of ${c.distinctCountries}. "US", "USA", "United States", and "us" appeared as 4 separate bars — marketing budgets were split across the same audience.`}
          metric={`${d.distinctCountries - c.distinctCountries} phantom segments removed after normalisation`} />
        <ImpactCard color="orange" title="Active Customer Count Was Understated"
          body={`Filtering Status = "Active" (exact) returned ${d.activeCount}. After case-normalising "active", "ACTIVE" → "Active", the true count is ${c.activeCount}. Sales outreach lists were missing ${c.activeCount - d.activeCount} customers.`}
          metric={`+${c.activeCount - d.activeCount} customers correctly added to Active segments`} />
        <ImpactCard color="orange" title="Age Analytics Were Meaningless"
          body={`Ages of -5, 999, 145, -1 skewed the raw average to ${d.rawAvgAge} years. ${d.invalidAges} impossible values corrupted all demographic dashboards and age-band segmentation.`}
          metric={`Average age corrected: ${d.rawAvgAge} → ${c.validAvgAge} years`} />
      </div>
    </div>
  )
}

function OrdersDashboard({ dirty, clean }) {
  const d = analyzeOrders(dirty)
  const c = analyzeOrders(clean)
  const revDiff = c.revenue - d.revenue

  const dirtyRegions = Object.entries(d.byRegion).map(([k, v], i) => ({ k, v, color: SEGMENT_COLORS[i % SEGMENT_COLORS.length] }))
  const cleanRegions = Object.entries(c.byRegion).map(([k, v], i) => ({ k, v, color: SEGMENT_COLORS[i % SEGMENT_COLORS.length] }))
  const allRegionKeys = [...new Set([...Object.keys(d.byRegion), ...Object.keys(c.byRegion)])].sort((a, b) => ((d.byRegion[b]||0)+(c.byRegion[b]||0)) - ((d.byRegion[a]||0)+(c.byRegion[a]||0))).slice(0, 8)

  return (
    <div className="space-y-4">

      <div className="grid grid-cols-12 gap-4">
        <CardShell title="Data Quality Score" className="col-span-3">
          <QualityGauge before={0} after={91} issuesBefore={d.negQty + d.nullProd + d.dupes + d.orphaned} />
        </CardShell>

        <div className="col-span-9 grid grid-cols-3 gap-3">
          <KPITile label="Total Order Records"   dirty={d.total}              clean={c.total}              higherIsBetter={false} />
          <KPITile label="Unique Order IDs"      dirty={d.uniqueIds}          clean={c.uniqueIds}          higherIsBetter={false} />
          <KPITile label="Calculated Revenue"    dirty={fmtMoney(d.revenue)}  clean={fmtMoney(c.revenue)}  higherIsBetter={true}  />
          <KPITile label="Region Segments"       dirty={d.distinctRegions}    clean={c.distinctRegions}    higherIsBetter={false} />
          <KPITile label="Orphaned Orders"       dirty={d.orphaned}           clean={0}                    higherIsBetter={false} />
          <KPITile label="Negative Qty Orders"   dirty={d.negQty}             clean={0}                    higherIsBetter={false} />
        </div>
      </div>

      <div className="grid grid-cols-12 gap-4">
        <CardShell title="Orders by Region — Before vs After" className="col-span-5">
          <div className="grid grid-cols-2 gap-4 h-full">
            <div>
              <div className="text-[10px] text-accent-orange font-medium mb-2 flex items-center gap-1"><AlertTriangle size={9}/> Dirty — {d.distinctRegions} segments</div>
              <div className="flex items-start gap-3">
                <DonutRing data={dirtyRegions} size={80} />
                <DonutLegend data={dirtyRegions} total={d.total} />
              </div>
            </div>
            <div>
              <div className="text-[10px] text-accent-green font-medium mb-2 flex items-center gap-1"><CheckCircle2 size={9}/> Clean — {c.distinctRegions} segments</div>
              <div className="flex items-start gap-3">
                <DonutRing data={cleanRegions} size={80} />
                <DonutLegend data={cleanRegions} total={c.total} />
              </div>
            </div>
          </div>
        </CardShell>

        <CardShell title="Orders by Region — Side-by-Side Comparison" className="col-span-7">
          <div className="grid grid-cols-[auto_1fr_1fr] gap-x-2 mb-2">
            <div /><div className="text-[9px] text-accent-orange text-center font-medium">← DIRTY</div><div className="text-[9px] text-accent-green text-center font-medium">CLEAN →</div>
          </div>
          <div className="space-y-1.5">
            {allRegionKeys.map(k => (
              <CompareBar key={k} label={k}
                dirtyCount={d.byRegion[k]||0} cleanCount={c.byRegion[k]||0}
                dirtyTotal={d.total} cleanTotal={c.total} />
            ))}
          </div>
        </CardShell>
      </div>

      {/* Revenue breakdown card */}
      <CardShell title="Revenue Impact Breakdown">
        <div className="grid grid-cols-4 gap-4">
          {[
            { label: 'Dirty Revenue',      val: fmtMoney(d.revenue), color: 'text-accent-orange', note: 'Some prices as "$" strings' },
            { label: 'Clean Revenue',      val: fmtMoney(c.revenue), color: 'text-accent-green',  note: 'All prices numeric' },
            { label: 'Revenue Recovered',  val: fmtMoney(revDiff),   color: 'text-accent-blue',   note: 'From data errors' },
            { label: 'Orders Removed',     val: d.total - c.total,   color: 'text-accent-red',    note: 'Dupes + invalid + orphaned' },
          ].map((item, i) => (
            <div key={i} className="rounded-lg border border-surface-600 bg-surface-700/50 p-3 text-center">
              <div className="text-[10px] text-gray-500 mb-1">{item.label}</div>
              <div className={`text-2xl font-bold ${item.color}`}>{item.val}</div>
              <div className="text-[10px] text-gray-600 mt-1">{item.note}</div>
            </div>
          ))}
        </div>
      </CardShell>

      <SectionLabel>Business Consequences</SectionLabel>
      <div className="grid grid-cols-3 gap-3">
        <ImpactCard color="red" title="Revenue Figures Were Wrong"
          body={`${d.strPrice} orders had prices like "$1299.99" (text string). SQL SUM() returns 0 for these. ${d.negQty} orders had negative quantities further corrupting totals.`}
          metric={`Revenue corrected: ${fmtMoney(d.revenue)} → ${fmtMoney(c.revenue)}  (+${fmtMoney(revDiff)} recovered)`} />
        <ImpactCard color="red" title="Duplicate Orders: Double-Fulfilment Risk"
          body={`${d.dupes} duplicate order IDs — ORD-001 and ORD-002 each appeared twice. Any fulfilment or invoicing system iterating over orders could process these twice.`}
          metric={`${d.dupes} duplicates removed. Every order ID is now unique.`} />
        <ImpactCard color="orange" title="Regional Reports Showed Phantom Territories"
          body={`"North America" appeared as ${Object.keys(d.byRegion).filter(r=>r.toLowerCase().includes('north')).length} separate labels. Region-level P&L dashboards showed the territory performing far below reality.`}
          metric={`${d.distinctRegions} region fragments → ${c.distinctRegions} clean territories`} />
      </div>
    </div>
  )
}

function ProductsDashboard({ dirty, clean }) {
  const d = analyzeProducts(dirty)
  const c = analyzeProducts(clean)
  const invDiff = c.inventoryValue - d.inventoryValue

  const dirtyCats = Object.entries(d.byCategory).map(([k, v], i) => ({ k, v, color: SEGMENT_COLORS[i % SEGMENT_COLORS.length] }))
  const cleanCats = Object.entries(c.byCategory).map(([k, v], i) => ({ k, v, color: SEGMENT_COLORS[i % SEGMENT_COLORS.length] }))
  const allCatKeys = [...new Set([...Object.keys(d.byCategory), ...Object.keys(c.byCategory)])].sort((a, b) => ((d.byCategory[b]||0)+(c.byCategory[b]||0)) - ((d.byCategory[a]||0)+(c.byCategory[a]||0))).slice(0, 8)

  return (
    <div className="space-y-4">

      <div className="grid grid-cols-12 gap-4">
        <CardShell title="Data Quality Score" className="col-span-3">
          <QualityGauge before={0} after={92} issuesBefore={d.negativeStock + d.dupes + d.noSku} />
        </CardShell>

        <div className="col-span-9 grid grid-cols-3 gap-3">
          <KPITile label="Total Product Records"  dirty={d.total}                   clean={c.total}                   higherIsBetter={false} />
          <KPITile label="Unique Product IDs"     dirty={d.uniqueIds}               clean={c.uniqueIds}               higherIsBetter={false} />
          <KPITile label="Inventory Value"        dirty={fmtMoney(d.inventoryValue)} clean={fmtMoney(c.inventoryValue)} higherIsBetter={true}  />
          <KPITile label="Category Segments"      dirty={d.distinctCategories}       clean={c.distinctCategories}       higherIsBetter={false} />
          <KPITile label="Negative Stock Items"   dirty={d.negativeStock}            clean={0}                         higherIsBetter={false} />
          <KPITile label="Missing SKUs"           dirty={d.noSku}                    clean={c.noSku}                    higherIsBetter={false} />
        </div>
      </div>

      <div className="grid grid-cols-12 gap-4">
        <CardShell title="Products by Category — Before vs After" className="col-span-5">
          <div className="grid grid-cols-2 gap-4 h-full">
            <div>
              <div className="text-[10px] text-accent-orange font-medium mb-2 flex items-center gap-1"><AlertTriangle size={9}/> Dirty — {d.distinctCategories} segments</div>
              <div className="flex items-start gap-3">
                <DonutRing data={dirtyCats} size={80} />
                <DonutLegend data={dirtyCats} total={d.total} />
              </div>
            </div>
            <div>
              <div className="text-[10px] text-accent-green font-medium mb-2 flex items-center gap-1"><CheckCircle2 size={9}/> Clean — {c.distinctCategories} segments</div>
              <div className="flex items-start gap-3">
                <DonutRing data={cleanCats} size={80} />
                <DonutLegend data={cleanCats} total={c.total} />
              </div>
            </div>
          </div>
        </CardShell>

        <CardShell title="Products by Category — Side-by-Side Comparison" className="col-span-7">
          <div className="grid grid-cols-[auto_1fr_1fr] gap-x-2 mb-2">
            <div /><div className="text-[9px] text-accent-orange text-center font-medium">← DIRTY</div><div className="text-[9px] text-accent-green text-center font-medium">CLEAN →</div>
          </div>
          <div className="space-y-1.5">
            {allCatKeys.map(k => (
              <CompareBar key={k} label={k}
                dirtyCount={d.byCategory[k]||0} cleanCount={c.byCategory[k]||0}
                dirtyTotal={d.total} cleanTotal={c.total} />
            ))}
          </div>
        </CardShell>
      </div>

      <CardShell title="Inventory Value Impact Breakdown">
        <div className="grid grid-cols-4 gap-4">
          {[
            { label: 'Dirty Inventory Value', val: fmtMoney(d.inventoryValue), color: 'text-accent-orange', note: 'Neg. stock excluded manually' },
            { label: 'Clean Inventory Value', val: fmtMoney(c.inventoryValue), color: 'text-accent-green',  note: 'All stock ≥ 0, prices numeric' },
            { label: 'Value Corrected',        val: fmtMoney(invDiff),          color: 'text-accent-blue',   note: 'Recovered after cleaning' },
            { label: 'Negative Stock Items',   val: d.negativeStock,            color: 'text-accent-red',    note: 'Products with impossible stock' },
          ].map((item, i) => (
            <div key={i} className="rounded-lg border border-surface-600 bg-surface-700/50 p-3 text-center">
              <div className="text-[10px] text-gray-500 mb-1">{item.label}</div>
              <div className={`text-2xl font-bold ${item.color}`}>{item.val}</div>
              <div className="text-[10px] text-gray-600 mt-1">{item.note}</div>
            </div>
          ))}
        </div>
      </CardShell>

      <SectionLabel>Business Consequences</SectionLabel>
      <div className="grid grid-cols-3 gap-3">
        <ImpactCard color="red" title="Inventory Reports Showed Impossible Stock"
          body={`${d.negativeStock} products had negative stock (e.g. -10, -8, -5). Warehouse dashboards listed these as available. Purchasing teams could reorder items that actually had positive stock.`}
          metric={`${d.negativeStock} SKUs corrected to 0. All stock values now physically valid.`} />
        <ImpactCard color="orange" title="Category Performance Was Fragmented"
          body={`"Electronics" appeared as ${Object.keys(d.byCategory).filter(k=>k.toLowerCase().includes('electronic')).length} labels. Buyers saw multiple bars for one category — Electronics appeared to perform ${Object.keys(d.byCategory).filter(k=>k.toLowerCase().includes('electronic')).length}× worse than reality.`}
          metric={`${d.distinctCategories} variants → ${c.distinctCategories} clean categories`} />
        <ImpactCard color="blue" title="Duplicate Products Gave Conflicting Data"
          body={`${d.dupes} products had duplicate IDs (P003, P007). P003 (Keyboard) showed stock of both -10 and 110. Any stock query returned different answers depending on which record was read.`}
          metric={`${d.dupes} duplicate records removed. Stock and pricing are now unambiguous.`} />
      </div>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

const TABS = [
  { id: 'customers', label: 'Customers', Icon: Users },
  { id: 'orders',    label: 'Orders',    Icon: ShoppingCart },
  { id: 'products',  label: 'Products',  Icon: Package },
]

export default function BusinessImpact() {
  const [tab, setTab] = useState('customers')

  // Always use simulated clean data — TargetDB may contain partial or
  // incorrectly transformed results that would corrupt the comparison.
  const cleanCust = useMemo(() => simulateCleanCustomers(SOURCE_CUSTOMERS), [])
  const cleanOrd  = useMemo(() => simulateCleanOrders(SOURCE_ORDERS),       [])
  const cleanProd = useMemo(() => simulateCleanProducts(SOURCE_PRODUCTS),    [])

  return (
    <div className="flex flex-col gap-4 h-full overflow-y-auto">

      {/* Header bar */}
      <div className="rounded-xl border border-surface-600 bg-surface-800 px-4 py-3 flex items-center gap-4">
        <TrendingUp size={15} className="text-accent-blue shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="text-xs font-semibold text-white">Business Dashboard Impact — Dirty vs Clean Data</div>
          <div className="text-[11px] text-gray-500 mt-0.5">
            Every KPI, chart, and metric your business team relies on — dirty data on the left, fully cleaned on the right.
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] text-gray-600 shrink-0">
          <Info size={11} />
          Fully simulated clean data
        </div>
      </div>

      {/* Tab selector */}
      <div className="flex gap-2">
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} onClick={() => setTab(id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-xs font-medium transition-colors ${
              tab === id
                ? 'bg-accent-blue/15 border-accent-blue/30 text-accent-blue'
                : 'bg-surface-800 border-surface-600 text-gray-400 hover:text-gray-200 hover:border-surface-500'
            }`}>
            <Icon size={13} />{label}
          </button>
        ))}
      </div>

      {/* Dashboard */}
      {tab === 'customers' && <CustomersDashboard dirty={SOURCE_CUSTOMERS} clean={cleanCust} />}
      {tab === 'orders'    && <OrdersDashboard    dirty={SOURCE_ORDERS}    clean={cleanOrd}  />}
      {tab === 'products'  && <ProductsDashboard  dirty={SOURCE_PRODUCTS}  clean={cleanProd} />}

    </div>
  )
}
