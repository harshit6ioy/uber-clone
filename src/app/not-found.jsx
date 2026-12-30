import Link from "next/link";
import { buttonClass } from "@/components/ui/Button";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-5xl" aria-hidden>
        🗺️
      </p>
      <h1 className="text-2xl font-bold text-ink">Page not found</h1>
      <p className="text-muted">This address isn&apos;t on our map.</p>
      <Link href="/" className={buttonClass("primary")}>
        Go home
      </Link>
    </main>
  );
}
