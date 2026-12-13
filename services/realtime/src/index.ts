import "@ridex/shared/env";
import http from "http";
import express from "express";
import { Server } from "socket.io";
import { errorHandler, gatewayAuth, notFound, ok, subscribe, wrap } from "@ridex/shared";
import { makeSocketToken, readSocketToken } from "./token";

const app = express();
app.get("/health", (_q, r) => r.json({ ok: true, service: "realtime" }));

// The browser asks (through the gateway) for a short-lived token, then connects to the socket directly.
app.get("/realtime/token", gatewayAuth(), wrap(async (req, res) => ok(res, { token: makeSocketToken(req.user!.id) })));
app.use(notFound);
app.use(errorHandler);

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: process.env.WEB_ORIGIN ?? "http://localhost:3000", credentials: true } });

io.use((socket, next) => {
  const userId = readSocketToken(String(socket.handshake.auth?.token ?? ""));
  if (!userId) return next(new Error("unauthorized"));
  socket.data.userId = userId;
  next();
});
// A user can only ever join their OWN private room.
io.on("connection", (socket) => socket.join(`user:${socket.data.userId}`));

// Other services publish { room, event, payload } on Redis; we fan out to connected sockets.
subscribe("realtime", (m: { room: string; event: string; payload: unknown }) => {
  if (m?.room && m?.event) io.to(m.room).emit(m.event, m.payload);
});

const port = Number(process.env.REALTIME_PORT ?? 4004);
server.listen(port, () => console.log(`realtime-service on :${port}`));
