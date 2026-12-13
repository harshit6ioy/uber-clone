import { forward } from "@/lib/gatewayProxy";

// An explicit route, because the NextAuth catch-all at /api/auth/[...nextauth] would otherwise swallow it.
export const POST = (req) => forward(req, ["auth", "otp", "request"]);
