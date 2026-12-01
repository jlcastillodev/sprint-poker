import { describe, expect, it } from 'vitest';
import { reduceSessionState } from '@/lib/client/reduce';
import { PokerRoom } from '@/lib/room';
import type { SessionState } from '@/lib/types';
import { FakeConnection } from './helpers';

/** Replays everything a connection received through the client reducer. */
function clientView(conn: FakeConnection): SessionState | null {
  return conn.messages.reduce<SessionState | null>(reduceSessionState, null);
}

describe('reduceSessionState', () => {
  it('ignores incremental messages before the initial state', () => {
    expect(reduceSessionState(null, { type: 'STORY_CHANGED', story: 'x' })).toBeNull();
  });

  it('keeps every client in sync with the room through a full round', () => {
    const room = new PokerRoom({ votingMode: 'fibonacci' });
    const host = new FakeConnection();
    const ada = new FakeConnection();
    const bob = new FakeConnection();
    room.handle(host, { type: 'PLAYER_JOIN', roomId: room.id, name: 'Host', hostKey: room.hostKey });
    room.handle(ada, { type: 'PLAYER_JOIN', roomId: room.id, name: 'Ada' });

    room.handle(host, { type: 'SET_STORY', story: 'Search' });
    room.handle(ada, { type: 'VOTE', value: '3' });
    room.handle(bob, { type: 'PLAYER_JOIN', roomId: room.id, name: 'Bob' });
    room.handle(bob, { type: 'VOTE', value: '8' });
    room.handle(host, { type: 'VOTE', value: '3' });

    // Mid-round: the reducer must match the redacted public state exactly.
    for (const conn of [host, ada, bob]) {
      expect(clientView(conn)).toEqual(room.publicState());
    }

    room.handle(host, { type: 'REVEAL' });
    for (const conn of [host, ada, bob]) {
      expect(clientView(conn)).toEqual(room.publicState());
    }

    room.leave(bob);
    room.handle(host, { type: 'NEXT_STORY', story: 'Filters' });
    for (const conn of [host, ada]) {
      expect(clientView(conn)).toEqual(room.publicState());
    }
  });

  it('does not duplicate a participant announced twice', () => {
    const state: SessionState = {
      id: 'abc234',
      story: '',
      votingMode: 'fibonacci',
      revealed: false,
      ended: false,
      participants: [{ id: 'p1', name: 'Ada', isScrumMaster: false, hasVoted: false, vote: null }],
      history: [],
    };
    const next = reduceSessionState(state, { type: 'PLAYER_JOIN', participant: state.participants[0] });
    expect(next).toBe(state);
  });

  it('marks the session as ended', () => {
    const room = new PokerRoom({ votingMode: 'fibonacci' });
    const host = new FakeConnection();
    room.handle(host, { type: 'PLAYER_JOIN', roomId: room.id, name: 'Host', hostKey: room.hostKey });
    room.handle(host, { type: 'END_SESSION' });
    expect(clientView(host)?.ended).toBe(true);
  });
});
