import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BookOpen, LayoutDashboard, MessageSquareCode, Workflow, GitCompareArrows,
  ArrowRight, ChevronLeft, ChevronRight, CheckCircle2, AlertCircle,
  AlertTriangle, Database, Zap, GitBranch, FileCheck, Search,
  BarChart2, Shield, Clock, Hash, Layers, Star, BookMarked,
  RefreshCw, Target, Play, Info, FileDiff, TrendingUp,
} from 'lucide-react'

// ── Table of contents ────────────────────────────────────────────────────────
const TOC = [
  { id: 'overview',         label: 'Overview',                indent: 0 },
  { id: 'workflow',         label: 'Standard User Flow',      indent: 0 },
  { id: 'step-explorer',   label: '1 · Data Explorer',       indent: 1 },
  { id: 'step-query',      label: '2 · Query Builder',       indent: 1 },
  { id: 'step-transform',  label: '3 · Transformation',      indent: 1 },
  { id: 'step-compare',    label: '4 · Compare & Save',      indent: 1 },
  { id: 'step-filecompare',label: '5 · File Comparison',     indent: 1 },
  { id: 'step-impact',     label: '6 · Business Impact',     indent: 1 },
  { id: 'methodology',     label: 'Data QA Methodology',     indent: 0 },
  { id: 'dimensions',      label: 'Quality Dimensions',      indent: 1 },
  { id: 'severity',        label: 'Severity Levels',         indent: 1 },
  { id: 'best-practices',  label: 'Best Practices',          indent: 1 },
  { id: 'rules',           label: 'Reusable Rules',          indent: 0 },
  { id: 'tips',            label: 'Tips & Shortcuts',        indent: 0 },
]

// ── Shared layout helpers ────────────────────────────────────────────────────
function H2({ icon: Icon, color = 'text-accent-blue', children }) {
  return (
    <h2 className="flex items-center gap-2 text-sm font-bold text-white mb-4 pb-2 border-b border-surface-600">
      <Icon size={15} className={color} />
      {children}
    </h2>
  )
}
function H3({ children }) {
  return <h3 className="text-xs font-semibold text-gray-300 mb-2 mt-5 first:mt-0">{children}</h3>
}
function P({ children }) {
  return <p className="text-[12px] text-gray-400 leading-relaxed mb-3">{children}</p>
}

// ── Page: Overview ───────────────────────────────────────────────────────────
function PageOverview({ goTo }) {
  return (
    <div className="space-y-5">
      <div className="panel p-5">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-accent-blue/20 border border-accent-blue/30 flex items-center justify-center flex-shrink-0">
            <Zap size={20} className="text-accent-blue" />
          </div>
          <div>
            <h1 className="text-base font-bold text-white mb-1">DataQA Studio — User Manual</h1>
            <P>
              DataQA Studio is a visual data quality workbench that guides you through the full data cleaning lifecycle —
              from profiling raw source data to publishing clean, validated records to a target database.
              It follows the industry-standard <strong className="text-gray-300">Profile → Analyze → Transform → Validate</strong> methodology.
            </P>
          </div>
        </div>
      </div>

      <H2 icon={Layers} color="text-accent-blue">What this tool does</H2>
      <div className="grid grid-cols-2 gap-3">
        {[
          { icon: Search,    color: 'text-accent-blue',   bg: 'bg-accent-blue/10 border-accent-blue/20',   title: 'Profile',   desc: 'Scans schema, calculates quality scores, and surfaces all issues automatically.' },
          { icon: BarChart2, color: 'text-accent-orange', bg: 'bg-accent-orange/10 border-accent-orange/20',title: 'Analyze',   desc: 'Classifies issues by type and severity with row-level drill-down.' },
          { icon: GitBranch, color: 'text-accent-purple', bg: 'bg-accent-purple/10 border-accent-purple/20',title: 'Transform', desc: 'Builds a cleaning pipeline with SQL steps, visual Filter Builder and Expression templates.' },
          { icon: FileCheck, color: 'text-accent-green',  bg: 'bg-accent-green/10 border-accent-green/20',  title: 'Validate',  desc: 'Side-by-side diff of source vs cleaned data. Publish with one click to TargetDB.' },
        ].map(({ icon: Icon, color, bg, title, desc }) => (
          <div key={title} className={`panel p-3 border ${bg}`}>
            <div className="flex items-center gap-2 mb-1.5">
              <Icon size={13} className={color} />
              <span className={`text-[11px] font-bold ${color} uppercase tracking-wider`}>{title}</span>
            </div>
            <p className="text-[11px] text-gray-400 leading-relaxed">{desc}</p>
          </div>
        ))}
      </div>

      <H2 icon={Play} color="text-accent-green">Six-page workflow</H2>
      <div className="panel p-3">
        <div className="flex items-center justify-center gap-0 flex-wrap">
          {[
            { label: 'Data Explorer',   color: 'text-accent-blue',   bg: 'bg-accent-blue/10',   icon: LayoutDashboard,    id: 'step-explorer'   },
            { label: 'Query Builder',   color: 'text-accent-purple', bg: 'bg-accent-purple/10', icon: MessageSquareCode,  id: 'step-query'      },
            { label: 'Transformation',  color: 'text-accent-orange', bg: 'bg-accent-orange/10', icon: Workflow,           id: 'step-transform'  },
            { label: 'Compare & Save',  color: 'text-accent-green',  bg: 'bg-accent-green/10',  icon: GitCompareArrows,   id: 'step-compare'    },
            { label: 'File Comparison', color: 'text-accent-teal',   bg: 'bg-accent-teal/10',   icon: FileDiff,           id: 'step-filecompare'},
            { label: 'Business Impact', color: 'text-accent-yellow', bg: 'bg-yellow-500/10',    icon: TrendingUp,         id: 'step-impact'     },
          ].map((step, i, arr) => (
            <div key={step.label} className="flex items-center">
              <button
                onClick={() => goTo(step.id)}
                className={`flex flex-col items-center px-3 py-2 rounded-lg ${step.bg} hover:opacity-80 transition-opacity min-w-[100px]`}
              >
                <step.icon size={16} className={step.color} />
                <span className={`text-[10px] font-semibold ${step.color} mt-1 text-center`}>{step.label}</span>
                <span className="text-[9px] text-gray-600 mt-0.5">Phase {i + 1}</span>
              </button>
              {i < arr.length - 1 && (
                <div className="flex items-center px-1">
                  <div className="w-6 h-0.5 bg-surface-500" />
                  <ArrowRight size={10} className="text-surface-500 -ml-1" />
                </div>
              )}
            </div>
          ))}
        </div>
        <p className="text-[10px] text-gray-600 text-center mt-2">Click a phase to read its step-by-step guide</p>
      </div>
    </div>
  )
}

// ── Page: Standard User Flow (overview only) ─────────────────────────────────
function PageWorkflow({ goTo }) {
  return (
    <div className="space-y-4">
      <H2 icon={Play} color="text-accent-green">Standard User Flow</H2>
      <P>Every Data QA engagement follows the same workflow in order. Each phase feeds into the next.</P>
      <div className="space-y-2">
        {[
          { id: 'step-explorer',    n: 1, title: 'Data Explorer',          color: 'text-accent-blue',   bg: 'border-accent-blue/20 bg-accent-blue/5',     desc: 'Profile raw source data, review the DQ Report, spot issues before writing any SQL.' },
          { id: 'step-query',       n: 2, title: 'Query Builder',           color: 'text-accent-purple', bg: 'border-accent-purple/20 bg-accent-purple/5', desc: 'Describe what you need in plain English — AI generates the cleaning SQL instantly.' },
          { id: 'step-transform',   n: 3, title: 'Transformation Workbench',color: 'text-accent-orange', bg: 'border-accent-orange/20 bg-accent-orange/5', desc: 'Build a multi-step SQL pipeline, preview changes row by row, then save to TargetDB.' },
          { id: 'step-compare',     n: 4, title: 'Compare & Save',          color: 'text-accent-green',  bg: 'border-accent-green/20 bg-accent-green/5',   desc: 'Side-by-side diff of source vs cleaned target. Review stats, then publish.' },
          { id: 'step-filecompare', n: 5, title: 'File Comparison',         color: 'text-accent-teal',   bg: 'border-accent-teal/20 bg-accent-teal/5',     desc: 'Upload any source and target CSV/Excel files to see exactly what changed row by row.' },
          { id: 'step-impact',      n: 6, title: 'Business Impact',         color: 'text-yellow-400',    bg: 'border-yellow-500/20 bg-yellow-500/5',        desc: 'Show management the KPI difference between dirty and clean data with live charts.' },
        ].map(({ id, n, title, color, bg, desc }) => (
          <button
            key={id}
            onClick={() => goTo(id)}
            className={`w-full text-left panel border p-4 ${bg} hover:opacity-90 transition-opacity`}
          >
            <div className="flex items-center gap-3">
              <div className={`w-7 h-7 rounded-full border ${bg} flex items-center justify-center flex-shrink-0`}>
                <span className={`text-[11px] font-bold ${color}`}>{n}</span>
              </div>
              <div className="flex-1">
                <div className={`text-xs font-semibold ${color}`}>{title}</div>
                <div className="text-[11px] text-gray-500 mt-0.5">{desc}</div>
              </div>
              <ChevronRight size={14} className="text-gray-600" />
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

// ── Page: individual workflow step ───────────────────────────────────────────
function PageWorkflowStep({ number, title, route, icon: Icon, color, colorClass, accentBg, tasks, outcome, navigate }) {
  return (
    <div className="space-y-4">
      <div className={`panel border ${colorClass} p-4`}>
        <div className="flex items-center gap-3 mb-3">
          <div className={`w-9 h-9 rounded-lg ${accentBg} flex items-center justify-center flex-shrink-0`}>
            <Icon size={18} className={color} />
          </div>
          <div>
            <div className={`text-[10px] font-bold ${color} uppercase tracking-wider`}>Phase {number}</div>
            <div className="text-sm font-bold text-white">{title}</div>
          </div>
          <button
            onClick={() => navigate(route)}
            className={`ml-auto flex items-center gap-1.5 text-[11px] font-medium ${color} border ${colorClass} rounded px-3 py-1.5 hover:opacity-80 transition-opacity`}
          >
            Open page <ArrowRight size={10} />
          </button>
        </div>

        <H3>Step-by-step</H3>
        <div className="space-y-2">
          {tasks.map((task, i) => (
            <div key={i} className="flex items-start gap-2.5">
              <div className={`w-5 h-5 rounded-full ${accentBg} border ${colorClass} flex items-center justify-center flex-shrink-0 mt-0.5`}>
                <span className={`text-[9px] font-bold ${color}`}>{i + 1}</span>
              </div>
              <span className="text-[12px] text-gray-400 leading-relaxed">{task}</span>
            </div>
          ))}
        </div>

        <div className={`flex items-center gap-2 mt-4 px-3 py-2 rounded ${accentBg} text-[11px] ${color}`}>
          <CheckCircle2 size={12} />
          <span><strong>Outcome:</strong> {outcome}</span>
        </div>
      </div>
    </div>
  )
}

// ── Page: Data QA Methodology intro ─────────────────────────────────────────
function PageMethodology({ goTo }) {
  return (
    <div className="space-y-4">
      <H2 icon={Shield} color="text-accent-teal">Data QA Methodology</H2>
      <P>
        DataQA Studio is built around the six data quality dimensions defined by DAMA International.
        Every issue the tool detects maps to one of these dimensions.
      </P>
      <div className="space-y-2">
        {[
          { id: 'dimensions',     label: 'Quality Dimensions', desc: 'The 6 DAMA dimensions: Completeness, Accuracy, Consistency, Uniqueness, Validity, Timeliness.' },
          { id: 'severity',       label: 'Severity Levels',    desc: 'Error vs Warning vs Fixed — what each means and when to prioritise.' },
          { id: 'best-practices', label: 'Best Practices',     desc: '6 rules for structuring transformations, ordering fixes, and documenting steps.' },
        ].map(({ id, label, desc }) => (
          <button key={id} onClick={() => goTo(id)} className="w-full text-left panel border border-accent-teal/20 bg-accent-teal/5 p-4 hover:opacity-90 transition-opacity">
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <div className="text-xs font-semibold text-accent-teal">{label}</div>
                <div className="text-[11px] text-gray-500 mt-0.5">{desc}</div>
              </div>
              <ChevronRight size={14} className="text-gray-600" />
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

// ── Page: Quality Dimensions ─────────────────────────────────────────────────
function PageDimensions() {
  const dims = [
    { icon: Hash,        title: 'Completeness', color: 'text-accent-red',    bg: 'border-accent-red/20 bg-accent-red/5',
      desc: 'All required fields contain a value. NULL or blank in a mandatory column is a completeness failure.',
      examples: ['email IS NULL for customer row', 'product name missing in orders', 'NULL status in users table'] },
    { icon: Target,      title: 'Accuracy',     color: 'text-accent-orange', bg: 'border-accent-orange/20 bg-accent-orange/5',
      desc: 'Values represent the real-world entity correctly and fall within valid ranges or reference sets.',
      examples: ['age = -5 or age = 999 (impossible)', 'country = "XYZ" (not a valid ISO code)', 'negative stock quantity'] },
    { icon: RefreshCw,   title: 'Consistency',  color: 'text-accent-blue',   bg: 'border-accent-blue/20 bg-accent-blue/5',
      desc: 'Same concept is represented the same way everywhere. Mixed formats and casing break consistency.',
      examples: ['"active", "ACTIVE", "Active" — same value, 3 forms', '"US", "USA", "United States" for same country', 'price as "79.99" vs "$79.99"'] },
    { icon: Layers,      title: 'Uniqueness',   color: 'text-accent-purple', bg: 'border-accent-purple/20 bg-accent-purple/5',
      desc: 'Each real-world entity appears exactly once. Duplicates inflate metrics and cause downstream join errors.',
      examples: ['Duplicate order_id ORD-001', 'Same email for two customer records', 'Duplicate product_id P003'] },
    { icon: CheckCircle2,title: 'Validity',     color: 'text-accent-green',  bg: 'border-accent-green/20 bg-accent-green/5',
      desc: 'Values conform to the defined domain rules, formats, and referential constraints.',
      examples: ['"not-an-email" in email column', 'customer_id 99 has no matching customer', 'date as "not-a-date"'] },
    { icon: Clock,       title: 'Timeliness',   color: 'text-accent-teal',   bg: 'border-accent-teal/20 bg-accent-teal/5',
      desc: 'Dates and timestamps use a consistent, parseable format so downstream systems can sort and filter.',
      examples: ['"01/15/2024" vs "2024-01-15" vs "Jan 15 2024"', 'Mixing MM/DD/YYYY and DD/MM/YYYY'] },
  ]
  return (
    <div className="space-y-4">
      <H2 icon={Layers} color="text-accent-teal">The 6 Quality Dimensions</H2>
      <div className="grid grid-cols-2 gap-3">
        {dims.map(({ icon: Icon, title, color, bg, desc, examples }) => (
          <div key={title} className={`panel border ${bg} p-3 space-y-2`}>
            <div className="flex items-center gap-2">
              <Icon size={13} className={color} />
              <span className={`text-[11px] font-bold ${color} uppercase tracking-wider`}>{title}</span>
            </div>
            <p className="text-[11px] text-gray-400 leading-relaxed">{desc}</p>
            <div className="space-y-1">
              {examples.map((ex, i) => (
                <div key={i} className="flex items-start gap-1.5">
                  <div className={`w-1 h-1 rounded-full ${color.replace('text-', 'bg-')} mt-1.5 flex-shrink-0`} />
                  <span className="text-[10px] text-gray-500">{ex}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Page: Severity Levels ────────────────────────────────────────────────────
function PageSeverity() {
  return (
    <div className="space-y-4">
      <H2 icon={AlertCircle} color="text-accent-red">Issue Severity Levels</H2>
      <P>Every detected issue is assigned one of three severity levels. Fix errors first.</P>
      {[
        { icon: AlertCircle,  color: 'text-accent-red',    bg: 'bg-accent-red/10 border-accent-red/30',     label: 'Error',   badge: 'badge-error',
          desc: 'Blocks data usage. Must be resolved before publishing to TargetDB.',
          examples: ['NULL in primary key or NOT NULL column', 'Duplicate primary key values', 'Foreign key references non-existent row', 'Impossible values (negative age, invalid country code)'] },
        { icon: AlertTriangle,color: 'text-accent-orange', bg: 'bg-accent-orange/10 border-accent-orange/30',label: 'Warning', badge: 'badge-warning',
          desc: 'Reduces quality and consistency. Should be fixed for reliable downstream analytics.',
          examples: ['Mixed casing in name, status, category columns', 'Inconsistent date formats across rows', 'Currency symbol ($) in a numeric price column', 'Leading/trailing whitespace in string fields'] },
        { icon: CheckCircle2, color: 'text-accent-green',  bg: 'bg-accent-green/10 border-accent-green/30',  label: 'Fixed',   badge: 'badge-success',
          desc: 'Issue was successfully resolved by a transformation step. Shown in the Compare view.',
          examples: ['Cell value changed from NULL to default', 'Duplicate row removed', 'Date standardised to ISO-8601', 'Name trimmed and title-cased'] },
      ].map(({ icon: Icon, color, bg, label, badge, desc, examples }) => (
        <div key={label} className={`panel border ${bg} p-4`}>
          <div className="flex items-center gap-2 mb-2">
            <Icon size={14} className={color} />
            <span className={`font-semibold text-xs ${color}`}>{label}</span>
            <span className={badge}>{label}</span>
            <span className="text-[11px] text-gray-500 ml-1">— {desc}</span>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-1 ml-1">
            {examples.map((ex, i) => (
              <div key={i} className="flex items-center gap-1.5 text-[11px] text-gray-500">
                <div className={`w-1 h-1 rounded-full ${color.replace('text-', 'bg-')}`} />{ex}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

// ── Page: Best Practices ─────────────────────────────────────────────────────
function PageBestPractices() {
  const rules = [
    { n: '01', title: 'Fix errors before warnings',        desc: 'NULL primary keys and broken foreign keys corrupt joins. Address structural errors in early steps before cosmetic cleanups like casing.' },
    { n: '02', title: 'One concern per step',              desc: 'Keep each SQL step focused on one type of fix. Smaller steps are easier to debug and can be disabled selectively.' },
    { n: '03', title: 'Preview before saving',             desc: 'Always run the pipeline and inspect the Data Preview before clicking "Save to TargetDB". Verify row counts in the Session Log.' },
    { n: '04', title: 'Save generic steps as rules',       desc: 'Steps that apply to multiple tables — phone standardization, name trimming, price cleanup — should be saved to the Rule Library using ⭐.' },
    { n: '05', title: 'Name steps descriptively',          desc: 'Rename "Step N" to something like "Strip $ from price" or "Remove orphan orders". The Session Log and Compare view reference these names.' },
    { n: '06', title: 'Validate referential integrity last',desc: 'Delete orphan rows only after fixing duplicates in the parent table, or you may delete valid rows that reference a deduplicated parent.' },
  ]
  return (
    <div className="space-y-4">
      <H2 icon={Shield} color="text-accent-teal">Transformation Best Practices</H2>
      <div className="space-y-2">
        {rules.map(({ n, title, desc }) => (
          <div key={n} className="flex gap-3 panel p-3">
            <div className="w-7 h-7 rounded-md bg-surface-700 flex items-center justify-center flex-shrink-0">
              <span className="text-[10px] font-bold text-gray-500 font-mono">{n}</span>
            </div>
            <div>
              <div className="text-[12px] font-semibold text-gray-300 mb-0.5">{title}</div>
              <div className="text-[11px] text-gray-500 leading-relaxed">{desc}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Page: Reusable Rules ─────────────────────────────────────────────────────
function PageRules() {
  return (
    <div className="space-y-4">
      <H2 icon={Star} color="text-accent-teal">Reusable Rules</H2>
      <P>
        The Rule Library saves any transformation step as a generic rule reusable across any table.
        Rules use <code className="font-mono text-[11px] text-accent-blue bg-surface-700 px-1 rounded">{'{table}'}</code> as
        a placeholder replaced with the target table name when applied.
      </P>

      <H3>Built-in rules</H3>
      <div className="space-y-1.5">
        {[
          { icon: '📞', name: 'Standardize Phone Numbers',    cols: ['phone'],           desc: 'Strips all non-digit characters. Works on any table with a phone column.' },
          { icon: '✏️', name: 'Title Case & Trim Name',       cols: ['name'],            desc: 'TRIM + title-case for any name column.' },
          { icon: '🔡', name: 'Normalize Status to Lowercase',cols: ['status','state'],  desc: 'LOWER() any status/state column for consistent comparisons.' },
          { icon: '💲', name: 'Clean Price Column',           cols: ['price','amount'],  desc: 'Removes $ and currency prefix from price columns.' },
          { icon: '🗑️', name: 'Remove Blank/NULL Name Rows',  cols: ['name'],            desc: 'DELETE rows where name IS NULL or blank.' },
          { icon: '📦', name: 'Fix Negative Stock Values',    cols: ['stock','qty'],     desc: 'SET stock = 0 WHERE stock < 0.' },
        ].map(({ icon, name, cols, desc }) => (
          <div key={name} className="flex items-start gap-3 panel p-2.5">
            <span className="text-base leading-none mt-0.5">{icon}</span>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[12px] font-semibold text-gray-300">{name}</span>
                {cols.map(c => <span key={c} className="text-[9px] font-mono bg-surface-600 text-gray-400 px-1 rounded">{c}</span>)}
              </div>
              <div className="text-[10px] text-gray-500 mt-0.5">{desc}</div>
            </div>
          </div>
        ))}
      </div>

      <H3>How to save your own rule</H3>
      <div className="space-y-1.5">
        {[
          'Go to Transformation Workbench and select a step with reusable logic.',
          'Hover over the step — click the ⭐ star icon that appears on the right.',
          'The SQL is saved to the Rule Library with {table} replacing the current table name.',
          'To apply: click the 📖 book icon in the Steps panel, then click "Use" next to any rule.',
        ].map((step, i) => (
          <div key={i} className="flex items-start gap-2.5">
            <div className="w-5 h-5 rounded-full bg-accent-teal/20 border border-accent-teal/30 flex items-center justify-center flex-shrink-0 mt-0.5">
              <span className="text-[9px] font-bold text-accent-teal">{i + 1}</span>
            </div>
            <span className="text-[12px] text-gray-400 leading-relaxed">{step}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Page: Tips & Shortcuts ───────────────────────────────────────────────────
function PageTips({ navigate }) {
  const tips = [
    { title: 'NULL? badge in schema',           desc: 'In the Data Explorer schema tree, a NULL? badge means the column is declared nullable. Hover for a tooltip.' },
    { title: 'Paste SQL from clipboard',         desc: 'In the Transformation Workbench SQL editor, the "Paste SQL" button reads your clipboard and replaces the current step\'s SQL.' },
    { title: 'Disable steps without deleting',  desc: 'Uncheck a step\'s checkbox to skip it during pipeline execution. Useful for isolating which step causes an unexpected row count change.' },
    { title: 'Reset pipeline',                   desc: 'Click "Reset" to clear transformed data and start fresh. Step definitions are preserved — only the runtime state is cleared.' },
    { title: 'Quality score formula',            desc: 'Score = 100 − (errors × 8) − (warnings × 3), floored at 0. Fix errors first for the biggest score gain.' },
    { title: 'Dark / Light mode',                desc: 'Toggle the sun/moon switch in the top-right header. Your preference is saved across sessions.' },
    { title: 'Target DB persists',               desc: 'Cleaned data saved to TargetDB is stored in browser localStorage. Survives page refreshes. Use "Clear Target" in Compare & Save to wipe it.' },
    { title: 'Column Map tab',                   desc: 'The Column Map tab in the Transformation Workbench shows which columns were dropped or added by the current pipeline.' },
  ]
  return (
    <div className="space-y-4">
      <H2 icon={Zap} color="text-accent-orange">Tips &amp; Shortcuts</H2>
      <div className="grid grid-cols-2 gap-3">
        {tips.map(({ title, desc }) => (
          <div key={title} className="panel p-3">
            <div className="flex items-center gap-1.5 mb-1">
              <div className="w-1.5 h-1.5 rounded-full bg-accent-orange" />
              <span className="text-[11px] font-semibold text-gray-300">{title}</span>
            </div>
            <p className="text-[11px] text-gray-500 leading-relaxed">{desc}</p>
          </div>
        ))}
      </div>

      <div className="panel p-4 flex items-center justify-between">
        <div>
          <div className="text-xs font-semibold text-white mb-0.5">Ready to get started?</div>
          <div className="text-[11px] text-gray-500">Open Data Explorer to profile your first table.</div>
        </div>
        <button onClick={() => navigate('/dashboard')} className="btn-primary">
          <LayoutDashboard size={12} /> Open Data Explorer <ArrowRight size={11} />
        </button>
      </div>
    </div>
  )
}

// ── Main component ───────────────────────────────────────────────────────────
export default function UserManual() {
  const navigate   = useNavigate()
  const [page, setPage] = useState('overview')

  const currentIdx = TOC.findIndex(t => t.id === page)
  const prev = currentIdx > 0 ? TOC[currentIdx - 1] : null
  const next = currentIdx < TOC.length - 1 ? TOC[currentIdx + 1] : null

  const renderPage = () => {
    switch (page) {
      case 'overview':       return <PageOverview goTo={setPage} />
      case 'workflow':       return <PageWorkflow goTo={setPage} />
      case 'step-explorer':  return <PageWorkflowStep number={1} title="Data Explorer" route="/dashboard" icon={LayoutDashboard} color="text-accent-blue" colorClass="border-accent-blue/20 bg-accent-blue/5" accentBg="bg-accent-blue/10" navigate={navigate}
          tasks={['Click a table name in the left schema tree — the DQ Report opens automatically.','Review the quality score gauge and all 6 DAMA dimensions (Completeness, Uniqueness, Validity, Accuracy, Consistency, Standardization).','Click the "Critical Findings" items to drill into row-level evidence.','Download the PDF report to document your baseline findings before any cleaning.','Switch to "Preview" to see raw data with colour-coded problem cells.','Switch to "Issues" tab for a summary of all detected problems with counts.','Use the "SQL Query" tab to run ad-hoc profiling queries against source or target tables.']}
          outcome="You have a documented DQ baseline — quality scores, issue counts, and problem evidence — before writing a single line of cleaning SQL." />
      case 'step-query':     return <PageWorkflowStep number={2} title="Query Builder" route="/query" icon={MessageSquareCode} color="text-accent-purple" colorClass="border-accent-purple/20 bg-accent-purple/5" accentBg="bg-accent-purple/10" navigate={navigate}
          tasks={['Type a plain-English question: "Find all customers with invalid phone formats".',  'The AI generates SQL tailored to the selected table\'s schema.','Review the SQL in the editor — edit if needed.','Click "Use in Workbench" to push it directly into the Transformation pipeline as a new step.']}
          outcome="SQL cleaning queries generated in seconds without writing them manually." />
      case 'step-transform': return <PageWorkflowStep number={3} title="Transformation Workbench" route="/transform" icon={Workflow} color="text-accent-orange" colorClass="border-accent-orange/20 bg-accent-orange/5" accentBg="bg-accent-orange/10" navigate={navigate}
          tasks={['Select the source table from the dropdown at the top.','Pipeline nodes: Source → Expression → Filter → Aggregator → Target.','Click Expression to open SQL templates — click a template to insert it into the active step.','Click Filter to open the visual Filter Builder — add column conditions and generate a DELETE step.','Use the Steps panel to add, rename, enable/disable, or delete steps.','Click ⭐ on a step to save it as a reusable rule for other tables.','Open the 📖 Rule Library to apply saved or built-in rules.','Click "Run Pipeline" — watch the log on the right show row counts at each step.','Click "Save to TargetDB" to persist the results.']}
          outcome="Source data is cleaned through a documented, repeatable SQL pipeline and written to TargetDB." />
      case 'step-compare':   return <PageWorkflowStep number={4} title="Compare & Save" route="/compare" icon={GitCompareArrows} color="text-accent-green" colorClass="border-accent-green/20 bg-accent-green/5" accentBg="bg-accent-green/10" navigate={navigate}
          tasks={['Source rows (left) are shown alongside cleaned target rows (right) with diff highlighting.','Orange = changed cell, Red = removed row, Green = new/added value.','Check the summary metrics: rows changed, removed, added, and unchanged.','Switch to the "Stats" tab to compare quality scores before and after.','Click "Publish to TargetDB" to finalize the cleaned dataset.','Use "Clear Target" to wipe and restart if needed.']}
          outcome="You have a verified, published clean dataset in TargetDB with a full audit trail." />
      case 'step-filecompare': return <PageWorkflowStep number={5} title="File Comparison" route="/file-compare" icon={FileDiff} color="text-accent-teal" colorClass="border-accent-teal/20 bg-accent-teal/5" accentBg="bg-accent-teal/10" navigate={navigate}
          tasks={['Drop or click to upload your source file on the left (CSV or Excel).','Drop or click to upload your target file on the right.','The tool auto-detects the key column (id, order_id, product_id, etc.) — change it if needed.','Click "Run Comparison" to see Changed rows, Missing from target, Added in target.','In Changed rows, expand any row to see a field-by-field diff with change type badges.','Use the Column Report tab for per-column statistics and sample values.']}
          outcome="Instant row-by-row and column-by-column diff between any two CSV or Excel files — no SQL needed." />
      case 'step-impact':      return <PageWorkflowStep number={6} title="Business Impact" route="/impact" icon={TrendingUp} color="text-yellow-400" colorClass="border-yellow-500/20 bg-yellow-500/5" accentBg="bg-yellow-500/10" navigate={navigate}
          tasks={['Select a table tab: Customers, Orders, or Products.','The Data Quality Score gauge shows the quality improvement after cleaning.','Review the 6 KPI tiles — each shows the dirty value, the clean value, and the % change.','The donut ring charts show category fragmentation before and after (e.g. 18 country segments → 10).','The side-by-side bar charts show the distribution shift in the same visual.','Read the Business Consequence callouts at the bottom — plain-English impact statements for a management audience.','All three tabs are always populated — clean data is simulated from the known issues, ensuring a reliable demo.']}
          outcome="A ready-to-present slide-equivalent dashboard that quantifies the business cost of dirty data for each table." />
      case 'methodology':    return <PageMethodology goTo={setPage} />
      case 'dimensions':     return <PageDimensions />
      case 'severity':       return <PageSeverity />
      case 'best-practices': return <PageBestPractices />
      case 'rules':          return <PageRules />
      case 'tips':           return <PageTips navigate={navigate} />
      default:               return <PageOverview goTo={setPage} />
    }
  }

  return (
    <div className="flex gap-4 h-full">
      {/* ── TOC sidebar ── */}
      <aside className="w-44 flex-shrink-0">
        <div className="panel sticky top-0">
          <div className="panel-header">
            <span>Contents</span>
            <BookMarked size={11} className="text-gray-600" />
          </div>
          <nav className="py-1.5">
            {TOC.map(item => (
              <button
                key={item.id}
                onClick={() => setPage(item.id)}
                className={`w-full text-left flex items-center gap-1 py-1.5 px-3 text-[11px] transition-colors rounded-sm ${
                  item.indent ? 'pl-6' : ''
                } ${
                  page === item.id
                    ? 'text-accent-blue bg-accent-blue/10 font-medium'
                    : 'text-gray-500 hover:text-gray-300'
                }`}
              >
                {item.indent > 0 && <div className="w-1 h-1 rounded-full bg-current opacity-50 flex-shrink-0" />}
                {item.label}
              </button>
            ))}
          </nav>
        </div>
      </aside>

      {/* ── Page content ── */}
      <div className="flex-1 min-w-0 overflow-auto">
        <div className="max-w-3xl space-y-1 pb-6">
          {renderPage()}

          {/* ── Prev / Next navigation ── */}
          <div className="flex items-center justify-between pt-6 mt-4 border-t border-surface-600">
            {prev ? (
              <button
                onClick={() => setPage(prev.id)}
                className="flex items-center gap-2 text-[11px] text-gray-400 hover:text-gray-200 transition-colors"
              >
                <ChevronLeft size={14} />
                <span>{prev.label}</span>
              </button>
            ) : <div />}
            {next ? (
              <button
                onClick={() => setPage(next.id)}
                className="flex items-center gap-2 text-[11px] text-gray-400 hover:text-gray-200 transition-colors"
              >
                <span>{next.label}</span>
                <ChevronRight size={14} />
              </button>
            ) : <div />}
          </div>
        </div>
      </div>
    </div>
  )
}
