import { TRANSPORT } from '../config';
import { PokerRoom } from '../room';
import type { VotingMode } from '../types';
import { storage } from './storage';

/** Creates a room and remembers this browser as its Scrum Master. */
export async function createSession(votingMode: VotingMode): Promise<{ id: string }> {
  if (TRANSPORT === 'p2p') {
    // The room lives in this tab; the room page picks the snapshot up and starts hosting.
    const room = new PokerRoom({ votingMode });
    storage.setSnapshot(room.snapshot());
    storage.setHostKey(room.id, room.hostKey);
    // Storage failures are swallowed; without the snapshot we'd silently become a guest.
    if (!storage.getSnapshot(room.id) || storage.getHostKey(room.id) !== room.hostKey) {
      throw new Error('sessionStorage is unavailable');
    }
    return { id: room.id };
  }

  const response = await fetch('/api/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ votingMode }),
  });
  if (!response.ok) {
    throw new Error(`Unexpected status ${response.status}`);
  }
  const { id, hostKey } = (await response.json()) as { id: string; hostKey: string };
  storage.setHostKey(id, hostKey);
  return { id };
}

export function roomHref(id: string): string {
  return `/room/?id=${encodeURIComponent(id)}`;
}
