"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import AuthShell from "@/components/AuthShell";
import CodeStep from "@/components/CodeStep";
import GoogleButton from "@/components/GoogleButton";
import { authMessage, postJson } from "@/lib/authText";

function Form() {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState("code"); // "code" (email me a code) | "password"
  const [step, setStep] = useState("email"); // "email" | "code"
  const [purpose, setPurpose] = useState("LOGIN"); // SIGNUP when finishing verification of a new account
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState({});
  const [error, setError] = useState(params.get("error") ? authMessage(params.get("error")) : "");
  const [needsVerify, setNeedsVerify] = useState(false);
  const [busy, setBusy] = useState(false);

  const done = () => {
    router.replace("/continue");
    router.refresh();
  };

  async function sendCode(forPurpose) {
    setBusy(true);
    setError("");
    const r = await postJson("/api/auth/otp/request", { email, purpose: forPurpose });
    setBusy(false);
    if (!r.ok)
      return setError(r.status === 429 && r.json?.error ? r.json.error : authMessage(r.json?.code ?? "FAILED"));
    setPurpose(forPurpose);
    setSent(r.json.data);
    setStep("code");
  }

  async function verify(code) {
    setBusy(true);
    setError("");
    const res = await signIn("otp", { email, code, purpose, redirect: false });
    if (res?.error) {
      setBusy(false);
      return setError(authMessage(res.error));
    }
    done();
  }

  async function passwordLogin(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNeedsVerify(false);
    const res = await signIn("credentials", { email, password, redirect: false });
    if (res?.error) {
      setBusy(false);
      if (res.error === "EMAIL_NOT_VERIFIED") setNeedsVerify(true);
      return setError(authMessage(res.error));
    }
    done();
  }

  if (step === "code")
    return (
      <AuthShell title="Check your email" subtitle="Enter the code to continue.">
        <CodeStep
          email={email}
          purpose={purpose}
          delivery={sent.delivery}
          devCode={sent.devCode}
          onSubmit={verify}
          onBack={() => {
            setStep("email");
            setError("");
          }}
          error={error}
          busy={busy}
        />
      </AuthShell>
    );

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in to book a ride or start driving."
      footer={
        <>
          New to RideX?{" "}
          <Link href="/register" className="link">
            Create an account
          </Link>
        </>
      }
    >
      <GoogleButton />
      <div className="my-6 flex items-center gap-3 text-xs text-mute" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />
        or use your email
        <span className="h-px flex-1 bg-line" />
      </div>

      <div
        className="mb-5 grid grid-cols-2 rounded-full border border-line bg-surface p-1 text-sm font-semibold"
        role="tablist"
      >
        {[
          ["code", "Email code"],
          ["password", "Password"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={mode === id}
            onClick={() => {
              setMode(id);
              setError("");
              setNeedsVerify(false);
            }}
            className={`rounded-full py-2 transition ${mode === id ? "bg-taxi text-ink" : "text-mute hover:text-snow"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === "code" ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            sendCode("LOGIN");
          }}
        >
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold">Email</span>
            <input
              className="input"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-alert">
              {error}
            </p>
          )}
          <button className="btn btn-lg w-full" disabled={busy}>
            {busy ? "Sending…" : "Email me a code"}
          </button>
          <p className="text-xs text-mute">No password needed. We&apos;ll email you a 6-digit code.</p>
        </form>
      ) : (
        <form className="space-y-4" onSubmit={passwordLogin}>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold">Email</span>
            <input
              className="input"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-semibold">Password</span>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-alert">
              {error}
            </p>
          )}
          {needsVerify && (
            <button type="button" className="btn-ghost w-full" disabled={busy} onClick={() => sendCode("SIGNUP")}>
              Email me a verification code
            </button>
          )}
          <button className="btn btn-lg w-full" disabled={busy}>
            {busy ? "Logging in…" : "Log in"}
          </button>
        </form>
      )}
    </AuthShell>
  );
}

export default function Login() {
  return (
    <Suspense>
      <Form />
    </Suspense>
  );
}
