import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { FR } from './fr';
import { FR_GAMES } from './fr-games';

/** The French list against the code (2026-12-22): every sentence the app marks has its French, and every line of the list is still used. */
const HERE = import.meta.dirname;
const SRC = [join(HERE, '..'), join(HERE, '../../../../packages/shared/src')];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.|\.d\.ts$|^i18n\.ts$|^fr-shared\.ts$/.test(entry.name) ? [path] : [];
  });
}

const used = new Map<string, string>();
for (const file of SRC.flatMap(files)) {
  const text = readFileSync(file, 'utf8');
  if (!/i18n'/.test(text)) continue;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (node: ts.Node): void => {
    if (ts.isTaggedTemplateExpression(node) && /^(t|tr)$/.test(node.tag.getText())) {
      const { template } = node;
      used.set(ts.isTemplateExpression(template) ? template.head.text + template.templateSpans.map((span, i) => `{${i}}${span.literal.text}`).join('') : template.text, file);
    } else if (ts.isCallExpression(node) && /^(t|tr|tn|mark)$/.test(node.expression.getText())) {
      for (const arg of node.arguments) if (ts.isStringLiteral(arg)) used.set(arg.text, file);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}

const slots = (text: string): string => [...text.matchAll(/\{(?:\d+|n)\}/g)].map((m) => m[0]).sort().join(' ');

describe('the app in French', () => {
  it('has the French of every sentence the app marks', () => {
    expect(used.size).toBeGreaterThan(900);
    // A sentence only English needs ("Your", a possessive) is written without `t`.
    expect([...used].filter(([key]) => !(key in FR)).map(([key, file]) => `${key} (${file})`)).toEqual([]);
  });

  it('leaves no English sentence written straight into a screen', () => {
    // Dev pages, sample data and tests are English on purpose; so are these: settings of the old makers (not drawn), an English
    // possessive, a note only the review reads, and problems no player is shown (the log's words for a game that failed).
    const ENGLISH = /^(Swipe And Play|Open my games in Studio|A game made with Lite|Studio tier:|Every creator gets the whole of Studio|A player’s|Preview song:|The session is still a guest’s|Not signed in|Not available|The game (did not say|could not load$|cannot be framed))/;
    const skipped = /[\\/](events|test|testing|abtest|i18n)[\\/]|HostDemo\.tsx$|homeSource\.ts$|comments\.ts$|reactions\.ts$/;
    const found: string[] = [];
    for (const file of files(join(HERE, '..')).filter((path) => !skipped.test(path))) {
      const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const visit = (node: ts.Node): void => {
        if (ts.isImportDeclaration(node) || ts.isLiteralTypeNode(node) || ts.isThrowStatement(node)) return;
        if (ts.isNewExpression(node) && /Error$/.test(node.expression.getText())) return;
        if (ts.isTaggedTemplateExpression(node)) return;
        if (ts.isCallExpression(node) && /^(t|tr|tn|told|mark|console\..*)$/.test(node.expression.getText())) return;
        // Sample submissions (`seed…`) stay as makers wrote them.
        if (ts.isFunctionDeclaration(node) && /^seed|demo|sample/i.test(node.name?.text ?? '')) return;
        const text = ts.isJsxText(node) ? node.text.trim() : ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ? node.text : ts.isTemplateExpression(node) ? node.head.text : '';
        if (/^[A-Z][A-Za-z’']*[ ,:]+.*[a-z]/.test(text) && !ENGLISH.test(text)) found.push(`${text} (${file})`);
        ts.forEachChild(node, visit);
      };
      visit(source);
    }
    expect(found).toEqual([]);
  });

  it('keeps no line the code no longer says', () => {
    expect(Object.keys(FR).filter((key) => !used.has(key) && !(key in FR_GAMES))).toEqual([]);
  });

  it('keeps every value of a sentence', () => {
    // "1 comment" has its number written in English; French counts 0 with it, so the number is a value there.
    const wrong = Object.entries(FR).filter(([key, text]) => slots(key) !== slots(text) && !(/\b1\b/.test(key) || /^(Played once)$/.test(key)));
    expect(wrong).toEqual([]);
  });

  it('has the line of every house game', () => {
    const { games } = JSON.parse(readFileSync(join(HERE, '../../public/catalog/index.json'), 'utf8')) as { games: Array<{ description?: string }> };
    const lines = games.flatMap((game) => (game.description ? [game.description] : []));
    expect(lines.filter((line) => !(line in FR_GAMES))).toEqual([]);
    expect(Object.keys(FR_GAMES).filter((line) => !lines.includes(line))).toEqual([]);
  });

  it('is written with ordinary spaces and typographic apostrophes', () => {
    expect(Object.values(FR).filter((text) => /['\u00a0\u202f]/.test(text))).toEqual([]);
    // Every ? ! : ; has its space before it (a time, an address and a smiley do not).
    expect(Object.values(FR).filter((text) => /[^\s?!][?!;]|[a-zà-ÿ}]:/.test(text.replace(/SAP\.ready\([^)]*\)/g, '')))).toEqual([]);
  });
});
