"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { apiFetch } from "@/lib/api-client";

type Status = "PENDING" | "APPROVED" | "REJECTED";

type AdminDriver = {
  id: string;
  status: Status;
  rejectionReason: string | null;
  vehicleType: "BIKE" | "AUTO" | "CAR";
  vehicleNo: string;
  vehicleName: string;
  isOnline: boolean;
  createdAt: string;
  user: { name: string; email: string; phone: string | null };
};

type Page = { items: AdminDriver[]; page: number; limit: number; total: number };

const TABS: { value: Status; label: string }[] = [
  { value: "PENDING", label: "Pending" },
  { value: "APPROVED", label: "Approved" },
  { value: "REJECTED", label: "Rejected" },
];
const ICON = { BIKE: "🏍️", AUTO: "🛺", CAR: "🚗" } as const;

function DriverRow({ d }: { d: AdminDriver }) {
  const queryClient = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const decide = useMutation({
    mutationFn: (body: { status: "APPROVED" | "REJECTED"; reason?: string }) =>
      apiFetch(`/api/admin/drivers/${d.id}`, { method: "PATCH", body: JSON.stringify(body) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin-drivers"] }),
  });

  return (
    <li className="space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-zinc-900">{d.user.name}</p>
          <p className="truncate text-sm text-zinc-600">
            {d.user.email}
            {d.user.phone ? ` · ${d.user.phone}` : ""}
          </p>
          <p className="mt-1 text-sm text-zinc-800">
            {ICON[d.vehicleType]} {d.vehicleName} · <span className="font-mono">{d.vehicleNo}</span>
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Applied {new Date(d.createdAt).toLocaleDateString("en-IN")}
            {d.status === "APPROVED" && (d.isOnline ? " · 🟢 online" : " · offline")}
            {d.status === "REJECTED" && d.rejectionReason ? ` · Reason: ${d.rejectionReason}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          {d.status !== "APPROVED" && (
            <Button
              loading={decide.isPending && !rejecting}
              onClick={() => decide.mutate({ status: "APPROVED" })}
            >
              Approve
            </Button>
          )}
          {d.status !== "REJECTED" && !rejecting && (
            <Button variant="secondary" onClick={() => setRejecting(true)}>
              {d.status === "APPROVED" ? "Revoke" : "Reject"}
            </Button>
          )}
        </div>
      </div>
      {rejecting && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            decide.mutate({ status: "REJECTED", reason });
          }}
        >
          <input
            autoFocus
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason, e.g. vehicle number doesn't match RC"
            aria-label="Rejection reason"
            className="min-w-0 flex-1 rounded-lg border border-zinc-300 px-3 py-2 text-sm"
          />
          <Button type="submit" variant="danger" loading={decide.isPending}>
            Confirm
          </Button>
          <Button type="button" variant="ghost" onClick={() => setRejecting(false)}>
            Cancel
          </Button>
        </form>
      )}
      {decide.isError && <Alert>{decide.error.message}</Alert>}
    </li>
  );
}

export function DriverApprovals() {
  const [tab, setTab] = useState<Status>("PENDING");
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["admin-drivers", tab, page],
    queryFn: () => apiFetch<Page>(`/api/admin/drivers?status=${tab}&page=${page}&limit=20`),
  });
  const pages = query.data ? Math.max(1, Math.ceil(query.data.total / query.data.limit)) : 1;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-zinc-900">Drivers</h1>
        <div className="flex gap-1 rounded-xl bg-zinc-100 p-1">
          {TABS.map((t) => (
            <button
              key={t.value}
              onClick={() => {
                setTab(t.value);
                setPage(1);
              }}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium ${tab === t.value ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {query.isPending ? (
        <div className="h-40 animate-pulse rounded-2xl bg-zinc-100" />
      ) : query.isError ? (
        <Alert>{query.error.message}</Alert>
      ) : query.data.items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center text-sm text-zinc-500">
          No {tab.toLowerCase()} drivers.
        </p>
      ) : (
        <ul className="divide-y divide-zinc-100 rounded-2xl border border-zinc-200 bg-white">
          {query.data.items.map((d) => (
            <DriverRow key={d.id} d={d} />
          ))}
        </ul>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            Previous
          </Button>
          <span className="text-zinc-600">
            Page {page} of {pages}
          </span>
          <Button
            variant="secondary"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </section>
  );
}
