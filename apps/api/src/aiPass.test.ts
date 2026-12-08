import { describe, expect, it } from 'vitest';
import { ALLOWED_BETAS, MAX_TOKENS, allowedBetas, answerUsage, checkMessagesBody, costProblem, requestedTokens } from './aiPass';

const MODEL = 'claude-opus-5-5';
/** A body the way the studio writes it: JSON.stringify keeps the keys in this order. */
const studio = (extra: Record<string, unknown> = {}, maxTokens = 64000, model = MODEL) =>
  JSON.stringify({ model, max_tokens: maxTokens, stream: true, messages: [{ role: 'user', content: 'Make a game where a frog hops on lily pads.' }], ...extra });

describe('the pass-through body checks (the mMiner session’s ai-pass.mjs, copied)', () => {
  it('passes the studio’s body, and reads its max_tokens', () => {
    expect(checkMessagesBody(studio(), { model: MODEL })).toBeNull();
    expect(checkMessagesBody(studio({ system: 'You write games.', thinking: { type: 'adaptive' }, output_config: { effort: 'high' } }, MAX_TOKENS), { model: MODEL })).toBeNull();
    expect(requestedTokens(studio(), MODEL)).toBe(64000);
    expect(requestedTokens(studio({}, 16000, 'claude-sonnet-5-5'), MODEL)).toBeNull();
  });

  it('refuses another model, a cap out of range, no stream, and no body', () => {
    expect(checkMessagesBody(studio({}, 64000, 'claude-fable-5-2'), { model: MODEL })).toMatch(/must start with the model/);
    expect(checkMessagesBody(studio({}, MAX_TOKENS + 1), { model: MODEL })).toMatch(/max_tokens must be 1 to 100000/);
    expect(checkMessagesBody(studio({}, 0), { model: MODEL })).toMatch(/max_tokens must be 1/);
    expect(checkMessagesBody(JSON.stringify({ model: MODEL, max_tokens: 100, messages: [] }), { model: MODEL })).toMatch(/"stream":true/);
    expect(checkMessagesBody(undefined, { model: MODEL })).toBe('The request has no body.');
  });

  it('refuses a second model, cap or stream key anywhere, but not those words inside a string', () => {
    expect(checkMessagesBody(studio({ metadata: { model: 'claude-fable-5-2' } }), { model: MODEL })).toMatch(/names "model" twice/);
    expect(checkMessagesBody(`${studio().slice(0, -1)},"max_tokens":128000}`, { model: MODEL })).toMatch(/names "max_tokens" twice/);
    expect(checkMessagesBody(`${studio().slice(0, -1)},"stream" : false}`, { model: MODEL })).toMatch(/names "stream" twice/);
    // In a message's text the quotes are escaped: nothing to refuse.
    expect(checkMessagesBody(studio({ system: 'Answer {"model": "x", "stream": true}' }), { model: MODEL })).toBeNull();
  });

  it('refuses a letter spelled with \\u (a hidden key), but not an escaped backslash before a u', () => {
    expect(checkMessagesBody(`${studio().slice(0, -1)},"\\u006dodel":"claude-fable-5-2"}`, { model: MODEL })).toMatch(/\\u escape/);
    expect(checkMessagesBody(studio({ system: 'a path like C:\\u0061' }), { model: MODEL })).toBeNull();
  });

  it('forwards only the allowed betas', () => {
    expect(ALLOWED_BETAS).toEqual(['server-side-fallback-2026-07-01']);
    expect(allowedBetas('server-side-fallback-2026-07-01, fast-mode-2026-02-01,mcp-client-2025-11-20')).toBe('server-side-fallback-2026-07-01');
    expect(allowedBetas(null)).toBe('');
  });
});

describe('the cost guard (this side’s addition: the owner pays per use)', () => {
  it('lets the studio’s requests through, custom tools and fallbacks included', () => {
    expect(costProblem(studio({ tools: [{ name: 'write_plan', description: 'The game plan', input_schema: { type: 'object' } }], fallbacks: 'default' }))).toBeNull();
    expect(costProblem(studio({ system: 'Never use "type": "web_search_20260209" or "speed": "fast".' }))).toBeNull();
  });

  it('refuses fast mode, a service tier, MCP servers, containers and versioned built-in tools or edits', () => {
    expect(costProblem(studio({ speed: 'fast' }))).toMatch(/"speed"/);
    expect(costProblem(studio({ service_tier: 'auto' }))).toMatch(/"service_tier"/);
    expect(costProblem(studio({ mcp_servers: [] }))).toMatch(/"mcp_servers"/);
    expect(costProblem(studio({ container: { skills: [] } }))).toMatch(/"container"/);
    expect(costProblem(studio({ tools: [{ type: 'web_search_20260209', name: 'web_search' }] }))).toMatch(/web_search_20260209/);
    expect(costProblem(studio({ tools: [{ type: 'code_execution_20260521', name: 'code_execution' }] }))).toMatch(/code_execution_20260521/);
  });
});

describe('what an answer used (the settle: its usage, the input weighed at its price)', () => {
  const start = (usage: Record<string, number>) => `event: message_start\r\ndata: ${JSON.stringify({ type: 'message_start', message: { id: 'msg_1', type: 'message', content: [], usage } })}\r\n\r\n`;
  const delta = (usage: Record<string, number>) => `event: message_delta\ndata: ${JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage })}\n\nevent: message_stop\ndata: {"type":"message_stop"}\n\n`;

  it('counts the output, the input at 0.2, cache writes at 0.4 and cache reads at 0.01, rounded up', () => {
    expect(answerUsage(start({ input_tokens: 2000, cache_creation_input_tokens: 1000, cache_read_input_tokens: 10000, output_tokens: 1 }), delta({ output_tokens: 5000 }))).toBe(5000 + 400 + 400 + 100);
    expect(answerUsage(start({ input_tokens: 3 }), delta({ output_tokens: 10 }))).toBe(11);
  });

  it('after a mid-stream fallback the last message_delta may count the input again: the larger count is kept', () => {
    expect(answerUsage(start({ input_tokens: 1000 }), delta({ output_tokens: 100, input_tokens: 5000 }))).toBe(100 + 1000);
    expect(answerUsage(start({ input_tokens: 1000 }), `${delta({ output_tokens: 50 })}${delta({ output_tokens: 70 })}`)).toBe(70 + 200);
  });

  it('a stream without its start or its end, or with them cut, used an unknown amount: null (the reservation stays)', () => {
    expect(answerUsage(start({ input_tokens: 1000 }), 'event: content_block_delta\ndata: {"type":"content_block_delta"}\n\n')).toBeNull();
    expect(answerUsage('event: ping\ndata: {"type":"ping"}\n\n', delta({ output_tokens: 10 }))).toBeNull();
    expect(answerUsage(start({ input_tokens: 1000 }).slice(0, 60), delta({ output_tokens: 10 }))).toBeNull();
    expect(answerUsage('', '')).toBeNull();
  });
});
