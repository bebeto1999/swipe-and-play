import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PADDING_BYTES, readTooBigZip, TOO_BIG_ZIP, tooBigZip, writeTooBigZip } from './fixtures';
import { readZip } from './zip';

describe('the too-big fixture', () => {
  it('is the committed zip, byte for byte (SAP_WRITE_FIXTURES=1 rewrites it)', () => {
    if (process.env.SAP_WRITE_FIXTURES === '1' || !existsSync(TOO_BIG_ZIP)) writeTooBigZip();
    const committed = readTooBigZip();
    expect(Buffer.from(committed).equals(Buffer.from(tooBigZip()))).toBe(true);
    expect(committed.length).toBeLessThan(64 * 1024);
    const files = readZip(committed);
    expect(files.map((f) => f.name)).toEqual(['too-big/index.html', 'too-big/style.css', 'too-big/game.js', 'too-big/padding.js']);
    expect(files.find((f) => f.name.endsWith('padding.js'))?.data.length).toBe(PADDING_BYTES);
  });
});
