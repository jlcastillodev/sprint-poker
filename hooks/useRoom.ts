'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CardValue, ClientMessage, ServerMessage, SessionState } from '@/lib/types';

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting';

export interface Room {
  state: SessionState | null;
  selfId: string | null;
  myVote: CardValue | null;
  status: ConnectionStatus;
  fatalError: string | null;
  join: (name: string, hostKey?: string) => void;
  vote: (value: CardValue) => void;
  setStory: (story: string) => void;
  reveal: () => void;
  nextStory: (story: string) => void;
  endSession: () => void;
}

const RETRY_DELAY_MS = 2000;

export function useRoom(roomId: string): Room {
  const [state, setState] = useState<SessionState | null>(null);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [myVote, setMyVote] = useState<CardValue | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [fatalError, setFatalError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const joinArgsRef = useRef<{ name: string; hostKey?: string } | null>(null);
  // Once stopped (unmount, session ended, fatal error) we never auto-reconnect.
  const stoppedRef = useRef(false);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const send = useCallback((message: ClientMessage) => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
    }
  }, []);

  const applyMessage = useCallback((message: ServerMessage) => {
    switch (message.type) {
      case 'SESSION_STATE':
        setSelfId(message.selfId);
        setState(message.state);
        setStatus('connected');
        break;
      case 'PLAYER_JOIN':
        setState((prev) => {
          if (!prev || prev.participants.some((p) => p.id === message.participant.id)) {
            return prev;
          }
          return { ...prev, participants: [...prev.participants, message.participant] };
        });
        break;
      case 'PLAYER_LEAVE':
        setState((prev) =>
          prev ? { ...prev, participants: prev.participants.filter((p) => p.id !== message.playerId) } : prev,
        );
        break;
      case 'VOTE':
        setState((prev) =>
          prev
            ? {
                ...prev,
                participants: prev.participants.map((p) =>
                  p.id === message.playerId ? { ...p, hasVoted: true } : p,
                ),
              }
            : prev,
        );
        break;
      case 'STORY_CHANGED':
        setState((prev) => (prev ? { ...prev, story: message.story } : prev));
        break;
      case 'REVEAL':
        setState((prev) =>
          prev
            ? {
                ...prev,
                revealed: true,
                participants: prev.participants.map((p) => ({ ...p, vote: message.votes[p.id] ?? null })),
                history: [...prev.history, message.round],
              }
            : prev,
        );
        break;
      case 'NEXT_STORY':
        setMyVote(null);
        setState((prev) =>
          prev
            ? {
                ...prev,
                story: message.story,
                revealed: false,
                participants: prev.participants.map((p) => ({ ...p, hasVoted: false, vote: null })),
              }
            : prev,
        );
        break;
      case 'SESSION_ENDED':
        stoppedRef.current = true;
        setState((prev) => (prev ? { ...prev, ended: true } : prev));
        break;
      case 'ERROR':
        if (message.code === 'NOT_FOUND') {
          stoppedRef.current = true;
          setFatalError(message.message);
          wsRef.current?.close();
        }
        break;
    }
  }, []);

  const connect = useCallback(() => {
    const args = joinArgsRef.current;
    if (!args || stoppedRef.current) {
      return;
    }
    wsRef.current?.close();
    setStatus((prev) => (prev === 'connected' ? 'reconnecting' : 'connecting'));

    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${protocol}://${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      const message: ClientMessage = {
        type: 'PLAYER_JOIN',
        roomId,
        name: args.name,
        hostKey: args.hostKey,
      };
      ws.send(JSON.stringify(message));
    };

    ws.onmessage = (event: MessageEvent<string>) => {
      try {
        applyMessage(JSON.parse(event.data) as ServerMessage);
      } catch {
        // Ignore anything that isn't valid JSON from the server.
      }
    };

    ws.onclose = () => {
      if (wsRef.current !== ws || stoppedRef.current) {
        return;
      }
      setStatus('reconnecting');
      retryRef.current = setTimeout(connect, RETRY_DELAY_MS);
    };
  }, [roomId, applyMessage]);

  const join = useCallback(
    (name: string, hostKey?: string) => {
      joinArgsRef.current = { name, hostKey };
      stoppedRef.current = false;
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
      wsRef.current?.close();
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

  return { state, selfId, myVote, status, fatalError, join, vote, setStory, reveal, nextStory, endSession };
}
