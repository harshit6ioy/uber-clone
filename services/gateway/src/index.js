import "@ridex/shared/env";
import { buildGateway } from "./app.js";

const need = (k) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} is required`);
  return v;
};

const app = buildGateway({
  jwtSecret: need("JWT_SECRET"),
  gatewaySecret: need("GATEWAY_SECRET"),
  targets: {
    auth: process.env.AUTH_SERVICE_URL ?? "http://localhost:4001",
    ride: process.env.RIDE_SERVICE_URL ?? "http://localhost:4002",
    payment: process.env.PAYMENT_SERVICE_URL ?? "http://localhost:4003",
    realtime: process.env.REALTIME_SERVICE_URL ?? "http://localhost:4004",
  },
});

const port = Number(process.env.GATEWAY_PORT ?? 4000);

app.listen(port, () => console.log(`gateway on :${port}`));
