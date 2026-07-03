import { useState, useEffect } from 'react'
import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard,
  MessageSquareCode,
  GitCompareArrows,
  Workflow,
  Database,
  Zap,
  BookOpen,
  ShieldCheck,
  FileDiff,
  TrendingUp,
  Network,
} from 'lucide-react'

const NAV = [
  { to: '/dashboard', icon: LayoutDashboard,   label: 'Data Explorer',         sublabel: 'Schema & Quality'   },
  { to: '/query',     icon: MessageSquareCode, label: 'Query Builder',         sublabel: 'NL → SQL'            },
  { to: '/transform', icon: Workflow,          label: 'Transformation',        sublabel: 'Pipeline & Clean'    },
  { to: '/compare',      icon: GitCompareArrows, label: 'Validation & Reporting', sublabel: 'DQ Reporting Hub'  },
  { to: '/impact',       icon: TrendingUp,  label: 'Business Impact',  sublabel: 'Dirty vs Clean Dashboards'   },
  { to: '/file-compare', icon: FileDiff,    label: 'File Comparison',  sublabel: 'Upload & Diff CSV/Excel'     },
  { to: '/data-model',   icon: Network,     label: 'Data Model',      sublabel: 'Ask Business Questions'      },
]

const NAV_DOCS = [
  { to: '/manual',    icon: BookOpen,          label: 'User Manual',      sublabel: 'Flow & Methodology' },
]

function useTargetDBCount() {
  const [count, setCount] = useState(0)
  const refresh = () => {
    try {
      const db = JSON.parse(localStorage.getItem('dqa_target_db') || '{}')
      setCount(Object.values(db).filter(rows => Array.isArray(rows) && rows.length > 0).length)
    } catch { setCount(0) }
  }
  useEffect(() => {
    refresh()
    window.addEventListener('target-db-updated', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('target-db-updated', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])
  return count
}

export default function Sidebar() {
  const targetTableCount = useTargetDBCount()

  return (
    <aside className="w-56 flex-shrink-0 bg-surface-800 border-r border-surface-600 flex flex-col">
      {/* Logo */}
      <div className="flex items-center gap-2.5 px-4 py-4 border-b border-surface-600">
        <div className="w-7 h-7 rounded-md bg-accent-blue/20 border border-accent-blue/40 flex items-center justify-center">
          <Zap size={14} className="text-accent-blue" />
        </div>
        <div>
          <div className="text-sm font-bold text-white tracking-tight">DataQA Studio</div>
          <div className="text-[10px] text-gray-500">v1.0 — Demo</div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 py-3 space-y-0.5 px-2">
        <div className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-gray-500 mb-1">
          Workbench
        </div>
        {NAV.map(({ to, icon: Icon, label, sublabel }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-md transition-colors cursor-pointer ${
                isActive
                  ? 'bg-accent-blue/15 border border-accent-blue/25 text-accent-blue'
                  : 'text-gray-400 hover:text-gray-200 hover:bg-surface-700 border border-transparent'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon size={15} className={isActive ? 'text-accent-blue' : 'text-gray-500'} />
                <div className="min-w-0">
                  <div className="text-xs font-medium leading-none mb-0.5">{label}</div>
                  <div className="text-[10px] text-gray-500 leading-none">{sublabel}</div>
                </div>
              </>
            )}
          </NavLink>
        ))}

        <div className="px-2 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-gray-500 mt-3 mb-1">
          Docs
        </div>
        {NAV_DOCS.map(({ to, icon: Icon, label, sublabel }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-md transition-colors cursor-pointer ${
                isActive
                  ? 'bg-accent-teal/15 border border-accent-teal/25 text-accent-teal'
                  : 'text-gray-400 hover:text-gray-200 hover:bg-surface-700 border border-transparent'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon size={15} className={isActive ? 'text-accent-teal' : 'text-gray-500'} />
                <div className="min-w-0">
                  <div className="text-xs font-medium leading-none mb-0.5">{label}</div>
                  <div className="text-[10px] text-gray-500 leading-none">{sublabel}</div>
                </div>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {/* DB Indicators */}
      <div className="px-3 py-3 border-t border-surface-600 space-y-2">
        <DBChip color="blue"  label="SourceDB" status="Connected" tables={3} />
        <DBChip
          color="green"
          label="TargetDB"
          status={targetTableCount > 0 ? 'Has data' : 'Empty'}
          tables={targetTableCount}
        />
      </div>
    </aside>
  )
}

function DBChip({ color, label, status, tables }) {
  const colors = {
    blue:  { dot: 'bg-accent-blue',  text: 'text-accent-blue',  bg: 'bg-accent-blue/10 border-accent-blue/20'  },
    green: { dot: 'bg-accent-green', text: 'text-accent-green', bg: 'bg-accent-green/10 border-accent-green/20' },
  }
  const c = colors[color]
  return (
    <div className={`flex items-center gap-2 px-2.5 py-2 rounded-md border ${c.bg}`}>
      <div className={`w-1.5 h-1.5 rounded-full ${c.dot} flex-shrink-0`} />
      <div className="flex-1 min-w-0">
        <div className={`text-[11px] font-semibold ${c.text}`}>{label}</div>
        <div className="text-[10px] text-gray-500">{status} · {tables} table{tables !== 1 ? 's' : ''}</div>
      </div>
      <Database size={10} className="text-gray-600" />
    </div>
  )
}
