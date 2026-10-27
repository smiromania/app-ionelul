import { createTwoFilesPatch, diffLines } from 'diff';
import { marked } from 'marked';
import { z } from 'zod';
import diacriticsTable from '../../../public/data/diacritics-ro.json';
import wordlist from '../../../public/data/eff-large-wordlist.txt';
import { passphrase, passphraseBits, password, passwordBits, pin, pinBits, strength } from '../../../src/tools/password.js';
import { firstHeading, htmlDocument } from '../../../src/tools/markdown/render.js';
import { CASES, CLEANUPS } from '../../../src/tools/text/cases.js';
import { addDiacritics, fixCedilla, removeDiacritics } from '../../../src/tools/text/diacritics.js';
import { lorem } from '../../../src/tools/text/lorem.js';
import { base64ToBytes, bytesToBase64, decodeUrl, encodeUrl, formatBase64 } from '../../../src/tools/text/encode.js';
import { textStats } from '../../../src/tools/text/stats.js';
import { LIBRARY, fromExamples, fromMask, looksLikeMask, searchLibrary } from '../../../src/tools/regex/generate.js';
import { detectLanguage } from '../../../src/tools/translate/languages.js';
import { summarize } from '../../../src/tools/translate/summarize.js';
import { NIL, formatUuid, inspectUuid, uuidV4, uuidV7 } from '../../../src/tools/text/uuid.js';
import { besides, kb, read, write } from '../io.js';

const WORDS = wordlist.split(/\r?\n/).filter(Boolean);

const textInput = {
  text: z.string().optional(),
  file: z.string().optional().describe('Read the text from this file instead (UTF-8)'),
};

async function readText({ text, file }) {
  if ((text === undefined) === (file === undefined)) throw new Error('Pass exactly one of text or file');
  return text ?? new TextDecoder().decode(await read(file));
}

const reply = (text) => ({ content: [{ type: 'text', text }] });

/** The result as text, or written to `output` when given. */
async function deliver(result, output, overwrite) {
  if (!output) return reply(result);
  const target = await write(output, new TextEncoder().encode(result), { overwrite });
  return reply(`Wrote ${target}`);
}

export function register(server) {
  server.registerTool(
    'romanian_diacritics',
    {
      title: 'Romanian diacritics',
      description:
        'Adds missing Romanian diacritics (ă â î ș ț) from a dictionary of ~70,000 words, fixes the old cedilla letters (ş ţ to ș ț), or removes diacritics. ' +
        'With `add`, words that can be spelled more than one way get the most common form and are listed with their alternatives.',
      inputSchema: {
        ...textInput,
        mode: z.enum(['add', 'fix', 'remove']).describe('add: put diacritics in; fix: ş ţ to ș ț; remove: strip them'),
        output: z.string().optional().describe('Write the result to this file instead of returning it'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ mode, output, overwrite, ...input }) => {
      const text = await readText(input);
      if (mode !== 'add') {
        const { text: out, count } = mode === 'fix' ? fixCedilla(text) : removeDiacritics(text);
        const res = await deliver(out, output, overwrite);
        res.content.unshift({ type: 'text', text: `${count} letter(s) changed` });
        return res;
      }
      const tokens = addDiacritics(fixCedilla(text).text, diacriticsTable);
      const out = tokens.map((token) => (token.options ? token.options[token.pick] : token.text)).join('');
      const changed = tokens.filter((token) => token.options && token.pick !== 0).length;
      const ambiguous = [...new Set(tokens.filter((token) => token.ambiguous).map((token) => token.options.join(' / ')))];
      const res = await deliver(out, output, overwrite);
      res.content.unshift({
        type: 'text',
        text: `${changed} word(s) changed.${ambiguous.length ? ` Check these, each has more than one spelling (first is what you wrote):\n${ambiguous.join('\n')}` : ''}`,
      });
      return res;
    },
  );

  server.registerTool(
    'text_stats',
    {
      title: 'Text statistics',
      description: 'Counts words, characters (with and without spaces), sentences, paragraphs, lines and unique words; reading and speaking time; top keywords with their density.',
      inputSchema: textInput,
      annotations: { readOnlyHint: true },
    },
    async (input) => {
      const s = textStats(await readText(input));
      const minutes = (seconds) => `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
      return reply(
        [
          `Words: ${s.words} (${s.unique} unique)`,
          `Characters: ${s.chars} (${s.noSpaces} without spaces)`,
          `Sentences: ${s.sentences}, paragraphs: ${s.paragraphs}, lines: ${s.lines}`,
          `Average word: ${s.avgWord.toFixed(1)} letters, average sentence: ${s.avgSentence.toFixed(1)} words`,
          `Longest word: ${s.longest || '-'}`,
          `Reading time: ${minutes(s.readingSeconds)}, speaking time: ${minutes(s.speakingSeconds)}`,
          ...(s.keywords.length ? ['Keywords:', ...s.keywords.map((k) => `  ${k.word}: ${k.count} (${k.density.toFixed(1)}%)`)] : []),
        ].join('\n'),
      );
    },
  );

  server.registerTool(
    'text_case',
    {
      title: 'Change case and clean up text',
      description:
        'Converts text to a case (upper, lower, sentence, title, capitalize, inverse, alternating, camel, pascal, snake, constant, kebab, dot) or cleans it up ' +
        '(trim spaces, collapse blank lines, join lines, unwrap lines broken by PDF copies, straight quotes, sort, dedupe or reverse lines). Locale-aware (Turkish i, Romanian ș).',
      inputSchema: {
        ...textInput,
        case: z.enum(Object.keys(CASES)).optional(),
        cleanup: z.array(z.enum(Object.keys(CLEANUPS))).optional().describe('Applied in order, before `case`'),
        lang: z.string().optional().describe('BCP 47 language for case rules, e.g. "tr", "ro" (default en)'),
        output: z.string().optional().describe('Write the result to this file instead of returning it'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ case: kind, cleanup = [], lang = 'en', output, overwrite, ...input }) => {
      if (!kind && !cleanup.length) throw new Error('Pass case and/or cleanup');
      let text = await readText(input);
      for (const step of cleanup) text = CLEANUPS[step](text, lang);
      if (kind) text = CASES[kind](text, lang);
      return deliver(text, output, overwrite);
    },
  );

  server.registerTool(
    'text_diff',
    {
      title: 'Compare two texts',
      description: 'Line-by-line comparison of two texts or files, as a unified diff (like `diff -u`), with the number of lines added and removed.',
      inputSchema: {
        left: z.string().optional().describe('Original text'),
        right: z.string().optional().describe('Changed text'),
        leftFile: z.string().optional(),
        rightFile: z.string().optional(),
        ignoreWhitespace: z.boolean().optional().describe('Ignore spaces at the start and end of lines'),
        ignoreCase: z.boolean().optional(),
        context: z.number().int().min(0).max(100).optional().describe('Unchanged lines shown around each change (default 3)'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ left, right, leftFile, rightFile, ignoreWhitespace = false, ignoreCase = false, context = 3 }) => {
      // A missing final newline is not a change.
      const fix = (x) => (x && !x.endsWith('\n') ? `${x}\n` : x);
      const a = fix(await readText({ text: left, file: leftFile }));
      const b = fix(await readText({ text: right, file: rightFile }));
      const options = { ignoreWhitespace, ignoreCase };
      const parts = diffLines(a, b, options);
      const count = (kind) => parts.filter((p) => p[kind]).reduce((n, p) => n + p.count, 0);
      const added = count('added');
      const removed = count('removed');
      if (!added && !removed) return reply('The texts are identical');
      const patch = createTwoFilesPatch(leftFile ?? 'left', rightFile ?? 'right', a, b, '', '', { ...options, context });
      return reply(`${added} line(s) added, ${removed} removed\n\n${patch}`);
    },
  );

  server.registerTool(
    'base64',
    {
      title: 'Base64 and URL encoding',
      description:
        'Encodes text or any file to Base64 (optionally URL-safe or wrapped at 76 columns, e.g. for data: URLs and e-mail), decodes Base64 back to text or to a file, ' +
        'and percent-encodes or decodes URLs.',
      inputSchema: {
        mode: z.enum(['encode', 'decode', 'url-encode', 'url-decode']),
        ...textInput,
        urlSafe: z.boolean().optional().describe('Base64url alphabet without padding'),
        wrap: z.boolean().optional().describe('Wrap Base64 at 76 characters'),
        fullUrl: z.boolean().optional().describe('URL modes: keep : / ? # & = (encodeURI) instead of encoding a single component'),
        output: z.string().optional().describe('Write the result here; needed when decoded bytes are not text'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ mode, text, file, urlSafe = false, wrap = false, fullUrl = false, output, overwrite }) => {
      if ((text === undefined) === (file === undefined)) throw new Error('Pass exactly one of text or file');
      if (mode === 'encode') {
        const bytes = file ? await read(file) : new TextEncoder().encode(text);
        return deliver(formatBase64(bytesToBase64(bytes), { urlSafe, wrap }), output, overwrite);
      }
      const source = text ?? new TextDecoder().decode(await read(file));
      if (mode === 'url-encode') return deliver(encodeUrl(source, fullUrl), output, overwrite);
      if (mode === 'url-decode') return deliver(decodeUrl(source, fullUrl), output, overwrite);
      let bytes;
      try {
        bytes = base64ToBytes(source);
      } catch {
        throw new Error('That is not valid Base64');
      }
      if (output) return reply(`Wrote ${await write(output, bytes, { overwrite })}, ${kb(bytes)}`);
      try {
        return reply(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      } catch {
        throw new Error(`The decoded ${kb(bytes)} are not text: pass output to save them as a file`);
      }
    },
  );

  server.registerTool(
    'password_generate',
    {
      title: 'Generate passwords',
      description:
        'Generates passwords, passphrases (EFF long word list, 7,776 words) or PINs with a cryptographically secure random generator, without modulo bias, and reports their entropy and strength.',
      inputSchema: {
        kind: z.enum(['password', 'passphrase', 'pin']).optional().describe('Default password'),
        count: z.number().int().min(1).max(100).optional(),
        length: z.number().int().min(4).max(256).optional().describe('Password (default 20) or PIN (default 6) length'),
        upper: z.boolean().optional(),
        lower: z.boolean().optional(),
        digits: z.boolean().optional(),
        symbols: z.boolean().optional().describe('All four default to true'),
        noAmbiguous: z.boolean().optional().describe('Leave out I l 1 | O 0 o and quotes'),
        exclude: z.string().optional().describe('Characters never to use'),
        words: z.number().int().min(3).max(20).optional().describe('Passphrase words (default 6)'),
        separator: z.string().optional().describe('Passphrase separator (default "-")'),
        capitalize: z.boolean().optional(),
        number: z.boolean().optional().describe('Add a digit to one passphrase word'),
      },
    },
    async ({ kind = 'password', count = 1, length, upper = true, lower = true, digits = true, symbols = true, noAmbiguous = false, exclude, words = 6, separator = '-', capitalize = false, number = false }) => {
      let make;
      let bits;
      if (kind === 'password') {
        const o = { length: length ?? 20, upper, lower, digits, symbols, noAmbiguous, exclude };
        if (!passwordBits(o)) throw new Error('No characters left to choose from');
        make = () => password(o);
        bits = passwordBits(o);
      } else if (kind === 'pin') {
        make = () => pin(length ?? 6);
        bits = pinBits(length ?? 6);
      } else {
        const o = { words, separator, capitalize, number };
        make = () => passphrase(WORDS, o);
        bits = passphraseBits(WORDS, o);
      }
      const list = Array.from({ length: count }, make);
      return reply(`${list.join('\n')}\n\nEntropy: ${Math.round(bits)} bits each (${strength(bits)})`);
    },
  );

  server.registerTool(
    'uuid',
    {
      title: 'Generate or inspect UUIDs',
      description: 'Generates random UUIDs (v4) or time-ordered ones (v7, sortable by creation time), or inspects a UUID: its version, variant and, for v7, the time it was made.',
      inputSchema: {
        version: z.enum(['4', '7', 'nil']).optional().describe('Default 4'),
        count: z.number().int().min(1).max(1000).optional(),
        upper: z.boolean().optional(),
        hyphens: z.boolean().optional().describe('Default true'),
        braces: z.boolean().optional(),
        inspect: z.string().optional().describe('A UUID to read instead of generating'),
      },
    },
    async ({ version = '4', count = 1, upper = false, hyphens = true, braces = false, inspect }) => {
      if (inspect !== undefined) {
        const info = inspectUuid(inspect);
        if (!info) throw new Error('That is not a UUID');
        return reply(
          [`UUID: ${info.canonical}`, `Version: ${info.isNil ? 'nil' : info.version}`, `Variant: ${info.variant}`, ...(info.time ? [`Created: ${info.time.toISOString()}`] : [])].join('\n'),
        );
      }
      const make = version === '7' ? uuidV7 : version === 'nil' ? () => NIL : uuidV4;
      return reply(Array.from({ length: count }, () => formatUuid(make(), { upper, hyphens, braces })).join('\n'));
    },
  );

  server.registerTool(
    'markdown_to_html',
    {
      title: 'Markdown to HTML',
      description: 'Converts Markdown (GitHub flavour: tables, task lists, fenced code) to an HTML fragment, or to a complete styled HTML page titled after the first heading.',
      inputSchema: {
        ...textInput,
        page: z.boolean().optional().describe('A full HTML document with styles (default true)'),
        output: z.string().optional().describe('Default: <file>.html next to a Markdown file; otherwise returned'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ page = true, output, overwrite, ...input }) => {
      const markdown = await readText(input);
      const body = marked.parse(markdown, { gfm: true, async: false });
      const html = page ? htmlDocument(firstHeading(markdown), body) : body;
      return deliver(html, output ?? (input.file ? besides(input.file, '', '.html') : undefined), overwrite);
    },
  );

  server.registerTool(
    'regex_test',
    {
      title: 'Test a regular expression',
      description: 'Runs a JavaScript regular expression on a text: every match with its position and capture groups (numbered and named), and optionally the text with a replacement applied.',
      inputSchema: {
        pattern: z.string().describe('Without slashes, e.g. "(\\d{4})-(\\d{2})"'),
        flags: z.string().optional().describe('e.g. "gi" (default "g")'),
        ...textInput,
        replace: z.string().optional().describe('Replacement, with $1, $<name> and $&'),
        limit: z.number().int().min(1).max(10000).optional().describe('Matches listed (default 100)'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ pattern, flags = 'g', replace, limit = 100, ...input }) => {
      const text = await readText(input);
      let regex;
      try {
        regex = new RegExp(pattern, flags.includes('g') ? flags : `${flags}g`);
      } catch (error) {
        throw new Error(`Invalid regular expression: ${error.message}`, { cause: error });
      }
      const matches = [...text.matchAll(regex)];
      const lines = [`${matches.length} match(es)`];
      for (const m of matches.slice(0, limit)) {
        const groups = m.slice(1).map((g, i) => `$${i + 1}=${JSON.stringify(g ?? null)}`);
        const named = Object.entries(m.groups ?? {}).map(([k, v]) => `${k}=${JSON.stringify(v ?? null)}`);
        lines.push(`[${m.index}-${m.index + m[0].length}] ${JSON.stringify(m[0])}${groups.length ? `  ${[...groups, ...named].join(' ')}` : ''}`);
      }
      if (matches.length > limit) lines.push(`... ${matches.length - limit} more`);
      if (replace !== undefined) lines.push('', 'Replaced:', text.replace(new RegExp(regex.source, flags), replace));
      return reply(lines.join('\n'));
    },
  );

  server.registerTool(
    'regex_generate',
    {
      title: 'Write a regular expression',
      description:
        'Writes a JavaScript regular expression, without AI: from examples of what should (and optionally should not) match, worked out run by run and checked on every example; ' +
        'or from a description, picked from a library of common patterns (email, URL, IP, IBAN, Romanian CNP/CUI/plates/phones, dates, times, money, UUID...); ' +
        'or from a format such as "DD.MM.YYYY" or "AA 99 AAA" (9 a digit, A an upper-case letter, a lower-case, X letter or digit, DD/MM/YYYY/HH/mm date and time parts, \\ for a literal).',
      inputSchema: {
        examples: z.array(z.string()).optional().describe('Values that must match'),
        counterExamples: z.array(z.string()).optional().describe('Values that must not match'),
        whole: z.boolean().optional().describe('Match whole values with ^...$ (default true); false finds the pattern inside text'),
        description: z.string().optional().describe('What to match, in words (any language) or as a format like DD.MM.YYYY'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ examples, counterExamples = [], whole = true, description }) => {
      if (!examples?.length && !description) throw new Error('Pass examples or a description');
      const lines = [];
      if (examples?.length) {
        const candidates = fromExamples(examples.join('\n'), counterExamples.join('\n'), { whole });
        for (const c of candidates) {
          const misses = examples.filter((_, i) => !c.matched[i]);
          const leaks = counterExamples.filter((_, i) => c.leaked[i]);
          lines.push(
            `${c.recommended ? '* ' : '  '}${c.level.padEnd(8)} /${c.pattern}/${c.flags}` +
              (c.ok ? '' : `  (${[misses.length && `misses ${misses.map((v) => JSON.stringify(v)).join(', ')}`, leaks.length && `also matches ${leaks.map((v) => JSON.stringify(v)).join(', ')}`].filter(Boolean).join('; ')})`),
          );
        }
        lines.unshift('From the examples, strictest first (* recommended: keeps the kinds of characters; checked on every example):');
      }
      if (description) {
        if (lines.length) lines.push('');
        const before = lines.length;
        if (looksLikeMask(description)) lines.push(`Format ${description.trim()}: /^${fromMask(description.trim())}$/`);
        const names = Object.fromEntries(LIBRARY.map((entry) => [entry.id, entry.id.replace(/([A-Z])/g, ' $1')]));
        const found = searchLibrary(description, names).slice(0, 8);
        if (found.length && found.length < LIBRARY.length) for (const entry of found) lines.push(`${entry.id}: /${entry.pattern}/${entry.flags ?? ''}  e.g. ${JSON.stringify(entry.sample)}`);
        if (lines.length === before) lines.push('No pattern found for that description; try other words, or the format (e.g. AA-999).');
      }
      return reply(lines.join('\n'));
    },
  );

  server.registerTool(
    'text_summarize',
    {
      title: 'Summarize a text',
      description:
        'Extractive summary in any language: the sentences that best stand for the whole text (TextRank on TF-IDF), word for word and in their original order. No AI model, nothing invented.',
      inputSchema: {
        ...textInput,
        share: z.number().min(0.05).max(0.9).optional().describe('Share of the sentences to keep (default 0.25)'),
        output: z.string().optional().describe('Write the summary to this file instead of returning it'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ share = 0.25, output, overwrite, ...input }) => {
      const text = await readText(input);
      const language = detectLanguage(text) ?? 'en';
      const picked = summarize(text, { share, language });
      return deliver(picked.map((sentence) => `- ${sentence}`).join('\n'), output, overwrite);
    },
  );

  server.registerTool(
    'lorem_ipsum',
    {
      title: 'Lorem ipsum',
      description: 'Placeholder text: paragraphs, sentences or words, optionally starting with the classic "Lorem ipsum dolor sit amet" and wrapped in <p> tags.',
      inputSchema: {
        unit: z.enum(['paragraphs', 'sentences', 'words']).optional().describe('Default paragraphs'),
        count: z.number().int().min(1).max(500).optional().describe('Default 3'),
        classic: z.boolean().optional().describe('Default true'),
        html: z.boolean().optional(),
      },
    },
    async ({ unit = 'paragraphs', count = 3, classic = true, html = false }) => reply(lorem(unit, count, { classic, html })),
  );
}
