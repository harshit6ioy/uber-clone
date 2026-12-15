"use client";

import { useState } from "react";
import { SCHEDULE_MAX_AHEAD_MS, SCHEDULE_MIN_LEAD_MS } from "@/lib/constants";

/** A Date as the "YYYY-MM-DDTHH:mm" text a datetime-local input expects (local time). */
function toInputValue(date: Date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

/** Ride now, or pick a pickup time for later. `value` is "" for now. */
export function WhenPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const later = value !== "";
  // Read the clock once (when the picker appears) to set the input's min/max.
  const [now] = useState(() => Date.now());
  return (
    <div className="space-y-2">
      <div className="flex gap-1 rounded-xl bg-sunken p-1" role="tablist" aria-label="When">
        {[
          { label: "Ride now", active: !later, pick: () => onChange("") },
          {
            label: "Schedule for later",
            active: later,
            // Default to one hour from now, rounded to the next 5 minutes.
            pick: () => {
              const inOneHour = Date.now() + 60 * 60_000;
              onChange(toInputValue(new Date(Math.ceil(inOneHour / 300_000) * 300_000)));
            },
          },
        ].map((tab) => (
          <button
            key={tab.label}
            type="button"
            role="tab"
            aria-selected={tab.active}
            onClick={tab.pick}
            className={`flex-1 rounded-lg px-3 py-1.5 text-sm font-semibold ${tab.active ? "bg-surface text-ink shadow-sm" : "text-muted"}`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {later && (
        <label className="block space-y-1">
          <span className="text-xs text-muted">Pickup time (30 min to 7 days from now)</span>
          <input
            type="datetime-local"
            value={value}
            min={toInputValue(new Date(now + SCHEDULE_MIN_LEAD_MS))}
            max={toInputValue(new Date(now + SCHEDULE_MAX_AHEAD_MS))}
            onChange={(e) => onChange(e.target.value)}
            className="w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-sm text-ink"
          />
        </label>
      )}
    </div>
  );
}
