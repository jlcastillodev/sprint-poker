import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { decodeClientMessage } from './protocol';
import type { Connection, PokerRoom } from './room';
import { getSession } from './session-store';
import type { ServerMessage } from './types';

/** Client frames are tiny JSON objects; anything bigger is abuse. */
export const MAX_PAYLOAD_BYTES = 4 * 1024;

export function handleConnection(ws: WebSocket): void {
  const conn: Connection = {
    send(message: ServerMessage) {
      if (ws.readyState === ws.OPEN) {
        ws.send(JSON.stringify(message));
      }
    },
    close() {
      ws.close();
    },
  };
  let room: PokerRoom | undefined;

  ws.on('message', (raw) => {
    try {
      const message = decodeClientMessage(String(raw));
      if (!message) {
        conn.send({ type: 'ERROR', code: 'BAD_MESSAGE', message: 'Malformed message' });
        return;
      }
      // Re-check the store each time: a swept room must fail for everyone alike.
      if (room && getSession(room.id) !== room) {
        room = undefined;
        conn.send({ type: 'ERROR', code: 'NOT_FOUND', message: 'Session not found' });
        ws.close();
        return;
      }
      if (room) {
        // Room rules (including "already joined") are the room's job.
        room.handle(conn, message);
        return;
      }
      const target = message.type === 'PLAYER_JOIN' ? getSession(message.roomId) : undefined;
      if (!target) {
        conn.send({ type: 'ERROR', code: 'NOT_FOUND', message: 'Session not found' });
        return;
      }
      target.handle(conn, message);
      // Bind only once the room accepted us (not on ROOM_FULL, ended, ...).
      if (target.has(conn)) {
        room = target;
      }
    } catch (err) {
      // Never let one bad client take the whole process down.
      console.error('Error handling message', err);
    }
  });

  ws.on('close', () => room?.leave(conn));
  ws.on('error', () => ws.terminate());
}

/**
 * Serves the game over WebSocket on `path`. Upgrades for other paths go to
 * `fallback` (Next.js HMR in dev) or are rejected.
 */
export function attachWebSocketServer(
  server: Server,
  options: { path?: string; fallback?: (req: IncomingMessage, socket: Duplex, head: Buffer) => void } = {},
): WebSocketServer {
  const path = options.path ?? '/ws';
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD_BYTES });
  wss.on('connection', handleConnection);

  server.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (pathname === path) {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    } else if (options.fallback) {
      options.fallback(req, socket, head);
    } else {
      socket.destroy();
    }
  });

  return wss;
}
