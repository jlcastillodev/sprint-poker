'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { reduceSessionState } from '@/lib/client/reduce';
import { createTransport, type Transport } from '@/lib/client/transport';
import type { CardValue, ClientMessage, ServerMessage, SessionState } from '@/lib/types';

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting';

/** Why the room can't be used at all; once set we stop reconnecting. */
export type FatalError = 'not-found' | 'unreachable' | 'full';

export interface Room {
  state: SessionState | null;
  selfId: string | null;
  myVote: CardValue | null;
  status: ConnectionStatus;
  fatalError: FatalError | null;
  /** Peer-to-peer host only: the room moved to this id because its old one was taken. */
  movedTo: string | null;
  join: (name: string, hostKey?: string) => void;
  vote: (value: CardValue) => void;
  setStory: (story: string) => void;
  reveal: () => void;
  nextStory: (story: string) => void;
  endSession: () => void;
}

const RETRY_DELAY_MS = 2000;
/**
 * A peer-to-peer host reloading its tab is missing from the broker until it
 * reclaims its id, which can take a while; only give up after this long.
 */
const NOT_FOUND_GRACE_MS = 60_000;
/** Each attempt already waits CONNECT_TIMEOUT_MS before reporting unreachable. */
const MAX_UNREACHABLE_ATTEMPTS = 2;

export function useRoom(roomId: string): Room {
  const [state, setState] = useState<SessionState | null>(null);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [myVote, setMyVote] = useState<CardValue | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [fatalError, setFatalError] = useState<FatalError | null>(null);
  const [movedTo, setMovedTo] = useState<string | null>(null);

  const transportRef = useRef<Transport | null>(null);
  const joinArgsRef = useRef<{ name: string; hostKey?: string } | null>(null);
  // Once stopped (unmount, session ended, fatal error) we never auto-reconnect.
  const stoppedRef = useRef(false);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Reset whenever a join succeeds; tracked per reason so one kind of failure
  // never counts toward another's limit.
  const notFoundSinceRef = useRef<number | null>(null);
  const unreachableRef = useRef(0);
  // Peer-to-peer host only: guests can't reach us right now.
  const offlineRef = useRef(false);

  const send = useCallback((message: ClientMessage) => {
    transportRef.current?.send(message);
  }, []);

  const stop = useCallback((error: FatalError | null) => {
    stoppedRef.current = true;
    if (error) {
      setFatalError(error);
    }
    transportRef.current?.close();
    transportRef.current = null;
  }, []);

  const applyMessage = useCallback(
    (message: ServerMessage) => {
      switch (message.type) {
        case 'SESSION_STATE':
          notFoundSinceRef.current = null;
          unreachableRef.current = 0;
          setSelfId(message.selfId);
          // A (re)join starts with no vote on the server side.
          setMyVote(null);
          setStatus(offlineRef.current ? 'reconnecting' : 'connected');
          break;
        case 'NEXT_STORY':
          setMyVote(null);
          break;
        case 'SESSION_ENDED':
          stoppedRef.current = true;
          break;
        case 'ERROR':
          if (message.code === 'NOT_FOUND') {
            stop('not-found');
          } else if (message.code === 'ROOM_FULL') {
            stop('full');
          }
          break;
      }
      setState((prev) => reduceSessionState(prev, message));
    },
    [stop],
  );

  const connect = useCallback(() => {
    const args = joinArgsRef.current;
    if (!args || stoppedRef.current) {
      return;
    }
    transportRef.current?.close();
    setStatus((prev) => (prev === 'idle' || prev === 'connecting' ? 'connecting' : 'reconnecting'));

    const transport: Transport = createTransport(roomId, {
      open: () => {
        if (transportRef.current === transport) {
          transport.send({ type: 'PLAYER_JOIN', roomId, name: args.name, hostKey: args.hostKey });
        }
      },
      message: (message) => {
        if (transportRef.current === transport) {
          applyMessage(message);
        }
      },
      close: (reason) => {
        if (transportRef.current !== transport || stoppedRef.current) {
          return;
        }
        if (reason === 'not-found') {
          notFoundSinceRef.current ??= Date.now();
          if (Date.now() - notFoundSinceRef.current >= NOT_FOUND_GRACE_MS) {
            stop('not-found');
            return;
          }
        } else if (reason === 'unreachable') {
          unreachableRef.current += 1;
          if (unreachableRef.current >= MAX_UNREACHABLE_ATTEMPTS) {
            stop('unreachable');
            return;
          }
        }
        setStatus((prev) => (prev === 'connected' || prev === 'reconnecting' ? 'reconnecting' : 'connecting'));
        retryRef.current = setTimeout(connect, RETRY_DELAY_MS);
      },
      offline: (isOffline) => {
        if (transportRef.current === transport && !stoppedRef.current) {
          offlineRef.current = isOffline;
          // Before the loopback join lands, SESSION_STATE picks the status up from the ref.
          setStatus((prev) => (prev === 'idle' || prev === 'connecting' ? prev : isOffline ? 'reconnecting' : 'connected'));
        }
      },
      moved: (newRoomId) => {
        if (transportRef.current === transport && !stoppedRef.current) {
          stop(null);
          setMovedTo(newRoomId);
        }
      },
    });
    transportRef.current = transport;
  }, [roomId, applyMessage, stop]);

  const join = useCallback(
    (name: string, hostKey?: string) => {
      joinArgsRef.current = { name, hostKey };
      stoppedRef.current = false;
      notFoundSinceRef.current = null;
      unreachableRef.current = 0;
      connect();
    },
    [connect],
  );

  useEffect(
    () => () => {
      stoppedRef.current = true;
      if (retryRef.current) {
        clearTimeout(retryRef.current);
      }
      transportRef.current?.close();
      transportRef.current = null;
    },
    [],
  );

  const vote = useCallback(
    (value: CardValue) => {
      setMyVote(value);
      navigator.vibrate?.(50);
      send({ type: 'VOTE', value });
    },
    [send],
  );

  const setStory = useCallback((story: string) => send({ type: 'SET_STORY', story }), [send]);
  const reveal = useCallback(() => send({ type: 'REVEAL' }), [send]);
  const nextStory = useCallback((story: string) => send({ type: 'NEXT_STORY', story }), [send]);
  const endSession = useCallback(() => send({ type: 'END_SESSION' }), [send]);

  return { state, selfId, myVote, status, fatalError, movedTo, join, vote, setStory, reveal, nextStory, endSession };
}
