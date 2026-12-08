/**
 * CodeMirror 6 setup for the Code screen: dark like the artboard's script box, 13 px mono,
 * 2-space indentation, line wrapping, and a small imperative handle the phone toolbar drives.
 */
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentMore, indentWithTab, redo, undo } from '@codemirror/commands';
import { bracketMatching, defaultHighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { javascript } from '@codemirror/lang-javascript';
import { oneDark } from '@codemirror/theme-one-dark';
import { glsl } from './glsl';

export type EditorLang = 'js' | 'ts' | 'glsl';

export interface CodeEditor {
  view: EditorView;
  getText(): string;
  setText(text: string): void;
  /** Inserts at the cursor (replacing a selection). A `$0` in the text marks where the cursor goes. */
  insert(text: string): void;
  undo(): void;
  redo(): void;
  indent(): void;
  focus(): void;
  setLang(lang: EditorLang): void;
  /** A fresh state for another document (shader tabs keep one state each). */
  createState(doc: string, lang: EditorLang): EditorState;
  /** Shows another state and returns the one that was showing. */
  swapState(state: EditorState): EditorState;
  isEmpty(): boolean;
  destroy(): void;
}

const theme = EditorView.theme({
  '&.cm-editor': { backgroundColor: '#120D19', color: '#E4DCF0', fontSize: '13px', height: '100%', flex: '1 1 auto', minHeight: '0' },
  '&.cm-editor.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace", lineHeight: '1.55', overflow: 'auto' },
  '.cm-content': { padding: '10px 0 120px', caretColor: '#FF6A4D' },
  '.cm-line': { padding: '0 10px 0 6px' },
  '&.cm-editor .cm-gutters': { backgroundColor: '#120D19', color: '#6F6582', border: 'none', borderRight: '1px solid rgba(255,255,255,0.07)' },
  '&.cm-editor .cm-activeLineGutter': { backgroundColor: '#1D1626' },
  '&.cm-editor .cm-activeLine': { backgroundColor: 'rgba(255,255,255,0.03)' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: '#FF6A4D', borderLeftWidth: '2px' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'rgba(255,106,77,0.24) !important' },
  '.cm-matchingBracket': { backgroundColor: 'rgba(126,224,255,0.18)', outline: '1px solid rgba(126,224,255,0.5)' },
}, { dark: true });

function languageFor(lang: EditorLang): Extension {
  if (lang === 'glsl') return glsl;
  return javascript({ typescript: lang === 'ts' });
}

export function createEditor(parent: HTMLElement, opts: { doc: string; lang: EditorLang; onChange?: (text: string) => void }): CodeEditor {
  const language = new Compartment();
  let current: EditorLang = opts.lang;

  const extensions = (lang: EditorLang): Extension[] => [
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightActiveLine(),
    drawSelection(),
    history(),
    bracketMatching(),
    closeBrackets(),
    indentOnInput(),
    indentUnit.of('  '),
    EditorState.tabSize.of(2),
    EditorView.lineWrapping,
    oneDark,
    syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
    theme,
    language.of(languageFor(lang)),
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
    EditorView.updateListener.of((u) => { if (u.docChanged) opts.onChange?.(u.state.doc.toString()); }),
    EditorView.contentAttributes.of({ autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false' }),
  ];

  const createState = (doc: string, lang: EditorLang) => EditorState.create({ doc, extensions: extensions(lang) });
  const view = new EditorView({ state: createState(opts.doc, opts.lang), parent });

  const editor: CodeEditor = {
    view,
    getText: () => view.state.doc.toString(),
    setText(text) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
    },
    insert(text) {
      const cursorAt = text.indexOf('$0');
      const clean = cursorAt >= 0 ? text.replace('$0', '') : text;
      const { from } = view.state.selection.main;
      const tr = view.state.replaceSelection(clean);
      view.dispatch(tr);
      if (cursorAt >= 0) view.dispatch({ selection: { anchor: from + cursorAt } });
      view.focus();
    },
    undo() { undo(view); view.focus(); },
    redo() { redo(view); view.focus(); },
    indent() { indentMore(view); view.focus(); },
    focus() { view.focus(); },
    setLang(lang) {
      if (lang === current) return;
      current = lang;
      view.dispatch({ effects: language.reconfigure(languageFor(lang)) });
    },
    createState,
    swapState(state) {
      const prev = view.state;
      view.setState(state);
      return prev;
    },
    isEmpty: () => view.state.doc.toString().trim().length === 0,
    destroy() { view.destroy(); },
  };
  return editor;
}
