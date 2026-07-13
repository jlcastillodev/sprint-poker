import { Crown } from 'lucide-react';
import type { CardValue } from '@/lib/types';

export type CardHighlight = 'consensus' | 'low' | 'high' | null;

interface CardProps {
  name: string;
  isScrumMaster: boolean;
  isSelf: boolean;
  hasVoted: boolean;
  vote: CardValue | null;
  revealed: boolean;
  index: number;
  highlight: CardHighlight;
}

const HIGHLIGHT_CLASSES: Record<NonNullable<CardHighlight>, string> = {
  consensus: 'border-emerald-400 text-emerald-600 ring-2 ring-emerald-400/60 dark:text-emerald-400',
  low: 'border-sky-400 text-sky-600 ring-2 ring-sky-400/50 dark:text-sky-400',
  high: 'border-rose-400 text-rose-600 ring-2 ring-rose-400/50 dark:text-rose-400',
};

export default function Card({ name, isScrumMaster, isSelf, hasVoted, vote, revealed, index, highlight }: CardProps) {
  const flipped = revealed && vote !== null;
  const frontClasses = highlight
    ? HIGHLIGHT_CLASSES[highlight]
    : 'border-slate-200 text-slate-900 dark:border-slate-700 dark:text-white';

  return (
    <div
      className="flex w-16 animate-deal flex-col items-center gap-1.5 sm:w-20"
      style={{ animationDelay: `${index * 60}ms` }}
    >
      <div className="h-20 w-14 [perspective:700px] sm:h-24 sm:w-16">
        <div
          className={`relative h-full w-full transition-transform duration-500 [transform-style:preserve-3d] ${
            flipped ? '[transform:rotateY(180deg)]' : ''
          }`}
          // The stagger: each card waits a beat longer before flipping on reveal.
          style={{ transitionDelay: flipped ? `${index * 100}ms` : '0ms' }}
        >
          <div
            className={`absolute inset-0 flex items-center justify-center rounded-xl border text-xl [backface-visibility:hidden] ${
              hasVoted
                ? 'border-indigo-400 bg-gradient-to-br from-indigo-500 to-violet-600 shadow-md shadow-indigo-500/20'
                : 'border-dashed border-slate-300 bg-slate-100 dark:border-slate-700 dark:bg-slate-900'
            } ${revealed && !hasVoted ? 'opacity-50' : ''}`}
          >
            <span role="img" aria-label={hasVoted ? 'voted' : 'thinking'}>
              {hasVoted ? '✅' : '🤔'}
            </span>
          </div>
          <div
            className={`absolute inset-0 flex items-center justify-center rounded-xl border bg-white text-2xl font-bold shadow-md [backface-visibility:hidden] [transform:rotateY(180deg)] dark:bg-slate-800 ${frontClasses}`}
          >
            {vote}
          </div>
        </div>
      </div>
      <span className="flex max-w-full items-center gap-1 text-xs text-slate-600 dark:text-slate-400">
        {isScrumMaster && <Crown className="h-3 w-3 shrink-0 text-amber-500" aria-label="Scrum Master" />}
        <span className="truncate font-medium">{name}</span>
        {isSelf && <span className="shrink-0 text-slate-400 dark:text-slate-500">(you)</span>}
      </span>
    </div>
  );
}
