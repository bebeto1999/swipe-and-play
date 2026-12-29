import { describe, expect, it, vi } from 'vitest';
import { WORKERS_AI_WAIT_MS, workersAi } from './workersAi';

const TOKEN = 'workers-ai-token-for-tests';

function ai(answer: () => Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const binding = workersAi({
    account: 'acc0123',
    token: TOKEN,
    fetch: async (input, init) => {
      calls.push({ url: String(input), init: init ?? {} });
      return answer();
    },
  });
  return { binding, calls };
}

describe('AI over the Workers AI REST API', () => {
  it('posts the input as JSON to the model with the token, and answers the result as the binding does', async () => {
    const result = { answers: { people: { probabilities: { one: 0.1, several: 0 } } } };
    const { binding, calls } = ai(() => Response.json({ success: true, result, errors: [] }));
    const input = { model: 'clef', state: 'a picture', images: [{ content_type: 'image/png', base64: 'iVBOR' }] };
    expect(await binding.run('@cf/cloudflare/clef', input)).toEqual(result);
    expect(calls[0]?.url).toBe('https://api.cloudflare.com/client/v4/accounts/acc0123/ai/run/@cf/cloudflare/clef');
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.headers).toEqual({ authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' });
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual(input);
  });

  it('sends bytes as arrays of numbers, as the binding takes them', async () => {
    const { binding, calls } = ai(() => Response.json({ success: true, result: {} }));
    await binding.run('@cf/x/y', { image: new Uint8Array([1, 2, 255]), raw: new Uint8Array([7]).buffer });
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ image: [1, 2, 255], raw: [7] });
  });

  it('throws on a refusal, with the status and the first error, never the token', async () => {
    const { binding } = ai(() => Response.json({ success: false, errors: [{ code: 3036, message: 'Account limited: you have used up your daily free allocation of 10,000 neurons.' }] }, { status: 429 }));
    const error = await binding.run('@cf/cloudflare/clef', {}).catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('Workers AI @cf/cloudflare/clef answered 429: Account limited: you have used up your daily free allocation of 10,000 neurons.');
    expect((error as Error).message).not.toContain(TOKEN);
    await expect(ai(() => new Response('<html>bad gateway</html>', { status: 502 })).binding.run('@cf/a/b', {})).rejects.toThrow('Workers AI @cf/a/b answered 502');
    await expect(ai(() => Response.json({ success: false }, { status: 200 })).binding.run('@cf/a/b', {})).rejects.toThrow(/answered 200/);
  });

  it('2026-12-28: gives up on an answer that does not come; a stream has no limit', async () => {
    const limit = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(limit.signal);
    const signals: (AbortSignal | null | undefined)[] = [];
    const binding = workersAi({
      account: 'acc0123',
      token: TOKEN,
      fetch: (_input, init) => {
        signals.push(init?.signal);
        if (!init?.signal) return Promise.resolve(new Response('data: hi\n\n'));
        return new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new Error('timed out'))));
      },
    });
    const waiting = binding.run('@cf/cloudflare/clef', {}).catch((e: Error) => e.message);
    limit.abort();
    expect(await waiting).toBe('timed out');
    expect(timeout.mock.calls).toEqual([[WORKERS_AI_WAIT_MS]]);
    await binding.run('@cf/meta/llama', { stream: true });
    expect(signals).toEqual([limit.signal, undefined]);
    timeout.mockRestore();
  });

  it('answers the stream when the input asks for one, and refuses a model name that is not one', async () => {
    const { binding } = ai(() => new Response('data: {"response":"hi"}\n\n', { headers: { 'content-type': 'text/event-stream' } }));
    const stream = (await binding.run('@cf/meta/llama', { stream: true })) as ReadableStream<Uint8Array>;
    expect(await new Response(stream).text()).toBe('data: {"response":"hi"}\n\n');
    await expect(binding.run('../../../accounts', {})).rejects.toThrow(/not a model name/);
  });
});
