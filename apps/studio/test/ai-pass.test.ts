/**
 * The AI pass-through's one check (server/ai-pass.mjs), which Swipe & Play's Pages Function copies:
 * the studio's body starts with the model, the token cap and stream, and nothing later can override them.
 */
import { describe, expect, it } from 'vitest';
import { allowedBetas, checkMessagesBody, MAX_TOKENS } from '../server/ai-pass.mjs';
import { FALLBACK_BETA, messagesBody, setAiModel } from '@/ai/claude';

const MODEL = 'claude-opus-5-5';
const ok = (body: string, maxTokens?: number) => checkMessagesBody(body, { model: MODEL, maxTokens });
const head = (n = 1000) => `{"model":"${MODEL}","max_tokens":${n},"stream":true,`;

describe('the pass-through body check', () => {
  it('takes what the studio sends, a review with pictures and a plan with tricky text included', () => {
    setAiModel(MODEL);
    const tricky = 'a script with "model": 1 in a string, a \\u0041 escape written in code, and "stream": true quoted';
    const body = messagesBody({
      maxTokens: 100000, effort: 'high', fallback: true,
      system: [{ text: 'You build games.' }, { text: 'the sheet', cache: true }],
      user: [{ type: 'text', text: tricky }, { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } }],
      format: { type: 'json_schema', schema: { type: 'object', properties: { title: { type: 'string' } } } },
    });
    expect(body.startsWith(head(100000))).toBe(true);
    expect(ok(body)).toBeNull();
    expect(JSON.parse(body).user).toBeUndefined();
  });

  it('refuses another model, a missing or too big cap, or no stream', () => {
    expect(ok(`{"model":"claude-other","max_tokens":10,"stream":true,"messages":[]}`)).toMatch(/model/);
    expect(ok(`{"messages":[],"model":"${MODEL}","max_tokens":10,"stream":true}`)).toMatch(/model/);
    expect(ok(`{"model":"${MODEL}","max_tokens":10,"messages":[]}`)).toMatch(/stream/);
    expect(ok(`{"model":"${MODEL}","max_tokens":10,"stream":false,"messages":[]}`)).toMatch(/stream/);
    expect(ok(`${head(MAX_TOKENS + 1)}"messages":[]}`)).toMatch(/max_tokens must be/);
    expect(ok(`${head(0)}"messages":[]}`)).toMatch(/max_tokens must be/);
    expect(ok(`${head(20000)}"messages":[]}`, 16000)).toMatch(/max_tokens must be 1 to 16000/);
  });

  it('refuses a second model, cap or stream key, plain or spelled with escapes', () => {
    expect(ok(`${head()}"messages":[],"model":"claude-cheap"}`)).toMatch(/"model" twice/);
    expect(ok(`${head()}"messages":[],"max_tokens" : 999999}`)).toMatch(/"max_tokens" twice/);
    expect(ok(`${head()}"stream":false,"messages":[]}`)).toMatch(/"stream" twice/);
    expect(ok(`${head()}"messages":[],"mod\\u0065l":"claude-cheap"}`)).toMatch(/escape/);
    // Inside a string the same characters are text: fine.
    expect(ok(`${head()}"messages":[{"role":"user","content":"say \\"model\\": hi and \\\\u0041"}]}`)).toBeNull();
  });

  it('forwards only the betas on its list', () => {
    expect(allowedBetas(`${FALLBACK_BETA}, something-else`)).toBe(FALLBACK_BETA);
    expect(allowedBetas('something-else')).toBe('');
    expect(allowedBetas(undefined)).toBe('');
  });
});
