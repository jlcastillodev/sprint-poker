import type { WebSocket } from 'ws';
import {
  addParticipant,
  clearVotes,
  deleteSession,
  getSession,
  removeParticipant,
  setVote,
  toPublicParticipant,
  toPublicState,
  touch,
  type Session,
} from './session-store';
import { cardValuesForMode, type CardValue, type ClientMessage, type RoundResult, type ServerMessage } from './types';

interface SocketContext {
  sessionId: string;
  playerId: string;
}

const contexts = new Map<WebSocket, SocketContext>();
const roomSockets = new Map<string, Set<WebSocket>>();

function send(ws: WebSocket, message: ServerMessage): void {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(message));
  }
}

function broadcast(sessionId: string, message: ServerMessage, except?: WebSocket): void {
  for (const ws of roomSockets.get(sessionId) ?? []) {
    if (ws !== except) {
      send(ws, message);
    }
  }
}

function computeRound(session: Session): RoundResult {
  const cast = [...session.participants.values()].filter(
    (p): p is typeof p & { vote: CardValue } => p.vote !== null,
  );
  const numeric = cast.map((p) => Number(p.vote)).filter((n) => Number.isFinite(n));
  const average = numeric.length > 0 ? Math.round((numeric.reduce((a, b) => a + b, 0) / numeric.length) * 10) / 10 : null;
  return {
    story: session.story,
    votes: cast.map((p) => ({ name: p.name, vote: p.vote })),
    average,
    consensus: cast.length >= 2 && cast.every((p) => p.vote === cast[0].vote),
  };
}

export function handleConnection(ws: WebSocket): void {
  ws.on('message', (raw) => {
    let message: ClientMessage;
    try {
      message = JSON.parse(String(raw)) as ClientMessage;
    } catch {
      send(ws, { type: 'ERROR', code: 'BAD_MESSAGE', message: 'Malformed message' });
      return;
    }
    handleMessage(ws, message);
  });

  ws.on('close', () => handleClose(ws));
}

function handleMessage(ws: WebSocket, message: ClientMessage): void {
  if (message.type === 'PLAYER_JOIN') {
    handleJoin(ws, message);
    return;
  }

  const context = contexts.get(ws);
  const session = context ? getSession(context.sessionId) : undefined;
  if (!context || !session || session.ended) {
    send(ws, { type: 'ERROR', code: 'NOT_FOUND', message: 'Session not found' });
    return;
  }

  const self = session.participants.get(context.playerId);
  const requiresScrumMaster = message.type !== 'VOTE';
  if (requiresScrumMaster && !self?.isScrumMaster) {
    send(ws, { type: 'ERROR', code: 'FORBIDDEN', message: 'Only the Scrum Master can do that' });
    return;
  }

  switch (message.type) {
    case 'VOTE': {
      if (session.revealed || !cardValuesForMode(session.votingMode).includes(message.value)) {
        return;
      }
      setVote(session, context.playerId, message.value);
      broadcast(session.id, { type: 'VOTE', playerId: context.playerId });
      break;
    }
    case 'SET_STORY': {
      session.story = message.story;
      touch(session);
      broadcast(session.id, { type: 'STORY_CHANGED', story: message.story });
      break;
    }
    case 'REVEAL': {
      const anyVotes = [...session.participants.values()].some((p) => p.vote !== null);
      if (session.revealed || !anyVotes) {
        return;
      }
      session.revealed = true;
      touch(session);
      const round = computeRound(session);
      session.history.push(round);
      const votes: Record<string, CardValue> = {};
      for (const p of session.participants.values()) {
        if (p.vote !== null) {
          votes[p.id] = p.vote;
        }
      }
      broadcast(session.id, { type: 'REVEAL', round, votes });
      break;
    }
    case 'NEXT_STORY': {
      clearVotes(session);
      session.revealed = false;
      session.story = message.story;
      touch(session);
      broadcast(session.id, { type: 'NEXT_STORY', story: message.story });
      break;
    }
    case 'END_SESSION': {
      // An unrevealed round in progress is discarded on purpose: it was never estimated.
      session.ended = true;
      broadcast(session.id, { type: 'SESSION_ENDED' });
      for (const socket of roomSockets.get(session.id) ?? []) {
        contexts.delete(socket);
        socket.close();
      }
      roomSockets.delete(session.id);
      deleteSession(session.id);
      break;
    }
  }
}

function handleJoin(ws: WebSocket, message: Extract<ClientMessage, { type: 'PLAYER_JOIN' }>): void {
  if (contexts.has(ws)) {
    send(ws, { type: 'ERROR', code: 'BAD_MESSAGE', message: 'Already joined' });
    return;
  }

  const session = getSession(message.roomId);
  if (!session || session.ended) {
    send(ws, { type: 'ERROR', code: 'NOT_FOUND', message: 'Session not found' });
    return;
  }

  const name = message.name.trim().slice(0, 24) || 'Anonymous';
  const isScrumMaster = message.hostKey !== undefined && message.hostKey === session.hostKey;
  const participant = addParticipant(session, name, isScrumMaster);

  contexts.set(ws, { sessionId: session.id, playerId: participant.id });
  let sockets = roomSockets.get(session.id);
  if (!sockets) {
    sockets = new Set();
    roomSockets.set(session.id, sockets);
  }
  sockets.add(ws);

  send(ws, { type: 'SESSION_STATE', state: toPublicState(session), selfId: participant.id });
  broadcast(session.id, { type: 'PLAYER_JOIN', participant }, ws);
}

function handleClose(ws: WebSocket): void {
  const context = contexts.get(ws);
  if (!context) {
    return;
  }
  contexts.delete(ws);

  const sockets = roomSockets.get(context.sessionId);
  sockets?.delete(ws);
  if (sockets?.size === 0) {
    roomSockets.delete(context.sessionId);
  }

  const session = getSession(context.sessionId);
  if (session && !session.ended) {
    removeParticipant(session, context.playerId);
    broadcast(context.sessionId, { type: 'PLAYER_LEAVE', playerId: context.playerId });
  }
}
