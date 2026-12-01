import { describe, expect, it } from 'vitest';
import { decodeClientMessage, parseClientMessage } from '@/lib/protocol';
import { MAX_NAME_LENGTH, MAX_STORY_LENGTH } from '@/lib/types';

describe('parseClientMessage', () => {
  it.each([null, undefined, 42, 'VOTE', [], [{ type: 'VOTE', value: '1' }]])('rejects non-object %j', (raw) => {
    expect(parseClientMessage(raw)).toBeNull();
  });

  it('rejects unknown types', () => {
    expect(parseClientMessage({ type: 'HACK' })).toBeNull();
    expect(parseClientMessage({})).toBeNull();
  });

  it('accepts a valid join and trims/truncates the name', () => {
    const long = '  ' + 'x'.repeat(100);
    expect(parseClientMessage({ type: 'PLAYER_JOIN', roomId: 'abc234', name: long, hostKey: 'k' })).toEqual({
      type: 'PLAYER_JOIN',
      roomId: 'abc234',
      name: 'x'.repeat(MAX_NAME_LENGTH),
      hostKey: 'k',
    });
  });

  it('rejects joins with wrong field types', () => {
    expect(parseClientMessage({ type: 'PLAYER_JOIN', roomId: 'abc234' })).toBeNull();
    expect(parseClientMessage({ type: 'PLAYER_JOIN', roomId: 1, name: 'a' })).toBeNull();
    expect(parseClientMessage({ type: 'PLAYER_JOIN', roomId: 'abc234', name: { toString: 1 } })).toBeNull();
    expect(parseClientMessage({ type: 'PLAYER_JOIN', roomId: 'abc234', name: 'a', hostKey: 5 })).toBeNull();
  });

  it('treats a null hostKey as absent', () => {
    expect(parseClientMessage({ type: 'PLAYER_JOIN', roomId: 'r', name: 'a', hostKey: null })).toEqual({
      type: 'PLAYER_JOIN',
      roomId: 'r',
      name: 'a',
      hostKey: undefined,
    });
  });

  it('validates votes and stories', () => {
    expect(parseClientMessage({ type: 'VOTE', value: '5' })).toEqual({ type: 'VOTE', value: '5' });
    expect(parseClientMessage({ type: 'VOTE', value: 5 })).toBeNull();
    expect(parseClientMessage({ type: 'SET_STORY', story: 7 })).toBeNull();
    expect(parseClientMessage({ type: 'NEXT_STORY', story: 'y'.repeat(500) })).toEqual({
      type: 'NEXT_STORY',
      story: 'y'.repeat(MAX_STORY_LENGTH),
    });
  });

  it('drops extra fields', () => {
    expect(parseClientMessage({ type: 'REVEAL', evil: true })).toEqual({ type: 'REVEAL' });
  });
});

describe('decodeClientMessage', () => {
  it('returns null for invalid JSON', () => {
    expect(decodeClientMessage('{nope')).toBeNull();
    expect(decodeClientMessage('null')).toBeNull();
  });

  it('decodes a valid frame', () => {
    expect(decodeClientMessage('{"type":"END_SESSION"}')).toEqual({ type: 'END_SESSION' });
  });
});
