import { randomBytes } from 'node:crypto';
import type { CardValue, Participant, RoundResult, SessionState, VotingMode } from './types';

interface InternalParticipant {
  id: string;
  name: string;
  isScrumMaster: boolean;
  vote: CardValue | null;
}

export interface Session {
  id: string;
  /** Secret returned to the session creator; whoever presents it joins as Scrum Master. */
  hostKey: string;
  story: string;
  votingMode: VotingMode;
  revealed: boolean;
  ended: boolean;
  participants: Map<string, InternalParticipant>;
  history: RoundResult[];
  lastActivity: number;
}

const sessions = new Map<string, Session>();

// No 0/o/1/l/i to keep room codes easy to read aloud.
const ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function randomId(length: number): string {
  const bytes = randomBytes(length);
  let id = '';
  for (let i = 0; i < length; i++) {
    id += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
  }
  return id;
}

export function createSession(votingMode: VotingMode = 'fibonacci'): { id: string; hostKey: string } {
  let id = randomId(6);
  while (sessions.has(id)) {
    id = randomId(6);
  }
  const session: Session = {
    id,
    hostKey: randomBytes(16).toString('hex'),
    story: '',
    votingMode,
    revealed: false,
    ended: false,
    participants: new Map(),
    history: [],
    lastActivity: Date.now(),
  };
  sessions.set(id, session);
  return { id, hostKey: session.hostKey };
}

export function getSession(id: string): Session | undefined {
  return sessions.get(id);
}

export function deleteSession(id: string): void {
  sessions.delete(id);
}

export function touch(session: Session): void {
  session.lastActivity = Date.now();
}

export function addParticipant(session: Session, name: string, isScrumMaster: boolean): Participant {
  const participant: InternalParticipant = {
    id: randomId(10),
    name,
    isScrumMaster,
    vote: null,
  };
  session.participants.set(participant.id, participant);
  touch(session);
  return toPublicParticipant(participant, session.revealed);
}

export function removeParticipant(session: Session, playerId: string): void {
  session.participants.delete(playerId);
  touch(session);
}

export function setVote(session: Session, playerId: string, value: CardValue): void {
  const participant = session.participants.get(playerId);
  if (participant) {
    participant.vote = value;
    touch(session);
  }
}

export function clearVotes(session: Session): void {
  for (const participant of session.participants.values()) {
    participant.vote = null;
  }
}

export function toPublicParticipant(participant: InternalParticipant, revealed: boolean): Participant {
  return {
    id: participant.id,
    name: participant.name,
    isScrumMaster: participant.isScrumMaster,
    hasVoted: participant.vote !== null,
    vote: revealed ? participant.vote : null,
  };
}

export function toPublicState(session: Session): SessionState {
  return {
    id: session.id,
    story: session.story,
    votingMode: session.votingMode,
    revealed: session.revealed,
    ended: session.ended,
    participants: [...session.participants.values()].map((p) => toPublicParticipant(p, session.revealed)),
    history: session.history,
  };
}

// Sessions are memory-only; sweep abandoned ones so long-running servers don't leak.
const IDLE_TTL_MS = 2 * 60 * 60 * 1000;

setInterval(() => {
  const now = Date.now();
  for (const [id, session] of sessions) {
    const abandoned = session.participants.size === 0 && now - session.lastActivity > 10 * 60 * 1000;
    if (session.ended || abandoned || now - session.lastActivity > IDLE_TTL_MS) {
      sessions.delete(id);
    }
  }
}, 10 * 60 * 1000).unref();
