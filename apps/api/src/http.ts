/** Every answer of the functions: JSON, never cached, never sniffed. */
export function json(status: number, body: Record<string, unknown>, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers },
  });
}

/**
 * A refusal: `error` is a short code the app reads (never a reason category of the screening, never
 * anything about the player). The codes: method, session, not-allowed, too-big, not-a-picture, limit,
 * unavailable, not-configured.
 */
export const problem = (status: number, error: string, headers: Record<string, string> = {}): Response => json(status, { error }, headers);

/** The bearer token of `Authorization: Bearer <token>`, or null. */
export function bearer(request: Request): string | null {
  const match = /^Bearer\s+([A-Za-z0-9._~+/=-]+)$/.exec(request.headers.get('authorization')?.trim() ?? '');
  return match?.[1] ?? null;
}
