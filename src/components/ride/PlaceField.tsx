"use client";

import { useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import type { GeoResult } from "@/lib/geocode";

export type Place = { lat: number; lng: number; address: string };

type Props = {
  kind: "pickup" | "drop";
  value: Place | null;
  active: boolean;
  onActivate: () => void;
  onSelect: (place: Place) => void;
  extraAction?: React.ReactNode;
};

const META = {
  pickup: {
    label: "Pickup",
    dot: "bg-pickup",
    placeholder: "Search pickup, e.g. Connaught Place",
  },
  drop: { label: "Drop", dot: "bg-drop", placeholder: "Search destination, e.g. India Gate" },
};

/**
 * Address search that runs on submit (Enter / Search button), not on every
 * keystroke: Nominatim's usage policy forbids autocomplete.
 */
export function PlaceField({ kind, value, active, onActivate, onSelect, extraAction }: Props) {
  const meta = META[kind];
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeoResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (query.trim().length < 3) return setError("Type at least 3 characters");
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ results: GeoResult[] }>(
        `/api/geocode/search?q=${encodeURIComponent(query.trim())}`,
      );
      setResults(data.results);
      if (data.results.length === 0) setError("No places found. Try a nearby landmark.");
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Search failed");
    } finally {
      setLoading(false);
    }
  }

  function choose(r: GeoResult) {
    onSelect({ lat: r.lat, lng: r.lng, address: r.label });
    setResults(null);
    setQuery("");
  }

  return (
    <div
      className={`rounded-xl border p-3 transition ${active ? "border-ink ring-1 ring-ink" : "border-line"}`}
    >
      <button
        type="button"
        onClick={onActivate}
        className="flex w-full items-start gap-3 text-left"
      >
        <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${meta.dot}`} />
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-medium text-muted">{meta.label}</span>
          <span className={`block truncate text-sm ${value ? "text-ink" : "text-faint"}`}>
            {value?.address ??
              (active ? "Search below or tap the map" : `Set ${meta.label.toLowerCase()}`)}
          </span>
        </span>
        {value && !active && (
          <span className="shrink-0 self-center text-xs font-semibold text-brand-ink">Change</span>
        )}
      </button>

      {active && (
        <div className="mt-3 space-y-2">
          <form onSubmit={search} className="flex gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={meta.placeholder}
              aria-label={`${meta.label} search`}
              className="min-w-0 flex-1 rounded-lg border border-line-strong px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-brand"
            />
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-ink px-3 py-2 text-sm font-semibold text-canvas disabled:opacity-50"
            >
              {loading ? "…" : "Search"}
            </button>
          </form>
          {extraAction}
          {error && <p className="text-xs text-danger">{error}</p>}
          {results && results.length > 0 && (
            <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line">
              {results.map((r) => (
                <li key={`${r.lat},${r.lng}`}>
                  <button
                    type="button"
                    onClick={() => choose(r)}
                    className="block w-full px-3 py-2 text-left text-sm text-ink hover:bg-sunken"
                  >
                    {r.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
