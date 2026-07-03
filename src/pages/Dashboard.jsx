import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import alasql from 'alasql'
import {
  ChevronRight, ChevronDown, Table2, KeyRound, Hash,
  AlertCircle, AlertTriangle, CheckCircle2, ArrowRight,
  Database, Eye, Wand2, Play, Terminal, Trash2, ShieldCheck,
} from 'lucide-react'
import {
  SOURCE_SCHEMA, SOURCE_CUSTOMERS, SOURCE_ORDERS, SOURCE_PRODUCTS,
  DATA_QUALITY_ISSUES, CUSTOMER_HIGHLIGHTS, ORDER_HIGHLIGHTS, PRODUCT_HIGHLIGHTS,
  getTargetDB, saveTargetTable, saveTargetSchema, getTargetSchemas, deleteTargetTable,
} from '../data/mockData'
import DataTable from '../components/DataTable'
import DataQualityReport from './DataQualityReport'
import { computeScores } from '../lib/dqScoring'

const TABLE_DATA = {
  customers: SOURCE_CUSTOMERS,
  orders:    SOURCE_ORDERS,
  products:  SOURCE_PRODUCTS,
}

const TABLE_HIGHLIGHTS = {
  customers: CUSTOMER_HIGHLIGHTS,
  orders:    ORDER_HIGHLIGHTS,
  products:  PRODUCT_HIGHLIGHTS,
}

// ── SQL Engine (powered by AlaSQL) ───────────────────────────────────────────

function executeSQL(sqlRaw, tables) {
  const sql = sqlRaw.trim().replace(/;+\s*$/, '').trim()
  if (!sql) throw new Error('Query is empty')

  // SHOW TABLES
  if (/^SHOW\s+TABLES$/i.test(sql)) {
    return {
      columns: ['table_name', 'row_count'],
      rows: Object.entries(tables).map(([k, v]) => ({ table_name: k, row_count: v.length })),
    }
  }

  // DESCRIBE / DESC
  const descM = sql.match(/^(?:DESCRIBE|DESC)\s+(\w+)$/i)
  if (descM) {
    const tname = descM[1].toLowerCase()
    const schema = SOURCE_SCHEMA.tables.find(t => t.name === tname)
    if (!schema) throw new Error(`Unknown table '${tname}'. Available: ${SOURCE_SCHEMA.tables.map(t => t.name).join(', ')}`)
    return {
      columns: ['column', 'type', 'nullable', 'primary_key'],
      rows: schema.columns.map(c => ({
        column: c.name, type: c.type,
        nullable: c.nullable ? 'YES' : 'NO',
        primary_key: c.pk ? 'YES' : 'NO',
      })),
    }
  }

  // Register tables fresh before every run so target-table additions are visible
  Object.entries(tables).forEach(([name, data]) => {
    if (!alasql.tables[name]) alasql(`CREATE TABLE ${name}`)
    alasql.tables[name].data = data.map(row => ({ ...row }))
  })

  const rows = alasql(sql)

  if (!Array.isArray(rows) || rows.length === 0) {
    return { columns: [], rows: Array.isArray(rows) ? rows : [] }
  }

  return { columns: Object.keys(rows[0]), rows }
}

// ── SQL Workspace ─────────────────────────────────────────────────────────────

const EXAMPLE_QUERIES = [
  { label: 'All Customers',
    sql: 'SELECT * FROM customers LIMIT 20' },
  { label: 'NULL Emails',
    sql: 'SELECT id, name, email FROM customers WHERE email IS NULL' },
  { label: 'Invalid Ages',
    sql: 'SELECT id, name, age FROM customers WHERE age < 0 OR age > 120' },
  { label: 'COUNT by Country',
    sql: 'SELECT country, COUNT(*) AS customers\nFROM customers\nGROUP BY country\nORDER BY customers DESC' },
  { label: 'AVG Age by Status',
    sql: 'SELECT status,\n  COUNT(*) AS cnt,\n  ROUND(AVG(age), 1) AS avg_age,\n  MIN(age) AS min_age,\n  MAX(age) AS max_age\nFROM customers\nGROUP BY status\nORDER BY cnt DESC' },
  { label: 'Revenue by Product',
    sql: "SELECT product,\n  COUNT(*) AS orders,\n  SUM(qty) AS total_qty\nFROM orders\nWHERE product IS NOT NULL\nGROUP BY product\nORDER BY total_qty DESC" },
  { label: 'INNER JOIN',
    sql: 'SELECT c.name, c.country, o.order_id, o.product, o.qty\nFROM customers c\nINNER JOIN orders o ON c.id = o.customer_id\nLIMIT 20' },
  { label: 'Orphan Orders (LEFT JOIN)',
    sql: 'SELECT o.order_id, o.customer_id, o.product\nFROM orders o\nLEFT JOIN customers c ON o.customer_id = c.id\nWHERE c.id IS NULL' },
  { label: 'Subquery',
    sql: "SELECT * FROM customers\nWHERE id IN (\n  SELECT DISTINCT customer_id FROM orders WHERE qty < 0\n)" },
  { label: 'CTE',
    sql: "WITH active AS (\n  SELECT * FROM customers WHERE status = 'Active'\n)\nSELECT country, COUNT(*) AS cnt\nFROM active\nGROUP BY country\nORDER BY cnt DESC" },
  { label: 'ROW_NUMBER()',
    sql: 'SELECT name, country, age,\n  ROW_NUMBER() OVER (PARTITION BY country ORDER BY age DESC) AS rank_in_country\nFROM customers\nORDER BY country, rank_in_country\nLIMIT 30' },
  { label: 'SHOW TABLES',
    sql: 'SHOW TABLES' },
  { label: 'DESCRIBE',
    sql: 'DESCRIBE customers' },
]

function SQLWorkspace({ tables, defaultSQL }) {
  const [sql, setSql] = useState(defaultSQL || 'SELECT * FROM customers LIMIT 20')
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [execTime, setExecTime] = useState(null)
  const [hasRun, setHasRun] = useState(false)
  const textareaRef = useRef(null)

  const runQuery = () => {
    if (!sql.trim()) return
    const start = performance.now()
    try {
      const res = executeSQL(sql, tables)
      setResult(res)
      setError(null)
      setExecTime(Math.round(performance.now() - start))
    } catch (e) {
      setError(e.message)
      setResult(null)
      setExecTime(null)
    }
    setHasRun(true)
  }

  const onKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      runQuery()
    }
    if (e.key === 'Tab') {
      e.preventDefault()
      const el = e.target
      const s = el.selectionStart
      const newVal = sql.substring(0, s) + '  ' + sql.substring(el.selectionEnd)
      setSql(newVal)
      requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = s + 2 })
    }
  }

  return (
    <div className="flex flex-col h-full">
      {/* Editor */}
      <div className="flex-shrink-0 border-b border-surface-600 bg-surface-900/40">
        {/* Example chips */}
        <div className="px-3 pt-2.5 pb-2 flex flex-wrap gap-1.5 border-b border-surface-700/50">
          <span className="text-[10px] text-gray-600 self-center mr-1 font-semibold uppercase tracking-wider">Examples:</span>
          {EXAMPLE_QUERIES.map(ex => (
            <button
              key={ex.label}
              onClick={() => setSql(ex.sql)}
              className="px-2 py-0.5 text-[10px] rounded border border-surface-600 text-gray-500 hover:text-accent-blue hover:border-accent-blue/40 transition-colors font-mono bg-surface-800/80"
            >
              {ex.label}
            </button>
          ))}
        </div>

        {/* Textarea */}
        <div className="px-3 pt-2.5 pb-2">
          <textarea
            ref={textareaRef}
            value={sql}
            onChange={e => setSql(e.target.value)}
            onKeyDown={onKeyDown}
            rows={5}
            className="code-editor w-full resize-none"
            placeholder="-- Write SQL here. Ctrl+Enter to run.&#10;SELECT * FROM customers LIMIT 10"
            spellCheck={false}
          />
        </div>

        {/* Toolbar */}
        <div className="px-3 pb-2.5 flex items-center gap-3">
          <button onClick={runQuery} className="btn-primary">
            <Play size={11} />
            Run Query
          </button>
          <span className="text-[10px] text-gray-600 font-mono">Ctrl + Enter</span>
          <div className="ml-auto flex items-center gap-2">
            {hasRun && !error && result && (
              <span className="text-[11px] text-accent-green font-mono">
                ✓ {result.rows.length} row{result.rows.length !== 1 ? 's' : ''}
                {execTime !== null && <span className="text-gray-600"> · {execTime}ms</span>}
              </span>
            )}
            {hasRun && error && (
              <span className="text-[11px] text-accent-red font-mono">✗ Error</span>
            )}
          </div>
        </div>
      </div>

      {/* Results */}
      <div className="flex-1 overflow-auto min-h-0">
        {!hasRun && (
          <div className="flex flex-col items-center justify-center h-full gap-2 text-gray-600 select-none">
            <Terminal size={28} className="text-gray-700" />
            <span className="text-xs">Write a query and press Run</span>
            <span className="text-[10px] text-gray-700 font-mono">
              Tables: customers · orders · products
            </span>
          </div>
        )}

        {hasRun && error && (
          <div className="p-3">
            <div className="flex items-start gap-2.5 p-3 rounded bg-accent-red/10 border border-accent-red/20">
              <AlertCircle size={13} className="text-accent-red flex-shrink-0 mt-0.5" />
              <span className="text-xs font-mono text-accent-red">{error}</span>
            </div>
          </div>
        )}

        {hasRun && result && result.columns.length > 0 && (
          <table className="w-full text-xs font-mono border-collapse">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="data-header text-right w-8 text-gray-600">#</th>
                {result.columns.map(col => (
                  <th key={col} className="data-header text-left">{col}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row, i) => (
                <tr key={i} className="hover:bg-surface-700/40 transition-colors">
                  <td className="data-cell text-right text-gray-700 text-[10px] w-8">{i + 1}</td>
                  {result.columns.map(col => {
                    const v = row[col]
                    const isNull = v === null || v === undefined
                    return (
                      <td key={col} className={`data-cell ${isNull ? 'text-gray-600 italic' : 'text-gray-300'}`}>
                        {isNull ? 'NULL' : String(v)}
                      </td>
                    )
                  })}
                </tr>
              ))}
              {result.rows.length === 0 && (
                <tr>
                  <td colSpan={result.columns.length + 1} className="data-cell text-center text-gray-600 italic py-4">
                    (0 rows)
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

// ── Target DB Issues Analysis ─────────────────────────────────────────────────

function analyzeTargetIssues(rows, tableName) {
  if (!rows || rows.length === 0) return []
  const issues = []

  if (tableName === 'customers' || tableName === 'target_customers') {
    // Null names
    const nullNames = rows.filter(r => r.name === null || (typeof r.name === 'string' && r.name.trim() === ''))
    if (nullNames.length > 0) issues.push({ severity: 'error', type: 'null_name', description: 'NULL or blank customer names', count: nullNames.length })
    // Invalid emails
    const badEmails = rows.filter(r => r.email !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email || ''))
    if (badEmails.length > 0) issues.push({ severity: 'error', type: 'invalid_email', description: 'Invalid email format', count: badEmails.length })
    // Duplicate emails
    const emailMap = {}
    rows.forEach(r => { if (r.email) { const k = r.email.toLowerCase(); emailMap[k] = (emailMap[k] || 0) + 1 } })
    const dupEmails = Object.values(emailMap).filter(c => c > 1).reduce((a, b) => a + b - 1, 0)
    if (dupEmails > 0) issues.push({ severity: 'error', type: 'duplicate_email', description: 'Duplicate email addresses', count: dupEmails })
    // Invalid ages
    const badAges = rows.filter(r => r.age !== null && (r.age < 0 || r.age > 120))
    if (badAges.length > 0) issues.push({ severity: 'warning', type: 'invalid_age', description: 'Age values outside valid range (0–120)', count: badAges.length })
    // Status inconsistency
    const badStatus = rows.filter(r => r.status !== null && r.status !== String(r.status || '').toLowerCase().trim())
    if (badStatus.length > 0) issues.push({ severity: 'warning', type: 'inconsistent_status', description: 'Status not lowercase-normalized', count: badStatus.length })
  } else if (tableName === 'orders' || tableName === 'target_orders') {
    const negQty = rows.filter(r => r.qty !== null && r.qty <= 0)
    if (negQty.length > 0) issues.push({ severity: 'error', type: 'invalid_qty', description: 'Zero or negative quantity orders', count: negQty.length })
    const nullProduct = rows.filter(r => r.product === null)
    if (nullProduct.length > 0) issues.push({ severity: 'error', type: 'null_product', description: 'Orders without a product', count: nullProduct.length })
    const dollarPrice = rows.filter(r => String(r.price || '').startsWith('$'))
    if (dollarPrice.length > 0) issues.push({ severity: 'warning', type: 'dollar_prefix', description: 'Price values with $ prefix', count: dollarPrice.length })
  } else if (tableName === 'products' || tableName === 'target_products') {
    const negStock = rows.filter(r => r.stock !== null && r.stock < 0)
    if (negStock.length > 0) issues.push({ severity: 'error', type: 'negative_stock', description: 'Negative stock values', count: negStock.length })
    const nullSku = rows.filter(r => r.sku === null)
    if (nullSku.length > 0) issues.push({ severity: 'error', type: 'null_sku', description: 'Products with NULL SKU', count: nullSku.length })
    const dollarPrice = rows.filter(r => String(r.price || '').startsWith('$'))
    if (dollarPrice.length > 0) issues.push({ severity: 'warning', type: 'dollar_prefix', description: 'Price values with $ prefix', count: dollarPrice.length })
  }

  return issues
}

// ── Existing helper components ────────────────────────────────────────────────

function qualityScore(issues) {
  const errors   = issues.filter(i => i.severity === 'error').reduce((s, i) => s + i.count, 0)
  const warnings = issues.filter(i => i.severity === 'warning').reduce((s, i) => s + i.count, 0)
  const total    = issues.reduce((s, i) => s + i.count, 0)
  if (total === 0) return 100
  return Math.max(0, 100 - errors * 8 - warnings * 3)
}

function ScoreBadge({ score }) {
  if (score >= 80) return <span className="badge-success">{score}%</span>
  if (score >= 60) return <span className="badge-warning">{score}%</span>
  return <span className="badge-error">{score}%</span>
}

function SchemaTree({ schema, onSelectTable, selectedTable }) {
  const [expanded, setExpanded] = useState(true)
  return (
    <div className="text-xs font-mono">
      <div
        onClick={() => setExpanded(e => !e)}
        className="flex items-center gap-1.5 px-2 py-1.5 cursor-pointer hover:bg-surface-700 rounded text-gray-300 font-semibold"
      >
        {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <Database size={12} className="text-accent-blue" />
        <span>{schema.name}</span>
      </div>
      {expanded && schema.tables.map(table => (
        <TableNode
          key={table.name}
          table={table}
          selected={selectedTable === table.name}
          onSelect={() => onSelectTable(table.name)}
        />
      ))}
    </div>
  )
}

function TableNode({ table, selected, onSelect }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="ml-3">
      <div
        onClick={() => { setOpen(o => !o); onSelect() }}
        className={`flex items-center gap-1.5 px-2 py-1.5 cursor-pointer rounded transition-colors ${
          selected ? 'bg-accent-blue/15 text-accent-blue' : 'hover:bg-surface-700 text-gray-300'
        }`}
      >
        {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
        <Table2 size={11} className={selected ? 'text-accent-blue' : 'text-gray-500'} />
        <span className="flex-1">{table.name}</span>
        <span className="text-[10px] text-gray-600">{table.rowCount} rows</span>
      </div>
      {open && (
        <div className="ml-4 border-l border-surface-600 pl-2 py-0.5 space-y-0.5">
          {table.columns.map(col => (
            <div key={col.name} className="flex items-center gap-1.5 px-1.5 py-0.5 text-[11px] text-gray-500 overflow-hidden">
              {col.pk
                ? <KeyRound size={10} className="text-accent-orange flex-shrink-0" />
                : <Hash size={10} className="text-gray-600 flex-shrink-0" />
              }
              <span className="text-gray-400 truncate min-w-0 flex-1">{col.name}</span>
              <div className="flex items-center gap-1 flex-shrink-0 ml-auto">
                <span className="text-gray-600">{col.type}</span>
                {col.nullable && (
                  <span
                    title="Nullable"
                    className="text-[9px] text-gray-500 border border-gray-700 rounded px-0.5 cursor-help"
                  >NULL?</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function TargetSchemaTree({ targetDB, targetSchemas, onSelectTable, onDeleteTable, selectedTable, activeDbView }) {
  const [expanded, setExpanded] = useState(true)
  // Show all tables that have data OR have a saved schema (created via DDL)
  const tablesWithData   = Object.keys(targetDB).filter(k => targetDB[k].length > 0)
  const tablesSchemaOnly = Object.keys(targetSchemas).filter(k => !tablesWithData.includes(k))
  const tables = [...tablesWithData, ...tablesSchemaOnly]

  if (tables.length === 0) {
    return (
      <div className="px-3 py-4 text-center">
        <div className="text-[11px] text-gray-500">Empty</div>
        <div className="text-[10px] text-gray-600 mt-1">Run transformations to populate</div>
      </div>
    )
  }

  return (
    <div className="text-xs font-mono">
      <div
        onClick={() => setExpanded(e => !e)}
        className="flex items-center gap-1.5 px-2 py-1.5 cursor-pointer hover:bg-surface-700 rounded text-gray-300 font-semibold"
      >
        {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <Database size={12} className="text-accent-green" />
        <span>TargetDB</span>
      </div>
      {expanded && tables.map(tableName => (
        <TargetTableNode
          key={tableName}
          tableName={tableName}
          rows={targetDB[tableName] || []}
          schemaCols={targetSchemas[tableName] || null}
          selected={selectedTable === tableName && activeDbView === 'target'}
          onSelect={() => onSelectTable(tableName)}
          onDelete={onDeleteTable}
        />
      ))}
    </div>
  )
}

function TargetTableNode({ tableName, rows, schemaCols, selected, onSelect, onDelete }) {
  const [open, setOpen] = useState(false)
  const [confirmDrop, setConfirmDrop] = useState(false)
  // Prefer DDL-parsed schema cols, then SOURCE_SCHEMA, then infer from data
  const sourceSchemaCols = SOURCE_SCHEMA.tables.find(t => t.name === tableName)?.columns || []
  const isEmpty = rows.length === 0
  const displayCols = schemaCols
    ? schemaCols.map(c => ({ name: c, type: 'DDL', pk: false }))
    : sourceSchemaCols.length > 0
      ? sourceSchemaCols
      : rows.length > 0 ? Object.keys(rows[0]).map(c => ({ name: c, type: '', pk: false })) : []
  return (
    <div className="ml-3">
      <div
        className={`flex items-center gap-1.5 px-2 py-1.5 cursor-pointer rounded transition-colors group ${
          selected ? 'bg-accent-green/15 text-accent-green' : 'hover:bg-surface-700 text-gray-300'
        }`}
      >
        <span onClick={() => { setOpen(o => !o); onSelect() }} className="flex items-center gap-1.5 flex-1 min-w-0">
          {open ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
          <Table2 size={11} className={selected ? 'text-accent-green' : isEmpty ? 'text-gray-600' : 'text-gray-500'} />
          <span className={`flex-1 truncate ${isEmpty ? 'text-gray-500' : ''}`}>{tableName}</span>
          {isEmpty
            ? <span className="text-[10px] text-gray-600 italic">empty</span>
            : <span className="text-[10px] text-gray-600">{rows.length} rows</span>}
        </span>
        {confirmDrop ? (
          <span className="flex items-center gap-1">
            <button onClick={() => { onDelete(tableName); setConfirmDrop(false) }}
              className="text-[10px] text-accent-red hover:underline">drop</button>
            <button onClick={() => setConfirmDrop(false)}
              className="text-[10px] text-gray-500 hover:underline">cancel</button>
          </span>
        ) : (
          <button onClick={e => { e.stopPropagation(); setConfirmDrop(true) }}
            className="opacity-0 group-hover:opacity-100 text-gray-600 hover:text-accent-red transition-all ml-1"
            title="Drop table">
            <Trash2 size={10} />
          </button>
        )}
      </div>
      {open && displayCols.length > 0 && (
        <div className="ml-4 border-l border-surface-600 pl-2 py-0.5 space-y-0.5">
          {displayCols.map(col => (
            <div key={col.name} className="flex items-center gap-1.5 px-1.5 py-0.5 text-[11px] text-gray-500">
              {col.pk
                ? <KeyRound size={10} className="text-accent-orange flex-shrink-0" />
                : <Hash size={10} className="text-gray-600 flex-shrink-0" />
              }
              <span className="text-gray-400">{col.name}</span>
              {col.type && col.type !== 'DDL' && <span className="text-gray-600 ml-auto">{col.type}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function IssueList({ issues }) {
  return (
    <div className="space-y-1.5">
      {issues.map((issue, i) => (
        <div key={i} className="flex items-start gap-2 px-2 py-1.5 rounded bg-surface-700/50">
          {issue.severity === 'error'
            ? <AlertCircle size={11} className="text-accent-red mt-0.5 flex-shrink-0" />
            : <AlertTriangle size={11} className="text-accent-orange mt-0.5 flex-shrink-0" />
          }
          <div className="flex-1 min-w-0">
            <div className="text-[11px] text-gray-300">{issue.description}</div>
            <div className="text-[10px] text-gray-600 mt-0.5 capitalize">
              {issue.type} · {issue.count} occurrence{issue.count > 1 ? 's' : ''}
            </div>
          </div>
          <span className={issue.severity === 'error' ? 'badge-error' : 'badge-warning'}>
            {issue.count}
          </span>
        </div>
      ))}
    </div>
  )
}

// ── Target DB SQL Workspace ───────────────────────────────────────────────────

const TARGET_EXAMPLE_QUERIES = [
  { label: 'All rows',       sql: 'SELECT * FROM target_customers LIMIT 20' },
  { label: 'COUNT',          sql: 'SELECT COUNT(*) AS cnt FROM target_customers' },
  { label: 'By Status',      sql: 'SELECT status, COUNT(*) AS cnt FROM target_customers GROUP BY status' },
  { label: 'By Country',     sql: 'SELECT country, COUNT(*) AS cnt FROM target_customers GROUP BY country ORDER BY cnt DESC' },
]

// Parse CREATE TABLE DDL — returns { tableName, columns } or null
function parseCreateTable(sql) {
  const m = sql.match(/^CREATE\s+TABLE\s+(?:[\w.]+\.)?(\w+)\s*\(([\s\S]+)\)\s*;?\s*$/i)
  if (!m) return null
  const rawName = m[1].toLowerCase()
  const colBlock = m[2]
  // Extract column names — first word of each comma-separated definition, skip constraints
  const columns = colBlock
    .split(',')
    .map(s => s.trim())
    .filter(s => !/^(PRIMARY|UNIQUE|CHECK|FOREIGN|CONSTRAINT|INDEX)\b/i.test(s))
    .map(s => s.match(/^(\w+)/)?.[1]?.toLowerCase())
    .filter(Boolean)
  return { tableName: rawName, columns }
}

function genCreateTableDDL(tableName) {
  const tableSchema = SOURCE_SCHEMA.tables.find(t => t.name === tableName)
  if (!tableSchema) return `-- Define the target schema for '${tableName}'\nCREATE TABLE ${tableName} (\n  id INT NOT NULL,\n  name VARCHAR(255) NULL\n);`
  const colLines = tableSchema.columns.map(c => {
    const sqlType = c.type === 'INT' ? 'INT' : c.type === 'DECIMAL' ? 'DECIMAL(10,2)' : 'VARCHAR(255)'
    return `  ${c.name} ${sqlType}${c.nullable ? ' NULL' : ' NOT NULL'}`
  })
  return `-- Target schema for '${tableName}' — mirrors source structure\n-- Add, remove or rename columns before running\nCREATE TABLE ${tableName} (\n${colLines.join(',\n')}\n);`
}

function TargetSQLWorkspace({ targetRows, tableName, onSchemaChange }) {
  const tableKey = `target_${tableName}`
  const isEmpty = !targetRows || targetRows.length === 0
  const [sql, setSql] = useState(
    isEmpty ? genCreateTableDDL(tableName) : `SELECT * FROM ${tableKey} LIMIT 20`
  )
  const [result, setResult]   = useState(null)
  const [error, setError]     = useState(null)
  const [hasRun, setHasRun]   = useState(false)
  const [ddlMsg, setDdlMsg]   = useState(null)

  const runQuery = () => {
    if (!sql.trim()) return
    const trimmed = sql.trim().replace(/;+\s*$/, '')

    // Handle DROP TABLE DDL
    const dropMatch = trimmed.match(/^DROP\s+TABLE\s+(?:[\w.]+\.)?(\w+)\s*$/i)
    if (dropMatch) {
      const tname = dropMatch[1].toLowerCase()
      deleteTargetTable(tname)
      onSchemaChange?.()
      setDdlMsg({ dropped: true, tableName: tname })
      setResult(null)
      setError(null)
      setHasRun(true)
      return
    }

    // Handle CREATE TABLE DDL
    // Strip -- comment lines first so the regex matches even when the default template
    // starts with a comment block (e.g. "-- Define the target schema for 'customers'")
    const strippedForDDL = trimmed.split('\n').filter(l => !l.trim().startsWith('--')).join('\n').trim()
    const parsed = parseCreateTable(strippedForDDL + ';')
    if (parsed) {
      saveTargetTable(parsed.tableName, [])
      saveTargetSchema(parsed.tableName, parsed.columns)
      onSchemaChange?.()
      setDdlMsg({ tableName: parsed.tableName, columns: parsed.columns })
      setResult(null)
      setError(null)
      setHasRun(true)
      return
    }

    setDdlMsg(null)
    try {
      // Register under both the prefixed key (target_orders) and the bare name (orders_target)
      // so queries work regardless of whether the user includes the "target_" prefix
      const tables = { [tableKey]: targetRows || [], [tableName]: targetRows || [] }
      const res = executeSQL(trimmed, tables)
      // alasql returns no column info for empty tables — fall back to saved DDL schema
      if (res.columns.length === 0 && res.rows.length === 0) {
        const savedCols = getTargetSchemas()[tableName] || getTargetSchemas()[tableKey] || []
        if (savedCols.length > 0) res.columns = savedCols
      }
      setResult(res)
      setError(null)
    } catch (e) {
      setError(e.message)
      setResult(null)
    }
    setHasRun(true)
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex-shrink-0 border-b border-surface-600 bg-surface-900/40">
        {/* Example queries — only show when table has data */}
        {!isEmpty && (
          <div className="px-3 pt-2.5 pb-2 flex flex-wrap gap-1.5 border-b border-surface-700/50">
            <span className="text-[10px] text-gray-600 self-center mr-1 font-semibold uppercase tracking-wider">Examples:</span>
            <button
              onClick={() => setSql(genCreateTableDDL(tableName))}
              className="px-2 py-0.5 text-[10px] rounded border border-accent-teal/40 text-accent-teal hover:bg-accent-teal/10 transition-colors font-mono bg-surface-800/80"
              title="Populate CREATE TABLE with all source columns">
              ↺ Use Source Schema
            </button>
            {TARGET_EXAMPLE_QUERIES.map(ex => (
              <button key={ex.label} onClick={() => setSql(ex.sql.replace('target_customers', tableKey))}
                className="px-2 py-0.5 text-[10px] rounded border border-surface-600 text-gray-500 hover:text-accent-green hover:border-accent-green/40 transition-colors font-mono bg-surface-800/80">
                {ex.label}
              </button>
            ))}
          </div>
        )}
        {isEmpty && (
          <div className="px-3 pt-2 pb-1 flex items-center gap-2">
            <Terminal size={11} className="text-accent-orange" />
            <span className="text-[11px] text-accent-orange">No data yet — use CREATE TABLE to define the schema</span>
          </div>
        )}
        <div className="px-3 pt-2.5 pb-2">
          <textarea value={sql} onChange={e => setSql(e.target.value)}
            onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); runQuery() } }}
            rows={isEmpty ? 6 : 4} className="code-editor w-full resize-none" spellCheck={false} />
        </div>
        <div className="px-3 pb-2.5 flex items-center gap-3">
          <button onClick={runQuery} className="btn-primary"><Play size={11} />Run Query</button>
          <span className="text-[10px] text-gray-600 font-mono">Ctrl + Enter</span>
          {hasRun && !error && result && <span className="text-[11px] text-accent-green font-mono ml-auto">✓ {result.rows.length} rows</span>}
          {hasRun && !error && ddlMsg && <span className="text-[11px] text-accent-green font-mono ml-auto">✓ Table created</span>}
          {hasRun && error && <span className="text-[11px] text-accent-red font-mono ml-auto">✗ Error</span>}
        </div>
      </div>
      <div className="flex-1 overflow-auto min-h-0">
        {!hasRun && <div className="flex items-center justify-center h-full text-gray-600 text-xs">Write a query and press Run</div>}
        {hasRun && error && <div className="p-3"><div className="flex items-start gap-2.5 p-3 rounded bg-accent-red/10 border border-accent-red/20"><AlertCircle size={13} className="text-accent-red flex-shrink-0 mt-0.5" /><span className="text-xs font-mono text-accent-red">{error}</span></div></div>}
        {hasRun && ddlMsg && !ddlMsg.dropped && (
          <div className="p-3">
            <div className="flex items-start gap-2.5 p-3 rounded bg-accent-green/10 border border-accent-green/20">
              <Terminal size={13} className="text-accent-green flex-shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-semibold text-accent-green mb-1">Table <span className="font-mono">{ddlMsg.tableName}</span> created ({ddlMsg.columns.length} columns)</div>
                <div className="text-[11px] font-mono text-gray-400">{ddlMsg.columns.join(', ')}</div>
                <div className="text-[10px] text-gray-600 mt-1">Schema saved. Populate data by running transformations in Transformation Workbench.</div>
              </div>
            </div>
          </div>
        )}
        {hasRun && ddlMsg?.dropped && (
          <div className="p-3">
            <div className="flex items-start gap-2.5 p-3 rounded bg-accent-orange/10 border border-accent-orange/20">
              <Terminal size={13} className="text-accent-orange flex-shrink-0 mt-0.5" />
              <div className="text-xs font-semibold text-accent-orange">Table <span className="font-mono">{ddlMsg.tableName}</span> dropped — select another table from the sidebar.</div>
            </div>
          </div>
        )}
        {hasRun && result && result.columns.length > 0 && (
          <table className="w-full text-xs font-mono border-collapse">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="data-header text-right w-8 text-gray-600">#</th>
                {result.columns.map(col => <th key={col} className="data-header text-left">{col}</th>)}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row, i) => (
                <tr key={i} className="hover:bg-surface-700/40 transition-colors">
                  <td className="data-cell text-right text-gray-700 text-[10px] w-8">{i + 1}</td>
                  {result.columns.map(col => {
                    const v = row[col]
                    return <td key={col} className={`data-cell ${v === null || v === undefined ? 'text-gray-600 italic' : 'text-gray-300'}`}>{v === null || v === undefined ? 'NULL' : String(v)}</td>
                  })}
                </tr>
              ))}
              {result.rows.length === 0 && (
                <tr>
                  <td colSpan={result.columns.length + 1} className="data-cell text-center text-gray-600 italic py-4">
                    (0 rows)
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

// ── Dashboard ─────────────────────────────────────────────────────────────────

export default function Dashboard() {
  const [selectedTable, setSelectedTable] = useState('customers')
  const [activeDbView, setActiveDbView]   = useState('source') // 'source' | 'target'
  const [sourceTab, setSourceTab]         = useState('preview')
  const [targetTab, setTargetTab]         = useState('sql')
  const [targetDB, setTargetDB]             = useState(getTargetDB)
  const [targetSchemas, setTargetSchemas]   = useState(getTargetSchemas)
  const navigate = useNavigate()

  useEffect(() => {
    const refresh = () => { setTargetDB(getTargetDB()); setTargetSchemas(getTargetSchemas()) }
    window.addEventListener('target-db-updated', refresh)
    return () => window.removeEventListener('target-db-updated', refresh)
  }, [])

  const issues   = DATA_QUALITY_ISSUES[selectedTable] || []
  const rows     = TABLE_DATA[selectedTable] || []
  const score    = computeScores(rows, selectedTable).overall
  const totalErrors   = issues.filter(i => i.severity === 'error').reduce((s, i) => s + i.count, 0)
  const totalWarnings = issues.filter(i => i.severity === 'warning').reduce((s, i) => s + i.count, 0)

  // Target table key: customers → customers (stored without prefix in getTargetDB)
  const targetTableRows = targetDB[selectedTable] || []

  // Target issues — for showing before/after comparison
  const srcIssueCount = issues.reduce((s, i) => s + i.count, 0)
  const targetIssues  = analyzeTargetIssues(targetTableRows, selectedTable)
  const tgtIssueCount = targetIssues.reduce((s, i) => s + i.count, 0)
  const targetTotalErrors   = targetIssues.filter(i => i.severity === 'error').reduce((s, i) => s + i.count, 0)
  const targetTotalWarnings = targetIssues.filter(i => i.severity === 'warning').reduce((s, i) => s + i.count, 0)
  const targetScore = qualityScore(targetIssues)

  const queryTables = {
    customers: SOURCE_CUSTOMERS,
    orders:    SOURCE_ORDERS,
    products:  SOURCE_PRODUCTS,
    ...(targetDB.customers?.length  > 0 ? { target_customers: targetDB.customers }  : {}),
    ...(targetDB.orders?.length     > 0 ? { target_orders:    targetDB.orders }     : {}),
    ...(targetDB.products?.length   > 0 ? { target_products:  targetDB.products }   : {}),
  }

  const SOURCE_TABS = [
    { id: 'preview',  label: 'Preview',    icon: <Eye size={11} className="inline mr-1" /> },
    { id: 'issues',   label: 'Issues',     icon: <AlertCircle size={11} className="inline mr-1" /> },
    { id: 'dqreport', label: 'DQ Report',  icon: <ShieldCheck size={11} className="inline mr-1" /> },
    { id: 'sql',      label: 'SQL Query',  icon: <Play size={11} className="inline mr-1" /> },
    { id: 'target',   label: 'Target',     icon: <ArrowRight size={11} className="inline mr-1" /> },
  ]

  const TARGET_TABS = [
    { id: 'sql',     label: 'SQL Query',  icon: <Play size={11} className="inline mr-1" /> },
    { id: 'preview', label: 'Preview',    icon: <Eye size={11} className="inline mr-1" /> },
    { id: 'issues',  label: 'Issues',     icon: <AlertCircle size={11} className="inline mr-1" /> },
  ]

  const handleTargetTableSelect = (name) => {
    setSelectedTable(name)
    setActiveDbView('target')
    // Open SQL tab for empty tables (so CREATE TABLE editor is first thing shown)
    const hasData = (targetDB[name] || []).length > 0
    setTargetTab(hasData ? 'preview' : 'sql')
  }

  const handleSourceTableSelect = (name) => {
    setSelectedTable(name)
    setActiveDbView('source')
    setSourceTab('preview')
  }

  return (
    <div className="flex gap-3 h-full">
      {/* Left — schema trees */}
      <div className="w-52 flex-shrink-0 flex flex-col gap-3">
        <div className="panel flex-1">
          <div className="panel-header">
            <span className="text-accent-blue">Source DB</span>
            <div className="w-1.5 h-1.5 rounded-full bg-accent-blue" />
          </div>
          <div className="p-2">
            <SchemaTree
              schema={SOURCE_SCHEMA}
              onSelectTable={handleSourceTableSelect}
              selectedTable={activeDbView === 'source' ? selectedTable : ''}
            />
          </div>
        </div>

        <div className="panel flex-1">
          <div className="panel-header">
            <span className="text-accent-green">Target DB</span>
            <div className="w-1.5 h-1.5 rounded-full bg-accent-green" />
          </div>
          <div className="p-2">
            <TargetSchemaTree
              targetDB={targetDB}
              targetSchemas={targetSchemas}
              onSelectTable={handleTargetTableSelect}
              onDeleteTable={name => { deleteTargetTable(name); setSelectedTable('customers'); setActiveDbView('source') }}
              selectedTable={selectedTable}
              activeDbView={activeDbView}
            />
          </div>
        </div>
      </div>

      {/* Right — main content */}
      <div className="flex-1 min-w-0 flex flex-col gap-3">
        {/* DB toggle */}
        <div className="panel p-3 flex items-center gap-4 flex-shrink-0">
          <div className="flex items-center gap-1 border border-surface-600 rounded overflow-hidden">
            <button
              onClick={() => setActiveDbView('source')}
              className={`px-4 py-1.5 text-xs font-medium transition-colors ${activeDbView === 'source' ? 'bg-accent-blue/20 text-accent-blue border-r border-surface-600' : 'text-gray-500 hover:text-gray-300 border-r border-surface-600'}`}
            >
              Source DB
            </button>
            <button
              onClick={() => setActiveDbView('target')}
              className={`px-4 py-1.5 text-xs font-medium transition-colors ${activeDbView === 'target' ? 'bg-accent-green/20 text-accent-green' : 'text-gray-500 hover:text-gray-300'}`}
            >
              Target DB
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div className="text-xs text-gray-500">Table</div>
            <span className="font-mono font-semibold text-white">{selectedTable}</span>
            <div className="w-1 h-1 rounded-full bg-surface-500" />
            <span className="text-xs text-gray-500">
              {activeDbView === 'source' ? rows.length : targetTableRows.length} rows
            </span>
          </div>

          {activeDbView === 'source' && (
            <div className="flex items-center gap-3 ml-auto">
              <div className="flex items-center gap-1.5">
                <AlertCircle size={12} className="text-accent-red" />
                <span className="text-xs text-accent-red font-semibold">{totalErrors} errors</span>
              </div>
              <div className="flex items-center gap-1.5">
                <AlertTriangle size={12} className="text-accent-orange" />
                <span className="text-xs text-accent-orange font-semibold">{totalWarnings} warnings</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-gray-400">Quality score</span>
                <ScoreBadge score={score} />
              </div>
              <button onClick={() => navigate('/transform')} className="btn-primary ml-2">
                <Wand2 size={11} />
                Clean This Table
              </button>
            </div>
          )}

          {activeDbView === 'target' && targetTableRows.length > 0 && (
            <div className="flex items-center gap-3 ml-auto">
              <div className="flex items-center gap-1.5">
                <AlertCircle size={12} className="text-accent-red" />
                <span className="text-xs text-accent-red font-semibold">{targetTotalErrors} errors</span>
              </div>
              <div className="flex items-center gap-1.5">
                <AlertTriangle size={12} className="text-accent-orange" />
                <span className="text-xs text-accent-orange font-semibold">{targetTotalWarnings} warnings</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-gray-400">Quality score</span>
                <ScoreBadge score={targetScore} />
              </div>
              {srcIssueCount > 0 && (
                <div className="flex items-center gap-1.5 text-xs border-l border-surface-600 pl-3">
                  <span className="text-gray-500">Was:</span>
                  <span className="text-accent-red font-semibold">{srcIssueCount} issues</span>
                  <ArrowRight size={11} className="text-gray-600" />
                  <span className="text-accent-green font-semibold">Now: {tgtIssueCount} issues</span>
                </div>
              )}
              <button onClick={() => navigate('/compare')} className="btn-primary ml-2">
                <Eye size={11} />
                View Diff
              </button>
            </div>
          )}
        </div>

        {/* Source DB panel */}
        {activeDbView === 'source' && (
          <div className="panel flex-1 flex flex-col min-h-0">
            <div className="flex border-b border-surface-600">
              {SOURCE_TABS.map(({ id, label, icon }) => (
                <button
                  key={id}
                  onClick={() => setSourceTab(id)}
                  className={sourceTab === id ? 'tab-active' : 'tab-inactive'}
                >
                  {icon}{label}
                  {id === 'issues' && totalErrors + totalWarnings > 0 && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-accent-red/20 text-accent-red text-[10px]">
                      {totalErrors + totalWarnings}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-auto min-h-0">
              {sourceTab === 'dqreport' && (
                <DataQualityReport key={selectedTable} embedded={true} initialTable={selectedTable} />
              )}

              {sourceTab === 'sql' && (
                <SQLWorkspace tables={queryTables} />
              )}

              {sourceTab === 'preview' && (
                <DataTable
                  key={selectedTable}
                  rows={rows}
                  highlightCells={TABLE_HIGHLIGHTS[selectedTable] || {}}
                />
              )}

              {sourceTab === 'issues' && (
                <div className="p-3 space-y-3">
                  <div className="text-[11px] text-gray-500 mb-2">
                    Found {issues.length} distinct issue type{issues.length !== 1 ? 's' : ''} across {rows.length} rows in{' '}
                    <span className="text-white font-mono">{selectedTable}</span>
                  </div>
                  <IssueList issues={issues} />
                  <button
                    onClick={() => navigate('/query', {
                      state: {
                        prefill: `Generate cleaning SQL for the ${selectedTable} table. Issues found: ${issues.map(i => i.description).join('; ')}`,
                      }
                    })}
                    className="btn-primary w-full justify-center mt-2"
                  >
                    <Wand2 size={11} />
                    Ask AI to generate cleaning SQL
                    <ArrowRight size={11} />
                  </button>
                </div>
              )}

              {sourceTab === 'target' && (
                targetTableRows.length > 0 ? (
                  <DataTable rows={targetTableRows} />
                ) : (
                  <div className="flex flex-col items-center justify-center h-full gap-3 text-center px-6">
                    <div className="w-12 h-12 rounded-full bg-surface-700 flex items-center justify-center">
                      <Database size={20} className="text-gray-600" />
                    </div>
                    <div>
                      <div className="text-sm font-medium text-gray-400">Target table is empty</div>
                      <div className="text-xs text-gray-600 mt-1">
                        Run a transformation and save the results to see cleaned data here.
                      </div>
                    </div>
                    <button onClick={() => navigate('/transform')} className="btn-primary">
                      <ArrowRight size={11} />
                      Go to Transformation Workbench
                    </button>
                  </div>
                )
              )}
            </div>
          </div>
        )}

        {/* Target DB panel */}
        {activeDbView === 'target' && (
          <div className="panel flex-1 flex flex-col min-h-0">
            <div className="flex border-b border-surface-600">
              {TARGET_TABS.map(({ id, label, icon }) => (
                <button
                  key={id}
                  onClick={() => setTargetTab(id)}
                  className={targetTab === id ? 'tab-active' : 'tab-inactive'}
                >
                  {icon}{label}
                  {id === 'issues' && tgtIssueCount > 0 && (
                    <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-accent-orange/20 text-accent-orange text-[10px]">
                      {tgtIssueCount}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-auto min-h-0">
              {targetTab === 'sql' && (
                <TargetSQLWorkspace
                  key={`tsql-${selectedTable}`}
                  targetRows={targetTableRows}
                  tableName={selectedTable}
                  onSchemaChange={() => { setTargetDB(getTargetDB()); setTargetSchemas(getTargetSchemas()) }}
                />
              )}

              {targetTab === 'preview' && (
                targetTableRows.length > 0 ? (
                  <DataTable key={`target-${selectedTable}`} rows={targetTableRows} />
                ) : (
                  <div className="flex flex-col items-center justify-center h-full gap-3 text-center px-6">
                    <div className="w-12 h-12 rounded-full bg-surface-700 flex items-center justify-center">
                      <Database size={20} className="text-gray-600" />
                    </div>
                    <div>
                      <div className="text-sm font-medium text-gray-400">No target data yet</div>
                      <div className="text-xs text-gray-600 mt-1">Run transformations first.</div>
                    </div>
                    <button onClick={() => navigate('/transform')} className="btn-primary">
                      <ArrowRight size={11} />
                      Go to Transformation Workbench
                    </button>
                  </div>
                )
              )}

              {targetTab === 'issues' && (
                <div className="p-3 space-y-3">
                  {targetTableRows.length === 0 ? (
                    <div className="text-[11px] text-gray-500">No target data to analyze.</div>
                  ) : (
                    <>
                      {srcIssueCount > 0 && (
                        <div className="flex items-center gap-3 px-3 py-2 rounded bg-surface-700/50 border border-surface-600">
                          <div className="flex items-center gap-1.5 text-xs">
                            <AlertCircle size={12} className="text-accent-red" />
                            <span className="text-gray-400">Source had</span>
                            <span className="text-accent-red font-semibold">{srcIssueCount} issues</span>
                          </div>
                          <ArrowRight size={13} className="text-gray-600" />
                          <div className="flex items-center gap-1.5 text-xs">
                            {tgtIssueCount === 0
                              ? <CheckCircle2 size={12} className="text-accent-green" />
                              : <AlertTriangle size={12} className="text-accent-orange" />}
                            <span className="text-gray-400">Target now has</span>
                            <span className={tgtIssueCount === 0 ? 'text-accent-green font-semibold' : 'text-accent-orange font-semibold'}>{tgtIssueCount} issues</span>
                          </div>
                          {srcIssueCount > tgtIssueCount && (
                            <span className="ml-auto badge-success">
                              -{srcIssueCount - tgtIssueCount} fixed
                            </span>
                          )}
                        </div>
                      )}
                      {targetIssues.length === 0 ? (
                        <div className="flex items-center gap-2 text-accent-green text-xs mt-2">
                          <CheckCircle2 size={14} />
                          No quality issues found in target data — looks clean!
                        </div>
                      ) : (
                        <IssueList issues={targetIssues} />
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
