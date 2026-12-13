"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import MapShell from "@/components/MapShell";
import PlaceInput from "@/components/PlaceInput";

const rupees = (paise) => `₹${(paise / 100).toFixed(0)}`;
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
    <div className="grid gap-4 md:grid-cols-[360px_1fr]">
      <div className="space-y-3">
        <div className="card space-y-2">
          <PlaceInput
            placeholder="Pickup location"
            value={pickup}
            onSelect={onPickup}
            onFocus={() => setTarget("pickup")}
            locate
          />
          <PlaceInput placeholder="Where to?" value={drop} onSelect={onDrop} onFocus={() => setTarget("drop")} />
          <p className="text-xs text-neutral-500">
            Type an address and press Enter, or click the map to set the {target === "pickup" ? "pickup" : "drop-off"}.
          </p>
          <button className="btn w-full" disabled={!pickup || !drop || busy} onClick={getQuotes}>
            See prices
          </button>
        </div>

        {quotes.length > 0 && (
          <div className="card space-y-2">
            {note && <p className="text-xs text-neutral-600">{note}</p>}
            {route && (
              <p className="text-xs text-neutral-500">
                {(route.distanceM / 1000).toFixed(1)} km · {Math.round(route.durationSec / 60)} min (estimated)
              </p>
            )}
            {quotes.map((q) => (
              <button
                key={q.id}
                onClick={() => {
                  setSelected(q.id);
                  setAck(false);
                }}
                className={`flex w-full items-center justify-between rounded-lg border p-3 text-left ${selected === q.id ? "border-black" : "border-neutral-200"}`}
              >
                <span>
                  <b>{q.vehicleType}</b>
                  {q.surgeMultiplier > 1 && (
                    <span className="ml-2 rounded bg-amber-100 px-1.5 text-xs text-amber-800">
                      {q.surgeMultiplier}x
                    </span>
                  )}
                </span>
                <b>{rupees(q.total)}</b>
              </button>
            ))}

            {sel && (
              <div className="space-y-2 border-t pt-2 text-sm">
                <div className="text-xs text-neutral-600">
                  Base {rupees(sel.baseFare)} + distance {rupees(sel.distanceFare)} + time {rupees(sel.timeFare)}
                  {sel.surgeAmount > 0 && ` + surge ${rupees(sel.surgeAmount)}`} + booking fee {rupees(sel.bookingFee)}
                </div>
                <p className="text-xs">
                  🔒 This price is locked once you book. Traffic after booking won&apos;t change it.
                </p>
                {sel.surgeMultiplier > 1 && (
                  <label className="flex items-start gap-2 rounded bg-amber-50 p-2 text-xs">
                    <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                    Fares are {sel.surgeMultiplier}x due to high demand or traffic. I accept this price.
                  </label>
                )}
                <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
                  <option value="CASH">Pay cash</option>
                  <option value="ONLINE">Pay online (Razorpay)</option>
                </select>
                <button
                  className="btn w-full"
                  disabled={busy || secondsLeft === 0 || (sel.surgeMultiplier > 1 && !ack)}
                  onClick={book}
                >
                  {secondsLeft === 0
                    ? "Price expired, tap See prices"
                    : `Book ${sel.vehicleType} · ${rupees(sel.total)} (${secondsLeft}s)`}
                </button>
              </div>
            )}
          </div>
        )}
        {error && <p className="card text-sm text-red-600">{error}</p>}
      </div>
      <MapShell
        center={DEFAULT}
        pickup={pickup}
        drop={drop}
        polyline={route?.polyline}
        height={520}
        onMapClick={onMapClick}
      />
    </div>
  );
}
