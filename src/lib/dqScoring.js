/**
 * Shared DQ scoring logic — used by DataQualityReport and ComparisonView.
 * Single source of truth so both pages show the same score for the same data.
 */
import { SOURCE_CUSTOMERS } from '../data/mockData'

export const VALID_ISO2 = /^[A-Z]{2}$/

export const VALIDITY_RULES = {
  customers: [
    { name: 'Age in valid range (0–120)',  col: 'age',     check: r => r.age === null || (r.age >= 0 && r.age <= 120),                   severity: 'error'   },
    { name: 'Valid email format (@ sign)', col: 'email',   check: r => r.email === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email),  severity: 'error'   },
    { name: 'Non-blank name',              col: 'name',    check: r => r.name !== null && String(r.name).trim() !== '',                  severity: 'error'   },
    { name: 'Positive age',               col: 'age',     check: r => r.age === null || r.age > 0,                                      severity: 'warning' },
    { name: 'Valid country code (2 chars)',col: 'country', check: r => /^[A-Za-z]{2}$/.test(String(r.country || '').trim()),            severity: 'warning' },
  ],
  orders: [
    { name: 'Positive quantity (> 0)',    col: 'qty',     check: r => r.qty > 0,                                    severity: 'error'   },
    { name: 'Non-null product',           col: 'product', check: r => r.product !== null,                           severity: 'error'   },
    { name: 'Clean price (no $ prefix)',  col: 'price',   check: r => !String(r.price || '').startsWith('$'),       severity: 'warning' },
    { name: 'Non-zero quantity',          col: 'qty',     check: r => r.qty !== 0,                                  severity: 'warning' },
  ],
  products: [
    { name: 'Non-negative stock',         col: 'stock',    check: r => r.stock >= 0,                               severity: 'error'   },
    { name: 'Non-null SKU',               col: 'sku',      check: r => r.sku !== null,                             severity: 'error'   },
    { name: 'Clean price (no $ prefix)',  col: 'price',    check: r => !String(r.price || '').startsWith('$'),     severity: 'warning' },
    { name: 'Non-null category',          col: 'category', check: r => r.category !== null,                        severity: 'warning' },
  ],
}

export const CONSISTENCY_COLS = {
  customers: ['status', 'country', 'phone', 'join_date', 'name'],
  orders:    ['region'],
  products:  ['category', 'name'],
}

export function getFormatSignature(val) {
  if (val === null || val === undefined) return 'null'
  const s = String(val).trim()
  // Date formats — order: most specific first
  if (/^\d{4}-\d{2}-\d{2}$/.test(s))                   return 'YYYY-MM-DD'
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s))                 return 'MM/DD/YYYY'
  if (/^\d{4}\/\d{2}\/\d{2}$/.test(s))                 return 'YYYY/MM/DD'
  if (/^[A-Za-z]{3} \d{1,2},?\s*\d{4}$/.test(s))       return 'Mon D YYYY'
  if (/^[A-Za-z]+ \d{1,2},?\s*\d{4}$/.test(s))         return 'Full month name'
  if (/^\d{1,2} [A-Za-z]{3},?\s*\d{4}$/.test(s))       return 'D Mon YYYY'
  if (/^\d{1,2}-[A-Za-z]{3}-\d{4}$/.test(s))           return 'D-Mon-YYYY'
  // Phone formats — labelled with real examples
  if (/^\d{10}$/.test(s))                               return 'digits only'
  if (/^\(\d{3}\)\d{3}-\d{4}$/.test(s))                return '(555)123-4567'
  if (/^\(\d{3}\) \d{3}-\d{4}$/.test(s))               return '(555) 123-4567'
  if (/^\d{3}-\d{4}-\d{4}$/.test(s))                   return '555-1234-5678'
  if (/^\d{3}-\d{3}-\d{4}$/.test(s))                   return '555-123-4567'
  if (/^\d{3}\.\d{3}\.\d{4}$/.test(s))                 return '555.123.4567'
  if (/^\d{3} \d{3} \d{4}$/.test(s))                   return '555 123 4567'
  if (/^\+\d{1,2}-\d{3}-\d{3}-\d{4}$/.test(s))        return '+1-555-123-4567'
  if (/^\+\d{2}-\d{3}-\d{6}$/.test(s))                 return '+44-555-123456'
  // Text case formats
  if (s === s.toUpperCase() && /[A-Z]/.test(s))         return 'UPPERCASE'
  if (/^[A-Z][a-z]/.test(s))                            return 'Title Case'
  if (/[A-Z]/.test(s) && /[a-z]/.test(s))               return 'Mixed Case'
  if (s === s.toLowerCase() && /[a-z]/.test(s))         return 'all lowercase'
  if (s.startsWith('$'))                                 return '$ prefix'
  if (/^\d+\.?\d*$/.test(s))                            return 'numeric string'
  return 'other'
}

export function analyzeConsistency(rows, table) {
  const targetCols = CONSISTENCY_COLS[table] || []
  return targetCols.map(col => {
    const sigMap = {}
    rows.forEach(r => {
      const sig = getFormatSignature(r[col])
      sigMap[sig] = (sigMap[sig] || 0) + 1
    })
    const variants = Object.entries(sigMap)
      .map(([format, count]) => ({ format, count }))
      .sort((a, b) => b.count - a.count)
    return {
      col,
      label: col.replace(/_/g, ' '),
      variants,
      formatCount: Object.keys(sigMap).length,
      isConsistent: Object.keys(sigMap).length <= 1,
    }
  })
}

export function analyzeStandardization(rows, table) {
  const consistency = analyzeConsistency(rows, table)
  const suggested = {
    status:     'lowercase (e.g. active)',
    country:    'ISO 2-letter code (US, GB, CA)',
    phone:      'digits only (10 digits)',
    join_date:  'ISO 8601 (YYYY-MM-DD)',
    name:       'Title Case, trimmed',
    region:     'Title Case (e.g. North America)',
    order_date: 'ISO 8601 (YYYY-MM-DD)',
    category:   'Title Case (e.g. Electronics)',
  }
  const issueDesc = {
    status:     'Multiple case variants',
    country:    'Mixed ISO codes and full names',
    phone:      'Multiple phone number formats',
    join_date:  'Multiple date formats',
    name:       'Mixed casing and whitespace',
    region:     'Inconsistent region casing',
    order_date: 'Multiple date formats',
    category:   'Mixed casing in category',
  }
  const issues = []
  consistency.forEach(({ col, variants, formatCount }) => {
    if (formatCount <= 1) return
    const rowsAffected = rows.filter(r => getFormatSignature(r[col]) !== variants[0].format).length
    issues.push({
      col,
      label:             col.replace(/_/g, ' '),
      issue:             issueDesc[col] || 'Inconsistent format',
      example_values:    variants.slice(0, 3).map(v => v.format),
      suggested_standard: suggested[col] || 'Consistent format',
      rowsAffected,
      variantCount:      formatCount,
    })
  })
  return issues
}

/**
 * Compute all 6 DAMA DQ dimension scores + overall for a given table's rows.
 * Returns { overall, completeness, uniqueness, validity, accuracy, consistency, standardization }
 */
export function computeScores(rows, table) {
  const total = rows.length
  if (!total) return { overall: 0, completeness: 0, uniqueness: 0, validity: 0, accuracy: 0, consistency: 0, standardization: 0 }

  const cols        = Object.keys(rows[0])
  const totalCells  = total * cols.length
  const missingCells = cols.reduce((acc, col) =>
    acc + rows.filter(r => r[col] === null || r[col] === undefined || String(r[col]).trim() === '').length, 0)
  const completeness = Math.round(((totalCells - missingCells) / totalCells) * 100)

  const keyMap = { customers: 'email', orders: 'order_id', products: 'product_id' }
  const keyCol = keyMap[table]
  let dupCount = 0
  if (keyCol) {
    const seen = {}
    rows.forEach(r => {
      const v = r[keyCol] === null ? '__null__' : String(r[keyCol]).toLowerCase().trim()
      seen[v] = (seen[v] || 0) + 1
    })
    dupCount = Object.values(seen).filter(c => c > 1).reduce((acc, c) => acc + (c - 1), 0)
  }
  const uniqueness = Math.round(((total - dupCount) / total) * 100)

  const errorRules  = (VALIDITY_RULES[table] || []).filter(r => r.severity === 'error')
  const invalidRows = errorRules.length
    ? rows.filter(r => errorRules.some(rule => !rule.check(r))).length
    : 0
  const validity = Math.round(((total - invalidRows) / total) * 100)

  let accuracy = 100
  if (table === 'orders') {
    const customerIds = new Set(SOURCE_CUSTOMERS.map(c => c.id))
    const badFk = rows.filter(o => !customerIds.has(o.customer_id)).length
    accuracy = Math.round(((total - badFk) / total) * 100)
  } else if (table === 'customers') {
    const badCountry = rows.filter(c => c.country != null && !VALID_ISO2.test(String(c.country).trim())).length
    accuracy = Math.round(((total - badCountry) / total) * 100)
  }

  const consistencyResults = analyzeConsistency(rows, table)
  const consistentCols     = consistencyResults.filter(c => c.isConsistent).length
  const consistency        = consistencyResults.length
    ? Math.round((consistentCols / consistencyResults.length) * 100)
    : 100

  const stdIssues     = analyzeStandardization(rows, table)
  const stdColsTotal  = CONSISTENCY_COLS[table]?.length || 1
  const standardization = Math.round(((stdColsTotal - stdIssues.length) / stdColsTotal) * 100)

  // Format quality merges consistency + standardization to avoid double-penalising the same issue.
  // Overall is the average of 5 independent DAMA dimensions.
  const formatQuality = Math.round((consistency + standardization) / 2)
  const overall = Math.round((completeness + uniqueness + validity + accuracy + formatQuality) / 5)
  return { overall, completeness, uniqueness, validity, accuracy, consistency, standardization }
}
