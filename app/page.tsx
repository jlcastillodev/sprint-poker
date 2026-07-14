"use client";

import {FormEvent, useState} from "react";
import {useRouter} from "next/navigation";
import {Loader2, Spade, Users, Zap} from "lucide-react";
import ThemeToggle from "@/components/ThemeToggle";
import type {VotingMode} from "@/lib/types";

export default function LandingPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [votingMode, setVotingMode] = useState<VotingMode>("fibonacci");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({votingMode}),
      });
      if (!response.ok) {
        throw new Error(`Unexpected status ${response.status}`);
      }
      const {id, hostKey} = (await response.json()) as {
        id: string;
        hostKey: string;
      };
      sessionStorage.setItem("sp:name", trimmed);
      sessionStorage.setItem(`sp:host:${id}`, hostKey);
      router.push(`/room/${id}`);
    } catch {
      setError("Could not create a session. Is the server running?");
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-8 px-4 py-10">
      <div className="text-center">
        <div className="relative mx-auto mb-4 h-16 w-16">
          <div className="absolute inset-0 translate-x-3 translate-y-3 rounded-2xl bg-gradient-primary opacity-20" />
          <div className="absolute inset-0 translate-x-1.5 translate-y-1.5 rounded-2xl bg-gradient-primary opacity-40" />
          <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-primary shadow-lg shadow-primary/30">
            <Spade className="h-8 w-8 text-white" fill="currentColor" />
          </div>
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          Sprint Poker
        </h1>
        <p className="mt-2 text-slate-500 dark:text-slate-400">
          Real-time planning poker for agile teams. No accounts, no setup.
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        <label
          htmlFor="name"
          className="text-sm font-medium text-slate-700 dark:text-slate-300"
        >
          Your name
        </label>
        <input
          id="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Ada"
          maxLength={24}
          autoComplete="off"
          className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-primary dark:border-slate-700 dark:bg-slate-950 dark:text-white dark:placeholder:text-slate-600"
        />

        <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
          Voting mode
        </span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setVotingMode("fibonacci")}
            className={`rounded-xl border px-4 py-3 text-sm font-semibold transition-colors ${
              votingMode === "fibonacci"
                ? "border-primary-dark bg-gradient-primary text-white"
                : "border-slate-200 bg-white text-slate-700 hover:border-primary/40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-primary-light"
            }`}
          >
            Fibonacci
            <span className="block text-xs font-normal opacity-80">
              1, 2, 3, 5, 8...
            </span>
          </button>
          <button
            type="button"
            onClick={() => setVotingMode("tshirt")}
            className={`rounded-xl border px-4 py-3 text-sm font-semibold transition-colors ${
              votingMode === "tshirt"
                ? "border-primary-dark bg-gradient-primary text-white"
                : "border-slate-200 bg-white text-slate-700 hover:border-primary/40 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-primary-light"
            }`}
          >
            T-Shirt
            <span className="block text-xs font-normal opacity-80">
              XS, S, M, L...
            </span>
          </button>
        </div>

        <button
          type="submit"
          disabled={!name.trim() || busy}
          className="flex items-center justify-center gap-2 rounded-xl bg-gradient-primary px-4 py-3 font-semibold text-white shadow-sm transition-all hover:brightness-110 disabled:opacity-40"
        >
          {busy ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            "Create session"
          )}
        </button>
        {error && (
          <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>
        )}
        <p className="text-center text-xs text-slate-400 dark:text-slate-500">
          You&apos;ll join as Scrum Master. Got an invite link? Just open it.
        </p>
      </form>

      <ul className="flex justify-center gap-6 text-xs text-slate-500 dark:text-slate-400">
        <li className="flex items-center gap-1.5">
          <Zap className="h-3.5 w-3.5 text-primary" /> Real-time
        </li>
        <li className="flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5 text-primary" /> No accounts
        </li>
        <li>
          <ThemeToggle />
        </li>
      </ul>
    </main>
  );
}
