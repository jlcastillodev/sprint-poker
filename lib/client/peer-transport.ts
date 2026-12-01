import type { DataConnection, Peer as PeerType } from 'peerjs';
import { PEER_ID_PREFIX, peerOptions } from '../config';
import { parseClientMessage } from '../protocol';
import { PokerRoom, type Connection, type RoomSnapshot } from '../room';
import type { ServerMessage, SessionState } from '../types';
import { reduceSessionState } from './reduce';
import { storage } from './storage';
import type { Transport, TransportEvents } from './transport';

const CONNECT_TIMEOUT_MS = 15_000;
const CLAIM_RETRY_MS = 2_000;
const MAX_CLAIM_RETRY_MS = 10_000;
/** How long the broker may keep a reloaded host's old id before we assume someone else owns it. */
export const ID_TAKEN_GRACE_MS = 60_000;

/**
 * WebRTC often never reports a closed data channel when the other tab simply
 * disappears, so liveness is checked at the app level: guests ping, the host
 * answers, and either side drops a link that has been silent for too long.
 */
export const HEARTBEAT_MS = 5_000;
export const HEARTBEAT_TIMEOUT_MS = 15_000;
const PING = { type: 'PING' } as const;
const PONG = { type: 'PONG' } as const;

function isHeartbeat(data: unknown, type: 'PING' | 'PONG'): boolean {
  return typeof data === 'object' && data !== null && (data as { type?: unknown }).type === type;
}

// PeerJS touches browser globals at import time, so it is only loaded on demand.
const loadPeer = () => import('peerjs').then((m) => m.Peer);

export function peerIdFor(roomId: string): string {
  return PEER_ID_PREFIX + roomId;
}

/**
 * Whether a host should give up its room id after the broker reported it taken.
 * A room that never held its id can't have been reached by anyone, so it moves
 * at once; otherwise the id is most likely still held from before a reload.
 */
export function shouldRelocate(wasClaimed: boolean, takenSince: number, now: number): boolean {
  return !wasClaimed || now - takenSince >= ID_TAKEN_GRACE_MS;
}

/** Moves a hosted room to a fresh id, keeping its story, history and host key. */
export function relocateRoom(snapshot: RoomSnapshot): RoomSnapshot {
  let moved: RoomSnapshot;
  do {
    moved = new PokerRoom({ ...snapshot, id: undefined }).snapshot();
  } while (moved.id === snapshot.id);
  storage.setSnapshot(moved);
  storage.setHostKey(moved.id, moved.hostKey);
  storage.clearSnapshot(snapshot.id);
  storage.clearClaimed(snapshot.id);
  return moved;
}

/**
 * Only one tab may host a room. Duplicating a tab clones sessionStorage (and
 * with it the host snapshot), so ownership is decided with a Web Lock, which is
 * shared by every same-origin tab and released automatically when a tab goes away.
 * Resolves with a release function, or null if another tab already hosts.
 */
export function claimHostTab(roomId: string): Promise<(() => void) | null> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks) {
    return Promise.resolve(() => {}); // Very old browser: fall back to "this tab hosts".
  }
  return new Promise((resolve) => {
    locks
      .request(`sprint-poker-host-${roomId}`, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(null);
          return undefined;
        }
        // Hold the lock until the caller releases it.
        return new Promise<void>((release) => resolve(() => release()));
      })
      .catch(() => resolve(() => {}));
  });
}

/**
 * While a tab with a host snapshot is only a guest, keep its snapshot in step
 * with the real room, so it resumes the latest story and history if it takes over.
 */
function mirrorSnapshot(roomId: string, events: TransportEvents): TransportEvents {
  let state: SessionState | null = null;
  return {
    ...events,
    message(message) {
      state = reduceSessionState(state, message);
      const saved = storage.getSnapshot(roomId);
      if (state && saved && !state.ended) {
        storage.setSnapshot({ ...saved, story: state.story, history: state.history });
      } else if (state?.ended) {
        storage.clearSnapshot(roomId);
      }
      events.message(message);
    },
  };
}

/**
 * A tab that has a host snapshot hosts the room if it wins the tab lock, and
 * otherwise joins the hosting tab as a guest (still Scrum Master via the host key).
 * The lock is retried on every reconnect, so a copy takes over if the host tab closes.
 */
export function createPeerTransport(roomId: string, events: TransportEvents): Transport {
  let inner: Transport | null = null;
  let release: (() => void) | null = null;
  let closed = false;

  void claimHostTab(roomId).then((granted) => {
    if (closed) {
      granted?.();
      return;
    }
    release = granted;
    const snapshot = granted ? storage.getSnapshot(roomId) : null;
    inner = snapshot ? createPeerHostTransport(snapshot, events) : createPeerGuestTransport(roomId, mirrorSnapshot(roomId, events));
  });

  return {
    send: (message) => inner?.send(message),
    close() {
      closed = true;
      inner?.close();
      release?.();
    },
  };
}

/** A participant joining a room hosted in the Scrum Master's browser. */
export function createPeerGuestTransport(roomId: string, events: TransportEvents): Transport {
  let peer: PeerType | null = null;
  let conn: DataConnection | null = null;
  let finished = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let lastSeen = 0;

  const finish = (reason: 'lost' | 'not-found' | 'unreachable' | null) => {
    if (finished) {
      return;
    }
    finished = true;
    clearTimeout(timer);
    clearInterval(heartbeat);
    peer?.destroy();
    if (reason) {
      events.close(reason);
    }
  };

  loadPeer()
    .then((Peer) => {
      if (finished) {
        return;
      }
      peer = new Peer(peerOptions());
      peer.on('error', (err) => finish(err.type === 'peer-unavailable' ? 'not-found' : 'lost'));
      peer.on('open', () => {
        if (finished || !peer) {
          return;
        }
        conn = peer.connect(peerIdFor(roomId), { reliable: true, serialization: 'json' });
        // WebRTC can hang silently when a firewall blocks the direct link.
        timer = setTimeout(() => finish('unreachable'), CONNECT_TIMEOUT_MS);
        conn.on('open', () => {
          clearTimeout(timer);
          lastSeen = Date.now();
          heartbeat = setInterval(() => {
            if (Date.now() - lastSeen > HEARTBEAT_TIMEOUT_MS) {
              finish('lost'); // The host tab is gone even though no close event came.
            } else if (conn?.open) {
              void conn.send(PING);
            }
          }, HEARTBEAT_MS);
          events.open();
        });
        conn.on('data', (data) => {
          lastSeen = Date.now();
          if (!finished && !isHeartbeat(data, 'PONG')) {
            events.message(data as ServerMessage);
          }
        });
        conn.on('close', () => finish('lost'));
        conn.on('error', () => finish('lost'));
      });
    })
    .catch(() => finish('lost'));

  return {
    send(message) {
      if (conn?.open) {
        void conn.send(message);
      }
    },
    close: () => finish(null),
  };
}

/**
 * The Scrum Master's tab: runs the PokerRoom locally, joins it through an
 * in-memory loopback and accepts guests over WebRTC.
 */
export function createPeerHostTransport(snapshot: RoomSnapshot, events: TransportEvents): Transport {
  let peer: PeerType | null = null;
  let closed = false;
  // When the broker first said our id is taken, since the last time we held it.
  let takenSince: number | null = null;

  // Only story and history are persisted, so skip the write when neither changed
  // (votes, joins and leaves are the hot path).
  let saved = { story: snapshot.story, rounds: snapshot.history.length };
  const room = new PokerRoom(snapshot, {
    onChange: (r) => {
      if (r.ended || (r.story === saved.story && r.history.length === saved.rounds)) {
        return;
      }
      saved = { story: r.story, rounds: r.history.length };
      storage.setSnapshot(r.snapshot());
    },
    onEnded: (r) => {
      clearInterval(reaper);
      storage.clearSnapshot(r.id);
      // Give the SESSION_ENDED message time to reach guests before tearing down.
      setTimeout(() => peer?.destroy(), 1000);
    },
  });

  const local: Connection = {
    send: (message) => {
      if (!closed) {
        // Clone like a real network hop would, so React state never aliases room internals.
        events.message(structuredClone(message));
      }
    },
    close: () => {},
  };

  const links = new Map<DataConnection, { conn: Connection; lastSeen: number }>();
  const drop = (dc: DataConnection) => {
    const link = links.get(dc);
    if (link) {
      links.delete(dc);
      room.leave(link.conn);
      dc.close();
    }
  };
  const reaper = setInterval(() => {
    const now = Date.now();
    for (const [dc, link] of links) {
      if (now - link.lastSeen > HEARTBEAT_TIMEOUT_MS) {
        drop(dc); // The guest's tab is gone; don't keep a ghost participant.
      }
    }
  }, HEARTBEAT_MS);

  const accept = (dc: DataConnection) => {
    const conn: Connection = {
      send(message: ServerMessage) {
        if (dc.open) {
          void dc.send(message);
        }
      },
      // Closing right after a send can drop the message; let it flush first.
      close: () => setTimeout(() => dc.close(), 300),
    };
    links.set(dc, { conn, lastSeen: Date.now() });
    dc.on('data', (data) => {
      const link = links.get(dc);
      if (link) {
        link.lastSeen = Date.now();
      }
      if (isHeartbeat(data, 'PING')) {
        void dc.send(PONG);
        return;
      }
      const message = parseClientMessage(data);
      if (!message) {
        conn.send({ type: 'ERROR', code: 'BAD_MESSAGE', message: 'Malformed message' });
      } else if (message.type === 'PLAYER_JOIN' && message.roomId !== room.id) {
        conn.send({ type: 'ERROR', code: 'NOT_FOUND', message: 'Session not found' });
      } else {
        room.handle(conn, message);
      }
    });
    dc.on('close', () => drop(dc));
    dc.on('error', () => drop(dc));
  };

  // Claim the room's peer id on the broker, retrying forever with backoff: after a
  // reload the broker may hold the old id for a while, and the network can drop.
  // Guests can only connect while we hold it, so the host UI is told via offline().
  const claim = (attempt: number) => {
    const retry = () => {
      if (closed || room.ended) {
        return;
      }
      events.offline(true);
      setTimeout(() => claim(attempt + 1), Math.min(CLAIM_RETRY_MS * attempt, MAX_CLAIM_RETRY_MS));
    };

    loadPeer()
      .then((Peer) => {
        if (closed || room.ended) {
          return;
        }
        const current = new Peer(peerIdFor(room.id), peerOptions());
        peer = current;
        current.on('open', () => {
          attempt = 0;
          takenSince = null;
          storage.markClaimed(room.id);
          events.offline(false);
        });
        current.on('connection', accept);
        current.on('disconnected', () => {
          // Lost the signaling server only; open data channels keep working,
          // but new guests can't find us until we're back.
          if (closed || current.destroyed) {
            return;
          }
          events.offline(true);
          setTimeout(() => {
            if (!closed && !current.destroyed && current.disconnected) {
              current.reconnect();
            }
          }, CLAIM_RETRY_MS);
        });
        current.on('error', (err) => {
          // Errors about one guest's link don't affect hosting.
          if (err.type === 'peer-unavailable' || err.type === 'webrtc' || peer !== current) {
            return;
          }
          current.destroy();
          if (err.type === 'unavailable-id') {
            takenSince ??= Date.now();
            if (shouldRelocate(storage.wasClaimed(room.id), takenSince, Date.now())) {
              relocate();
              return;
            }
          }
          // unavailable-id (old id still held after a reload), network,
          // server-error, socket-*: start over with a fresh Peer.
          retry();
        });
      })
      .catch(retry);
  };

  // Someone else owns our id (a clash or a squatter), so nobody can reach this
  // room under it: carry the room over to a fresh id the host can share again.
  const relocate = () => {
    if (closed || room.ended) {
      return;
    }
    closed = true;
    clearInterval(reaper);
    peer?.destroy();
    events.moved(relocateRoom(room.snapshot()).id);
  };

  claim(1);
  queueMicrotask(() => {
    if (!closed) {
      events.open();
    }
  });

  return {
    send(message) {
      if (!closed) {
        room.handle(local, message);
      }
    },
    close() {
      closed = true;
      clearInterval(reaper);
      peer?.destroy();
    },
  };
}
