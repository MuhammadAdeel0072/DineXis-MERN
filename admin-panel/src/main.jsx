import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// "/admin" without the last slash is outside this app's own address, and the page would stay empty.
if (`${window.location.pathname}/` === import.meta.env.BASE_URL) {
  window.history.replaceState(null, '', import.meta.env.BASE_URL + window.location.search + window.location.hash)
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
