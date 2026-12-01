import { describe, expect, it, vi } from 'vitest';
import { computeRound, PokerRoom } from '@/lib/room';
import { MAX_PARTICIPANTS, type ClientMessage } from '@/lib/types';
import { FakeConnection } from './helpers';

function setup(votingMode: 'fibonacci' | 'tshirt' = 'fibonacci') {
  const room = new PokerRoom({ votingMode });
  const join = (name: string, asHost = false) => {
    const conn = new FakeConnection();
    room.handle(conn, { type: 'PLAYER_JOIN', roomId: room.id, name, hostKey: asHost ? room.hostKey : undefined });
    return conn;
  };
  const send = (conn: FakeConnection, message: ClientMessage) => room.handle(conn, message);
  return { room, join, send };
}

describe('PokerRoom', () => {
  it('generates a readable 6-char id and a 128-bit host key', () => {
    const room = new PokerRoom({ votingMode: 'fibonacci' });
    expect(room.id).toMatch(/^[a-hj-km-np-z2-9]{6}$/);
    expect(room.hostKey).toMatch(/^[0-9a-f]{32}$/);
  });

  describe('joining', () => {
    it('sends the full state to the newcomer and announces them to everyone else', () => {
      const { join } = setup();
      const host = join('Host', true);
      const ada = join('Ada');

      const state = ada.ofType('SESSION_STATE')[0];
      expect(state.state.participants.map((p) => p.name)).toEqual(['Host', 'Ada']);
      expect(host.ofType('PLAYER_JOIN').map((m) => m.participant.name)).toEqual(['Ada']);
      expect(ada.ofType('PLAYER_JOIN')).toHaveLength(0);
    });

    it('makes only the holder of the host key Scrum Master', () => {
      const { room, join } = setup();
      join('Host', true);
      const conn = new FakeConnection();
      room.handle(conn, { type: 'PLAYER_JOIN', roomId: room.id, name: 'Mallory', hostKey: 'guess' });
      const participants = room.publicState().participants;
      expect(participants.find((p) => p.name === 'Host')?.isScrumMaster).toBe(true);
      expect(participants.find((p) => p.name === 'Mallory')?.isScrumMaster).toBe(false);
    });

    it('falls back to "Anonymous" for blank names and caps long ones', () => {
      const { room, join } = setup();
      join('   ');
      join('n'.repeat(50));
      expect(room.publicState().participants.map((p) => p.name)).toEqual(['Anonymous', 'n'.repeat(24)]);
    });

    it('rejects joining twice on the same connection', () => {
      const { room, send, join } = setup();
      const ada = join('Ada');
      send(ada, { type: 'PLAYER_JOIN', roomId: room.id, name: 'Ada again' });
      expect(ada.last()).toMatchObject({ type: 'ERROR', code: 'BAD_MESSAGE' });
      expect(room.participantCount).toBe(1);
    });

    it('rejects joins once the room is full', () => {
      const { room, join } = setup();
      for (let i = 0; i < MAX_PARTICIPANTS; i++) {
        join(`p${i}`);
      }
      const late = join('late');
      expect(late.last()).toMatchObject({ type: 'ERROR', code: 'ROOM_FULL' });
      expect(room.participantCount).toBe(MAX_PARTICIPANTS);
    });

    it('removes a participant on leave and tells the others', () => {
      const { room, join } = setup();
      const host = join('Host', true);
      const ada = join('Ada');
      const adaId = ada.selfId();
      room.leave(ada);
      expect(room.participantCount).toBe(1);
      expect(host.last()).toEqual({ type: 'PLAYER_LEAVE', playerId: adaId });
      room.leave(ada); // idempotent
      expect(host.ofType('PLAYER_LEAVE')).toHaveLength(1);
    });
  });

  describe('voting', () => {
    it('never leaks vote values before the reveal', () => {
      const { join, send } = setup();
      const host = join('Host', true);
      const ada = join('Ada');
      send(ada, { type: 'VOTE', value: '8' });

      expect(host.last()).toEqual({ type: 'VOTE', playerId: ada.selfId() });
      const late = join('Late');
      const adaSeenByLate = late.ofType('SESSION_STATE')[0].state.participants.find((p) => p.name === 'Ada');
      expect(adaSeenByLate).toMatchObject({ hasVoted: true, vote: null });
      expect(JSON.stringify(host.messages)).not.toContain('"8"');
    });

    it('ignores cards that are not in the deck', () => {
      const { room, join, send } = setup('tshirt');
      const ada = join('Ada');
      send(ada, { type: 'VOTE', value: '5' });
      expect(room.publicState().participants[0].hasVoted).toBe(false);
      send(ada, { type: 'VOTE', value: 'XL' });
      expect(room.publicState().participants[0].hasVoted).toBe(true);
    });

    it('lets a participant change their vote until the reveal', () => {
      const { join, send } = setup();
      const host = join('Host', true);
      send(host, { type: 'VOTE', value: '3' });
      send(host, { type: 'VOTE', value: '5' });
      send(host, { type: 'REVEAL' });
      expect(host.ofType('REVEAL')[0].votes).toEqual({ [host.selfId()]: '5' });
      send(host, { type: 'VOTE', value: '13' }); // too late
      expect(host.ofType('VOTE')).toHaveLength(2);
    });
  });

  describe('Scrum Master actions', () => {
    it.each<ClientMessage>([
      { type: 'REVEAL' },
      { type: 'SET_STORY', story: 'x' },
      { type: 'NEXT_STORY', story: 'x' },
      { type: 'END_SESSION' },
    ])('forbids $type for regular participants', (message) => {
      const { room, join, send } = setup();
      join('Host', true);
      const ada = join('Ada');
      send(ada, { type: 'VOTE', value: '1' });
      send(ada, message);
      expect(ada.last()).toMatchObject({ type: 'ERROR', code: 'FORBIDDEN' });
      expect(room.ended).toBe(false);
      expect(room.revealed).toBe(false);
    });

    it('rejects actions from connections that never joined', () => {
      const { room } = setup();
      const stranger = new FakeConnection();
      room.handle(stranger, { type: 'VOTE', value: '1' });
      expect(stranger.last()).toMatchObject({ type: 'ERROR', code: 'NOT_FOUND' });
    });

    it('does not reveal an empty round', () => {
      const { room, join, send } = setup();
      const host = join('Host', true);
      send(host, { type: 'REVEAL' });
      expect(room.revealed).toBe(false);
      expect(host.ofType('REVEAL')).toHaveLength(0);
    });

    it('reveals votes, records the round and highlights consensus', () => {
      const { room, join, send } = setup();
      const host = join('Host', true);
      const ada = join('Ada');
      send(host, { type: 'SET_STORY', story: 'Login page' });
      send(host, { type: 'VOTE', value: '5' });
      send(ada, { type: 'VOTE', value: '5' });
      send(host, { type: 'REVEAL' });

      const reveal = ada.ofType('REVEAL')[0];
      expect(reveal.round).toEqual({
        story: 'Login page',
        votes: [
          { name: 'Host', vote: '5' },
          { name: 'Ada', vote: '5' },
        ],
        average: 5,
        consensus: true,
      });
      expect(room.history).toHaveLength(1);
      send(host, { type: 'REVEAL' }); // second reveal is a no-op
      expect(room.history).toHaveLength(1);
    });

    it('starts the next story with cleared votes', () => {
      const { room, join, send } = setup();
      const host = join('Host', true);
      send(host, { type: 'VOTE', value: '2' });
      send(host, { type: 'REVEAL' });
      send(host, { type: 'NEXT_STORY', story: 'Checkout' });

      expect(room.revealed).toBe(false);
      expect(room.story).toBe('Checkout');
      expect(room.publicState().participants[0]).toMatchObject({ hasVoted: false, vote: null });
      expect(host.last()).toEqual({ type: 'NEXT_STORY', story: 'Checkout' });
    });

    it('ends the session for everyone, closes connections and calls onEnded once', () => {
      const onEnded = vi.fn();
      const room = new PokerRoom({ votingMode: 'fibonacci' }, { onEnded });
      const host = new FakeConnection();
      const ada = new FakeConnection();
      room.handle(host, { type: 'PLAYER_JOIN', roomId: room.id, name: 'Host', hostKey: room.hostKey });
      room.handle(ada, { type: 'PLAYER_JOIN', roomId: room.id, name: 'Ada' });
      room.handle(host, { type: 'END_SESSION' });

      expect(ada.last()).toEqual({ type: 'SESSION_ENDED' });
      expect(host.closed && ada.closed).toBe(true);
      expect(onEnded).toHaveBeenCalledTimes(1);
      expect(room.ended).toBe(true);

      const late = new FakeConnection();
      room.handle(late, { type: 'PLAYER_JOIN', roomId: room.id, name: 'Late' });
      expect(late.last()).toMatchObject({ type: 'ERROR', code: 'NOT_FOUND' });
    });
  });

  it('notifies onChange and restores from a snapshot', () => {
    const onChange = vi.fn();
    const room = new PokerRoom({ votingMode: 'tshirt' }, { onChange });
    const host = new FakeConnection();
    room.handle(host, { type: 'PLAYER_JOIN', roomId: room.id, name: 'Host', hostKey: room.hostKey });
    room.handle(host, { type: 'SET_STORY', story: 'API' });
    room.handle(host, { type: 'VOTE', value: 'M' });
    room.handle(host, { type: 'REVEAL' });
    expect(onChange).toHaveBeenCalled();

    const restored = new PokerRoom(JSON.parse(JSON.stringify(room.snapshot())));
    expect(restored.snapshot()).toEqual(room.snapshot());
    expect(restored.participantCount).toBe(0);
    expect(restored.revealed).toBe(false);
  });
});

describe('computeRound', () => {
  const player = (name: string, vote: string | null) => ({ id: name, name, isScrumMaster: false, vote }) as never;

  it('averages numeric votes only, rounded to one decimal', () => {
    const round = computeRound('s', [player('a', '1'), player('b', '2'), player('c', '2'), player('d', '?')]);
    expect(round.average).toBe(1.7);
    expect(round.consensus).toBe(false);
  });

  it('has no average for t-shirt sizes and ignores non-voters', () => {
    const round = computeRound('s', [player('a', 'M'), player('b', 'M'), player('c', null)]);
    expect(round).toMatchObject({ average: null, consensus: true });
    expect(round.votes).toHaveLength(2);
  });

  it('needs at least two votes for consensus', () => {
    expect(computeRound('s', [player('a', '3')]).consensus).toBe(false);
  });
});
