import { forward } from "@/lib/gatewayProxy";

export const POST = (req) => forward(req, ["auth", "register"]);
