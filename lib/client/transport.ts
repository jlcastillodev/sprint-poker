import { TRANSPORT } from '../config';
import type { ClientMessage, ServerMessage } from '../types';
import { createPeerGuestTransport, createPeerTransport } from './peer-transport';
import { storage } from './storage';
import { createWebSocketTransport } from './ws-transport';

/**
 * - lost:        the link dropped, worth retrying
 * - not-found:   nobody is hosting this room (yet, or anymore)
 * - unreachable: the host exists but no direct connection could be made
 */
export type CloseReason = 'lost' | 'not-found' | 'unreachable';

export interface TransportEvents {
  /** Ready to send PLAYER_JOIN. Always called asynchronously. */
  open(): void;
  message(message: ServerMessage): void;
  /** Called at most once. Not called after Transport.close(). */
  close(reason: CloseReason): void;
  /** Host only: guests currently can't reach us (we're retrying in the background). */
  offline(isOffline: boolean): void;
  /**
   * Host only: the room's id is owned by someone else on the broker, so the room
   * now lives under a new id (story, history and host key kept). No events follow.
   */
  moved(roomId: string): void;
}

export interface Transport {
  send(message: ClientMessage): void;
  close(): void;
}

export function createTransport(roomId: string, events: TransportEvents): Transport {
  if (TRANSPORT === 'p2p') {
    // Only tabs holding a host snapshot may host; createPeerTransport makes sure only one does.
    return storage.getSnapshot(roomId) ? createPeerTransport(roomId, events) : createPeerGuestTransport(roomId, events);
  }
  return createWebSocketTransport(events);
}
