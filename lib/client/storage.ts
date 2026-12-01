import type { RoomSnapshot } from '../room';

// sessionStorage can throw (privacy modes, blocked storage); never let that break the app.
function read(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) {
      sessionStorage.removeItem(key);
    } else {
      sessionStorage.setItem(key, value);
    }
  } catch {
    // Ignore: worst case the user retypes their name.
  }
}

export const storage = {
  getName: () => read('sp:name'),
  setName: (name: string) => write('sp:name', name),
  getHostKey: (roomId: string) => read(`sp:host:${roomId}`) ?? undefined,
  setHostKey: (roomId: string, hostKey: string) => write(`sp:host:${roomId}`, hostKey),

  /** Peer-to-peer host only: the room state, so a page reload doesn't lose the session. */
  getSnapshot(roomId: string): RoomSnapshot | null {
    const raw = read(`sp:room:${roomId}`);
    if (!raw) {
      return null;
    }
    try {
      const snapshot = JSON.parse(raw) as RoomSnapshot;
      return snapshot.id === roomId ? snapshot : null;
    } catch {
      return null;
    }
  },
  setSnapshot: (snapshot: RoomSnapshot) => write(`sp:room:${snapshot.id}`, JSON.stringify(snapshot)),
  clearSnapshot: (roomId: string) => write(`sp:room:${roomId}`, null),

  /** Peer-to-peer host only: this browser has held the room's peer id on the broker at least once. */
  wasClaimed: (roomId: string) => read(`sp:claimed:${roomId}`) === '1',
  markClaimed: (roomId: string) => write(`sp:claimed:${roomId}`, '1'),
  clearClaimed: (roomId: string) => write(`sp:claimed:${roomId}`, null),
};
