import { useLocation } from 'react-router-dom'
import { ShieldCheck, Sun, Moon } from 'lucide-react'
import { useEffect, useState } from 'react'

const TITLES = {
  '/dashboard': { title: 'Data Explorer',            subtitle: 'Browse source & target schemas, inspect data quality issues'        },
  '/query':     { title: 'Query Builder',             subtitle: 'Describe what you need in plain English — get SQL instantly'        },
  '/transform': { title: 'Transformation Workbench', subtitle: 'Build your cleaning pipeline · preview row-by-row changes'          },
  '/compare':      { title: 'Compare & Save',   subtitle: 'Side-by-side diff of source vs cleaned target · publish when ready'    },
  '/file-compare': { title: 'File Comparison',  subtitle: 'Upload source & target CSV/Excel files and see exactly what changed'                },
  '/impact':       { title: 'Business Impact',  subtitle: 'Dirty vs clean KPIs side-by-side — quantify the cost of bad data for your team' },
  '/manual':       { title: 'User Manual',       subtitle: 'Standard Data QA workflow · methodology · best practices'                      },
}

export default function Header() {
  const { pathname } = useLocation()
  const info = TITLES[pathname] || TITLES['/dashboard']
  const [kvReady, setKvReady] = useState(false)
  const [isLight, setIsLight] = useState(() => document.documentElement.classList.contains('light'))

  useEffect(() => {
    fetch('/api/health')
      .then(r => r.json())
      .then(d => setKvReady(d.kv_loaded))
      .catch(() => setKvReady(false))
  }, [])

  const toggleTheme = () => {
    const next = !isLight
    setIsLight(next)
    document.documentElement.classList.toggle('light', next)
    try { localStorage.setItem('dqa_theme', next ? 'light' : 'dark') } catch {}
  }

  return (
    <header className="flex items-center justify-between px-5 py-3 bg-surface-800 border-b border-surface-600 flex-shrink-0">
      <div>
        <h1 className="text-sm font-semibold text-white">{info.title}</h1>
        <p className="text-[11px] text-gray-500 mt-0.5">{info.subtitle}</p>
      </div>

      <div className="flex items-center gap-3">
        {kvReady && (
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-accent-green/10 border border-accent-green/20">
            <ShieldCheck size={12} className="text-accent-green" />
            <span className="text-[11px] text-accent-green font-medium">AI Ready</span>
          </div>
        )}

        {/* Dark / Light toggle */}
        <div className="flex items-center gap-1.5" title={isLight ? 'Switch to dark mode' : 'Switch to light mode'}>
          <Moon size={12} className={isLight ? 'text-gray-600' : 'text-accent-blue'} />
          <label className="theme-toggle">
            <input type="checkbox" checked={isLight} onChange={toggleTheme} />
            <span className="theme-track" />
            <span className="theme-thumb" />
          </label>
          <Sun size={12} className={isLight ? 'text-accent-orange' : 'text-gray-600'} />
        </div>

        {/* User avatar */}
        <div className="flex items-center gap-2 pl-3 border-l border-surface-600">
          <div className="w-7 h-7 rounded-full bg-accent-purple/20 border border-accent-purple/40 flex items-center justify-center">
            <span className="text-[11px] font-bold text-accent-purple">VM</span>
          </div>
        </div>
      </div>
    </header>
  )
}
