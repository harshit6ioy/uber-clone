// End-to-end smoke test of the WHOLE system through the gateway.
//   1. start everything:   npm run dev      2. in another terminal:   npm run smoke
// It registers a rider and a driver, approves the driver as admin, then runs a full ride:
// quote -> book -> accept -> arrive -> OTP start -> GPS -> complete -> cash payment + wallet -> rate -> dispute.
// It needs internet for OSRM (route). Every run uses fresh random users, so it is safe to repeat.
import "dotenv/config";

const GATEWAY = process.env.GATEWAY_URL ?? "http://localhost:4000";
const ADMIN = {
  email: process.env.ADMIN_EMAIL ?? "admin@ridex.dev",
  password: process.env.ADMIN_PASSWORD ?? "admin12345",
};
const PICKUP = { lat: 28.6315, lng: 77.2167, address: "Connaught Place, New Delhi" };
const DROP = { lat: 28.6129, lng: 77.2295, address: "India Gate, New Delhi" };

let passed = 0;
let failed = 0;
const check = (name, cond, extra = "") => {
  if (cond) {
    passed++;
    console.log(`  ✔ ${name}`);
  } else {
    failed++;
    console.log(`  ✖ ${name} ${extra}`);
  }
};
const step = (title) => console.log(`\n${title}`);

async function api(method, path, { token, body, headers } = {}, retried = false) {
  const res = await fetch(GATEWAY + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  // The gateway allows 10 sign-in calls a minute per IP. A smoke run makes a few more than that on purpose,
  // so wait for the window to reset (once) instead of failing.
  if (res.status === 429 && path.startsWith("/auth/") && !retried) {
    const wait = Math.min(65, Number(res.headers.get("retry-after")) || 61);
    console.log(`  … sign-in rate limit reached, waiting ${wait}s (this is the gateway protecting itself)`);
    await new Promise((r) => setTimeout(r, wait * 1000));
    return api(method, path, { token, body, headers }, true);
  }
  const json = await res.json().catch(() => ({}));
  return { status: res.status, data: json.data, error: json.error, code: json.code, json };
}

async function must(label, p) {
  const r = await p;
  if (r.status >= 400) {
    console.log(`  ✖ ${label} -> HTTP ${r.status} ${JSON.stringify(r.error ?? r.json)}`);
    throw new Error(`${label} failed`);
  }
  return r.data;
}

async function main() {
  const h = await fetch(GATEWAY + "/health").catch(() => null);
  if (!h?.ok) {
    console.error(`Cannot reach the gateway at ${GATEWAY}. Start the system first with:  npm run dev`);
    process.exit(2);
  }

  const tag = Math.random().toString(36).slice(2, 8);
  const riderCreds = { email: `rider_${tag}@test.dev`, password: "password123" };
  const driverCreds = { email: `driver_${tag}@test.dev`, password: "password123" };

  step("1. Accounts (email verification, passwordless code, passwords)");
  // New accounts must prove they own the email. With OTP_DEV_ECHO=true the API returns the code (demo mode);
  // otherwise this test cannot read your inbox and stops with a clear message.
  const register = async (label, body) => {
    const r = await api("POST", "/auth/register", { body });
    if (r.status >= 400) {
      console.log(`  ✖ ${label} -> HTTP ${r.status} ${JSON.stringify(r.error ?? r.json)}`);
      throw new Error(`${label} failed`);
    }
    if (!r.data.devCode) {
      console.error(
        "\nThe auth service did not return the verification code, so the smoke test cannot finish sign-up.\n" +
          "Set OTP_DEV_ECHO=true in .env (demo mode only, never on a public site) and restart npm run dev.",
      );
      process.exit(2);
    }
    return r.data;
  };
  const verifyEmail = (email, code, purpose = "SIGNUP") =>
    api("POST", "/auth/otp/verify", { body: { email, code, purpose } });

  const riderReg = await register("register rider", { name: "Test Rider", ...riderCreds, role: "RIDER" });
  check("sign-up returns verificationRequired and no token", riderReg.verificationRequired === true && !riderReg.token);
  const driverReg = await register("register driver", {
    name: "Test Driver",
    ...driverCreds,
    role: "DRIVER",
    vehicleType: "CAR",
    vehicleNo: "DL01AB1234",
    vehicleName: "Swift",
  });
  const unverified = await api("POST", "/auth/login", { body: riderCreds });
  check(
    "password login is refused until the email is verified (403)",
    unverified.status === 403 && unverified.code === "EMAIL_NOT_VERIFIED",
    `got ${unverified.status} ${unverified.code}`,
  );
  const wrongCode = await verifyEmail(riderCreds.email, riderReg.devCode === "000000" ? "111111" : "000000");
  check(
    "a wrong code is rejected (400)",
    wrongCode.status === 400 && wrongCode.code === "OTP_INVALID",
    `got ${wrongCode.status}`,
  );
  const noLoginCode = await api("POST", "/auth/otp/verify", {
    body: { email: riderCreds.email, code: riderReg.devCode, purpose: "LOGIN" },
  });
  check("a sign-up code cannot be used as a login code (400)", noLoginCode.status === 400, `got ${noLoginCode.status}`);
  const rider = await must("verify rider email", verifyEmail(riderCreds.email, riderReg.devCode));
  const driver = await must("verify driver email", verifyEmail(driverCreds.email, driverReg.devCode));
  check("verifying the email signs the person in", !!(rider.token && driver.token) && rider.user.role === "RIDER");
  const reuse = await verifyEmail(riderCreds.email, riderReg.devCode);
  check("a code works only once", reuse.status === 400, `got ${reuse.status}`);

  const dup = await api("POST", "/auth/register", { body: { name: "Test Rider", ...riderCreds, role: "RIDER" } });
  check("duplicate email is rejected (409)", dup.status === 409, `got ${dup.status}`);
  const bad = await api("POST", "/auth/login", { body: { email: riderCreds.email, password: "wrong-password" } });
  check("wrong password is rejected (401)", bad.status === 401, `got ${bad.status}`);
  const pw = await must("password login rider", api("POST", "/auth/login", { body: riderCreds }));
  check("password login works once verified", !!pw.token);

  const loginReq = await must(
    "request login code",
    api("POST", "/auth/otp/request", { body: { email: riderCreds.email, purpose: "LOGIN" } }),
  );
  const viaCode = await must("login with email code", verifyEmail(riderCreds.email, loginReq.devCode, "LOGIN"));
  check("passwordless email-code login works", !!viaCode.token && viaCode.user.email === riderCreds.email);
  const ghost = await must(
    "request code for unknown email",
    api("POST", "/auth/otp/request", { body: { email: `nobody_${tag}@test.dev`, purpose: "LOGIN" } }),
  );
  check("asking for a code never reveals whether an account exists", ghost.sent === true && !ghost.devCode);
  const g = await api("POST", "/auth/google", { body: { idToken: "x".repeat(40) } });
  check(
    "Google sign-in rejects a forged token (not a gateway 401)",
    [401, 503].includes(g.status) && !!g.code,
    `got ${g.status} ${g.code}`,
  );

  const admin = await must("login admin", api("POST", "/auth/login", { body: ADMIN }));
  check("rider, driver and admin can sign in", !!(rider.token && driver.token && admin.token));

  step("2. Gateway security");
  check("no token -> 401", (await api("GET", "/rides")).status === 401);
  const spoof = await api("GET", "/admin/drivers", {
    token: rider.token,
    headers: { "x-user-id": "x", "x-user-role": "ADMIN" },
  });
  check("rider cannot become admin by faking headers (403)", spoof.status === 403, `got ${spoof.status}`);
  check(
    "/internal/* is not reachable from outside",
    [401, 403, 404].includes((await api("GET", "/internal/demand", { token: rider.token })).status),
  );

  step("3. Admin approves the driver");
  const list = await must("list drivers", api("GET", "/admin/drivers", { token: admin.token }));
  const profile = list.find((d) => d.user?.email === driverCreds.email);
  check("new driver is listed as PENDING with name/email", profile?.status === "PENDING" && !!profile?.user?.name);
  const early = await api("PATCH", "/driver/status", { token: driver.token, body: { isOnline: true } });
  check("unapproved driver cannot go online (403)", early.status === 403, `got ${early.status}`);
  await must(
    "approve",
    api("PATCH", `/admin/drivers/${profile.id}`, { token: admin.token, body: { status: "APPROVED" } }),
  );
  await must("driver online", api("PATCH", "/driver/status", { token: driver.token, body: { isOnline: true } }));
  await must(
    "driver location",
    api("PATCH", "/driver/location", { token: driver.token, body: { lat: PICKUP.lat, lng: PICKUP.lng } }),
  );

  step("4. Maps: geocoding + fare quote (needs internet: Nominatim + OSRM)");
  const search = await api("GET", "/geo/search?q=Connaught%20Place%20Delhi", { token: rider.token });
  check("address search works", search.status === 200 && Array.isArray(search.data), `got ${search.status}`);
  const quote = await must(
    "fare quote",
    api("POST", "/fare/quote", { token: rider.token, body: { pickup: PICKUP, drop: DROP } }),
  );
  check(
    "route has distance, time and a polyline",
    quote.route.distanceM > 0 && quote.route.durationSec > 0 && quote.route.polyline.length > 5,
  );
  check("3 vehicle quotes returned", quote.quotes.length === 3);
  const car = quote.quotes.find((q) => q.vehicleType === "CAR");
  check("quote is a positive integer in paise", Number.isInteger(car.total) && car.total > 0);

  step("5. Booking uses the locked price");
  const booked = await must(
    "book ride",
    api("POST", "/rides", {
      token: rider.token,
      body: { quoteId: car.id, acknowledgeSurge: true, paymentMethod: "CASH" },
    }),
  );
  check("driver was notified", booked.driversNotified === 1, `notified ${booked.driversNotified}`);
  const replay = await api("POST", "/rides", { token: rider.token, body: { quoteId: car.id, acknowledgeSurge: true } });
  check("same quote cannot be used twice (409)", replay.status === 409, `got ${replay.status}`);
  const other = await must(
    "quote for a stranger",
    api("POST", "/fare/quote", { token: rider.token, body: { pickup: PICKUP, drop: DROP } }),
  );
  const second = await api("POST", "/rides", {
    token: rider.token,
    body: { quoteId: other.quotes[0].id, acknowledgeSurge: true },
  });
  check("rider cannot have two active rides (409)", second.status === 409, `got ${second.status}`);

  step("6. Driver completes the ride");
  const offers = await must("offers", api("GET", "/driver/offers", { token: driver.token }));
  check(
    "driver sees the offer",
    offers.some((o) => o.rideId === booked.id),
  );
  await must("accept", api("POST", `/rides/${booked.id}/accept`, { token: driver.token }));
  const onTheWay = await must(
    "ride view while driver is coming",
    api("GET", `/rides/${booked.id}`, { token: rider.token }),
  );
  check(
    'rider gets a live ETA ("driver arrives in N min")',
    onTheWay.eta?.to === "pickup" && onTheWay.eta.minutes >= 0 && onTheWay.eta.distanceM >= 0,
    JSON.stringify(onTheWay.eta),
  );
  const raced = await api("POST", `/rides/${booked.id}/accept`, { token: driver.token });
  check("accepting twice is rejected (409)", raced.status === 409, `got ${raced.status}`);
  const skip = await api("POST", `/rides/${booked.id}/start`, { token: driver.token, body: { otp: "0000" } });
  check(
    "cannot start before arriving (409) or with a wrong OTP (400)",
    [400, 409].includes(skip.status),
    `got ${skip.status}`,
  );
  await must("arrived", api("POST", `/rides/${booked.id}/arrived`, { token: driver.token }));
  const riderView = await must("rider ride view", api("GET", `/rides/${booked.id}`, { token: rider.token }));
  check(
    "rider sees the OTP and driver details",
    /^\d{4}$/.test(riderView.otp) && riderView.driver?.name === "Test Driver",
  );
  const driverView = await must("driver ride view", api("GET", `/rides/${booked.id}`, { token: driver.token }));
  check("driver does NOT see the OTP", driverView.otp === undefined);
  const wrongOtp = await api("POST", `/rides/${booked.id}/start`, {
    token: driver.token,
    body: { otp: riderView.otp === "1234" ? "4321" : "1234" },
  });
  check("wrong OTP is rejected (400)", wrongOtp.status === 400, `got ${wrongOtp.status}`);
  await must("start", api("POST", `/rides/${booked.id}/start`, { token: driver.token, body: { otp: riderView.otp } }));
  for (const t of [0.25, 0.5, 0.75, 1]) {
    await must(
      "gps",
      api("PATCH", "/driver/location", {
        token: driver.token,
        body: { lat: PICKUP.lat + (DROP.lat - PICKUP.lat) * t, lng: PICKUP.lng + (DROP.lng - PICKUP.lng) * t },
      }),
    );
  }
  const done = await must("complete", api("POST", `/rides/${booked.id}/complete`, { token: driver.token }));
  check(
    "final fare equals the quote (no surprise charges)",
    done.finalFare === car.total && done.waitFee === 0,
    `${done.finalFare} vs ${car.total}`,
  );

  step("7. Payment, wallet, rating");
  await new Promise((r) => setTimeout(r, 1500)); // payment service gets "ride.completed" through Redis
  const after = await must("ride after", api("GET", `/rides/${booked.id}`, { token: rider.token }));
  check(
    "cash payment was created and marked PAID",
    after.payment?.status === "PAID" && after.payment.amount === car.total,
    JSON.stringify(after.payment),
  );
  const dash = await must("driver status", api("GET", "/driver/status", { token: driver.token }));
  check(
    "driver wallet = minus 20% commission (cash ride)",
    dash.walletPaise === -Math.round(car.total * 0.2),
    `wallet ${dash.walletPaise}`,
  );
  const rated = await api("POST", `/rides/${booked.id}/rate`, {
    token: rider.token,
    body: { score: 4, comment: "ok" },
  });
  check("rating saved (201)", rated.status === 201, `got ${rated.status}`);
  check(
    "rating twice is rejected (409)",
    (await api("POST", `/rides/${booked.id}/rate`, { token: rider.token, body: { score: 5 } })).status === 409,
  );
  const dash2 = await must("driver status 2", api("GET", "/driver/status", { token: driver.token }));
  check("driver rating average updated (4)", Math.abs(dash2.rating - 4) < 0.001, `rating ${dash2.rating}`);
  const strangerEmail = `other_${tag}@test.dev`;
  const strangerReg = await register("register stranger", {
    name: "Other Rider",
    email: strangerEmail,
    password: "password123",
    role: "RIDER",
  });
  const strangerLogin = await must("verify stranger", verifyEmail(strangerEmail, strangerReg.devCode));
  check(
    "another rider cannot read this ride (403)",
    (await api("GET", `/rides/${booked.id}`, { token: strangerLogin.token })).status === 403,
  );

  step("8. Disputes (automatic, evidence based)");
  const d1 = await must(
    "dispute overcharged",
    api("POST", "/disputes", { token: rider.token, body: { rideId: booked.id, reason: "OVERCHARGED" } }),
  );
  check(
    "'overcharged' is rejected because the fare matches the locked quote",
    d1.status === "AUTO_RESOLVED" && d1.resolution === "REJECTED",
    JSON.stringify(d1),
  );
  const d2 = await must(
    "dispute detour",
    api("POST", "/disputes", { token: rider.token, body: { rideId: booked.id, reason: "DETOUR" } }),
  );
  check(
    "'detour' is checked against the GPS trail (driver stayed on route)",
    d2.resolution === "REJECTED",
    JSON.stringify(d2),
  );
  const d3 = await api("POST", "/disputes", { token: rider.token, body: { rideId: booked.id, reason: "OTHER" } });
  check("max 2 disputes per ride (429)", d3.status === 429, `got ${d3.status}`);

  console.log(`\n${failed ? "✖" : "✔"} ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("\n✖ Stopped:", e.message);
  process.exit(1);
});
