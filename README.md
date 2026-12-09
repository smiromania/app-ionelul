# app.ionelul.com

69 free tools for images, PDFs, documents, text, audio and everyday utilities, live at **[app.ionelul.com](https://app.ionelul.com)**.

Everything runs in the browser. There is no backend: files are processed on your device and never uploaded. The AI tools (background remover, upscaler, OCR, speech to text, translator and others) run their models locally with ONNX Runtime Web, Transformers.js, MediaPipe and Tesseract.js.

The interface is available in 14 languages.

## Stack

React 19, Vite 8 and React Router, prerendered to static HTML and served by Cloudflare Workers static assets. Tests are written in Playwright.

## Run locally

Requires Node.js 24.

```sh
npm ci
npm run dev          # dev server
npm run build        # production build in dist/
npm run preview      # serve dist/ on port 4173
npm run test:e2e     # Playwright e2e suite
```

## MCP server

[`mcp/`](mcp) packages the file tools as a local MCP server, [`app-ionelul-mcp`](https://www.npmjs.com/package/app-ionelul-mcp):

```sh
claude mcp add ionelul -- npx -y app-ionelul-mcp@latest
```

See [mcp/README.md](mcp/README.md) for the full tool list and other clients.

## License

[MIT](LICENSE). The bundled models keep their own licenses, listed in each `public/models/*/README.md`.
