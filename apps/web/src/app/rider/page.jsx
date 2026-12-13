"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import MapShell from "@/components/MapShell";
import PlaceInput from "@/components/PlaceInput";

const rupees = (paise) => `₹${(paise / 100).toFixed(0)}`;
const VEHICLE = {
  BIKE: ["🏍", "Bike", "Fastest through traffic"],
  AUTO: ["🛺", "Auto", "Up to 3 riders"],
  CAR: ["🚗", "Car", "AC, up to 4 riders"],
};
const DEFAULT = { lat: 28.6139, lng: 77.209 };

export default function Rider() {
  const { status } = useSession();
  const router = useRouter();
  const [pickup, setPickup] = useState(null);
  const [drop, setDrop] = useState(null);
  const [quotes, setQuotes] = useState([]);
  const [route, setRoute] = useState(null);
  const [note, setNote] = useState("");
  const [selected, setSelected] = useState(null);
  const [ack, setAck] = useState(false);
  const [method, setMethod] = useState("CASH");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (status === "unauthenticated") router.push("/login");
  }, [status, router]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const [target, setTarget] = useState("pickup"); // which field a map click fills
  const clearQuotes = () => {
    setQuotes([]);
    setRoute(null);
    setSelected(null);
  };
  const onPickup = useCallback((p) => {
    setPickup(p);
    clearQuotes();
    setTarget("drop");
  }, []);
  const onDrop = useCallback((p) => {
    setDrop(p);
    clearQuotes();
  }, []);
  // Click the map to set the active field; the address comes from Nominatim reverse geocoding.
  const onMapClick = useCallback(
    async (pt) => {
      setError("");
      const res = await fetch(`/api/geo/reverse?lat=${pt.lat}&lng=${pt.lng}`);
      const json = await res.json();
      if (!json.success) return setError(json.error);
      (target === "pickup" ? onPickup : onDrop)(json.data);
    },
    [target, onPickup, onDrop],
  );
  async function getQuotes() {
    if (!pickup || !drop) return;
    setBusy(true);
    setError("");
    setSelected(null);
    setAck(false);
    const res = await fetch("/api/fare/quote", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pickup, drop }),
    });
    const json = await res.json();
    setBusy(false);
    if (!json.success) return setError(json.error);
    setQuotes(json.data.quotes);
    setRoute(json.data.route);
    setNote(json.data.explanation);
  }
  const sel = quotes.find((q) => q.id === selected);
  const secondsLeft = sel ? Math.max(0, Math.round((new Date(sel.expiresAt).getTime() - now) / 1000)) : 0;
  async function book() {
    if (!sel) return;
    setBusy(true);
    setError("");
    const res = await fetch("/api/rides", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ quoteId: sel.id, acknowledgeSurge: ack, paymentMethod: method }),
    });
    const json = await res.json();
    setBusy(false);
    if (!json.success) return setError(json.error);
    router.push(`/rider/ride/${json.data.id}`);
  }
  return (
    <div className="mx-auto grid max-w-6xl gap-5 px-4 py-6 lg:grid-cols-[380px_1fr]">
      <div className="space-y-4">
        <section className="card">
          <h1 className="mb-4 text-2xl font-extrabold">Where to?</h1>
          {/* A timeline: green dot for pickup, yellow square for drop-off, joined by a rail */}
          <div className="relative space-y-3 pl-7">
            <span className="absolute left-[7px] top-6 h-[calc(100%-3rem)] w-px bg-line-strong" aria-hidden="true" />
            <span
              className="absolute left-0 top-3.5 h-3.5 w-3.5 rounded-full bg-go ring-4 ring-go/20"
              aria-hidden="true"
            />
            <span
              className="absolute bottom-3.5 left-0 h-3.5 w-3.5 rounded-[4px] bg-taxi ring-4 ring-taxi/20"
              aria-hidden="true"
            />
            <PlaceInput
              placeholder="Pickup location"
              value={pickup}
              onSelect={onPickup}
              onFocus={() => setTarget("pickup")}
              locate
            />
            <PlaceInput placeholder="Where to?" value={drop} onSelect={onDrop} onFocus={() => setTarget("drop")} />
          </div>
          <p className="mt-3 text-xs text-mute">
            Type an address and press Enter, or click the map to set the {target === "pickup" ? "pickup" : "drop-off"}.
          </p>
          <button className="btn btn-lg mt-4 w-full" disabled={!pickup || !drop || busy} onClick={getQuotes}>
            {busy && quotes.length === 0 ? "Finding prices…" : "See prices"}
          </button>
        </section>

        {quotes.length > 0 && (
          <section className="card space-y-4">
            <div>
              {route && (
                <p className="num font-display text-lg font-bold">
                  {(route.distanceM / 1000).toFixed(1)} km <span className="text-mute">·</span> about{" "}
                  {Math.round(route.durationSec / 60)} min
                </p>
              )}
              {note && <p className="mt-1 text-xs text-mute">{note}</p>}
            </div>

            <div className="space-y-2" role="radiogroup" aria-label="Choose a vehicle">
              {quotes.map((q) => {
                const [icon, name, blurb] = VEHICLE[q.vehicleType] ?? ["🚕", q.vehicleType, ""];
                const on = selected === q.id;
                return (
                  <button
                    key={q.id}
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      setSelected(q.id);
                      setAck(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${on ? "border-taxi bg-taxi/10" : "border-line hover:border-line-strong"}`}
                  >
                    <span className="text-3xl" aria-hidden="true">
                      {icon}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 font-bold">
                        {name}
                        {q.surgeMultiplier > 1 && (
                          <span className="chip bg-surge/15 text-surge">{q.surgeMultiplier}x busy</span>
                        )}
                      </span>
                      <span className="block truncate text-xs text-mute">{blurb}</span>
                    </span>
                    <span className="num font-display text-xl font-extrabold">{rupees(q.total)}</span>
                  </button>
                );
              })}
            </div>

            {sel && (
              <>
                {/* The locked fare, shown as a slip: breakdown on top, the lock on the stub */}
                <div className="ticket text-sm" style={{ "--stub": "3.25rem" }}>
                  <dl className="num space-y-1.5 px-5 pb-5 pt-5">
                    {[
                      ["Base fare", sel.baseFare],
                      ["Distance", sel.distanceFare],
                      ["Time", sel.timeFare],
                      ...(sel.surgeAmount > 0 ? [["Busy-time surge", sel.surgeAmount, true]] : []),
                      ["Booking fee", sel.bookingFee],
                    ].map(([k, v, hot]) => (
                      <div key={k} className={`flex justify-between ${hot ? "text-surge" : "text-mute"}`}>
                        <dt>{k}</dt>
                        <dd className={hot ? "" : "text-snow"}>{rupees(v)}</dd>
                      </div>
                    ))}
                    <div className="flex justify-between border-t border-line pt-2 font-display text-lg font-extrabold">
                      <dt>Total</dt>
                      <dd>{rupees(sel.total)}</dd>
                    </div>
                  </dl>
                  <div className="ticket-stub flex items-center justify-between gap-3 px-5 text-xs text-mute">
                    <span>🔒 Locked once you book. Traffic after that won&apos;t change it.</span>
                    <span className={`num shrink-0 font-bold ${secondsLeft <= 15 ? "text-alert" : "text-snow"}`}>
                      {secondsLeft}s
                    </span>
                  </div>
                </div>

                {sel.surgeMultiplier > 1 && (
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-surge/40 bg-surge/10 p-3 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 accent-[#ff9f43]"
                      checked={ack}
                      onChange={(e) => setAck(e.target.checked)}
                    />
                    <span>
                      Fares are {sel.surgeMultiplier}x because of high demand or traffic. I accept this price.
                    </span>
                  </label>
                )}

                <div
                  className="grid grid-cols-2 rounded-full border border-line bg-ink-2 p-1 text-sm font-semibold"
                  role="radiogroup"
                  aria-label="Payment method"
                >
                  {[
                    ["CASH", "Pay cash"],
                    ["ONLINE", "Pay online"],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      role="radio"
                      aria-checked={method === id}
                      onClick={() => setMethod(id)}
                      className={`rounded-full py-2 transition ${method === id ? "bg-snow text-ink" : "text-mute hover:text-snow"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  className="btn btn-lg w-full"
                  disabled={busy || secondsLeft === 0 || (sel.surgeMultiplier > 1 && !ack)}
                  onClick={book}
                >
                  {secondsLeft === 0
                    ? "Price expired. Tap See prices"
                    : busy
                      ? "Booking…"
                      : `Book ${VEHICLE[sel.vehicleType]?.[1] ?? sel.vehicleType} for ${rupees(sel.total)}`}
                </button>
              </>
            )}
          </section>
        )}
        {error && (
          <p role="alert" className="rounded-xl border border-alert/40 bg-alert/10 p-3 text-sm text-alert">
            {error}
          </p>
        )}
      </div>
      <MapShell
        center={DEFAULT}
        pickup={pickup}
        drop={drop}
        polyline={route?.polyline}
        height="min(72vh, 640px)"
        className="lg:sticky lg:top-20"
        onMapClick={onMapClick}
      />
    </div>
  );
}
