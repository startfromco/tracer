import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './index.css'

const root = document.getElementById('root')
if (!root) throw new Error('#root element missing from index.html')
// The background opens this page as index.html?tabId=<tabId>.
const tabId = Number(new URLSearchParams(location.search).get('tabId'))

createRoot(root).render(
  <StrictMode>
    <App tabId={tabId} />
  </StrictMode>,
)
