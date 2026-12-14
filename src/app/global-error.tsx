"use client";

// Last resort when the root layout itself fails: must render its own <html>.
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body
        style={{ fontFamily: "system-ui, sans-serif", textAlign: "center", padding: "4rem 1.5rem" }}
      >
        <h1>RideX is having trouble</h1>
        <p>Please refresh the page in a moment.</p>
        <button onClick={reset} style={{ padding: "0.6rem 1.2rem", marginTop: "1rem" }}>
          Try again
        </button>
      </body>
    </html>
  );
}
