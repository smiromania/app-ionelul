import { z } from 'zod';
import labels from 'cv-labels';
import { ACCENTS, TEMPLATES, cvToLatex } from '../../../src/tools/cv/latex.js';
import { compileLatex } from '../latex.js';
import { besides, kb, read, resolve, write } from '../io.js';

const text = z.string().optional();
const details = z.union([z.string(), z.array(z.string())]).optional().describe('One bullet per line, or a list');
const joined = (value) => (Array.isArray(value) ? value.join('\n') : value ?? '');

const cvSchema = z.object({
  name: text,
  headline: text.describe('e.g. "Senior QA Engineer"'),
  email: text,
  phone: text,
  location: text.describe('City, country'),
  website: text,
  linkedin: text,
  github: text,
  summary: text,
  experience: z.array(z.object({ role: text, org: text.describe('Company'), location: text, start: text, end: text.describe('Empty means "present"'), details })).optional(),
  education: z.array(z.object({ degree: text, school: text, location: text, start: text, end: text, details })).optional(),
  skills: z.array(z.object({ label: text.describe('Category, e.g. "Testing"'), items: text.describe('e.g. "Playwright, Cypress"') })).optional(),
  languages: z.array(z.object({ language: text, level: text })).optional(),
  projects: z.array(z.object({ project: text.describe('Project name'), tech: text.describe('e.g. "React, Docker"'), link: text, details })).optional(),
  awards: z.array(z.object({ award: text.describe('Award or certificate'), issuer: text, date: text, details })).optional(),
});

export function register(server) {
  server.registerTool(
    'cv_to_pdf',
    {
      title: 'CV to PDF with LaTeX',
      description:
        'Typesets a CV with XeLaTeX (TeX Live 2026) on this machine and writes the PDF. Give structured `cv` data for the Classic, Modern or Academic template (Academic: Latin Modern with small caps, a skills table, education grouped by school), or your own LaTeX in `tex`/`texFile`. Projects and awards take one line as a paragraph, several as bullets. ' +
        'Only bundled packages are available (fontspec, geometry, xcolor, enumitem, titlesec, hyperref, tabularx, multicol, paracol, fontawesome5 and their dependencies); fonts: Linux Libertine, Biolinum, Latin Modern. ' +
        'The first call downloads the engine (~21 MB) from app.ionelul.com and caches it; the CV is never sent anywhere.',
      inputSchema: {
        cv: cvSchema.optional(),
        template: z.enum(TEMPLATES).optional().describe('For `cv` (default classic)'),
        accent: z.enum(ACCENTS).optional().describe('Modern template colour, hex without #'),
        lang: z.enum(Object.keys(labels)).optional().describe('Language of the section titles (default en)'),
        tex: z.string().optional().describe('LaTeX source instead of `cv`'),
        texFile: z.string().optional().describe('Path to a .tex file instead of `cv`'),
        output: z.string().optional().describe('PDF path. Default: <texFile>.pdf, or cv.pdf in the current folder'),
        saveTex: z.boolean().optional().describe('Also write the .tex next to the PDF (default false)'),
        overwrite: z.boolean().optional(),
      },
    },
    async ({ cv, template = 'classic', accent, lang = 'en', tex, texFile, output, saveTex = false, overwrite }) => {
      if ([cv, tex, texFile].filter((v) => v !== undefined).length !== 1) throw new Error('Pass exactly one of cv, tex or texFile');
      let source = tex;
      if (texFile) source = new TextDecoder().decode(await read(texFile));
      if (cv) {
        const entries = (list) => (cv[list] ?? []).map((item) => ({ ...item, details: joined(item.details) }));
        const lists = Object.fromEntries(['experience', 'education', 'projects', 'awards'].map((list) => [list, entries(list)]));
        source = cvToLatex({ ...cv, template, accent, ...lists }, labels[lang]);
      }

      const { ok, pdf, errors } = await compileLatex(source);
      if (!ok) throw new Error(`LaTeX stopped with an error:\n${errors.slice(0, 5).join('\n') || 'unknown error'}`);
      const target = await write(output ?? (texFile ? besides(texFile, '', '.pdf') : resolve('cv.pdf')), pdf, { overwrite });
      const texTarget = saveTex ? await write(besides(target, '', '.tex'), new TextEncoder().encode(source), { overwrite }) : null;
      return { content: [{ type: 'text', text: `Wrote ${target}, ${kb(pdf)}${texTarget ? `\nWrote ${texTarget}` : ''}` }] };
    },
  );
}
