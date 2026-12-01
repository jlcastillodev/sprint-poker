export const CARD_VALUES = ['1', '2', '3', '5', '8', '13', '21', '?', '☕'] as const;
export const TSHIRT_VALUES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '?', '☕'] as const;

export type VotingMode = 'fibonacci' | 'tshirt';

export const MAX_NAME_LENGTH = 24;
export const MAX_STORY_LENGTH = 120;
export const MAX_PARTICIPANTS = 100;

export type CardValue = (typeof CARD_VALUES)[number] | (typeof TSHIRT_VALUES)[number];

export function cardValuesForMode(mode: VotingMode): readonly CardValue[] {
  return mode === 'tshirt' ? TSHIRT_VALUES : CARD_VALUES;
}

export interface Participant {
  id: string;
  name: string;
  isScrumMaster: boolean;
  hasVoted: boolean;
  /** Redacted (null) on the wire until the round is revealed. */
  vote: CardValue | null;
}

export interface RoundResult {
  story: string;
  votes: { name: string; vote: CardValue }[];
  /** Mean of the numeric votes, null if nobody picked a number. */
  average: number | null;
  consensus: boolean;
}

export interface SessionState {
  id: string;
  story: string;
  votingMode: VotingMode;
  revealed: boolean;
  ended: boolean;
  participants: Participant[];
  history: RoundResult[];
}

export type ClientMessage =
  | { type: 'PLAYER_JOIN'; roomId: string; name: string; hostKey?: string }
  | { type: 'VOTE'; value: CardValue }
  | { type: 'SET_STORY'; story: string }
  | { type: 'REVEAL' }
  | { type: 'NEXT_STORY'; story: string }
  | { type: 'END_SESSION' };

export type ServerMessage =
  | { type: 'SESSION_STATE'; state: SessionState; selfId: string }
  | { type: 'PLAYER_JOIN'; participant: Participant }
  | { type: 'PLAYER_LEAVE'; playerId: string }
  | { type: 'VOTE'; playerId: string }
  | { type: 'STORY_CHANGED'; story: string }
  | { type: 'REVEAL'; round: RoundResult; votes: Record<string, CardValue> }
  | { type: 'NEXT_STORY'; story: string }
  | { type: 'SESSION_ENDED' }
  | { type: 'ERROR'; code: ErrorCode; message: string };

export type ErrorCode = 'NOT_FOUND' | 'FORBIDDEN' | 'BAD_MESSAGE' | 'ROOM_FULL';
