import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { handleApiRequest, isRateLimited, RATE_LIMIT, resetRateLimits } from '@/lib/http-api';
import { clearSessions, createSession, getSession, MAX_SESSIONS, sessionCount, sweepSessions } from '@/lib/session-store';
import { attachWebSocketServer } from '@/lib/ws-server';
import type { ClientMessage, ServerMessage } from '@/lib/types';

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    if (!handleApiRequest(req, res)) {
      res.writeHead(404).end();
    }
  });
  attachWebSocketServer(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
afterEach(() => {
  clearSessions();
  resetRateLimits();
});

/** A WebSocket client that buffers messages so tests can await them in order. */
class Client {
  readonly ws: WebSocket;
  private readonly queue: ServerMessage[] = [];
  private waiters: ((m: ServerMessage) => void)[] = [];

  constructor() {
    this.ws = new WebSocket(`ws://${baseUrl}/ws`);
    this.ws.on('message', (raw) => {
      const message = JSON.parse(String(raw)) as ServerMessage;
      const waiter = this.waiters.shift();
      if (waiter) {
        waiter(message);
      } else {
        this.queue.push(message);
      }
    });
  }

  static async open(): Promise<Client> {
    const client = new Client();
    await new Promise((resolve, reject) => {
      client.ws.once('open', resolve);
      client.ws.once('error', reject);
    });
    return client;
  }

  send(message: ClientMessage | string): void {
    this.ws.send(typeof message === 'string' ? message : JSON.stringify(message));
  }

  next(): Promise<ServerMessage> {
    const queued = this.queue.shift();
    if (queued) {
      return Promise.resolve(queued);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for a message')), 2000);
      this.waiters.push((m) => {
        clearTimeout(timer);
        resolve(m);
      });
    });
  }

  closed(): Promise<number> {
    return new Promise((resolve) => {
      if (this.ws.readyState === WebSocket.CLOSED) {
        resolve(1006);
      } else {
        this.ws.once('close', resolve);
      }
    });
  }
}

async function postSession(body: unknown) {
  return fetch(`http://${baseUrl}/api/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('POST /api/session', () => {
  it('creates a session in the requested mode', async () => {
    const res = await postSession({ votingMode: 'tshirt' });
    expect(res.status).toBe(201);
    const { id, hostKey } = (await res.json()) as { id: string; hostKey: string };
    expect(getSession(id)?.votingMode).toBe('tshirt');
    expect(getSession(id)?.hostKey).toBe(hostKey);
  });

  it('falls back to fibonacci on a malformed body', async () => {
    const res = await postSession('{not json');
    const { id } = (await res.json()) as { id: string };
    expect(getSession(id)?.votingMode).toBe('fibonacci');
    const res2 = await postSession('null');
    expect(res2.status).toBe(201);
  });

  it('rejects oversized bodies', async () => {
    const res = await postSession({ votingMode: 'x'.repeat(10_000) });
    expect(res.status).toBe(413);
    expect(sessionCount()).toBe(0);
  });

  it('rate-limits session creation per client', async () => {
    for (let i = 0; i < RATE_LIMIT.max; i++) {
      expect((await postSession({})).status).toBe(201);
    }
    const limited = await postSession({});
    expect(limited.status).toBe(429);
    expect(sessionCount()).toBe(RATE_LIMIT.max);
  });

  it('resets the rate limit after the window', () => {
    const now = Date.now();
    for (let i = 0; i < RATE_LIMIT.max; i++) {
      isRateLimited('k', now);
    }
    expect(isRateLimited('k', now)).toBe(true);
    expect(isRateLimited('k', now + RATE_LIMIT.windowMs)).toBe(false);
  });

  it('rejects other methods', async () => {
    const res = await fetch(`http://${baseUrl}/api/session`);
    expect(res.status).toBe(405);
  });
});

describe('WebSocket /ws', () => {
  it('plays a full round between two clients', async () => {
    const { id, hostKey } = createSession('fibonacci')!;
    const host = await Client.open();
    host.send({ type: 'PLAYER_JOIN', roomId: id, name: 'Host', hostKey });
    const hostState = await host.next();
    expect(hostState).toMatchObject({ type: 'SESSION_STATE' });

    const ada = await Client.open();
    ada.send({ type: 'PLAYER_JOIN', roomId: id, name: 'Ada' });
    expect(await ada.next()).toMatchObject({ type: 'SESSION_STATE' });
    expect(await host.next()).toMatchObject({ type: 'PLAYER_JOIN', participant: { name: 'Ada' } });

    ada.send({ type: 'VOTE', value: '8' });
    expect(await host.next()).toMatchObject({ type: 'VOTE' });
    expect(await ada.next()).toMatchObject({ type: 'VOTE' });

    host.send({ type: 'REVEAL' });
    expect(await ada.next()).toMatchObject({ type: 'REVEAL', round: { average: 8 } });

    host.send({ type: 'END_SESSION' });
    expect(await ada.next()).toEqual({ type: 'SESSION_ENDED' });
    await Promise.all([ada.closed(), host.closed()]);
    expect(getSession(id)).toBeUndefined();
  });

  it('answers NOT_FOUND for an unknown room', async () => {
    const client = await Client.open();
    client.send({ type: 'PLAYER_JOIN', roomId: 'zzzzzz', name: 'Ada' });
    expect(await client.next()).toMatchObject({ type: 'ERROR', code: 'NOT_FOUND' });
    client.send({ type: 'VOTE', value: '1' });
    expect(await client.next()).toMatchObject({ type: 'ERROR', code: 'NOT_FOUND' });
    client.ws.close();
  });

  it('survives malformed frames without crashing', async () => {
    const { id } = createSession('fibonacci')!;
    const client = await Client.open();
    for (const frame of ['not json', 'null', '42', '[]', '{"type":"PLAYER_JOIN","roomId":"' + id + '"}']) {
      client.send(frame);
      expect(await client.next()).toMatchObject({ type: 'ERROR', code: 'BAD_MESSAGE' });
    }
    client.send({ type: 'PLAYER_JOIN', roomId: id, name: 'Ada' });
    expect(await client.next()).toMatchObject({ type: 'SESSION_STATE' });
    client.ws.close();
  });

  it('drops connections that send oversized frames', async () => {
    const client = await Client.open();
    client.send('x'.repeat(64 * 1024));
    expect(await client.closed()).toBe(1009);
  });

  it('does not bind a socket to a room that rejected it', async () => {
    const { id } = createSession('fibonacci')!;
    const room = getSession(id)!;
    for (let i = 0; i < 100; i++) {
      room.handle({ send() {}, close() {} }, { type: 'PLAYER_JOIN', roomId: id, name: `p${i}` });
    }
    const other = createSession('fibonacci')!;
    const client = await Client.open();
    client.send({ type: 'PLAYER_JOIN', roomId: id, name: 'Late' });
    expect(await client.next()).toMatchObject({ type: 'ERROR', code: 'ROOM_FULL' });
    client.send({ type: 'PLAYER_JOIN', roomId: other.id, name: 'Late' });
    expect(await client.next()).toMatchObject({ type: 'SESSION_STATE' });
    client.ws.close();
  });

  it('rejects a second join on an already joined socket', async () => {
    const a = createSession('fibonacci')!;
    const b = createSession('fibonacci')!;
    const client = await Client.open();
    client.send({ type: 'PLAYER_JOIN', roomId: a.id, name: 'Ada' });
    await client.next();
    client.send({ type: 'PLAYER_JOIN', roomId: b.id, name: 'Ada' });
    expect(await client.next()).toMatchObject({ type: 'ERROR', code: 'BAD_MESSAGE' });
    expect(getSession(b.id)!.participantCount).toBe(0);
    client.ws.close();
  });

  it('treats a swept room as gone for already connected sockets too', async () => {
    const { id } = createSession('fibonacci')!;
    const client = await Client.open();
    client.send({ type: 'PLAYER_JOIN', roomId: id, name: 'Ada' });
    await client.next();
    sweepSessions(Date.now() + 3 * 60 * 60 * 1000);
    client.send({ type: 'VOTE', value: '3' });
    expect(await client.next()).toMatchObject({ type: 'ERROR', code: 'NOT_FOUND' });
    await client.closed();
  });

  it('removes a participant when their socket closes', async () => {
    const { id, hostKey } = createSession('fibonacci')!;
    const host = await Client.open();
    host.send({ type: 'PLAYER_JOIN', roomId: id, name: 'Host', hostKey });
    await host.next();
    const ada = await Client.open();
    ada.send({ type: 'PLAYER_JOIN', roomId: id, name: 'Ada' });
    await ada.next();
    await host.next();

    ada.ws.close();
    expect(await host.next()).toMatchObject({ type: 'PLAYER_LEAVE' });
    expect(getSession(id)?.participantCount).toBe(1);
    host.ws.close();
  });
});

describe('session store', () => {
  it('sweeps empty sessions after 10 minutes and idle ones after 2 hours', () => {
    const empty = createSession()!;
    const busy = createSession()!;
    getSession(busy.id)!.handle({ send() {}, close() {} }, { type: 'PLAYER_JOIN', roomId: busy.id, name: 'Ada' });

    const now = Date.now();
    sweepSessions(now + 5 * 60 * 1000);
    expect(sessionCount()).toBe(2);
    sweepSessions(now + 11 * 60 * 1000);
    expect(getSession(empty.id)).toBeUndefined();
    expect(getSession(busy.id)).toBeDefined();
    sweepSessions(now + 3 * 60 * 60 * 1000);
    expect(sessionCount()).toBe(0);
  });

  it('refuses new sessions beyond the cap', () => {
    for (let i = 0; i < MAX_SESSIONS; i++) {
      createSession();
    }
    expect(createSession()).toBeNull();
  });
});
