import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RoomSnapshot } from '@/lib/room';

type Handler = (arg?: unknown) => void;

/** Stands in for a PeerJS Peer: the test decides what the broker answers. */
class FakePeer {
  static instances: FakePeer[] = [];
  handlers = new Map<string, Handler>();
  destroyed = false;
  disconnected = false;

  constructor(public id: string) {
    FakePeer.instances.push(this);
  }

  on(event: string, handler: Handler) {
    this.handlers.set(event, handler);
    return this;
  }

  emit(event: string, arg?: unknown) {
    this.handlers.get(event)?.(arg);
  }

  destroy() {
    this.destroyed = true;
  }

  reconnect() {}
}

vi.mock('peerjs', () => ({ Peer: FakePeer }));

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: () => null,
    get length() {
      return data.size;
    },
  };
}

const snapshot: RoomSnapshot = {
  id: 'abc234',
  hostKey: 'k'.repeat(32),
  votingMode: 'fibonacci',
  story: 'Login page',
  history: [{ story: 'Signup', votes: [], average: null, consensus: false }],
};

function events() {
  return { open: vi.fn(), message: vi.fn(), close: vi.fn(), offline: vi.fn(), moved: vi.fn() };
}

/** Lets the dynamic import('peerjs') resolve and the Peer be constructed. */
async function nextPeer(): Promise<FakePeer> {
  const count = FakePeer.instances.length;
  await vi.waitFor(() => expect(FakePeer.instances.length).toBeGreaterThan(count));
  return FakePeer.instances[FakePeer.instances.length - 1];
}

let store: Storage;

beforeEach(() => {
  FakePeer.instances = [];
  store = memoryStorage();
  vi.stubGlobal('sessionStorage', store);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('shouldRelocate', async () => {
  const { shouldRelocate, ID_TAKEN_GRACE_MS } = await import('@/lib/client/peer-transport');

  it('moves at once when the id was never held', () => {
    expect(shouldRelocate(false, 1000, 1000)).toBe(true);
  });

  it('waits out the grace period when the id was held before (reload)', () => {
    expect(shouldRelocate(true, 1000, 1000 + ID_TAKEN_GRACE_MS - 1)).toBe(false);
    expect(shouldRelocate(true, 1000, 1000 + ID_TAKEN_GRACE_MS)).toBe(true);
  });
});

describe('relocateRoom', () => {
  it('moves the snapshot and host key to a fresh id', async () => {
    const { relocateRoom } = await import('@/lib/client/peer-transport');
    const { storage } = await import('@/lib/client/storage');
    storage.setSnapshot(snapshot);
    storage.setHostKey(snapshot.id, snapshot.hostKey);
    storage.markClaimed(snapshot.id);

    const moved = relocateRoom(snapshot);

    expect(moved.id).not.toBe(snapshot.id);
    expect(moved).toEqual({ ...snapshot, id: moved.id });
    expect(storage.getSnapshot(moved.id)).toEqual(moved);
    expect(storage.getHostKey(moved.id)).toBe(snapshot.hostKey);
    expect(storage.getSnapshot(snapshot.id)).toBeNull();
    expect(storage.wasClaimed(snapshot.id)).toBe(false);
  });
});

describe('createPeerHostTransport', () => {
  it('relocates a new room whose id is already taken on the broker', async () => {
    const { createPeerHostTransport, peerIdFor } = await import('@/lib/client/peer-transport');
    const { storage } = await import('@/lib/client/storage');
    storage.setSnapshot(snapshot);
    const ev = events();
    createPeerHostTransport(snapshot, ev);

    const peer = await nextPeer();
    expect(peer.id).toBe(peerIdFor(snapshot.id));
    peer.emit('error', { type: 'unavailable-id' });

    expect(peer.destroyed).toBe(true);
    expect(ev.moved).toHaveBeenCalledTimes(1);
    const newId = ev.moved.mock.calls[0][0] as string;
    expect(newId).not.toBe(snapshot.id);
    expect(storage.getSnapshot(newId)).toMatchObject({ story: 'Login page', history: snapshot.history });
  });

  it('keeps retrying the same id after a reload, then relocates once the grace period ends', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'Date'] });
    const { createPeerHostTransport, peerIdFor, ID_TAKEN_GRACE_MS } = await import('@/lib/client/peer-transport');
    const { storage } = await import('@/lib/client/storage');
    storage.setSnapshot(snapshot);
    storage.markClaimed(snapshot.id);
    const ev = events();
    const transport = createPeerHostTransport(snapshot, ev);
    const start = Date.now();

    let peer = await nextPeer();
    peer.emit('error', { type: 'unavailable-id' });
    expect(ev.moved).not.toHaveBeenCalled();
    expect(ev.offline).toHaveBeenLastCalledWith(true);

    // Retries reuse the same id until the broker has had time to drop the old one.
    let retries = 0;
    while (!ev.moved.mock.calls.length && Date.now() - start <= ID_TAKEN_GRACE_MS + 20_000) {
      await vi.advanceTimersToNextTimerAsync();
      if (FakePeer.instances.at(-1) !== peer) {
        retries += 1;
        if (Date.now() - start < ID_TAKEN_GRACE_MS) {
          expect(ev.moved).not.toHaveBeenCalled();
        }
        peer = FakePeer.instances.at(-1)!;
        expect(peer.id).toBe(peerIdFor(snapshot.id));
        peer.emit('error', { type: 'unavailable-id' });
      }
    }
    expect(retries).toBeGreaterThan(1);
    expect(ev.moved).toHaveBeenCalledTimes(1);
    expect(Date.now() - start).toBeGreaterThanOrEqual(ID_TAKEN_GRACE_MS);
    transport.close();
  });

  it('marks the id as held once the broker accepts it', async () => {
    const { createPeerHostTransport } = await import('@/lib/client/peer-transport');
    const { storage } = await import('@/lib/client/storage');
    storage.setSnapshot(snapshot);
    const ev = events();
    const transport = createPeerHostTransport(snapshot, ev);

    const peer = await nextPeer();
    peer.emit('open');
    expect(storage.wasClaimed(snapshot.id)).toBe(true);
    expect(ev.offline).toHaveBeenLastCalledWith(false);
    transport.close();
  });
});
