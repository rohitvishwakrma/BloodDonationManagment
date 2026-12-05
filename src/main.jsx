import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import 'remixicon/fonts/remixicon.css' 
import App from './App.jsx'
import { startTableLabels } from './utils/tableLabels'

// Pages used to live at /#/bank/login. Turn old bookmarks and shared links
// into the clean address (/bank/login) before the app reads the URL.
if (window.location.hash.startsWith('#/')) {
  window.history.replaceState(null, '', window.location.hash.slice(1))
}

// Column names on phone-sized tables (see utils/tableLabels.js)
startTableLabels()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
