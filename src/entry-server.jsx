import { StrictMode } from 'react';
import { prerenderToNodeStream } from 'react-dom/static';
import App from './App.jsx';
import { loadAllLocales } from './i18n/messages.js';

/**
 * Renders one route to an HTML string, for scripts/prerender.js.
 *
 * @param {string} url Route path, e.g. '/ro/feedback'.
 * @returns {Promise<string>}
 */
export async function render(url) {
  await loadAllLocales();
  const { prelude } = await prerenderToNodeStream(
    <StrictMode>
      <App location={url} />
    </StrictMode>,
    // Large Suspense boundaries are otherwise "outlined": emitted hidden and
    // revealed by an inline <script>, which the Content-Security-Policy
    // (script-src 'self') blocks. Hydration then fails (React #419) and the
    // page renders twice. Keep everything inline, in document order.
    { progressiveChunkSize: Number.MAX_SAFE_INTEGER },
  );

  const chunks = [];
  for await (const chunk of prelude) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}
