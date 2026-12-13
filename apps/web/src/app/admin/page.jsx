"use client";
import { useEffect, useState } from "react";

export default function Admin() {
  const [drivers, setDrivers] = useState([]);
  const [error, setError] = useState("");
  const load = async () => {
    const j = await (await fetch("/api/admin/drivers")).json();
    j.success ? setDrivers(j.data) : setError(j.error);
  };
  useEffect(() => {
    load();
  }, []);
  const set = async (id, status) => {
    await fetch(`/api/admin/drivers/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    load();
  };
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">Drivers</h1>
      {error && <p className="text-red-600">{error}</p>}
      {drivers.map((d) => (
        <div key={d.id} className="card flex items-center justify-between text-sm">
          <div>
            <b>{d.user.name}</b> ({d.user.email})<br />
            {d.vehicleType} · {d.vehicleName} · {d.vehicleNo} · <b>{d.status}</b>
          </div>
          <div className="flex gap-2">
            <button className="btn" disabled={d.status === "APPROVED"} onClick={() => set(d.id, "APPROVED")}>
              Approve
            </button>
            <button className="btn-ghost" disabled={d.status === "REJECTED"} onClick={() => set(d.id, "REJECTED")}>
              Reject
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
