import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/inter/800.css'
import '@fontsource/anton/400.css'
import '@fontsource/bebas-neue/400.css'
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
