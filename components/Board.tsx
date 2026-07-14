'use client';

import { useMemo } from 'react';
import { Eye, FileDown, RotateCcw, XCircle } from 'lucide-react';
import Card, { type CardHighlight } from './Card';
import { buildCsv, downloadCsv } from '@/lib/csv';
import { cardValuesForMode, type CardValue, type Participant, type SessionState } from '@/lib/types';

interface BoardProps {
  state: SessionState;
  selfId: string;
  myVote: CardValue | null;
  onVote: (value: CardValue) => void;
  onSetStory: (story: string) => void;
  onReveal: () => void;
  onNextStory: (story: string) => void;
  onEndSession: () => void;
}

export default function Board({
  state,
  selfId,
  myVote,
  onVote,
  onSetStory,
  onReveal,
  onNextStory,
  onEndSession,
}: BoardProps) {
  const isScrumMaster = state.participants.find((p) => p.id === selfId)?.isScrumMaster ?? false;
  const votedCount = state.participants.filter((p) => p.hasVoted).length;
  const currentRound = state.revealed ? state.history[state.history.length - 1] : undefined;
  const cardValues = cardValuesForMode(state.votingMode);
  const gridClass = state.votingMode === 'tshirt' ? 'grid-cols-4 sm:grid-cols-8' : 'grid-cols-5 sm:grid-cols-9';

  const highlights = useMemo(() => {
    const result = new Map<string, CardHighlight>();
    if (!state.revealed) {
      return result;
    }
    const numericVoters = state.participants.filter((p) => p.vote !== null && Number.isFinite(Number(p.vote)));
    const values = numericVoters.map((p) => Number(p.vote));
    const min = Math.min(...values);
    const max = Math.max(...values);
    for (const p of numericVoters) {
      if (currentRound?.consensus) {
        result.set(p.id, 'consensus');
      } else if (min !== max && Number(p.vote) === min) {
        result.set(p.id, 'low');
      } else if (min !== max && Number(p.vote) === max) {
        result.set(p.id, 'high');
      }
    }
    return result;
  }, [state.revealed, state.participants, currentRound]);

  const handleExport = () => {
    downloadCsv(buildCsv(state.history), `sprint-poker-${state.id}.csv`);
  };

  const handleEnd = () => {
    if (window.confirm('End the session for everyone?')) {
      onEndSession();
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
          Current story
        </p>
        {isScrumMaster ? (
          <input
            // Remount when the story changes server-side so the draft stays in sync.
            key={state.story}
            defaultValue={state.story}
            placeholder="Story title (optional)"
            maxLength={120}
            onBlur={(e) => e.target.value !== state.story && onSetStory(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            className="w-full bg-transparent text-lg font-semibold text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-400 dark:text-white dark:placeholder:text-slate-600"
          />
        ) : (
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
            {state.story || <span className="font-normal text-slate-400 dark:text-slate-600">Untitled story</span>}
          </h2>
        )}
      </section>

      <section className="flex flex-1 flex-col justify-center rounded-2xl border border-slate-200 bg-white p-4 py-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-center gap-4">
          {state.participants.map((p: Participant, index: number) => (
            <Card
              key={p.id}
              name={p.name}
              isScrumMaster={p.isScrumMaster}
              isSelf={p.id === selfId}
              hasVoted={p.hasVoted}
              vote={p.vote}
              revealed={state.revealed}
              index={index}
              highlight={highlights.get(p.id) ?? null}
            />
          ))}
        </div>

        {state.revealed && currentRound ? (
          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm">
            {currentRound.average !== null && (
              <p className="text-slate-600 dark:text-slate-300">
                Average <span className="text-2xl font-bold text-slate-900 dark:text-white">{currentRound.average}</span>
              </p>
            )}
            {currentRound.consensus ? (
              <span className="rounded-full bg-emerald-100 px-3 py-1 font-semibold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
                🎉 Consensus!
              </span>
            ) : (
              currentRound.votes.length >= 2 && (
                <span className="rounded-full bg-amber-100 px-3 py-1 font-semibold text-amber-700 dark:bg-amber-950 dark:text-amber-400">
                  ↔️ Divergent — worth discussing
                </span>
              )
            )}
          </div>
        ) : (
          <p className="mt-8 text-center text-sm text-slate-400 dark:text-slate-500">
            {votedCount}/{state.participants.length} voted
          </p>
        )}
      </section>

      <section>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
          Your estimate
        </p>
        <div className={`grid ${gridClass} gap-2`}>
          {cardValues.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => onVote(value)}
              disabled={state.revealed}
              className={`h-14 rounded-xl border text-lg font-bold transition-all duration-150 sm:h-16 ${
                myVote === value
                  ? '-translate-y-1.5 border-primary-dark bg-gradient-primary text-white shadow-lg shadow-primary/30'
                  : 'border-slate-200 bg-white text-slate-700 hover:-translate-y-0.5 hover:border-primary/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-primary-light'
              } disabled:pointer-events-none disabled:opacity-40`}
            >
              {value}
            </button>
          ))}
        </div>
      </section>

      {isScrumMaster && (
        <section className="grid grid-cols-2 gap-2 pb-2 sm:flex sm:flex-wrap">
          {state.revealed ? (
            <button
              type="button"
              onClick={() => onNextStory('')}
              className="flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-primary-dark"
            >
              <RotateCcw className="h-4 w-4" /> Next story
            </button>
          ) : (
            <button
              type="button"
              onClick={onReveal}
              disabled={votedCount === 0}
              className="flex items-center justify-center gap-2 rounded-xl bg-gradient-primary px-4 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:brightness-110 disabled:opacity-40"
            >
              <Eye className="h-4 w-4" /> Reveal votes
            </button>
          )}
          <button
            type="button"
            onClick={handleExport}
            disabled={state.history.length === 0}
            className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition-colors hover:border-primary/40 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-primary-light"
          >
            <FileDown className="h-4 w-4" /> Export CSV
          </button>
          <button
            type="button"
            onClick={handleEnd}
            className="col-span-2 flex items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white px-4 py-3 text-sm font-semibold text-rose-600 transition-colors hover:bg-rose-50 dark:border-rose-900 dark:bg-slate-900 dark:text-rose-400 dark:hover:bg-rose-950"
          >
            <XCircle className="h-4 w-4" /> End session
          </button>
        </section>
      )}
    </div>
  );
}
