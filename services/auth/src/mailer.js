import nodemailer from "nodemailer";
import { HttpError } from "@ridex/shared";

// Sends the one-time code. Configure SMTP in .env (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM).
// Free options: a Gmail "app password" (smtp.gmail.com:465), Brevo or Resend free tiers.
// With no SMTP configured, the code is printed in this service's terminal instead (fine for local development).
let transport;
const smtpConfigured = () => Boolean(process.env.SMTP_HOST);

function getTransport() {
  transport ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: Number(process.env.SMTP_PORT ?? 587) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    connectionTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return transport;
}

const TEXT = {
  SIGNUP: "Use this code to verify your email and finish creating your RideX account.",
  LOGIN: "Use this code to sign in to RideX.",
};

export function renderOtpMail(code, purpose) {
  const intro = TEXT[purpose] ?? TEXT.LOGIN;
  return {
    subject: `${code} is your RideX code`,
    text: `${intro}\n\nYour code: ${code}\n\nIt expires in 10 minutes. If you did not ask for it, ignore this email.`,
    html: `<div style="font-family:system-ui,Segoe UI,Arial,sans-serif;background:#0b0d12;padding:32px">
  <div style="max-width:420px;margin:auto;background:#12151c;border:1px solid #232838;border-radius:16px;padding:28px;color:#e8eaf0">
    <div style="font-size:20px;font-weight:700;margin-bottom:12px">🚖 RideX</div>
    <p style="margin:0 0 18px;color:#a8aebf;font-size:14px;line-height:1.5">${intro}</p>
    <div style="font-size:34px;letter-spacing:10px;font-weight:700;text-align:center;background:#0b0d12;border-radius:12px;padding:16px;color:#34d399">${code}</div>
    <p style="margin:18px 0 0;color:#7c8396;font-size:12px">This code expires in 10 minutes. If you did not ask for it, you can ignore this email.</p>
  </div></div>`,
  };
}

/** Returns "email" when it was sent, or "console" when SMTP is not configured and the code was only printed. */
export async function sendOtpMail({ to, code, purpose }) {
  if (!smtpConfigured()) {
    console.log(`\n  ✉  [no SMTP configured] ${purpose} code for ${to}:  ${code}\n`);
    return "console";
  }
  const mail = renderOtpMail(code, purpose);
  try {
    await getTransport().sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER || "RideX <no-reply@ridex.dev>",
      to,
      ...mail,
    });
    return "email";
  } catch (e) {
    console.error("sending email failed:", e.message);
    throw new HttpError(502, "We could not send the email. Please try again in a moment.", "EMAIL_SEND_FAILED");
  }
}
