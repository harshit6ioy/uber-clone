"use client";
import { useEffect, useState } from "react";
import { getProviders, signIn } from "next-auth/react";

const G = (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z"
    />
    <path
      fill="#34A853"
      d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z"
    />
    <path
      fill="#FBBC05"
      d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33Z"
    />
    <path
      fill="#EA4335"
      d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z"
    />
  </svg>
);

/** "Continue with Google". Shown always; if the server has no Google keys yet it explains how to add them. */
export default function GoogleButton({ label = "Continue with Google", callbackUrl = "/continue" }) {
  const [configured, setConfigured] = useState(null);
  const [note, setNote] = useState("");
  useEffect(() => {
    getProviders()
      .then((p) => setConfigured(Boolean(p?.google)))
      .catch(() => setConfigured(false));
  }, []);
  return (
    <div>
      <button
        type="button"
        className="flex w-full items-center justify-center gap-3 rounded-full bg-white px-5 py-3 text-sm font-bold text-neutral-800 transition hover:bg-neutral-100 active:translate-y-px"
        onClick={() => {
          if (configured === false)
            return setNote(
              "Google sign-in is not set up yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to your .env file (steps are in the README), then restart.",
            );
          signIn("google", { callbackUrl });
        }}
      >
        {G}
        {label}
      </button>
      {note && (
        <p role="status" className="mt-2 rounded-lg bg-surge/10 p-3 text-xs leading-relaxed text-surge">
          {note}
        </p>
      )}
    </div>
  );
}
