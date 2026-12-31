import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import './index.css'

import './i18n'

// "/rider" without the last slash is outside this app's own address, and the page would stay empty.
if (`${window.location.pathname}/` === import.meta.env.BASE_URL) {
  window.history.replaceState(null, '', import.meta.env.BASE_URL + window.location.search + window.location.hash)
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
)
