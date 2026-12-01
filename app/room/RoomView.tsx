'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Copy, Loader2, Users, WifiOff } from 'lucide-react';
import Board from '@/components/Board';
import SessionSummary from '@/components/SessionSummary';
import SprintPokerLogo from '@/components/SprintPokerLogo';
import { useRoom, type FatalError } from '@/hooks/useRoom';
import { roomHref } from '@/lib/client/create-session';
import { storage } from '@/lib/client/storage';
import { TRANSPORT } from '@/lib/config';

const FATAL_COPY: Record<FatalError, { title: string; body: string }> = {
  'not-found': {
    title: 'Session not found',
    body: 'This session may have ended, the host may have closed their tab, or the link is wrong.',
  },
  unreachable: {
    title: 'Could not reach the host',
    body: "A direct connection to the Scrum Master's browser failed. Strict company networks or VPNs sometimes block peer-to-peer traffic; try another network.",
  },
  full: { title: 'Session is full', body: 'This session has reached its participant limit.' },
};

export default function RoomView({ roomId, moved = false }: { roomId: string; moved?: boolean }) {
  const room = useRoom(roomId);
  const { join, movedTo } = room;
  const router = useRouter();

  const [needsName, setNeedsName] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [copied, setCopied] = useState(false);

  const isHost =
    room.state?.participants.find((p) => p.id === room.selfId)?.isScrumMaster === true && !room.state.ended;

  // In peer-to-peer mode the room lives in the host's tab: warn before closing it.
  useEffect(() => {
    if (TRANSPORT !== 'p2p' || !isHost) {
      return;
    }
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isHost]);

  // Peer-to-peer: our room id was taken on the broker; follow the room to its new id.
  useEffect(() => {
    if (movedTo) {
      router.replace(`${roomHref(movedTo)}&moved=1`);
    }
  }, [movedTo, router]);

  useEffect(() => {
    const storedName = storage.getName();
    const hostKey = storage.getHostKey(roomId);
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
    storage.setName(trimmed);
    setNeedsName(false);
    join(trimmed, storage.getHostKey(roomId));
  };

  const copyInvite = async () => {
    const invite = new URL(window.location.href);
    invite.searchParams.delete('moved');
    try {
      await navigator.clipboard.writeText(invite.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API needs a secure context; fall back to a manual copy.
      window.prompt('Copy this invite link:', invite.href);
    }
  };

  if (room.fatalError) {
    const copy = FATAL_COPY[room.fatalError];
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
        <WifiOff className="h-10 w-10 text-slate-400" />
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">{copy.title}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">{copy.body}</p>
        <Link href="/" className="font-semibold text-primary hover:underline dark:text-primary-light">
          Start a new session
        </Link>
      </main>
    );
  }

  if (needsName) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4">
        <div className="text-center">
          <SprintPokerLogo size="md" className="mx-auto mb-4" />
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
            className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-primary dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-600"
          />
          <button
            type="submit"
            disabled={!nameInput.trim()}
            className="rounded-xl bg-primary px-4 py-3 font-semibold text-white shadow-sm transition-colors hover:bg-primary-dark disabled:opacity-40"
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
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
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
          <SprintPokerLogo size="sm" />
          <span className="hidden font-bold text-slate-900 dark:text-white sm:inline">Sprint Poker</span>
        </Link>
        <div className="flex items-center gap-2 text-sm">
          <span className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
            <Users className="h-4 w-4" /> {room.state.participants.length}
          </span>
          <button
            type="button"
            onClick={copyInvite}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 transition-colors hover:border-primary/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-primary-light"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied!' : `Invite · ${roomId}`}
          </button>
        </div>
      </header>

      {moved && isHost && (
        <p className="rounded-xl bg-sky-100 px-4 py-2 text-center text-sm font-medium text-sky-800 dark:bg-sky-950 dark:text-sky-300">
          The previous room code was taken, so this session moved to code {roomId}. Share the new invite link.
        </p>
      )}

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
