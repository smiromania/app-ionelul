/**
 * Turns the CV form into a LaTeX document. Only packages bundled in
 * public/latex/ may be used here (see scripts/build-latex-bundle.mjs).
 */

export const TEMPLATES = ['classic', 'modern', 'academic'];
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

/** One line reads as a paragraph, several as bullets. */
function description(text) {
  const items = lines(text);
  return items.length > 1 ? bullets(text) : items.length ? `${escapeTex(items[0])}\\par\n` : '';
}

// Libertine and Biolinum cover Latin, Cyrillic and Greek, so one font serves every UI language.
const FONTS = {
  classic: ['LinLibertine_R.otf', 'LinLibertine_RB.otf', 'LinLibertine_RI.otf', 'LinLibertine_RBI.otf'],
  modern: ['LinBiolinum_R.otf', 'LinBiolinum_RB.otf', 'LinBiolinum_RI.otf', 'LinBiolinum_RBO.otf'],
  // Computer Modern's look; Latin Modern keeps its small caps in a separate font.
  academic: ['lmroman10-regular.otf', 'lmroman10-bold.otf', 'lmroman10-italic.otf', 'lmroman10-bolditalic.otf', 'lmromancaps10-regular.otf'],
};

function preamble(cv) {
  const accent = ACCENTS.includes(cv.accent) ? cv.accent : ACCENTS[0];
  const modern = cv.template === 'modern';
  const academic = cv.template === 'academic';
  const [regular, bold, italic, boldItalic, smallCaps] = FONTS[cv.template] ?? FONTS.classic;
  return [
    '\\documentclass[10pt,a4paper]{article}',
    '\\usepackage{fontspec}',
    `\\setmainfont{${regular}}[BoldFont=${bold},ItalicFont=${italic},BoldItalicFont=${boldItalic}${smallCaps ? `,SmallCapsFont=${smallCaps}` : ''}]`,
    academic ? '\\usepackage[top=1.4cm,bottom=1.4cm,left=2.4cm,right=2.4cm]{geometry}' : '\\usepackage[top=1.5cm,bottom=1.5cm,left=1.7cm,right=1.7cm]{geometry}',
    '\\usepackage{xcolor}',
    '\\usepackage{enumitem}',
    academic ? '\\usepackage{tabularx}' : null,
    '\\usepackage[hidelinks,pdfusetitle,bookmarks=false]{hyperref}',
    '',
    `\\definecolor{accent}{HTML}{${modern ? accent : '000000'}}`,
    '\\pagestyle{empty}',
    '\\setlength{\\parindent}{0pt}',
    academic
      ? '\\setlist[itemize]{leftmargin=2.2em,itemsep=3pt,topsep=4pt,parsep=0pt,label=\\textbullet}'
      : '\\setlist[itemize]{leftmargin=1.2em,itemsep=1pt,topsep=2pt,parsep=0pt,label={\\color{accent}\\textbullet}}',
    '',
    modern
      ? '\\newcommand{\\cvsection}[1]{\\vspace{10pt}{\\color{accent}\\large\\bfseries #1}\\par\\vspace{2pt}{\\color{accent}\\rule{\\linewidth}{0.8pt}}\\par\\vspace{4pt}}'
      : academic
        ? '\\newcommand{\\cvsection}[1]{\\vspace{12pt}{\\scshape #1}\\par\\vspace{-5pt}\\rule{\\linewidth}{0.4pt}\\par\\vspace{1pt}}'
        : '\\newcommand{\\cvsection}[1]{\\vspace{9pt}{\\large\\scshape #1}\\par\\vspace{-4pt}\\rule{\\linewidth}{0.4pt}\\par\\vspace{4pt}}',
    academic
      ? // Right-aligned and unbroken; it drops to the next line when the text before it is long (TeXbook, ch. 14).
        '\\newcommand{\\cvright}[1]{\\unskip\\nobreak\\hfil\\penalty50\\hskip1em\\hbox{}\\nobreak\\hfill\\mbox{#1}}\n' +
        '\\newcommand{\\cvhead}[2]{\\vspace{5pt}\\textbf{#1}\\cvright{#2}\\par}\n' +
        '\\newcommand{\\cvsub}[2]{#1\\cvright{#2}\\par}'
      : // Title, dates, organisation, place; empty parts leave no gap.
        '\\newcommand{\\cventry}[4]{\\vspace{3pt}\\textbf{#1}\\hfill{\\small #2}\\par\n' +
        '  \\if\\relax\\detokenize{#3#4}\\relax\\else{\\itshape #3}\\hfill{\\small\\itshape #4}\\par\\fi}',
  ]
    .filter((line) => line !== null)
    .join('\n');
}

const dot = ' \\enspace$\\cdot$\\enspace ';

function header(cv) {
  const personal = [link(cv.location), link(cv.email, 'email'), link(cv.phone, 'phone')].filter(Boolean);
  const web = [link(cv.website, 'url'), link(cv.linkedin, 'url'), link(cv.github, 'url')].filter(Boolean);
  const modern = cv.template === 'modern';
  const academic = cv.template === 'academic';
  const out = [modern ? '\\begin{flushleft}' : '\\begin{center}'];
  if (cv.name?.trim()) out.push(`  {\\color{accent}\\Huge\\${modern ? 'bfseries' : 'scshape'} ${escapeTex(cv.name)}}\\par\\vspace{${academic ? 2 : 4}pt}`);
  if (cv.headline?.trim()) out.push(`  {\\large ${escapeTex(cv.headline)}}\\par\\vspace{4pt}`);
  if (academic) {
    // Where to reach you, then where to read about you: one line each.
    const rows = [personal, web].filter((row) => row.length).map((row) => row.join(' $\\cdot$ '));
    if (rows.length) out.push(`  ${rows.join('\\\\\n  ')}`);
  } else {
    const contacts = [link(cv.email, 'email'), link(cv.phone, 'phone'), link(cv.location), ...web].filter(Boolean);
    if (contacts.length) out.push(`  {\\small ${contacts.join(dot)}}`);
  }
  out.push(modern ? '\\end{flushleft}' : '\\end{center}');
  return out.join('\n');
}

const list = (cv, key, keys) => (cv[key] ?? []).filter((item) => filled(item, keys));

/** The entries of each section, in the classic and modern layout. */
const SECTIONS = {
  experience: (items, labels) =>
    items.map((item) => entry(escapeTex(item.role), dates(item, labels.present), escapeTex(item.org), escapeTex(item.location), item.details)).join('\n'),
  education: (items, labels) =>
    items.map((item) => entry(escapeTex(item.degree), dates(item, labels.present), escapeTex(item.school), escapeTex(item.location), item.details)).join('\n'),
  projects: (items) =>
    items
      .map((item) => `\\cventry{${escapeTex(item.project)}}{${link(item.link, 'url') ?? ''}}{${escapeTex(item.tech)}}{}\n${description(item.details)}`)
      .join('\n'),
  awards: (items) =>
    items.map((item) => `\\cventry{${escapeTex(item.award)}}{${escapeTex(item.date)}}{${escapeTex(item.issuer)}}{}\n${description(item.details)}`).join('\n'),
};

/** The same sections in the academic layout, after a pdfLaTeX CV with Computer Modern. */
const ACADEMIC = {
  experience: (items, labels) =>
    items
      .map(
        (item) =>
          `\\cvhead{${escapeTex(item.org)}}{${escapeTex(item.location)}}\n\\cvsub{\\textit{${escapeTex(item.role)}}}{${dates(item, labels.present)}}\n${bullets(item.details)}`,
      )
      .join(''),
  // Degrees from the same school share its heading.
  education: (items, labels) => {
    let previous = null;
    return items
      .map((item) => {
        const school = `${item.school ?? ''}\n${item.location ?? ''}`.trim();
        const head = school && school === previous ? '' : `\\cvhead{${escapeTex(item.school)}}{${escapeTex(item.location)}}\n`;
        previous = school;
        return `${head}\\cvsub{${escapeTex(item.degree)}}{${dates(item, labels.present)}}\n${bullets(item.details)}`;
      })
      .join('');
  },
  projects: (items) =>
    items
      .map((item) => {
        const tech = item.tech?.trim() ? ` {\\itshape ${escapeTex(item.tech)}}` : '';
        return `\\vspace{5pt}\\textbf{${escapeTex(item.project)}}${tech}\\cvright{${link(item.link, 'url') ?? ''}}\\par\n${lines(item.details).map(escapeTex).join(' ')}\\par\n`;
      })
      .join(''),
  awards: (items) =>
    items
      .map((item) => {
        const text = lines(item.details).map(escapeTex).join(' ');
        // The date closes the description, at the right of its last line.
        const date = escapeTex(item.date);
        const tail = text || date ? `${text}\\cvright{${date}}\\par\n` : '';
        return `\\vspace{5pt}\\textbf{${escapeTex(item.award)}}\\cvright{${escapeTex(item.issuer)}}\\par\n${tail}`;
      })
      .join(''),
};

const skillRow = (item) => (item.label?.trim() ? `\\textbf{${escapeTex(item.label)}:} ${escapeTex(item.items)}` : escapeTex(item.items));
const languageList = (items) => items.map((item) => (item.level?.trim() ? `${escapeTex(item.language)} (${escapeTex(item.level)})` : escapeTex(item.language))).join(', ');

/** The full .tex source for a CV. `labels` holds the section titles in the CV's language. */
export function cvToLatex(cv, labels) {
  const academic = cv.template === 'academic';
  const layout = academic ? ACADEMIC : SECTIONS;
  const section = (key, items) => (items.length ? `\\cvsection{${escapeTex(labels[key])}}\n${layout[key](items, labels)}` : null);

  const experience = list(cv, 'experience', ['role', 'org', 'details']);
  const education = list(cv, 'education', ['degree', 'school', 'details']);
  const skills = list(cv, 'skills', ['label', 'items']);
  const languages = list(cv, 'languages', ['language']);
  const projects = list(cv, 'projects', ['project', 'tech', 'link', 'details']);
  const awards = list(cv, 'awards', ['award', 'issuer', 'details']);

  const summary = cv.summary?.trim() ? `\\cvsection{${escapeTex(labels.summary)}}\n${escapeTex(cv.summary)}\n` : null;
  let skillsBlock = null;
  let languagesBlock = languages.length ? `\\cvsection{${escapeTex(labels.languages)}}\n${languageList(languages)}\n` : null;
  if (academic && skills.length) {
    // A two-column table, with the languages as its last row.
    const rows = skills.map((item) => `${item.label?.trim() ? `${escapeTex(item.label)}:` : ''} & ${escapeTex(item.items)} \\\\`);
    if (languages.length) rows.push(`${escapeTex(labels.languages)}: & ${languageList(languages)} \\\\`);
    languagesBlock = null;
    skillsBlock = `\\cvsection{${escapeTex(labels.skills)}}\n\\begin{tabularx}{\\linewidth}{@{}lX@{}}\n${rows.join('\n')}\n\\end{tabularx}\n`;
  } else if (skills.length) {
    skillsBlock = `\\cvsection{${escapeTex(labels.skills)}}\n${skills.map(skillRow).join('\\\\\n')}\n`;
  }

  const body = academic
    ? [summary, section('education', education), section('experience', experience), skillsBlock, languagesBlock, section('projects', projects), section('awards', awards)]
    : [summary, section('experience', experience), section('education', education), skillsBlock, languagesBlock, section('projects', projects), section('awards', awards)];

  const title = escapeTex(cv.name) || 'CV';
  return `${preamble(cv)}\n\n\\title{${title}}\n\\author{${title}}\n\n\\begin{document}\n\n${header(cv)}\n\n${body.filter(Boolean).join('\n')}\n\\end{document}\n`;
}
