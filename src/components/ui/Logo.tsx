import Link from "next/link";

/** RideX wordmark: the X sits on a yellow "taxi roof" tile. */
export function Logo({
  href = "/",
  onDark = false,
  className = "",
}: {
  href?: string;
  /** Set on always-dark backgrounds so the word stays light in both themes. */
  onDark?: boolean;
  className?: string;
}) {
  return (
    <Link
      href={href}
      aria-label="RideX home"
      className={`inline-flex items-center gap-1 font-display text-xl font-extrabold tracking-tight ${onDark ? "text-[#f3efe5]" : "text-ink"} ${className}`}
    >
      Ride
      <span className="inline-flex h-7 w-7 -rotate-6 items-center justify-center rounded-md bg-brand text-on-brand shadow-[2px_2px_0_var(--ink)]">
        X
      </span>
    </Link>
  );
}
