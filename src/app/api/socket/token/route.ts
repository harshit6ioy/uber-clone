import { handler, ok } from "@/lib/api";
import { makeSocketToken } from "@/lib/socketToken";

export const GET = handler(null, async (_r, _c, user) => ok({ token: makeSocketToken(user.id) }));
