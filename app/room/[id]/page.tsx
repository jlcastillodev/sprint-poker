'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Copy, Loader2, Spade, Users, WifiOff } from 'lucide-react';
import Board from '@/components/Board';
import SessionSummary from '@/components/SessionSummary';
import { useRoom } from '@/hooks/useRoom';

export default function RoomPage({ params }: { params: { id: string } }) {
  const roomId = params.id;
  const room = useRoom(roomId);
  const { join } = room;

  const [needsName, setNeedsName] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const storedName = sessionStorage.getItem('sp:name');
    const hostKey = sessionStorage.getItem(`sp:host:${roomId}`) ?? undefined;
    if (storedName) {
      join(storedName, hostKey);
    } else {
      setNeedsName(true);
    }
  }, [roomId, join]);

  const handleJoin = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) {
      return;
    }
    sessionStorage.setItem('sp:name', trimmed);
    setNeedsName(false);
    join(trimmed, sessionStorage.getItem(`sp:host:${roomId}`) ?? undefined);
  };

  const copyInvite = async () => {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (room.fatalError) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
        <WifiOff className="h-10 w-10 text-slate-400" />
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Session not found</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          This session may have ended or the link is wrong.
        </p>
        <Link href="/" className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400">
          Start a new session
        </Link>
      </main>
    );
  }

  if (needsName) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4">
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-500/30">
            <Spade className="h-7 w-7 text-white" fill="currentColor" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Join session</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Room <span className="font-mono font-semibold">{roomId}</span>
          </p>
        </div>
        <form
          onSubmit={handleJoin}
          className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <label htmlFor="join-name" className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Your name
          </label>
          <input
            id="join-name"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="e.g. Grace"
            maxLength={24}
            autoComplete="off"
            autoFocus
            className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-600"
          />
          <button
            type="submit"
            disabled={!nameInput.trim()}
            className="rounded-xl bg-indigo-600 px-4 py-3 font-semibold text-white shadow-sm transition-colors hover:bg-indigo-500 disabled:opacity-40"
          >
            Join
          </button>
        </form>
      </main>
    );
  }

  if (!room.state || !room.selfId) {
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-indigo-500" />
      </main>
    );
  }

  if (room.state.ended) {
    return <SessionSummary roomId={roomId} history={room.state.history} />;
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-4 px-4 py-4">
      <header className="flex items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600">
            <Spade className="h-4 w-4 text-white" fill="currentColor" />
          </div>
          <span className="hidden font-bold text-slate-900 dark:text-white sm:inline">Sprint Poker</span>
        </Link>
        <div className="flex items-center gap-2 text-sm">
          <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
            <Users className="h-4 w-4" /> {room.state.participants.length}
          </span>
          <button
            type="button"
            onClick={copyInvite}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 transition-colors hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-indigo-600"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied!' : `Invite · ${roomId}`}
          </button>
        </div>
      </header>

      {room.status === 'reconnecting' && (
        <p className="rounded-xl bg-amber-100 px-4 py-2 text-center text-sm font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
          Connection lost — reconnecting…
        </p>
      )}

      <Board
        state={room.state}
        selfId={room.selfId}
        myVote={room.myVote}
        onVote={room.vote}
        onSetStory={room.setStory}
        onReveal={room.reveal}
        onNextStory={room.nextStory}
        onEndSession={room.endSession}
      />
    </main>
  );
}
