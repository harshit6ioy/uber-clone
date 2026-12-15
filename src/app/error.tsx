"use client";

import Link from "next/link";
import { buttonClass } from "@/components/ui/Button";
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
      <h1 className="text-2xl font-bold text-ink">Something went wrong</h1>
      <p className="text-muted">
        This page hit a bump. Try again, and if it keeps happening, go back home.
      </p>
      {error.digest && <p className="font-mono text-xs text-faint">Ref: {error.digest}</p>}
      <div className="flex gap-2">
        <button onClick={reset} className={buttonClass("primary")}>
          Try again
        </button>
        <Link href="/" className={buttonClass("secondary")}>
          Go home
        </Link>
      </div>
    </main>
  );
}
