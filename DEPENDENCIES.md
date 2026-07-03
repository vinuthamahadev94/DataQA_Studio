# Dependency List

This file exists so Claude (or anyone else) can see exactly what needs to be installed
before running this project — without needing `node_modules` or `.venv` present in the
shared source tree.

## Frontend (Node / npm)

Install with:
```
npm install
```

Runtime dependencies (from `package.json`):
- alasql ^4.17.2
- jspdf ^4.2.1
- jspdf-autotable ^5.0.8
- lucide-react ^0.468.0
- openai ^6.38.0
- react ^18.3.1
- react-dom ^18.3.1
- react-router-dom ^6.28.0
- xlsx ^0.18.5

Dev dependencies:
- @types/react ^18.3.12
- @types/react-dom ^18.3.1
- @vitejs/plugin-react ^4.3.4
- autoprefixer ^10.4.20
- postcss ^8.4.49
- tailwindcss ^3.4.16
- vite ^6.0.3

## Backend (Python)

Install with:
```
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
```

Packages (from `requirements.txt`):
- fastapi
- uvicorn
- openai
- pydantic

## What's excluded from the shared source zip

`node_modules/`, `.venv/`, and `dist/` are installed/build artifacts, not source — they are
intentionally left out of any source zip of this project (see `.gitignore`) and must be
regenerated via the commands above.

`.env.local` is also excluded — it holds the Azure OpenAI key/endpoint/deployment for local
dev and must never be shared or committed. Recreate it locally using the template in
`HOW_TO_RUN.txt` / the comments already in that file.
