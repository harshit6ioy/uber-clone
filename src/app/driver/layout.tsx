import { AppShell } from "@/components/layout/AppShell";

const nav = [
  { href: "/driver", label: "Dashboard" },
  { href: "/driver/history", label: "Trips" },
  { href: "/driver/earnings", label: "Earnings" },
];

export default function DriverLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell area="Driver" nav={nav}>
      {children}
    </AppShell>
  );
}
