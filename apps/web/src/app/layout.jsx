import "./globals.css";
import Providers from "@/components/Providers";
import Nav from "@/components/Nav";

export const metadata = { title: "RideX", description: "Ride-hailing demo built with Next.js" };

export default function RootLayout({ children }) {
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
