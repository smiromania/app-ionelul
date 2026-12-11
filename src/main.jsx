import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { localeFromPath } from './i18n/locales'
import { loadLocale } from './i18n/messages'

const container = document.getElementById('root')
const tree = (
  <StrictMode>
    <App />
  </StrictMode>
)

// The page's strings must be in memory before hydrating, or the first render
// wouldn't match the prerendered HTML.
loadLocale(localeFromPath(window.location.pathname)).then(() => {
  // The build prerenders every route (see scripts/prerender.js) and marks the
  // container, so a normal visit hydrates that markup rather than re-rendering it.
  // `vite dev` serves an empty container, which falls back to a client render.
  if (container.dataset.prerendered === 'true') {
    hydrateRoot(container, tree)
  } else {
    createRoot(container).render(tree)
  }
})

// Offline support (dist/sw.js, written by scripts/build-sw.js). Not in `vite dev`.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
