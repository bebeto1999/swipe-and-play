/**
 * Snippets for the phone toolbar and the API sheet, built from the engine API document so the
 * sheet never drifts from what the runtime offers.
 */
import { t } from '@sap/shared/i18n';
import { API_DOC } from '@/ai/api-doc';

export interface SnippetRow {
  /** The documentation line, as written. */
  text: string;
  /** Expressions on that line a tap inserts at the cursor. */
  inserts: string[];
}

export interface SnippetGroup { title: string; rows: SnippetRow[]; }

/** Keys under the editor. `$0` marks where the cursor lands. */
export const QUICK_KEYS: Array<{ label: string; insert: string }> = [
  { label: '(', insert: '(' }, { label: ')', insert: ')' },
  { label: '{', insert: '{' }, { label: '}', insert: '}' },
  { label: '[', insert: '[' }, { label: ']', insert: ']' },
  { label: ';', insert: ';' }, { label: '=', insert: ' = ' }, { label: '.', insert: '.' }, { label: ',', insert: ', ' },
  { label: '"', insert: '"' }, { label: "'", insert: "'" }, { label: '=>', insert: ' => ' },
  { label: 'this.', insert: 'this.' }, { label: 'me.', insert: 'me.' }, { label: 'game.', insert: 'game.' },
];

const SUBJECTS = /^(me|game|ball|court)\./;

/** Splits a line at top-level separators (outside brackets and quotes). */
function splitTopLevel(line: string, separators: string[]): string[] {
  const out: string[] = [];
  let depth = 0, quote: string | null = null, start = 0;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) { if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth = Math.max(0, depth - 1);
    else if (depth === 0) {
      for (const sep of separators) {
        if (line.startsWith(sep, i)) { out.push(line.slice(start, i)); start = i + sep.length; i += sep.length - 1; break; }
      }
    }
  }
  out.push(line.slice(start));
  return out.map((s) => s.trim()).filter(Boolean);
}

/** Cuts trailing annotations such as "(degrees, assignable)", "-> [x,y,z]" or "{x,y,z}" that follow a space at top level. */
function expressionOf(fragment: string): string {
  let depth = 0, quote: string | null = null;
  for (let i = 0; i < fragment.length; i++) {
    const ch = fragment[i];
    if (quote) { if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;
    else if (depth === 0 && ch === ' ') return fragment.slice(0, i);
  }
  return fragment;
}

function rowFor(line: string): SnippetRow | null {
  const body = line.replace(/^[A-Z][\w ]*:\s+/, '');
  if (!SUBJECTS.test(body)) return null;
  const code = body.split('//')[0].split(/\s{3,}/)[0];
  const inserts: string[] = [];
  for (const frag of splitTopLevel(code, [', ', ' or ', ' and '])) {
    // "me.x me.y me.z" is three expressions; "me.yaw (degrees, assignable)" is one with a note.
    const pieces = frag.split(' ');
    const exprs = pieces.length > 1 && pieces.every((x) => SUBJECTS.test(x)) ? pieces : [expressionOf(frag)];
    for (const e of exprs) {
      const expr = e.replace(/[,;]$/, '');
      if (SUBJECTS.test(expr) && !inserts.includes(expr)) inserts.push(expr);
    }
  }
  if (inserts.length === 0) return null;
  return { text: line.trim(), inserts };
}

let cached: SnippetGroup[] | null = null;

/** Groups of rows: one row per API_DOC line that starts with me. / game. (plus the built-in method lines), and the event handlers. */
export function apiSnippets(): SnippetGroup[] {
  if (cached) return cached;
  const groups: SnippetGroup[] = [];
  const events: SnippetRow[] = [];
  let group: SnippetGroup | null = null;
  let inBehaviour = false;
  for (const raw of API_DOC.split('\n')) {
    if (raw.startsWith('behaviour(')) { inBehaviour = true; continue; }
    if (inBehaviour) {
      if (raw.startsWith('});')) { inBehaviour = false; continue; }
      const m = raw.match(/^\s+(\w+)\((me, game[^)]*)\)\s*\{\},?\s*(?:\/\/\s*(.*))?$/);
      if (m) events.push({ text: `${m[1]}(${m[2]})${m[3] ? `  // ${m[3]}` : ''}`, inserts: [`${m[1]}(${m[2]}) {\n  $0\n},`] });
      continue;
    }
    if (raw.startsWith('## ')) { group = { title: raw.slice(3).trim(), rows: [] }; groups.push(group); continue; }
    if (!group) continue;
    const row = rowFor(raw);
    if (row) group.rows.push(row);
  }
  const out = groups.filter((g) => g.rows.length > 0);
  if (events.length > 0) out.push({ title: t('events (inside on: { })'), rows: events });
  cached = out;
  return out;
}
