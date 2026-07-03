import { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import {
  ArrowRight, Download, CheckCircle2, AlertCircle, RotateCcw,
  TrendingUp, TrendingDown, Minus, Save, Trash2,
  Database, Eye, BarChart2, FileDown, ShieldCheck, Zap,
} from 'lucide-react'
import {
  SOURCE_CUSTOMERS, SOURCE_ORDERS, SOURCE_PRODUCTS,
  getTargetDB, saveTargetTable, deleteTargetTable,
  DATA_QUALITY_ISSUES, SOURCE_SCHEMA,
} from '../data/mockData'
import { computeScores } from '../lib/dqScoring'

const SOURCE_DATA = { customers: SOURCE_CUSTOMERS, orders: SOURCE_ORDERS, products: SOURCE_PRODUCTS }

function computeDiff(srcRows, tgtRows) {
  if (!srcRows.length && !tgtRows.length) return { added: 0, removed: 0, changed: 0, same: 0 }
  const srcMap = new Map(srcRows.map(r => [r.id ?? r.order_id ?? r.product_id, r]))
  const tgtMap = new Map(tgtRows.map(r => [r.id ?? r.order_id ?? r.product_id, r]))
  let added = 0, removed = 0, changed = 0, same = 0

  srcMap.forEach((srcRow, key) => {
    if (!tgtMap.has(key)) { removed++; return }
    const tgtRow = tgtMap.get(key)
    const hasDiff = Object.keys(srcRow).some(col => String(srcRow[col] ?? '') !== String(tgtRow[col] ?? ''))
    hasDiff ? changed++ : same++
  })
  tgtMap.forEach((_, key) => { if (!srcMap.has(key)) added++ })
  return { added, removed, changed, same }
}

function cellChanged(srcRow, tgtRow, col) {
  if (!srcRow || !tgtRow) return false
  return String(srcRow[col] ?? '') !== String(tgtRow[col] ?? '')
}

function DiffRow({ srcRow, tgtRow, cols, showMode }) {
  const key = srcRow?.id ?? srcRow?.order_id ?? srcRow?.product_id
  const removed = srcRow && !tgtRow
  const added   = !srcRow && tgtRow
  const row     = srcRow || tgtRow

  if (removed && showMode === 'target') return null
  if (added   && showMode === 'source') return null

  return (
    <>
      {/* Source row */}
      {showMode !== 'target' && (
        <tr className={`${removed ? 'bg-accent-red/8 line-through opacity-60' : 'hover:bg-surface-700/30'}`}>
          {cols.map(col => {
            const changed = !removed && tgtRow && cellChanged(srcRow, tgtRow, col)
            return (
              <td key={col} className={`data-cell ${changed ? 'bg-accent-orange/15 text-accent-orange' : 'text-gray-400'}`}>
                {srcRow?.[col] === null || srcRow?.[col] === undefined
                  ? <span className="text-gray-600 italic text-[10px]">NULL</span>
                  : String(srcRow[col])}
              </td>
            )
          })}
        </tr>
      )}

      {/* Target row */}
      {showMode !== 'source' && tgtRow && (
        <tr className={`${added ? 'bg-accent-green/8' : 'hover:bg-surface-700/30'}`}>
          {cols.map(col => {
            const changed = srcRow && cellChanged(srcRow, tgtRow, col)
            return (
              <td key={col} className={`data-cell font-mono text-xs ${
                changed ? 'bg-accent-green/15 text-accent-green font-semibold' :
                added   ? 'text-accent-teal' : 'text-gray-300'
              }`}>
                {tgtRow[col] === null || tgtRow[col] === undefined
                  ? <span className="text-gray-600 italic text-[10px]">NULL</span>
                  : String(tgtRow[col])}
              </td>
            )
          })}
        </tr>
      )}
    </>
  )
}

function StatCard({ label, value, icon: Icon, color, sub }) {
  const colors = {
    green:  'text-accent-green  bg-accent-green/10  border-accent-green/20',
    red:    'text-accent-red    bg-accent-red/10    border-accent-red/20',
    orange: 'text-accent-orange bg-accent-orange/10 border-accent-orange/20',
    blue:   'text-accent-blue   bg-accent-blue/10   border-accent-blue/20',
  }
  return (
    <div className={`flex items-center gap-3 px-4 py-3 rounded-lg border ${colors[color]}`}>
      <Icon size={18} className={colors[color].split(' ')[0]} />
      <div>
        <div className={`text-xl font-bold ${colors[color].split(' ')[0]}`}>{value}</div>
        <div className="text-[11px] text-gray-400">{label}</div>
        {sub && <div className="text-[10px] text-gray-600">{sub}</div>}
      </div>
    </div>
  )
}

function downloadCSV(rows, filename) {
  if (!rows.length) return
  const cols = Object.keys(rows[0])
  const csv  = [cols.join(','), ...rows.map(r => cols.map(c => JSON.stringify(r[c] ?? '')).join(','))].join('\n')
  const blob = new Blob([csv], { type: 'text/csv' })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a'); a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}

function qualityScore(issues) {
  if (!issues.length) return 100
  const errors   = issues.filter(i => i.severity === 'error').reduce((s, i) => s + i.count, 0)
  const warnings = issues.filter(i => i.severity === 'warning').reduce((s, i) => s + i.count, 0)
  return Math.max(0, 100 - errors * 8 - warnings * 3)
}

function computeTargetScore(srcRows, tgtRows) {
  if (!tgtRows.length) return 0
  const cols = Object.keys(tgtRows[0])
  let errors = 0, warnings = 0

  // Generic checks that work for any table
  tgtRows.forEach(row => {
    cols.forEach(col => {
      const val = row[col]
      const str = String(val ?? '')

      // NULL in any column
      if (val === null || val === undefined) errors += 0.5

      // Price/numeric strings with $ prefix
      if (/^\$/.test(str)) warnings++

      // ALL CAPS or all lowercase string (case inconsistency) in text columns
      if (typeof val === 'string' && val.length > 2 && /^[a-zA-Z\s]+$/.test(val)) {
        if (val === val.toUpperCase() || val === val.toLowerCase()) warnings += 0.5
      }

      // Negative numbers in columns that shouldn't be negative
      if (typeof val === 'number' && val < 0 && !['id','customer_id'].includes(col)) errors++
    })
  })

  // Duplicate primary key check
  const pkCol = cols.find(c => c === 'id' || c === 'order_id' || c === 'product_id')
  if (pkCol) {
    const seen = new Set()
    tgtRows.forEach(r => {
      const k = String(r[pkCol] ?? '')
      if (seen.has(k)) errors += 2
      seen.add(k)
    })
  }

  return Math.max(0, Math.round(100 - errors * 8 - warnings * 3))
}

function ScoreGauge({ score, label }) {
  const color = score >= 80 ? 'text-accent-green' : score >= 60 ? 'text-accent-orange' : 'text-accent-red'
  const ring  = score >= 80 ? 'stroke-accent-green' : score >= 60 ? 'stroke-accent-orange' : 'stroke-accent-red'
  const r    = 28
  const circ = 2 * Math.PI * r
  const pct  = Math.min(Math.max(score, 0), 100)
  const dash = (pct / 100) * circ
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative w-20 h-20">
        <svg viewBox="0 0 72 72" className="w-full h-full -rotate-90">
          <circle cx="36" cy="36" r={r} fill="none" stroke="#21262d" strokeWidth="6" />
          {pct >= 100 ? (
            <circle cx="36" cy="36" r={r} fill="none" strokeWidth="6" className={ring} />
          ) : pct > 0 ? (
            <circle cx="36" cy="36" r={r} fill="none" strokeWidth="6"
              className={ring}
              strokeDasharray={`${dash} ${circ - dash}`}
              strokeLinecap="butt"
              style={{ transition: 'stroke-dasharray 0.8s ease' }}
            />
          ) : null}
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className={`text-base font-bold ${color}`}>{score}%</span>
        </div>
      </div>
      <span className="text-[11px] text-gray-500">{label}</span>
    </div>
  )
}

// ── Quality score computation ─────────────────────────────────────────────────
function computeQualityScore(sourceRows, targetRows, tableName) {
  if (!targetRows || targetRows.length === 0) return { before: 0, after: 0, improvement: 0, checks: [] }

  const checks = tableName === 'customers' ? [
    { name: 'No blank names',        weight: 15, srcPass: sourceRows.filter(r => !r.name || r.name.trim() === '').length === 0,             tgtPass: targetRows.filter(r => !r.name || r.name.trim() === '').length === 0 },
    { name: 'Valid age range',       weight: 15, srcPass: sourceRows.filter(r => r.age !== null && (r.age < 0 || r.age > 120)).length === 0, tgtPass: targetRows.filter(r => r.age !== null && (r.age < 0 || r.age > 120)).length === 0 },
    { name: 'Unique emails',         weight: 20, srcPass: (() => { const m = {}; sourceRows.forEach(r => r.email && (m[r.email.toLowerCase()] = (m[r.email.toLowerCase()] || 0) + 1)); return !Object.values(m).some(c => c > 1) })(), tgtPass: (() => { const m = {}; targetRows.forEach(r => r.email && (m[r.email.toLowerCase()] = (m[r.email.toLowerCase()] || 0) + 1)); return !Object.values(m).some(c => c > 1) })() },
    { name: 'Consistent status',     weight: 15, srcPass: sourceRows.every(r => !r.status || r.status === r.status.toLowerCase()),           tgtPass: targetRows.every(r => !r.status || r.status === r.status.toLowerCase()) },
    { name: 'Email present',         weight: 10, srcPass: sourceRows.filter(r => r.email === null).length === 0,                            tgtPass: targetRows.filter(r => r.email === null).length === 0 },
    { name: 'Standard country codes',weight: 15, srcPass: sourceRows.every(r => !r.country || /^[A-Z]{2}$/.test(r.country)),                tgtPass: targetRows.every(r => !r.country || /^[A-Z]{2}$/.test(r.country)) },
    { name: 'Status present',        weight: 10, srcPass: sourceRows.filter(r => r.status === null).length === 0,                           tgtPass: targetRows.filter(r => r.status === null).length === 0 },
  ] : tableName === 'orders' ? [
    { name: 'Positive quantity',     weight: 25, srcPass: sourceRows.filter(r => r.qty !== null && r.qty <= 0).length === 0,                tgtPass: targetRows.filter(r => r.qty !== null && r.qty <= 0).length === 0 },
    { name: 'Product present',       weight: 25, srcPass: sourceRows.filter(r => r.product === null).length === 0,                         tgtPass: targetRows.filter(r => r.product === null).length === 0 },
    { name: 'Clean price',           weight: 25, srcPass: sourceRows.filter(r => String(r.price||'').startsWith('$')).length === 0,         tgtPass: targetRows.filter(r => String(r.price||'').startsWith('$')).length === 0 },
    { name: 'Customer ID present',   weight: 25, srcPass: sourceRows.filter(r => r.customer_id === null).length === 0,                     tgtPass: targetRows.filter(r => r.customer_id === null).length === 0 },
  ] : [
    { name: 'Non-negative stock',    weight: 30, srcPass: sourceRows.filter(r => r.stock !== null && r.stock < 0).length === 0,            tgtPass: targetRows.filter(r => r.stock !== null && r.stock < 0).length === 0 },
    { name: 'SKU present',           weight: 30, srcPass: sourceRows.filter(r => r.sku === null).length === 0,                            tgtPass: targetRows.filter(r => r.sku === null).length === 0 },
    { name: 'Clean price',           weight: 20, srcPass: sourceRows.filter(r => String(r.price||'').startsWith('$')).length === 0,        tgtPass: targetRows.filter(r => String(r.price||'').startsWith('$')).length === 0 },
    { name: 'Category present',      weight: 20, srcPass: sourceRows.filter(r => r.category === null).length === 0,                       tgtPass: targetRows.filter(r => r.category === null).length === 0 },
  ]

  const totalWeight = checks.reduce((s, c) => s + c.weight, 0)
  const srcScore = Math.round(checks.reduce((s, c) => s + (c.srcPass ? c.weight : 0), 0) / totalWeight * 100)
  const tgtScore = Math.round(checks.reduce((s, c) => s + (c.tgtPass ? c.weight : 0), 0) / totalWeight * 100)

  return { before: srcScore, after: tgtScore, improvement: tgtScore - srcScore, checks }
}

function StatsTab({ tableName, srcRows, tgtRows, diff }) {
  const srcIssues  = DATA_QUALITY_ISSUES[tableName] || []
  const srcDQ      = computeScores(srcRows, tableName)
  const tgtDQ      = tgtRows.length > 0 ? computeScores(tgtRows, tableName) : null
  const srcScore   = srcDQ.overall
  const tgtScore   = tgtDQ ? tgtDQ.overall : 0
  const improvement = tgtDQ ? tgtScore - srcScore : 0
  const qs         = computeQualityScore(srcRows, tgtRows, tableName)
  const schemaCols  = SOURCE_SCHEMA.tables.find(t => t.name === tableName)?.columns || []

  // Column-level change counts
  const colChanges = schemaCols.map(col => {
    const srcMap = new Map(srcRows.map(r => [r.id ?? r.order_id ?? r.product_id, r]))
    let changed = 0, nullFixed = 0
    tgtRows.forEach(tRow => {
      const key = tRow.id ?? tRow.order_id ?? tRow.product_id
      const sRow = srcMap.get(key)
      if (!sRow) return
      const sv = sRow[col.name], tv = tRow[col.name]
      if (String(sv ?? '') !== String(tv ?? '')) {
        changed++
        if ((sv === null || sv === undefined) && tv !== null) nullFixed++
      }
    })
    return { col: col.name, changed, nullFixed }
  }).filter(c => c.changed > 0).sort((a, b) => b.changed - a.changed)

  return (
    <div className="p-4 space-y-5 overflow-auto h-full">

      {/* Score comparison */}
      <div>
        <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-widest mb-3">Quality Score</div>
        <div className="panel p-4 flex items-center gap-8">
          <ScoreGauge score={srcScore} label="Before (Source)" />
          <div className="flex flex-col items-center gap-1">
            <div className={`text-2xl font-bold flex items-center gap-1 ${improvement >= 0 ? 'text-accent-green' : 'text-accent-red'}`}>
              {improvement >= 0 ? <TrendingUp size={20} /> : <TrendingDown size={20} />}
              {improvement >= 0 ? '+' : ''}{improvement}%
            </div>
            <div className="text-[10px] text-gray-600">improvement</div>
          </div>
          <ScoreGauge score={tgtScore} label="After (Target)" />
          <div className="flex-1 ml-4 space-y-2">
            {improvement >= 20 && (
              <div className="flex items-center gap-2 text-[11px] text-accent-green">
                <ShieldCheck size={13} /> Significant quality improvement achieved
              </div>
            )}
            {improvement > 0 && improvement < 20 && (
              <div className="flex items-center gap-2 text-[11px] text-accent-orange">
                <Zap size={13} /> Partial improvement — more transformations may help
              </div>
            )}
            {improvement === 0 && tgtRows.length > 0 && (
              <div className="flex items-center gap-2 text-[11px] text-accent-orange">
                <AlertCircle size={13} /> Score unchanged — data already clean or more transformations needed
              </div>
            )}
            {improvement < 0 && (
              <div className="flex items-center gap-2 text-[11px] text-accent-red">
                <AlertCircle size={13} /> Score decreased — transformation may have introduced issues
              </div>
            )}
          </div>
        </div>
      </div>

      {/* DQ dimension breakdown — aligned with the overall score */}
      {tgtDQ && (
        <div>
          <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-widest mb-3">DQ Dimension Breakdown</div>
          <div className="panel overflow-auto">
            <table className="w-full text-xs">
              <thead>
                <tr>
                  <th className="data-header text-left">Dimension</th>
                  <th className="data-header text-center">Source</th>
                  <th className="data-header text-center">Target</th>
                  <th className="data-header text-center">Change</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { key: 'completeness',     label: 'Completeness' },
                  { key: 'uniqueness',       label: 'Uniqueness' },
                  { key: 'validity',         label: 'Validity' },
                  { key: 'accuracy',         label: 'Accuracy' },
                  { key: 'consistency',      label: 'Consistency' },
                  { key: 'standardization',  label: 'Standardization' },
                ].map(({ key, label }) => {
                  const src = srcDQ[key]
                  const tgt = tgtDQ[key]
                  const delta = tgt - src
                  const scoreColor = s => s >= 80 ? 'text-accent-green' : s >= 60 ? 'text-accent-orange' : 'text-accent-red'
                  return (
                    <tr key={key} className="hover:bg-surface-700/30">
                      <td className="data-cell text-gray-300 font-medium">{label}</td>
                      <td className="data-cell text-center">
                        <span className={`font-semibold ${scoreColor(src)}`}>{src}%</span>
                      </td>
                      <td className="data-cell text-center">
                        <span className={`font-semibold ${scoreColor(tgt)}`}>{tgt}%</span>
                      </td>
                      <td className="data-cell text-center">
                        {delta > 0
                          ? <span className="text-accent-green font-semibold">+{delta}%</span>
                          : delta < 0
                            ? <span className="text-accent-red font-semibold">{delta}%</span>
                            : <span className="text-gray-600">—</span>}
                      </td>
                    </tr>
                  )
                })}
                <tr className="border-t border-surface-500">
                  <td className="data-cell font-bold text-white">Overall</td>
                  <td className="data-cell text-center font-bold text-accent-orange">{srcDQ.overall}%</td>
                  <td className="data-cell text-center font-bold text-accent-green">{tgtDQ.overall}%</td>
                  <td className="data-cell text-center font-bold text-accent-green">
                    {tgtDQ.overall - srcDQ.overall > 0 ? `+${tgtDQ.overall - srcDQ.overall}%` : `${tgtDQ.overall - srcDQ.overall}%`}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Row stats */}
      <div>
        <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-widest mb-3">Row Statistics</div>
        <div className="grid grid-cols-4 gap-3">
          {[
            { label: 'Source rows',   value: srcRows.length, color: 'text-accent-blue',   bg: 'bg-accent-blue/10 border-accent-blue/20',     icon: Database },
            { label: 'Target rows',   value: tgtRows.length, color: 'text-accent-green',  bg: 'bg-accent-green/10 border-accent-green/20',   icon: CheckCircle2 },
            { label: 'Rows removed',  value: diff.removed,   color: 'text-accent-red',    bg: 'bg-accent-red/10 border-accent-red/20',       icon: TrendingDown },
            { label: 'Values changed',value: diff.changed,   color: 'text-accent-orange', bg: 'bg-accent-orange/10 border-accent-orange/20', icon: BarChart2 },
          ].map(({ label, value, color, bg, icon: Icon }) => (
            <div key={label} className={`rounded-lg border ${bg} px-3 py-2.5 flex items-center gap-3`}>
              <Icon size={16} className={color} />
              <div>
                <div className={`text-lg font-bold ${color}`}>{value}</div>
                <div className="text-[10px] text-gray-500">{label}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Column-level changes */}
      {colChanges.length > 0 && (
        <div>
          <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-widest mb-3">Columns Modified</div>
          <div className="panel divide-y divide-surface-600">
            {colChanges.map(({ col, changed, nullFixed }) => {
              const pct = Math.round((changed / srcRows.length) * 100)
              return (
                <div key={col} className="flex items-center gap-3 px-3 py-2">
                  <span className="font-mono text-[12px] text-gray-300 w-28 flex-shrink-0">{col}</span>
                  <div className="flex-1 h-1.5 bg-surface-600 rounded-full overflow-hidden">
                    <div className="h-full bg-accent-blue/60 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="text-[11px] text-gray-500 w-20 text-right">{changed} cells ({pct}%)</span>
                  {nullFixed > 0 && (
                    <span className="text-[10px] text-accent-green bg-accent-green/10 px-1.5 py-0.5 rounded">{nullFixed} NULLs fixed</span>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Original issue types */}
      {srcIssues.length > 0 && (
        <div>
          <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-widest mb-3">Original Issues (Source)</div>
          <div className="panel divide-y divide-surface-600">
            {srcIssues.map((issue, i) => (
              <div key={i} className="flex items-center gap-3 px-3 py-2">
                {issue.severity === 'error'
                  ? <AlertCircle size={12} className="text-accent-red flex-shrink-0" />
                  : <AlertCircle size={12} className="text-accent-orange flex-shrink-0" />}
                <span className="text-[11px] text-gray-400 flex-1">{issue.description}</span>
                <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                  issue.severity === 'error'
                    ? 'bg-accent-red/15 text-accent-red'
                    : 'bg-accent-orange/15 text-accent-orange'
                }`}>{issue.count}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export default function ComparisonView() {
  const [selectedTable, setSelectedTable] = useState('customers')
  const [showMode,      setShowMode]      = useState('both')
  const [onlyChanged,   setOnlyChanged]   = useState(false)
  const [activeTab,     setActiveTab]     = useState('diff')
  const navigate = useNavigate()
  const location = useLocation()

  const [targetDB, setTargetDB] = useState(getTargetDB)
  const [published, setPublished] = useState(false)

  const refresh = () => { setTargetDB(getTargetDB()); setPublished(false) }

  // Jump straight to the table that was just saved in the Workbench
  useEffect(() => {
    if (location.state?.table) {
      setSelectedTable(location.state.table)
      window.history.replaceState({}, '')
    }
  }, [])

  // Refresh when table selector changes
  useEffect(() => { refresh() }, [selectedTable])

  // Refresh whenever Transformation Workbench saves to TargetDB
  useEffect(() => {
    window.addEventListener('target-db-updated', refresh)
    return () => window.removeEventListener('target-db-updated', refresh)
  }, [])

  const srcRows = SOURCE_DATA[selectedTable] || []
  const tgtRows = targetDB[selectedTable]   || []
  const cols    = srcRows.length ? Object.keys(srcRows[0]) : tgtRows.length ? Object.keys(tgtRows[0]) : []
  const diff    = computeDiff(srcRows, tgtRows)
  const hasTgt  = tgtRows.length > 0

  const srcMap = new Map(srcRows.map(r => [r.id ?? r.order_id ?? r.product_id, r]))
  const tgtMap = new Map(tgtRows.map(r => [r.id ?? r.order_id ?? r.product_id, r]))
  const allKeys = new Set([...srcMap.keys(), ...tgtMap.keys()])

  let pairs = [...allKeys].map(k => ({ key: k, src: srcMap.get(k), tgt: tgtMap.get(k) }))
  if (onlyChanged) {
    pairs = pairs.filter(({ src, tgt }) => {
      if (!src || !tgt) return true
      return cols.some(col => cellChanged(src, tgt, col))
    })
  }

  const clearTarget = () => {
    deleteTargetTable(selectedTable)
    refresh()
  }

  const qualityImprovement = hasTgt
    ? Math.round(((srcRows.length - diff.removed) / srcRows.length) * 100 - (diff.changed / Math.max(srcRows.length, 1)) * 10)
    : null

  return (
    <div className={`flex flex-col gap-3 ${activeTab === 'dq-report' ? 'min-h-full' : 'h-full'}`}>
      {/* Page title */}
      <div className="panel p-3 flex items-center gap-3 flex-shrink-0">
        <div className="flex items-center gap-2">
          <ShieldCheck size={15} className="text-accent-blue" />
          <h1 className="text-sm font-bold text-white">Validation &amp; Reporting</h1>
        </div>
        <div className="text-[11px] text-gray-500">— DQ Reporting Hub</div>
      </div>

      {/* Controls bar */}
      <div className="panel p-3 flex items-center gap-4 flex-shrink-0">
        <select
          value={selectedTable}
          onChange={e => setSelectedTable(e.target.value)}
          className="bg-surface-700 border border-surface-600 rounded px-2 py-1.5 text-xs text-gray-300 focus:outline-none"
        >
          <option value="customers">customers</option>
          <option value="orders">orders</option>
          <option value="products">products</option>
        </select>

        <div className="flex items-center gap-1.5 border border-surface-600 rounded overflow-hidden">
          {[['both', 'Both'], ['source', 'Source only'], ['target', 'Target only']].map(([v, l]) => (
            <button
              key={v}
              onClick={() => setShowMode(v)}
              className={`px-3 py-1.5 text-[11px] transition-colors ${showMode === v ? 'bg-surface-600 text-white' : 'text-gray-500 hover:text-gray-300'}`}
            >
              {l}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-1.5 cursor-pointer">
          <input
            type="checkbox"
            checked={onlyChanged}
            onChange={e => setOnlyChanged(e.target.checked)}
            className="w-3 h-3 accent-accent-orange"
          />
          <span className="text-[11px] text-gray-400">Show changed rows only</span>
        </label>

        <div className="ml-auto flex items-center gap-2">
          <button onClick={() => navigate('/transform')} className="btn-ghost text-[11px]">
            <RotateCcw size={11} />
            Back to Workbench
          </button>
          {hasTgt && (
            <>
              <button
                onClick={() => downloadCSV(tgtRows, `${selectedTable}_cleaned.csv`)}
                className="btn-primary text-[11px]"
              >
                <FileDown size={11} />
                Export CSV
              </button>
              <button
                onClick={() => { saveTargetTable(selectedTable, tgtRows); setPublished(true) }}
                disabled={published}
                title="Finalise this cleaned version as the official TargetDB snapshot. In a real deployment this would push to the production database. Unlike 'Save to TargetDB' in the Workbench (which saves intermediate pipeline output), Publish locks in the reviewed, diff-validated result."
                className={`text-[11px] flex items-center gap-1.5 px-3 py-1.5 rounded border font-medium transition-all ${
                  published
                    ? 'bg-accent-green/20 border-accent-green/40 text-accent-green cursor-default'
                    : 'bg-accent-green/10 border-accent-green/30 text-accent-green hover:bg-accent-green/25'
                }`}
              >
                {published ? <CheckCircle2 size={11} /> : <Save size={11} />}
                {published ? `${selectedTable} Published ✓` : 'Publish to TargetDB'}
              </button>
            </>
          )}
          {hasTgt && (
            <button onClick={clearTarget} className="btn-danger text-[11px]">
              <Trash2 size={11} />
              Clear Target
            </button>
          )}
        </div>
      </div>

      {/* Stats row */}
      {hasTgt && (
        <div className="grid grid-cols-4 gap-3 flex-shrink-0">
          <StatCard label="Rows removed"  value={diff.removed} icon={TrendingDown} color="red"    sub="deleted in transformation" />
          <StatCard label="Rows changed"  value={diff.changed} icon={BarChart2}    color="orange" sub="values modified"           />
          <StatCard label="Rows added"    value={diff.added}   icon={TrendingUp}   color="green"  sub="new in target"             />
          <StatCard label="Rows clean"    value={diff.same}    icon={CheckCircle2} color="blue"   sub="unchanged / already valid" />
        </div>
      )}

      {/* Main area */}
      {!hasTgt ? (
        <div className="panel flex-1 flex flex-col items-center justify-center gap-4 text-center">
          <div className="w-16 h-16 rounded-full bg-surface-700 flex items-center justify-center">
            <Database size={28} className="text-gray-600" />
          </div>
          <div>
            <div className="text-base font-semibold text-gray-300">No target data yet</div>
            <div className="text-sm text-gray-600 mt-1 max-w-xs">
              Run a transformation in the Workbench and save the results to TargetDB first.
            </div>
          </div>
          <button onClick={() => navigate('/transform')} className="btn-primary">
            <ArrowRight size={13} />
            Open Transformation Workbench
          </button>
        </div>
      ) : (
        <div className={`panel flex flex-col ${activeTab === 'dq-report' ? '' : 'flex-1 min-h-0'}`}>
          {/* Tabs */}
          <div className="flex border-b border-surface-600">
            {[
              ['diff',   'Row-by-row Diff'],
              ['source', 'Source'],
              ['target', 'Target (Cleaned)'],
              ['stats',  'Stats'],
            ].map(([t, l]) => (
              <button key={t} onClick={() => setActiveTab(t)} className={activeTab === t ? 'tab-active' : 'tab-inactive'}>
                {t === 'diff'   && <Eye size={11} className="inline mr-1" />}
                {t === 'source' && <Database size={11} className="inline mr-1" />}
                {t === 'target' && <CheckCircle2 size={11} className="inline mr-1" />}
                {t === 'stats'  && <BarChart2 size={11} className="inline mr-1" />}
                {l}
                {t === 'diff' && diff.changed + diff.removed > 0 && (
                  <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-accent-orange/20 text-accent-orange text-[10px]">
                    {diff.changed + diff.removed}
                  </span>
                )}
              </button>
            ))}

            <div className="ml-auto flex items-center px-3 gap-3 text-[11px] text-gray-500">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-accent-orange/30 inline-block" />
                Changed
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-accent-green/30 inline-block" />
                New value
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-accent-red/20 inline-block" />
                Removed
              </span>
            </div>
          </div>

          <div className={activeTab === 'dq-report' ? '' : 'flex-1 overflow-auto'}>
            {activeTab === 'diff' && (
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr>
                    {cols.map(c => <th key={c} className="data-header text-left">{c}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {pairs.length === 0 ? (
                    <tr><td colSpan={cols.length} className="data-cell text-center text-gray-600 py-6">No differences found</td></tr>
                  ) : pairs.map(({ key, src, tgt }) => (
                    <DiffRow key={key} srcRow={src} tgtRow={tgt} cols={cols} showMode={showMode} />
                  ))}
                </tbody>
              </table>
            )}

            {activeTab === 'source' && (
              <table className="w-full text-xs border-collapse">
                <thead><tr>{cols.map(c => <th key={c} className="data-header text-left">{c}</th>)}</tr></thead>
                <tbody>
                  {srcRows.map((row, i) => (
                    <tr key={i} className="hover:bg-surface-700/30">
                      {cols.map(col => (
                        <td key={col} className="data-cell text-gray-400 font-mono">
                          {row[col] === null || row[col] === undefined
                            ? <span className="text-gray-600 italic">NULL</span>
                            : String(row[col])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeTab === 'target' && (
              <table className="w-full text-xs border-collapse">
                <thead><tr>{cols.map(c => <th key={c} className="data-header text-left">{c}</th>)}</tr></thead>
                <tbody>
                  {tgtRows.map((row, i) => (
                    <tr key={i} className="hover:bg-surface-700/30">
                      {cols.map(col => (
                        <td key={col} className="data-cell text-gray-200 font-mono">
                          {row[col] === null || row[col] === undefined
                            ? <span className="text-gray-600 italic">NULL</span>
                            : String(row[col])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeTab === 'stats' && (
              <StatsTab
                tableName={selectedTable}
                srcRows={srcRows}
                tgtRows={tgtRows}
                diff={diff}
              />
            )}

          </div>

          {/* Footer summary */}
          <div className="flex items-center justify-between px-4 py-2 border-t border-surface-600 text-[11px] text-gray-500 flex-shrink-0">
            <span>
              Source: <span className="text-gray-300">{srcRows.length} rows</span>
              {' → '}
              Target: <span className="text-accent-green font-semibold">{tgtRows.length} rows</span>
              {diff.removed > 0 && <span className="text-accent-red ml-2">(-{diff.removed} removed)</span>}
            </span>
            <span className="text-accent-green flex items-center gap-1">
              <CheckCircle2 size={11} />
              Target data is clean and ready to publish
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
