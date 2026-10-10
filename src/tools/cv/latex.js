/**
 * Turns the CV form into a LaTeX document. Only packages bundled in
 * public/latex/ may be used here (see scripts/build-latex-bundle.mjs).
 */

export const TEMPLATES = ['classic', 'modern'];
export const ACCENTS = ['1f4e79', '0f766e', '9f1239', '6d28d9', '374151'];

const SPECIAL = {
  '\\': '\\textbackslash{}',
  '{': '\\{',
  '}': '\\}',
  $: '\\$',
  '&': '\\&',
  '#': '\\#',
  '^': '\\textasciicircum{}',
  _: '\\_',
  '~': '\\textasciitilde{}',
  '%': '\\%',
  '<': '\\textless{}',
  '>': '\\textgreater{}',
};

/** User text as LaTeX: special characters escaped, blank lines collapsed. */
export function escapeTex(text) {
  return String(text ?? '')
    .replace(/[\\{}$&#^_~%<>]/g, (char) => SPECIAL[char])
    .replace(/\s*\n\s*/g, ' ')
    .trim();
}

/** A URL inside \href: hyperref takes it verbatim apart from these. */
const escapeUrl = (url) => url.replace(/[\\{}%#]/g, (char) => `\\${char}`);

const lines = (text) =>
  String(text ?? '')
    .split('\n')
    .map((line) => line.replace(/^\s*[-*•]\s*/, '').trim())
    .filter(Boolean);
const filled = (entry, keys) => keys.some((key) => String(entry[key] ?? '').trim());

function link(value, kind) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  if (kind === 'email') return `\\href{mailto:${escapeUrl(text)}}{${escapeTex(text)}}`;
  if (kind === 'phone') return `\\href{tel:${escapeUrl(text.replace(/[^\d+]/g, ''))}}{${escapeTex(text)}}`;
  if (kind === 'url') {
    const href = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`;
    return `\\href{${escapeUrl(href)}}{${escapeTex(text.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''))}}`;
  }
  return escapeTex(text);
}

function dates(entry, present) {
  const start = escapeTex(entry.start);
  const end = escapeTex(entry.end) || (start ? escapeTex(present) : '');
  return start && end ? `${start} -- ${end}` : start || end;
}

function bullets(text) {
  const items = lines(text);
  if (!items.length) return '';
  return `\\begin{itemize}\n${items.map((item) => `  \\item ${escapeTex(item)}`).join('\n')}\n\\end{itemize}\n`;
}

const entry = (title, when, subtitle, place, details) => `\\cventry{${title}}{${when}}{${subtitle}}{${place}}\n${bullets(details)}`;

// Libertine and Biolinum cover Latin, Cyrillic and Greek, so one font serves every UI language.
const FONTS = {
  classic: ['LinLibertine_R.otf', 'LinLibertine_RB.otf', 'LinLibertine_RI.otf', 'LinLibertine_RBI.otf'],
  modern: ['LinBiolinum_R.otf', 'LinBiolinum_RB.otf', 'LinBiolinum_RI.otf', 'LinBiolinum_RBO.otf'],
};

function preamble(cv) {
  const accent = ACCENTS.includes(cv.accent) ? cv.accent : ACCENTS[0];
  const modern = cv.template === 'modern';
  const [regular, bold, italic, boldItalic] = FONTS[modern ? 'modern' : 'classic'];
  return [
    '\\documentclass[10pt,a4paper]{article}',
    '\\usepackage{fontspec}',
    `\\setmainfont{${regular}}[BoldFont=${bold},ItalicFont=${italic},BoldItalicFont=${boldItalic}]`,
    '\\usepackage[top=1.5cm,bottom=1.5cm,left=1.7cm,right=1.7cm]{geometry}',
    '\\usepackage{xcolor}',
    '\\usepackage{enumitem}',
    '\\usepackage[hidelinks,pdfusetitle,bookmarks=false]{hyperref}',
    '',
    `\\definecolor{accent}{HTML}{${modern ? accent : '000000'}}`,
    '\\pagestyle{empty}',
    '\\setlength{\\parindent}{0pt}',
    '\\setlist[itemize]{leftmargin=1.2em,itemsep=1pt,topsep=2pt,parsep=0pt,label={\\color{accent}\\textbullet}}',
    '',
    modern
      ? '\\newcommand{\\cvsection}[1]{\\vspace{10pt}{\\color{accent}\\large\\bfseries #1}\\par\\vspace{2pt}{\\color{accent}\\rule{\\linewidth}{0.8pt}}\\par\\vspace{4pt}}'
      : '\\newcommand{\\cvsection}[1]{\\vspace{9pt}{\\large\\scshape #1}\\par\\vspace{-4pt}\\rule{\\linewidth}{0.4pt}\\par\\vspace{4pt}}',
    // Title, dates, organisation, place; empty parts leave no gap.
    '\\newcommand{\\cventry}[4]{\\vspace{3pt}\\textbf{#1}\\hfill{\\small #2}\\par',
    '  \\if\\relax\\detokenize{#3#4}\\relax\\else{\\itshape #3}\\hfill{\\small\\itshape #4}\\par\\fi}',
  ]
    .filter((line) => line !== null)
    .join('\n');
}

function header(cv) {
  const contacts = [
    link(cv.email, 'email'),
    link(cv.phone, 'phone'),
    link(cv.location),
    link(cv.website, 'url'),
    link(cv.linkedin, 'url'),
    link(cv.github, 'url'),
  ].filter(Boolean);
  const modern = cv.template === 'modern';
  const out = [modern ? '\\begin{flushleft}' : '\\begin{center}'];
  if (cv.name?.trim()) out.push(`  {\\color{accent}\\Huge\\${modern ? 'bfseries' : 'scshape'} ${escapeTex(cv.name)}}\\par\\vspace{4pt}`);
  if (cv.headline?.trim()) out.push(`  {\\large ${escapeTex(cv.headline)}}\\par\\vspace{4pt}`);
  if (contacts.length) out.push(`  {\\small ${contacts.join(' \\enspace$\\cdot$\\enspace ')}}`);
  out.push(modern ? '\\end{flushleft}' : '\\end{center}');
  return out.join('\n');
}

/** The full .tex source for a CV. `labels` holds the section titles in the CV's language. */
export function cvToLatex(cv, labels) {
  const body = [];
  if (cv.summary?.trim()) body.push(`\\cvsection{${escapeTex(labels.summary)}}\n${escapeTex(cv.summary)}\n`);

  const experience = (cv.experience ?? []).filter((item) => filled(item, ['role', 'org', 'details']));
  if (experience.length) {
    body.push(
      `\\cvsection{${escapeTex(labels.experience)}}\n` +
        experience.map((item) => entry(escapeTex(item.role), dates(item, labels.present), escapeTex(item.org), escapeTex(item.location), item.details)).join('\n'),
    );
  }

  const education = (cv.education ?? []).filter((item) => filled(item, ['degree', 'school', 'details']));
  if (education.length) {
    body.push(
      `\\cvsection{${escapeTex(labels.education)}}\n` +
        education.map((item) => entry(escapeTex(item.degree), dates(item, labels.present), escapeTex(item.school), escapeTex(item.location), item.details)).join('\n'),
    );
  }

  const skills = (cv.skills ?? []).filter((item) => filled(item, ['label', 'items']));
  if (skills.length) {
    const rows = skills.map((item) => (item.label?.trim() ? `\\textbf{${escapeTex(item.label)}:} ${escapeTex(item.items)}` : escapeTex(item.items)));
    body.push(`\\cvsection{${escapeTex(labels.skills)}}\n${rows.join('\\\\\n')}\n`);
  }

  const languages = (cv.languages ?? []).filter((item) => filled(item, ['language']));
  if (languages.length) {
    const rows = languages.map((item) => (item.level?.trim() ? `${escapeTex(item.language)} (${escapeTex(item.level)})` : escapeTex(item.language)));
    body.push(`\\cvsection{${escapeTex(labels.languages)}}\n${rows.join(', ')}\n`);
  }

  const title = escapeTex(cv.name) || 'CV';
  return `${preamble(cv)}\n\n\\title{${title}}\n\\author{${title}}\n\n\\begin{document}\n\n${header(cv)}\n\n${body.join('\n')}\n\\end{document}\n`;
}
