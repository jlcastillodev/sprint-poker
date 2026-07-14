'use client';

import Link from 'next/link';
import { FileDown, Home } from 'lucide-react';
import { buildCsv, downloadCsv } from '@/lib/csv';
import type { RoundResult } from '@/lib/types';

interface SessionSummaryProps {
  roomId: string;
  history: RoundResult[];
}

export default function SessionSummary({ roomId, history }: SessionSummaryProps) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col justify-center gap-6 px-4 py-8">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Session ended</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {history.length === 0
            ? 'No stories were estimated.'
            : `${history.length} ${history.length === 1 ? 'story' : 'stories'} estimated. Nice work! 👏`}
        </p>
      </div>

      {history.length > 0 && (
        <ul className="flex flex-col gap-3">
          {history.map((round, index) => (
            <li
              key={index}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-semibold text-slate-900 dark:text-white">
                  {round.story || (
                    <span className="font-normal text-slate-400 dark:text-slate-600">Untitled story</span>
                  )}
                </h2>
                {round.average !== null && (
                  <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-0.5 text-sm font-bold text-primary dark:bg-primary/20 dark:text-primary-light">
                    ø {round.average}
                  </span>
                )}
              </div>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                {round.votes.map((v) => `${v.name}: ${v.vote}`).join(' · ')}
              </p>
              {round.consensus && (
                <p className="mt-1 text-sm font-medium text-emerald-600 dark:text-emerald-400">🎉 Consensus</p>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
        {history.length > 0 && (
          <button
            type="button"
            onClick={() => downloadCsv(buildCsv(history), `sprint-poker-${roomId}.csv`)}
            className="flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-primary-dark"
          >
            <FileDown className="h-4 w-4" /> Export CSV
          </button>
        )}
        <Link
          href="/"
          className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:border-primary/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-primary-light"
        >
          <Home className="h-4 w-4" /> New session
        </Link>
      </div>
    </main>
  );
}
