import "./globals.css";
import type { Metadata } from "next";
import Providers from "@/components/Providers";
import Nav from "@/components/Nav";

export const metadata: Metadata = { title: "RideX", description: "Ride-hailing demo built with Next.js" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <Nav />
          <main className="mx-auto max-w-5xl p-4">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
