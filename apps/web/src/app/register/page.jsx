"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import AuthShell from "@/components/AuthShell";
import CodeStep from "@/components/CodeStep";
import GoogleButton from "@/components/GoogleButton";
import { authMessage, postJson } from "@/lib/authText";

const VEHICLES = [
  ["BIKE", "🏍", "Bike"],
  ["AUTO", "🛺", "Auto"],
  ["CAR", "🚗", "Car"],
];

function Form() {
  const router = useRouter();
  const params = useSearchParams();
  const [role, setRole] = useState(params.get("role") === "DRIVER" ? "DRIVER" : "RIDER");
  const [f, setF] = useState({ name: "", email: "", password: "", vehicleType: "CAR", vehicleNo: "", vehicleName: "" });
  const [step, setStep] = useState("form");
  const [sent, setSent] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const body = { name: f.name, email: f.email, password: f.password, role };
    if (role === "DRIVER")
      Object.assign(body, { vehicleType: f.vehicleType, vehicleNo: f.vehicleNo, vehicleName: f.vehicleName });
    const r = await postJson("/api/auth/register", body);
    setBusy(false);
    if (!r.ok) return setError(r.json?.error ?? authMessage("FAILED"));
    setSent(r.json.data);
    setStep("code");
  }

  async function verify(code) {
    setBusy(true);
    setError("");
    const res = await signIn("otp", { email: f.email, code, purpose: "SIGNUP", redirect: false });
    if (res?.error) {
      setBusy(false);
      return setError(authMessage(res.error));
    }
    router.replace("/continue");
    router.refresh();
  }

  if (step === "code")
    return (
      <AuthShell title="Verify your email" subtitle="One last step before you can start.">
        <CodeStep
          email={f.email}
          purpose="SIGNUP"
          delivery={sent.delivery}
          devCode={sent.devCode}
          onSubmit={verify}
          onBack={() => {
            setStep("form");
            setError("");
          }}
          error={error}
          busy={busy}
        />
      </AuthShell>
    );

  return (
    <AuthShell
      title={role === "DRIVER" ? "Drive with RideX" : "Create your account"}
      subtitle={
        role === "DRIVER"
          ? "Earn on your own schedule. An admin approves new drivers."
          : "Book a ride with a price that stays locked."
      }
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="link">
            Log in
          </Link>
        </>
      }
    >
      <div
        className="mb-6 grid grid-cols-2 rounded-full border border-line bg-surface p-1 text-sm font-semibold"
        role="tablist"
        aria-label="I want to"
      >
        {[
          ["RIDER", "I want to ride"],
          ["DRIVER", "I want to drive"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={role === id}
            onClick={() => setRole(id)}
            className={`rounded-full py-2 transition ${role === id ? "bg-taxi text-ink" : "text-mute hover:text-snow"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {role === "RIDER" ? (
        <>
          <GoogleButton label="Sign up with Google" />
          <div className="my-6 flex items-center gap-3 text-xs text-mute" aria-hidden="true">
            <span className="h-px flex-1 bg-line" />
            or use your email
            <span className="h-px flex-1 bg-line" />
          </div>
        </>
      ) : (
        <p className="mb-5 rounded-xl border border-line bg-surface p-3 text-sm text-mute">
          Drivers sign up with the form below, because we need your vehicle details.
        </p>
      )}

      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">Full name</span>
          <input className="input" autoComplete="name" value={f.name} onChange={set("name")} required minLength={2} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">Email</span>
          <input
            className="input"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={f.email}
            onChange={set("email")}
            required
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">Password</span>
          <input
            className="input"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            value={f.password}
            onChange={set("password")}
            required
            minLength={8}
          />
        </label>

        {role === "DRIVER" && (
          <fieldset className="space-y-4 rounded-2xl border border-line p-4">
            <legend className="px-2 text-sm font-semibold">Your vehicle</legend>
            <div className="grid grid-cols-3 gap-2">
              {VEHICLES.map(([id, icon, label]) => (
                <label
                  key={id}
                  className={`cursor-pointer rounded-xl border p-3 text-center text-sm font-semibold transition ${f.vehicleType === id ? "border-taxi bg-taxi/10" : "border-line hover:border-line-strong"}`}
                >
                  <input
                    type="radio"
                    name="vehicleType"
                    value={id}
                    checked={f.vehicleType === id}
                    onChange={set("vehicleType")}
                    className="sr-only"
                  />
                  <span className="block text-2xl" aria-hidden="true">
                    {icon}
                  </span>
                  {label}
                </label>
              ))}
            </div>
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold">Vehicle name</span>
              <input
                className="input"
                placeholder="Swift Dzire"
                value={f.vehicleName}
                onChange={set("vehicleName")}
                required
                minLength={2}
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-semibold">Number plate</span>
              <input
                className="input"
                placeholder="KA 01 AB 1234"
                value={f.vehicleNo}
                onChange={set("vehicleNo")}
                required
              />
            </label>
          </fieldset>
        )}

        {error && (
          <p role="alert" className="text-sm text-alert">
            {error}
          </p>
        )}
        <button className="btn btn-lg w-full" disabled={busy}>
          {busy ? "Creating account…" : "Create account and send code"}
        </button>
      </form>
    </AuthShell>
  );
}

export default function Register() {
  return (
    <Suspense>
      <Form />
    </Suspense>
  );
}
