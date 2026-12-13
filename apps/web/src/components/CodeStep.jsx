"use client";
import { useEffect, useState } from "react";
import OtpInput from "./OtpInput";
import { authMessage, postJson } from "@/lib/authText";

/**
 * The "enter the 6-digit code" half of both flows. The parent decides what a finished code does (onSubmit),
 * this component owns the boxes, the resend countdown, and the demo banner that shows the code when email isn't set up.
 */
export default function CodeStep({ email, purpose, delivery, devCode, onSubmit, onBack, error, busy }) {
  const [code, setCode] = useState("");
  const [left, setLeft] = useState(30);
  const [info, setInfo] = useState({ delivery, devCode });
  const [resendNote, setResendNote] = useState("");

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  async function resend() {
    setResendNote("");
    const r = await postJson("/api/auth/otp/request", { email, purpose });
    if (!r.ok) return setResendNote(r.json?.code ? authMessage(r.json.code) : (r.json?.error ?? authMessage("FAILED")));
    setCode("");
    setLeft(30);
    setInfo({ delivery: r.json.data.delivery, devCode: r.json.data.devCode });
    setResendNote("New code sent.");
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-mute">
        We sent a 6-digit code to <span className="font-semibold text-snow">{email}</span>. It works for 10 minutes.
      </p>

      {info.devCode && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-surge/40 bg-surge/10 px-4 py-3 text-sm">
          <div>
            <p className="font-semibold text-surge">Demo mode: email is not set up</p>
            <p className="text-mute">
              Your code is <span className="num font-bold text-snow">{info.devCode}</span>
            </p>
          </div>
          <button type="button" className="btn-ghost !px-4 !py-1.5" onClick={() => setCode(info.devCode)}>
            Fill it in
          </button>
        </div>
      )}
      {!info.devCode && info.delivery === "console" && (
        <p className="rounded-xl border border-line bg-surface p-3 text-sm text-mute">
          Email isn&apos;t configured, so the code was printed in the terminal running{" "}
          <code className="text-snow">npm run dev</code>.
        </p>
      )}

      <OtpInput value={code} onChange={setCode} onComplete={onSubmit} disabled={busy} hasError={Boolean(error)} />

      {error && (
        <p role="alert" className="text-sm text-alert">
          {error}
        </p>
      )}

      <button
        type="button"
        className="btn btn-lg w-full"
        disabled={busy || code.length < 6}
        onClick={() => onSubmit(code)}
      >
        {busy ? "Checking…" : "Verify and continue"}
      </button>

      <div className="flex items-center justify-between text-sm">
        <button type="button" className="text-mute hover:text-snow" onClick={onBack}>
          Use a different email
        </button>
        {left > 0 ? (
          <span className="num text-mute">Resend in {left}s</span>
        ) : (
          <button type="button" className="link" onClick={resend}>
            Send a new code
          </button>
        )}
      </div>
      {resendNote && (
        <p role="status" className="text-sm text-mute">
          {resendNote}
        </p>
      )}
    </div>
  );
}
