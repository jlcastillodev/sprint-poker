'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import RoomView from './RoomView';
import { isRoomId } from '@/lib/random';

function RoomFromQuery() {
  const params = useSearchParams();
  const id = params.get('id')?.toLowerCase() ?? '';
  if (!isRoomId(id)) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">Invalid invite link</h1>
        <Link href="/" className="font-semibold text-primary hover:underline dark:text-primary-light">
          Start a new session
        </Link>
      </main>
    );
  }
  // key: switching rooms in the same tab must start from a fresh hook state.
  return <RoomView key={id} roomId={id} moved={params.has('moved')} />;
}

// The room id is a query parameter (not a path segment) so the app can be
// exported as static files: there is one prerendered /room/ page for all rooms.
export default function RoomPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </main>
      }
    >
      <RoomFromQuery />
    </Suspense>
  );
}
