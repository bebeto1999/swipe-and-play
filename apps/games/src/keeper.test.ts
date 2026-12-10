import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { KEEPER_URL, keeperEtag, keeperTag, withKeeper } from './keeper';

// Part 6 ("Share my run"): the rolling recorder the game origin adds to the feed's game pages.
describe('the keeper on the game origin’s pages', () => {
  it('names a hosted keeper whose bytes match its name', async () => {
    expect(KEEPER_URL).toMatch(/^\/assets\/sap-keep-[0-9a-f]{8}\.js$/);
    const { createHash } = await import('node:crypto');
    const bytes = readFileSync(path.resolve(__dirname, '..', 'public', KEEPER_URL.slice(1)));
    expect(createHash('sha256').update(bytes).digest('hex').slice(0, 8)).toBe(/sap-keep-([0-9a-f]{8})/.exec(KEEPER_URL)![1]);
  });

  it('adds one classic script from this origin before the last </body>, once', () => {
    const page = '<!doctype html>\n<html><body>\n<script src="sap-sdk.js"></script>\n<script src="game.js"></script>\n</body>\n</html>\n';
    const once = withKeeper(page);
    expect(once).toBe(page.replace('</body>', `${keeperTag()}\n</body>`));
    expect(withKeeper(once)).toBe(once);
    expect(withKeeper('<BODY>x</BODY>', '/assets/sap-keep-0123abcd.js')).toBe('<BODY>x<script src="/assets/sap-keep-0123abcd.js"></script>\n</BODY>');
    expect(withKeeper('no body', '/assets/sap-keep-0123abcd.js')).toBe('no body\n<script src="/assets/sap-keep-0123abcd.js"></script>\n');
  });

  it('every catalog build’s page takes it after its own scripts, its files left as they are', () => {
    const dir = path.resolve(__dirname, '..', 'public', 'builds');
    for (const id of ['armymerge', 'pop-parade']) {
      const page = readFileSync(path.join(dir, id, 'index.html'), 'utf8');
      expect(page).not.toContain('sap-keep');
      const served = withKeeper(page);
      expect(served.indexOf(keeperTag())).toBeGreaterThan(page.lastIndexOf('</script>'));
      expect(served.replace(`${keeperTag()}\n`, '')).toBe(page);
    }
  });

  it('marks the ETag with the keeper’s hash, weak or strong', () => {
    expect(keeperEtag('"abc"', '/assets/sap-keep-0123abcd.js')).toBe('"abc-k0123abcd"');
    expect(keeperEtag('W/"abc"', '/assets/sap-keep-0123abcd.js')).toBe('W/"abc-k0123abcd"');
  });
});
