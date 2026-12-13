"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import MapShell from "@/components/MapShell";
import { useSocket } from "@/hooks/useSocket";

const rupees = (p) => `₹${(p / 100).toFixed(2)}`;
const LABEL = {
  REQUESTED: "Looking for a driver…",
  ACCEPTED: "Driver is on the way",
  ARRIVED: "Driver has arrived",
  STARTED: "Trip in progress",
  COMPLETED: "Trip completed",
  CANCELLED: "Ride cancelled",
  NO_DRIVER: "No driver found",
};

const STEPS = [
  ["REQUESTED", "Requested"],
  ["ACCEPTED", "Driver coming"],
  ["ARRIVED", "Arrived"],
  ["STARTED", "On trip"],
  ["COMPLETED", "Done"],
];
const REASONS = [
  ["OVERCHARGED", "I was overcharged"],
  ["DETOUR", "The driver took a detour"],
  ["NO_SHOW", "The driver didn't show up"],
  ["OTHER", "Something else"],
];
const FAILED = ["CANCELLED", "NO_DRIVER"];

const km = (m) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);

/** "Arriving in 5 min" text for the card and the bubble on the map. */
function etaText(ride) {
  const e = ride.eta;
  if (!e) return null;
  if (ride.status === "ARRIVED") return { big: "Driver is here", small: "Meet your driver at the pickup point" };
  const place = e.to === "drop" ? "destination" : "pickup";
  const big = e.minutes <= 1 ? "Less than 1 min" : `${e.minutes} min`;
  const prefix = e.to === "drop" ? "Arriving at destination in " : "Driver arrives in ";
  return {
    big,
    bubble: e.minutes <= 1 ? "< 1 min" : `${e.minutes} min`,
    small: `${prefix}${big === "Less than 1 min" ? "under a minute" : big} · ${km(e.distanceM)} from ${place}${
      e.stale ? " · driver location not updating" : ""
    }${e.source === "estimate" ? " (approximate)" : ""}`,
  };
}

export default function RideView({ params }) {
  const [ride, setRide] = useState(null);
  const [driverPos, setDriverPos] = useState(null);
  const [msg, setMsg] = useState("");
  const [score, setScore] = useState(5);
  const [reasonOpen, setReasonOpen] = useState(false);
  const lastSocketMove = useRef(0); // when the websocket last gave us a driver position
  const lastLoad = useRef(0);
  const load = useCallback(async () => {
    lastLoad.current = Date.now();
    const res = await fetch(`/api/rides/${params.id}`);
    const json = await res.json();
    if (json.success) {
      setRide(json.data);
      // Polling keeps the car moving even if the websocket is down. A fresh socket position wins over a poll.
      if (json.data.driver?.lat != null && Date.now() - lastSocketMove.current > 6000)
        setDriverPos({ lat: json.data.driver.lat, lng: json.data.driver.lng });
    }
  }, [params.id]);
  useEffect(() => {
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [load]); // polling fallback
  useSocket({
    "ride:status": (p) => p.rideId === params.id && load(),
    "driver:location": (p) => {
      if (p.rideId !== params.id) return;
      lastSocketMove.current = Date.now();
      setDriverPos({ lat: p.lat, lng: p.lng });
      if (Date.now() - lastLoad.current > 3000) load(); // refresh the ETA (at most every 3 seconds)
    },
  });
  async function post(url, body) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    return res.json();
  }
  async function payOnline() {
    const j = await post("/api/payments/order", { rideId: params.id });
    if (!j.success) return setMsg(j.error);
    await new Promise((resolve) => {
      if (window.Razorpay) return resolve();
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.onload = () => resolve();
      document.body.appendChild(s);
    });
    new window.Razorpay({
      key: j.data.keyId,
      order_id: j.data.orderId,
      amount: j.data.amount,
      currency: "INR",
      name: "RideX",
      handler: async (r) => {
        const v = await post("/api/payments/verify", r);
        setMsg(v.success ? "Payment successful" : v.error);
        load();
      },
    }).open();
  }
  async function dispute(reason) {
    setReasonOpen(false);
    const j = await post("/api/disputes", { rideId: params.id, reason });
    setMsg(j.success ? `${j.data.resolution ?? "Under review"}: ${j.data.explanation}` : j.error);
  }
  if (!ride)
    return (
      <p className="p-10 text-center text-mute" role="status">
        Loading your ride…
      </p>
    );
  const q = ride.quote;
  const active = ["REQUESTED", "ACCEPTED", "ARRIVED"].includes(ride.status);
  const eta = etaText(ride);
  const stepIndex = STEPS.findIndex(([id]) => id === ride.status);
  return (
    <div className="mx-auto grid max-w-6xl gap-5 px-4 py-6 lg:grid-cols-[400px_1fr]">
      <div className="space-y-4">
        <section className="card">
          <h1 className="text-2xl font-extrabold">{LABEL[ride.status]}</h1>
          <p className="mt-1 text-sm text-mute">
            {q.pickupAddress} <span className="text-snow">to</span> {q.dropAddress}
          </p>
          {FAILED.includes(ride.status) ? (
            <p className="chip mt-4 bg-alert/15 text-alert">{LABEL[ride.status]}</p>
          ) : (
            <ol className="mt-5 flex items-start" aria-label="Ride progress">
              {STEPS.map(([id, label], i) => {
                const done = i < stepIndex;
                const now = i === stepIndex;
                return (
                  <li
                    key={id}
                    className="relative flex flex-1 flex-col items-center text-center"
                    aria-current={now ? "step" : undefined}
                  >
                    {i > 0 && (
                      <span
                        className={`absolute right-1/2 top-[9px] h-0.5 w-full ${i <= stepIndex ? "bg-taxi" : "bg-line"}`}
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={`relative z-10 grid h-5 w-5 place-items-center rounded-full text-[10px] font-black ${done ? "bg-taxi text-ink" : now ? "bg-taxi text-ink ring-4 ring-taxi/25" : "bg-line text-mute"}`}
                    >
                      {done ? "✓" : ""}
                    </span>
                    <span className={`mt-2 text-[11px] leading-tight ${now ? "font-bold text-snow" : "text-mute"}`}>
                      {label}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {eta && ["ACCEPTED", "ARRIVED", "STARTED"].includes(ride.status) && (
          <section className="card flex items-center gap-4 border-route/40">
            <div className="num shrink-0 whitespace-nowrap font-display text-4xl font-extrabold text-route">
              {eta.big}
            </div>
            <p className="text-sm text-mute">{eta.small}</p>
          </section>
        )}

        {ride.driver && (
          <section className="card flex items-center gap-4">
            <span
              className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-route/15 font-display text-xl font-bold text-route"
              aria-hidden="true"
            >
              {ride.driver.name.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold">{ride.driver.name}</p>
              <p className="truncate text-sm text-mute">{ride.driver.vehicleName}</p>
            </div>
            <div className="text-right">
              <p className="chip bg-snow font-mono text-ink">{ride.driver.vehicleNo}</p>
              <p className="num mt-1 text-sm text-mute">⭐ {ride.driver.rating.toFixed(1)}</p>
            </div>
          </section>
        )}

        {ride.otp && ["ACCEPTED", "ARRIVED"].includes(ride.status) && (
          <section className="card">
            <p className="text-sm text-mute">Tell your driver this code to start the trip</p>
            <div className="mt-3 flex gap-2" aria-label={`Trip code ${ride.otp.split("").join(" ")}`}>
              {String(ride.otp)
                .split("")
                .map((d, i) => (
                  <span
                    key={i}
                    className="num grid h-14 flex-1 place-items-center rounded-xl border border-line-strong bg-ink-2 font-display text-3xl font-extrabold text-taxi"
                  >
                    {d}
                  </span>
                ))}
            </div>
          </section>
        )}

        {/* The locked fare slip. After the trip it shows what was actually charged. */}
        <div className="ticket" style={{ "--stub": "3.25rem" }}>
          <div className="px-5 pb-5 pt-5">
            <p className="text-sm text-mute">Fare locked at booking</p>
            <p className="num font-display text-4xl font-extrabold">{rupees(ride.quotedFare)}</p>
            {ride.waitFee > 0 && (
              <p className="mt-1 text-xs text-mute">Includes a waiting fee of {rupees(ride.waitFee)}</p>
            )}
          </div>
          <div className="ticket-stub flex items-center justify-between px-5 text-sm">
            {ride.finalFare != null ? (
              <>
                <span className="text-mute">You pay</span>
                <span className="num font-display text-lg font-extrabold text-go">{rupees(ride.finalFare)}</span>
              </>
            ) : (
              <span className="text-xs text-mute">🔒 Traffic and detours can&apos;t raise this price.</span>
            )}
          </div>
        </div>

        {active && (
          <button
            className="btn-danger w-full"
            onClick={async () => {
              await post(`/api/rides/${params.id}/cancel`);
              load();
            }}
          >
            Cancel ride
          </button>
        )}

        {ride.status === "COMPLETED" && ride.payment?.status === "PENDING" && ride.paymentMethod === "ONLINE" && (
          <button className="btn btn-lg w-full" onClick={payOnline}>
            Pay {rupees(ride.finalFare)}
          </button>
        )}

        {ride.status === "COMPLETED" && (
          <section className="card space-y-4">
            {!ride.rating && (
              <div>
                <p className="mb-2 text-sm font-semibold">How was your ride?</p>
                <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      role="radio"
                      aria-checked={score === n}
                      aria-label={`${n} star${n > 1 ? "s" : ""}`}
                      className={`text-3xl transition ${n <= score ? "text-taxi" : "text-line-strong"}`}
                      onClick={() => setScore(n)}
                    >
                      ★
                    </button>
                  ))}
                  <button
                    className="btn ml-auto"
                    onClick={async () => {
                      const j = await post(`/api/rides/${params.id}/rate`, { score });
                      setMsg(j.success ? "Thanks for rating" : j.error);
                      load();
                    }}
                  >
                    Rate
                  </button>
                </div>
              </div>
            )}
            {!reasonOpen ? (
              <button className="btn-ghost w-full" onClick={() => setReasonOpen(true)}>
                Report a problem with the fare
              </button>
            ) : (
              <div>
                <p className="mb-2 text-sm font-semibold">What went wrong?</p>
                <div className="space-y-2">
                  {REASONS.map(([id, label]) => (
                    <button key={id} className="btn-ghost w-full !justify-start" onClick={() => dispute(id)}>
                      {label}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs text-mute">We check the trip&apos;s GPS record and answer straight away.</p>
              </div>
            )}
          </section>
        )}
        {msg && (
          <p role="status" className="card text-sm">
            {msg}
          </p>
        )}
      </div>
      <MapShell
        center={{ lat: q.pickupLat, lng: q.pickupLng }}
        pickup={{ lat: q.pickupLat, lng: q.pickupLng }}
        drop={{ lat: q.dropLat, lng: q.dropLng }}
        driver={driverPos}
        driverLabel={eta?.bubble}
        polyline={q.polyline ?? undefined}
        height="min(78vh, 680px)"
        className="lg:sticky lg:top-20"
      />
    </div>
  );
}
