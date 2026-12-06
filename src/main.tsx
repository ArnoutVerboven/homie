import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app/App'
import './app/styles.css'
import { demoMode } from './services/config'

// Cloud mode only: Firebase loads after first paint, demo mode never loads it.
if (!demoMode) void import('./services/sync').then((m) => m.startSync())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
