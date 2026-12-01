import { afterEach, describe, expect, it, vi } from 'vitest';

function fakeStorage(broken: boolean): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (broken) {
        throw new DOMException('QuotaExceededError');
      }
      data.set(k, v);
    },
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: () => null,
    get length() {
      return data.size;
    },
  };
}

async function loadP2P() {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_TRANSPORT', 'p2p');
  return import('@/lib/client/create-session');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('createSession (peer-to-peer)', () => {
  it('stores a host snapshot and key for the new room', async () => {
    const storage = fakeStorage(false);
    vi.stubGlobal('sessionStorage', storage);
    const { createSession } = await loadP2P();
    const { id } = await createSession('tshirt');
    expect(JSON.parse(storage.getItem(`sp:room:${id}`)!)).toMatchObject({ id, votingMode: 'tshirt' });
    expect(storage.getItem(`sp:host:${id}`)).toMatch(/^[0-9a-f]{32}$/);
  });

  it('fails loudly when sessionStorage cannot be written', async () => {
    vi.stubGlobal('sessionStorage', fakeStorage(true));
    const { createSession } = await loadP2P();
    await expect(createSession('fibonacci')).rejects.toThrow();
  });
});
