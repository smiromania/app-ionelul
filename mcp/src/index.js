/**
 * app.ionelul.com tools as a local MCP server (stdio). Everything runs on
 * this machine: inputs are read from disk and outputs written next to them.
 */
import './shims/dom.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { register as anonymize } from './tools/anonymize.js';
import { register as archive } from './tools/archive.js';
import { register as audio } from './tools/audio.js';
import { register as background } from './tools/background.js';
import { register as codes } from './tools/codes.js';
import { register as compare } from './tools/compare.js';
import { register as craft } from './tools/craft.js';
import { register as deadline } from './tools/deadline.js';
import { register as cv } from './tools/cv.js';
import { register as efactura } from './tools/efactura.js';
import { register as files } from './tools/files.js';
import { register as images } from './tools/images.js';
import { register as invoice } from './tools/invoice.js';
import { register as letters } from './tools/letters.js';
import { register as nutrition } from './tools/nutrition.js';
import { register as ocr } from './tools/ocr.js';
import { register as office } from './tools/office.js';
import { register as pdf } from './tools/pdf.js';
import { register as salary } from './tools/salary.js';
import { register as speech } from './tools/speech.js';
import { register as stems } from './tools/stems.js';
import { register as text } from './tools/text.js';
import { register as translate } from './tools/translate.js';
import { register as voice } from './tools/voice.js';
import { register as upscale } from './tools/upscale.js';
import { register as utility } from './tools/utility.js';
import { register as video } from './tools/video.js';

// stdout carries the protocol; library logging must not end up there.
console.log = console.info = console.warn = console.debug = console.error;

/* global __VERSION__ -- set by build.mjs */
const server = new McpServer({ name: 'app-ionelul', version: __VERSION__ });
for (const register of [pdf, compare, office, anonymize, deadline, letters, efactura, cv, files, text, translate, utility, archive, nutrition, codes, images, background, invoice, salary, ocr, video, audio, speech, voice, stems, upscale, craft]) register(server);

await server.connect(new StdioServerTransport());
