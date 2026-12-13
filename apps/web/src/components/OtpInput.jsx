"use client";
import { useEffect, useRef } from "react";

/**
 * Six boxes for a one-time code. Auto-advances, supports paste, backspace and arrow keys,
 * and lets the phone/browser autofill the code from an SMS or email suggestion (autocomplete="one-time-code").
 */
export default function OtpInput({
  value,
  onChange,
  onComplete,
  disabled = false,
  autoFocus = true,
  hasError = false,
  length = 6,
}) {
  const refs = useRef([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");

  useEffect(() => {
    if (autoFocus) refs.current[0]?.focus();
  }, [autoFocus]);

  function commit(next) {
    const clean = next.replace(/\D/g, "").slice(0, length);
    onChange(clean);
    if (clean.length === length) onComplete?.(clean);
  }

  function onInput(i, e) {
    const typed = e.target.value.replace(/\D/g, "");
    if (!typed) return;
    // Typing (or autofill) can deliver several digits at once: spread them over the boxes
    const next = (value.slice(0, i) + typed + value.slice(i + 1)).slice(0, length);
    commit(next);
    refs.current[Math.min(i + typed.length, length - 1)]?.focus();
  }

  function onKeyDown(i, e) {
    if (e.key === "Backspace") {
      e.preventDefault();
      if (value[i]) commit(value.slice(0, i) + value.slice(i + 1));
      else if (i > 0) {
        commit(value.slice(0, i - 1) + value.slice(i));
        refs.current[i - 1]?.focus();
      }
    } else if (e.key === "ArrowLeft" && i > 0) refs.current[i - 1]?.focus();
    else if (e.key === "ArrowRight" && i < length - 1) refs.current[i + 1]?.focus();
  }

  return (
    <div className="flex justify-between gap-2" role="group" aria-label={`${length} digit code`}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => (refs.current[i] = el)}
          value={d}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`Digit ${i + 1} of ${length}`}
          maxLength={length}
          onChange={(e) => onInput(i, e)}
          onKeyDown={(e) => onKeyDown(i, e)}
          onPaste={(e) => {
            e.preventDefault();
            commit(e.clipboardData.getData("text"));
            refs.current[Math.min(e.clipboardData.getData("text").replace(/\D/g, "").length, length - 1)]?.focus();
          }}
          onFocus={(e) => e.target.select()}
          className={`num h-14 w-full min-w-0 rounded-xl border bg-ink-2 text-center font-display text-2xl font-bold text-snow transition focus:border-route focus:outline-none disabled:opacity-50 ${
            hasError ? "border-alert" : d ? "border-line-strong" : "border-line"
          }`}
        />
      ))}
    </div>
  );
}
