"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { apiFetch } from "@/lib/api-client";

type Role = "RIDER" | "DRIVER" | "ADMIN";
type AdminUser = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  isActive: boolean;
  createdAt: string;
  driverStatus: "PENDING" | "APPROVED" | "REJECTED" | null;
  isOnline: boolean;
  rideCount: number;
};
type Page = { items: AdminUser[]; page: number; limit: number; total: number };

const LIMIT = 20;
const ROLES: { value: Role | ""; label: string }[] = [
  { value: "", label: "Everyone" },
  { value: "RIDER", label: "Riders" },
  { value: "DRIVER", label: "Drivers" },
  { value: "ADMIN", label: "Admins" },
];

function UserRow({ u, me }: { u: AdminUser; me: boolean }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const toggle = useMutation({
    mutationFn: () =>
      apiFetch(`/api/admin/users/${u.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !u.isActive }),
      }),
    onSuccess: () => {
      setConfirming(false);
      void queryClient.invalidateQueries({ queryKey: ["admin-users"] });
    },
  });

  return (
    <li className="space-y-2 p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold text-zinc-900">
            {u.name}
            {!u.isActive && (
              <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
                Deactivated
              </span>
            )}
          </p>
          <p className="truncate text-sm text-zinc-600">
            {u.email}
            {u.phone ? ` · ${u.phone}` : ""}
          </p>
          <p className="text-xs text-zinc-500">
            {u.role.charAt(0) + u.role.slice(1).toLowerCase()}
            {u.driverStatus && ` · ${u.driverStatus.toLowerCase()}`}
            {u.isOnline && " · 🟢 online"} · {u.rideCount} ride{u.rideCount === 1 ? "" : "s"} ·
            joined {new Date(u.createdAt).toLocaleDateString("en-IN")}
          </p>
        </div>
        {!me &&
          (confirming ? (
            <div className="flex gap-2">
              <Button
                variant={u.isActive ? "danger" : "primary"}
                loading={toggle.isPending}
                onClick={() => toggle.mutate()}
              >
                {u.isActive ? "Yes, deactivate" : "Yes, reactivate"}
              </Button>
              <Button variant="secondary" onClick={() => setConfirming(false)}>
                No
              </Button>
            </div>
          ) : (
            <Button variant="secondary" onClick={() => setConfirming(true)}>
              {u.isActive ? "Deactivate" : "Reactivate"}
            </Button>
          ))}
        {me && <span className="text-xs text-zinc-500">This is you</span>}
      </div>
      {toggle.isError && <Alert>{toggle.error.message}</Alert>}
    </li>
  );
}

export function UserManager() {
  const myId = useSession().data?.user?.id;
  const [role, setRole] = useState<Role | "">("");
  const [draft, setDraft] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
  if (role) params.set("role", role);
  if (q) params.set("q", q);

  const { data, isPending, isError, error, isFetching, isPlaceholderData } = useQuery({
    queryKey: ["admin-users", role, q, page],
    queryFn: () => apiFetch<Page>(`/api/admin/users?${params}`),
    placeholderData: keepPreviousData,
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;

  return (
    <div className="space-y-4">
      <form
        role="search"
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQ(draft.trim());
          setPage(1);
        }}
      >
        <input
          aria-label="Search users"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Search name, email or phone"
          className="flex-1 rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
        />
        <Button type="submit" loading={isFetching && !isPending}>
          Search
        </Button>
      </form>
      <div className="flex gap-1 overflow-x-auto rounded-xl bg-zinc-100 p-1" role="tablist">
        {ROLES.map((r) => (
          <button
            key={r.value}
            role="tab"
            aria-selected={role === r.value}
            onClick={() => {
              setRole(r.value);
              setPage(1);
            }}
            className={`flex-1 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap ${role === r.value ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600"}`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {isError && <Alert>{error.message}</Alert>}
      {isPending ? (
        <div className="h-48 animate-pulse rounded-xl bg-zinc-100" />
      ) : (
        data && (
          <>
            <p className="text-sm text-zinc-600">
              {isPlaceholderData
                ? "Searching…"
                : `${data.total} user${data.total === 1 ? "" : "s"}${q ? ` matching “${q}”` : ""}`}
            </p>
            {data.items.length === 0 ? (
              <p className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-600">
                No users found.
              </p>
            ) : (
              <ul
                className={`divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white ${isPlaceholderData ? "opacity-60" : ""}`}
              >
                {data.items.map((u) => (
                  <UserRow key={u.id} u={u} me={u.id === myId} />
                ))}
              </ul>
            )}
            {pages > 1 && (
              <div className="flex items-center justify-between">
                <Button variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>
                  Previous
                </Button>
                <span className="text-sm text-zinc-600">
                  Page {page} of {pages}
                </span>
                <Button
                  variant="secondary"
                  disabled={page >= pages}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </>
        )
      )}
    </div>
  );
}
