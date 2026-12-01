import { PokerRoom } from './room';
import type { VotingMode } from './types';

// Server mode only: every room lives in this process's memory.
const sessions = new Map<string, PokerRoom>();

/** Hard cap so a flood of POST /api/session cannot exhaust memory. */
export const MAX_SESSIONS = 5000;

const IDLE_TTL_MS = 2 * 60 * 60 * 1000;
const EMPTY_TTL_MS = 10 * 60 * 1000;

export function createSession(votingMode: VotingMode = 'fibonacci'): { id: string; hostKey: string } | null {
  if (sessions.size >= MAX_SESSIONS) {
    sweepSessions();
    if (sessions.size >= MAX_SESSIONS) {
      return null;
    }
  }
  let room = new PokerRoom({ votingMode }, { onEnded: (r) => sessions.delete(r.id) });
  while (sessions.has(room.id)) {
    room = new PokerRoom({ votingMode }, { onEnded: (r) => sessions.delete(r.id) });
  }
  sessions.set(room.id, room);
  return { id: room.id, hostKey: room.hostKey };
}

export function getSession(id: string): PokerRoom | undefined {
  return sessions.get(id);
}

export function sessionCount(): number {
  return sessions.size;
}

export function clearSessions(): void {
  sessions.clear();
}

/** Drops ended, abandoned (empty for 10 min) and idle (2 h) sessions. */
export function sweepSessions(now = Date.now()): void {
  for (const [id, room] of sessions) {
    const idle = now - room.lastActivity;
    const abandoned = room.participantCount === 0 && idle > EMPTY_TTL_MS;
    if (room.ended || abandoned || idle > IDLE_TTL_MS) {
      sessions.delete(id);
    }
  }
}

export function startSweeper(): NodeJS.Timeout {
  return setInterval(() => sweepSessions(), EMPTY_TTL_MS).unref();
}
