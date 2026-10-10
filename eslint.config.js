import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', '.ssr', '.site', 'mcp/dist', 'playwright-report', 'test-results']),
  {
    // Build tooling runs in Node, not the browser.
    files: ['scripts/**/*.js', 'vite.config.js', 'playwright.config.js', 'e2e/**/*.js', 'mcp/**/*.{js,mjs}'],
    extends: [js.configs.recommended],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.node,
    },
  },
  {
    files: ['src/**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: globals.browser,
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
    },
    rules: {
      // JSX-only usage (`<Icon />`) isn't counted without a React plugin, so
      // capitalised names (components) are exempt, as variables and as params.
      'no-unused-vars': ['error', { varsIgnorePattern: '^[A-Z_]', argsIgnorePattern: '^[A-Z_]' }],
    },
  },
  {
    // Playwright specs run in Node but pass callbacks into the page.
    files: ['e2e/**/*.js'],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
  },
  {
    // The SSR entry renders in Node at build time, so it reaches for Buffer
    // and other Node globals the browser config doesn't define.
    files: ['src/entry-server.jsx'],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
  },
])
