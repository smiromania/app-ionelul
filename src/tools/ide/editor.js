import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { cpp } from '@codemirror/lang-cpp';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { SQLite, sql } from '@codemirror/lang-sql';
import { bracketMatching, HighlightStyle, indentOnInput, StreamLanguage, syntaxHighlighting } from '@codemirror/language';
import { lua } from '@codemirror/legacy-modes/mode/lua';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { Compartment, EditorState, Transaction } from '@codemirror/state';
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view';
import { tags } from '@lezer/highlight';

const SYNTAX = {
  javascript: () => javascript(),
  typescript: () => javascript({ typescript: true }),
  python: () => python(),
  lua: () => StreamLanguage.define(lua),
  sql: () => sql({ dialect: SQLite }),
  c: () => cpp(),
  cpp: () => cpp(),
};

// The site's dark palette: lime and blue accents, muted comments.
const highlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.modifier, tags.controlKeyword], color: '#c792ea' },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], color: '#a5d86e' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: '#f5a97f' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: '#7d8a81', fontStyle: 'italic' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#5ccfff' },
  { tag: [tags.typeName, tags.className, tags.namespace], color: '#ffd479' },
  { tag: [tags.definition(tags.variableName), tags.propertyName], color: '#e9ede9' },
  { tag: [tags.processingInstruction, tags.meta], color: '#ff9cac' },
  { tag: tags.invalid, color: '#ff8a80' },
]);

const theme = EditorView.theme(
  {
    '&': { color: 'var(--text-color)', backgroundColor: 'var(--surface-sunken)', fontSize: '0.92rem' },
    '.cm-scroller': { fontFamily: 'var(--font-mono, ui-monospace, monospace)', lineHeight: '1.55' },
    '.cm-content': { caretColor: 'var(--lime-bright)' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--lime-bright)' },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: 'rgba(92, 207, 255, 0.22)' },
    '.cm-gutters': { backgroundColor: 'transparent', color: 'var(--text-faint)', border: 'none' },
    '.cm-activeLine': { backgroundColor: 'rgba(255, 255, 255, 0.035)' },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--text-muted)' },
    '.cm-matchingBracket': { backgroundColor: 'var(--lime-wash)', outline: '1px solid var(--lime-border)' },
    '.cm-selectionMatch': { backgroundColor: 'rgba(114, 197, 6, 0.14)' },
  },
  { dark: true },
);

/** A CodeMirror editor in `parent`; Ctrl/Cmd+Enter calls `onRun`. */
export function createEditor(parent, { doc, lang, label, onChange, onRun }) {
  const language = new Compartment();
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        history(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        syntaxHighlighting(highlight),
        theme,
        language.of(SYNTAX[lang]()),
        EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
        keymap.of([{ key: 'Mod-Enter', run: () => (onRun(), true) }, ...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, indentWithTab]),
        EditorView.updateListener.of((update) => update.docChanged && onChange(update.state.doc.toString())),
      ],
    }),
  });
  return {
    view,
    /** Swaps the program and its highlighting; undo doesn't step back into the previous program. */
    load(nextLang, nextDoc) {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: nextDoc },
        effects: language.reconfigure(SYNTAX[nextLang]()),
        annotations: Transaction.addToHistory.of(false),
      });
    },
    destroy: () => view.destroy(),
  };
}
