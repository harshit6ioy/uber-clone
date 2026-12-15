import type { InputHTMLAttributes } from "react";

export function Input({
  label,
  error,
  id,
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string }) {
  const inputId = id ?? props.name;
  return (
    <label htmlFor={inputId} className="block space-y-1.5">
      <span className="text-sm font-medium text-ink-soft">{label}</span>
      <input
        id={inputId}
        {...props}
        aria-invalid={Boolean(error)}
        className={`w-full rounded-xl border bg-surface px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-ink focus:ring-2 focus:ring-brand/60 ${error ? "border-danger" : "border-line-strong"} ${className}`}
      />
      {error && <span className="text-xs text-danger">{error}</span>}
    </label>
  );
}
