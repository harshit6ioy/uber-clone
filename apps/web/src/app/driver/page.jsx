"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import MapShell from "@/components/MapShell";
import { useSocket } from "@/hooks/useSocket";

const rupees = (p) => `₹${(p / 100).toFixed(0)}`;

export default function Driver() {
  const [info, setInfo] = useState(null);
  const [offers, setOffers] = useState([]);
  const [ride, setRide] = useState(null);
  const [otp, setOtp] = useState("");
  const [msg, setMsg] = useState("");
  const [myPos, setMyPos] = useState(null); // last GPS fix, drawn as the car on the map
  const rideIdRef = useRef(null);
  const api = async (url, method = "POST", body) => {
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    return res.json();
  };
  const loadInfo = useCallback(async () => {
    const j = await api("/api/driver/status", "GET");
    if (j.success) setInfo(j.data);
    else setMsg(j.error);
  }, []);
  const loadOffers = useCallback(async () => {
    const j = await api("/api/driver/offers", "GET");
    if (j.success) setOffers(j.data);
  }, []);
  const loadRide = useCallback(async () => {
    if (!rideIdRef.current) return;
    const j = await api(`/api/rides/${rideIdRef.current}`, "GET");
    if (j.success) {
      setRide(j.data);
      if (["COMPLETED", "CANCELLED"].includes(j.data.status)) {
        rideIdRef.current = null;
        loadInfo();
      }
    }
  }, [loadInfo]);
  useEffect(() => {
    loadInfo();
  }, [loadInfo]);
  useEffect(() => {
    const t = setInterval(() => {
      loadOffers();
      loadRide();
    }, 4000);
    return () => clearInterval(t);
  }, [loadOffers, loadRide]);
  useSocket({ "ride:offer": () => loadOffers(), "ride:status": () => loadRide() });
  // Send GPS every 5s while online
  useEffect(() => {
    if (!info?.isOnline || !navigator.geolocation) return;
    const send = () =>
      navigator.geolocation.getCurrentPosition(
        (p) => {
          setMyPos({ lat: p.coords.latitude, lng: p.coords.longitude });
          api("/api/driver/location", "PATCH", { lat: p.coords.latitude, lng: p.coords.longitude });
        },
        () => setMsg("Enable location access to receive rides"),
        { enableHighAccuracy: true },
      );
    send();
    const t = setInterval(send, 5000);
    return () => clearInterval(t);
  }, [info?.isOnline]);
  async function toggle() {
    const j = await api("/api/driver/status", "PATCH", { isOnline: !info?.isOnline });
    setMsg(j.success ? "" : j.error);
    loadInfo();
  }
  async function accept(id) {
    const j = await api(`/api/rides/${id}/accept`);
    if (!j.success) return setMsg(j.error);
    rideIdRef.current = id;
    setMsg("");
    loadRide();
  }
  async function step(name, body) {
    const j = await api(`/api/rides/${rideIdRef.current ?? ride.id}/${name}`, "POST", body);
    setMsg(j.success ? "" : j.error);
    loadRide();
  }
  if (!info)
    return (
      <p className="p-10 text-center text-mute" role="status">
        {msg || "Loading…"}
      </p>
    );
  const q = ride?.quote;
  const inRide = ride && !["COMPLETED", "CANCELLED"].includes(ride.status);
  // Where the driver is heading: the pickup until the trip starts, then the drop-off.
  const dest = q
    ? ride.status === "STARTED"
      ? { lat: q.dropLat, lng: q.dropLng }
      : { lat: q.pickupLat, lng: q.pickupLng }
    : null;
  const approved = info.status === "APPROVED";
  return (
    <div className="mx-auto grid max-w-6xl gap-5 px-4 py-6 lg:grid-cols-[400px_1fr]">
      <div className="space-y-4">
        {/* The big switch: this is the one thing a driver does most */}
        <section className="card">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm text-mute">{info.isOnline ? "You can get ride requests" : "You are offline"}</p>
              <h1 className="text-2xl font-extrabold">{info.isOnline ? "You're online" : "Ready to drive?"}</h1>
            </div>
            <button
              role="switch"
              aria-checked={info.isOnline}
              aria-label="Online"
              onClick={toggle}
              disabled={!approved}
              className={`relative h-9 w-16 shrink-0 rounded-full transition disabled:opacity-40 ${info.isOnline ? "bg-go" : "bg-line-strong"}`}
            >
              <span
                className={`absolute top-1 h-7 w-7 rounded-full bg-white shadow transition-all ${info.isOnline ? "left-8" : "left-1"}`}
              />
            </button>
          </div>
          <dl className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-ink-2 p-3">
              <dt className="text-xs text-mute">Wallet</dt>
              <dd className="num font-display text-2xl font-extrabold">{rupees(info.walletPaise)}</dd>
            </div>
            <div className="rounded-xl bg-ink-2 p-3">
              <dt className="text-xs text-mute">Rating</dt>
              <dd className="num font-display text-2xl font-extrabold">
                <span className="text-taxi">★</span> {info.rating.toFixed(1)}
              </dd>
            </div>
          </dl>
        </section>

        {!approved && (
          <section className="rounded-2xl border border-surge/40 bg-surge/10 p-4 text-sm">
            <p className="font-bold text-surge">
              {info.status === "REJECTED" ? "Your application was not approved" : "Waiting for approval"}
            </p>
            <p className="mt-1 text-mute">
              {info.status === "REJECTED"
                ? "Contact support if you think this is a mistake."
                : "An admin checks every driver before they can go online. This page updates when you are approved."}
            </p>
          </section>
        )}
        {msg && (
          <p role="alert" className="rounded-xl border border-alert/40 bg-alert/10 p-3 text-sm text-alert">
            {msg}
          </p>
        )}

        {inRide && (
          <section className="card space-y-4 border-taxi/40">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold">Current ride</h2>
              <span className="chip bg-taxi/15 text-taxi">{ride.status.toLowerCase()}</span>
            </div>
            <p className="text-sm text-mute">
              {q.pickupAddress} <span className="text-snow">to</span> {q.dropAddress}
            </p>
            <p className="num font-display text-3xl font-extrabold">{rupees(ride.quotedFare)}</p>
            <a
              className="link text-sm"
              target="_blank"
              rel="noreferrer"
              href={`https://www.openstreetmap.org/?mlat=${dest.lat}&mlon=${dest.lng}#map=16/${dest.lat}/${dest.lng}`}
            >
              Open destination in OpenStreetMap
            </a>
            {ride.status === "ACCEPTED" && (
              <button className="btn btn-lg w-full" onClick={() => step("arrived")}>
                I have arrived
              </button>
            )}
            {ride.status === "ARRIVED" && (
              <div className="space-y-2">
                <label className="block text-sm font-semibold" htmlFor="trip-otp">
                  Ask the rider for their 4-digit code
                </label>
                <div className="flex gap-2">
                  <input
                    id="trip-otp"
                    className="input num text-center font-display text-xl font-bold tracking-[0.5em]"
                    inputMode="numeric"
                    maxLength={4}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  />
                  <button className="btn" disabled={otp.length < 4} onClick={() => step("start", { otp })}>
                    Start trip
                  </button>
                </div>
              </div>
            )}
            {ride.status === "STARTED" && (
              <button className="btn btn-lg w-full" onClick={() => step("complete")}>
                Complete trip
              </button>
            )}
            {["ACCEPTED", "ARRIVED"].includes(ride.status) && (
              <button className="btn-danger w-full" onClick={() => step("cancel")}>
                Cancel
              </button>
            )}
          </section>
        )}

        {info.isOnline && !rideIdRef.current && (
          <section className="space-y-3">
            <h2 className="text-lg font-extrabold">Ride requests</h2>
            {offers.length === 0 && (
              <p className="card flex items-center gap-3 text-sm text-mute">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-go opacity-60" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-go" />
                </span>
                Looking for riders near you…
              </p>
            )}
            {offers.map((o) => (
              <div key={o.rideId} className="ticket text-sm" style={{ "--stub": "4rem" }}>
                <div className="space-y-1 px-5 pb-5 pt-5">
                  <p className="font-semibold">{o.pickupAddress}</p>
                  <p className="text-mute">to {o.dropAddress}</p>
                  <div className="num flex items-baseline justify-between pt-2">
                    <span className="text-mute">{o.distanceToPickupKm} km to pickup</span>
                    <span className="font-display text-2xl font-extrabold">{rupees(o.fare)}</span>
                  </div>
                </div>
                <div className="ticket-stub flex items-center px-4">
                  <button className="btn w-full" onClick={() => accept(o.rideId)}>
                    Accept ride
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}
      </div>

      <MapShell
        center={myPos ?? (q ? { lat: q.pickupLat, lng: q.pickupLng } : { lat: 28.6139, lng: 77.209 })}
        pickup={inRide ? { lat: q.pickupLat, lng: q.pickupLng } : undefined}
        drop={inRide ? { lat: q.dropLat, lng: q.dropLng } : undefined}
        driver={myPos}
        polyline={inRide ? (q.polyline ?? undefined) : undefined}
        height="min(78vh, 680px)"
        className="lg:sticky lg:top-20"
      />
    </div>
  );
}
