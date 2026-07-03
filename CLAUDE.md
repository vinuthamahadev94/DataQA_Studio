# DataQA Studio — Claude Code Instructions

This file is read automatically by Claude Code at the start of every session.
It contains everything needed to understand, run, and extend this project without asking questions.

---

## What this project is

**DataQA Studio** is a visual data quality workbench built as a demo/presentation application.
It simulates the full data quality lifecycle: profile raw data → identify issues → write cleaning SQL → transform → validate → publish.

The target audience is a manager or client being shown how data quality tooling works.
All data is pre-loaded in memory (no real database connection needed for the frontend).
The AI features (Query Builder) require a running Python FastAPI backend connected to Azure OpenAI.

---

## How to run

### Frontend
```bash
cd D:\dataQA_demo_v4
npm install        # first time only
npm run dev        # starts at http://localhost:5173
```

### Backend (required for AI/Query Builder page only)
```bash
cd D:\dataQA_demo_v4
.venv\Scripts\python api/server.py
# starts at http://localhost:8000
# No login required — NVIDIA API key is built in
```

The backend uses NVIDIA NIM. No `az login` or Key Vault needed.
The "AI Ready" green badge in the top-right header confirms the backend is reachable.
If the backend is not running, the Query Builder shows a clear error message — the rest of the app works fine without it.

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend framework | React 18 + Vite |
| Styling | Tailwind CSS (dark theme, custom design tokens) |
| Routing | React Router v6 |
| In-browser SQL | AlaSQL (used in Data Explorer SQL workspace) |
| File parsing | SheetJS / xlsx (used in File Comparison page) |
| PDF export | jspdf + jspdf-autotable (used in DQ Report) |
| AI backend | FastAPI (Python) → Azure OpenAI GPT |
| State persistence | localStorage |

---

## Project structure

```
src/
  App.jsx                     — Router setup, all 6 routes
  main.jsx                    — Entry point
  index.css                   — Global styles, Tailwind, custom tokens
  components/
    Layout.jsx                — Sidebar + Header + <Outlet>
    Sidebar.jsx               — Nav links, DB status indicators
    Header.jsx                — Page title/subtitle, theme toggle, Azure KV badge
    DataTable.jsx             — Reusable paginated table
    APIKeyModal.jsx           — Azure Key Vault key input modal
  pages/
    Dashboard.jsx             — Data Explorer (schema tree, DQ Report tab, SQL workspace, preview)
    QueryBuilder.jsx          — AI chat → SQL generation (calls /api/query)
    TransformationWorkbench.jsx — SQL pipeline builder, custom SQL engine, Column Mapper
    ComparisonView.jsx        — Source vs target diff, stats, publish
    DataQualityReport.jsx     — Full DAMA DQ report with PDF export (embedded in Data Explorer)
    FileCompare.jsx           — Upload CSV/Excel, row-by-row diff
    BusinessImpact.jsx        — KPI before/after dashboards (donut charts, gauge, bar charts)
    UserManual.jsx            — In-app documentation
  data/
    mockData.js               — ALL source data (customers 50 rows, orders 46 rows, products 44 rows),
                                SOURCE_SCHEMA, DATA_QUALITY_ISSUES, cell highlights
  lib/
    apiKey.js                 — Azure Key Vault helpers
api/
  server.py                   — FastAPI backend, /api/query endpoint, Azure OpenAI integration
```

---

## All 6 pages

### 1. Data Explorer (`/dashboard`)
- Left panel: schema tree for SourceDB and TargetDB
- Right panel tabs: **DQ Report** (default, first tab) | Preview | Issues | SQL Query | Target
- DQ Report is the first tab — profiling happens BEFORE writing SQL (this is intentional design)
- SQL workspace uses AlaSQL; source tables registered as `customers`, `orders`, `products`
- Target tables registered as `target_customers`, `target_orders`, `target_products`
- **AlaSQL reserved words** — never use these as column aliases: `total`, `count`, `key`, `date`, `value`
  Use `cnt`, `row_count`, `key_val`, `dt`, `val` instead

### 2. Query Builder (`/query`)
- Chat interface → sends messages to `/api/query` → returns SQL
- Full chat history sent with every message (token limit risk — use "New Session" button)
- "New Session" button is in the top-right of the chat panel with a confirmation step
- Navigation state: Dashboard "Ask AI to generate cleaning SQL" button pre-fills the chat via `location.state.prefill`

### 3. Transformation Workbench (`/transform`)
- Pipeline nodes: Source Qualifier → Expression → Filter → Aggregator → Target
- Steps panel: each step has SQL, enable/disable toggle, run state
- **Custom SQL engine** (NOT AlaSQL) — handles UPDATE, DELETE, SELECT in the pipeline
  - Supports: TRIM, UPPER, LOWER, REPLACE, SUBSTRING, REGEXP_REPLACE, COALESCE, LENGTH
  - Supports: CASE WHEN ... THEN ... ELSE ... END (fixed — was broken, returns first column value)
  - Supports: DELETE with WHERE including rowid NOT IN (SELECT MIN(rowid) ... GROUP BY key)
  - Supports: col IN (literal1, literal2, ...) and NOT IN for literal lists
  - SELECT is read-only in pipeline — does NOT replace the flowing dataset (only UPDATE/DELETE mutate)
  - Synthetic `rowid` is injected before DELETE filtering so dedup SQL works
- **Demo Steps**: click "Demo Steps" button to load pre-built cleaning pipeline per table
  - orders demo steps: profiling → remove invalid qty → remove null products → clean price ($) → dedup → normalize region → remove orphaned orders → preview
  - After running all orders demo steps: DQ score should reach ~95%+
- Rule Library: save any step as a reusable rule (stored in localStorage `dqa_saved_rules`)
- Duplicate rules blocked: same SQL can only be added once to the pipeline
- "View Comparison" button navigates to `/compare` and passes the saved table name via `location.state.table`

### 4. Compare & Save (`/compare`) — formerly "Validation & Reporting"
- Tabs: Row-by-row Diff | Source | Target (Cleaned) | Stats
- DQ Report tab was removed — it now lives in Data Explorer (profiling = step 1, not step 4)
- "Publish to TargetDB" fires `target-db-updated` custom event so other pages refresh
- "Clear Target" wipes the table from localStorage
- Navigation: receives `location.state.table` from Transformation Workbench

### 5. File Comparison (`/file-compare`)
- Upload any CSV or Excel file on each side (drag-and-drop or click)
- Auto-detects key column from column names (id, order_id, product_id, etc.)
- Shows: Changed rows (with field-level diff) | Missing from target | Added in target | Column report
- Uses SheetJS for Excel parsing, custom CSV parser for quoted values

### 6. Business Impact (`/impact`)
- Always uses **simulated clean data** — does NOT read from TargetDB (TargetDB may be partial)
- Three tabs: Customers | Orders | Products
- Each tab: quality gauge (conic-gradient ring) + 6 KPI tiles (before/after with delta %) + donut ring charts + completeness grid + business consequence callouts
- DonutRing uses CSS `conic-gradient` — no external chart library
- KPI tiles show delta badge (▲ green improvement, ▼ red regression)

---

## Data layer

### mockData.js — the single source of truth
All source data lives here. Nothing connects to a real database.

```javascript
SOURCE_CUSTOMERS   // 50 rows — intentionally dirty (mixed case, invalid ages, duplicate emails, etc.)
SOURCE_ORDERS      // 46 rows — has $ prices, negative qty, duplicate order_ids, orphaned customer_ids
SOURCE_PRODUCTS    // 44 rows — has negative stock, duplicate product_ids, mixed category casing
SOURCE_SCHEMA      // Column definitions for all 3 tables (name, type, nullable, pk)
DATA_QUALITY_ISSUES // Pre-computed issue lists shown in Dashboard Issues tab
```

### localStorage keys
| Key | Contents |
|---|---|
| `dqa_target_db` | `{ customers: [...], orders: [...], products: [...] }` |
| `dqa_target_schemas` | Column schema for target tables created via CREATE TABLE DDL |
| `dqa_saved_rules` | User-saved reusable rules from Transformation Workbench |
| `dqa_chat_history` | Query Builder chat history |
| `dqa_theme` | `'light'` or `'dark'` |

### Custom events
| Event | Fired by | Listened by |
|---|---|---|
| `target-db-updated` | `saveTargetTable()` in mockData.js | Dashboard, ComparisonView, BusinessImpact, Sidebar |
| `pending-sql` | (legacy, unused) | — |

---

## Design system

Tailwind CSS with custom tokens defined in `tailwind.config.js` and `index.css`:

```
surface-600 / surface-700 / surface-800 / surface-900  — dark background layers
accent-blue    — primary actions, active nav
accent-green   — success, clean data, improvements
accent-orange  — warnings, dirty data, before-state
accent-red     — errors, critical issues
accent-purple  — secondary actions (Query Builder)
accent-teal    — rules, reusable items
accent-yellow  — business impact accents
```

Class patterns:
- `panel` — standard card container
- `panel-header` — card title bar
- `tab-active` / `tab-inactive` — tab button states
- `btn-primary` / `btn-ghost` — action buttons
- `code-editor` — monospace SQL textarea
- `badge-error` / `badge-warning` / `badge-fixed` — severity chips

---

## DQ Report scoring (DataQualityReport.jsx)

Uses 6 DAMA dimensions. Overall score = simple average of all 6.

| Dimension | How measured for orders |
|---|---|
| Completeness | % cells with non-null, non-empty values |
| Uniqueness | % rows with unique order_id |
| Validity | % rows passing all error rules (qty > 0, product NOT NULL, price format) |
| Accuracy | % rows with customer_id referencing a real customer |
| Consistency | % of checked columns with only 1 format variant — orders checks: `['region']` only |
| Standardization | % of checked columns with no format issues — orders checks: `['region']` only |

Note: `order_date` was intentionally removed from consistency/standardization checks for orders
because date normalisation requires SQL functions the demo engine doesn't have.

Grade scale: A ≥ 90%, B ≥ 75%, C ≥ 60%, D ≥ 40%, F < 40%

---

## AI backend — NVIDIA NIM

`api/server.py` connects to NVIDIA NIM (OpenAI-compatible endpoint). No Azure login required.

Key configuration (hardcoded in `api/server.py`, overridable via env vars):
- `NVIDIA_API_KEY`  — API key (hardcoded)
- `NVIDIA_BASE_URL` — `https://integrate.api.nvidia.com/v1`
- `NVIDIA_MODEL`    — default `meta/llama-4-maverick-17b-128e-instruct`

Python dependencies (see `requirements.txt`): `fastapi`, `uvicorn`, `openai`, `pydantic`

Endpoints:
- `POST /chat`    — `{ messages: [...], model?: '...' }` → `{ content, usage, model }`
- `GET  /usage`   — session token counters `{ prompt_tokens, completion_tokens, total_tokens, requests }`
- `GET  /models`  — list of vision-capable models `{ models: [...], default: '...' }`
- `GET  /health`  — `{ status, kv_loaded, provider, model }`

Vision models (support Ctrl+V screenshot paste in Query Builder):
- `meta/llama-4-maverick-17b-128e-instruct` (default — best all-rounder)
- `nvidia/llama-3.2-90b-vision-instruct`
- `meta/llama-3.2-11b-vision-instruct`
- `nvidia/llama-3.1-nemotron-nano-vl-8b-v1`
- `google/gemma-3n-e2b-it`

Text-only reasoning models (no screenshot paste — backend falls back to a text-only message
via `_strip_images` if an image is pasted while one of these is selected):
- `openai/gpt-oss-20b` — smaller MoE, efficient reasoning + math
- `openai/gpt-oss-120b` — larger MoE reasoning model

The model selector dropdown in the Query Builder UI fetches this list from `/api/models` and
lets the user switch models without restarting the backend. `VISION_MODELS` in `api/server.py`
is the single source of truth for the dropdown — each entry's `vision` flag is metadata only
today (the frontend doesn't gate on it); non-vision models just degrade gracefully.

---

## Known gotchas

1. **AlaSQL reserved word aliases**: `total`, `count`, `key`, `date`, `value` cause parse errors when used as `AS` aliases. Always use alternatives (`cnt`, `row_count`, etc.).

2. **CASE expressions in custom SQL engine**: Was broken (returned first column value). Now fixed — evaluates WHEN conditions by running `evaluateExpr` on the left-hand side and comparing to the string literal on the right.

3. **Target DB CREATE TABLE default template**: Auto-generates all source columns from `SOURCE_SCHEMA`. A "↺ Use Source Schema" button in the Target SQL workspace regenerates it at any time.

4. **TargetDB and Business Impact**: Business Impact always uses simulated clean data, not TargetDB. TargetDB may contain partial or incorrectly transformed data (e.g. from a SQL step that only cleaned some columns). Simulation ensures the demo always shows a clean before/after comparison.

5. **rowid in DELETE**: The custom SQL engine injects a synthetic `rowid` index before filtering so `DELETE ... WHERE rowid NOT IN (SELECT MIN(rowid) FROM t GROUP BY key)` works correctly.

6. **CREATE TABLE with comments**: `parseCreateTable` strips `--` comment lines before regex matching, so the default template (which starts with a comment) parses correctly.

7. **View Comparison after saving**: TransformationWorkbench passes `location.state.table` when navigating to `/compare` so ComparisonView opens on the correct table, not always 'customers'.

---

## What to work on next (suggested improvements)

- **Export to Excel**: DQ Report profiling data (column stats, null %, unique counts) as `.xlsx`
- **Incremental pipeline**: Run only modified steps instead of re-running from scratch
- **Live database connection**: Replace mockData with a real DB connector
- **More table support**: Currently only customers/orders/products are wired — make it dynamic
- **PDF includes target comparison**: Current PDF only reports source; could add before/after summary
- **Mobile layout**: Currently desktop-only
