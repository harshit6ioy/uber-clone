import { NextRequest } from "next/server";
import { forward } from "@/lib/gatewayProxy";

type Ctx = { params: { path: string[] } };
const h = (req: NextRequest, { params }: Ctx) => forward(req, params.path);
export { h as GET, h as POST, h as PATCH, h as PUT, h as DELETE };
