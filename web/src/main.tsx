import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import '@fontsource/geist/400.css'
import '@fontsource/geist/500.css'
import '@fontsource/geist/600.css'
import '@fontsource/geist/700.css'
import '@fontsource/geist/800.css'
import '@fontsource/geist-pixel/400.css'
import './styles.css'
import './dashboard.css'
import './configure.css'

const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root element was not found')
}

createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
