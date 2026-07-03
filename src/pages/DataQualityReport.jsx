import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  ShieldCheck, AlertCircle, AlertTriangle, CheckCircle2, Info,
  ArrowRight, Wand2, Database, Search, Target, BarChart2,
  Layers, Copy, Hash, FileDown,
} from 'lucide-react'
import {
  SOURCE_CUSTOMERS, SOURCE_ORDERS, SOURCE_PRODUCTS, SOURCE_SCHEMA,
} from '../data/mockData'
import {
  VALID_ISO2, VALIDITY_RULES, CONSISTENCY_COLS,
  getFormatSignature, analyzeConsistency, analyzeStandardization, computeScores,
} from '../lib/dqScoring'

// ── Data helpers ──────────────────────────────────────────────────────────────

function getRows(table) {
  if (table === 'customers') return SOURCE_CUSTOMERS
  if (table === 'orders')    return SOURCE_ORDERS
  return SOURCE_PRODUCTS
}

function getCols(table) {
  const schema = SOURCE_SCHEMA.tables.find(t => t.name === table)
  return schema ? schema.columns.map(c => c.name) : Object.keys(getRows(table)[0] || {})
}

function profileColumns(rows) {
  if (!rows.length) return []
  const cols = Object.keys(rows[0])
  return cols.map(col => {
    const values   = rows.map(r => r[col])
    const nullCount = values.filter(v => v === null || v === undefined).length
    const nonNull   = values.filter(v => v !== null && v !== undefined)
    const unique    = new Set(values.map(v => (v === null || v === undefined) ? '__null__' : String(v).toLowerCase())).size
    const nums      = nonNull.map(v => Number(String(v).trim())).filter(v => !isNaN(v) && String(v).trim() !== '')
    const isNumeric = nums.length > 0 && nums.length >= nonNull.length * 0.7
    const min    = isNumeric ? Math.min(...nums) : null
    const max    = isNumeric ? Math.max(...nums) : null
    const avg    = isNumeric && nums.length ? (nums.reduce((s, n) => s + n, 0) / nums.length).toFixed(2) : null
    const samples = nonNull.slice(0, 3).map(v => String(v))
    return { col, total: rows.length, nullCount, nullPct: rows.length ? ((nullCount / rows.length) * 100).toFixed(1) : '0.0', unique, uniquePct: rows.length ? ((unique / rows.length) * 100).toFixed(1) : '0.0', isNumeric, min, max, avg, samples }
  })
}

function analyzeCompleteness(rows) {
  if (!rows.length) return []
  const cols = Object.keys(rows[0])
  return cols.map(col => {
    const total  = rows.length
    const nulls  = rows.filter(r => r[col] === null || r[col] === undefined).length
    const blanks = rows.filter(r => r[col] !== null && r[col] !== undefined && String(r[col]).trim() === '').length
    const missing = nulls + blanks
    const pct = total ? ((missing / total) * 100).toFixed(1) : '0.0'
    return { col, total, nulls, blanks, missing, pct: parseFloat(pct) }
  }).sort((a, b) => b.missing - a.missing)
}

function analyzeUniqueness(rows, table) {
  const keyCols = { customers: ['email'], orders: ['order_id'], products: ['product_id'] }
  const keyCol  = keyCols[table] || []
  const duplicateRows = []
  keyCol.forEach(kc => {
    const seen = {}
    rows.forEach((row, idx) => {
      const val = row[kc] === null ? '__null__' : String(row[kc]).toLowerCase().trim()
      if (!seen[val]) { seen[val] = [idx] } else { seen[val].push(idx) }
    })
    Object.entries(seen).forEach(([val, indices]) => {
      if (indices.length > 1) {
        indices.slice(1).forEach(i => {
          if (!duplicateRows.find(d => d.rowIdx === i && d.col === kc))
            duplicateRows.push({ rowIdx: i, col: kc, value: val === '__null__' ? null : val })
        })
      }
    })
  })
  const rowSigs = rows.map(r => JSON.stringify(r))
  const rowSigCounts = {}
  rowSigs.forEach(s => { rowSigCounts[s] = (rowSigCounts[s] || 0) + 1 })
  const exactDupCount = rowSigs.filter(s => rowSigCounts[s] > 1).length
  const cols = Object.keys(rows[0] || {})
  const duplicateCols = cols.map(col => {
    const freq = {}
    rows.forEach(r => {
      const v = r[col] === null ? null : String(r[col]).toLowerCase().trim()
      if (v !== null) freq[v] = (freq[v] || 0) + 1
    })
    const dups = Object.entries(freq).filter(([, c]) => c > 1).map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count)
    return { col, dups }
  }).filter(c => c.dups.length > 0)
  return { duplicateRows, duplicateCols, exactDupCount }
}

// VALIDITY_RULES, CONSISTENCY_COLS, VALID_ISO2, getFormatSignature,
// analyzeConsistency, analyzeStandardization, computeScores — imported from ../lib/dqScoring

function analyzeValidity(rows, table) {
  const rules = VALIDITY_RULES[table] || []
  return rules.map(rule => {
    const violations = rows.filter(r => !rule.check(r))
    const examples = violations.slice(0, 3).map(r => r[rule.col])
    return { ...rule, violations: violations.length, pct: rows.length ? ((violations.length / rows.length) * 100).toFixed(1) : '0.0', examples }
  }).sort((a, b) => (a.severity === 'error' ? 0 : 1) - (b.severity === 'error' ? 0 : 1) || b.violations - a.violations)
}

function analyzeAccuracy(table) {
  if (table === 'orders') {
    const customerIds = new Set(SOURCE_CUSTOMERS.map(c => c.id))
    const total   = SOURCE_ORDERS.length
    const failing = SOURCE_ORDERS.filter(o => !customerIds.has(o.customer_id))
    const orphanIds = [...new Set(failing.map(o => o.customer_id))]
    return [{
      type: 'fk',
      check: 'orders.customer_id → customers.id',
      total, passing: total - failing.length, failing: failing.length,
      failPct: ((failing.length / total) * 100).toFixed(1),
      examples: failing.slice(0, 5).map(o => ({ customer_id: o.customer_id, value: o.order_id })),
      badValues: orphanIds,
      finding: `${failing.length} order${failing.length !== 1 ? 's' : ''} reference non-existent customers`,
      severity: failing.length > 0 ? 'error' : 'success',
    }]
  }
  if (table === 'customers') {
    const total   = SOURCE_CUSTOMERS.length
    const failing = SOURCE_CUSTOMERS.filter(c => c.country != null && !VALID_ISO2.test(String(c.country).trim()))
    const badValues = [...new Set(failing.map(c => c.country))]
    return [{
      type: 'enum',
      check: 'customers.country — ISO-3166-1 alpha-2 (2 uppercase letters)',
      total, passing: total - failing.length, failing: failing.length,
      failPct: ((failing.length / total) * 100).toFixed(1),
      examples: failing.slice(0, 8).map(c => ({ customer_id: c.id, value: c.country })),
      badValues,
      finding: `${failing.length} customer${failing.length !== 1 ? 's' : ''} have non-standard country codes`,
      severity: failing.length > 0 ? 'error' : 'success',
    }]
  }
  return []
}


// ── Color helpers ─────────────────────────────────────────────────────────────
function scoreColor(score) {
  if (score >= 80) return { text: 'text-accent-green',  bg: 'bg-accent-green',  bar: 'bg-accent-green',  hex: '#22c55e' }
  if (score >= 60) return { text: 'text-accent-orange', bg: 'bg-accent-orange', bar: 'bg-accent-orange', hex: '#fb923c' }
  return             { text: 'text-accent-red',    bg: 'bg-accent-red',    bar: 'bg-accent-red',    hex: '#ef4444' }
}
function nullPctColor(pct) {
  const n = parseFloat(pct)
  if (n > 5)  return 'text-accent-red'
  if (n > 0)  return 'text-accent-orange'
  return 'text-accent-green'
}
function variantColor(count) {
  if (count > 3) return 'text-accent-red'
  if (count > 1) return 'text-accent-orange'
  return 'text-accent-green'
}

// ── Shared visual atoms ───────────────────────────────────────────────────────

function SparkBar({ pct, color = 'bg-accent-blue', height = 'h-1.5' }) {
  const width = Math.min(100, Math.max(0, parseFloat(pct) || 0))
  return (
    <div className={`w-full ${height} rounded-full bg-surface-700 overflow-hidden`}>
      <div className={`h-full ${color} rounded-full transition-all duration-500`} style={{ width: `${width}%` }} />
    </div>
  )
}

function ScoreRing({ score, size = 80, stroke = 7 }) {
  const r     = (size - stroke) / 2
  const circ  = 2 * Math.PI * r
  const pct   = Math.min(Math.max(score, 0), 100)
  const fill  = (pct / 100) * circ
  const color = score >= 80 ? '#22c55e' : score >= 60 ? '#fb923c' : '#ef4444'
  const fs    = size >= 80 ? 18 : size >= 56 ? 13 : 11
  return (
    <svg width={size} height={size} style={{ display: 'block', flexShrink: 0 }}>
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="rgba(255,255,255,.06)" strokeWidth={stroke} />
      {pct >= 100 ? (
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={stroke} />
      ) : pct > 0 ? (
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={stroke}
          strokeDasharray={`${fill} ${circ - fill}`}
          strokeDashoffset={circ / 4}
          strokeLinecap="butt" />
      ) : null}
      <text x="50%" y="50%" dominantBaseline="middle" textAnchor="middle"
        fill={color} fontSize={fs} fontWeight="bold" fontFamily="system-ui,sans-serif">{score}%</text>
    </svg>
  )
}

// ── Score Banner ──────────────────────────────────────────────────────────────
function ScoreBanner({ scores, onTabChange }) {
  const overall   = scores.overall
  const grade     = overall >= 90 ? 'A' : overall >= 80 ? 'B' : overall >= 70 ? 'C' : overall >= 60 ? 'D' : 'F'
  const gradeDesc = overall >= 80 ? 'Good Quality' : overall >= 60 ? 'Needs Attention' : 'Poor Quality'
  const oc        = scoreColor(overall)
  const dims = [
    { key: 'completeness',    label: 'Completeness'    },
    { key: 'uniqueness',      label: 'Uniqueness'      },
    { key: 'validity',        label: 'Validity'        },
    { key: 'accuracy',        label: 'Accuracy'        },
    { key: 'consistency',     label: 'Consistency'     },
    { key: 'standardization', label: 'Standardization' },
  ]
  return (
    <div className="panel p-4 flex-shrink-0">
      <div className="flex items-center gap-6">
        <div className="flex flex-col items-center gap-2 pr-6 border-r border-surface-600 flex-shrink-0">
          <ScoreRing score={overall} size={88} stroke={8} />
          <div className="text-center">
            <div className={`text-sm font-bold ${oc.text}`}>{grade} · {gradeDesc}</div>
            <div className="text-[10px] text-gray-600 mt-0.5">Overall DQ Score</div>
          </div>
        </div>
        <div className="flex-1 grid grid-cols-6 gap-2">
          {dims.map(({ key, label }) => {
            const s  = scores[key]
            const dc = scoreColor(s)
            return (
              <button key={key} onClick={() => onTabChange(key)}
                className="flex flex-col items-center gap-1.5 group p-2 rounded-lg hover:bg-surface-700/60 transition-colors">
                <ScoreRing score={s} size={58} stroke={5} />
                <div className="text-[9px] text-gray-500 group-hover:text-gray-300 text-center uppercase tracking-wider leading-tight">{label}</div>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// ── Overview ──────────────────────────────────────────────────────────────────
function OverviewTab({ table, rows, scores, onTabChange }) {
  const validity      = analyzeValidity(rows, table)
  const accuracy      = analyzeAccuracy(table)
  const consistency   = analyzeConsistency(rows, table)
  const completeness  = analyzeCompleteness(rows)
  const uniqueness    = analyzeUniqueness(rows, table)
  const std           = analyzeStandardization(rows, table)

  const colsWithMissing   = completeness.filter(c => c.missing > 0).length
  const totalMissing      = completeness.reduce((s, c) => s + c.missing, 0)
  const totalDups         = uniqueness.duplicateRows.length
  const validityErrors    = validity.filter(v => v.violations > 0 && v.severity === 'error').length
  const consistencyIssues = consistency.filter(c => !c.isConsistent).length
  const accuracyIssues    = accuracy.filter(a => a.failing > 0).length
  const stdIssues         = std.length
  const cols              = Object.keys(rows[0] || {}).length

  const findings = []
  completeness.filter(c => c.pct > 0).forEach(c => {
    findings.push({ severity: c.pct > 5 ? 'error' : 'warning', text: `${c.col}: ${c.missing} missing (${c.pct.toFixed(1)}%)`, tab: 'completeness' })
  })
  validity.filter(v => v.violations > 0).forEach(v => {
    findings.push({ severity: v.severity, text: `${v.name}: ${v.violations} row${v.violations !== 1 ? 's' : ''} failing (${v.pct}%)`, tab: 'validity' })
  })
  if (totalDups > 0) findings.push({ severity: 'error', text: `${totalDups} duplicate key record${totalDups !== 1 ? 's' : ''} found`, tab: 'uniqueness' })
  accuracy.filter(a => a.failing > 0).forEach(a => {
    findings.push({ severity: 'error', text: a.finding || `${a.failing} accuracy check failures`, tab: 'accuracy' })
  })
  consistency.filter(c => !c.isConsistent).forEach(c => {
    findings.push({ severity: 'warning', text: `${c.col}: ${c.formatCount} format variants detected`, tab: 'consistency' })
  })
  std.forEach(s => {
    findings.push({ severity: 'info', text: `${s.col}: ${s.issue} — ${s.rowsAffected} rows affected`, tab: 'standardization' })
  })
  findings.sort((a, b) => ({ error: 0, warning: 1, info: 2 }[a.severity] - { error: 0, warning: 1, info: 2 }[b.severity]))

  const errorCount   = findings.filter(f => f.severity === 'error').length
  const warningCount = findings.filter(f => f.severity === 'warning').length

  const dimensions = [
    { key: 'profiling',       label: 'Profiling',       count: `${cols} columns profiled`,                                           icon: <Search size={13} className="text-accent-blue" />,       score: null                   },
    { key: 'completeness',    label: 'Completeness',    count: totalMissing > 0 ? `${totalMissing} missing cells in ${colsWithMissing} of ${cols} cols` : 'All cells populated', icon: <Database size={13} className={colsWithMissing > 0 ? 'text-accent-red' : 'text-accent-green'} />, score: scores.completeness },
    { key: 'uniqueness',      label: 'Uniqueness',      count: `${totalDups} duplicate key record${totalDups !== 1 ? 's' : ''}`,     icon: <Copy size={13} className={totalDups > 0 ? 'text-accent-red' : 'text-accent-green'} />,             score: scores.uniqueness   },
    { key: 'validity',        label: 'Validity',        count: `${validityErrors} error rule${validityErrors !== 1 ? 's' : ''} violated`, icon: <AlertTriangle size={13} className={validityErrors > 0 ? 'text-accent-orange' : 'text-accent-green'} />, score: scores.validity },
    { key: 'accuracy',        label: 'Accuracy',        count: accuracy.length === 0 ? 'No checks applicable' : accuracyIssues > 0 ? `${accuracy[0].failing} accuracy violations` : 'All checks passed', icon: <Target size={13} className={accuracyIssues > 0 ? 'text-accent-red' : 'text-accent-green'} />, score: scores.accuracy },
    { key: 'consistency',     label: 'Consistency',     count: `${consistencyIssues} inconsistent column${consistencyIssues !== 1 ? 's' : ''}`, icon: <BarChart2 size={13} className={consistencyIssues > 0 ? 'text-accent-orange' : 'text-accent-green'} />, score: scores.consistency },
    { key: 'standardization', label: 'Standardization', count: `${stdIssues} column${stdIssues !== 1 ? 's' : ''} need normalization`, icon: <Hash size={13} className={stdIssues > 0 ? 'text-accent-blue' : 'text-accent-green'} />,              score: scores.standardization },
  ]

  return (
    <div className="p-4 space-y-4">
      {/* KPI tiles */}
      <div className="grid grid-cols-4 gap-3">
        <div className="panel p-3" style={{ borderLeft: '3px solid #ef4444' }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Critical Issues</div>
          <div className="text-3xl font-bold text-accent-red leading-none">{errorCount}</div>
          <div className="text-[10px] text-gray-600 mt-1.5">Errors requiring fixes</div>
        </div>
        <div className="panel p-3" style={{ borderLeft: '3px solid #fb923c' }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Warnings</div>
          <div className="text-3xl font-bold text-accent-orange leading-none">{warningCount}</div>
          <div className="text-[10px] text-gray-600 mt-1.5">Quality warnings</div>
        </div>
        <div className="panel p-3" style={{ borderLeft: '3px solid #3b82f6' }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Rows Analyzed</div>
          <div className="text-3xl font-bold text-accent-blue leading-none">{rows.length}</div>
          <div className="text-[10px] text-gray-600 mt-1.5">Source records</div>
        </div>
        <div className="panel p-3" style={{ borderLeft: '3px solid #475569' }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Columns</div>
          <div className="text-3xl font-bold text-gray-300 leading-none">{cols}</div>
          <div className="text-[10px] text-gray-600 mt-1.5">Fields profiled</div>
        </div>
      </div>

      {/* Dimensions + Findings */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest mb-2">Quality Dimensions</div>
          <div className="space-y-1.5">
            {dimensions.map(({ key, label, count, icon, score }) => {
              const dc = score !== null ? scoreColor(score) : { text: 'text-gray-400', bar: 'bg-accent-blue' }
              return (
                <button key={key} onClick={() => onTabChange(key)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-md bg-surface-700/50 hover:bg-surface-700 border border-surface-600 hover:border-surface-500 transition-colors text-left group">
                  {icon}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="text-xs font-medium text-gray-300 group-hover:text-white">{label}</span>
                      {score !== null && <span className={`text-xs font-bold ${dc.text}`}>{score}%</span>}
                    </div>
                    <div className="text-[10px] text-gray-500 mb-1">{count}</div>
                    {score !== null && <SparkBar pct={score} color={dc.bar} height="h-1" />}
                  </div>
                  <ArrowRight size={11} className="text-gray-600 group-hover:text-gray-400 flex-shrink-0 ml-1" />
                </button>
              )
            })}
          </div>
        </div>

        <div>
          <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest mb-2">Critical Findings</div>
          <div className="space-y-1.5 max-h-[400px] overflow-y-auto pr-0.5">
            {findings.length === 0 ? (
              <div className="flex items-center gap-2 p-4 rounded-lg bg-accent-green/10 border border-accent-green/20 text-xs text-accent-green">
                <CheckCircle2 size={14} />
                No issues detected — data quality looks great!
              </div>
            ) : findings.map((f, i) => (
              <button key={i} onClick={() => onTabChange(f.tab)}
                className={`w-full text-left flex items-start gap-2.5 px-3 py-2.5 rounded-md border text-[11px] transition-colors ${
                  f.severity === 'error'   ? 'bg-accent-red/10 border-accent-red/20 hover:bg-accent-red/15 text-red-300' :
                  f.severity === 'warning' ? 'bg-accent-orange/10 border-accent-orange/20 hover:bg-accent-orange/15 text-orange-300' :
                  'bg-accent-blue/10 border-accent-blue/20 hover:bg-accent-blue/15 text-blue-300'
                }`}>
                <span className="flex-shrink-0 mt-0.5">
                  {f.severity === 'error'   ? <AlertCircle size={12} className="text-accent-red" /> :
                   f.severity === 'warning' ? <AlertTriangle size={12} className="text-accent-orange" /> :
                   <Info size={12} className="text-accent-blue" />}
                </span>
                <span className="flex-1 leading-snug">{f.text}</span>
                <ArrowRight size={10} className="flex-shrink-0 mt-0.5 opacity-40" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Profiling ─────────────────────────────────────────────────────────────────
function ProfilingTab({ rows }) {
  const profile = useMemo(() => profileColumns(rows), [rows])
  return (
    <div className="p-4 space-y-2">
      <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest mb-3">
        Column Profile — {profile.length} columns · {rows.length} rows
      </div>
      <div className="space-y-2">
        {profile.map(p => {
          const nullColor = parseFloat(p.nullPct) > 5 ? 'bg-accent-red' : parseFloat(p.nullPct) > 0 ? 'bg-accent-orange' : 'bg-accent-green'
          const nc = nullPctColor(p.nullPct)
          return (
            <div key={p.col} className="panel p-3">
              <div className="grid gap-4 items-start" style={{ gridTemplateColumns: '130px 1fr 1fr 110px auto' }}>
                {/* Identity */}
                <div className="space-y-1.5">
                  <div className="font-mono text-[12px] font-bold text-accent-blue">{p.col}</div>
                  <span className={`inline-block text-[9px] px-1.5 py-0.5 rounded uppercase tracking-widest font-semibold
                    ${p.isNumeric ? 'bg-accent-purple/20 text-accent-purple border border-accent-purple/30' : 'bg-accent-blue/10 text-accent-blue border border-accent-blue/20'}`}>
                    {p.isNumeric ? 'numeric' : 'text'}
                  </span>
                </div>
                {/* Null */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-gray-500">Missing</span>
                    <span className={`font-semibold ${nc}`}>{p.nullPct}%</span>
                  </div>
                  <SparkBar pct={parseFloat(p.nullPct)} color={nullColor} height="h-1.5" />
                  <div className="text-[9px] text-gray-600">{p.nullCount} of {p.total} rows</div>
                </div>
                {/* Unique */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-gray-500">Unique</span>
                    <span className="text-gray-300 font-semibold">{p.uniquePct}%</span>
                  </div>
                  <SparkBar pct={parseFloat(p.uniquePct)} color="bg-accent-blue/60" height="h-1.5" />
                  <div className="text-[9px] text-gray-600">{p.unique} distinct values</div>
                </div>
                {/* Stats */}
                <div className="text-[10px] space-y-0.5">
                  {p.isNumeric ? (
                    <>
                      <div className="flex justify-between gap-2"><span className="text-gray-500">Min</span><span className="text-gray-300 font-mono">{p.min}</span></div>
                      <div className="flex justify-between gap-2"><span className="text-gray-500">Max</span><span className="text-gray-300 font-mono">{p.max}</span></div>
                      <div className="flex justify-between gap-2"><span className="text-gray-500">Avg</span><span className="text-gray-300 font-mono">{p.avg}</span></div>
                    </>
                  ) : (
                    <div className="text-gray-500 text-[9px] leading-relaxed">{p.unique} distinct<br />string values</div>
                  )}
                </div>
                {/* Samples */}
                <div className="flex flex-col gap-1">
                  <div className="text-[9px] text-gray-600 uppercase tracking-wider mb-0.5">Samples</div>
                  {p.samples.map((s, i) => (
                    <span key={i} title={s}
                      className="px-1.5 py-0.5 rounded bg-surface-700 border border-surface-600 text-[9px] font-mono text-gray-400 truncate block max-w-[90px]">
                      {s.length > 12 ? s.slice(0, 12) + '…' : s}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── Completeness ──────────────────────────────────────────────────────────────
function CompletenessTab({ rows }) {
  const completeness = useMemo(() => analyzeCompleteness(rows), [rows])
  const withMissing  = completeness.filter(c => c.missing > 0)
  const clean        = completeness.filter(c => c.missing === 0)
  const worstPct     = withMissing.length ? withMissing[0].pct : 0

  return (
    <div className="p-4 space-y-4">
      {/* Summary tiles */}
      <div className="grid grid-cols-3 gap-3">
        <div className="panel p-3" style={{ borderLeft: '3px solid #ef4444' }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Incomplete Columns</div>
          <div className="text-3xl font-bold text-accent-red leading-none">{withMissing.length}</div>
          <div className="text-[10px] text-gray-600 mt-1.5">of {completeness.length} columns</div>
        </div>
        <div className="panel p-3" style={{ borderLeft: '3px solid #22c55e' }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Fully Complete</div>
          <div className="text-3xl font-bold text-accent-green leading-none">{clean.length}</div>
          <div className="text-[10px] text-gray-600 mt-1.5">columns, 0 missing</div>
        </div>
        <div className="panel p-3" style={{ borderLeft: '3px solid #fb923c' }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Worst Missing%</div>
          <div className="text-3xl font-bold text-accent-orange leading-none">{worstPct.toFixed(1)}%</div>
          <div className="text-[10px] text-gray-600 mt-1.5">{withMissing[0]?.col || '—'}</div>
        </div>
      </div>

      {/* Per-column bars */}
      <div>
        <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest mb-3">Column Completeness</div>
        <div className="space-y-2.5">
          {completeness.map(c => {
            const completePct = 100 - c.pct
            const barColor = c.missing === 0 ? 'bg-accent-green' : c.pct > 10 ? 'bg-accent-red' : 'bg-accent-orange'
            return (
              <div key={c.col} className="panel p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[12px] font-semibold text-gray-200">{c.col}</span>
                    {c.missing > 0 && (
                      <div className="flex gap-1">
                        {c.nulls > 0  && <span className="badge-error">{c.nulls} null</span>}
                        {c.blanks > 0 && <span className="badge-warning">{c.blanks} blank</span>}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-[10px] text-gray-500">{c.total - c.missing} / {c.total} populated</span>
                    <span className={`text-sm font-bold ${c.missing > 0 ? 'text-accent-red' : 'text-accent-green'}`}>
                      {completePct.toFixed(1)}%
                    </span>
                  </div>
                </div>
                <div className="w-full h-3 rounded-full bg-surface-700 overflow-hidden">
                  <div className={`h-full ${barColor} rounded-full transition-all duration-500`} style={{ width: `${completePct}%` }} />
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

// ── Uniqueness ────────────────────────────────────────────────────────────────
function UniquenessTab({ rows, table }) {
  const { duplicateRows, duplicateCols, exactDupCount } = useMemo(() => analyzeUniqueness(rows, table), [rows, table])
  const keyCols = { customers: ['email'], orders: ['order_id'], products: ['product_id'] }
  const keyCol  = keyCols[table]?.[0]
  const keyDups = duplicateCols.find(c => c.col === keyCol)

  return (
    <div className="p-4 space-y-4">
      {/* Summary tiles */}
      <div className="grid grid-cols-3 gap-3">
        <div className="panel p-3" style={{ borderLeft: `3px solid ${duplicateRows.length > 0 ? '#ef4444' : '#22c55e'}` }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Duplicate Keys</div>
          <div className={`text-3xl font-bold leading-none ${duplicateRows.length > 0 ? 'text-accent-red' : 'text-accent-green'}`}>{duplicateRows.length}</div>
          <div className="text-[10px] text-gray-600 mt-1.5">on {keyCol || 'key column'}</div>
        </div>
        <div className="panel p-3" style={{ borderLeft: `3px solid ${exactDupCount > 0 ? '#fb923c' : '#22c55e'}` }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Exact Row Dups</div>
          <div className={`text-3xl font-bold leading-none ${exactDupCount > 0 ? 'text-accent-orange' : 'text-accent-green'}`}>{exactDupCount}</div>
          <div className="text-[10px] text-gray-600 mt-1.5">identical rows</div>
        </div>
        <div className="panel p-3" style={{ borderLeft: '3px solid #3b82f6' }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Unique Rate</div>
          <div className="text-3xl font-bold text-accent-blue leading-none">
            {rows.length ? (((rows.length - duplicateRows.length) / rows.length) * 100).toFixed(1) : 100}%
          </div>
          <div className="text-[10px] text-gray-600 mt-1.5">of {rows.length} records</div>
        </div>
      </div>

      {keyDups && keyDups.dups.length > 0 && (
        <div>
          <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest mb-2">Duplicate Key Values ({keyCol})</div>
          <div className="space-y-1.5">
            {keyDups.dups.map(({ value, count }) => {
              const pct = ((count / rows.length) * 100).toFixed(1)
              return (
                <div key={value} className="panel p-3 flex items-center gap-4">
                  <span className="font-mono text-[12px] text-accent-orange font-semibold flex-1">{value}</span>
                  <span className="badge-error">{count} copies</span>
                  <div className="w-32">
                    <SparkBar pct={parseFloat(pct)} color="bg-accent-red/60" height="h-2" />
                  </div>
                  <span className="text-[10px] text-gray-500 w-16 text-right">{count - 1} to remove</span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {duplicateCols.filter(c => c.col !== keyCol).length > 0 && (
        <div>
          <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest mb-2">Frequently Repeated Values</div>
          <div className="space-y-2">
            {duplicateCols.filter(c => c.col !== keyCol).slice(0, 5).map(({ col, dups }) => (
              <div key={col} className="panel p-3">
                <div className="text-[11px] font-semibold text-gray-400 mb-2 font-mono">{col}</div>
                <div className="flex flex-wrap gap-1.5">
                  {dups.slice(0, 8).map(({ value, count }) => (
                    <span key={value} className="px-2 py-0.5 rounded bg-surface-700 border border-surface-600 text-[10px] text-gray-400 font-mono">
                      {value} <span className="text-accent-blue">×{count}</span>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {duplicateRows.length === 0 && exactDupCount === 0 && (
        <div className="flex items-center gap-2 p-4 rounded-lg bg-accent-green/10 border border-accent-green/20 text-sm text-accent-green">
          <CheckCircle2 size={16} />
          No duplicate records found — uniqueness is perfect!
        </div>
      )}
    </div>
  )
}

// ── Validity ──────────────────────────────────────────────────────────────────
function ValidityTab({ rows, table }) {
  const rules = useMemo(() => analyzeValidity(rows, table), [rows, table])
  const errViolated  = rules.filter(r => r.severity === 'error'   && r.violations > 0).length
  const warnViolated = rules.filter(r => r.severity === 'warning' && r.violations > 0).length
  const passing      = rules.filter(r => r.violations === 0).length

  return (
    <div className="p-4 space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <div className="panel p-3" style={{ borderLeft: '3px solid #ef4444' }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Error Rules Violated</div>
          <div className="text-3xl font-bold text-accent-red leading-none">{errViolated}</div>
          <div className="text-[10px] text-gray-600 mt-1.5">of {rules.filter(r => r.severity === 'error').length} error rules</div>
        </div>
        <div className="panel p-3" style={{ borderLeft: '3px solid #fb923c' }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Warning Rules Violated</div>
          <div className="text-3xl font-bold text-accent-orange leading-none">{warnViolated}</div>
          <div className="text-[10px] text-gray-600 mt-1.5">of {rules.filter(r => r.severity === 'warning').length} warning rules</div>
        </div>
        <div className="panel p-3" style={{ borderLeft: '3px solid #22c55e' }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Rules Passing</div>
          <div className="text-3xl font-bold text-accent-green leading-none">{passing}</div>
          <div className="text-[10px] text-gray-600 mt-1.5">of {rules.length} total rules</div>
        </div>
      </div>

      <div className="space-y-2">
        {rules.map((rule, i) => {
          const violPct  = parseFloat(rule.pct)
          const barColor = rule.violations === 0 ? 'bg-accent-green' : rule.severity === 'error' ? 'bg-accent-red' : 'bg-accent-orange'
          return (
            <div key={i} className={`panel p-3 ${rule.violations > 0 && rule.severity === 'error' ? 'border-accent-red/30' : rule.violations > 0 ? 'border-accent-orange/30' : ''}`}>
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-gray-200">{rule.name}</span>
                      <span className="font-mono text-[10px] text-accent-blue bg-accent-blue/10 px-1.5 py-0.5 rounded">{rule.col}</span>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {rule.severity === 'error' ? <span className="badge-error">error</span> : <span className="badge-warning">warning</span>}
                      <span className={`text-sm font-bold ${rule.violations > 0 ? (rule.severity === 'error' ? 'text-accent-red' : 'text-accent-orange') : 'text-accent-green'}`}>
                        {rule.violations} violations
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1">
                      <SparkBar pct={violPct} color={barColor} height="h-1.5" />
                    </div>
                    <span className="text-[10px] text-gray-500 flex-shrink-0">{rule.pct}% of rows</span>
                  </div>
                  {rule.examples.length > 0 && (
                    <div className="flex items-center gap-1.5 mt-1.5">
                      <span className="text-[9px] text-gray-600 uppercase tracking-wider">Examples:</span>
                      {rule.examples.map((e, j) => (
                        <span key={j} className="px-1.5 py-0.5 rounded bg-surface-700 border border-surface-600 text-[9px] font-mono text-accent-orange">
                          {e === null ? 'NULL' : String(e)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── Accuracy ──────────────────────────────────────────────────────────────────
function AccuracyTab({ table }) {
  const accuracy = useMemo(() => analyzeAccuracy(table), [table])
  if (accuracy.length === 0) {
    return (
      <div className="p-4">
        <div className="flex items-center gap-3 p-5 rounded-lg bg-accent-green/10 border border-accent-green/30">
          <CheckCircle2 size={20} className="text-accent-green flex-shrink-0" />
          <div>
            <div className="text-sm font-semibold text-accent-green">No accuracy checks applicable</div>
            <div className="text-xs text-gray-500 mt-0.5">The <span className="font-mono">{table}</span> table has no cross-table FK or domain accuracy rules defined.</div>
          </div>
        </div>
      </div>
    )
  }
  const sectionTitle = accuracy.every(a => a.type === 'fk') ? 'Referential Integrity Checks' : 'Data Accuracy Checks'
  return (
    <div className="p-4 space-y-4">
      <div className="text-[10px] font-semibold text-gray-500 uppercase tracking-widest mb-1">{sectionTitle}</div>
      {accuracy.map((a, i) => {
        const passPct = a.total ? ((a.passing / a.total) * 100) : 100
        const isFk    = a.type === 'fk'
        return (
          <div key={i} className="panel p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Target size={14} className="text-accent-blue" />
                <span className="text-xs font-bold text-gray-200 font-mono">{a.check}</span>
              </div>
              <span className={a.failing > 0 ? 'badge-error' : 'badge-success'}>{a.failing > 0 ? `${a.failing} failing` : 'All passing'}</span>
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-[10px]">
                <span className="text-gray-500">Pass rate</span>
                <span className={a.failing > 0 ? 'text-accent-red font-semibold' : 'text-accent-green font-semibold'}>{passPct.toFixed(1)}%</span>
              </div>
              <div className="w-full h-3 rounded-full bg-surface-700 overflow-hidden flex">
                <div className="h-full bg-accent-green/70 transition-all" style={{ width: `${passPct}%` }} />
                <div className="h-full bg-accent-red/70 transition-all" style={{ width: `${100 - passPct}%` }} />
              </div>
              <div className="flex gap-4 text-[10px]">
                <span className="text-accent-green">{a.passing} passing</span>
                <span className="text-accent-red">{a.failing} failing</span>
                <span className="text-gray-600">{a.total} total</span>
              </div>
            </div>
            {a.failing > 0 && (
              <div className="space-y-2">
                <div className="text-[10px] text-gray-500 font-semibold uppercase tracking-wider">
                  {isFk ? 'Orphan customer_ids (not in customers table):' : 'Invalid values detected:'}
                </div>
                <div className="flex gap-1.5 flex-wrap">
                  {a.badValues.map(v => (
                    <span key={v} className="px-2 py-0.5 rounded badge-error font-mono text-[10px]">{v}</span>
                  ))}
                </div>
                <div className="overflow-auto rounded border border-surface-600">
                  <table className="w-full">
                    <thead><tr>
                      <th className="data-header">{isFk ? 'order_id' : 'customer_id'}</th>
                      <th className="data-header">{isFk ? 'customer_id (orphan)' : 'country (invalid)'}</th>
                    </tr></thead>
                    <tbody>
                      {a.examples.map((e, idx) => (
                        <tr key={idx} className="hover:bg-surface-700/30">
                          <td className="data-cell font-mono text-[11px] text-gray-300">{isFk ? e.value : e.customer_id}</td>
                          <td className="data-cell text-accent-red font-semibold font-mono">{isFk ? e.customer_id : e.value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ── Consistency ───────────────────────────────────────────────────────────────
function ConsistencyTab({ rows, table }) {
  const consistency = useMemo(() => analyzeConsistency(rows, table), [rows, table])
  const issues = consistency.filter(c => !c.isConsistent)
  const clean  = consistency.filter(c => c.isConsistent)

  return (
    <div className="p-4 space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <div className="panel p-3" style={{ borderLeft: `3px solid ${issues.length > 0 ? '#ef4444' : '#22c55e'}` }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Inconsistent</div>
          <div className={`text-3xl font-bold leading-none ${issues.length > 0 ? 'text-accent-red' : 'text-accent-green'}`}>{issues.length}</div>
          <div className="text-[10px] text-gray-600 mt-1.5">columns with format variance</div>
        </div>
        <div className="panel p-3" style={{ borderLeft: '3px solid #22c55e' }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Consistent</div>
          <div className="text-3xl font-bold text-accent-green leading-none">{clean.length}</div>
          <div className="text-[10px] text-gray-600 mt-1.5">columns uniform format</div>
        </div>
        <div className="panel p-3" style={{ borderLeft: '3px solid #3b82f6' }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Analyzed</div>
          <div className="text-3xl font-bold text-accent-blue leading-none">{consistency.length}</div>
          <div className="text-[10px] text-gray-600 mt-1.5">columns checked</div>
        </div>
      </div>

      <div className="space-y-3">
        {consistency.map(c => {
          const dominant = c.variants[0]?.count || 1
          return (
            <div key={c.col} className="panel p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-sm font-bold text-gray-200">{c.col}</span>
                  <span className={`text-[10px] font-semibold ${variantColor(c.formatCount)}`}>
                    {c.formatCount} variant{c.formatCount !== 1 ? 's' : ''}
                  </span>
                </div>
                {c.isConsistent
                  ? <span className="badge-success">Consistent</span>
                  : c.formatCount > 3
                    ? <span className="badge-error">High Variance</span>
                    : <span className="badge-warning">Variance</span>}
              </div>
              <div className="space-y-2">
                {c.variants.map(({ format, count }) => {
                  const pct      = Math.round((count / rows.length) * 100)
                  const isDominant = count === dominant
                  const barColor   = isDominant ? 'bg-accent-blue/50' : 'bg-accent-orange/50'
                  return (
                    <div key={format} className="space-y-0.5">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className={`font-mono ${isDominant ? 'text-gray-200' : 'text-accent-orange'}`}>{format}</span>
                        <span className="text-gray-500">{count} rows ({pct}%)</span>
                      </div>
                      <SparkBar pct={pct} color={barColor} height="h-2" />
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ── Standardization ───────────────────────────────────────────────────────────
function StandardizationTab({ rows, table }) {
  const issues = useMemo(() => analyzeStandardization(rows, table), [rows, table])
  if (!issues.length) {
    return (
      <div className="p-4">
        <div className="flex items-center gap-3 p-5 rounded-lg bg-accent-green/10 border border-accent-green/30">
          <CheckCircle2 size={20} className="text-accent-green flex-shrink-0" />
          <div>
            <div className="text-sm font-semibold text-accent-green">All columns follow consistent formats</div>
            <div className="text-xs text-gray-500 mt-0.5">No standardization issues detected for <span className="font-mono">{table}</span>.</div>
          </div>
        </div>
      </div>
    )
  }
  return (
    <div className="p-4 space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="panel p-3" style={{ borderLeft: '3px solid #fb923c' }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Columns Need Fixes</div>
          <div className="text-3xl font-bold text-accent-orange leading-none">{issues.length}</div>
          <div className="text-[10px] text-gray-600 mt-1.5">non-standard columns</div>
        </div>
        <div className="panel p-3" style={{ borderLeft: '3px solid #3b82f6' }}>
          <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Total Rows Affected</div>
          <div className="text-3xl font-bold text-accent-blue leading-none">{issues.reduce((sum, i) => sum + i.rowsAffected, 0)}</div>
          <div className="text-[10px] text-gray-600 mt-1.5">across all columns</div>
        </div>
      </div>

      <div className="space-y-3">
        {issues.map(issue => {
          const affectedPct = rows.length ? ((issue.rowsAffected / rows.length) * 100) : 0
          return (
            <div key={issue.col} className="panel p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-mono text-sm font-bold text-accent-blue">{issue.col}</span>
                    <span className="badge-warning">{issue.variantCount} variants</span>
                  </div>
                  <div className="text-xs text-gray-400">{issue.issue}</div>
                </div>
                <div className="text-right flex-shrink-0">
                  <div className="text-sm font-bold text-accent-orange">{issue.rowsAffected}</div>
                  <div className="text-[10px] text-gray-600">rows affected</div>
                </div>
              </div>

              {/* Affected row bar */}
              <div className="space-y-1">
                <div className="flex justify-between text-[10px]">
                  <span className="text-gray-500">Rows needing fix</span>
                  <span className="text-accent-orange">{affectedPct.toFixed(1)}%</span>
                </div>
                <SparkBar pct={affectedPct} color="bg-accent-orange/60" height="h-2" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-[9px] text-gray-600 uppercase tracking-wider mb-1.5">Variants Found</div>
                  <div className="flex flex-wrap gap-1">
                    {issue.example_values.map((v, i) => (
                      <span key={i} className="px-1.5 py-0.5 rounded bg-surface-700 border border-surface-600 text-[10px] font-mono text-accent-orange">{v}</span>
                    ))}
                    {issue.variantCount > 3 && <span className="text-[10px] text-gray-600">+{issue.variantCount - 3} more</span>}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] text-gray-600 uppercase tracking-wider mb-1.5">Suggested Standard</div>
                  <span className="text-[11px] text-accent-green">{issue.suggested_standard}</span>
                </div>
              </div>
            </div>
          )
        })}
      </div>
      <div className="flex items-center gap-1.5 text-[11px] text-gray-500 mt-1">
        <Info size={11} className="flex-shrink-0" />
        Use the Transformation Workbench to fix these issues. Click "Fix Issues → Transformation" above.
      </div>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
const TABS = [
  { key: 'overview',         label: 'Overview',        icon: Layers        },
  { key: 'profiling',        label: 'Profiling',       icon: Search        },
  { key: 'completeness',     label: 'Completeness',    icon: Database      },
  { key: 'uniqueness',       label: 'Uniqueness',      icon: Copy          },
  { key: 'validity',         label: 'Validity',        icon: AlertTriangle },
  { key: 'accuracy',         label: 'Accuracy',        icon: Target        },
  { key: 'consistency',      label: 'Consistency',     icon: BarChart2     },
  { key: 'standardization',  label: 'Standardization', icon: Hash          },
]

export default function DataQualityReport({ embedded = false, initialTable = 'customers' }) {
  const [table, setTable]   = useState(initialTable)
  const [activeTab, setTab] = useState('overview')
  const navigate            = useNavigate()

  const rows   = useMemo(() => getRows(table), [table])
  const scores = useMemo(() => computeScores(rows, table), [rows, table])

  function downloadPDF() {
    const doc    = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
    const now    = new Date().toLocaleString()
    const M      = 14   // left/right margin
    const PW     = 210  // page width
    const CW     = PW - 2 * M  // content width

    // ── Run all analyses ──────────────────────────────────────────────────────
    const completeness = analyzeCompleteness(rows)
    const uniq         = analyzeUniqueness(rows, table)
    const validity     = analyzeValidity(rows, table)
    const accuracy     = analyzeAccuracy(table)
    const consistency  = analyzeConsistency(rows, table)
    const std          = analyzeStandardization(rows, table)
    const profile      = profileColumns(rows)
    const cols         = Object.keys(rows[0] || {})

    // Build unified findings list
    // SQL helper — produces AlaSQL-compatible queries usable in Data Explorer
    const validitySQL = (v) => {
      if (v.col === 'age'      && v.severity === 'error')   return `SELECT * FROM ${table} WHERE age IS NOT NULL AND (age < 0 OR age > 120)`
      if (v.col === 'email'    && v.severity === 'error')   return `SELECT * FROM ${table} WHERE email IS NOT NULL AND email NOT LIKE '%@%.%'`
      if (v.col === 'name')                                 return `SELECT * FROM ${table} WHERE name IS NULL OR TRIM(name) = ''`
      if (v.col === 'age'      && v.severity === 'warning') return `SELECT * FROM ${table} WHERE age IS NOT NULL AND age <= 0`
      if (v.col === 'country')                              return `SELECT * FROM ${table} WHERE country IS NOT NULL AND LENGTH(TRIM(country)) <> 2`
      if (v.col === 'qty'      && v.severity === 'error')   return `SELECT * FROM ${table} WHERE qty <= 0`
      if (v.col === 'product')                              return `SELECT * FROM ${table} WHERE product IS NULL`
      if (v.col === 'price')                                return `SELECT * FROM ${table} WHERE price LIKE '$%'`
      if (v.col === 'qty'      && v.severity === 'warning') return `SELECT * FROM ${table} WHERE qty = 0`
      if (v.col === 'stock')                                return `SELECT * FROM ${table} WHERE stock < 0`
      if (v.col === 'sku')                                  return `SELECT * FROM ${table} WHERE sku IS NULL`
      if (v.col === 'category')                             return `SELECT * FROM ${table} WHERE category IS NULL`
      return `SELECT * FROM ${table} WHERE ${v.col} IS NOT NULL`
    }

    const findings = []
    completeness.filter(c => c.pct > 0).forEach(c => {
      const cond = c.col === 'name' ? `name IS NULL OR TRIM(name) = ''` : `${c.col} IS NULL`
      findings.push({
        sev: c.pct > 5 ? 'ERROR' : 'WARNING',
        dim: 'Completeness',
        detail: `${c.col}: ${c.missing} missing values (${c.pct.toFixed(1)}% of ${c.total} rows)`,
        sql: `SELECT * FROM ${table} WHERE ${cond}`,
      })
    })
    validity.filter(v => v.violations > 0).forEach(v =>
      findings.push({
        sev: v.severity === 'error' ? 'ERROR' : 'WARNING',
        dim: 'Validity',
        detail: `${v.name}: ${v.violations} rows failing (${v.pct}%)`,
        sql: validitySQL(v),
      })
    )
    if (uniq.duplicateRows.length > 0) {
      const keyColMap = { customers: 'email', orders: 'order_id', products: 'product_id' }
      const ukCol = keyColMap[table] || 'id'
      findings.push({
        sev: 'ERROR',
        dim: 'Uniqueness',
        detail: `${uniq.duplicateRows.length} duplicate key records found`,
        sql: `SELECT ${ukCol}, COUNT(*) AS cnt FROM ${table} WHERE ${ukCol} IS NOT NULL GROUP BY ${ukCol} HAVING COUNT(*) > 1`,
      })
    }
    accuracy.filter(a => a.failing > 0).forEach(a => {
      const sql = table === 'orders'
        ? `SELECT * FROM orders WHERE customer_id NOT IN (SELECT id FROM customers)`
        : `SELECT * FROM ${table} WHERE country IS NOT NULL AND LENGTH(TRIM(country)) <> 2`
      findings.push({ sev: 'ERROR', dim: 'Accuracy', detail: a.finding || `${a.failing} accuracy check failures`, sql })
    })
    consistency.filter(c => !c.isConsistent).forEach(c =>
      findings.push({
        sev: 'WARNING',
        dim: 'Consistency',
        detail: `${c.col}: ${c.formatCount} format variants detected`,
        sql: `SELECT ${c.col}, COUNT(*) AS cnt FROM ${table} WHERE ${c.col} IS NOT NULL GROUP BY ${c.col} ORDER BY cnt DESC`,
      })
    )
    std.forEach(s =>
      findings.push({
        sev: 'INFO',
        dim: 'Standardization',
        detail: `${s.col}: ${s.issue} — ${s.rowsAffected} rows need normalization`,
        sql: `SELECT ${s.col}, COUNT(*) AS cnt FROM ${table} WHERE ${s.col} IS NOT NULL GROUP BY ${s.col} ORDER BY cnt DESC`,
      })
    )
    findings.sort((a, b) => ({ ERROR: 0, WARNING: 1, INFO: 2 }[a.sev] - { ERROR: 0, WARNING: 1, INFO: 2 }[b.sev]))

    const errCount  = findings.filter(f => f.sev === 'ERROR').length
    const warnCount = findings.filter(f => f.sev === 'WARNING').length

    // ── Helpers ───────────────────────────────────────────────────────────────
    const scoreRgb    = s => s >= 80 ? [34, 197, 94] : s >= 60 ? [251, 146, 60] : [239, 68, 68]
    const scoreStatus = s => s >= 80 ? 'Good' : s >= 60 ? 'Needs Attention' : 'Poor'
    const sevRgb      = s => s === 'ERROR' ? [239, 68, 68] : s === 'WARNING' ? [251, 146, 60] : [59, 130, 246]

    const sectionHead = (title, accentRgb, y) => {
      doc.setTextColor(15, 23, 42)
      doc.setFontSize(11)
      doc.setFont('helvetica', 'bold')
      doc.text(title, M, y)
      doc.setFillColor(...accentRgb)
      doc.rect(M, y + 1.2, title.length * 1.9, 0.6, 'F')
      return y + 5
    }

    // ── PAGE 1 ────────────────────────────────────────────────────────────────
    // Header band
    doc.setFillColor(15, 23, 42)
    doc.rect(0, 0, PW, 34, 'F')
    doc.setFillColor(30, 64, 175)
    doc.rect(0, 34, PW, 2, 'F')
    doc.setTextColor(255, 255, 255)
    doc.setFontSize(18)
    doc.setFont('helvetica', 'bold')
    doc.text('Data Quality Report', M, 15)
    doc.setFontSize(9)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(148, 163, 184)
    doc.text(`Table: ${table}  ·  ${rows.length} rows  ·  ${cols.length} columns  ·  Generated: ${now}`, M, 24)
    doc.text('DataQA Studio — Quality Analysis', M, 30)

    let y = 46

    // Executive Summary boxes
    y = sectionHead('EXECUTIVE SUMMARY', [30, 64, 175], y)
    const bW = (CW - 9) / 4
    const bH = 22
    const boxes = [
      { label: 'Overall Score',    value: `${scores.overall}%`, rgb: scoreRgb(scores.overall) },
      { label: 'Critical Issues',  value: String(errCount),     rgb: errCount  > 0 ? [239, 68, 68] : [34, 197, 94] },
      { label: 'Warnings',         value: String(warnCount),    rgb: warnCount > 0 ? [251, 146, 60] : [34, 197, 94] },
      { label: 'Rows Analyzed',    value: String(rows.length),  rgb: [59, 130, 246] },
    ]
    boxes.forEach((b, i) => {
      const x = M + i * (bW + 3)
      doc.setFillColor(248, 250, 252); doc.setDrawColor(226, 232, 240)
      doc.rect(x, y, bW, bH, 'FD')
      doc.setFillColor(...b.rgb); doc.rect(x, y, 2.5, bH, 'F')
      doc.setTextColor(...b.rgb); doc.setFontSize(15); doc.setFont('helvetica', 'bold')
      doc.text(b.value, x + 7, y + 10)
      doc.setTextColor(100, 116, 139); doc.setFontSize(7); doc.setFont('helvetica', 'normal')
      doc.text(b.label.toUpperCase(), x + 7, y + 17)
    })
    y += bH + 10

    // Quality Dimensions table
    y = sectionHead('QUALITY DIMENSIONS', [30, 64, 175], y)
    const totalMissingCells = completeness.reduce((s, c) => s + c.missing, 0)
    const colsWithGaps      = completeness.filter(c => c.missing > 0).length
    const dimDefs = [
      { label: 'Completeness',    key: 'completeness',    detail: totalMissingCells > 0 ? `${totalMissingCells} missing cells across ${colsWithGaps} of ${cols.length} columns` : 'All cells populated' },
      { label: 'Uniqueness',      key: 'uniqueness',      detail: uniq.duplicateRows.length > 0 ? `${uniq.duplicateRows.length} duplicate key records` : 'No duplicate keys found' },
      { label: 'Validity',        key: 'validity',        detail: `${validity.filter(v => v.violations > 0 && v.severity === 'error').length} of ${validity.filter(v => v.severity === 'error').length} error rules violated` },
      { label: 'Accuracy',        key: 'accuracy',        detail: accuracy.length > 0 ? (accuracy[0].failing > 0 ? accuracy[0].finding : 'All accuracy checks passed') : 'No accuracy checks applicable' },
      { label: 'Consistency',     key: 'consistency',     detail: `${consistency.filter(c => !c.isConsistent).length} of ${consistency.length} columns have format variance` },
      { label: 'Standardization', key: 'standardization', detail: `${std.length} column${std.length !== 1 ? 's' : ''} require normalization` },
    ]
    autoTable(doc, {
      startY: y, margin: { left: M, right: M },
      head: [['Dimension', 'Score', 'Status', 'Key Finding']],
      body: dimDefs.map(d => {
        const s = scores[d.key]
        return [
          { content: d.label,         styles: { fontStyle: 'bold' } },
          { content: `${s}%`,         styles: { fontStyle: 'bold', textColor: scoreRgb(s), halign: 'center' } },
          { content: scoreStatus(s),  styles: { textColor: scoreRgb(s), halign: 'center' } },
          { content: d.detail,        styles: { textColor: [71, 85, 105] } },
        ]
      }),
      headStyles: { fillColor: [30, 64, 175], textColor: 255, fontStyle: 'bold', fontSize: 9 },
      styles: { fontSize: 9, cellPadding: 3.5 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: { 0: { cellWidth: 32 }, 1: { cellWidth: 18 }, 2: { cellWidth: 32 } },
    })
    y = doc.lastAutoTable.finalY + 10

    // Critical Findings
    if (findings.length > 0) {
      if (y > 228) { doc.addPage(); y = 20 }
      y = sectionHead('CRITICAL FINDINGS', [239, 68, 68], y)
      autoTable(doc, {
        startY: y, margin: { left: M, right: M },
        head: [['Severity', 'Dimension', 'Finding', 'SQL Query']],
        body: findings.map(f => [
          { content: f.sev,  styles: { textColor: sevRgb(f.sev), fontStyle: 'bold', halign: 'center' } },
          { content: f.dim,  styles: { fontStyle: 'bold', textColor: [30, 64, 175] } },
          f.detail,
          { content: f.sql || '—', styles: { fontSize: 6.5, font: 'courier', textColor: [30, 64, 175] } },
        ]),
        headStyles: { fillColor: [51, 65, 85], textColor: 255, fontStyle: 'bold', fontSize: 9 },
        styles: { fontSize: 8.5, cellPadding: 3 },
        alternateRowStyles: { fillColor: [254, 252, 232] },
        columnStyles: { 0: { cellWidth: 20 }, 1: { cellWidth: 26 }, 2: { cellWidth: 52 } },
      })
    }

    // ── PAGE 2 ────────────────────────────────────────────────────────────────
    doc.addPage()
    doc.setFillColor(15, 23, 42); doc.rect(0, 0, PW, 12, 'F')
    doc.setTextColor(148, 163, 184); doc.setFontSize(8); doc.setFont('helvetica', 'normal')
    doc.text(`DataQA Studio — ${table} — ${now}`, M, 8)
    doc.text('Page 2: Column Analysis', 145, 8)
    y = 20

    // Completeness Analysis
    y = sectionHead('COMPLETENESS ANALYSIS', [30, 64, 175], y)
    autoTable(doc, {
      startY: y, margin: { left: M, right: M },
      head: [['Column', 'Total', 'NULLs', 'Blanks', 'Missing', '% Missing', 'Status']],
      body: completeness.map(c => [
        { content: c.col,   styles: { fontStyle: 'bold', textColor: [30, 64, 175] } },
        { content: c.total, styles: { halign: 'center' } },
        { content: c.nulls,   styles: { halign: 'center', textColor: c.nulls  > 0 ? [239, 68, 68] : [71, 85, 105] } },
        { content: c.blanks,  styles: { halign: 'center', textColor: c.blanks > 0 ? [251, 146, 60] : [71, 85, 105] } },
        { content: c.missing, styles: { halign: 'center', fontStyle: c.missing > 0 ? 'bold' : 'normal', textColor: c.missing > 0 ? [239, 68, 68] : [71, 85, 105] } },
        { content: `${c.pct.toFixed(1)}%`, styles: { halign: 'center', fontStyle: 'bold', textColor: c.pct > 5 ? [239, 68, 68] : c.pct > 0 ? [251, 146, 60] : [34, 197, 94] } },
        { content: c.missing === 0 ? 'Complete' : c.pct > 5 ? 'Critical' : 'Partial', styles: { halign: 'center', fontStyle: 'bold', textColor: c.missing === 0 ? [34, 197, 94] : c.pct > 5 ? [239, 68, 68] : [251, 146, 60] } },
      ]),
      headStyles: { fillColor: [30, 64, 175], textColor: 255, fontStyle: 'bold', fontSize: 8 },
      styles: { fontSize: 8.5, cellPadding: 3 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: { 1: { halign: 'center' }, 2: { halign: 'center' }, 3: { halign: 'center' }, 4: { halign: 'center' }, 5: { halign: 'center' }, 6: { halign: 'center' } },
    })
    y = doc.lastAutoTable.finalY + 10

    // Validity Rules
    if (validity.length > 0) {
      if (y > 228) { doc.addPage(); y = 20 }
      y = sectionHead('VALIDITY RULES', [51, 65, 85], y)
      autoTable(doc, {
        startY: y, margin: { left: M, right: M },
        head: [['Rule', 'Column', 'Severity', 'Violations', '% Rows', 'Result', 'Example Bad Values']],
        body: validity.map(r => [
          r.name,
          { content: r.col, styles: { fontStyle: 'bold', textColor: [30, 64, 175] } },
          { content: r.severity.toUpperCase(), styles: { halign: 'center', fontStyle: 'bold', textColor: r.severity === 'error' ? [239, 68, 68] : [251, 146, 60] } },
          { content: r.violations, styles: { halign: 'center', fontStyle: 'bold', textColor: r.violations > 0 ? [239, 68, 68] : [34, 197, 94] } },
          { content: `${r.pct}%`, styles: { halign: 'center', textColor: parseFloat(r.pct) > 0 ? [239, 68, 68] : [34, 197, 94] } },
          { content: r.violations === 0 ? 'PASS' : 'FAIL', styles: { halign: 'center', fontStyle: 'bold', textColor: r.violations === 0 ? [34, 197, 94] : [239, 68, 68] } },
          r.examples.length ? r.examples.map(e => e === null ? 'NULL' : String(e)).join(', ') : '—',
        ]),
        headStyles: { fillColor: [51, 65, 85], textColor: 255, fontStyle: 'bold', fontSize: 8 },
        styles: { fontSize: 8.5, cellPadding: 3 },
        alternateRowStyles: { fillColor: [248, 250, 252] },
      })
    }

    // ── PAGE 3 ────────────────────────────────────────────────────────────────
    doc.addPage()
    doc.setFillColor(15, 23, 42); doc.rect(0, 0, PW, 12, 'F')
    doc.setTextColor(148, 163, 184); doc.setFontSize(8); doc.setFont('helvetica', 'normal')
    doc.text(`DataQA Studio — ${table} — ${now}`, M, 8)
    doc.text('Page 3: Consistency & Column Profile', 118, 8)
    y = 20

    // Consistency Analysis
    if (consistency.length > 0) {
      y = sectionHead('CONSISTENCY ANALYSIS', [30, 64, 175], y)
      autoTable(doc, {
        startY: y, margin: { left: M, right: M },
        head: [['Column', 'Variants', 'Dominant Format', 'Count', 'Other Formats (count)', 'Status']],
        body: consistency.map(c => {
          const dom = c.variants[0]
          const others = c.variants.slice(1).map(v => `${v.format} (×${v.count})`).join('; ')
          return [
            { content: c.col,     styles: { fontStyle: 'bold', textColor: [30, 64, 175] } },
            { content: c.formatCount, styles: { halign: 'center', fontStyle: 'bold', textColor: c.formatCount > 1 ? [239, 68, 68] : [34, 197, 94] } },
            { content: dom?.format || '—' },
            { content: dom?.count ?? 0, styles: { halign: 'center' } },
            { content: others || '—', styles: { textColor: [251, 146, 60], fontSize: 7.5 } },
            { content: c.isConsistent ? 'OK' : c.formatCount > 3 ? 'HIGH' : 'WARN', styles: { halign: 'center', fontStyle: 'bold', textColor: c.isConsistent ? [34, 197, 94] : c.formatCount > 3 ? [239, 68, 68] : [251, 146, 60] } },
          ]
        }),
        headStyles: { fillColor: [30, 64, 175], textColor: 255, fontStyle: 'bold', fontSize: 8 },
        styles: { fontSize: 8.5, cellPadding: 3 },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: {
          0: { cellWidth: 24 },
          1: { halign: 'center', cellWidth: 22 },
          2: { cellWidth: 34 },
          3: { halign: 'center', cellWidth: 16 },
          5: { halign: 'center', cellWidth: 20 },
        },
      })
      y = doc.lastAutoTable.finalY + 10
    }

    // Standardization Recommendations
    if (std.length > 0) {
      if (y > 228) { doc.addPage(); y = 20 }
      y = sectionHead('STANDARDIZATION RECOMMENDATIONS', [180, 83, 9], y)
      autoTable(doc, {
        startY: y, margin: { left: M, right: M },
        head: [['Column', 'Issue', 'Variants', 'Rows Affected', '% of Total', 'Recommended Standard']],
        body: std.map(s => [
          { content: s.col, styles: { fontStyle: 'bold', textColor: [30, 64, 175] } },
          s.issue,
          { content: s.variantCount, styles: { halign: 'center', textColor: [251, 146, 60], fontStyle: 'bold' } },
          { content: s.rowsAffected, styles: { halign: 'center', textColor: [251, 146, 60], fontStyle: 'bold' } },
          { content: rows.length ? `${((s.rowsAffected / rows.length) * 100).toFixed(1)}%` : '0%', styles: { halign: 'center' } },
          { content: s.suggested_standard, styles: { textColor: [34, 197, 94] } },
        ]),
        headStyles: { fillColor: [180, 83, 9], textColor: 255, fontStyle: 'bold', fontSize: 8 },
        styles: { fontSize: 8.5, cellPadding: 3 },
        alternateRowStyles: { fillColor: [254, 252, 232] },
        columnStyles: {
          0: { cellWidth: 24 },
          1: { cellWidth: 48 },
          2: { halign: 'center', cellWidth: 22 },
          3: { halign: 'center', cellWidth: 30 },
          4: { halign: 'center', cellWidth: 20 },
        },
      })
      y = doc.lastAutoTable.finalY + 10
    }

    // Column Profile
    if (y > 218) { doc.addPage(); y = 20 }
    y = sectionHead('COLUMN PROFILE', [15, 23, 42], y)
    autoTable(doc, {
      startY: y, margin: { left: M, right: M },
      head: [['Column', 'Type', 'Total', 'NULL%', 'Unique%', 'Min', 'Max', 'Avg', 'Sample Values']],
      body: profile.map(p => [
        { content: p.col, styles: { fontStyle: 'bold', textColor: [30, 64, 175] } },
        { content: p.isNumeric ? 'numeric' : 'text', styles: { halign: 'center', textColor: p.isNumeric ? [126, 34, 206] : [29, 78, 216], fontSize: 7 } },
        { content: p.total, styles: { halign: 'center' } },
        { content: `${p.nullPct}%`, styles: { halign: 'center', fontStyle: 'bold', textColor: parseFloat(p.nullPct) > 5 ? [239, 68, 68] : parseFloat(p.nullPct) > 0 ? [251, 146, 60] : [34, 197, 94] } },
        { content: `${p.uniquePct}%`, styles: { halign: 'center' } },
        { content: p.min ?? '—', styles: { halign: 'center', fontSize: 7.5 } },
        { content: p.max ?? '—', styles: { halign: 'center', fontSize: 7.5 } },
        { content: p.avg ?? '—', styles: { halign: 'center', fontSize: 7.5 } },
        { content: p.samples.map(s => s.length > 10 ? s.slice(0, 10) + '…' : s).join(', '), styles: { fontSize: 7.5, textColor: [71, 85, 105] } },
      ]),
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold', fontSize: 8 },
      styles: { fontSize: 8.5, cellPadding: 2 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: { 0: { cellWidth: 22 }, 1: { cellWidth: 15 }, 2: { cellWidth: 13 }, 3: { cellWidth: 15 }, 4: { cellWidth: 17 }, 5: { cellWidth: 13 }, 6: { cellWidth: 13 }, 7: { cellWidth: 13 } },
    })

    // Footer on every page
    const pageCount = doc.getNumberOfPages()
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i)
      doc.setFillColor(15, 23, 42); doc.rect(0, 287, PW, 10, 'F')
      doc.setTextColor(148, 163, 184); doc.setFontSize(7); doc.setFont('helvetica', 'normal')
      doc.text('DataQA Studio  ·  Confidential — Internal Use Only', M, 293)
      doc.text(`Page ${i} of ${pageCount}`, PW - M, 293, { align: 'right' })
    }

    doc.save(`data-quality-report-${table}-${Date.now()}.pdf`)
  }

  const tableSelect = (
    <select value={table} onChange={e => setTable(e.target.value)}
      className="bg-surface-700 border border-surface-600 rounded px-2 py-1.5 text-xs text-gray-300 focus:outline-none focus:border-accent-blue/50">
      <option value="customers">customers ({SOURCE_CUSTOMERS.length} rows)</option>
      <option value="orders">orders ({SOURCE_ORDERS.length} rows)</option>
      <option value="products">products ({SOURCE_PRODUCTS.length} rows)</option>
    </select>
  )

  return (
    <div className="flex flex-col h-full gap-3">
      {!embedded && (
        <div className="panel p-4 flex-shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-md bg-accent-blue/20 border border-accent-blue/30 flex items-center justify-center">
                <ShieldCheck size={16} className="text-accent-blue" />
              </div>
              <div>
                <div className="text-sm font-bold text-white">Data Quality Report</div>
                <div className="text-[11px] text-gray-500">8 quality dimensions · source data analysis</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {tableSelect}
              <button onClick={downloadPDF} className="btn-ghost text-xs">
                <FileDown size={12} /> Download PDF
              </button>
              <button onClick={() => navigate('/transform')} className="btn-primary">
                <Wand2 size={12} /> Fix Issues → Transformation
              </button>
            </div>
          </div>
        </div>
      )}
      {embedded && (
        <div className="flex items-center gap-2 flex-shrink-0">
          {tableSelect}
          <button onClick={downloadPDF} className="btn-ghost text-xs ml-auto">
            <FileDown size={12} /> Download PDF
          </button>
        </div>
      )}

      {/* Score banner with rings */}
      <ScoreBanner scores={scores} onTabChange={setTab} />

      {/* Tabs + content */}
      <div className="panel flex flex-col flex-1 min-h-0">
        <div className="flex border-b border-surface-600 overflow-x-auto flex-shrink-0">
          {TABS.map(({ key, label, icon: Icon }) => (
            <button key={key} onClick={() => setTab(key)}
              className={`flex items-center gap-1.5 whitespace-nowrap ${activeTab === key ? 'tab-active' : 'tab-inactive'}`}>
              <Icon size={11} />
              {label}
            </button>
          ))}
        </div>
        <div className="flex-1 overflow-y-auto">
          {activeTab === 'overview'        && <OverviewTab        table={table} rows={rows} scores={scores} onTabChange={setTab} />}
          {activeTab === 'profiling'       && <ProfilingTab       rows={rows} />}
          {activeTab === 'completeness'    && <CompletenessTab    rows={rows} />}
          {activeTab === 'uniqueness'      && <UniquenessTab      rows={rows} table={table} />}
          {activeTab === 'validity'        && <ValidityTab        rows={rows} table={table} />}
          {activeTab === 'accuracy'        && <AccuracyTab        table={table} />}
          {activeTab === 'consistency'     && <ConsistencyTab     rows={rows} table={table} />}
          {activeTab === 'standardization' && <StandardizationTab rows={rows} table={table} />}
        </div>
      </div>
    </div>
  )
}
