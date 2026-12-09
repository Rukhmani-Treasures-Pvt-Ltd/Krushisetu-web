import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { syncAccount } from './lib/account.js'

// Refresh the signed-in account from the API (and end sessions that are no longer valid).
syncAccount()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
