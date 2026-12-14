"use client";

import Link from "next/link";
import { useEffect } from "react";

// Shown when a page throws while rendering. The layout around it stays.
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-5xl" aria-hidden>
        🛞
      </p>
      <h1 className="text-2xl font-bold text-zinc-900">Something went wrong</h1>
      <p className="text-zinc-600">
        This page hit a bump. Try again, and if it keeps happening, go back home.
      </p>
      {error.digest && <p className="font-mono text-xs text-zinc-400">Ref: {error.digest}</p>}
      <div className="flex gap-2">
        <button
          onClick={reset}
          className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          Try again
        </button>
        <Link
          href="/"
          className="rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-900 hover:bg-zinc-50"
        >
          Go home
        </Link>
      </div>
    </main>
  );
}
