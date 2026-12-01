import type { IncomingMessage, ServerResponse } from 'node:http';
import { createSession } from './session-store';
import type { VotingMode } from './types';

const MAX_BODY_BYTES = 1024;

/** Per-client limit on session creation, so one client can't fill MAX_SESSIONS. */
export const RATE_LIMIT = { max: 20, windowMs: 60_000 };
const hits = new Map<string, { count: number; resetAt: number }>();

/**
 * Behind a reverse proxy every request comes from the proxy's address; set
 * TRUST_PROXY=1 to use the first X-Forwarded-For entry instead.
 */
function clientKey(req: IncomingMessage): string {
  if (process.env.TRUST_PROXY === '1') {
    const forwarded = req.headers['x-forwarded-for'];
    const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
    if (first) {
      return first;
    }
  }
  return req.socket.remoteAddress ?? 'unknown';
}

export function isRateLimited(key: string, now = Date.now()): boolean {
  if (hits.size > 10_000) {
    for (const [k, v] of hits) {
      if (v.resetAt <= now) {
        hits.delete(k);
      }
    }
  }
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + RATE_LIMIT.windowMs });
    return false;
  }
  entry.count += 1;
  return entry.count > RATE_LIMIT.max;
}

export function resetRateLimits(): void {
  hits.clear();
}

/** Handles POST /api/session. Returns false when the request is not for this API. */
export function handleApiRequest(req: IncomingMessage, res: ServerResponse): boolean {
  const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
  if (pathname !== '/api/session') {
    return false;
  }
  if (req.method !== 'POST') {
    res.writeHead(405, { Allow: 'POST' }).end();
    return true;
  }

  if (isRateLimited(clientKey(req))) {
    res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': String(RATE_LIMIT.windowMs / 1000) });
    res.end(JSON.stringify({ error: 'Too many sessions created, try again in a minute' }));
    req.resume();
    return true;
  }

  let body = '';
  let tooLarge = false;
  req.on('data', (chunk: Buffer) => {
    if (tooLarge) {
      return; // Drain without buffering so the 413 can be delivered.
    }
    body += chunk;
    if (body.length > MAX_BODY_BYTES) {
      tooLarge = true;
      body = '';
      // Destroy only once the response is flushed, or the client sees a reset.
      res.writeHead(413, { Connection: 'close' }).end(() => req.destroy());
    }
  });
  req.on('end', () => {
    if (tooLarge) {
      return;
    }
    let votingMode: VotingMode = 'fibonacci';
    try {
      const parsed = JSON.parse(body || '{}') as { votingMode?: unknown };
      if (parsed?.votingMode === 'tshirt') {
        votingMode = 'tshirt';
      }
    } catch {
      // Malformed body just falls back to the default mode.
    }
    const session = createSession(votingMode);
    if (!session) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Server is at capacity, try again later' }));
      return;
    }
    res.writeHead(201, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(session));
  });
  return true;
}
