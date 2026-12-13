"use client";
import { useEffect, useMemo, useState } from "react";
import { Avatar } from "@/components/Nav";

const FILTERS = [
  ["PENDING", "Waiting"],
  ["APPROVED", "Approved"],
  ["REJECTED", "Rejected"],
  ["ALL", "All"],
];
const STATUS = { PENDING: "bg-surge/15 text-surge", APPROVED: "bg-go/15 text-go", REJECTED: "bg-alert/15 text-alert" };
const ICON = { BIKE: "🏍", AUTO: "🛺", CAR: "🚗" };

export default function Admin() {
  const [drivers, setDrivers] = useState(null);
  const [filter, setFilter] = useState("PENDING");
  const [error, setError] = useState("");
  const load = async () => {
    const j = await (await fetch("/api/admin/drivers")).json();
    if (j.success) setDrivers(j.data);
    else setError(j.error);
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
  const counts = useMemo(() => {
    const c = { ALL: drivers?.length ?? 0 };
    for (const d of drivers ?? []) c[d.status] = (c[d.status] ?? 0) + 1;
    return c;
  }, [drivers]);
  const shown = (drivers ?? []).filter((d) => filter === "ALL" || d.status === filter);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-3xl font-extrabold">Drivers</h1>
      <p className="mt-1 text-mute">New drivers can&apos;t go online until you approve them.</p>

      <div className="mt-6 flex flex-wrap gap-2" role="tablist">
        {FILTERS.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={filter === id}
            onClick={() => setFilter(id)}
            className={`rounded-full border px-4 py-1.5 text-sm font-semibold transition ${filter === id ? "border-taxi bg-taxi text-ink" : "border-line text-mute hover:text-snow"}`}
          >
            {label} <span className="num opacity-70">{counts[id] ?? 0}</span>
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-4 text-alert">
          {error}
        </p>
      )}
      {drivers && shown.length === 0 && (
        <p className="card mt-6 text-center text-mute">
          {filter === "PENDING" ? "Nobody is waiting for approval." : "No drivers here."}
        </p>
      )}
      <ul className="mt-6 space-y-3">
        {shown.map((d) => (
          <li key={d.id} className="card flex flex-wrap items-center gap-4">
            <Avatar name={d.user.name} size={44} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold">{d.user.name}</p>
              <p className="truncate text-sm text-mute">{d.user.email}</p>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                <span aria-hidden="true">{ICON[d.vehicleType]}</span>
                {d.vehicleName}
                <span className="chip bg-snow font-mono text-ink">{d.vehicleNo}</span>
              </p>
            </div>
            <span className={`chip ${STATUS[d.status] ?? ""}`}>{d.status.toLowerCase()}</span>
            <div className="flex gap-2">
              <button className="btn" disabled={d.status === "APPROVED"} onClick={() => set(d.id, "APPROVED")}>
                Approve
              </button>
              <button className="btn-danger" disabled={d.status === "REJECTED"} onClick={() => set(d.id, "REJECTED")}>
                Reject
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
