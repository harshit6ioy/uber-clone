import { AppShell } from "@/components/layout/AppShell";

const nav = [
  { href: "/rider", label: "Book a ride" },
  { href: "/rider/history", label: "My rides" },
];

export default function RiderLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell area="Rider" nav={nav}>
      {children}
    </AppShell>
  );
}
