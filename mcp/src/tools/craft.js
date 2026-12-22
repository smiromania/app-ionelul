/**
 * The Craft apps (github.com/storytold, MIT or Apache-2.0): each release ships a
 * headless CLI with its own MCP server. The first call for an app downloads
 * its CLI into the cache; after that its server runs as a child process and
 * these tools pass calls through to it.
 */
import { spawn } from 'node:child_process';
import { chmod, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { z } from 'zod';
import { CRAFT_APPS, CRAFT_BY_ID } from '../../../src/data/craftApps.js';
import { CACHE } from '../install.js';
import { resolve } from '../io.js';

const reply = (text) => ({ content: [{ type: 'text', text }] });

/** CLI builds the releases publish, by platform. */
const BUILDS = {
  darwin: () => ({ asset: 'macos-universal.zip', apps: CRAFT_APPS.map((app) => app.id) }),
  linux: () => ({ asset: `linux-${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}.tar.gz`, apps: ['pdfcraft'] }),
};
const build = BUILDS[process.platform]?.();
const available = (id) => Boolean(build?.apps.includes(id));

/** Folders the apps may read and write: CRAFT_ROOTS (path-separated), else the home folder. */
const roots = () => (process.env.CRAFT_ROOTS ? process.env.CRAFT_ROOTS.split(path.delimiter).filter(Boolean).map(resolve) : [os.homedir()]);
const both = (read, write) => roots().flatMap((root) => [read, root, write, root]);

/** Each server's arguments: headless, confined to the roots where it can be (LightCraft, GridCraft and FilmCraft can't). */
const ARGS = {
  photocraft: () => ['--headless', ...both('--automation-read-root', '--automation-write-root')],
  effectcraft: () => both('--automation-read-root', '--automation-write-root'),
  cadcraft: () => both('--automation-read-root', '--automation-write-root'),
  vectorcraft: () => both('--automation-read-root', '--automation-write-root'),
  figcraft: () => both('--automation-read-root', '--automation-write-root'),
  designcraft: () => both('--automation-read-root', '--automation-write-root'),
  materialcraft: () => both('--read-root', '--write-root'),
  texturecraft: () => both('--read-root', '--write-root'),
  wordcraft: () => both('--automation-read-root', '--automation-write-root'),
  deckcraft: () => both('--automation-read-root', '--automation-write-root'),
  pdfcraft: () => both('--automation-read-root', '--automation-write-root'),
  soundcraft: () => both('--automation-read-root', '--automation-write-root'),
};

function run(command, args) {
  return new Promise((done, fail) => {
    const child = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let log = '';
    child.stderr.on('data', (chunk) => (log += chunk));
    child.on('error', fail);
    child.on('close', (code) => (code === 0 ? done() : fail(new Error(`${command} failed: ${log.trim().slice(-500)}`))));
  });
}

async function findFile(dir, name) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = await findFile(full, name);
      if (found) return found;
    } else if (entry.name === name) return full;
  }
  return null;
}

const installing = new Map();
/** The app's CLI binary, downloaded and unpacked into the cache the first time. */
function cli(app) {
  if (!installing.has(app.id)) {
    const promise = (async () => {
      const dir = path.join(CACHE, 'craft', `${app.id}-${app.version}`);
      const name = `${app.id}-cli`;
      const ready = await findFile(dir, name).catch(() => null);
      if (ready) return ready;
      const file = `${app.id}-cli-${app.version}-${build.asset}`;
      const res = await fetch(`https://github.com/storytold/${app.id}/releases/download/v${app.version}/${file}`);
      if (!res.ok) throw new Error(`Downloading ${file} failed: HTTP ${res.status}`);
      await rm(dir, { recursive: true, force: true });
      await mkdir(dir, { recursive: true });
      const archive = path.join(dir, file);
      await writeFile(archive, new Uint8Array(await res.arrayBuffer()));
      await (file.endsWith('.zip') ? run('unzip', ['-q', '-o', archive, '-d', dir]) : run('tar', ['-xzf', archive, '-C', dir]));
      await rm(archive);
      const binary = await findFile(dir, name);
      if (!binary) throw new Error(`${file} has no ${name}`);
      await chmod(binary, 0o755);
      return binary;
    })();
    promise.catch(() => installing.delete(app.id));
    installing.set(app.id, promise);
  }
  return installing.get(app.id);
}

const sessions = new Map();
/** A connected client to the app's own MCP server; one per app, kept for the session. */
function session(id) {
  const app = CRAFT_BY_ID[id];
  if (!app) throw new Error(`Unknown app "${id}". Apps: ${CRAFT_APPS.map((item) => item.id).join(', ')}`);
  if (!available(id)) {
    throw new Error(`${app.name} has no command-line build for ${process.platform} (${process.arch}) yet. It runs in the browser at https://app.ionelul.com/${id}`);
  }
  if (!sessions.has(id)) {
    const promise = (async () => {
      const command = await cli(app);
      const client = new Client({ name: 'app-ionelul', version: '1' });
      const transport = new StdioClientTransport({ command, args: ['mcp', ...(ARGS[id]?.() ?? [])], stderr: 'ignore' });
      transport.onclose = () => sessions.delete(id);
      // macOS checks a new binary on its first start, which can take over a minute.
      await client.connect(transport, { timeout: 180_000 });
      return client;
    })();
    promise.catch(() => sessions.delete(id));
    sessions.set(id, promise);
  }
  return sessions.get(id);
}

const APP_LIST = CRAFT_APPS.map((app) => `${app.id} (${app.name})`).join(', ');

export function register(server) {
  server.registerTool(
    'craft_apps',
    {
      title: 'List the Craft apps',
      description:
        'Lists the Craft apps: open-source desktop-class editors (photos, RAW, vectors, UI design, page layout, video editing, motion graphics, materials, 3D textures, ' +
        'documents, spreadsheets, presentations, PDF, audio, CAD) whose own tools craft_tools and craft_call reach. Says which run on this machine.',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const lines = [];
      for (const app of CRAFT_APPS) {
        const cached = await stat(path.join(CACHE, 'craft', `${app.id}-${app.version}`)).then(() => true, () => false);
        const where = available(app.id) ? (cached ? 'installed' : 'downloads on first use') : `not on ${process.platform}; browser only`;
        const files = ARGS[app.id] ? 'confined to the folders below' : 'any file you can open';
        lines.push(`${app.id}: ${app.name} ${app.version} [${app.category}], ${where}. Files: ${app.formats} (${files}).`);
      }
      lines.push('', `Folders the confined apps may read and write: ${roots().join(', ')} (set CRAFT_ROOTS to change).`);
      return reply(lines.join('\n'));
    },
  );

  server.registerTool(
    'craft_tools',
    {
      title: 'List a Craft app’s tools',
      description:
        `Lists the tools of one Craft app's own MCP server, to call with craft_call. Apps: ${APP_LIST}. ` +
        'Without `names` it returns each tool with its description; give `names` for their full input schemas. ' +
        'The first call for an app downloads its command-line build (macOS; PdfCraft also on Linux).',
      inputSchema: {
        app: z.string().describe('App id, e.g. "photocraft"'),
        search: z.string().optional().describe('Only tools whose name or description contains this text'),
        names: z.array(z.string()).optional().describe('Tools to return with their full input schema'),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ app, search, names }) => {
      const client = await session(app);
      const { tools } = await client.listTools();
      if (names?.length) {
        const picked = tools.filter((tool) => names.includes(tool.name));
        const missing = names.filter((name) => !picked.some((tool) => tool.name === name));
        if (missing.length) throw new Error(`${app} has no tool ${missing.join(', ')}`);
        return reply(JSON.stringify(picked.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })), null, 2));
      }
      const needle = search?.toLowerCase();
      const shown = needle ? tools.filter((tool) => `${tool.name} ${tool.description ?? ''}`.toLowerCase().includes(needle)) : tools;
      return reply([`${shown.length} of ${tools.length} tools:`, ...shown.map((tool) => `- ${tool.name}: ${(tool.description ?? '').split('\n')[0].slice(0, 240)}`)].join('\n'));
    },
  );

  server.registerTool(
    'craft_call',
    {
      title: 'Call a Craft app’s tool',
      description:
        `Calls one tool of a Craft app's own MCP server (list them with craft_tools) and returns its result. Apps: ${APP_LIST}. ` +
        'The app runs headless on this machine, its state kept between calls; paths are files on this machine.',
      inputSchema: {
        app: z.string().describe('App id, e.g. "photocraft"'),
        tool: z.string().describe('Tool name from craft_tools'),
        arguments: z.record(z.string(), z.unknown()).optional().describe('The tool’s arguments, as its input schema describes'),
      },
      annotations: { openWorldHint: true },
    },
    async ({ app, tool, arguments: args }) => {
      const client = await session(app);
      const result = await client.callTool({ name: tool, arguments: args ?? {} });
      return { content: result.content ?? [], ...(result.isError ? { isError: true } : {}) };
    },
  );
}
