import { useState, useRef, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import {
  Send, Loader2, Copy, CheckCheck, ArrowRight, Sparkles,
  Bot, User, AlertCircle, Lightbulb, ChevronRight, Trash2,
  CheckCircle2, Workflow, Zap, ImageIcon, X,
} from 'lucide-react'
import { SOURCE_SCHEMA } from '../data/mockData'

const STORAGE_KEY = 'dqa_chat_history'

const WELCOME = {
  id: 'welcome',
  role: 'assistant',
  content: `Hi! I'm your Data QA assistant. I can help with two things:\n\n**DataQA Studio** — I know your SourceDB schema (customers, orders, products) and all the data quality issues in them.\n\n**Epicor ERP** — Paste an error screenshot (Ctrl+V) or describe the error and I'll diagnose it and suggest the correct SQL fix.\n\nAsk me anything:\n- **Find issues**: "Show customers with invalid phone numbers"\n- **Generate cleaning SQL**: "Write a query to standardize country codes"\n- **Debug Epicor errors**: paste the error screenshot directly into the chat`,
}

const SYSTEM_PROMPTS = {
  dataqa: `You are a data quality SQL expert for DataQA Studio. SQL can run in TWO different
places in this app — pick whichever dialect fits what the user is actually asking, and
always say in plain text (outside the code block) which one the query targets.

1) Data Explorer -> "SQL Query" tab — runs on AlaSQL, a real SQL engine.
   Use this for anything exploratory/analytical, and ALWAYS when more than one table is
   involved: JOIN, GROUP BY, HAVING, subqueries, UNION, ORDER BY are all fully supported —
   do not refuse a JOIN or downgrade it to a workaround, just write the real JOIN.
   Tables available: customers, orders, products — plus target_customers, target_orders,
   target_products once that table has been published to TargetDB.
   Tell the user: "Paste this into Data Explorer -> SQL Query tab."

2) Transformation Workbench pipeline — a small custom JS interpreter, NOT real SQL.
   Use this ONLY when the user is explicitly building/editing a cleaning step for the
   pipeline (or will click "Use in Workbench"). It is single-table only:
     UPDATE table SET col = expression [WHERE condition]
     DELETE FROM table WHERE condition
     SELECT col, ... FROM table [WHERE condition]   — read-only preview, does not mutate data
   Supported functions: TRIM, UPPER, LOWER, REPLACE(col, find, replace),
     SUBSTRING(col, start, len), REGEXP_REPLACE(col, pattern, replacement),
     COALESCE(col, default), LENGTH(col), CAST(col AS type)
   NOT supported here — do not use: LEN() (use LENGTH() instead), CHARINDEX, PATINDEX,
     ISNUMERIC, CONVERT, FORMAT, STUFF, JOINs, subqueries, CTEs, GROUP BY, HAVING,
     window functions, variables (@var), temp tables, stored procedures.
   Tell the user: "Paste this into the Transformation Workbench" (or use the
     "Use in Workbench" button directly).

Default to (1) for "show me / find / which X have Y" style questions, even across tables —
that's what real analytical SQL is for. Only write the limited dialect of (2) when the user
is clearly asking to clean/transform data or build a pipeline step.

REGEXP_REPLACE pattern rules (dialect 2 only) — keep patterns simple, avoid unnecessary escaping:
  Use [^0-9+] NOT [^0-9\\+]  — backslash before + inside [] is unnecessary and breaks parsing
  Use [^a-zA-Z] NOT [^a-zA-Z\\s] — write \s as a space or avoid it
  Safe examples: REGEXP_REPLACE(phone,'[^0-9]','')  REGEXP_REPLACE(name,'[^a-zA-Z ]','')

Schema:
  customers(id, name, email, phone, country, join_date, status, age)
  orders(order_id, customer_id, product, qty, price, order_date, region)
  products(product_id, name, category, price, stock, sku)

For dialect (2), always write UPDATE/DELETE statements (not SELECT) when the goal is to
clean or transform data, and keep one simple operation per step.
Format SQL in \`\`\`sql\`\`\` blocks. One query/step per block.`,

  epicor: `You are a SQL Server and Epicor ERP expert. Write full T-SQL for use in SSMS or Epicor.

All T-SQL is valid: LEN, CHARINDEX, PATINDEX, ISNUMERIC, CONVERT, CAST, FORMAT, STUFF,
CTEs, subqueries, JOINs, temp tables, window functions, variables, stored procedures.

Epicor ERP context:
  BAQ (Business Activity Queries): T-SQL WHERE/HAVING in Epicor's query designer
  BPM / Method Directives: T-SQL or C# expressions
  Common tables: OrderHed, OrderDtl, Customer, Part, PartPlant, JobHead, JobMtl,
                 InvcHead, InvcDtl, PurHead, PurDtl, RcvHead, RcvDtl

When diagnosing error screenshots:
  Read the error carefully. Identify root cause (syntax, type mismatch, missing column,
  BAQ limitation, etc.). Provide corrected SQL with a brief explanation.
Format SQL in \`\`\`sql\`\`\` blocks.`,
}

const SUGGESTIONS = [
  'Show me all customers with inconsistent phone number formats',
  'Find duplicate email addresses in the customers table',
  'Write a query to standardize country codes to ISO 2-letter format',
  'Identify customers with invalid or missing email addresses',
  'Find all orders with negative or zero quantity',
  'Show products where price is stored as a string instead of a number',
  'Remove duplicate records keeping only the first occurrence by ID',
  'I got an Epicor BAQ error — paste a screenshot to diagnose it',
]

function renderMarkdown(text) {
  if (!text) return null
  const pattern = /(\*\*[^*\n]+\*\*|`[^`\n]+`)/g
  const result = []
  let last = 0, m
  while ((m = pattern.exec(text)) !== null) {
    if (m.index > last) result.push(text.slice(last, m.index))
    const raw = m[0]
    if (raw.startsWith('**'))
      result.push(<strong key={m.index} className="text-white font-semibold">{raw.slice(2,-2)}</strong>)
    else
      result.push(<code key={m.index} className="bg-surface-700 px-1 rounded text-accent-blue font-mono text-[10px]">{raw.slice(1,-1)}</code>)
    last = m.index + raw.length
  }
  if (last < text.length) result.push(text.slice(last))
  return result
}

function extractAllSQL(text) {
  if (typeof text !== 'string') return []
  return [...text.matchAll(/```sql\n?([\s\S]*?)```/g)].map(m => m[1].trim())
}

// The Transformation Workbench runs a small single-table JS interpreter, not real SQL —
// catch syntax it can't execute before silently sending it there from the chat.
function getWorkbenchIncompatibilityReason(sql) {
  const checks = [
    [/\bJOIN\b/i,                       'JOINs'],
    [/\bGROUP\s+BY\b/i,                 'GROUP BY'],
    [/\bHAVING\b/i,                     'HAVING'],
    [/\bUNION\b/i,                      'UNION'],
    [/\bWITH\b\s+\w+\s+AS\s*\(/i,       'CTEs (WITH ... AS)'],
    [/\bOVER\s*\(/i,                    'window functions'],
    [/\bFROM\s+\w+\s*,\s*\w+/i,         'multi-table FROM lists'],
  ]
  const hit = checks.find(([re]) => re.test(sql))
  return hit ? hit[1] : null
}

function MessageBubble({ msg, onCopySQL, copiedId, sentId, onSendToWorkbench, workbenchWarning }) {
  const isUser = msg.role === 'user'
  const content = typeof msg.content === 'string' ? msg.content : ''
  const sqlBlocks = !isUser ? extractAllSQL(content) : []
  const parts = !isUser
    ? content.split(/```sql[\s\S]*?```/)
    : [content]

  return (
    <div className={`flex gap-3 ${isUser ? 'flex-row-reverse' : ''}`}>
      <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${
        isUser
          ? 'bg-accent-blue/20 border border-accent-blue/30'
          : 'bg-surface-600 border border-surface-500'
      }`}>
        {isUser
          ? <User size={13} className="text-accent-blue" />
          : <Bot size={13} className="text-gray-400" />
        }
      </div>

      <div className={`flex-1 max-w-2xl space-y-2 ${isUser ? 'items-end flex flex-col' : ''}`}>
        {isUser ? (
          <div className="bg-accent-blue/15 border border-accent-blue/25 rounded-lg px-3 py-2 text-xs text-gray-200 max-w-md">
            {msg.imageData && (
              <img
                src={msg.imageData}
                alt="Screenshot"
                className="max-w-full rounded border border-surface-600 mb-2 block"
              />
            )}
            <span>{msg.textContent || (typeof msg.content === 'string' ? msg.content : '')}</span>
          </div>
        ) : (
          <>
            {parts.map((part, i) => (
              <div key={i} className="space-y-2">
                {part.trim() && (
                  <div className="text-xs text-gray-300 leading-relaxed whitespace-pre-wrap">{renderMarkdown(part.trim())}</div>
                )}
                {i < parts.length - 1 && sqlBlocks[i] && (() => {
                  const blockId = msg.id + '-' + i
                  const isSent  = sentId === blockId
                  const warning = workbenchWarning?.id === blockId ? workbenchWarning.reason : null
                  return (
                  <div className={`panel overflow-hidden transition-all ${isSent ? 'ring-2 ring-accent-green/50' : warning ? 'ring-2 ring-accent-orange/50' : ''}`}>
                    <div className="flex items-center justify-between px-3 py-1.5 border-b border-surface-600 bg-surface-700">
                      <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">
                        SQL Query {sqlBlocks.length > 1 ? `${i + 1} / ${sqlBlocks.length}` : ''}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => onCopySQL(blockId, sqlBlocks[i])}
                          className="btn-ghost text-[10px] px-2 py-1"
                        >
                          {copiedId === blockId
                            ? <><CheckCheck size={10} className="text-accent-green" /> Copied!</>
                            : <><Copy size={10} /> Copy</>}
                        </button>
                        <button
                          onClick={() => onSendToWorkbench(blockId, sqlBlocks[i])}
                          className={`text-[10px] px-2 py-1 flex items-center gap-1.5 rounded border font-medium transition-all ${
                            isSent
                              ? 'bg-accent-green/20 border-accent-green/40 text-accent-green'
                              : 'bg-accent-blue/20 border-accent-blue/40 text-accent-blue hover:bg-accent-blue/30'
                          }`}
                        >
                          {isSent
                            ? <><CheckCircle2 size={10} /> Sent to Workbench!</>
                            : <><Workflow size={10} /> Use in Workbench</>}
                        </button>
                      </div>
                    </div>
                    <pre className="px-3 py-2.5 text-[11px] font-mono text-gray-300 overflow-x-auto leading-relaxed bg-surface-900">
                      <code>{sqlBlocks[i]}</code>
                    </pre>
                    {isSent && (
                      <div className="flex items-center gap-2 px-3 py-2 bg-accent-green/10 border-t border-accent-green/20">
                        <CheckCircle2 size={11} className="text-accent-green" />
                        <span className="text-[11px] text-accent-green">Added as a new step in the Transformation Workbench</span>
                      </div>
                    )}
                    {warning && (
                      <div className="flex items-start gap-2 px-3 py-2 bg-accent-orange/10 border-t border-accent-orange/20">
                        <AlertCircle size={11} className="text-accent-orange flex-shrink-0 mt-0.5" />
                        <span className="text-[11px] text-accent-orange leading-relaxed">
                          This query uses <strong>{warning}</strong>, which the Workbench's simplified engine can't run.
                          Paste it into <strong>Data Explorer → SQL Query tab</strong> instead — that one runs on AlaSQL and supports it.
                        </span>
                      </div>
                    )}
                  </div>
                  )
                })()}
              </div>
            ))}
          </>
        )}
        {msg.error && (
          <div className="flex items-center gap-1.5 text-[11px] text-accent-red">
            <AlertCircle size={11} />
            {msg.error}
          </div>
        )}
      </div>
    </div>
  )
}

export default function QueryBuilder() {
  const [messages, setMessages] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      return saved ? JSON.parse(saved) : [WELCOME]
    } catch {
      return [WELCOME]
    }
  })
  const [input, setInput]                   = useState('')
  const [loading, setLoading]               = useState(false)
  const [copiedId, setCopiedId]             = useState(null)
  const [sentId, setSentId]                 = useState(null)
  const [workbenchWarning, setWorkbenchWarning] = useState(null)  // { id, reason }
  const [showSuggestions, setShowSuggestions] = useState(messages.length <= 1)
  const [showClearConfirm, setShowClearConfirm] = useState(false)
  const [pastedImage, setPastedImage]       = useState(null)  // base64 data URL
  const [tokenUsage, setTokenUsage]         = useState({ prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, requests: 0 })
  const [visionModels, setVisionModels]     = useState([])
  const [selectedModel, setSelectedModel]   = useState('')
  const [sqlContext, setSqlContext]          = useState('dataqa')  // 'dataqa' | 'epicor'

  const bottomRef  = useRef(null)
  const inputRef   = useRef(null)
  const navigate   = useNavigate()
  const location   = useLocation()

  // Pre-fill from Dashboard "Ask AI" button
  useEffect(() => {
    if (location.state?.prefill) {
      setInput(location.state.prefill)
      setShowSuggestions(false)
      window.history.replaceState({}, '')
    }
  }, [])

  // Load token usage + available vision models on mount
  useEffect(() => {
    fetch('/api/usage').then(r => r.json()).then(setTokenUsage).catch(() => {})
    fetch('/api/models')
      .then(r => r.json())
      .then(d => {
        setVisionModels(d.models || [])
        setSelectedModel(d.default || '')
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(messages)) } catch {}
  }, [messages])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // ── Image paste handler ───────────────────────────────────────────────────
  const handlePaste = (e) => {
    const items = Array.from(e.clipboardData?.items || [])
    const imageItem = items.find(item => item.type.startsWith('image/'))
    if (imageItem) {
      e.preventDefault()
      const blob = imageItem.getAsFile()
      const reader = new FileReader()
      reader.onload = (ev) => {
        setPastedImage(ev.target.result)
        inputRef.current?.focus()
      }
      reader.readAsDataURL(blob)
    }
  }

  const clearChat = () => {
    setMessages([WELCOME])
    setShowSuggestions(true)
    setSentId(null)
    setPastedImage(null)
    setShowClearConfirm(false)
    try { localStorage.removeItem(STORAGE_KEY) } catch {}
  }

  const handleCopySQL = (id, sql) => {
    navigator.clipboard.writeText(sql).catch(() => {})
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 2000)
  }

  const handleSendToWorkbench = (msgId, sql) => {
    const reason = getWorkbenchIncompatibilityReason(sql)
    if (reason) {
      setWorkbenchWarning({ id: msgId, reason })
      setSentId(null)
      return
    }
    setWorkbenchWarning(null)
    localStorage.setItem('dqa_pending_sql', sql)
    window.dispatchEvent(new Event('pending-sql'))
    setSentId(msgId)
  }

  const send = async (text) => {
    const hasImage = !!pastedImage
    const displayText = text || (hasImage ? 'What does this error mean? Help me understand and fix it.' : '')
    if (!displayText && !hasImage) return

    const userMsg = {
      id: Date.now() + '-u',
      role: 'user',
      content: hasImage
        ? [
            { type: 'image_url', image_url: { url: pastedImage } },
            { type: 'text', text: displayText },
          ]
        : displayText,
      imageData:   hasImage ? pastedImage : null,
      textContent: displayText,
    }

    setMessages(prev => [...prev, userMsg])
    setInput('')
    setPastedImage(null)
    setShowSuggestions(false)
    setLoading(true)

    // Build history — last 8 messages only, no empty content, strip old images
    const MAX_HISTORY = 8
    const history = [...messages, userMsg]
      .filter(m => (m.role === 'user' || m.role === 'assistant') && m.content && (typeof m.content === 'string' ? m.content.trim() : m.content.length > 0))
      .slice(-MAX_HISTORY)
      .map((m, i, arr) => {
        const isLatest = i === arr.length - 1
        if (!isLatest && m.imageData) {
          return { role: m.role, content: m.textContent || '[shared a screenshot]' }
        }
        return { role: m.role, content: m.content }
      })

    const msgId = Date.now() + '-a'
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [{ role: 'system', content: SYSTEM_PROMPTS[sqlContext] }, ...history],
          model: selectedModel || undefined,
        }),
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.detail || `Server error ${res.status}`)
      }

      // Add empty message shell — content fills in as stream arrives
      setMessages(prev => [...prev, { id: msgId, role: 'assistant', content: '' }])
      setLoading(false)

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() // keep incomplete line for next chunk
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          try {
            const data = JSON.parse(line.slice(6))
            if (data.type === 'chunk') {
              setMessages(prev => prev.map(m =>
                m.id === msgId ? { ...m, content: m.content + data.content } : m
              ))
            } else if (data.type === 'done') {
              if (data.usage) setTokenUsage(data.usage)
            } else if (data.type === 'error') {
              setMessages(prev => prev.map(m =>
                m.id === msgId ? { ...m, content: data.message } : m
              ))
            }
          } catch {}
        }
      }

      // Remove empty shell if model returned nothing (prevents polluting future history)
      setMessages(prev => prev.filter(m => !(m.id === msgId && m.content === '')))
    } catch (err) {
      const isNetworkError = err instanceof TypeError
      setMessages(prev => {
        // Replace empty shell if it was added, otherwise append error
        const hasShell = prev.some(m => m.id === msgId)
        const errMsg = {
          id: msgId,
          role: 'assistant',
          content: isNetworkError
            ? 'Backend is not running. Start it with:\n`.venv\\Scripts\\python api/server.py`'
            : err.message,
        }
        return hasShell ? prev.map(m => m.id === msgId ? errMsg : m) : [...prev, errMsg]
      })
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    const trimmed = input.trim()
    if ((!trimmed && !pastedImage) || loading) return
    send(trimmed)
  }

  return (
    <div className="flex gap-3 h-full" onPaste={handlePaste}>
      {/* Chat area */}
      <div className="flex-1 flex flex-col min-w-0 panel">
        {/* Toolbar */}
        <div className="flex items-center justify-between px-4 py-2 border-b border-surface-600">
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-gray-500">
              {messages.length - 1} message{messages.length !== 2 ? 's' : ''} in this session
            </span>
            {/* SQL context toggle */}
            <div className="flex items-center rounded border border-surface-600 overflow-hidden text-[10px] font-medium">
              <button
                onClick={() => setSqlContext('dataqa')}
                className={`px-2.5 py-1 transition-colors ${sqlContext === 'dataqa' ? 'bg-accent-blue text-white' : 'text-gray-400 hover:text-gray-200'}`}
                title="Generate SQL for DataQA Studio's transformation engine"
              >
                DataQA
              </button>
              <button
                onClick={() => setSqlContext('epicor')}
                className={`px-2.5 py-1 transition-colors ${sqlContext === 'epicor' ? 'bg-accent-purple text-white' : 'text-gray-400 hover:text-gray-200'}`}
                title="Generate full T-SQL for SSMS / Epicor ERP"
              >
                SSMS / Epicor
              </button>
            </div>

            {visionModels.length > 0 && (
              <div className="flex items-center gap-1.5">
                <ImageIcon size={10} className="text-accent-blue flex-shrink-0" />
                <select
                  value={selectedModel}
                  onChange={e => setSelectedModel(e.target.value)}
                  disabled={loading}
                  className="bg-surface-700 border border-surface-600 rounded px-2 py-0.5 text-[10px] text-gray-300 focus:outline-none focus:border-accent-blue/50 disabled:opacity-50 cursor-pointer"
                >
                  {visionModels.map(m => (
                    <option key={m.id} value={m.id} title={m.note}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {tokenUsage.total_tokens > 0 && (
              <div className="flex items-center gap-1 text-[10px] text-gray-500 bg-surface-700 border border-surface-600 rounded px-2 py-0.5">
                <Zap size={9} className="text-accent-yellow" />
                <span>{tokenUsage.total_tokens.toLocaleString()} tokens</span>
                <span className="text-gray-600 mx-0.5">·</span>
                <span>{tokenUsage.requests} req</span>
              </div>
            )}
          </div>

          {!showClearConfirm ? (
            <button
              onClick={() => setShowClearConfirm(true)}
              disabled={messages.length <= 1}
              className="flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded border border-surface-500 text-gray-400 hover:border-accent-red/50 hover:text-accent-red hover:bg-accent-red/10 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <Trash2 size={11} /> Clear Chat
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-gray-400">Clear all messages?</span>
              <button
                onClick={clearChat}
                className="text-[11px] px-2.5 py-1 rounded border border-accent-red/50 bg-accent-red/10 text-accent-red hover:bg-accent-red/20 transition-colors font-medium"
              >
                Yes, clear
              </button>
              <button
                onClick={() => setShowClearConfirm(false)}
                className="text-[11px] px-2.5 py-1 rounded border border-surface-500 text-gray-400 hover:text-gray-200 transition-colors"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          {messages.map(msg => (
            <MessageBubble
              key={msg.id}
              msg={msg}
              onCopySQL={handleCopySQL}
              copiedId={copiedId}
              sentId={sentId}
              onSendToWorkbench={handleSendToWorkbench}
              workbenchWarning={workbenchWarning}
            />
          ))}

          {loading && (
            <div className="flex gap-3">
              <div className="w-7 h-7 rounded-full bg-surface-600 border border-surface-500 flex items-center justify-center flex-shrink-0">
                <Bot size={13} className="text-gray-400" />
              </div>
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <Loader2 size={12} className="animate-spin" />
                Connecting to model…
              </div>
            </div>
          )}

          {showSuggestions && messages.length <= 1 && (
            <div className="grid grid-cols-2 gap-2 mt-4">
              {SUGGESTIONS.map((s, i) => (
                <button
                  key={i}
                  onClick={() => send(s)}
                  className="text-left px-3 py-2.5 rounded-lg bg-surface-700/50 border border-surface-600 hover:border-accent-blue/30 hover:bg-surface-700 transition-colors group"
                >
                  <div className="flex items-start gap-2">
                    <Lightbulb size={11} className="text-accent-orange mt-0.5 flex-shrink-0 group-hover:text-accent-blue transition-colors" />
                    <span className="text-[11px] text-gray-400 group-hover:text-gray-200 transition-colors leading-relaxed">{s}</span>
                  </div>
                </button>
              ))}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input area */}
        <div className="border-t border-surface-600 p-3">
          {/* Go to Workbench banner */}
          {sentId && (
            <div className="flex items-center justify-between px-3 py-2 mb-2 rounded-lg bg-accent-green/10 border border-accent-green/25">
              <div className="flex items-center gap-2 text-[11px] text-accent-green">
                <CheckCircle2 size={12} />
                SQL added as a new step in the Transformation Workbench
              </div>
              <button
                onClick={() => navigate('/transform')}
                className="flex items-center gap-1.5 text-[11px] font-medium text-accent-green border border-accent-green/40 rounded px-2 py-1 hover:bg-accent-green/20 transition-colors"
              >
                Open Workbench <ArrowRight size={10} />
              </button>
            </div>
          )}

          {/* Pasted image preview */}
          {pastedImage && (
            <div className="relative inline-block mb-2">
              <img
                src={pastedImage}
                alt="Screenshot to send"
                className="h-20 rounded border border-surface-500 object-cover"
              />
              <button
                onClick={() => setPastedImage(null)}
                className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-accent-red rounded-full flex items-center justify-center text-white hover:bg-red-400 transition-colors"
                title="Remove screenshot"
              >
                <X size={9} />
              </button>
              <div className="absolute bottom-0 left-0 right-0 bg-black/60 rounded-b px-1.5 py-0.5 text-[9px] text-gray-300 text-center">
                Screenshot ready to send
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex gap-2">
            <div className="flex-1 relative">
              {pastedImage
                ? <ImageIcon size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-accent-blue" />
                : <Sparkles size={12} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-600" />
              }
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder={pastedImage
                  ? 'Add context or just press Send to analyse the screenshot…'
                  : 'Describe what you need — or paste a screenshot (Ctrl+V)…'
                }
                disabled={loading}
                className="w-full bg-surface-700 border border-surface-600 rounded-lg pl-8 pr-3 py-2.5 text-xs text-gray-200 placeholder-gray-600 focus:outline-none focus:border-accent-blue/50 disabled:opacity-50"
              />
            </div>
            <button
              type="submit"
              disabled={(!input.trim() && !pastedImage) || loading}
              className="btn-primary px-3 py-2.5 disabled:opacity-40"
            >
              {loading ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
            </button>
          </form>

          <div className="text-[10px] text-gray-600 mt-1.5 px-1 flex items-center gap-2">
            <span>NVIDIA NIM · {visionModels.find(m => m.id === selectedModel)?.label || selectedModel.split('/').pop() || 'AI'}</span>
            <span className="text-gray-700">·</span>
            <span>Ctrl+V to paste screenshots</span>
            <span className="text-gray-700">·</span>
            <span className={sqlContext === 'epicor' ? 'text-accent-purple' : 'text-accent-blue'}>
              {sqlContext === 'dataqa' ? 'Mode: DataQA Studio engine' : 'Mode: SSMS / Epicor T-SQL'}
            </span>
          </div>
        </div>
      </div>

      {/* Right panel — schema + quick actions */}
      <div className="w-52 flex-shrink-0 flex flex-col gap-3">
        <div className="panel flex-1">
          <div className="panel-header">
            <span>Schema Reference</span>
          </div>
          <div className="p-2 overflow-y-auto">
            {SOURCE_SCHEMA.tables.map(table => (
              <div key={table.name} className="mb-3">
                <div className="flex items-center gap-1.5 px-1.5 py-1 font-semibold text-[11px] text-accent-blue">
                  <ChevronRight size={10} />
                  {table.name}
                </div>
                <div className="ml-3 space-y-0.5">
                  {table.columns.map(col => (
                    <div key={col.name} className="flex items-center justify-between px-1.5 py-0.5 text-[10px]">
                      <span className="font-mono text-gray-400">{col.name}</span>
                      <span className="text-gray-600">{col.type}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">Quick actions</div>
          <div className="p-2 space-y-1">
            <button onClick={() => navigate('/transform')} className="btn-ghost w-full justify-start text-[11px]">
              <ArrowRight size={11} /> Open Workbench
            </button>
            <button onClick={() => navigate('/compare')} className="btn-ghost w-full justify-start text-[11px]">
              <ArrowRight size={11} /> View Comparison
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
