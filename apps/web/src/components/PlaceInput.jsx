"use client";
import { useEffect, useState } from "react";

/**
 * Address search with Nominatim (OpenStreetMap), through our backend.
 * Nominatim's policy forbids search-as-you-type, so it searches when the user presses Enter or the Search button.
 * `value` is the chosen place ({lat,lng,address}); `locate` adds a "use my location" button.
 */
export default function PlaceInput({ placeholder, value, onSelect, onFocus, locate = false }) {
  const [text, setText] = useState("");
  const [results, setResults] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Show the chosen place (also when it was set by clicking the map).
  useEffect(() => {
    if (value?.address) setText(value.address);
  }, [value]);

  async function search() {
    const q = text.trim();
    if (q.length < 3) return setError("Type at least 3 characters, then press Enter");
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/geo/search?q=${encodeURIComponent(q)}`);
      const json = await res.json();
      if (!json.success) setError(json.error);
      else if (json.data.length === 0) setError("No places found. Try a more specific address.");
      setResults(json.success ? json.data : []);
    } catch {
      setError("Search failed. Check your connection.");
    }
    setBusy(false);
  }

  function pick(place) {
    setResults([]);
    setError("");
    setText(place.address);
    onSelect(place);
  }

  function useMyLocation() {
    if (!navigator.geolocation) return setError("Location is not supported in this browser");
    setBusy(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude: lat, longitude: lng } = pos.coords;
          const res = await fetch(`/api/geo/reverse?lat=${lat}&lng=${lng}`);
          const json = await res.json();
          if (json.success) pick(json.data);
          else setError(json.error);
        } catch {
          setError("Could not read your location");
        }
        setBusy(false);
      },
      () => {
        setError("Location permission denied");
        setBusy(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  return (
    <div className="relative">
      <div className="flex items-center gap-2">
        <input
          className="input"
          placeholder={placeholder}
          value={text}
          aria-label={placeholder}
          onFocus={onFocus}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              search();
            }
          }}
        />
        <button type="button" className="btn-ghost !px-3.5" disabled={busy} onClick={search}>
          {busy ? "…" : "Search"}
        </button>
        {locate && (
          <button
            type="button"
            className="btn-ghost !px-3"
            disabled={busy}
            onClick={useMyLocation}
            title="Use my location"
            aria-label="Use my location"
          >
            📍
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-xs text-alert">
          {error}
        </p>
      )}
      {results.length > 0 && (
        <ul className="absolute z-[1000] mt-1.5 max-h-60 w-full overflow-auto rounded-xl border border-line-strong bg-surface-raised py-1 text-sm shadow-2xl shadow-black/50">
          {results.map((r, i) => (
            <li key={`${r.lat},${r.lng},${i}`}>
              <button
                type="button"
                className="block w-full px-4 py-2.5 text-left text-snow hover:bg-surface"
                onClick={() => pick(r)}
              >
                {r.address}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
