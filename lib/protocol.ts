import { MAX_NAME_LENGTH, MAX_STORY_LENGTH, type CardValue, type ClientMessage } from './types';

/**
 * Validates an untrusted, already JSON-decoded value coming from a client.
 * Returns null for anything that is not a well-formed ClientMessage, so the
 * room logic never has to deal with wrong types.
 */
export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null;
  }
  const m = raw as Record<string, unknown>;

  switch (m.type) {
    case 'PLAYER_JOIN': {
      if (typeof m.roomId !== 'string' || typeof m.name !== 'string') {
        return null;
      }
      if (m.hostKey !== undefined && m.hostKey !== null && typeof m.hostKey !== 'string') {
        return null;
      }
      return {
        type: 'PLAYER_JOIN',
        roomId: m.roomId,
        name: m.name.trim().slice(0, MAX_NAME_LENGTH),
        hostKey: typeof m.hostKey === 'string' ? m.hostKey : undefined,
      };
    }
    case 'VOTE':
      // Whether the value belongs to the room's deck is checked by the room.
      return typeof m.value === 'string' ? { type: 'VOTE', value: m.value as CardValue } : null;
    case 'SET_STORY':
    case 'NEXT_STORY':
      return typeof m.story === 'string' ? { type: m.type, story: m.story.slice(0, MAX_STORY_LENGTH) } : null;
    case 'REVEAL':
    case 'END_SESSION':
      return { type: m.type };
    default:
      return null;
  }
}

/** Parses a raw text frame. Returns null on invalid JSON or an invalid message. */
export function decodeClientMessage(text: string): ClientMessage | null {
  try {
    return parseClientMessage(JSON.parse(text));
  } catch {
    return null;
  }
}
