import { NextRequest } from "next/server";
import { forward } from "@/lib/gatewayProxy";

export const POST = (req: NextRequest) => forward(req, ["auth", "register"]);
