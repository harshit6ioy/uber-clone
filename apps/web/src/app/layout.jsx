import "@fontsource-variable/bricolage-grotesque/opsz.css";
import "@fontsource-variable/figtree";
import "./globals.css";
import Providers from "@/components/Providers";
import Nav from "@/components/Nav";

export const metadata = {
  title: "RideX: rides with the fare locked up front",
  description:
    "Book a car, auto or bike. See the price before you book, watch your driver arrive live, and get a fair answer if anything looks wrong.",
};
export const viewport = { themeColor: "#0b1020", colorScheme: "dark" };

export default function RootLayout({ children }) {
  return (
    <html lang="en" style={{ colorScheme: "dark" }}>
      <head>
        {/* The app is already dark: tell dark-mode browser extensions not to re-colour it */}
        <meta name="darkreader-lock" />
      </head>
      <body>
        <Providers>
          <Nav />
          <main>{children}</main>
        </Providers>
      </body>
    </html>
  );
}
