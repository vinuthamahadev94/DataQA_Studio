import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Play, Save, RotateCcw, Plus, Trash2, CheckCircle2,
  AlertCircle, ArrowRight, Database, Filter, Sigma,
  Code2, ClipboardPaste, ChevronDown,
  GitBranch, Zap, Timer, FileCheck, Info, Star, BookOpen, X, Wand2,
  ShieldCheck, ChevronUp, Eye, Square, CheckSquare, Download,
} from 'lucide-react'
import {
  SOURCE_CUSTOMERS, SOURCE_ORDERS, SOURCE_PRODUCTS,
  TRANSFORM_RECIPES, REUSABLE_RULES, saveTargetTable, getTargetDB, getTargetSchemas,
} from '../data/mockData'
import DataTable from '../components/DataTable'

const TABLE_DATA = { customers: SOURCE_CUSTOMERS, orders: SOURCE_ORDERS, products: SOURCE_PRODUCTS }

// ─── Rule helpers ─────────────────────────────────────────────────────────────
function getTableCols(table) {
  const data = TABLE_DATA[table]
  return data?.length ? Object.keys(data[0]) : []
}

// Returns the rule with SQL adapted to the selected table, or null if incompatible
function adaptRule(rule, table) {
  // User-saved rules: use explicit tables list
  if (rule.tables && rule.tables.length > 0) {
    if (!rule.tables.includes(table)) return null
    return { ...rule, sql: rule.sql.replace(/\{table\}/g, table), matchCol: null }
  }
  // Built-in rules: match by column names
  const tableCols = getTableCols(table)
  const matchCol  = rule.columns.find(c => tableCols.includes(c))
  if (!matchCol) return null
  const primaryCol = rule.columns[0]
  let sql = rule.sql.replace(/\{table\}/g, table)
  if (matchCol !== primaryCol)
    sql = sql.replace(new RegExp(`\\b${primaryCol}\\b`, 'g'), matchCol)
  return { ...rule, sql, matchCol }
}

function downloadJSON(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement('a')
  a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}

// Single SQL statement (ignoring comment-only lines) = simple
function isSimpleRule(sql) {
  return sql.split(';')
    .map(s => s.split('\n').filter(l => !l.trim().startsWith('--')).join('\n').trim())
    .filter(s => s.length > 0).length === 1
}

// ─── Simple in-memory SQL executor ──────────────────────────────────────────
function executeSQL(sql, rows) {
  const normalized = sql.trim().replace(/\s+/g, ' ')

  // SELECT is read-only in the pipeline: it reports/validates without replacing the flowing dataset.
  // This ensures validation queries (e.g. "find invalid emails") don't discard valid rows for
  // subsequent steps. Only DELETE and UPDATE mutate the data stream.
  if (/SELECT COUNT\s*\(\s*\*\s*\)/i.test(sql)) {
    return { rows, log: `SELECT COUNT: ${rows.length} rows in pipeline (data unchanged)` }
  }

  if (/^SELECT/i.test(normalized)) {
    // Column-mapping projection: SELECT col1 [AS alias1], col2 [AS alias2], ... FROM table
    // Triggered when the column list contains AS aliases (explicit rename/select)
    const projMatch = normalized.match(/^SELECT\s+([\s\S]+?)\s+FROM\s+\w+(?:\s+WHERE\s+(.+?))?(?:\s*;?\s*$)/i)
    if (projMatch) {
      const colList = projMatch[1].trim()
      const wherePart = projMatch[2]
      const colDefs = parseArgs(colList)
      // Only treat as a column projection when every definition is a plain identifier
      // (no function calls, aggregates, DISTINCT, *, expressions, etc.)
      // e.g.  id AS cust_id, name, email AS mail  → projection ✓
      //       COUNT(*) AS total, MIN(age) AS min  → validation SELECT ✗
      const isSimpleProjection = colDefs.every(d => /^(\w+)(\s+AS\s+\w+)?$/i.test(d.trim()))
      if (colList !== '*' && /\bAS\b/i.test(colList) && isSimpleProjection) {
        let result = wherePart ? rows.filter(r => evaluateWhere(wherePart.trim(), r, rows)) : rows
        const projected = result.map(row => {
          const newRow = {}
          colDefs.forEach(def => {
            const d = def.trim()
            const asMatch = d.match(/^(\w+)\s+AS\s+(\w+)$/i)
            if (asMatch) newRow[asMatch[2].toLowerCase()] = row[asMatch[1].toLowerCase()] ?? null
            else if (/^\w+$/.test(d)) newRow[d.toLowerCase()] = row[d.toLowerCase()] ?? null
          })
          return newRow
        })
        const renamed = colDefs.filter(d => {
          const m = d.match(/^(\w+)\s+AS\s+(\w+)$/i)
          return m && m[1].toLowerCase() !== m[2].toLowerCase()
        }).length
        return { rows: projected, log: `Column mapping: ${colDefs.length} cols (${renamed} renamed) → ${projected.length} rows` }
      }
    }
    // Validation SELECT — read-only, data flows unchanged
    const whereMatch = normalized.match(/WHERE\s+(.+?)(?:\s*;?\s*$)/i)
    if (whereMatch) {
      const matched = rows.filter(row => evaluateWhere(whereMatch[1].trim(), row, rows))
      return {
        rows,
        log: `SELECT found ${matched.length} matching row${matched.length !== 1 ? 's' : ''} · ${rows.length} rows continue unchanged`,
      }
    }
    return { rows, log: `SELECT scanned ${rows.length} rows (data unchanged)` }
  }

  if (/^DELETE/i.test(normalized)) {
    const whereMatch = normalized.match(/WHERE\s+(.+?)(?:\s*;?\s*$)/i)
    if (!whereMatch) return { rows: [], log: 'DELETE with no WHERE — all rows deleted' }
    const before = rows.length
    // Inject synthetic rowid so "DELETE ... WHERE rowid NOT IN (SELECT MIN(rowid)...)" works
    const rowsWithId = rows.map((r, i) => ({ ...r, rowid: i + 1 }))
    const keptWithId = rowsWithId.filter(row => !evaluateWhere(whereMatch[1].trim(), row, rowsWithId))
    const kept = keptWithId.map(({ rowid, ...rest }) => rest)
    return { rows: kept, log: `DELETE removed ${before - kept.length} rows · ${kept.length} remain` }
  }

  if (/^UPDATE/i.test(normalized)) {
    const setMatch = normalized.match(/SET\s+(.+?)(?:\s+WHERE\s+|$)/i)
    const whereMatch = normalized.match(/WHERE\s+(.+?)(?:\s*;?\s*$)/i)
    if (!setMatch) return { rows, log: 'UPDATE: could not parse SET clause' }
    const setClauses = parseSetClauses(setMatch[1])
    const result = rows.map(row => {
      if (whereMatch && !evaluateWhere(whereMatch[1].trim(), row, rows)) return row
      const updated = { ...row }
      setClauses.forEach(({ col, expr }) => { updated[col] = evaluateExpr(expr, row) })
      return updated
    })
    const changed = result.filter((r, i) => JSON.stringify(r) !== JSON.stringify(rows[i])).length
    return { rows: result, log: `UPDATE modified ${changed} rows` }
  }

  return { rows, log: 'Query executed (preview — using original rows)' }
}

// Split a WHERE condition on AND/OR keywords at depth 0 (not inside parentheses)
function splitWhereOn(cond, keyword) {
  const parts = []; let depth = 0, start = 0
  const upper = cond.toUpperCase()
  const kw    = ` ${keyword.toUpperCase()} `
  for (let i = 0; i < cond.length; i++) {
    if (cond[i] === '(') depth++
    else if (cond[i] === ')') depth--
    else if (depth === 0 && upper.slice(i).startsWith(kw)) {
      parts.push(cond.slice(start, i).trim())
      start = i + kw.length
      i += kw.length - 1
    }
  }
  parts.push(cond.slice(start).trim())
  return parts.length > 1 ? parts : null
}

function evaluateWhere(cond, row, allRows) {
  try {
    const t = cond.trim()

    // Strip outer parentheses
    if (t.startsWith('(') && t.endsWith(')'))
      return evaluateWhere(t.slice(1, -1), row, allRows)

    // NOT (condition)
    if (/^NOT\s+/i.test(t))
      return !evaluateWhere(t.replace(/^NOT\s+/i, '').trim(), row, allRows)

    // AND / OR
    const andParts = splitWhereOn(t, 'AND')
    if (andParts) return andParts.every(p => evaluateWhere(p, row, allRows))
    const orParts = splitWhereOn(t, 'OR')
    if (orParts)  return orParts.some(p => evaluateWhere(p, row, allRows))

    // IS NULL / IS NOT NULL
    const nullMatch = t.match(/^(\w+)\s+IS\s+(NOT\s+)?NULL$/i)
    if (nullMatch) {
      const val = row[nullMatch[1].toLowerCase()]
      return nullMatch[2] ? val !== null && val !== undefined : (val === null || val === undefined)
    }

    // LIKE / NOT LIKE — % matches any run of characters, _ matches exactly one.
    // Converted to a real regex so multi-wildcard patterns (e.g. '%@%.%') match correctly
    // instead of collapsing to a single literal substring check.
    const likeMatch = t.match(/^(\w+)\s+(NOT\s+)?LIKE\s+'([^']*)'/i)
    if (likeMatch) {
      const val = String(row[likeMatch[1].toLowerCase()] ?? '')
      const regexStr = '^' + likeMatch[3]
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        .replace(/%/g, '.*')
        .replace(/_/g, '.') + '$'
      const matches = new RegExp(regexStr, 'i').test(val)
      return likeMatch[2] ? !matches : matches
    }

    // REGEXP / NOT REGEXP  (raw JS regex test against the column value)
    const regexpMatch = t.match(/^(\w+)\s+(NOT\s+)?REGEXP\s+'([^']*)'\s*$/i)
    if (regexpMatch) {
      const val = String(row[regexpMatch[1].toLowerCase()] ?? '')
      let matches = false
      try { matches = new RegExp(regexpMatch[3]).test(val) } catch { matches = false }
      return regexpMatch[2] ? !matches : matches
    }

    // TRIM(col) comparisons
    const trimMatch = t.match(/TRIM\((\w+)\)\s*(!=|<>|=)\s*'([^']*)'/i)
    if (trimMatch) {
      const val     = String(row[trimMatch[1].toLowerCase()] ?? '').trim()
      const cmpVal  = trimMatch[3]
      if (trimMatch[2] === '=')  return val === cmpVal
      return val !== cmpVal
    }

    // col [NOT] IN (subquery) — evaluate SELECT MIN(col) FROM t [WHERE …] GROUP BY expr
    const inSubMatch = t.match(/^(\w+)\s+(NOT\s+IN|IN)\s*\(([\s\S]+)\)\s*$/i)
    if (inSubMatch && /\bSELECT\b/i.test(inSubMatch[3])) {
      const col    = inSubMatch[1].toLowerCase()
      const isNot  = /NOT\s+IN/i.test(inSubMatch[2])
      const subSql = inSubMatch[3].trim()
      const m = subSql.match(/^SELECT\s+MIN\((\w+)\)\s+FROM\s+\w+(?:\s+WHERE\s+(.+?))?\s+GROUP\s+BY\s+(.+)$/i)
      if (m && allRows) {
        const minCol    = m[1].toLowerCase()
        const subWhere  = m[2]
        const groupExpr = m[3].trim()
        const filtered  = subWhere
          ? allRows.filter(r => { try { return evaluateWhere(subWhere, r, allRows) } catch { return true } })
          : allRows
        const groups = {}
        filtered.forEach(r => {
          const key = String(evaluateExpr(groupExpr, r) ?? '')
          const val = r[minCol]
          if (key !== '' && (!(key in groups) || Number(val) < Number(groups[key])))
            groups[key] = val
        })
        const minValues = new Set(Object.values(groups))
        const isIn = minValues.has(row[col])
        return isNot ? !isIn : isIn
      }
      // Unknown subquery form — preserve row (don't delete)
      return false
    }

    // col [NOT] IN (val1, val2, ...) — literal value list (no subquery)
    if (inSubMatch && !/\bSELECT\b/i.test(inSubMatch[3])) {
      const col   = inSubMatch[1].toLowerCase()
      const isNot = /NOT\s+IN/i.test(inSubMatch[2])
      const vals  = inSubMatch[3].split(',').map(v => v.trim().replace(/^'|'$/g, ''))
      const rowVal = String(row[col] ?? '').trim()
      const isIn  = vals.some(v => v === rowVal || (Number(v) === Number(rowVal) && !isNaN(Number(v))))
      return isNot ? !isIn : isIn
    }

    // Any other condition containing a subquery — preserve row
    if (/\bSELECT\b/i.test(t)) return false

    // col = 'val' / comparisons
    const eqMatch = t.match(/^(\w+)\s*(=|!=|<>|>|<|>=|<=)\s*'?([^']*?)'?\s*$/i)
    if (eqMatch) {
      const rowVal = String(row[eqMatch[1].toLowerCase()] ?? '').trim().toLowerCase()
      const cmpVal = eqMatch[3].trim().toLowerCase()
      switch (eqMatch[2]) {
        case '=':          return rowVal === cmpVal
        case '!=': case '<>': return rowVal !== cmpVal
        case '>':          return parseFloat(rowVal) > parseFloat(cmpVal)
        case '<':          return parseFloat(rowVal) < parseFloat(cmpVal)
        case '>=':         return parseFloat(rowVal) >= parseFloat(cmpVal)
        case '<=':         return parseFloat(rowVal) <= parseFloat(cmpVal)
      }
    }

    return true  // unknown condition — pass through
  } catch { return true }
}

// Split a string on commas that are NOT inside parentheses
function parseArgs(argsStr) {
  const args = []; let depth = 0, start = 0
  for (let i = 0; i < argsStr.length; i++) {
    if (argsStr[i] === '(') depth++
    else if (argsStr[i] === ')') depth--
    else if (argsStr[i] === ',' && depth === 0) { args.push(argsStr.slice(start, i).trim()); start = i + 1 }
  }
  args.push(argsStr.slice(start).trim())
  return args
}

// Split SET clause on commas NOT inside parentheses
function parseSetClauses(setPart) {
  const clauses = []; let depth = 0, start = 0
  for (let i = 0; i < setPart.length; i++) {
    if (setPart[i] === '(') depth++
    else if (setPart[i] === ')') depth--
    else if (setPart[i] === ',' && depth === 0) { clauses.push(setPart.slice(start, i).trim()); start = i + 1 }
  }
  clauses.push(setPart.slice(start).trim())
  return clauses.map(s => {
    const eq = s.indexOf('=')
    return { col: s.slice(0, eq).trim().toLowerCase(), expr: s.slice(eq + 1).trim() }
  })
}

// Split expr on || that are NOT inside parentheses
function splitOnConcat(expr) {
  const parts = []; let depth = 0, start = 0
  for (let i = 0; i < expr.length - 1; i++) {
    if (expr[i] === '(') depth++
    else if (expr[i] === ')') depth--
    else if (expr[i] === '|' && expr[i + 1] === '|' && depth === 0) {
      parts.push(expr.slice(start, i).trim()); start = i + 2; i++
    }
  }
  parts.push(expr.slice(start).trim())
  return parts
}

function evaluateExpr(expr, row) {
  const t = expr.trim()
  if (!t) return ''
  if (/^'(.*)'$/.test(t)) return t.slice(1, -1)
  if (/^NULL$/i.test(t)) return null

  // String concatenation: expr || expr
  const concatParts = splitOnConcat(t)
  if (concatParts.length > 1)
    return concatParts.map(p => String(evaluateExpr(p, row) ?? '')).join('')

  // CASE WHEN ... THEN ... ELSE ... END
  if (/^CASE\b/i.test(t)) {
    try {
      // Strip CASE / END wrappers, normalise whitespace
      let body = t.replace(/^CASE\s*/i, '').replace(/\s*\bEND\b\s*$/i, '').trim()
      // Pull out ELSE clause before parsing WHEN/THEN pairs
      let elseExpr = null
      const elseIdx = body.search(/\bELSE\b/i)
      if (elseIdx !== -1) {
        elseExpr = body.slice(elseIdx + 4).trim()
        body     = body.slice(0, elseIdx).trim()
      }
      // Match each WHEN <cond> THEN <val> pair (lazy, so they don't bleed into each other)
      const whenRe = /\bWHEN\s+([\s\S]+?)\s+THEN\s+([\s\S]+?)(?=\s+\bWHEN\b|$)/gi
      let m
      while ((m = whenRe.exec(body)) !== null) {
        const cond    = m[1].trim()
        const thenVal = m[2].trim()
        // Handle  <expr> = 'literal'  and  <expr> != 'literal'
        const cmpM = cond.match(/^([\s\S]+?)\s*(=|!=|<>)\s*'([^']*)'$/i)
        let hit = false
        if (cmpM) {
          const lhs = String(evaluateExpr(cmpM[1].trim(), row) ?? '')
          const rhs = cmpM[3]
          hit = (cmpM[2] === '=') ? lhs.toUpperCase() === rhs.toUpperCase()
                                   : lhs.toUpperCase() !== rhs.toUpperCase()
        } else {
          try { hit = evaluateWhere(cond, row, [row]) } catch { hit = false }
        }
        if (hit) return evaluateExpr(thenVal, row)
      }
      return elseExpr ? evaluateExpr(elseExpr, row) : null
    } catch { return null }
  }

  // Function call: FN(args...)
  const fnMatch = t.match(/^(\w+)\s*\(([\s\S]*)\)$/i)
  if (fnMatch) {
    const fn   = fnMatch[1].toUpperCase()
    const args = parseArgs(fnMatch[2])
    const a0   = () => String(evaluateExpr(args[0] ?? '', row) ?? '')
    switch (fn) {
      case 'UPPER':  return a0().toUpperCase()
      case 'LOWER':  return a0().toLowerCase()
      case 'TRIM':   return a0().trim()
      case 'LENGTH': return a0().length
      case 'SUBSTRING': case 'SUBSTR': {
        const str   = a0()
        const start = (parseInt(args[1]) || 1) - 1  // SQL SUBSTRING is 1-indexed
        const len   = args[2] !== undefined ? parseInt(args[2]) : undefined
        return len !== undefined ? str.slice(start, start + len) : str.slice(start)
      }
      case 'REPLACE': {
        const str  = a0()
        const from = String(evaluateExpr(args[1] ?? '', row) ?? '')
        const to   = String(evaluateExpr(args[2] ?? '', row) ?? '')
        return str.split(from).join(to)
      }
      case 'REGEXP_REPLACE': {
        const str     = a0()
        const pattern = String(evaluateExpr(args[1] ?? '', row) ?? '')
        const repl    = String(evaluateExpr(args[2] ?? '', row) ?? '')
        try { return str.replace(new RegExp(pattern, 'g'), repl) } catch { return str }
      }
      case 'COALESCE': {
        for (const arg of args) { const v = evaluateExpr(arg, row); if (v !== null && v !== undefined) return v }
        return null
      }
      case 'FORMAT_DATE_ISO': {
        const s = a0().trim()
        if (!s) return null
        if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
        if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return `${s.slice(6)}-${s.slice(0,2)}-${s.slice(3,5)}`
        if (/^\d{4}\/\d{2}\/\d{2}$/.test(s)) return s.replace(/\//g, '-')
        const mo = {jan:'01',feb:'02',mar:'03',apr:'04',may:'05',jun:'06',jul:'07',aug:'08',sep:'09',oct:'10',nov:'11',dec:'12'}
        const m = s.match(/^([A-Za-z]{3})\s+(\d{1,2}),?\s*(\d{4})$/)
        if (m) return `${m[3]}-${mo[m[1].toLowerCase()]||'01'}-${m[2].padStart(2,'0')}`
        return s
      }
      // dd-mm-yyyy — same source formats as FORMAT_DATE_ISO, just reordered for display
      case 'FORMAT_DATE_DMY': {
        const s = a0().trim()
        if (!s) return null
        const mo = {jan:'01',feb:'02',mar:'03',apr:'04',may:'05',jun:'06',jul:'07',aug:'08',sep:'09',oct:'10',nov:'11',dec:'12'}
        let y, mth, d, m
        if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/)))        { y = m[1]; mth = m[2]; d = m[3] }
        else if ((m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/))) { y = m[3]; mth = m[1]; d = m[2] }   // MM/DD/YYYY
        else if ((m = s.match(/^(\d{4})\/(\d{2})\/(\d{2})$/))) { y = m[1]; mth = m[2]; d = m[3] }   // YYYY/MM/DD
        else if ((m = s.match(/^([A-Za-z]{3})\s+(\d{1,2}),?\s*(\d{4})$/))) { y = m[3]; mth = mo[m[1].toLowerCase()] || '01'; d = m[2].padStart(2, '0') }
        else return s  // unparseable — leave untouched rather than corrupting the value
        return `${d}-${mth}-${y}`
      }
      // Per-word capitalization: john doe / JOHN DOE / jOhN doE → John Doe
      case 'INITCAP': {
        const str = a0()
        return str.replace(/\w\S*/g, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      }
    }
  }

  if (/^\w+$/.test(t)) return row[t.toLowerCase()] ?? null
  if (/^-?\d+(\.\d+)?$/.test(t)) return parseFloat(t)
  return t
}
// ────────────────────────────────────────────────────────────────────────────

// ─── ETL Validation Pipeline ─────────────────────────────────────────────────

const VALIDATION_DEFINITIONS = {
  customers: [
    {
      id: 'row_count', stepNo: '01', severity: 'critical',
      name: 'Row Count Validation',
      description: 'Compare source and target row counts',
      requiresTarget: true,
      sql: `-- Row Count Validation: Source vs Target\nWITH source_count AS (\n  SELECT COUNT(*) AS total,\n         COUNT(DISTINCT id) AS unique_ids\n  FROM customers\n),\ntarget_count AS (\n  SELECT COUNT(*) AS total,\n         COUNT(DISTINCT id) AS unique_ids\n  FROM target_customers\n)\nSELECT\n  s.total           AS source_rows,\n  t.total           AS target_rows,\n  s.total - t.total AS difference,\n  ROUND(t.total * 100.0 / NULLIF(s.total, 0), 2) AS retention_pct,\n  CASE WHEN s.total = t.total THEN 'PASS'\n       WHEN t.total >= s.total * 0.95 THEN 'WARN'\n       ELSE 'FAIL' END AS status\nFROM source_count s\nCROSS JOIN target_count t;`,
      run: (src, tgt) => {
        if (!tgt || tgt.length === 0) return { status: 'skipped', message: 'No target data', impacted: 0, details: [] }
        const diff = src.length - tgt.length
        const retention = (tgt.length / src.length * 100).toFixed(1)
        const passed = Math.abs(diff) <= 2
        return { status: passed ? 'passed' : 'failed', message: `${src.length} source ↔ ${tgt.length} target (${diff > 0 ? '-' : '+'}${Math.abs(diff)}) — ${retention}% retained`, impacted: Math.abs(diff), details: [] }
      }
    },
    {
      id: 'null_check', stepNo: '02', severity: 'critical',
      name: 'Null Value Validation',
      description: 'Detect unexpected null values in critical columns',
      requiresTarget: false,
      sql: `-- Null Validation: Critical Columns\nWITH null_summary AS (\n  SELECT\n    SUM(CASE WHEN name IS NULL OR TRIM(name) = '' THEN 1 ELSE 0 END) AS null_names,\n    SUM(CASE WHEN email IS NULL THEN 1 ELSE 0 END) AS null_emails,\n    SUM(CASE WHEN status IS NULL THEN 1 ELSE 0 END) AS null_status,\n    SUM(CASE WHEN age IS NULL THEN 1 ELSE 0 END) AS null_age,\n    COUNT(*) AS total_rows\n  FROM customers\n)\nSELECT column_name, null_count,\n  ROUND(null_count * 100.0 / total_rows, 2) AS null_pct,\n  CASE WHEN null_count = 0 THEN 'PASS' ELSE 'FAIL' END AS status\nFROM (\n  SELECT 'name' AS column_name, null_names AS null_count, total_rows FROM null_summary UNION ALL\n  SELECT 'email', null_emails, total_rows FROM null_summary UNION ALL\n  SELECT 'status', null_status, total_rows FROM null_summary UNION ALL\n  SELECT 'age', null_age, total_rows FROM null_summary\n) t ORDER BY null_count DESC;`,
      run: (src) => {
        const nullRows = src.filter(r => r.name === null || (typeof r.name === 'string' && r.name.trim() === '') || r.email === null || r.status === null)
        return { status: nullRows.length === 0 ? 'passed' : 'failed', message: `${nullRows.length} row(s) with null critical fields`, impacted: nullRows.length, details: nullRows.slice(0, 10).map(r => ({ id: r.id, name: r.name ?? 'NULL', email: r.email ?? 'NULL', status: r.status ?? 'NULL' })) }
      }
    },
    {
      id: 'duplicate_check', stepNo: '03', severity: 'critical',
      name: 'Duplicate Key Detection',
      description: 'Identify duplicate email addresses using ROW_NUMBER()',
      requiresTarget: false,
      sql: `-- Duplicate Detection using Window Functions\nWITH ranked_rows AS (\n  SELECT id, email, name,\n    ROW_NUMBER() OVER (PARTITION BY LOWER(TRIM(COALESCE(email,''))) ORDER BY id ASC) AS rn,\n    COUNT(*) OVER (PARTITION BY LOWER(TRIM(COALESCE(email,'')))) AS occurrence_count\n  FROM customers WHERE email IS NOT NULL\n)\nSELECT id, email, name, occurrence_count, 'DUPLICATE_EMAIL' AS violation_type\nFROM ranked_rows WHERE rn > 1 ORDER BY email, id;`,
      run: (src) => {
        const emailCounts = {}
        src.forEach(r => { if (r.email) { const k = r.email.toLowerCase().trim(); emailCounts[k] = (emailCounts[k] || []).concat(r) } })
        const dups = Object.values(emailCounts).filter(rows => rows.length > 1).flat().filter((r, i, arr) => arr.findIndex(x => x.id === r.id) === i)
        const uniqueDupEmails = [...new Set(Object.entries(emailCounts).filter(([, rows]) => rows.length > 1).map(([email]) => email))]
        return { status: dups.length === 0 ? 'passed' : 'failed', message: `${uniqueDupEmails.length} duplicate email(s) — ${dups.length} affected row(s)`, impacted: dups.length, details: dups.slice(0, 10).map(r => ({ id: r.id, email: r.email, name: r.name })) }
      }
    },
    {
      id: 'schema_validation', stepNo: '04', severity: 'high',
      name: 'Schema Validation',
      description: 'Validate column names, count and data types',
      requiresTarget: false,
      sql: `-- Schema Validation: Expected vs Actual Columns\nWITH expected_schema (col_name, expected_type) AS (\n  VALUES ('id','INTEGER'),('name','VARCHAR'),('email','VARCHAR'),('phone','VARCHAR'),('country','VARCHAR'),('join_date','VARCHAR'),('status','VARCHAR'),('age','INTEGER')\n)\nSELECT e.col_name, e.expected_type,\n  CASE WHEN a.col_name IS NOT NULL THEN 'PRESENT' ELSE 'MISSING' END AS presence_status,\n  CASE WHEN a.col_name IS NOT NULL THEN 'PASS' ELSE 'FAIL' END AS validation_status\nFROM expected_schema e\nLEFT JOIN (SELECT column_name AS col_name FROM information_schema.columns WHERE table_name='customers') a\nON LOWER(e.col_name) = LOWER(a.col_name)\nORDER BY validation_status DESC, e.col_name;`,
      run: (src) => {
        const expected = ['id', 'name', 'email', 'phone', 'country', 'join_date', 'status', 'age']
        const actual = src.length ? Object.keys(src[0]) : []
        const missing = expected.filter(c => !actual.includes(c))
        return { status: missing.length === 0 ? 'passed' : 'failed', message: missing.length === 0 ? `All ${expected.length} expected columns present` : `${missing.length} missing: ${missing.join(', ')}`, impacted: missing.length, details: missing.map(c => ({ column: c, status: 'MISSING', expected_type: 'VARCHAR/INT' })) }
      }
    },
    {
      id: 'referential_integrity', stepNo: '05', severity: 'high',
      name: 'Referential Integrity',
      description: 'Validate orders.customer_id → customers.id FK relationship',
      requiresTarget: false,
      sql: `-- Referential Integrity: Orders → Customers FK\nWITH orphan_orders AS (\n  SELECT o.order_id, o.customer_id, o.product, o.order_date\n  FROM orders o\n  WHERE NOT EXISTS (SELECT 1 FROM customers c WHERE c.id = o.customer_id)\n)\nSELECT (SELECT COUNT(*) FROM orders) AS total_orders, COUNT(*) AS orphan_count,\n  ROUND(COUNT(*) * 100.0 / NULLIF((SELECT COUNT(*) FROM orders), 0), 2) AS orphan_pct,\n  CASE WHEN COUNT(*) = 0 THEN 'PASS' ELSE 'FAIL' END AS validation_status\nFROM orphan_orders;`,
      run: (src) => {
        const { SOURCE_CUSTOMERS: SC, SOURCE_ORDERS: SO } = window.__DQA_DATA__ || {}
        const customers = SC || src
        const orders = SO || []
        const custIds = new Set(customers.map(c => c.id))
        const orphans = orders.filter(o => !custIds.has(o.customer_id))
        const uniqueOrphanIds = [...new Set(orphans.map(o => o.customer_id))]
        return { status: orphans.length === 0 ? 'passed' : 'failed', message: `${orphans.length} order(s) reference non-existent customer_id(s): ${uniqueOrphanIds.slice(0,5).join(', ')}${uniqueOrphanIds.length > 5 ? '…' : ''}`, impacted: orphans.length, details: orphans.slice(0, 10).map(o => ({ order_id: o.order_id, customer_id: o.customer_id, product: o.product })) }
      }
    },
    {
      id: 'completeness', stepNo: '06', severity: 'high',
      name: 'Data Completeness',
      description: 'Identify source records missing from target',
      requiresTarget: true,
      sql: `-- Data Completeness: Source Records Missing in Target\nWITH completeness_check AS (\n  SELECT s.id, s.name, s.email,\n    CASE WHEN t.id IS NULL THEN 'MISSING_IN_TARGET' ELSE 'PRESENT' END AS record_status\n  FROM customers s\n  LEFT JOIN target_customers t ON s.id = t.id\n)\nSELECT record_status, COUNT(*) AS record_count,\n  ROUND(COUNT(*) * 100.0 / SUM(COUNT(*)) OVER (), 2) AS pct\nFROM completeness_check GROUP BY record_status;`,
      run: (src, tgt) => {
        if (!tgt || tgt.length === 0) return { status: 'skipped', message: 'No target data', impacted: 0, details: [] }
        const tgtIds = new Set(tgt.map(r => r.id))
        const missing = src.filter(r => !tgtIds.has(r.id))
        return { status: missing.length <= 2 ? 'passed' : 'failed', message: `${missing.length} source record(s) not found in target`, impacted: missing.length, details: missing.slice(0, 10).map(r => ({ id: r.id, name: r.name, email: r.email })) }
      }
    },
    {
      id: 'aggregate_validation', stepNo: '07', severity: 'medium',
      name: 'Aggregate Validation',
      description: 'Compare SUM/AVG/MIN/MAX between source and target',
      requiresTarget: true,
      sql: `-- Aggregate Validation: Source vs Target Metrics\nWITH src_agg AS (\n  SELECT COUNT(*) AS row_count, AVG(age) AS avg_age, MIN(age) AS min_age, MAX(age) AS max_age, COUNT(DISTINCT country) AS unique_countries\n  FROM customers\n),\ntgt_agg AS (\n  SELECT COUNT(*) AS row_count, AVG(age) AS avg_age, MIN(age) AS min_age, MAX(age) AS max_age, COUNT(DISTINCT country) AS unique_countries\n  FROM target_customers\n)\nSELECT 'avg_age' AS metric, ROUND(s.avg_age, 1) AS source_val, ROUND(t.avg_age, 1) AS target_val\nFROM src_agg s, tgt_agg t\nUNION ALL\nSELECT 'unique_countries', s.unique_countries, t.unique_countries\nFROM src_agg s, tgt_agg t;`,
      run: (src, tgt) => {
        if (!tgt || tgt.length === 0) return { status: 'skipped', message: 'No target data', impacted: 0, details: [] }
        const avg = arr => { const v = arr.filter(x => x != null && !isNaN(x)); return v.length ? v.reduce((a,b)=>a+b,0)/v.length : 0 }
        const srcAvgAge = avg(src.map(r => r.age))
        const tgtAvgAge = avg(tgt.map(r => r.age))
        const ageDiff = Math.abs(srcAvgAge - tgtAvgAge)
        const passed = ageDiff <= 5
        return { status: passed ? 'passed' : 'failed', message: `Avg age: src=${srcAvgAge.toFixed(1)} tgt=${tgtAvgAge.toFixed(1)} (diff=${ageDiff.toFixed(1)})`, impacted: passed ? 0 : 1, details: passed ? [] : [{ metric: 'avg_age', source: srcAvgAge.toFixed(1), target: tgtAvgAge.toFixed(1), difference: ageDiff.toFixed(1) }] }
      }
    },
    {
      id: 'format_validation', stepNo: '08', severity: 'medium',
      name: 'Pattern & Format Validation',
      description: 'Validate email, phone, and country code formats',
      requiresTarget: false,
      sql: `-- Pattern & Format Validation\nSELECT id, email, phone, country,\n  CASE WHEN email IS NOT NULL AND email NOT LIKE '%@%' THEN 'INVALID_EMAIL' END AS email_issue,\n  CASE WHEN LENGTH(TRIM(country)) > 2 OR TRIM(country) != UPPER(TRIM(country)) THEN 'NON_STANDARD_COUNTRY' END AS country_issue\nFROM customers\nWHERE (email IS NOT NULL AND email NOT LIKE '%@%')\n   OR (LENGTH(TRIM(country)) > 2 OR TRIM(country) != UPPER(TRIM(country)))\nORDER BY id;`,
      run: (src) => {
        const issues = src.filter(r => {
          const badEmail = r.email !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email || '')
          const badCountry = r.country !== null && !/^[A-Z]{2}$/.test(String(r.country || '').trim())
          return badEmail || badCountry
        })
        return { status: issues.length === 0 ? 'passed' : 'failed', message: `${issues.length} record(s) with format violations`, impacted: issues.length, details: issues.slice(0, 10).map(r => ({ id: r.id, email: r.email ?? 'NULL', country: r.country, issue: !String(r.email||'').includes('@') ? 'Invalid email' : 'Non-standard country' })) }
      }
    },
    {
      id: 'validity_check', stepNo: '09', severity: 'medium',
      name: 'Data Validity Check',
      description: 'Validate age ranges and business constraints',
      requiresTarget: false,
      sql: `-- Data Validity: Business Constraint Checks\nSELECT id, name, age, status,\n  CASE WHEN age IS NOT NULL AND (age < 0 OR age > 120) THEN 'AGE_OUT_OF_RANGE'\n       WHEN age IS NOT NULL AND age < 18 THEN 'UNDERAGE_CUSTOMER' END AS age_violation,\n  CASE WHEN LOWER(TRIM(status)) NOT IN ('active','inactive','unknown') THEN 'INVALID_STATUS' END AS status_violation\nFROM customers\nWHERE (age IS NOT NULL AND (age < 0 OR age > 120))\n   OR (status IS NOT NULL AND LOWER(TRIM(status)) NOT IN ('active','inactive','unknown'))\nORDER BY id;`,
      run: (src) => {
        const issues = src.filter(r => (r.age !== null && (r.age < 0 || r.age > 120)) || (r.status !== null && !['active','inactive','unknown'].includes(String(r.status || '').toLowerCase())))
        return { status: issues.length === 0 ? 'passed' : 'failed', message: `${issues.length} validity violation(s) detected`, impacted: issues.length, details: issues.slice(0, 10).map(r => ({ id: r.id, name: r.name, age: r.age, status: r.status, issue: r.age < 0 ? 'Negative age' : r.age > 120 ? 'Age > 120' : 'Invalid status' })) }
      }
    },
    {
      id: 'consistency_check', stepNo: '10', severity: 'medium',
      name: 'Data Consistency Check',
      description: 'Detect mixed-case status, country, and name formatting',
      requiresTarget: false,
      sql: `-- Consistency: Format Standardization Check\nSELECT 'status' AS column_name, status AS raw_value,\n  CASE WHEN status = LOWER(TRIM(status)) THEN 'CONSISTENT' ELSE 'INCONSISTENT' END AS consistency_flag\nFROM customers WHERE status IS NOT NULL\nUNION ALL\nSELECT 'country', country,\n  CASE WHEN LENGTH(TRIM(country)) = 2 AND country = UPPER(TRIM(country)) THEN 'CONSISTENT' ELSE 'INCONSISTENT' END\nFROM customers WHERE country IS NOT NULL;`,
      run: (src) => {
        const inconsistent = src.filter(r => {
          const badStatus = r.status !== null && r.status !== String(r.status || '').toLowerCase().trim()
          const badCountry = r.country !== null && !/^[A-Z]{2}$/.test(String(r.country || '').trim())
          return badStatus || badCountry
        })
        return { status: inconsistent.length === 0 ? 'passed' : 'failed', message: `${inconsistent.length} record(s) with consistency issues`, impacted: inconsistent.length, details: inconsistent.slice(0, 10).map(r => ({ id: r.id, status: r.status, country: r.country })) }
      }
    },
    {
      id: 'business_rules', stepNo: '11', severity: 'standard',
      name: 'Business Rule Validation',
      description: 'Inactive customers should not have recent orders',
      requiresTarget: false,
      sql: `-- Business Rule: Inactive Customers with Recent Orders\nSELECT c.id AS customer_id, c.name, c.status,\n  COUNT(o.order_id) AS order_count, MAX(o.order_date) AS latest_order,\n  'INACTIVE_CUSTOMER_HAS_ORDERS' AS violation_type\nFROM customers c\nINNER JOIN orders o ON c.id = o.customer_id\nWHERE LOWER(TRIM(c.status)) IN ('inactive')\nGROUP BY c.id, c.name, c.status\nHAVING COUNT(o.order_id) > 0\nORDER BY order_count DESC;`,
      run: (src) => {
        const { SOURCE_ORDERS: SO } = window.__DQA_DATA__ || {}
        const orders = SO || []
        const orderCustIds = new Set(orders.map(o => o.customer_id))
        const violations = src.filter(r => ['inactive'].includes(String(r.status || '').toLowerCase()) && orderCustIds.has(r.id))
        return { status: violations.length === 0 ? 'passed' : 'failed', message: `${violations.length} inactive customer(s) have associated orders`, impacted: violations.length, details: violations.slice(0, 10).map(r => ({ id: r.id, name: r.name, status: r.status })) }
      }
    },
  ],
  orders: [
    {
      id: 'row_count', stepNo: '01', severity: 'critical',
      name: 'Row Count Validation',
      description: 'Compare source and target order counts',
      requiresTarget: true,
      sql: `SELECT COUNT(*) AS source_orders FROM orders;`,
      run: (src, tgt) => {
        if (!tgt || tgt.length === 0) return { status: 'skipped', message: 'No target data', impacted: 0, details: [] }
        const diff = src.length - tgt.length
        const passed = Math.abs(diff) <= Math.ceil(src.length * 0.05)
        return { status: passed ? 'passed' : 'failed', message: `${src.length} source ↔ ${tgt.length} target (${diff > 0 ? '-' : '+'}${Math.abs(diff)})`, impacted: Math.abs(diff), details: [] }
      }
    },
    {
      id: 'null_check', stepNo: '02', severity: 'critical',
      name: 'Null Value Validation',
      description: 'Detect null product, customer_id, or qty values',
      requiresTarget: false,
      sql: `SELECT id, order_id, customer_id, product, qty FROM orders WHERE product IS NULL OR customer_id IS NULL OR qty IS NULL;`,
      run: (src) => {
        const nullRows = src.filter(r => r.product === null || r.customer_id === null || r.qty === null)
        return { status: nullRows.length === 0 ? 'passed' : 'failed', message: `${nullRows.length} row(s) with null critical fields`, impacted: nullRows.length, details: nullRows.slice(0,10).map(r=>({order_id:r.order_id,customer_id:r.customer_id??'NULL',product:r.product??'NULL',qty:r.qty??'NULL'})) }
      }
    },
    {
      id: 'duplicate_check', stepNo: '03', severity: 'critical',
      name: 'Duplicate Order ID Detection',
      description: 'Identify duplicate order_id values',
      requiresTarget: false,
      sql: `SELECT order_id, COUNT(*) AS cnt FROM orders GROUP BY order_id HAVING COUNT(*) > 1 ORDER BY cnt DESC;`,
      run: (src) => {
        const counts = {}
        src.forEach(r => { if (r.order_id) { counts[r.order_id] = (counts[r.order_id] || 0) + 1 } })
        const dups = Object.entries(counts).filter(([,c]) => c > 1)
        const total = dups.reduce((a,[,c]) => a + c - 1, 0)
        return { status: dups.length === 0 ? 'passed' : 'failed', message: `${dups.length} duplicate order_id(s) — ${total} extra rows`, impacted: total, details: dups.slice(0,10).map(([order_id,count])=>({order_id,count})) }
      }
    },
    {
      id: 'validity_check', stepNo: '04', severity: 'high',
      name: 'Data Validity Check',
      description: 'Validate qty > 0 and price format',
      requiresTarget: false,
      sql: `SELECT order_id, qty, price FROM orders WHERE qty <= 0 OR price LIKE '$%';`,
      run: (src) => {
        const issues = src.filter(r => (r.qty !== null && r.qty <= 0) || String(r.price||'').startsWith('$'))
        return { status: issues.length === 0 ? 'passed' : 'failed', message: `${issues.length} validity violation(s) detected`, impacted: issues.length, details: issues.slice(0,10).map(r=>({order_id:r.order_id,qty:r.qty,price:r.price,issue:r.qty<=0?'Non-positive qty':'$ prefix in price'})) }
      }
    },
    {
      id: 'referential_integrity', stepNo: '05', severity: 'high',
      name: 'Referential Integrity',
      description: 'All order customer_ids must exist in customers table',
      requiresTarget: false,
      sql: `SELECT o.order_id, o.customer_id FROM orders o WHERE o.customer_id NOT IN (SELECT id FROM customers);`,
      run: (src) => {
        const { SOURCE_CUSTOMERS: SC } = window.__DQA_DATA__ || {}
        const custIds = new Set((SC || []).map(c => c.id))
        const orphans = src.filter(o => !custIds.has(o.customer_id))
        return { status: orphans.length === 0 ? 'passed' : 'failed', message: `${orphans.length} order(s) with invalid customer_id`, impacted: orphans.length, details: orphans.slice(0,10).map(o=>({order_id:o.order_id,customer_id:o.customer_id})) }
      }
    },
    {
      id: 'aggregate_validation', stepNo: '06', severity: 'medium',
      name: 'Aggregate Validation',
      description: 'Compare total qty and order count source vs target',
      requiresTarget: true,
      sql: `SELECT COUNT(*) AS orders, SUM(qty) AS total_qty FROM orders;`,
      run: (src, tgt) => {
        if (!tgt || tgt.length === 0) return { status: 'skipped', message: 'No target data', impacted: 0, details: [] }
        const srcQty = src.reduce((a,r) => a + (r.qty||0), 0)
        const tgtQty = tgt.reduce((a,r) => a + (r.qty||0), 0)
        const diff = Math.abs(srcQty - tgtQty)
        const passed = diff / Math.max(srcQty, 1) <= 0.05
        return { status: passed ? 'passed' : 'failed', message: `Total qty: src=${srcQty} tgt=${tgtQty} (diff=${diff})`, impacted: passed ? 0 : 1, details: passed ? [] : [{metric:'total_qty',source:srcQty,target:tgtQty,difference:diff}] }
      }
    },
    {
      id: 'format_validation', stepNo: '07', severity: 'medium',
      name: 'Format Validation',
      description: 'Validate price format and region casing',
      requiresTarget: false,
      sql: `SELECT order_id, price, region FROM orders WHERE price LIKE '$%' OR region != UPPER(SUBSTRING(region,1,1)) || LOWER(SUBSTRING(region,2));`,
      run: (src) => {
        const issues = src.filter(r => String(r.price||'').startsWith('$'))
        return { status: issues.length === 0 ? 'passed' : 'failed', message: `${issues.length} format issue(s)`, impacted: issues.length, details: issues.slice(0,10).map(r=>({order_id:r.order_id,price:r.price,issue:'$ prefix'})) }
      }
    },
    {
      id: 'business_rules', stepNo: '08', severity: 'standard',
      name: 'Business Rule Validation',
      description: 'Orders qty should not exceed 1000 units per line',
      requiresTarget: false,
      sql: `SELECT order_id, product, qty FROM orders WHERE qty > 1000;`,
      run: (src) => {
        const violations = src.filter(r => r.qty !== null && r.qty > 1000)
        return { status: violations.length === 0 ? 'passed' : 'failed', message: `${violations.length} order(s) with qty > 1000`, impacted: violations.length, details: violations.slice(0,10).map(r=>({order_id:r.order_id,product:r.product,qty:r.qty})) }
      }
    },
  ],
  products: [
    {
      id: 'row_count', stepNo: '01', severity: 'critical',
      name: 'Row Count Validation',
      description: 'Compare source and target product counts',
      requiresTarget: true,
      sql: `SELECT COUNT(*) AS source_products FROM products;`,
      run: (src, tgt) => {
        if (!tgt || tgt.length === 0) return { status: 'skipped', message: 'No target data', impacted: 0, details: [] }
        const diff = src.length - tgt.length
        const passed = Math.abs(diff) <= Math.ceil(src.length * 0.05)
        return { status: passed ? 'passed' : 'failed', message: `${src.length} source ↔ ${tgt.length} target (diff=${diff})`, impacted: Math.abs(diff), details: [] }
      }
    },
    {
      id: 'null_check', stepNo: '02', severity: 'critical',
      name: 'Null Value Validation',
      description: 'Detect null SKU, name, or category values',
      requiresTarget: false,
      sql: `SELECT product_id, name, sku, category FROM products WHERE sku IS NULL OR name IS NULL;`,
      run: (src) => {
        const nullRows = src.filter(r => r.sku === null || r.name === null)
        return { status: nullRows.length === 0 ? 'passed' : 'failed', message: `${nullRows.length} row(s) with null critical fields`, impacted: nullRows.length, details: nullRows.slice(0,10).map(r=>({product_id:r.product_id,name:r.name??'NULL',sku:r.sku??'NULL'})) }
      }
    },
    {
      id: 'duplicate_check', stepNo: '03', severity: 'critical',
      name: 'Duplicate Product ID Detection',
      description: 'Identify duplicate product_id values',
      requiresTarget: false,
      sql: `SELECT product_id, COUNT(*) AS cnt FROM products GROUP BY product_id HAVING COUNT(*) > 1;`,
      run: (src) => {
        const counts = {}
        src.forEach(r => { if (r.product_id) { counts[r.product_id] = (counts[r.product_id] || 0) + 1 } })
        const dups = Object.entries(counts).filter(([,c]) => c > 1)
        return { status: dups.length === 0 ? 'passed' : 'failed', message: `${dups.length} duplicate product_id(s)`, impacted: dups.length, details: dups.slice(0,10).map(([product_id,count])=>({product_id,count})) }
      }
    },
    {
      id: 'validity_check', stepNo: '04', severity: 'high',
      name: 'Data Validity Check',
      description: 'Validate non-negative stock and price format',
      requiresTarget: false,
      sql: `SELECT product_id, name, stock, price FROM products WHERE stock < 0 OR price LIKE '$%';`,
      run: (src) => {
        const issues = src.filter(r => (r.stock !== null && r.stock < 0) || String(r.price||'').startsWith('$'))
        return { status: issues.length === 0 ? 'passed' : 'failed', message: `${issues.length} validity violation(s)`, impacted: issues.length, details: issues.slice(0,10).map(r=>({product_id:r.product_id,stock:r.stock,price:r.price,issue:r.stock<0?'Negative stock':'$ prefix'})) }
      }
    },
    {
      id: 'aggregate_validation', stepNo: '05', severity: 'medium',
      name: 'Aggregate Validation',
      description: 'Compare total stock between source and target',
      requiresTarget: true,
      sql: `SELECT COUNT(*) AS products, SUM(stock) AS total_stock FROM products;`,
      run: (src, tgt) => {
        if (!tgt || tgt.length === 0) return { status: 'skipped', message: 'No target data', impacted: 0, details: [] }
        const srcStock = src.reduce((a,r)=>a+(r.stock||0),0)
        const tgtStock = tgt.reduce((a,r)=>a+(r.stock||0),0)
        const passed = Math.abs(srcStock - tgtStock) <= srcStock * 0.05
        return { status: passed ? 'passed' : 'failed', message: `Total stock: src=${srcStock} tgt=${tgtStock}`, impacted: passed ? 0 : 1, details: [] }
      }
    },
    {
      id: 'format_validation', stepNo: '06', severity: 'medium',
      name: 'Format Validation',
      description: 'Validate price format and category casing',
      requiresTarget: false,
      sql: `SELECT product_id, price, category FROM products WHERE price LIKE '$%';`,
      run: (src) => {
        const issues = src.filter(r => String(r.price||'').startsWith('$'))
        return { status: issues.length === 0 ? 'passed' : 'failed', message: `${issues.length} format issue(s)`, impacted: issues.length, details: issues.slice(0,10).map(r=>({product_id:r.product_id,price:r.price,category:r.category})) }
      }
    },
    {
      id: 'business_rules', stepNo: '07', severity: 'standard',
      name: 'Business Rule Validation',
      description: 'Products should have a valid category assigned',
      requiresTarget: false,
      sql: `SELECT product_id, name, category FROM products WHERE category IS NULL OR TRIM(category) = '';`,
      run: (src) => {
        const violations = src.filter(r => r.category === null || String(r.category||'').trim() === '')
        return { status: violations.length === 0 ? 'passed' : 'failed', message: `${violations.length} product(s) without a category`, impacted: violations.length, details: violations.slice(0,10).map(r=>({product_id:r.product_id,name:r.name,category:r.category})) }
      }
    },
  ],
}

const SEVERITY_ORDER   = ['critical', 'high', 'medium', 'standard']

function getValidationDefs(table) {
  return VALIDATION_DEFINITIONS[table] || []
}

// ── SQL Modal ──────────────────────────────────────────────────────────────────
function SQLModal({ sql, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div className="bg-surface-800 border border-surface-600 rounded-lg shadow-2xl max-w-2xl w-full mx-4 max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-surface-600">
          <div className="flex items-center gap-2">
            <Code2 size={13} className="text-accent-blue" />
            <span className="text-xs font-semibold text-white">Validation SQL</span>
          </div>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-300"><X size={14} /></button>
        </div>
        <div className="flex-1 overflow-auto p-4">
          <pre className="text-[11px] text-gray-300 font-mono whitespace-pre-wrap leading-relaxed">{sql}</pre>
        </div>
      </div>
    </div>
  )
}


// ── Validation Card ────────────────────────────────────────────────────────────
function ValidationCard({ validation, result, checked, onToggle, onRun, onViewSQL, expandedId, onToggleExpand, runningId }) {
  const status = result?.status || 'pending'
  const isRunning = runningId === validation.id

  const borderColor = status === 'passed' ? 'border-accent-green/50' : status === 'failed' ? 'border-accent-red/50' : 'border-surface-600'
  const headerBg    = status === 'passed' ? 'bg-accent-green/5'  : status === 'failed' ? 'bg-accent-red/5'  : ''

  const severityBadge = {
    critical: 'badge-error',
    high:     'badge-warning',
    medium:   'badge-info',
    standard: 'badge-success',
  }[validation.severity] || 'badge-info'

  const statusBadge = {
    passed:  <span className="badge-success text-[10px] px-1.5 py-0.5">PASSED</span>,
    failed:  <span className="badge-error   text-[10px] px-1.5 py-0.5">FAILED</span>,
    skipped: <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-700 text-gray-500">SKIPPED</span>,
    pending: <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface-700 text-gray-500">PENDING</span>,
    running: <span className="badge-info   text-[10px] px-1.5 py-0.5 animate-pulse">RUNNING</span>,
  }[isRunning ? 'running' : status] || null

  const isExpanded = expandedId === validation.id && status === 'failed'
  const hasDetails = result?.details && result.details.length > 0

  return (
    <div className={`panel border ${borderColor} flex flex-col min-w-[260px] max-w-[320px] flex-shrink-0`} style={{ width: '300px' }}>
      {/* Header */}
      <div className={`flex items-center gap-2 px-3 py-2 border-b border-surface-600 ${headerBg} rounded-t`}>
        <button onClick={() => onToggle(validation.id)} className="flex-shrink-0 text-gray-500 hover:text-gray-300">
          {checked ? <CheckSquare size={12} className="text-accent-blue" /> : <Square size={12} />}
        </button>
        <span className={`${severityBadge} text-[9px] uppercase tracking-wider flex-shrink-0`}>{validation.severity}</span>
        <div className="flex-1" />
        {statusBadge}
      </div>

      {/* Body */}
      <div className="px-3 py-2 flex-1">
        <div className="flex items-start gap-1.5 mb-1">
          <span className="text-[10px] text-gray-600 font-mono flex-shrink-0">{validation.stepNo}</span>
          <span className="text-xs font-semibold text-white leading-tight">{validation.name}</span>
        </div>
        <div className="text-[10px] text-gray-500 leading-snug">{validation.description}</div>
        {result && result.status !== 'pending' && (
          <div className="mt-2 space-y-0.5">
            <div className={`text-[11px] font-medium ${status === 'passed' ? 'text-accent-green' : status === 'failed' ? 'text-accent-red' : 'text-gray-500'}`}>
              {result.message}
            </div>
            {result.impacted !== undefined && result.impacted > 0 && (
              <div className="text-[10px] text-gray-500">Impacted: {result.impacted} record{result.impacted !== 1 ? 's' : ''}</div>
            )}
          </div>
        )}
        {validation.requiresTarget && !result && (
          <div className="mt-1 text-[10px] text-gray-600 italic">Requires target data</div>
        )}
      </div>

      {/* Footer */}
      <div className="px-3 py-2 border-t border-surface-600 flex items-center gap-2">
        <button onClick={() => onViewSQL(validation.id)} className="btn-ghost text-[10px] px-2 py-1">
          <Eye size={10} />View SQL
        </button>
        <div className="flex-1" />
        {status === 'failed' && hasDetails && (
          <button onClick={() => onToggleExpand(validation.id)} className="btn-ghost text-[10px] px-2 py-1">
            {isExpanded ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
            Details
          </button>
        )}
        {(status === 'pending' || status === 'skipped') && (
          <button onClick={() => onRun(validation)} disabled={isRunning} className="btn-primary text-[10px] px-2 py-1">
            {isRunning ? <Zap size={10} className="animate-pulse" /> : <Play size={10} />}
            Run
          </button>
        )}
        {status === 'passed' && (
          <button onClick={() => onRun(validation)} className="btn-ghost text-[10px] px-2 py-1">
            <RotateCcw size={10} />Re-run
          </button>
        )}
        {status === 'failed' && (
          <button onClick={() => onRun(validation)} disabled={isRunning} className="btn-danger text-[10px] px-2 py-1">
            <RotateCcw size={10} />Re-run
          </button>
        )}
      </div>

      {/* Expanded details */}
      {isExpanded && hasDetails && (
        <div className="border-t border-surface-600 overflow-auto max-h-40">
          <table className="w-full text-[10px] font-mono border-collapse">
            <thead>
              <tr>
                {Object.keys(result.details[0]).map(k => (
                  <th key={k} className="px-2 py-1 text-left text-gray-500 border-b border-surface-600 bg-surface-700/50">{k}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.details.slice(0, 5).map((row, i) => (
                <tr key={i} className="hover:bg-surface-700/30">
                  {Object.values(row).map((v, j) => (
                    <td key={j} className="px-2 py-1 text-gray-400 border-b border-surface-700">{v === null || v === undefined ? 'NULL' : String(v)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {result.details.length > 5 && (
            <div className="px-2 py-1 text-[10px] text-gray-600">+{result.details.length - 5} more rows…</div>
          )}
        </div>
      )}
    </div>
  )
}

// ── ETL Pipeline View ──────────────────────────────────────────────────────────
function ETLPipelineView({ selectedTable, setSelectedTable, currentData, saveToTarget, saved }) {
  const [validationResults, setValidationResults] = useState({})
  const [expandedId, setExpandedId]  = useState(null)
  const [sqlModalId, setSqlModalId]  = useState(null)
  const [runningId, setRunningId]    = useState(null)
  const [checkedIds, setCheckedIds]  = useState(() => {
    const defs = getValidationDefs('customers')
    return new Set(defs.map(d => d.id))
  })

  // Reset when table changes
  useEffect(() => {
    const defs = getValidationDefs(selectedTable)
    setCheckedIds(new Set(defs.map(d => d.id)))
    setValidationResults({})
    setExpandedId(null)
  }, [selectedTable])

  const definitions = getValidationDefs(selectedTable)
  const sourceRows  = TABLE_DATA[selectedTable] || []
  const targetRows  = (getTargetDB()[selectedTable] || [])

  const runValidation = async (def) => {
    setRunningId(def.id)
    await new Promise(r => setTimeout(r, 400))
    try {
      const result = def.run(sourceRows, targetRows)
      setValidationResults(prev => ({ ...prev, [def.id]: result }))
    } catch (e) {
      setValidationResults(prev => ({ ...prev, [def.id]: { status: 'failed', message: `Error: ${e.message}`, impacted: 0, details: [] } }))
    }
    setRunningId(null)
  }

  const runAll = async () => {
    const toRun = definitions.filter(d => checkedIds.has(d.id))
    for (const def of toRun) {
      await runValidation(def)
    }
  }

  const resetAll = () => {
    setValidationResults({})
    setExpandedId(null)
  }

  const toggleCheck = (id) => {
    setCheckedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleAll = () => {
    if (checkedIds.size === definitions.length) setCheckedIds(new Set())
    else setCheckedIds(new Set(definitions.map(d => d.id)))
  }

  const sqlModalDef = sqlModalId ? definitions.find(d => d.id === sqlModalId) : null

  // Group by severity
  const grouped = SEVERITY_ORDER.reduce((acc, sev) => {
    const defs = definitions.filter(d => d.severity === sev)
    if (defs.length) acc[sev] = defs
    return acc
  }, {})

  return (
    <div className="flex flex-col h-full gap-3 overflow-hidden">
      {/* Controls */}
      <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
        <button onClick={toggleAll} className="btn-ghost text-[11px]">
          {checkedIds.size === definitions.length ? <CheckSquare size={11} /> : <Square size={11} />}
          {checkedIds.size === definitions.length ? 'Deselect All' : 'Select All'}
        </button>
        <span className="text-[11px] text-gray-500">{checkedIds.size} selected</span>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={resetAll} className="btn-ghost text-[11px]">
            <RotateCcw size={11} />Reset
          </button>
          <button onClick={runAll} disabled={!!runningId || checkedIds.size === 0} className="btn-primary text-[11px]">
            {runningId ? <><Zap size={11} className="animate-pulse" />Running…</> : <><Play size={11} />Run Selected ({checkedIds.size})</>}
          </button>
          {currentData && (
            <button onClick={saveToTarget} className={`text-[11px] flex items-center gap-1.5 px-3 py-1.5 rounded border font-medium transition-all ${saved ? 'bg-accent-green/20 border-accent-green/40 text-accent-green' : 'btn-success'}`}>
              {saved ? <><FileCheck size={11} />Saved!</> : <><Save size={11} />Save to TargetDB</>}
            </button>
          )}
        </div>
      </div>

      {/* Validation cards grouped by severity */}
      <div className="flex-1 overflow-y-auto space-y-4 min-h-0">
        {Object.entries(grouped).map(([severity, defs]) => (
          <div key={severity}>
            <div className="flex items-center gap-2 mb-2">
              <span className={`text-[10px] font-bold uppercase tracking-widest ${
                severity === 'critical' ? 'text-accent-red' :
                severity === 'high'     ? 'text-accent-orange' :
                severity === 'medium'   ? 'text-accent-blue' :
                'text-accent-green'
              }`}>{severity}</span>
              <div className="flex-1 h-px bg-surface-600" />
              <span className="text-[10px] text-gray-600">{defs.length} check{defs.length !== 1 ? 's' : ''}</span>
            </div>
            <div className="flex flex-wrap gap-3">
              {defs.map(def => (
                <ValidationCard
                  key={def.id}
                  validation={def}
                  result={validationResults[def.id]}
                  checked={checkedIds.has(def.id)}
                  onToggle={toggleCheck}
                  onRun={runValidation}
                  onViewSQL={(id) => setSqlModalId(id)}
                  expandedId={expandedId}
                  onToggleExpand={(id) => setExpandedId(prev => prev === id ? null : id)}
                  runningId={runningId}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* SQL Modal */}
      {sqlModalId && sqlModalDef && (
        <SQLModal sql={sqlModalDef.sql} onClose={() => setSqlModalId(null)} />
      )}
    </div>
  )
}

// ─── Pipeline nodes ──────────────────────────────────────────────────────────
const NODE_TYPES = [
  { id: 'source',     label: 'Source Qualifier', icon: Database,  color: 'blue',   desc: 'Reads rows from SourceDB — click to inspect source data' },
  { id: 'expression', label: 'Expression',       icon: Code2,     color: 'purple', desc: 'Transforms column values using SQL — click to configure'  },
  { id: 'filter',     label: 'Filter',           icon: Filter,    color: 'orange', desc: 'Removes rows not matching conditions — click to build'    },
  { id: 'aggregator', label: 'Aggregator',       icon: Sigma,     color: 'teal',   desc: 'Groups & counts rows — click to configure'               },
  { id: 'target',     label: 'Target',           icon: Database,  color: 'green',  desc: 'Writes rows to TargetDB — click to preview output'       },
]

const NODE_COLORS = {
  blue:   'border-accent-blue/50   bg-accent-blue/10   text-accent-blue',
  purple: 'border-accent-purple/50 bg-accent-purple/10 text-accent-purple',
  orange: 'border-accent-orange/50 bg-accent-orange/10 text-accent-orange',
  teal:   'border-accent-teal/50   bg-accent-teal/10   text-accent-teal',
  green:  'border-accent-green/50  bg-accent-green/10  text-accent-green',
}

function PipelineNode({ node, active, onClick, count }) {
  const meta = NODE_TYPES.find(n => n.id === node.type)
  const Icon = meta.icon
  const cls  = NODE_COLORS[meta.color]
  return (
    <button
      onClick={onClick}
      title={meta.desc}
      className={`flex flex-col items-center gap-1.5 px-3 py-2.5 rounded-lg border transition-all cursor-pointer min-w-[100px] ${cls} ${
        active ? 'ring-2 ring-white/20 shadow-lg scale-105' : 'opacity-70 hover:opacity-100'
      }`}
    >
      <Icon size={16} />
      <div className="text-[10px] font-semibold text-center leading-tight">{meta.label}</div>
      {count !== undefined && <div className="text-[9px] opacity-70">{count} rows</div>}
    </button>
  )
}

function PipelineArrow({ active }) {
  return (
    <div className="flex items-center gap-0">
      <div className={`h-0.5 w-6 ${active ? 'bg-accent-blue' : 'bg-surface-500'} transition-colors`} />
      <svg width="8" height="8" viewBox="0 0 8 8">
        <path d="M0 0 L8 4 L0 8 Z" fill={active ? '#58a6ff' : '#3d444d'} />
      </svg>
    </div>
  )
}

function TransformLog({ entries }) {
  if (!entries.length) return (
    <div className="flex items-center justify-center h-20 text-xs text-gray-600">No transformations run yet</div>
  )
  return (
    <div className="space-y-1 p-2">
      {entries.map((e, i) => (
        <div key={i} className="flex items-center gap-2 px-2.5 py-1.5 rounded bg-surface-700/40 text-[11px]">
          {e.type === 'success'
            ? <CheckCircle2 size={11} className="text-accent-green flex-shrink-0" />
            : <AlertCircle size={11} className="text-accent-red flex-shrink-0" />}
          <span className="text-gray-500 font-mono flex-shrink-0">{e.time}</span>
          <span className={e.type === 'success' ? 'text-gray-300' : 'text-accent-red'}>{e.message}</span>
        </div>
      ))}
    </div>
  )
}

// ── Data-type helpers ─────────────────────────────────────────────────────────
function inferType(v) {
  if (v === null || v === undefined) return 'null'
  if (typeof v === 'boolean') return 'bool'
  if (typeof v === 'number')  return Number.isInteger(v) ? 'int' : 'float'
  const s = String(v).trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(s))  return 'date'
  if (/^-?\d+$/.test(s))              return 'int'
  if (/^-?\d+\.\d+$/.test(s))        return 'float'
  return 'string'
}
function getColTypes(rows) {
  if (!rows.length) return {}
  const types = {}
  Object.keys(rows[0]).forEach(col => {
    const vals = rows.map(r => r[col]).filter(v => v !== null && v !== undefined)
    types[col] = vals.length ? inferType(vals[0]) : 'null'
  })
  return types
}
const TYPE_COLOR = { int: 'text-blue-400', float: 'text-purple-400', string: 'text-green-400', date: 'text-orange-400', bool: 'text-teal-400', null: 'text-gray-600' }
function TypeTag({ type }) {
  return <span className={`text-[9px] font-mono ${TYPE_COLOR[type] ?? 'text-gray-500'}`}>{type}</span>
}

// ── Column Mapper ─────────────────────────────────────────────────────────────
function ColumnMapper({ sourceTable, currentData, onAddStep, onTargetTableChange }) {
  const srcRows  = currentData?.length ? currentData : TABLE_DATA[sourceTable] ?? []
  const srcCols  = Object.keys(srcRows[0] ?? {})
  const srcTypes = getColTypes(srcRows)

  // All available target tables (data + schema-only)
  const allTargetDB      = getTargetDB()
  const allTargetSchemas = getTargetSchemas()
  const tablesWithData   = Object.keys(allTargetDB).filter(k => allTargetDB[k].length > 0)
  const tablesSchemaOnly = Object.keys(allTargetSchemas).filter(k => !tablesWithData.includes(k))
  const allTargetTables  = [...new Set([sourceTable, ...tablesWithData, ...tablesSchemaOnly])]

  const [selectedTarget, setSelectedTarget] = useState(sourceTable)

  const tgtRows  = allTargetDB[selectedTarget] ?? []
  const tgtSchemaCols = allTargetSchemas[selectedTarget] ?? null
  // Column options: prefer live data cols, fall back to DDL schema, fall back to source cols
  const tgtCols  = tgtRows.length
    ? Object.keys(tgtRows[0])
    : tgtSchemaCols
      ? tgtSchemaCols
      : srcCols
  const tgtTypes = getColTypes(tgtRows)
  const hasTarget = tgtRows.length > 0 || tgtSchemaCols !== null

  const initMapping = () =>
    srcCols.map(col => ({
      src: col,
      tgt: tgtCols.includes(col) ? col : (tgtCols[srcCols.indexOf(col)] ?? tgtCols[0] ?? col),
      include: true,
    }))

  const [mapping, setMapping] = useState(initMapping)

  // Reset mapping when target table or source shape changes
  const resetKey = `${selectedTarget}:${srcCols.join(',')}`
  const [lastResetKey, setLastResetKey] = useState(resetKey)
  if (resetKey !== lastResetKey) { setLastResetKey(resetKey); setMapping(initMapping()) }

  const changeTarget = (name) => {
    setSelectedTarget(name)
    onTargetTableChange?.(name)
  }

  const updateTgt  = (i, v) => setMapping(p => p.map((m, j) => j === i ? { ...m, tgt: v }       : m))
  const toggleIncl = (i)    => setMapping(p => p.map((m, j) => j === i ? { ...m, include: !m.include } : m))
  const moveUp     = (i)    => { if (i === 0) return; setMapping(p => { const n=[...p]; [n[i-1],n[i]]=[n[i],n[i-1]]; return n }) }
  const moveDown   = (i)    => { if (i === mapping.length-1) return; setMapping(p => { const n=[...p]; [n[i],n[i+1]]=[n[i+1],n[i]]; return n }) }
  const resetMap   = ()     => setMapping(initMapping())

  const included   = mapping.filter(m => m.include)
  const isModified = included.some(m => m.src !== m.tgt) || included.length < mapping.length || mapping.some((m, i) => m.src !== srcCols[i])

  const generateSQL = () => {
    // Always alias every column, even when src === tgt. The engine only treats a SELECT
    // as a real column-reshaping projection when its column list contains "AS" — without
    // that, an exclude-only mapping (no renames) would be (mis)read as a no-op validation
    // SELECT and the excluded column would silently survive into the output.
    const cols = included.map(m => `${m.src} AS ${m.tgt}`).join(', ')
    return `-- Column mapping: ${sourceTable} → ${selectedTarget}\nSELECT ${cols}\nFROM ${sourceTable};`
  }

  if (srcCols.length === 0) return (
    <div className="flex items-center justify-center h-20 text-[11px] text-gray-600">Run the pipeline first to see columns</div>
  )

  return (
    <div className="p-3 space-y-3 overflow-auto h-full">

      {/* Target table selector */}
      <div className="flex items-center gap-2 p-2 rounded bg-surface-800 border border-surface-600">
        <Database size={11} className="text-accent-green flex-shrink-0" />
        <span className="text-[10px] text-gray-500 flex-shrink-0">Target table:</span>
        <select
          value={selectedTarget}
          onChange={e => changeTarget(e.target.value)}
          className="flex-1 bg-surface-700 border border-surface-600 rounded px-2 py-1 text-[11px] font-mono text-accent-green focus:outline-none focus:border-accent-green/50"
        >
          {allTargetTables.map(t => (
            <option key={t} value={t} className="bg-surface-800">
              {t}{allTargetDB[t]?.length > 0 ? ` (${allTargetDB[t].length} rows)` : tgtSchemaCols && t === selectedTarget ? ' (schema only)' : allTargetSchemas[t] ? ' (schema only)' : ' (new)'}
            </option>
          ))}
        </select>
        {hasTarget
          ? <span className="w-1.5 h-1.5 rounded-full bg-accent-green flex-shrink-0" title="Target table exists" />
          : <span className="w-1.5 h-1.5 rounded-full bg-accent-orange flex-shrink-0" title="New target" />}
      </div>

      {/* Column header row */}
      <div className="grid items-center gap-x-2 text-[9px] text-gray-500 uppercase tracking-widest pb-1 border-b border-surface-600"
        style={{ gridTemplateColumns: '16px 1fr 18px 1fr 36px' }}>
        <span />
        <span className="text-accent-blue">Source · {sourceTable}</span>
        <span />
        <span className="text-accent-green">Target · {selectedTarget}</span>
        <span />
      </div>

      {/* Mapping rows */}
      <div className="space-y-1.5">
        {mapping.map((m, i) => {
          const srcType = srcTypes[m.src] ?? 'string'
          const tgtType = tgtTypes[m.tgt] ?? srcType
          const renamed = m.include && m.src !== m.tgt
          return (
            <div key={m.src} className="grid items-center gap-x-2" style={{ gridTemplateColumns: '16px 1fr 18px 1fr 36px' }}>

              {/* include checkbox */}
              <input type="checkbox" checked={m.include} onChange={() => toggleIncl(i)}
                className="w-3 h-3 accent-accent-blue" />

              {/* source column + type */}
              <div className={`flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-mono
                ${m.include ? 'bg-surface-700/50 text-gray-200' : 'text-gray-600 line-through'}`}>
                <span className="truncate">{m.src}</span>
                <TypeTag type={srcType} />
              </div>

              {/* arrow */}
              <ArrowRight size={10} className={m.include ? 'text-gray-500' : 'text-gray-700'} />

              {/* target column dropdown + type */}
              <div className={`flex items-center gap-1.5 rounded border transition-colors
                ${!m.include
                  ? 'border-transparent'
                  : renamed
                    ? 'border-accent-green/50 bg-surface-700'
                    : 'border-surface-600 bg-surface-700'}`}>
                <select
                  value={m.tgt}
                  onChange={e => updateTgt(i, e.target.value)}
                  disabled={!m.include}
                  className={`flex-1 min-w-0 px-2 py-1 bg-transparent text-[11px] font-mono focus:outline-none
                    ${!m.include ? 'text-gray-700 cursor-not-allowed' : renamed ? 'text-accent-green' : 'text-white'}`}
                >
                  {tgtCols.map(c => (
                    <option key={c} value={c} className="bg-surface-800 text-gray-200">{c}</option>
                  ))}
                </select>
                {m.include && <TypeTag type={tgtType} />}
                {m.include && <span className="pr-1" />}
              </div>

              {/* reorder buttons */}
              <div className="flex flex-col">
                <button onClick={() => moveUp(i)}   disabled={i === 0}                  className="text-gray-600 hover:text-gray-300 disabled:opacity-20 leading-none"><ChevronUp size={10} /></button>
                <button onClick={() => moveDown(i)} disabled={i === mapping.length - 1} className="text-gray-600 hover:text-gray-300 disabled:opacity-20 leading-none"><ChevronDown size={10} /></button>
              </div>

            </div>
          )
        })}
      </div>

      {/* Summary + reset */}
      <div className="flex items-center gap-3 text-[10px] pt-1 border-t border-surface-700">
        <span className="text-gray-500"><span className="text-accent-green font-semibold">{included.length}</span> included</span>
        <span className="text-gray-500"><span className="text-accent-orange font-semibold">{mapping.length - included.length}</span> excluded</span>
        <span className="text-gray-500"><span className="text-accent-teal font-semibold">{included.filter(m => m.src !== m.tgt).length}</span> remapped</span>
        <button onClick={resetMap} className="ml-auto btn-ghost text-[10px] px-2 py-0.5"><RotateCcw size={9} /> Reset</button>
      </div>

      {/* Generated SQL */}
      {isModified && (
        <div>
          <div className="text-[10px] text-gray-500 mb-1">Generated SQL:</div>
          <pre className="text-[10px] font-mono text-gray-400 bg-surface-900 rounded p-2 border border-surface-600 whitespace-pre-wrap">{generateSQL()}</pre>
        </div>
      )}

      {/* Apply button */}
      <button
        onClick={() => onAddStep({ id: Date.now(), name: `Map ${sourceTable} → ${selectedTarget}`, sql: generateSQL(), enabled: false, ran: false, targetTable: selectedTarget })}
        disabled={!isModified}
        className="btn-primary text-[11px] w-full justify-center"
      >
        <Plus size={11} /> Apply Mapping as Step
      </button>
      {!isModified && (
        <div className="text-[10px] text-gray-600 text-center">Remap a column or exclude one to generate a step</div>
      )}
    </div>
  )
}

// ─── Filter Builder ───────────────────────────────────────────────────────────
function FilterBuilder({ table, onAddStep, onClose }) {
  const [conditions, setConditions] = useState([{ col: '', op: 'IS NOT NULL', val: '' }])
  const [logic, setLogic] = useState('AND')
  const cols = Object.keys(TABLE_DATA[table]?.[0] || {})

  const updateCond = (i, field, val) =>
    setConditions(prev => prev.map((c, j) => j === i ? { ...c, [field]: val } : c))

  const generateSQL = () => {
    const valid = conditions.filter(c => c.col)
    if (!valid.length) return ''
    const clauses = valid.map(c => {
      if (c.op === 'IS NULL')     return `${c.col} IS NULL`
      if (c.op === 'IS NOT NULL') return `${c.col} IS NOT NULL`
      if (c.op === 'LIKE')        return `${c.col} LIKE '%${c.val}%'`
      return `${c.col} ${c.op} '${c.val}'`
    })
    const where = clauses.length > 1 ? `(${clauses.join(` ${logic} `)})` : clauses[0]
    return `-- Keep only rows matching the condition below\nDELETE FROM ${table}\nWHERE NOT ${where};`
  }

  const apply = () => {
    const sql = generateSQL()
    if (!sql) return
    const label = conditions.filter(c => c.col).map(c => `${c.col} ${c.op}`).join(', ')
    onAddStep({ id: Date.now(), name: `Filter: ${label}`, sql, enabled: false, ran: false })
    onClose()
  }

  const needsValue = (op) => !['IS NULL', 'IS NOT NULL'].includes(op)

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-surface-600">
        <div className="flex items-center gap-2">
          <Filter size={12} className="text-accent-orange" />
          <span className="text-xs font-semibold text-accent-orange uppercase tracking-widest">Filter Builder</span>
          <span className="text-[10px] text-gray-500">— rows NOT matching will be deleted</span>
        </div>
        <button onClick={onClose} className="text-gray-500 hover:text-gray-300">
          <X size={14} />
        </button>
      </div>
      <div className="flex-1 overflow-auto p-3 space-y-3">
        <div className="space-y-2">
          {conditions.map((cond, i) => (
            <div key={i} className="flex items-center gap-2 flex-wrap">
              {i === 0
                ? <span className="text-[10px] text-gray-500 w-10 text-right">KEEP</span>
                : (
                  <button
                    onClick={() => setLogic(l => l === 'AND' ? 'OR' : 'AND')}
                    className="text-[10px] text-accent-blue w-10 text-right font-mono border border-accent-blue/30 rounded px-1 hover:bg-accent-blue/10"
                  >
                    {logic}
                  </button>
                )
              }
              <select
                value={cond.col}
                onChange={e => updateCond(i, 'col', e.target.value)}
                className="bg-surface-700 border border-surface-600 rounded px-2 py-1 text-xs text-gray-300 focus:outline-none"
              >
                <option value="">column…</option>
                {cols.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              <select
                value={cond.op}
                onChange={e => updateCond(i, 'op', e.target.value)}
                className="bg-surface-700 border border-surface-600 rounded px-2 py-1 text-xs text-gray-300 focus:outline-none"
              >
                <option value="IS NOT NULL">IS NOT NULL</option>
                <option value="IS NULL">IS NULL</option>
                <option value="=">=</option>
                <option value="!=">!=</option>
                <option value=">">{'>'}</option>
                <option value="<">{'<'}</option>
                <option value=">=">≥</option>
                <option value="<=">≤</option>
                <option value="LIKE">LIKE</option>
              </select>
              {needsValue(cond.op) && (
                <input
                  value={cond.val}
                  onChange={e => updateCond(i, 'val', e.target.value)}
                  placeholder="value"
                  className="bg-surface-700 border border-surface-600 rounded px-2 py-1 text-xs text-gray-300 w-24 focus:outline-none focus:border-accent-orange/50"
                />
              )}
              {conditions.length > 1 && (
                <button onClick={() => setConditions(prev => prev.filter((_, j) => j !== i))} className="text-gray-600 hover:text-accent-red">
                  <Trash2 size={10} />
                </button>
              )}
            </div>
          ))}
        </div>
        <button
          onClick={() => setConditions(prev => [...prev, { col: '', op: 'IS NOT NULL', val: '' }])}
          className="btn-ghost text-[11px]"
        >
          <Plus size={11} /> Add Condition
        </button>
        {generateSQL() && (
          <div className="font-mono text-[10px] text-gray-400 bg-surface-900 rounded p-2 whitespace-pre border border-surface-600">
            {generateSQL()}
          </div>
        )}
      </div>
      <div className="p-3 border-t border-surface-600 flex gap-2">
        <button onClick={onClose} className="btn-ghost text-[11px] flex-1 justify-center">Cancel</button>
        <button onClick={apply} disabled={!generateSQL()} className="btn-primary text-[11px] flex-1 justify-center">
          <Plus size={11} /> Add as Step
        </button>
      </div>
    </div>
  )
}

// ─── Expression quick-actions panel ─────────────────────────────────────────
function ExpressionPanel({ table, onInsertSQL, onClose }) {
  const quickActions = [
    { label: 'TRIM whitespace',     sql: `UPDATE ${table} SET name = TRIM(name)\nWHERE name IS NOT NULL;` },
    { label: 'LOWER case column',   sql: `UPDATE ${table} SET status = LOWER(status)\nWHERE status IS NOT NULL;` },
    { label: 'UPPER case column',   sql: `UPDATE ${table} SET status = UPPER(status)\nWHERE status IS NOT NULL;` },
    { label: 'NULL → default',      sql: `UPDATE ${table} SET email = 'N/A'\nWHERE email IS NULL;` },
    { label: 'Remove $ prefix',     sql: `UPDATE ${table} SET price = REPLACE(price,'$','')\nWHERE price LIKE '$%';` },
    { label: 'Strip non-digits',    sql: `UPDATE ${table} SET phone = REGEXP_REPLACE(phone,'[^0-9]','')\nWHERE phone IS NOT NULL;` },
  ]
  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-surface-600">
        <div className="flex items-center gap-2">
          <Code2 size={12} className="text-accent-purple" />
          <span className="text-xs font-semibold text-accent-purple uppercase tracking-widest">Expression Transformer</span>
          <span className="text-[10px] text-gray-500">— transforms column values via SQL</span>
        </div>
        <button onClick={onClose} className="text-gray-500 hover:text-gray-300"><X size={14} /></button>
      </div>
      <div className="flex-1 overflow-auto p-3 space-y-2">
        <div className="text-[11px] text-gray-500 mb-1">Click a template to insert into the active step editor:</div>
        <div className="grid grid-cols-2 gap-1.5">
          {quickActions.map(({ label, sql }) => (
            <button
              key={label}
              onClick={() => { onInsertSQL(sql); onClose() }}
              className="text-left px-2.5 py-2 rounded bg-surface-700 hover:bg-surface-600 border border-surface-600 hover:border-accent-purple/40 transition-colors group"
            >
              <div className="text-[11px] font-medium text-gray-300 group-hover:text-white">{label}</div>
              <div className="text-[10px] text-gray-600 font-mono truncate mt-0.5">{sql.split('\n')[0]}</div>
            </button>
          ))}
        </div>
        <div className="mt-2 text-[10px] text-gray-600 flex items-start gap-1.5">
          <Info size={10} className="flex-shrink-0 mt-0.5" />
          Select a step on the left, then edit its SQL in the editor below or use a template above.
        </div>
      </div>
    </div>
  )
}

// ─── Aggregator panel ────────────────────────────────────────────────────────
function AggregatorPanel({ table, onAddStep, onClose }) {
  const cols = Object.keys(TABLE_DATA[table]?.[0] || {})
  const [groupByCols, setGroupByCols] = useState([cols[0] || ''])
  const [aggregates, setAggregates] = useState([{ fn: 'COUNT', col: '*', alias: 'row_count' }])

  const FN_OPTIONS = ['COUNT', 'SUM', 'AVG', 'MIN', 'MAX']

  const toggleGroupCol = (col) =>
    setGroupByCols(prev =>
      prev.includes(col) ? prev.filter(c => c !== col) : [...prev, col]
    )

  const updateAgg = (i, field, val) =>
    setAggregates(prev => prev.map((a, j) => j === i ? { ...a, [field]: val } : a))

  const generateSQL = () => {
    if (!groupByCols.length) return ''
    const selectCols = [
      ...groupByCols,
      ...aggregates.map(a => `${a.fn}(${a.col}) AS ${a.alias || a.fn.toLowerCase()}`)
    ].join(', ')
    return `SELECT ${selectCols}\nFROM ${table}\nGROUP BY ${groupByCols.join(', ')}\nORDER BY ${groupByCols[0]};`
  }

  const apply = () => {
    const sql = generateSQL()
    if (!sql) return
    onAddStep({ id: Date.now(), name: `Aggregate by ${groupByCols.join(', ')}`, sql, enabled: false, ran: false })
    onClose()
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-surface-600">
        <div className="flex items-center gap-2">
          <Sigma size={12} className="text-accent-teal" />
          <span className="text-xs font-semibold text-accent-teal uppercase tracking-widest">Aggregator</span>
          <span className="text-[10px] text-gray-500">— GROUP BY builder</span>
        </div>
        <button onClick={onClose} className="text-gray-500 hover:text-gray-300"><X size={14} /></button>
      </div>
      <div className="flex-1 overflow-auto p-3 space-y-4">
        {/* Group By columns */}
        <div>
          <div className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest mb-2">Group By</div>
          <div className="flex flex-wrap gap-1.5">
            {cols.map(col => (
              <button
                key={col}
                onClick={() => toggleGroupCol(col)}
                className={`px-2 py-1 rounded text-[11px] font-mono border transition-colors ${
                  groupByCols.includes(col)
                    ? 'bg-accent-teal/20 border-accent-teal/50 text-accent-teal'
                    : 'bg-surface-700 border-surface-600 text-gray-400 hover:border-accent-teal/30'
                }`}
              >
                {col}
              </button>
            ))}
          </div>
        </div>

        {/* Aggregates */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <div className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest">Aggregate Functions</div>
            <button
              onClick={() => setAggregates(prev => [...prev, { fn: 'COUNT', col: cols[0] || '*', alias: `col_${prev.length + 1}` }])}
              className="text-[10px] text-accent-teal hover:text-accent-teal/80 flex items-center gap-1"
            >
              <Plus size={10} /> Add
            </button>
          </div>
          <div className="space-y-1.5">
            {aggregates.map((agg, i) => (
              <div key={i} className="flex items-center gap-2">
                <select value={agg.fn} onChange={e => updateAgg(i, 'fn', e.target.value)}
                  className="bg-surface-700 border border-surface-600 rounded px-2 py-1 text-xs text-gray-300 focus:outline-none">
                  {FN_OPTIONS.map(f => <option key={f} value={f}>{f}</option>)}
                </select>
                <select value={agg.col} onChange={e => updateAgg(i, 'col', e.target.value)}
                  className="bg-surface-700 border border-surface-600 rounded px-2 py-1 text-xs text-gray-300 focus:outline-none flex-1">
                  <option value="*">* (all rows)</option>
                  {cols.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
                <span className="text-[10px] text-gray-600">AS</span>
                <input value={agg.alias} onChange={e => updateAgg(i, 'alias', e.target.value)}
                  className="bg-surface-700 border border-surface-600 rounded px-2 py-1 text-xs text-gray-300 w-24 focus:outline-none focus:border-accent-teal/50"
                  placeholder="alias" />
                {aggregates.length > 1 && (
                  <button onClick={() => setAggregates(prev => prev.filter((_, j) => j !== i))} className="text-gray-600 hover:text-accent-red">
                    <Trash2 size={10} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Preview SQL */}
        {generateSQL() && (
          <div className="font-mono text-[10px] text-gray-400 bg-surface-900 rounded p-2 whitespace-pre border border-surface-600">
            {generateSQL()}
          </div>
        )}
      </div>
      <div className="p-3 border-t border-surface-600 flex gap-2">
        <button onClick={onClose} className="btn-ghost text-[11px] flex-1 justify-center">Cancel</button>
        <button onClick={apply} disabled={!groupByCols.length} className="btn-primary text-[11px] flex-1 justify-center">
          <Plus size={11} /> Add as Step
        </button>
      </div>
    </div>
  )
}

// ─── Save Rule Modal ──────────────────────────────────────────────────────────
const ALL_TABLES = ['customers', 'orders', 'products']

function SaveRuleModal({ step, currentTable, onSave, onClose }) {
  const [name, setName]       = useState(step.name || 'Untitled Rule')
  const [desc, setDesc]       = useState('')
  const [tables, setTables]   = useState([currentTable])

  const sqlWithPlaceholder = step.sql.replace(new RegExp(`\\b${currentTable}\\b`, 'g'), '{table}')

  const toggle = (t) => setTables(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t])

  const buildRule = () => ({
    id: `user-${Date.now()}`,
    name: name.trim(),
    description: desc.trim() || `Custom rule: ${name.trim()}`,
    icon: '⭐',
    columns: [],
    tables,
    sql: sqlWithPlaceholder,
  })

  const handleSave = () => { onSave(buildRule()); onClose() }

  const handleSaveAndDownload = () => {
    const rule = buildRule()
    onSave(rule)
    downloadJSON(rule, `rule-${rule.name.toLowerCase().replace(/\s+/g, '-')}.json`)
    onClose()
  }

  const disabled = !name.trim() || tables.length === 0

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div className="bg-surface-800 border border-surface-600 rounded-lg shadow-2xl w-full max-w-md mx-4 flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-surface-600">
          <div className="flex items-center gap-2">
            <Star size={13} className="text-accent-teal" />
            <span className="text-xs font-semibold text-white">Save as Reusable Rule</span>
          </div>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-300"><X size={14} /></button>
        </div>

        <div className="p-4 space-y-3">
          <div>
            <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Rule name</div>
            <input
              value={name}
              onChange={e => setName(e.target.value)}
              className="w-full bg-surface-700 border border-surface-600 rounded px-2 py-1.5 text-xs text-white focus:outline-none focus:border-accent-teal/50"
            />
          </div>

          <div>
            <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">Description <span className="normal-case">(optional)</span></div>
            <input
              value={desc}
              onChange={e => setDesc(e.target.value)}
              placeholder="What does this rule do?"
              className="w-full bg-surface-700 border border-surface-600 rounded px-2 py-1.5 text-xs text-gray-300 focus:outline-none focus:border-accent-teal/50"
            />
          </div>

          <div>
            <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1.5">Applies to tables</div>
            <div className="flex gap-2">
              {ALL_TABLES.map(t => (
                <button
                  key={t}
                  onClick={() => toggle(t)}
                  className={`px-3 py-1 rounded text-[11px] font-mono border transition-colors ${
                    tables.includes(t)
                      ? 'bg-accent-teal/20 border-accent-teal/50 text-accent-teal'
                      : 'bg-surface-700 border-surface-600 text-gray-400 hover:border-accent-teal/30'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            {tables.length === 0 && <div className="text-[10px] text-accent-orange mt-1">Select at least one table</div>}
          </div>

          <div>
            <div className="text-[10px] text-gray-500 uppercase tracking-widest mb-1">SQL preview <span className="normal-case text-gray-600">(table name → &#123;table&#125;)</span></div>
            <pre className="text-[10px] font-mono text-gray-400 bg-surface-900 rounded p-2 border border-surface-600 max-h-28 overflow-auto whitespace-pre-wrap">{sqlWithPlaceholder}</pre>
          </div>
        </div>

        <div className="flex gap-2 px-4 py-3 border-t border-surface-600">
          <button onClick={onClose} className="btn-ghost text-[11px] flex-1 justify-center">Cancel</button>
          <button onClick={handleSaveAndDownload} disabled={disabled} className="btn-ghost text-[11px] px-3 flex items-center gap-1.5">
            <Download size={11} /> JSON
          </button>
          <button onClick={handleSave} disabled={disabled} className="btn-primary text-[11px] flex-1 justify-center">
            <Save size={11} /> Save Rule
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Rule Library panel ──────────────────────────────────────────────────────
function RuleLibrary({ table, userRules, setUserRules, onApplyRule, onClose, existingSteps = [] }) {
  const applyRule = (rule) => {
    const adapted = adaptRule(rule, table)
    const sql = adapted ? adapted.sql : rule.sql.replace(/\{table\}/g, table)
    if (existingSteps.some(s => s.sql.trim() === sql.trim())) return
    onApplyRule({ id: Date.now(), name: rule.name, sql, enabled: false, ran: false })
    onClose()
  }

  const deleteUserRule = (id) => {
    const updated = userRules.filter(r => r.id !== id)
    setUserRules(updated)
    try { localStorage.setItem('dqa_saved_rules', JSON.stringify(updated)) } catch {}
  }

  const compatibleUserRules = userRules.filter(r => adaptRule(r, table))
  const otherUserRules      = userRules.filter(r => !adaptRule(r, table))
  const compatibleBuiltIn   = REUSABLE_RULES.map(r => adaptRule(r, table)).filter(Boolean)

  const exportAll = () => downloadJSON(userRules, 'saved-rules.json')

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-surface-600">
        <div className="flex items-center gap-2">
          <BookOpen size={12} className="text-accent-teal" />
          <span className="text-xs font-semibold text-accent-teal uppercase tracking-widest">Rule Library</span>
          <span className="text-[10px] text-gray-500">— for <span className="font-mono">{table}</span></span>
        </div>
        <div className="flex items-center gap-2">
          {userRules.length > 0 && (
            <button onClick={exportAll} className="btn-ghost text-[10px] px-2 py-1" title="Export all saved rules as JSON">
              <Download size={10} /> Export JSON
            </button>
          )}
          <button onClick={onClose} className="text-gray-500 hover:text-gray-300"><X size={14} /></button>
        </div>
      </div>
      <div className="flex-1 overflow-auto p-2 space-y-1">
        {compatibleUserRules.length > 0 && (
          <>
            <div className="text-[10px] text-accent-teal px-2 py-1 uppercase tracking-widest font-semibold">Your rules — compatible with {table}</div>
            {compatibleUserRules.map(rule => (
              <RuleCard key={rule.id} rule={rule} table={table} onApply={() => applyRule(rule)} onDelete={() => deleteUserRule(rule.id)} showDelete />
            ))}
          </>
        )}
        {otherUserRules.length > 0 && (
          <>
            <div className="text-[10px] text-gray-600 px-2 py-1 uppercase tracking-widest mt-1">Your rules — other tables</div>
            {otherUserRules.map(rule => (
              <RuleCard key={rule.id} rule={rule} table={table} onApply={null} onDelete={() => deleteUserRule(rule.id)} showDelete dimmed />
            ))}
          </>
        )}
        {compatibleBuiltIn.length > 0 && (
          <>
            <div className="text-[10px] text-gray-500 px-2 py-1 uppercase tracking-widest mt-2">Built-in rules for {table}</div>
            {compatibleBuiltIn.map(rule => (
              <RuleCard key={rule.id} rule={rule} table={table} onApply={() => applyRule(rule)} />
            ))}
          </>
        )}
        {compatibleUserRules.length === 0 && compatibleBuiltIn.length === 0 && userRules.length === 0 && (
          <div className="text-[10px] text-gray-600 px-2 py-2">No rules yet. Save a step using ⭐ to build your library.</div>
        )}
      </div>
    </div>
  )
}

function RuleCard({ rule, table, onApply, onDelete, showDelete, dimmed }) {
  return (
    <div className={`flex items-start gap-2 px-2.5 py-2 rounded transition-colors group ${dimmed ? 'bg-surface-700/20 opacity-50' : 'bg-surface-700/50 hover:bg-surface-700'}`}>
      <span className="text-base leading-none mt-0.5">{rule.icon || '📋'}</span>
      <div className="flex-1 min-w-0">
        <div className="text-[11px] font-semibold text-gray-300">{rule.name}</div>
        <div className="text-[10px] text-gray-500 mt-0.5 truncate">{rule.description}</div>
        <div className="flex flex-wrap gap-1 mt-1">
          {rule.tables?.map(t => (
            <span key={t} className={`text-[9px] px-1.5 rounded font-mono ${t === table ? 'bg-accent-teal/20 text-accent-teal' : 'bg-surface-600 text-gray-500'}`}>{t}</span>
          ))}
          {rule.columns?.length > 0 && rule.columns.map(c => (
            <span key={c} className="text-[9px] px-1 rounded bg-surface-600 text-gray-400 font-mono">{c}</span>
          ))}
        </div>
      </div>
      <div className="flex gap-1 flex-shrink-0">
        {showDelete && (
          <button onClick={onDelete} className="opacity-0 group-hover:opacity-100 text-gray-600 hover:text-accent-red p-1">
            <Trash2 size={10} />
          </button>
        )}
        {onApply && (
          <button onClick={onApply} className="btn-primary text-[10px] px-2 py-1">
            Use
          </button>
        )}
      </div>
    </div>
  )
}

// ────────────────────────────────────────────────────────────────────────────

const DEMO_STEPS = {
  customers: [
    {
      name: '[Profiling] Analyze Source Data',
      sql: `-- DATA PROFILING: Understand the shape of source data\nSELECT\n  COUNT(*) AS total_rows,\n  COUNT(DISTINCT id) AS unique_ids,\n  COUNT(CASE WHEN name IS NULL OR TRIM(name) = '' THEN 1 END) AS blank_names,\n  COUNT(email) AS non_null_emails,\n  COUNT(DISTINCT LOWER(status)) AS status_variants,\n  MIN(age) AS min_age,\n  MAX(age) AS max_age,\n  COUNT(CASE WHEN age < 0 OR age > 100 THEN 1 END) AS invalid_ages\nFROM customers;`,
    },
    {
      name: '[Standardization] Title-Case Customer Names',
      sql: `-- DATA STANDARDIZATION: Trim whitespace and apply Title Case to every word\n-- Fixes: JOHN DOE → John Doe, jane smith → Jane Smith, jOhN doE → John Doe\nUPDATE customers\nSET name = TRIM(name);\n\nUPDATE customers\nSET name = INITCAP(name)\nWHERE name IS NOT NULL AND TRIM(name) != '';`,
    },
    {
      name: '[Validity] Nullify Invalid Email Formats',
      sql: `-- DATA VALIDITY: Email needs a non-empty local part, an @, a domain, and a dot\n-- Fixes: john.com → NULL, abc@ → NULL, @gmail.com → NULL\n-- The row itself is kept here — missing/invalid emails are removed later in one\n-- single "mandatory fields" pass so we never delete on cleanup steps\nUPDATE customers\nSET email = NULL\nWHERE email IS NOT NULL\n  AND email NOT REGEXP '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$';`,
    },
    {
      name: '[Standardization] Normalize Phone Numbers',
      sql: `-- DATA STANDARDIZATION: Strip dashes, dots, spaces and parentheses → digits only\n-- Fixes: 555-901-2345 → 5559012345, (555) 901-2345 → 5559012345\nUPDATE customers\nSET phone = REGEXP_REPLACE(phone, '[^0-9A-Za-z]', '')\nWHERE phone IS NOT NULL;\n\n-- DATA VALIDITY: A phone number that still contains letters after cleanup is unusable\n-- Fixes: 555ABC1234 → NULL\nUPDATE customers\nSET phone = NULL\nWHERE phone IS NOT NULL AND phone REGEXP '[A-Za-z]';`,
    },
    {
      name: '[Consistency] Normalize Country Codes',
      sql: `-- DATA CONSISTENCY: Map full country names / aliases to a short code\n-- (these are the business-defined codes from the requirements, not full ISO-3166)\nUPDATE customers SET country = 'US'  WHERE country IN ('USA', 'United States', 'us');\nUPDATE customers SET country = 'IND' WHERE country IN ('India');\nUPDATE customers SET country = 'UK'  WHERE country IN ('United Kingdom');\nUPDATE customers SET country = 'CA'  WHERE country IN ('Canada');\n-- Anything left (already a code, or unrecognized) is just uppercased/trimmed —\n-- country is NOT a mandatory field, so unknown values are cleaned, never removed\nUPDATE customers SET country = UPPER(TRIM(country)) WHERE country IS NOT NULL;`,
    },
    {
      name: '[Standardization] Standardize Join Dates (DD-MM-YYYY)',
      sql: `-- DATA STANDARDIZATION: Convert every incoming format to DD-MM-YYYY\n-- Fixes: 2024-05-20 → 20-05-2024, 05/20/2024 → 20-05-2024, May 20 2024 → 20-05-2024\n-- Unparseable values (e.g. "not-a-date") are left untouched rather than corrupted\nUPDATE customers\nSET join_date = FORMAT_DATE_DMY(join_date)\nWHERE join_date IS NOT NULL;`,
    },
    {
      name: '[Validity] Nullify Invalid Age Values',
      sql: `-- DATA VALIDITY: Age must be a realistic value between 0 and 100\n-- Fixes: -5 → NULL, 150 → NULL\nUPDATE customers\nSET age = NULL\nWHERE age < 0 OR age > 100;`,
    },
    {
      name: '[Consistency] Standardize Status Values',
      sql: `-- DATA CONSISTENCY: Normalize case variants to the two valid values\n-- Fixes: ACTIVE/Active → active, INACTIVE/Inactive → inactive\nUPDATE customers\nSET status = LOWER(TRIM(status))\nWHERE status IS NOT NULL;\n\n-- Unsupported values (enabled, disabled, pending, unknown, ...) aren't valid business\n-- states for this field — nullified rather than guessed at. status is NOT mandatory,\n-- so this never causes a row to be dropped.\nUPDATE customers\nSET status = NULL\nWHERE status IS NOT NULL AND status NOT IN ('active', 'inactive');`,
    },
    {
      name: '[Completeness] Remove Rows Missing Mandatory Fields',
      sql: `-- DATA COMPLETENESS: name and email are the ONLY mandatory fields on this table.\n-- phone / age / country / join_date / status are cleaned above but never cause a\n-- row to be removed — only a missing name or a missing (invalid) email does.\nDELETE FROM customers\nWHERE (name IS NULL OR TRIM(name) = '') OR email IS NULL;`,
    },
    {
      name: '[Uniqueness] Remove Duplicate Emails',
      sql: `-- DATA UNIQUENESS: Keep only the row with the lowest ID\n-- for each duplicate email address\nDELETE FROM customers\nWHERE id NOT IN (\n  SELECT MIN(id)\n  FROM customers\n  WHERE email IS NOT NULL\n  GROUP BY LOWER(TRIM(email))\n)\nAND email IS NOT NULL;`,
    },
    {
      name: '[Accuracy] Validate Final Row Count',
      sql: `-- DATA ACCURACY: Confirm the cleaned dataset is dashboard-ready\nSELECT\n  COUNT(*) AS total_rows,\n  COUNT(CASE WHEN name IS NULL OR TRIM(name)='' THEN 1 END) AS blank_names,\n  COUNT(CASE WHEN email IS NULL THEN 1 END) AS null_emails,\n  COUNT(CASE WHEN age < 0 OR age > 100 THEN 1 END) AS invalid_ages,\n  COUNT(DISTINCT LOWER(status)) AS status_variants\nFROM customers;`,
    },
  ],
  orders: [
    {
      name: '[Profiling] Analyze Orders Data',
      sql: `-- DATA PROFILING: Understand order data shape\nSELECT\n  COUNT(*) AS total_orders,\n  COUNT(DISTINCT order_id) AS unique_order_ids,\n  COUNT(CASE WHEN qty <= 0 THEN 1 END) AS invalid_qty,\n  COUNT(CASE WHEN product IS NULL THEN 1 END) AS null_products,\n  COUNT(CASE WHEN price LIKE '$%' THEN 1 END) AS dollar_prefix_prices\nFROM orders;`,
    },
    {
      name: '[Validity] Remove Zero / Negative Quantity',
      sql: `-- DATA VALIDITY: Orders must have positive quantity\nDELETE FROM orders\nWHERE qty <= 0;`,
    },
    {
      name: '[Completeness] Remove NULL Product Orders',
      sql: `-- DATA COMPLETENESS: Orders without a product are incomplete\nDELETE FROM orders\nWHERE product IS NULL;`,
    },
    {
      name: '[Standardization] Clean Price — Remove $ Prefix',
      sql: `-- DATA STANDARDIZATION: Price must be a clean numeric string\nUPDATE orders\nSET price = REPLACE(price, '$', '')\nWHERE price LIKE '$%';`,
    },
    {
      name: '[Standardization] Standardize Order Dates',
      sql: `-- DATA STANDARDIZATION: Convert all order_date formats to ISO 8601 (YYYY-MM-DD)\n-- Fixes: 04/01/2024 → 2024-04-01, Jun 5 2024 → 2024-06-05, Aug 10 2024 → 2024-08-10\nUPDATE orders SET order_date = FORMAT_DATE_ISO(order_date) WHERE order_date IS NOT NULL;`,
    },
    {
      name: '[Uniqueness] Remove Duplicate Order IDs',
      sql: `-- DATA UNIQUENESS: Keep only first occurrence of each order_id\nDELETE FROM orders\nWHERE rowid NOT IN (\n  SELECT MIN(rowid)\n  FROM orders\n  GROUP BY order_id\n);`,
    },
    {
      name: '[Consistency] Standardize Region Casing',
      sql: `-- DATA CONSISTENCY: Normalize region to Title Case\nUPDATE orders\nSET region = CASE\n  WHEN UPPER(TRIM(region)) = 'NORTH AMERICA' THEN 'North America'\n  WHEN UPPER(TRIM(region)) = 'EUROPE'        THEN 'Europe'\n  WHEN UPPER(TRIM(region)) = 'ASIA PACIFIC'  THEN 'Asia Pacific'\n  ELSE region\nEND;`,
    },
    {
      name: '[Accuracy] Remove Orphaned Orders',
      sql: `-- DATA ACCURACY: Remove orders whose customer_id has no matching customer\n-- customer_ids 99, 999, and 850 do not exist in the customers table\nDELETE FROM orders\nWHERE customer_id IN (99, 999, 850);`,
    },
    {
      name: '[Cleansing] Final Clean Orders Snapshot',
      sql: `-- DATA CLEANSING COMPLETE: Preview final cleaned orders\nSELECT * FROM orders\nORDER BY order_id\nLIMIT 20;`,
    },
  ],
  products: [
    {
      name: '[Profiling] Analyze Products Data',
      sql: `-- DATA PROFILING\nSELECT\n  COUNT(*) AS total,\n  COUNT(DISTINCT product_id) AS unique_product_ids,\n  COUNT(CASE WHEN stock < 0 THEN 1 END) AS negative_stock,\n  COUNT(CASE WHEN sku IS NULL THEN 1 END) AS null_skus,\n  COUNT(CASE WHEN category IS NULL THEN 1 END) AS null_categories,\n  COUNT(CASE WHEN price LIKE '$%' THEN 1 END) AS dollar_prices\nFROM products;`,
    },
    {
      name: '[Validity] Fix Negative Stock to Zero',
      sql: `-- DATA VALIDITY: Stock cannot be negative\nUPDATE products\nSET stock = 0\nWHERE stock < 0;`,
    },
    {
      name: '[Completeness] Default NULL Category',
      sql: `-- DATA COMPLETENESS: Replace NULL category with Uncategorized\nUPDATE products\nSET category = 'Uncategorized'\nWHERE category IS NULL;`,
    },
    {
      name: '[Standardization] Clean Price — Remove $ Prefix',
      sql: `-- DATA STANDARDIZATION: Price must be clean numeric\nUPDATE products\nSET price = REPLACE(price, '$', '')\nWHERE price LIKE '$%';`,
    },
    {
      name: '[Uniqueness] Remove Duplicate Product IDs',
      sql: `-- DATA UNIQUENESS: Keep only the first occurrence of each product_id\nDELETE FROM products\nWHERE rowid NOT IN (\n  SELECT MIN(rowid)\n  FROM products\n  GROUP BY product_id\n);`,
    },
    {
      name: '[Consistency] Standardize Category Casing',
      sql: `-- DATA CONSISTENCY: Normalize category to Title Case\nUPDATE products\nSET category = CASE\n  WHEN UPPER(TRIM(category)) = 'ELECTRONICS'  THEN 'Electronics'\n  WHEN UPPER(TRIM(category)) = 'ACCESSORIES'  THEN 'Accessories'\n  WHEN UPPER(TRIM(category)) = 'FURNITURE'    THEN 'Furniture'\n  ELSE category\nEND;`,
    },
    {
      name: '[Standardization] Normalize Product Names',
      sql: `-- DATA STANDARDIZATION: Apply Title Case to product names\nUPDATE products\nSET name = UPPER(SUBSTRING(name,1,1)) || LOWER(SUBSTRING(name,2))\nWHERE name IS NOT NULL;`,
    },
    {
      name: '[Accuracy] Final Quality Check',
      sql: `-- DATA ACCURACY: Validate final clean state\nSELECT\n  COUNT(*) AS total,\n  COUNT(CASE WHEN stock < 0 THEN 1 END) AS neg_stock,\n  COUNT(CASE WHEN category IS NULL THEN 1 END) AS null_cat,\n  COUNT(CASE WHEN price LIKE '$%' THEN 1 END) AS bad_price\nFROM products;`,
    },
  ],
}

const DEFAULT_STEPS = [
  { id: 1, name: 'Standardize Names', sql: `-- Trim whitespace and title-case every word in the name\nUPDATE customers SET name = TRIM(name);\nUPDATE customers SET name = INITCAP(name) WHERE name IS NOT NULL AND TRIM(name) != '';`, enabled: true, ran: false },
  { id: 2, name: 'Normalize Status',  sql: `-- Lowercase all status values for consistency\nUPDATE customers SET status = LOWER(status) WHERE status IS NOT NULL;`, enabled: true, ran: false },
  { id: 3, name: 'Normalize Phone',   sql: `-- Strip all non-digit characters from phone numbers (e.g. 555-123-4567 → 5551234567)\nUPDATE customers SET phone = REGEXP_REPLACE(phone, '[^0-9]', '') WHERE phone IS NOT NULL;`, enabled: true, ran: false },
  { id: 4, name: 'Standardize Dates', sql: `-- Convert all join_date formats to ISO 8601 (YYYY-MM-DD)\nUPDATE customers SET join_date = FORMAT_DATE_ISO(join_date) WHERE join_date IS NOT NULL;`, enabled: true, ran: false },
  { id: 5, name: 'Remove Blanks',     sql: `-- Delete rows where name is blank or null\nDELETE FROM customers WHERE name IS NULL OR TRIM(name) = '';`, enabled: true, ran: false },
]

// Make source data globally accessible for cross-table validations
window.__DQA_DATA__ = { SOURCE_CUSTOMERS, SOURCE_ORDERS, SOURCE_PRODUCTS }

// ── Step status indicator ─────────────────────────────────────────────────────
// status: 'pending' | 'running' | 'completed' | 'failed'
function StepStatusDot({ status }) {
  const cfg = {
    pending:   { cls: 'bg-surface-500',                 title: 'Not run yet' },
    running:   { cls: 'bg-accent-blue animate-pulse',   title: 'Running…' },
    completed: { cls: 'bg-accent-green',                title: 'Completed' },
    failed:    { cls: 'bg-accent-red',                  title: 'Failed' },
  }[status]
  return <span title={cfg.title} className={`mt-1.5 w-1.5 h-1.5 rounded-full flex-shrink-0 ${cfg.cls}`} />
}

function StepStatusLabel({ status, errorMessage }) {
  if (status === 'running')   return <div className="text-[9px] text-accent-blue flex items-center gap-1"><Zap size={8} className="animate-pulse" />running…</div>
  if (status === 'completed') return <div className="text-[9px] text-accent-green flex items-center gap-1"><CheckCircle2 size={8} />ran successfully</div>
  if (status === 'failed')    return <div className="text-[9px] text-accent-red truncate" title={errorMessage}><AlertCircle size={8} className="inline mr-1" />{errorMessage || 'failed'}</div>
  return null
}

export default function TransformationWorkbench() {
  const [selectedTable, setSelectedTable] = useState(() =>
    localStorage.getItem('dqa_tx_table') || 'customers'
  )
  const [steps, setSteps] = useState(() => {
    try {
      const saved = localStorage.getItem('dqa_tx_steps')
      if (saved) return JSON.parse(saved).map(s => ({ ...s, ran: false }))
    } catch {}
    return DEFAULT_STEPS
  })
  const [activeStep, setActiveStep] = useState(() => {
    const n = parseInt(localStorage.getItem('dqa_tx_active_step') || '0')
    return isNaN(n) ? 0 : n
  })
  const [currentData, setCurrentData] = useState(() => {
    try {
      const key = `dqa_tx_data_${localStorage.getItem('dqa_tx_table') || 'customers'}`
      const saved = sessionStorage.getItem(key)
      return saved ? JSON.parse(saved) : null
    } catch { return null }
  })
  const [log, setLog] = useState(() => {
    try {
      const saved = sessionStorage.getItem('dqa_tx_log')
      return saved ? JSON.parse(saved) : []
    } catch { return [] }
  })
  const [activeNode, setActiveNode] = useState(() =>
    sessionStorage.getItem('dqa_tx_node') || 'source'
  )
  const [activeTab, setActiveTab] = useState('editor')
  const [running, setRunning] = useState(false)
  const [runningStepId, setRunningStepId] = useState(null)
  const [showRecipes, setShowRecipes] = useState(false)
  const [showRules, setShowRules] = useState(false)
  const [saved, setSaved] = useState(false)
  const [stepSavedId, setStepSavedId] = useState(null)
  const [saveRuleStep, setSaveRuleStep] = useState(null)
  const [userRules, setUserRules] = useState(() => {
    try { return JSON.parse(localStorage.getItem('dqa_saved_rules') || '[]') } catch { return [] }
  })
  const [targetTableName, setTargetTableName] = useState(null) // null = use selectedTable
  // Which node-specific panel is open (filter/expression)
  const [nodePanel, setNodePanel] = useState(null)
  const navigate = useNavigate()

  const [fromQueryBanner, setFromQueryBanner] = useState(null) // step name when SQL arrives

  // Persist steps, selected table, active step, pipeline results, and log across navigation
  useEffect(() => {
    try { localStorage.setItem('dqa_tx_steps', JSON.stringify(steps)) } catch {}
  }, [steps])

  useEffect(() => {
    localStorage.setItem('dqa_tx_table', selectedTable)
    // Clear cached pipeline data when table changes — stale data from previous table
    sessionStorage.removeItem(`dqa_tx_data_${selectedTable}`)
  }, [selectedTable])

  useEffect(() => {
    localStorage.setItem('dqa_tx_active_step', activeStep)
  }, [activeStep])

  useEffect(() => {
    try {
      const key = `dqa_tx_data_${selectedTable}`
      if (currentData) sessionStorage.setItem(key, JSON.stringify(currentData))
      else sessionStorage.removeItem(key)
    } catch {}
  }, [currentData, selectedTable])

  useEffect(() => {
    try { sessionStorage.setItem('dqa_tx_log', JSON.stringify(log)) } catch {}
  }, [log])

  useEffect(() => {
    sessionStorage.setItem('dqa_tx_node', activeNode)
  }, [activeNode])

  useEffect(() => {
    const handler = () => {
      const pending = localStorage.getItem('dqa_pending_sql')
      if (pending) {
        const stepName = 'From Query Builder'
        setSteps(prev => [...prev, { id: Date.now(), name: stepName, sql: pending, enabled: false, ran: false }])
        setActiveStep(prev => prev)   // keep current step selected
        localStorage.removeItem('dqa_pending_sql')
        setActiveTab('editor')
        setFromQueryBanner(stepName)
        setTimeout(() => setFromQueryBanner(null), 6000)
      }
    }
    window.addEventListener('pending-sql', handler)
    handler()
    return () => window.removeEventListener('pending-sql', handler)
  }, [])

  const sourceRows  = TABLE_DATA[selectedTable] || []
  const displayRows = currentData ?? sourceRows

  const runPipeline = async () => {
    setRunning(true)
    setSaved(false)
    setNodePanel(null)
    setActiveNode('source')
    const newLog = []
    let data = [...sourceRows]

    const addLog = (type, message) => {
      newLog.push({ type, message, time: new Date().toLocaleTimeString('en', { hour12: false }) })
    }

    addLog('success', `Source Qualifier: loaded ${data.length} rows from ${selectedTable}`)

    const enabledSteps = steps.filter(s => s.enabled)
    if (enabledSteps.length === 0) {
      addLog('error', `No steps are checked — tick the checkbox next to each step you want to run, or use "Run Step" in the editor to run the active step alone`)
      setLog([...newLog])
      setCurrentData(null)
      setRunning(false)
      return
    }

    setSteps(prev => prev.map(s => enabledSteps.some(es => es.id === s.id) ? { ...s, error: null } : s))

    // Once a column-mapping step drops a column, no later step in this run is allowed to
    // bring it back — e.g. a later "SET age = ... WHERE age IS NULL" would otherwise treat
    // the now-missing field as NULL and silently recreate it.
    const droppedCols = new Set()

    for (const step of enabledSteps) {
      setRunningStepId(step.id)
      await new Promise(r => setTimeout(r, 300))
      try {
        // Strip comment lines from each statement, then discard empty ones
        const statements = step.sql
          .split(';')
          .map(s => s.split('\n').filter(l => !l.trim().startsWith('--')).join('\n').trim())
          .filter(s => s.length > 0)
        for (const stmt of statements) {
          const beforeCols = data.length ? Object.keys(data[0]) : []
          const result = executeSQL(stmt, data)
          data = result.rows
          if (data.length) {
            const afterCols = new Set(Object.keys(data[0]))
            beforeCols.forEach(c => { if (!afterCols.has(c)) droppedCols.add(c) })
          }
          if (droppedCols.size) {
            data = data.map(row => {
              const stale = [...droppedCols].filter(c => c in row)
              if (!stale.length) return row
              const clean = { ...row }
              stale.forEach(c => delete clean[c])
              return clean
            })
          }
          addLog('success', `[${step.name}] ${result.log}`)
        }
        setSteps(prev => prev.map(s => s.id === step.id ? { ...s, ran: true, error: null } : s))
      } catch (err) {
        addLog('error', `[${step.name}] Error: ${err.message}`)
        setSteps(prev => prev.map(s => s.id === step.id ? { ...s, ran: false, error: err.message } : s))
      }
      setLog([...newLog])
    }

    setRunningStepId(null)
    setActiveNode('target')
    addLog('success', `Target: ${data.length} rows ready for save`)
    setLog([...newLog])
    setCurrentData(data)
    setRunning(false)
  }

  const runActiveStep = async () => {
    if (!step) return
    setRunning(true)
    setRunningStepId(step.id)
    setSaved(false)
    setNodePanel(null)
    const newLog = [...log]
    // Build on top of whatever the pipeline already produced — restarting from raw
    // source here would silently undo every step run before this one.
    let data = currentData ? [...currentData] : [...sourceRows]
    const ts = new Date().toLocaleTimeString('en', { hour12: false })
    newLog.push({ type: 'success', message: `▶ Step: "${step.name}" — ${data.length} row(s) in pipeline so far`, time: ts })
    try {
      const statements = step.sql
        .split(';')
        .map(s => s.split('\n').filter(l => !l.trim().startsWith('--')).join('\n').trim())
        .filter(s => s.length > 0)
      if (statements.length === 0) {
        newLog.push({ type: 'success', message: `  (no executable SQL — comment-only step)`, time: ts })
      }
      for (const stmt of statements) {
        const result = executeSQL(stmt, data)
        data = result.rows
        newLog.push({ type: 'success', message: `  ${result.log}`, time: ts })
      }
      setSteps(prev => prev.map((s, i) => i === safeActiveStep ? { ...s, ran: true, error: null } : s))
      newLog.push({ type: 'success', message: `Preview: ${data.length} rows`, time: ts })
    } catch (err) {
      newLog.push({ type: 'error', message: `Error: ${err.message}`, time: ts })
      setSteps(prev => prev.map((s, i) => i === safeActiveStep ? { ...s, ran: false, error: err.message } : s))
    }
    setLog(newLog)
    setCurrentData(data)
    setRunning(false)
    setRunningStepId(null)
  }

  const reset = () => {
    setCurrentData(null)
    setSaved(false)
    setLog([])
    setActiveNode('source')
    setNodePanel(null)
    setSteps(prev => prev.map(s => ({ ...s, ran: false })))
    try {
      sessionStorage.removeItem(`dqa_tx_data_${selectedTable}`)
      sessionStorage.removeItem('dqa_tx_log')
      sessionStorage.setItem('dqa_tx_node', 'source')
    } catch {}
  }

  const loadDemoSteps = (table = selectedTable) => {
    setCurrentData(null)
    setSaved(false)
    setLog([])
    setActiveNode('source')
    setNodePanel(null)
    try {
      sessionStorage.removeItem(`dqa_tx_data_${table}`)
      sessionStorage.removeItem('dqa_tx_log')
      sessionStorage.setItem('dqa_tx_node', 'source')
    } catch {}
    const demos = (DEMO_STEPS[table] || []).map((s, i) => ({
      id: Date.now() + i,
      ...s,
      enabled: false,
      ran: false,
    }))
    setSteps(demos)
    setActiveStep(0)
  }

  const [extraLog, setExtraLog] = useState([])
  const addLog2 = (type, message) => {
    setExtraLog(prev => [...prev, { type, message, time: new Date().toLocaleTimeString('en', { hour12: false }) }])
  }
  const allLog = [...log, ...extraLog]

  const effectiveTargetTable = targetTableName || selectedTable
  const saveToTarget = () => {
    const dataToSave = currentData ?? sourceRows
    const existing = getTargetDB()[effectiveTargetTable] || []
    if (existing.length > 0) {
      const ok = window.confirm(
        `TargetDB already has ${existing.length} rows in "${effectiveTargetTable}".\n\nSaving will REPLACE them with the current pipeline output (${dataToSave.length} rows).\n\nContinue?`
      )
      if (!ok) return
    }
    saveTargetTable(effectiveTargetTable, dataToSave)
    setSaved(true)
    addLog2('success', `Saved ${dataToSave.length} rows → TargetDB.${effectiveTargetTable} (replaced ${existing.length} previous rows)`)
  }

  const addStep = () => {
    setSteps(prev => {
      const next = [...prev, {
        id: Date.now(), name: `Step ${prev.length + 1}`,
        sql: `-- Write your SQL transformation here\nSELECT * FROM ${selectedTable};`,
        enabled: false, ran: false,
      }]
      setActiveStep(next.length - 1)   // always correct — no stale closure
      return next
    })
  }

  const applyRecipe = (recipe) => {
    setSelectedTable(recipe.table)
    setSteps(prev => [...prev, { id: Date.now(), name: recipe.title, sql: recipe.sql, enabled: false, ran: false }])
    setShowRecipes(false)
  }

  const saveStepAsRule = (step) => setSaveRuleStep(step)

  const handleSaveRule = (rule) => {
    const updated = [...userRules, rule]
    setUserRules(updated)
    try { localStorage.setItem('dqa_saved_rules', JSON.stringify(updated)) } catch {}
    addLog2('success', `Saved "${rule.name}" to Rule Library (tables: ${rule.tables.join(', ')})`)
    setStepSavedId(saveRuleStep?.id)
    setTimeout(() => setStepSavedId(null), 2000)
  }

  const allEnabled = steps.length > 0 && steps.every(s => s.enabled)
  const toggleAllEnabled = () => setSteps(prev => prev.map(s => ({ ...s, enabled: !allEnabled })))
  const deleteAllSteps = () => { setSteps([]); setActiveStep(0) }

  const closeNodePanel = () => {
    setNodePanel(null)
    setActiveNode('source')   // reset highlight when any panel is closed
  }

  const handleNodeClick = (nodeType) => {
    setActiveNode(nodeType)
    if (nodeType === 'filter')      setNodePanel('filter')
    else if (nodeType === 'expression') setNodePanel('expression')
    else if (nodeType === 'aggregator') setNodePanel('aggregator')
    else setNodePanel(null)
  }

  const safeActiveStep = steps.length > 0 ? Math.min(activeStep, steps.length - 1) : 0
  const step = steps[safeActiveStep]

  const allRules        = [...userRules, ...REUSABLE_RULES]
  const compatibleRules = allRules.map(r => adaptRule(r, selectedTable)).filter(Boolean)
  const simpleRules     = compatibleRules.filter(r => isSimpleRule(r.sql))
  const complexRules    = compatibleRules.filter(r => !isSimpleRule(r.sql))

  const pipelineNodes = [
    { type: 'source',     count: sourceRows.length },
    { type: 'expression', count: currentData ? currentData.length : undefined },
    { type: 'filter',     count: currentData ? currentData.length : undefined },
    { type: 'aggregator', count: undefined },
    { type: 'target',     count: currentData ? currentData.length : undefined },
  ]

  return (
    <div className="flex flex-col h-full gap-3">
      {/* ── Mode toggle header ── */}
      <div className="panel p-3 flex items-center gap-3 flex-shrink-0">
        <div className="flex items-center gap-2">
          <ShieldCheck size={13} className="text-accent-purple" />
          <span className="text-xs font-semibold text-white">ETL Validation Pipeline</span>
        </div>

        <select
          value={selectedTable}
          onChange={e => { setSelectedTable(e.target.value); loadDemoSteps(e.target.value) }}
          className="bg-surface-700 border border-surface-600 rounded px-2 py-1 text-xs text-gray-300 focus:outline-none"
        >
          <option value="customers">customers</option>
          <option value="orders">orders</option>
          <option value="products">products</option>
        </select>

        <div className="ml-auto flex items-center gap-2">
          <button onClick={reset} className="btn-ghost text-[11px]"><RotateCcw size={11} />Reset</button>
          <button onClick={loadDemoSteps} className="btn-ghost text-[11px]"><Wand2 size={11} />Demo Steps</button>
          <button onClick={runPipeline} disabled={running} className="btn-primary">
            {running
              ? <><Zap size={11} className="animate-pulse" /> Running…</>
              : <><Play size={11} /> Run Pipeline ({steps.filter(s => s.enabled).length})</>}
          </button>
          {currentData && (
            <div className="flex items-center gap-1.5">
              {effectiveTargetTable !== selectedTable && (
                <span className="text-[10px] text-accent-green font-mono bg-accent-green/10 border border-accent-green/20 px-2 py-1 rounded">
                  → {effectiveTargetTable}
                </span>
              )}
              <button onClick={saveToTarget} className="btn-success">
                {saved ? <><FileCheck size={11} /> Saved!</> : <><Save size={11} /> Save to TargetDB</>}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ── Step Editor ── */}
      <div className="flex flex-col flex-1 min-h-0 gap-3">

      {/* ── Query Builder arrival banner ── */}
      {fromQueryBanner && (
        <div className="flex items-center justify-between px-4 py-2.5 rounded-lg bg-accent-green/10 border border-accent-green/30 flex-shrink-0">
          <div className="flex items-center gap-2 text-[12px] text-accent-green">
            <CheckCircle2 size={14} />
            <span>New step <strong>"{fromQueryBanner}"</strong> added from Query Builder — select it in the Steps panel to review the SQL</span>
          </div>
          <button onClick={() => setFromQueryBanner(null)} className="text-accent-green/60 hover:text-accent-green ml-4">
            <X size={13} />
          </button>
        </div>
      )}

      {/* ── Pipeline diagram ── */}
      <div className="panel p-3">
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-2">
            <GitBranch size={13} className="text-accent-purple" />
            <span className="text-xs font-semibold text-white">Transformation Pipeline</span>
            <span className="text-[11px] text-gray-500">— click a node to configure</span>
          </div>
        </div>
        <div className="flex items-center gap-0">
          {pipelineNodes.map((node, i) => (
            <div key={node.type} className="flex items-center">
              <PipelineNode
                node={node}
                active={activeNode === node.type}
                onClick={() => handleNodeClick(node.type)}
                count={node.count}
              />
              {i < pipelineNodes.length - 1 && (
                <PipelineArrow active={activeNode !== 'source' && i < pipelineNodes.indexOf(pipelineNodes.find(n => n.type === activeNode))} />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ── Main split ── */}
      <div className="flex gap-3 flex-1 min-h-0">
        {/* Steps panel */}
        <div className="w-72 flex-shrink-0 panel flex flex-col">
          <div className="panel-header flex-wrap gap-y-1.5">
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={allEnabled}
                onChange={toggleAllEnabled}
                title="Select / deselect all steps"
                className="w-3.5 h-3.5 accent-accent-blue flex-shrink-0"
              />
              <span>Steps ({steps.length})</span>
              {steps.length > 0 && (
                <span className={`text-[9px] font-mono px-1.5 py-0.5 rounded normal-case tracking-normal ${
                  steps.filter(s => s.enabled).length > 0
                    ? 'bg-accent-blue/20 text-accent-blue'
                    : 'bg-surface-600 text-gray-600'
                }`}>
                  {steps.filter(s => s.enabled).length} checked
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <button onClick={() => { setShowRules(r => !r); setShowRecipes(false) }} title="Rule Library" className={`text-gray-500 hover:text-accent-teal transition-colors ${showRules ? 'text-accent-teal' : ''}`}>
                <BookOpen size={13} />
              </button>
              <button onClick={() => { setShowRecipes(r => !r); setShowRules(false) }} title="Add from recipe" className={`text-gray-500 hover:text-gray-300 transition-colors ${showRecipes ? 'text-gray-300' : ''}`}>
                <Zap size={13} />
              </button>
              <button onClick={addStep} title="Add blank step" className="text-gray-500 hover:text-gray-300 transition-colors">
                <Plus size={13} />
              </button>
              {steps.length > 0 && (
                <button onClick={deleteAllSteps} title="Delete all steps" className="text-gray-600 hover:text-accent-red transition-colors">
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          </div>

          {showRecipes && (
            <div className="border-b border-surface-600 p-2 space-y-1 bg-surface-700/50 max-h-48 overflow-y-auto">
              <div className="text-[10px] text-gray-500 px-1 mb-1">Insert recipe:</div>
              {TRANSFORM_RECIPES.map(r => (
                <button key={r.id} onClick={() => applyRecipe(r)} className="w-full text-left px-2 py-1.5 rounded text-[10px] text-gray-400 hover:bg-surface-600 hover:text-gray-200 transition-colors">
                  <div className="font-medium">{r.title}</div>
                  <div className="text-gray-600 truncate">{r.description}</div>
                </button>
              ))}
            </div>
          )}

          {showRules && (
            <div className="border-b border-surface-600 p-2 space-y-2 bg-surface-700/50 max-h-72 overflow-y-auto">
              {simpleRules.length > 0 && (
                <>
                  <div className="text-[10px] text-accent-teal px-1 font-semibold flex items-center gap-1">
                    <Zap size={9} /> Quick rules for <span className="font-mono">{selectedTable}</span>
                  </div>
                  <div className="flex flex-col gap-1">
                    {simpleRules.map(rule => {
                      const alreadyAdded = steps.some(s => s.sql.trim() === rule.sql.trim())
                      return (
                        <button
                          key={rule.id}
                          title={alreadyAdded ? 'Already in pipeline' : rule.description}
                          disabled={alreadyAdded}
                          onClick={() => {
                            setSteps(prev => [...prev, { id: Date.now(), name: rule.name, sql: rule.sql, enabled: false, ran: false }])
                            setShowRules(false)
                          }}
                          className={`flex items-center gap-2 px-2 py-1.5 rounded border text-[10px] transition-colors group text-left ${
                            alreadyAdded
                              ? 'bg-surface-700/40 border-surface-600/40 text-gray-600 cursor-not-allowed'
                              : 'bg-surface-600 hover:bg-surface-500 border-surface-500/50 hover:border-accent-teal/40 text-gray-300'
                          }`}
                        >
                          <span className="text-sm leading-none">{rule.icon}</span>
                          <div className="flex-1 min-w-0">
                            <div className={`font-semibold ${alreadyAdded ? 'text-gray-600' : 'text-gray-200'}`}>{rule.name}</div>
                            <div className="text-gray-600 truncate text-[9px]">col: <span className="font-mono text-gray-600">{rule.matchCol}</span></div>
                          </div>
                          {alreadyAdded
                            ? <CheckCircle2 size={9} className="text-accent-teal flex-shrink-0" />
                            : <Plus size={9} className="text-accent-teal flex-shrink-0 opacity-0 group-hover:opacity-100" />}
                        </button>
                      )
                    })}
                  </div>
                </>
              )}
              {complexRules.length > 0 && (
                <>
                  <div className="text-[10px] text-gray-500 px-1 font-semibold uppercase tracking-widest mt-1">Multi-step rules</div>
                  {complexRules.map(rule => {
                    const alreadyAdded = steps.some(s => s.sql.trim() === rule.sql.trim())
                    return (
                      <button
                        key={rule.id}
                        disabled={alreadyAdded}
                        title={alreadyAdded ? 'Already in pipeline' : rule.description}
                        onClick={() => {
                          setSteps(prev => [...prev, { id: Date.now(), name: rule.name, sql: rule.sql, enabled: false, ran: false }])
                          setShowRules(false)
                        }}
                        className={`w-full text-left px-2 py-1.5 rounded text-[10px] transition-colors flex items-center justify-between gap-2 ${
                          alreadyAdded
                            ? 'text-gray-600 cursor-not-allowed'
                            : 'text-gray-400 hover:bg-surface-600 hover:text-gray-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-medium flex items-center gap-1">{rule.icon} {rule.name}</div>
                          <div className="text-gray-600 truncate">{rule.description}</div>
                        </div>
                        {alreadyAdded && <CheckCircle2 size={9} className="text-accent-teal flex-shrink-0" />}
                      </button>
                    )
                  })}
                </>
              )}
              {simpleRules.length === 0 && complexRules.length === 0 && (
                <div className="text-[10px] text-gray-600 px-1 py-1">No compatible rules for <span className="font-mono">{selectedTable}</span></div>
              )}
            </div>
          )}

          <div className="flex-1 overflow-y-auto py-2 space-y-1 px-2">
            {steps.map((s, i) => {
              const isActive = safeActiveStep === i
              const status = runningStepId === s.id ? 'running' : s.error ? 'failed' : s.ran ? 'completed' : 'pending'
              return (
                <div
                  key={s.id}
                  onClick={() => setActiveStep(i)}
                  title={s.name}
                  className={`group relative flex items-start gap-2 pl-3 pr-2 py-2.5 rounded-md cursor-pointer border transition-colors ${
                    isActive
                      ? 'bg-accent-blue/10 border-accent-blue/40 shadow-sm'
                      : 'bg-transparent border-surface-700/60 hover:bg-surface-700 hover:border-surface-600'
                  }`}
                >
                  {isActive && <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-accent-blue" />}
                  <input
                    type="checkbox"
                    checked={s.enabled}
                    onClick={e => e.stopPropagation()}
                    onChange={e => { e.stopPropagation(); setSteps(prev => prev.map((st, j) => j === i ? { ...st, enabled: e.target.checked } : st)) }}
                    className="w-3.5 h-3.5 mt-0.5 accent-accent-blue flex-shrink-0"
                  />
                  <StepStatusDot status={status} />
                  <div className="flex-1 min-w-0">
                    <div className={`text-[11px] font-medium leading-snug break-words ${isActive ? 'text-white' : s.enabled ? 'text-gray-300' : 'text-gray-600'}`}>
                      {s.name}
                    </div>
                    <StepStatusLabel status={status} errorMessage={s.error} />
                  </div>
                  <div className="flex flex-col items-center gap-1 opacity-0 group-hover:opacity-100 flex-shrink-0 pt-0.5">
                    <button
                      onClick={e => { e.stopPropagation(); saveStepAsRule(s) }}
                      title="Save as reusable rule"
                      className="text-gray-600 hover:text-accent-teal p-0.5"
                    >
                      <Star size={10} />
                    </button>
                    <button
                      onClick={e => {
                      e.stopPropagation()
                      setSteps(prev => prev.filter((_, j) => j !== i))
                      setActiveStep(curr => {
                        if (curr === i)  return Math.max(0, i - 1)
                        if (curr > i)    return curr - 1
                        return curr
                      })
                    }}
                      title="Delete step"
                      className="text-gray-600 hover:text-accent-red p-0.5"
                    >
                      <Trash2 size={10} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Center — editor + preview */}
        <div className="flex-1 min-w-0 flex flex-col gap-3">
          {/* Step editor OR node-specific panel — show panel even when no steps exist */}
          {(nodePanel || step) && (
            <div className="panel flex flex-col" style={{ height: '45%' }}>
              {nodePanel === 'filter' ? (
                <FilterBuilder
                  table={selectedTable}
                  onAddStep={(s) => {
                    setSteps(prev => {
                      const next = [...prev, s]
                      setActiveStep(next.length - 1)
                      return next
                    })
                  }}
                  onClose={closeNodePanel}
                />
              ) : nodePanel === 'expression' ? (
                <ExpressionPanel
                  table={selectedTable}
                  onInsertSQL={(sql) => setSteps(prev => prev.map((s, i) => i === safeActiveStep ? { ...s, sql } : s))}
                  onClose={closeNodePanel}
                />
              ) : nodePanel === 'aggregator' ? (
                <AggregatorPanel
                  table={selectedTable}
                  onAddStep={(s) => {
                    setSteps(prev => {
                      const next = [...prev, s]
                      setActiveStep(next.length - 1)
                      return next
                    })
                  }}
                  onClose={closeNodePanel}
                />
              ) : step ? (
                <>
                  <div className="flex border-b border-surface-600">
                    <div className="flex-1 flex">
                      {['editor', 'column-map'].map(t => (
                        <button key={t} onClick={() => setActiveTab(t)} className={activeTab === t ? 'tab-active' : 'tab-inactive'}>
                          {t === 'editor' ? <><Code2 size={11} className="inline mr-1" />SQL Editor</> : <><ArrowRight size={11} className="inline mr-1" />Column Map</>}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1 px-3">
                      <button
                        onClick={() => { navigator.clipboard.readText().then(text => setSteps(prev => prev.map((s, i) => i === activeStep ? { ...s, sql: text } : s))).catch(() => {}) }}
                        className="btn-ghost text-[10px] px-2 py-1"
                      >
                        <ClipboardPaste size={10} /> Paste SQL
                      </button>
                      <button
                        onClick={() => step && saveStepAsRule(step)}
                        className={`text-[10px] px-2 py-1 rounded transition-colors ${stepSavedId === step?.id ? 'text-accent-green' : 'btn-ghost'}`}
                        title="Save this step to the Rule Library for reuse"
                      >
                        <Star size={10} />
                        {stepSavedId === step?.id ? ' Saved!' : ' Save Step'}
                      </button>
                      <div className="w-px h-4 bg-surface-600 mx-0.5" />
                      <button
                        onClick={runActiveStep}
                        disabled={running || !step}
                        title="Run this step on top of the current preview (or source data, if no step has run yet)"
                        className="btn-primary text-[10px] px-2 py-1"
                      >
                        <Play size={10} /> Run Step
                      </button>
                    </div>
                  </div>

                  {activeTab === 'editor' && (
                    <div className="flex-1 flex flex-col p-2 min-h-0">
                      <input
                        value={step.name}
                        onChange={e => setSteps(prev => prev.map((s, i) => i === safeActiveStep ? { ...s, name: e.target.value } : s))}
                        className="mb-2 bg-transparent border-b border-surface-600 px-1 py-0.5 text-xs font-semibold text-white focus:outline-none focus:border-accent-blue/50"
                        placeholder="Step name"
                      />
                      <textarea
                        value={step.sql}
                        onChange={e => setSteps(prev => prev.map((s, i) => i === safeActiveStep ? { ...s, sql: e.target.value } : s))}
                        className="code-editor flex-1 min-h-0"
                        spellCheck={false}
                      />
                    </div>
                  )}

                  {activeTab === 'column-map' && (
                    <div className="flex-1 overflow-y-auto">
                      <ColumnMapper
                        sourceTable={selectedTable}
                        currentData={currentData}
                        onTargetTableChange={name => setTargetTableName(name)}
                        onAddStep={(s) => {
                          if (s.targetTable) setTargetTableName(s.targetTable)
                          setSteps(prev => {
                            const existingIdx = prev.findIndex(p => p.name === s.name)
                            if (existingIdx >= 0) {
                              setActiveStep(existingIdx)
                              return prev.map((p, i) => i === existingIdx ? { ...s, id: p.id } : p)
                            }
                            const next = [...prev, s]
                            setActiveStep(next.length - 1)
                            return next
                          })
                          setActiveTab('editor')
                        }}
                      />
                    </div>
                  )}
                </>
              ) : (
                /* No steps yet — prompt to add one */
                <div className="flex flex-col items-center justify-center h-full gap-2 text-center">
                  <div className="text-[12px] text-gray-500">No steps yet</div>
                  <div className="text-[11px] text-gray-600">Click <strong className="text-gray-400">+</strong> in the Steps panel to add a step, or use the ⚡ Recipes / 📖 Rule Library</div>
                </div>
              )}
            </div>
          )}

          {/* Data preview */}
          <div className="panel flex-1 min-h-0 flex flex-col">
            <div className="panel-header">
              <span>Data Preview — {currentData ? 'transformed' : 'source'}</span>
              <span className="text-[10px] font-normal text-gray-500">{displayRows.length} rows</span>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">
              <DataTable key={`${selectedTable}-${currentData ? 'tx' : 'src'}`} rows={displayRows} />
            </div>
          </div>
        </div>

        {/* Right — transform log */}
        <div className="w-56 flex-shrink-0 panel flex flex-col">
          <div className="panel-header">
            <span>Session Log</span>
            <Timer size={11} className="text-gray-600" />
          </div>
          <div className="flex-1 overflow-y-auto">
            <TransformLog entries={allLog} />
          </div>
          {currentData && !saved && (
            <div className="p-2 border-t border-surface-600 text-center">
              <div className="text-[10px] text-gray-500 mb-1.5 flex items-center justify-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-accent-orange inline-block" />
                Save to TargetDB first to compare
              </div>
              <button
                disabled
                className="btn-ghost w-full justify-center text-[11px] opacity-40 cursor-not-allowed"
              >
                <ArrowRight size={11} /> View Comparison
              </button>
            </div>
          )}
          {currentData && saved && (
            <div className="p-2 border-t border-surface-600">
              <button
                onClick={() => navigate('/compare', { state: { table: effectiveTargetTable } })}
                className="btn-primary w-full justify-center text-[11px]"
              >
                <ArrowRight size={11} /> View Comparison
              </button>
            </div>
          )}
        </div>
      </div>
      </div>

      {/* Save Rule Modal */}
      {saveRuleStep && (
        <SaveRuleModal
          step={saveRuleStep}
          currentTable={selectedTable}
          onSave={handleSaveRule}
          onClose={() => setSaveRuleStep(null)}
        />
      )}
    </div>
  )
}
