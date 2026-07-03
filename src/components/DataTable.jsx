import { useState, useEffect, useRef, useCallback } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

const PAGE_SIZE = 15
const MIN_COL_WIDTH = 90

export default function DataTable({ rows = [], highlightCells = {}, className = '' }) {
  const [page, setPage] = useState(0)
  const [colWidths, setColWidths] = useState({})
  const resizing = useRef(null)

  // Reset to first page and clear manual column widths when the dataset changes (e.g. table switch)
  useEffect(() => { setPage(0); setColWidths({}) }, [rows])

  const startResize = useCallback((col, e) => {
    e.preventDefault()
    e.stopPropagation()
    const startX = e.clientX
    const startWidth = colWidths[col] ?? e.currentTarget.parentElement.offsetWidth
    resizing.current = { col, startX, startWidth }

    const onMove = (ev) => {
      if (!resizing.current) return
      const delta = ev.clientX - resizing.current.startX
      const next = Math.max(MIN_COL_WIDTH, resizing.current.startWidth + delta)
      setColWidths(prev => ({ ...prev, [resizing.current.col]: next }))
    }
    const onUp = () => {
      resizing.current = null
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }, [colWidths])

  if (!rows.length) return (
    <div className="flex items-center justify-center h-24 text-xs text-gray-500">
      No data
    </div>
  )

  const cols      = Object.keys(rows[0])
  const total     = rows.length
  const pages     = Math.ceil(total / PAGE_SIZE)
  const pageRows  = rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
  const isResized = Object.keys(colWidths).length > 0

  const getCellClass = (rowIdx, col) => {
    const issue = highlightCells[`${page * PAGE_SIZE + rowIdx}-${col}`]
    if (!issue) return ''
    if (issue === 'error')   return 'text-accent-red bg-accent-red/10'
    if (issue === 'warning') return 'text-accent-orange bg-accent-orange/10'
    if (issue === 'fixed')   return 'text-accent-green bg-accent-green/10'
    return ''
  }

  return (
    <div className={`h-full flex flex-col ${className}`}>
      {/* Single scroll container: scrolls both axes, keeps the header sticky, and never traps the table inside a non-overflowing parent */}
      <div className="flex-1 min-h-0 overflow-auto scroll-smooth">
        <table
          className="text-xs border-collapse"
          style={{ width: isResized ? '100%' : 'max-content', minWidth: '100%', tableLayout: isResized ? 'fixed' : 'auto' }}
        >
          <thead>
            <tr>
              {cols.map(c => (
                <th
                  key={c}
                  className="data-header text-left relative select-none group"
                  style={colWidths[c] ? { width: colWidths[c], minWidth: colWidths[c] } : { minWidth: MIN_COL_WIDTH }}
                >
                  <span className="pr-2">{c}</span>
                  <span
                    onMouseDown={(e) => startResize(c, e)}
                    title="Drag to resize column"
                    className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize group-hover:bg-accent-blue/30 hover:bg-accent-blue/50 active:bg-accent-blue/70"
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row, ri) => (
              <tr key={ri} className="hover:bg-surface-700/40 transition-colors">
                {cols.map(col => (
                  <td
                    key={col}
                    className={`data-cell font-mono ${getCellClass(ri, col)}`}
                    style={colWidths[col] ? { width: colWidths[col], maxWidth: colWidths[col], overflow: 'hidden', textOverflow: 'ellipsis' } : { minWidth: MIN_COL_WIDTH }}
                  >
                    {row[col] === null || row[col] === undefined
                      ? <span className="text-gray-600 italic">NULL</span>
                      : String(row[col])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination bar — stays outside the scroll container so it's always visible */}
      <div className="flex items-center justify-between px-3 py-2 border-t border-surface-600 text-[11px] text-gray-500 flex-shrink-0 bg-surface-800">
        <span>{total} rows · page {page + 1} of {pages}</span>
        <div className="flex items-center gap-1">
          {/* First */}
          <button
            disabled={page === 0}
            onClick={() => setPage(0)}
            className="px-1.5 py-1 rounded hover:bg-surface-700 disabled:opacity-30 text-[10px]"
            title="First page"
          >«</button>

          {/* Prev */}
          <button
            disabled={page === 0}
            onClick={() => setPage(p => p - 1)}
            className="p-1 rounded hover:bg-surface-700 disabled:opacity-30"
            title="Previous page"
          >
            <ChevronLeft size={12} />
          </button>

          {/* Page number chips */}
          {Array.from({ length: pages }, (_, i) => i)
            .filter(i => i === 0 || i === pages - 1 || Math.abs(i - page) <= 1)
            .reduce((acc, i, idx, arr) => {
              if (idx > 0 && i - arr[idx - 1] > 1) acc.push('…')
              acc.push(i)
              return acc
            }, [])
            .map((item, idx) =>
              item === '…'
                ? <span key={`ellipsis-${idx}`} className="px-1 text-gray-600">…</span>
                : (
                  <button
                    key={item}
                    onClick={() => setPage(item)}
                    className={`w-6 h-6 rounded text-[10px] transition-colors ${
                      item === page
                        ? 'bg-accent-blue/20 border border-accent-blue/40 text-accent-blue'
                        : 'hover:bg-surface-700 text-gray-400'
                    }`}
                  >
                    {item + 1}
                  </button>
                )
            )
          }

          {/* Next */}
          <button
            disabled={page >= pages - 1}
            onClick={() => setPage(p => p + 1)}
            className="p-1 rounded hover:bg-surface-700 disabled:opacity-30"
            title="Next page"
          >
            <ChevronRight size={12} />
          </button>

          {/* Last */}
          <button
            disabled={page >= pages - 1}
            onClick={() => setPage(pages - 1)}
            className="px-1.5 py-1 rounded hover:bg-surface-700 disabled:opacity-30 text-[10px]"
            title="Last page"
          >»</button>
        </div>
      </div>
    </div>
  )
}
