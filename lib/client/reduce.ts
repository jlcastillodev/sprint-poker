import type { ServerMessage, SessionState } from '../types';

/** Applies one server message to the client's copy of the room. Pure, so it is easy to test. */
export function reduceSessionState(prev: SessionState | null, message: ServerMessage): SessionState | null {
  if (message.type === 'SESSION_STATE') {
    return message.state;
  }
  if (!prev) {
    return prev;
  }

  switch (message.type) {
    case 'PLAYER_JOIN':
      if (prev.participants.some((p) => p.id === message.participant.id)) {
        return prev;
      }
      return { ...prev, participants: [...prev.participants, message.participant] };
    case 'PLAYER_LEAVE':
      return { ...prev, participants: prev.participants.filter((p) => p.id !== message.playerId) };
    case 'VOTE':
      return {
        ...prev,
        participants: prev.participants.map((p) => (p.id === message.playerId ? { ...p, hasVoted: true } : p)),
      };
    case 'STORY_CHANGED':
      return { ...prev, story: message.story };
    case 'REVEAL':
      return {
        ...prev,
        revealed: true,
        participants: prev.participants.map((p) => ({ ...p, vote: message.votes[p.id] ?? null })),
        history: [...prev.history, message.round],
      };
    case 'NEXT_STORY':
      return {
        ...prev,
        story: message.story,
        revealed: false,
        participants: prev.participants.map((p) => ({ ...p, hasVoted: false, vote: null })),
      };
    case 'SESSION_ENDED':
      return { ...prev, ended: true };
    case 'ERROR':
      return prev;
  }
}
