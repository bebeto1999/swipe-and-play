import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Node's HTTP server in front of a web `fetch` handler (Request in, Response out), as the Workers runtime does for Pages:
 *
 * - The request: the visitor's headers as sent by the Cloudflare Tunnel (`CF-Connecting-IP`, `Content-Length`, `Host`
 *   included; hop-by-hop ones dropped), its URL `https://<Host><path>` when the tunnel says `X-Forwarded-Proto: https`.
 * - The body is streamed to the handler, never gathered here, and held to `maxBodyBytes`: a `Content-Length` over it is
 *   refused before anything is read, a longer chunked body is cut where it passes the limit; both answer 413 `too-big`
 *   (the functions' own refusal) and close the connection. Of the big ones only so many are taken at once (`maxBigBodies`).
 * - The answer is streamed back chunk by chunk as the handler writes it (the AI maker's stream), with backpressure; a
 *   visitor who leaves cancels it.
 */

const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer', 'http2-settings']);

export class BodyTooLarge extends Error {
  constructor(limit: number) {
    super(`the request body is over ${limit} bytes`);
    this.name = 'BodyTooLarge';
  }
}

export const tooBig = (): Response =>
  new Response(JSON.stringify({ error: 'too-big' }), { status: 413, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', connection: 'close' } });

/** A body over this is an upload (a clip, a photo, a build): it sits in memory while its function reads it. */
export const BIG_BODY_BYTES = 2 * 1024 * 1024;

/** The functions' own "try again" (every page that uploads knows it), for an upload that finds no room. */
export const noRoom = (): Response =>
  new Response(JSON.stringify({ error: 'unavailable' }), { status: 503, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'retry-after': '30', connection: 'close' } });

/** The request's URL as the handlers see it. */
export function requestUrl(req: IncomingMessage): string {
  const forwarded = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0]?.trim().toLowerCase();
  const proto = forwarded === 'https' ? 'https' : 'http';
  const given = (req.headers.host ?? '').trim();
  const host = /^([A-Za-z0-9.-]+|\[[0-9A-Fa-f:.]+\])(:\d{1,5})?$/.test(given) ? given : 'localhost';
  const target = req.url ?? '/';
  if (/^https?:\/\//i.test(target)) {
    const absolute = new URL(target);
    return `${proto}://${host}${absolute.pathname}${absolute.search}`;
  }
  return `${proto}://${host}${target.startsWith('/') ? target : `/${target}`}`;
}

export function requestHeaders(req: IncomingMessage): Headers {
  const headers = new Headers();
  const raw = req.rawHeaders;
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const name = (raw[i] ?? '').toLowerCase();
    if (!name || name.startsWith(':') || HOP_BY_HOP.has(name)) continue;
    headers.append(name, raw[i + 1] ?? '');
  }
  return headers;
}

export interface LimitedBody {
  stream: ReadableStream<Uint8Array>;
  /** Whether the body passed the limit. */
  overflowed(): boolean;
  /** Stops feeding the stream (the answer is out): whatever is left is dropped by Node. */
  release(): void;
}

/** The request's body as a web stream (pulled, so a slow handler slows the upload), cut past `limit` bytes. */
export function limitedBody(req: IncomingMessage, limit: number): LimitedBody {
  let seen = 0;
  let over = false;
  let finished = false;
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const onData = (chunk: Buffer) => {
    if (finished) return;
    seen += chunk.length;
    if (seen > limit) {
      over = true;
      finished = true;
      req.pause();
      controller.error(new BodyTooLarge(limit));
      return;
    }
    controller.enqueue(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength));
    if ((controller.desiredSize ?? 1) <= 0) req.pause();
  };
  const onEnd = () => {
    if (finished) return;
    finished = true;
    controller.close();
  };
  const onError = (error: Error) => {
    if (finished) return;
    finished = true;
    controller.error(error);
  };
  const onClose = () => {
    if (!finished && !req.complete) onError(new Error('the visitor closed the connection mid-upload'));
  };
  const stream = new ReadableStream<Uint8Array>(
    {
      start(c) {
        controller = c;
        req.pause();
        req.on('data', onData);
        req.on('end', onEnd);
        req.on('error', onError);
        req.on('close', onClose);
      },
      pull() {
        if (!finished) req.resume();
      },
      cancel() {
        finished = true;
      },
    },
    new ByteLengthQueuingStrategy({ highWaterMark: 256 * 1024 }),
  );
  return {
    stream,
    overflowed: () => over,
    release() {
      finished = true;
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('close', onClose);
    },
  };
}

/** Waits until the response can take more, or is gone (one that is gone already has said `close`, and says it once). */
const drained = (res: ServerResponse): Promise<void> =>
  res.destroyed
    ? Promise.resolve()
    : new Promise((resolve) => {
        const done = () => {
          res.off('drain', done);
          res.off('close', done);
          resolve();
        };
        res.on('drain', done);
        res.on('close', done);
      });

/**
 * Writes a web Response to Node, streaming its body; resolves when it is all out (or the visitor left). `close` (or the
 * answer's own `Connection: close`) ends the connection after it.
 */
export async function writeResponse(res: ServerResponse, response: Response, method: string, close = false): Promise<void> {
  const setCookies = response.headers.getSetCookie();
  for (const [name, value] of response.headers) {
    if (name === 'set-cookie' || HOP_BY_HOP.has(name)) continue;
    res.setHeader(name, value);
  }
  if (setCookies.length) res.setHeader('set-cookie', setCookies);
  if (close || response.headers.get('connection')?.toLowerCase() === 'close') res.setHeader('connection', 'close');
  res.writeHead(response.status, response.statusText || undefined);
  const body = response.body;
  if (!body || method === 'HEAD' || [101, 204, 205, 304].includes(response.status)) {
    await body?.cancel().catch(() => undefined);
    res.end();
    return;
  }
  // Every chunk goes out as it comes (no buffering here: the AI answer is a stream).
  res.flushHeaders();
  const reader = body.getReader();
  let gone = false;
  const onClose = () => {
    if (!res.writableFinished) {
      gone = true;
      reader.cancel().catch(() => undefined);
    }
  };
  res.on('close', onClose);
  // The visitor left before the answer began: its stream is let go, and nobody is counted as waiting (a stop waits for them).
  if (res.destroyed) onClose();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done || gone) break;
      if (!res.write(value)) await drained(res);
      if (res.destroyed) break;
    }
  } catch (error) {
    // The handler's stream failed mid-way: the visitor gets what was sent, and a cut connection.
    res.destroy(error instanceof Error ? error : new Error(String(error)));
    return;
  } finally {
    res.off('close', onClose);
  }
  if (!res.destroyed) res.end();
}

export interface NodeHandlerOptions {
  /** The body limit, or the limit for a request's path (part 5b: a preview upload takes more than any other function). */
  maxBodyBytes: number | ((pathname: string) => number);
  /** The most big bodies (over `BIG_BODY_BYTES`, or of a length not said) under way at once; the next is answered 503 unread. */
  maxBigBodies?: number;
  log: (line: string) => void;
  /** Called once per request when its answer is out (for the shutdown's count). */
  onSettled?: () => void;
}

/** Node's `(req, res)` around a fetch handler: the body limit, streaming both ways, 413 and 500 when it must. */
export function nodeHandler(fetchHandler: (request: Request) => Promise<Response>, options: NodeHandlerOptions) {
  let bigBodies = 0;
  return (req: IncomingMessage, res: ServerResponse): void => {
    void (async () => {
      const method = (req.method ?? 'GET').toUpperCase();
      let body: LimitedBody | null = null;
      let big = false;
      try {
        const limit = typeof options.maxBodyBytes === 'function' ? options.maxBodyBytes((req.url ?? '/').split('?')[0] ?? '/') : options.maxBodyBytes;
        const declared = Number(req.headers['content-length'] ?? '0');
        if (Number.isFinite(declared) && declared > limit) {
          await writeResponse(res, tooBig(), method);
          return;
        }
        if (declared > BIG_BODY_BYTES || req.headers['transfer-encoding'] !== undefined) {
          if (bigBodies >= (options.maxBigBodies ?? Infinity)) {
            options.log(`server: ${method} ${(req.url ?? '/').split('?')[0]} 503, ${bigBodies} uploads under way`);
            await writeResponse(res, noRoom(), method);
            return;
          }
          big = true;
          bigBodies++;
        }
        let url: string;
        try {
          url = requestUrl(req);
          new URL(url);
        } catch {
          await writeResponse(res, new Response('Bad Request', { status: 400, headers: { 'content-type': 'text/plain; charset=utf-8', connection: 'close' } }), method);
          return;
        }
        const hasBody = method !== 'GET' && method !== 'HEAD';
        body = hasBody ? limitedBody(req, limit) : null;
        const request = new Request(url, { method, headers: requestHeaders(req), ...(body ? { body: body.stream, duplex: 'half' } : {}) } as RequestInit);
        let response: Response;
        try {
          response = await fetchHandler(request);
        } catch (error) {
          if (body?.overflowed()) response = tooBig();
          else {
            options.log(`server: ${method} ${new URL(url).pathname} threw ${error instanceof Error ? error.message : String(error)}`);
            response = new Response(JSON.stringify({ error: 'server' }), { status: 500, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
          }
        }
        if (body?.overflowed() && response.status !== 413) {
          await response.body?.cancel().catch(() => undefined);
          response = tooBig();
        }
        // A body the handler left unread (an early refusal): the connection closes rather than reading it all.
        await writeResponse(res, response, method, body !== null && !req.complete);
      } catch (error) {
        options.log(`server: answering failed ${error instanceof Error ? error.message : String(error)}`);
        if (!res.headersSent) {
          res.statusCode = 500;
          res.end();
        } else res.destroy();
      } finally {
        body?.release();
        if (big) bigBodies--;
        options.onSettled?.();
      }
    })();
  };
}
