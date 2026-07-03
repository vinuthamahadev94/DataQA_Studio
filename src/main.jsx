import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Restore saved theme before first paint to avoid flash
try {
  if (localStorage.getItem('dqa_theme') === 'light') {
    document.documentElement.classList.add('light')
  }
} catch {}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
