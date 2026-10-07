import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

const container = document.getElementById('root')
const tree = (
  <StrictMode>
    <App />
  </StrictMode>
)

// The build prerenders every route (see scripts/prerender.js) and marks the
// container, so a normal visit hydrates that markup rather than re-rendering it.
// `vite dev` serves an empty container, which falls back to a client render.
if (container.dataset.prerendered === 'true') {
  hydrateRoot(container, tree)
} else {
  createRoot(container).render(tree)
}
