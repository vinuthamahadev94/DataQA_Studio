import { useState, useRef } from 'react'
import * as XLSX from 'xlsx'
import { Upload, FileSpreadsheet, X, ArrowRight, RefreshCw, Zap, CheckCircle2 } from 'lucide-react'

// ── Parsers ───────────────────────────────────────────────────────────────────

function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/)
  if (lines.length < 2) return { columns: [], rows: [] }
  const split = line => {
    const vals = []; let inQ = false, cur = ''
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (ch === '"') { if (inQ && line[i+1] === '"') { cur += '"'; i++ } else inQ = !inQ }
      else if (ch === ',' && !inQ) { vals.push(cur.trim()); cur = '' }
      else cur += ch
    }
    vals.push(cur.trim()); return vals
  }
  const columns = split(lines[0]).map(c => c.replace(/^"|"$/g, ''))
  const rows = lines.slice(1).filter(l => l.trim()).map(line => {
    const vals = split(line); const row = {}
    columns.forEach((col, i) => { row[col] = vals[i] ?? '' })
    return row
  })
  return { columns, rows }
}

function parseExcel(buffer) {
  const wb = XLSX.read(buffer, { type: 'array' })
  const ws = wb.Sheets[wb.SheetNames[0]]
  const data = XLSX.utils.sheet_to_json(ws, { defval: '' })
  if (!data.length) return { columns: [], rows: [] }
  const columns = Object.keys(data[0])
  const rows = data.map(r => {
    const row = {}
    columns.forEach(c => { row[c] = String(r[c] ?? '') })
    return row
  })
  return { columns, rows }
}

async function parseFile(file) {
  const ext = file.name.split('.').pop().toLowerCase()
  if (ext === 'csv') return parseCSV(await file.text())
  if (['xlsx', 'xls'].includes(ext)) return parseExcel(await file.arrayBuffer())
  throw new Error('Unsupported format — use .csv, .xlsx, or .xls')
}

function detectKeyColumn(columns) {
  for (const e of ['id', 'ID', 'Id']) if (columns.includes(e)) return e
  return columns.find(c => /id$/i.test(c)) || columns[0]
}

// ── Comparison ────────────────────────────────────────────────────────────────

function compare(src, tgt, keyCol) {
  const srcMap = new Map(src.rows.map(r => [String(r[keyCol] ?? ''), r]))
  const tgtMap = new Map(tgt.rows.map(r => [String(r[keyCol] ?? ''), r]))

  const onlyInSrc  = []
  const onlyInTgt  = []
  const mismatches = [] // rows present in both but with differing values

  for (const [key, srcRow] of srcMap) {
    if (!tgtMap.has(key)) {
      onlyInSrc.push(srcRow)
    } else {
      const tgtRow = tgtMap.get(key)
      const diffs = src.columns
        .filter(col => String(srcRow[col] ?? '') !== String(tgtRow[col] ?? ''))
        .map(col => ({ col, src: String(srcRow[col] ?? ''), tgt: String(tgtRow[col] ?? '') }))
      if (diffs.length) mismatches.push({ key, diffs })
    }
  }

  for (const [key, tgtRow] of tgtMap) {
    if (!srcMap.has(key)) onlyInTgt.push(tgtRow)
  }

  const matched = srcMap.size - onlyInSrc.length - mismatches.length

  return {
    srcTotal: src.rows.length,
    tgtTotal: tgt.rows.length,
    matched,
    onlyInSrc,
    onlyInTgt,
    mismatches,
  }
}

// ── Drop zone ─────────────────────────────────────────────────────────────────

function DropZone({ label, accent, file, onFile, onClear }) {
  const ref  = useRef()
  const [drag, setDrag] = useState(false)
  const color = accent === 'blue' ? 'accent-blue' : 'accent-green'

  if (file?.parsed || file?.error) {
    return (
      <div className={`panel border border-${color}/30 bg-${color}/5 p-4 flex flex-col gap-2`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet size={14} className={`text-${color}`} />
            <div>
              <div className={`text-[10px] font-semibold uppercase tracking-wider text-${color}`}>{label}</div>
              <div className="text-[11px] text-gray-300 font-mono mt-0.5 truncate max-w-[220px]">{file.name}</div>
            </div>
          </div>
          <button onClick={onClear} className="text-gray-600 hover:text-accent-red transition-colors">
            <X size={13} />
          </button>
        </div>
        {file.error && <div className="text-[11px] text-accent-red">{file.error}</div>}
        {file.parsed && (
          <div className="text-[11px] text-gray-400">
            <span className="text-white font-semibold">{file.parsed.rows.length.toLocaleString()}</span> records &nbsp;·&nbsp;
            <span className="text-white font-semibold">{file.parsed.columns.length}</span> columns
          </div>
        )}
      </div>
    )
  }

  return (
    <div
      className={`border-2 border-dashed rounded-xl p-8 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors
        ${drag ? `border-${color} bg-${color}/5` : `border-surface-500 hover:border-${color}/50`}`}
      onDragOver={e => { e.preventDefault(); setDrag(true) }}
      onDragLeave={() => setDrag(false)}
      onDrop={e => { e.preventDefault(); setDrag(false); e.dataTransfer.files[0] && onFile(e.dataTransfer.files[0]) }}
      onClick={() => ref.current?.click()}
    >
      <input ref={ref} type="file" accept=".csv,.xlsx,.xls" className="hidden"
        onChange={e => e.target.files[0] && onFile(e.target.files[0])} />
      <Upload size={20} className={`text-${color}`} />
      <div className="text-center">
        <div className={`text-xs font-semibold text-${color}`}>{label}</div>
        <div className="text-[11px] text-gray-500 mt-0.5">Drop .csv or .xlsx here, or click to browse</div>
      </div>
    </div>
  )
}

// ── Result tables ─────────────────────────────────────────────────────────────

function FlatTable({ rows, columns, emptyText }) {
  if (!rows.length) return (
    <div className="flex flex-col items-center justify-center py-10 gap-2">
      <CheckCircle2 size={18} className="text-accent-green/50" />
      <span className="text-[12px] text-gray-500">{emptyText}</span>
    </div>
  )
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[11px]">
        <thead>
          <tr className="border-b border-surface-600">
            {columns.map(c => (
              <th key={c} className="text-left py-2 px-3 text-[10px] text-gray-500 font-medium whitespace-nowrap">{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-surface-700/40 hover:bg-surface-700/30 transition-colors">
              {columns.map(c => (
                <td key={c} className="py-1.5 px-3 font-mono text-gray-300 whitespace-nowrap">
                  {row[c] === '' || row[c] == null ? <span className="text-gray-600 italic">—</span> : row[c]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function MismatchTable({ mismatches, keyCol, emptyText }) {
  if (!mismatches.length) return (
    <div className="flex flex-col items-center justify-center py-10 gap-2">
      <CheckCircle2 size={18} className="text-accent-green/50" />
      <span className="text-[12px] text-gray-500">{emptyText}</span>
    </div>
  )

  // Flatten: one row per differing cell
  const flatRows = mismatches.flatMap(({ key, diffs }) =>
    diffs.map((d, i) => ({ key: i === 0 ? key : '', col: d.col, src: d.src, tgt: d.tgt, _rowspan: i === 0 ? diffs.length : 0 }))
  )

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[11px]">
        <thead>
          <tr className="border-b border-surface-600">
            <th className="text-left py-2 px-3 text-[10px] text-gray-500 font-medium whitespace-nowrap">{keyCol}</th>
            <th className="text-left py-2 px-3 text-[10px] text-gray-500 font-medium whitespace-nowrap">Column</th>
            <th className="text-left py-2 px-3 text-[10px] text-gray-500 font-medium whitespace-nowrap">Source value</th>
            <th className="py-2 px-1 w-6" />
            <th className="text-left py-2 px-3 text-[10px] text-gray-500 font-medium whitespace-nowrap">Target value</th>
          </tr>
        </thead>
        <tbody>
          {flatRows.map((row, i) => (
            <tr key={i} className="border-b border-surface-700/40 hover:bg-surface-700/30 transition-colors">
              <td className="py-1.5 px-3 font-mono text-gray-400 whitespace-nowrap align-top">
                {row.key || ''}
              </td>
              <td className="py-1.5 px-3 font-mono text-gray-300 whitespace-nowrap">{row.col}</td>
              <td className="py-1.5 px-3 whitespace-nowrap">
                <span className="font-mono px-1.5 py-0.5 rounded bg-accent-red/10 text-accent-red/80">{row.src || <span className="italic text-gray-600">empty</span>}</span>
              </td>
              <td className="py-1.5 px-1 text-gray-600 text-center"><ArrowRight size={10} /></td>
              <td className="py-1.5 px-3 whitespace-nowrap">
                <span className="font-mono px-1.5 py-0.5 rounded bg-accent-green/10 text-accent-green/80">{row.tgt || <span className="italic text-gray-600">empty</span>}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// ── Main ──────────────────────────────────────────────────────────────────────

export default function FileCompare() {
  const [src,    setSrc]    = useState(null)
  const [tgt,    setTgt]    = useState(null)
  const [keyCol, setKeyCol] = useState('')
  const [result, setResult] = useState(null)
  const [tab,    setTab]    = useState('mismatch')
  const [busy,   setBusy]   = useState(false)
  const [loadingSamples, setLoadingSamples] = useState(false)

  const load = async (raw, setSide) => {
    setSide({ name: raw.name, parsed: null, error: null })
    try {
      const parsed = await parseFile(raw)
      setSide({ name: raw.name, parsed, error: null })
      return parsed
    } catch (e) {
      setSide({ name: raw.name, parsed: null, error: e.message })
      return null
    }
  }

  const handleSrc = async f => { setResult(null); const p = await load(f, setSrc); if (p) setKeyCol(detectKeyColumn(p.columns)) }
  const handleTgt = async f => { setResult(null); await load(f, setTgt) }

  const handleLoadSamples = async () => {
    setLoadingSamples(true); setResult(null)
    try {
      const [b3, b4] = await Promise.all([
        fetch('/sample-files/ar_aging_epicor_instance3.xlsx').then(r => r.arrayBuffer()),
        fetch('/sample-files/ar_aging_epicor_instance4.xlsx').then(r => r.arrayBuffer()),
      ])
      const p3 = parseExcel(b3), p4 = parseExcel(b4)
      setSrc({ name: 'ar_aging_epicor_instance3.xlsx', parsed: p3, error: null })
      setTgt({ name: 'ar_aging_epicor_instance4.xlsx', parsed: p4, error: null })
      setKeyCol(detectKeyColumn(p3.columns))
    } catch (e) { console.error(e) }
    finally { setLoadingSamples(false) }
  }

  const handleCompare = () => {
    if (!src?.parsed || !tgt?.parsed || !keyCol) return
    setBusy(true)
    setTimeout(() => {
      const r = compare(src.parsed, tgt.parsed, keyCol)
      setResult(r)
      setTab(r.mismatches.length ? 'mismatch' : r.onlyInSrc.length ? 'missing' : 'extra')
      setBusy(false)
    }, 120)
  }

  const bothReady = src?.parsed && tgt?.parsed

  return (
    <div className="flex flex-col gap-4 h-full overflow-y-auto">

      {/* Sample files banner */}
      {!src && !tgt && (
        <div className="flex items-center justify-between px-4 py-3 rounded-xl border border-accent-blue/20 bg-accent-blue/5">
          <div className="flex items-center gap-2.5">
            <Zap size={14} className="text-accent-blue flex-shrink-0" />
            <div>
              <div className="text-xs font-semibold text-white">Load sample files</div>
              <div className="text-[11px] text-gray-400">AR aging — Epicor Instance 3 vs Instance 4</div>
            </div>
          </div>
          <button onClick={handleLoadSamples} disabled={loadingSamples} className="btn-primary flex-shrink-0">
            {loadingSamples
              ? <><RefreshCw size={12} className="animate-spin" /> Loading…</>
              : <><Zap size={12} /> Load Sample Files</>}
          </button>
        </div>
      )}

      {/* Upload zones */}
      <div className="grid grid-cols-2 gap-4">
        <DropZone label="SOURCE FILE" accent="blue"  file={src} onFile={handleSrc} onClear={() => { setSrc(null); setResult(null) }} />
        <DropZone label="TARGET FILE" accent="green" file={tgt} onFile={handleTgt} onClear={() => { setTgt(null); setResult(null) }} />
      </div>

      {/* Key column + compare */}
      {bothReady && (
        <div className="panel flex flex-wrap items-center gap-4 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-gray-400">Match rows by:</span>
            <select
              value={keyCol}
              onChange={e => setKeyCol(e.target.value)}
              className="bg-surface-700 border border-surface-500 rounded px-2.5 py-1 text-xs text-gray-200 focus:outline-none focus:border-accent-blue/50"
            >
              {src.parsed.columns.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <button onClick={handleCompare} disabled={busy} className="btn-primary">
            {busy
              ? <><RefreshCw size={12} className="animate-spin" /> Comparing…</>
              : <><ArrowRight size={12} /> Compare</>}
          </button>
        </div>
      )}

      {/* Results */}
      {result && (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-5 gap-3">
            <SummaryCard label="Source records" value={result.srcTotal} color="blue" />
            <SummaryCard label="Target records" value={result.tgtTotal} color="green" />
            <SummaryCard label="Exact matches"  value={result.matched}  color="teal" />
            <SummaryCard label="Value mismatches" value={result.mismatches.length}
              color={result.mismatches.length > 0 ? 'orange' : 'teal'} />
            <SummaryCard label="Missing / Extra"
              value={result.onlyInSrc.length + result.onlyInTgt.length}
              color={result.onlyInSrc.length + result.onlyInTgt.length > 0 ? 'red' : 'teal'} />
          </div>

          {/* Diff tabs */}
          <div className="panel flex flex-col" style={{ minHeight: 320 }}>
            <div className="flex border-b border-surface-600 flex-shrink-0">
              <TabBtn id="mismatch" active={tab} setTab={setTab}
                label="Value Mismatches" count={result.mismatches.length} badgeColor="bg-accent-orange/20 text-accent-orange" />
              <TabBtn id="missing" active={tab} setTab={setTab}
                label="Missing from Target" count={result.onlyInSrc.length} badgeColor="bg-accent-red/20 text-accent-red" />
              <TabBtn id="extra" active={tab} setTab={setTab}
                label="Extra in Target" count={result.onlyInTgt.length} badgeColor="bg-accent-yellow/20 text-accent-yellow" />
            </div>
            <div className="flex-1 overflow-auto p-3">
              {tab === 'mismatch' && (
                <MismatchTable
                  mismatches={result.mismatches}
                  keyCol={keyCol}
                  emptyText="No value mismatches — all matched rows are identical." />
              )}
              {tab === 'missing' && (
                <FlatTable rows={result.onlyInSrc} columns={src.parsed.columns}
                  emptyText="All source records are present in the target file." />
              )}
              {tab === 'extra' && (
                <FlatTable rows={result.onlyInTgt} columns={tgt.parsed.columns}
                  emptyText="No extra records found in the target file." />
              )}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function SummaryCard({ label, value, color }) {
  const colors = {
    blue:   { text: 'text-accent-blue',   card: 'bg-accent-blue/10   border-accent-blue/20'   },
    green:  { text: 'text-accent-green',  card: 'bg-accent-green/10  border-accent-green/20'  },
    teal:   { text: 'text-accent-teal',   card: 'bg-accent-teal/10   border-accent-teal/20'   },
    orange: { text: 'text-accent-orange', card: 'bg-accent-orange/10 border-accent-orange/20' },
    red:    { text: 'text-accent-red',    card: 'bg-accent-red/10    border-accent-red/20'    },
  }
  const c = colors[color] || colors.blue
  return (
    <div className={`rounded-xl border px-4 py-3 flex flex-col gap-1 ${c.card}`}>
      <div className={`text-2xl font-bold ${c.text}`}>{value.toLocaleString()}</div>
      <div className="text-[11px] text-gray-400">{label}</div>
    </div>
  )
}

function TabBtn({ id, active, setTab, label, count, badgeColor }) {
  return (
    <button onClick={() => setTab(id)} className={active === id ? 'tab-active' : 'tab-inactive'}>
      {label}
      {count > 0 && (
        <span className={`ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] ${badgeColor}`}>{count}</span>
      )}
    </button>
  )
}
