import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-5xl" aria-hidden>
        🗺️
      </p>
      <h1 className="text-2xl font-bold text-zinc-900">Page not found</h1>
      <p className="text-zinc-600">This address isn&apos;t on our map.</p>
      <Link
        href="/"
        className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
      >
        Go home
      </Link>
    </main>
  );
}
