"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSocket } from "@/hooks/useSocket";

const rupees = (p) => `₹${(p / 100).toFixed(0)}`;

export default function Driver() {
  const [info, setInfo] = useState(null);
  const [offers, setOffers] = useState([]);
  const [ride, setRide] = useState(null);
  const [otp, setOtp] = useState("");
  const [msg, setMsg] = useState("");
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
        (p) => api("/api/driver/location", "PATCH", { lat: p.coords.latitude, lng: p.coords.longitude }),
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
  if (!info) return <p>{msg || "Loading..."}</p>;
  const q = ride?.quote;
  // Where the driver is heading: the pickup until the trip starts, then the drop-off.
  const dest = q
    ? ride.status === "STARTED"
      ? { lat: q.dropLat, lng: q.dropLng }
      : { lat: q.pickupLat, lng: q.pickupLng }
    : null;
  return (
    <div className="mx-auto max-w-lg space-y-3">
      <div className="card flex items-center justify-between">
        <div className="text-sm">
          <div>
            Status: <b>{info.status}</b> · ⭐ {info.rating.toFixed(1)}
          </div>
          <div>
            Wallet: <b>{rupees(info.walletPaise)}</b>
          </div>
        </div>
        <button className="btn" onClick={toggle} disabled={info.status !== "APPROVED"}>
          {info.isOnline ? "Go offline" : "Go online"}
        </button>
      </div>
      {info.status !== "APPROVED" && <p className="card text-sm">Your account is awaiting admin approval.</p>}
      {msg && <p className="card text-sm text-red-600">{msg}</p>}

      {ride && !["COMPLETED", "CANCELLED"].includes(ride.status) && (
        <div className="card space-y-2">
          <h2 className="font-semibold">Current ride: {ride.status}</h2>
          <p className="text-sm">
            {q.pickupAddress} → {q.dropAddress}
          </p>
          <p className="text-sm">
            Fare: <b>{rupees(ride.quotedFare)}</b>
          </p>
          <a
            className="text-sm underline"
            target="_blank"
            rel="noreferrer"
            href={`https://www.openstreetmap.org/?mlat=${dest.lat}&mlon=${dest.lng}#map=16/${dest.lat}/${dest.lng}`}
          >
            Show destination on map
          </a>
          {ride.status === "ACCEPTED" && (
            <button className="btn w-full" onClick={() => step("arrived")}>
              I have arrived
            </button>
          )}
          {ride.status === "ARRIVED" && (
            <div className="flex gap-2">
              <input
                className="input"
                placeholder="Rider OTP"
                maxLength={4}
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
              />
              <button className="btn" onClick={() => step("start", { otp })}>
                Start
              </button>
            </div>
          )}
          {ride.status === "STARTED" && (
            <button className="btn w-full" onClick={() => step("complete")}>
              Complete trip
            </button>
          )}
          {["ACCEPTED", "ARRIVED"].includes(ride.status) && (
            <button className="btn-ghost w-full" onClick={() => step("cancel")}>
              Cancel
            </button>
          )}
        </div>
      )}

      {info.isOnline && !rideIdRef.current && (
        <div className="space-y-2">
          <h2 className="font-semibold">Ride requests</h2>
          {offers.length === 0 && <p className="card text-sm text-neutral-500">Waiting for requests nearby...</p>}
          {offers.map((o) => (
            <div key={o.rideId} className="card space-y-1 text-sm">
              <div>
                {o.pickupAddress} → {o.dropAddress}
              </div>
              <div>
                {o.distanceToPickupKm} km away · <b>{rupees(o.fare)}</b>
              </div>
              <button className="btn w-full" onClick={() => accept(o.rideId)}>
                Accept
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
