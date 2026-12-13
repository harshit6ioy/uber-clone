"use client";
import { useCallback, useEffect, useState } from "react";
import MapShell from "@/components/MapShell";
import { useSocket } from "@/hooks/useSocket";

const rupees = (p) => `₹${(p / 100).toFixed(2)}`;
const LABEL = {
  REQUESTED: "Looking for a driver...",
  ACCEPTED: "Driver is on the way",
  ARRIVED: "Driver has arrived",
  STARTED: "Trip in progress",
  COMPLETED: "Trip completed",
  CANCELLED: "Ride cancelled",
  NO_DRIVER: "No driver found",
};

export default function RideView({ params }) {
  const [ride, setRide] = useState(null);
  const [driverPos, setDriverPos] = useState(null);
  const [msg, setMsg] = useState("");
  const [score, setScore] = useState(5);
  const load = useCallback(async () => {
    const res = await fetch(`/api/rides/${params.id}`);
    const json = await res.json();
    if (json.success) {
      setRide(json.data);
      if (json.data.driver?.lat != null)
        setDriverPos((p) => p ?? { lat: json.data.driver.lat, lng: json.data.driver.lng });
    }
  }, [params.id]);
  useEffect(() => {
    load();
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [load]); // polling fallback
  useSocket({
    "ride:status": (p) => p.rideId === params.id && load(),
    "driver:location": (p) => p.rideId === params.id && setDriverPos({ lat: p.lat, lng: p.lng }),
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
  async function dispute() {
    const reason = window.prompt("Reason: OVERCHARGED, DETOUR, NO_SHOW or OTHER", "OVERCHARGED");
    if (!reason) return;
    const j = await post("/api/disputes", { rideId: params.id, reason: reason.toUpperCase() });
    setMsg(j.success ? `${j.data.resolution ?? "Under review"}: ${j.data.explanation}` : j.error);
  }
  if (!ride) return <p>Loading...</p>;
  const q = ride.quote;
  const active = ["REQUESTED", "ACCEPTED", "ARRIVED"].includes(ride.status);
  return (
    <div className="grid gap-4 md:grid-cols-[360px_1fr]">
      <div className="space-y-3">
        <div className="card space-y-1">
          <h1 className="text-lg font-semibold">{LABEL[ride.status]}</h1>
          <p className="text-sm text-neutral-600">
            {q.pickupAddress} → {q.dropAddress}
          </p>
          <p className="text-sm">
            Locked fare: <b>{rupees(ride.quotedFare)}</b>
            {ride.finalFare != null && (
              <>
                {" "}
                · Final: <b>{rupees(ride.finalFare)}</b>
              </>
            )}
          </p>
          {ride.waitFee > 0 && <p className="text-xs text-neutral-500">Includes waiting fee {rupees(ride.waitFee)}</p>}
        </div>
        {ride.driver && (
          <div className="card text-sm">
            <b>{ride.driver.name}</b> · ⭐ {ride.driver.rating.toFixed(1)}
            <br />
            {ride.driver.vehicleName} · {ride.driver.vehicleNo}
          </div>
        )}
        {ride.otp && ["ACCEPTED", "ARRIVED"].includes(ride.status) && (
          <div className="card text-center">
            <p className="text-xs text-neutral-500">Share this OTP with your driver to start</p>
            <p className="text-3xl font-bold tracking-widest">{ride.otp}</p>
          </div>
        )}
        {active && (
          <button
            className="btn-ghost w-full"
            onClick={async () => {
              await post(`/api/rides/${params.id}/cancel`);
              load();
            }}
          >
            Cancel ride
          </button>
        )}
        {ride.status === "COMPLETED" && ride.payment?.status === "PENDING" && ride.paymentMethod === "ONLINE" && (
          <button className="btn w-full" onClick={payOnline}>
            Pay {rupees(ride.finalFare)}
          </button>
        )}
        {ride.status === "COMPLETED" && (
          <div className="card space-y-2">
            {!ride.rating && (
              <div className="flex items-center gap-2">
                <select className="input" value={score} onChange={(e) => setScore(Number(e.target.value))}>
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={n}>
                      {n} ★
                    </option>
                  ))}
                </select>
                <button
                  className="btn"
                  onClick={async () => {
                    const j = await post(`/api/rides/${params.id}/rate`, { score });
                    setMsg(j.success ? "Thanks for rating" : j.error);
                    load();
                  }}
                >
                  Rate
                </button>
              </div>
            )}
            <button className="btn-ghost w-full" onClick={dispute}>
              Report a problem with the fare
            </button>
          </div>
        )}
        {msg && <p className="card text-sm">{msg}</p>}
      </div>
      <MapShell
        center={{ lat: q.pickupLat, lng: q.pickupLng }}
        pickup={{ lat: q.pickupLat, lng: q.pickupLng }}
        drop={{ lat: q.dropLat, lng: q.dropLng }}
        driver={driverPos}
        polyline={q.polyline ?? undefined}
        height={520}
      />
    </div>
  );
}
