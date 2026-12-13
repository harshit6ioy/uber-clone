import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { GATEWAY_URL } from "./auth";

/** Server-side proxy: the browser talks to /api/*, this adds the JWT and forwards to the gateway. */
export async function forward(req: NextRequest, segments: string[]) {
  const token = await getToken({ req });
  const headers = new Headers({ "content-type": req.headers.get("content-type") ?? "application/json" });
  if (token?.accessToken) headers.set("authorization", `Bearer ${token.accessToken}`);
  const ip = req.headers.get("x-forwarded-for");
  if (ip) headers.set("x-forwarded-for", ip); // so the gateway rate-limits per real client

  const hasBody = !["GET", "HEAD"].includes(req.method);
  try {
    const res = await fetch(`${GATEWAY_URL}/${segments.map(encodeURIComponent).join("/")}${req.nextUrl.search}`, {
      method: req.method, headers, body: hasBody ? await req.text() : undefined, cache: "no-store",
    });
    return new NextResponse(await res.text(), { status: res.status, headers: { "content-type": res.headers.get("content-type") ?? "application/json" } });
  } catch {
    return NextResponse.json({ success: false, data: null, error: "Gateway unavailable" }, { status: 502 });
  }
}
