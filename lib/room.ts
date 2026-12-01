import { randomId, randomToken } from './random';
import {
  MAX_NAME_LENGTH,
  MAX_PARTICIPANTS,
  cardValuesForMode,
  type CardValue,
  type ClientMessage,
  type ErrorCode,
  type Participant,
  type RoundResult,
  type ServerMessage,
  type SessionState,
  type VotingMode,
} from './types';

/**
 * One end of a client link, whatever carries it (a WebSocket on the Node server,
 * a WebRTC data channel in peer-to-peer mode, or an in-memory loopback for the host).
 */
export interface Connection {
  send(message: ServerMessage): void;
  close(): void;
}

interface Player {
  id: string;
  name: string;
  isScrumMaster: boolean;
  vote: CardValue | null;
}

/** The part of a room worth keeping across a host page reload in peer-to-peer mode. */
export interface RoomSnapshot {
  id: string;
  hostKey: string;
  votingMode: VotingMode;
  story: string;
  history: RoundResult[];
}

export interface RoomOptions {
  /** Called once, after the Scrum Master ended the session and every client was told. */
  onEnded?: (room: PokerRoom) => void;
  /** Called after any change to the room state. */
  onChange?: (room: PokerRoom) => void;
}

export function computeRound(story: string, players: Iterable<Player>): RoundResult {
  const cast = [...players].filter((p): p is Player & { vote: CardValue } => p.vote !== null);
  const numeric = cast.map((p) => Number(p.vote)).filter((n) => Number.isFinite(n));
  const average =
    numeric.length > 0 ? Math.round((numeric.reduce((a, b) => a + b, 0) / numeric.length) * 10) / 10 : null;
  return {
    story,
    votes: cast.map((p) => ({ name: p.name, vote: p.vote })),
    average,
    consensus: cast.length >= 2 && cast.every((p) => p.vote === cast[0].vote),
  };
}

function error(code: ErrorCode, message: string): ServerMessage {
  return { type: 'ERROR', code, message };
}

/**
 * All planning poker rules live here. The class knows nothing about networking:
 * callers hand it a Connection plus an already validated ClientMessage.
 */
export class PokerRoom {
  readonly id: string;
  readonly hostKey: string;
  readonly votingMode: VotingMode;
  story: string;
  revealed = false;
  ended = false;
  history: RoundResult[];
  lastActivity = Date.now();

  private readonly players = new Map<string, Player>();
  private readonly connections = new Map<Connection, string>();
  private readonly options: RoomOptions;

  constructor(init: Partial<RoomSnapshot> & { votingMode: VotingMode }, options: RoomOptions = {}) {
    this.id = init.id ?? randomId(6);
    this.hostKey = init.hostKey ?? randomToken();
    this.votingMode = init.votingMode;
    this.story = init.story ?? '';
    this.history = init.history ? [...init.history] : [];
    this.options = options;
  }

  /** Whether this connection has successfully joined. */
  has(conn: Connection): boolean {
    return this.connections.has(conn);
  }

  get participantCount(): number {
    return this.players.size;
  }

  snapshot(): RoomSnapshot {
    return {
      id: this.id,
      hostKey: this.hostKey,
      votingMode: this.votingMode,
      story: this.story,
      history: [...this.history],
    };
  }

  publicState(): SessionState {
    return {
      id: this.id,
      story: this.story,
      votingMode: this.votingMode,
      revealed: this.revealed,
      ended: this.ended,
      participants: [...this.players.values()].map((p) => this.toPublic(p)),
      // Copy: callers (e.g. an in-memory loopback) must never alias internal state.
      history: [...this.history],
    };
  }

  handle(conn: Connection, message: ClientMessage): void {
    if (message.type === 'PLAYER_JOIN') {
      this.join(conn, message.name, message.hostKey);
      return;
    }

    const playerId = this.connections.get(conn);
    const self = playerId ? this.players.get(playerId) : undefined;
    if (!self || this.ended) {
      conn.send(error('NOT_FOUND', 'Session not found'));
      return;
    }
    if (message.type !== 'VOTE' && !self.isScrumMaster) {
      conn.send(error('FORBIDDEN', 'Only the Scrum Master can do that'));
      return;
    }

    switch (message.type) {
      case 'VOTE': {
        if (this.revealed || !cardValuesForMode(this.votingMode).includes(message.value)) {
          return;
        }
        self.vote = message.value;
        this.changed();
        this.broadcast({ type: 'VOTE', playerId: self.id });
        break;
      }
      case 'SET_STORY': {
        this.story = message.story;
        this.changed();
        this.broadcast({ type: 'STORY_CHANGED', story: message.story });
        break;
      }
      case 'REVEAL': {
        const anyVotes = [...this.players.values()].some((p) => p.vote !== null);
        if (this.revealed || !anyVotes) {
          return;
        }
        this.revealed = true;
        const round = computeRound(this.story, this.players.values());
        this.history.push(round);
        const votes: Record<string, CardValue> = {};
        for (const p of this.players.values()) {
          if (p.vote !== null) {
            votes[p.id] = p.vote;
          }
        }
        this.changed();
        this.broadcast({ type: 'REVEAL', round, votes });
        break;
      }
      case 'NEXT_STORY': {
        for (const p of this.players.values()) {
          p.vote = null;
        }
        this.revealed = false;
        this.story = message.story;
        this.changed();
        this.broadcast({ type: 'NEXT_STORY', story: message.story });
        break;
      }
      case 'END_SESSION': {
        // An unrevealed round in progress is discarded on purpose: it was never estimated.
        this.ended = true;
        this.broadcast({ type: 'SESSION_ENDED' });
        const connections = [...this.connections.keys()];
        this.connections.clear();
        this.players.clear();
        for (const c of connections) {
          c.close();
        }
        this.changed();
        this.options.onEnded?.(this);
        break;
      }
    }
  }

  leave(conn: Connection): void {
    const playerId = this.connections.get(conn);
    if (!playerId) {
      return;
    }
    this.connections.delete(conn);
    this.players.delete(playerId);
    this.changed();
    this.broadcast({ type: 'PLAYER_LEAVE', playerId });
  }

  private join(conn: Connection, rawName: string, hostKey: string | undefined): void {
    if (this.ended) {
      conn.send(error('NOT_FOUND', 'Session not found'));
      return;
    }
    if (this.connections.has(conn)) {
      conn.send(error('BAD_MESSAGE', 'Already joined'));
      return;
    }
    if (this.players.size >= MAX_PARTICIPANTS) {
      conn.send(error('ROOM_FULL', 'This session is full'));
      return;
    }

    const player: Player = {
      id: randomId(10),
      name: rawName.trim().slice(0, MAX_NAME_LENGTH) || 'Anonymous',
      isScrumMaster: hostKey !== undefined && hostKey === this.hostKey,
      vote: null,
    };
    this.players.set(player.id, player);
    this.connections.set(conn, player.id);
    this.changed();

    conn.send({ type: 'SESSION_STATE', state: this.publicState(), selfId: player.id });
    this.broadcast({ type: 'PLAYER_JOIN', participant: this.toPublic(player) }, conn);
  }

  private toPublic(player: Player): Participant {
    return {
      id: player.id,
      name: player.name,
      isScrumMaster: player.isScrumMaster,
      hasVoted: player.vote !== null,
      vote: this.revealed ? player.vote : null,
    };
  }

  private broadcast(message: ServerMessage, except?: Connection): void {
    for (const conn of this.connections.keys()) {
      if (conn !== except) {
        conn.send(message);
      }
    }
  }

  private changed(): void {
    this.lastActivity = Date.now();
    this.options.onChange?.(this);
  }
}
