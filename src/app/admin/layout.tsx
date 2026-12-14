import { AppShell } from "@/components/layout/AppShell";

const nav = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/drivers", label: "Drivers" },
  { href: "/admin/users", label: "Users" },
  { href: "/admin/rides", label: "Rides" },
  { href: "/admin/pricing", label: "Pricing" },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell area="Admin" nav={nav}>
      {children}
    </AppShell>
  );
}
