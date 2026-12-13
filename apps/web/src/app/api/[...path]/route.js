import { forward } from "@/lib/gatewayProxy";

const h = (req, { params }) => forward(req, params.path);

export { h as GET, h as POST, h as PATCH, h as PUT, h as DELETE };
