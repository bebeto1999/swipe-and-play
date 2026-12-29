import { describe, expect, it } from 'vitest';
import { REQUIRED_NAMES, envFrom, originFrom } from './env';

const FULL = {
  SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  PHOTO_CHECK_SECRET: 'photo-secret-value',
  ANTHROPIC_API_KEY: 'sk-ant-test-value',
  AI_MODEL: '',
  R2_ENDPOINT: 'https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com',
  R2_BUCKET: 'swipeandplay-media',
  R2_ACCESS_KEY_ID: 'key-id',
  R2_SECRET_ACCESS_KEY: 'r2-secret-value',
  CF_ACCOUNT_ID: 'acc',
  CF_AI_TOKEN: 'ai-token-value',
  UNRELATED: 'x',
};

describe('the functions\' env from the process environment', () => {
  it('builds every setting and both adapters, and reports names only', () => {
    const { env, set, missing } = envFrom(FULL);
    expect(env.SUPABASE_URL).toBe(FULL.SUPABASE_URL);
    expect(env.PHOTO_CHECK_SECRET).toBe(FULL.PHOTO_CHECK_SECRET);
    expect(env.ANTHROPIC_API_KEY).toBe(FULL.ANTHROPIC_API_KEY);
    expect('AI_MODEL' in env).toBe(false);
    expect(typeof env.MEDIA?.put).toBe('function');
    expect(typeof env.AI?.run).toBe('function');
    expect(missing).toEqual([]);
    expect(set).not.toContain('AI_MODEL');
    expect(set).not.toContain('UNRELATED');
    for (const value of Object.values(FULL).filter((v) => v.length > 3)) expect(JSON.stringify({ set, missing })).not.toContain(value);
  });

  it('leaves a binding out when one of its settings is missing, and names what is missing', () => {
    const { env, missing } = envFrom({ ...FULL, R2_SECRET_ACCESS_KEY: '  ', CF_AI_TOKEN: undefined, ANTHROPIC_API_KEY: undefined });
    expect(env.MEDIA).toBeUndefined();
    expect(env.AI).toBeUndefined();
    expect(env.ANTHROPIC_API_KEY).toBeUndefined();
    expect(missing).toEqual(['R2_SECRET_ACCESS_KEY', 'CF_AI_TOKEN']);
    expect(envFrom({}).missing).toEqual([...REQUIRED_NAMES]);
  });

  it('refuses an R2 endpoint that is not the account\'s https origin', () => {
    expect(() => envFrom({ ...FULL, R2_ENDPOINT: 'http://insecure.example/bucket' })).toThrow(/R2_ENDPOINT/);
  });
});

describe('a site’s address among the settings (2026-12-29)', () => {
  it('is an origin alone, null when it is not set, refused when it is anything else', () => {
    expect(originFrom({ A: ' https://play.sholagames.com/ ' }, 'A')).toBe('https://play.sholagames.com');
    expect(originFrom({ A: 'http://127.0.0.1:5251' }, 'A')).toBe('http://127.0.0.1:5251');
    for (const empty of [undefined, '', '  ']) expect(originFrom({ A: empty }, 'A')).toBeNull();
    for (const odd of ['play.sholagames.com', 'https://a.test/path', 'javascript:x', 'https://a.test"><b>']) expect(() => originFrom({ A: odd }, 'A'), odd).toThrow(/^A must be/);
  });
});
