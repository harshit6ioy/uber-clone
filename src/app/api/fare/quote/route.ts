import { prisma } from "@/lib/prisma";
import { handler, ok, HttpError } from "@/lib/api";
import { quoteSchema } from "@/lib/validators";
import { computeRoute } from "@/lib/googleRoutes";
import { computeFare, signQuote } from "@/lib/fare";
import { demandRatio } from "@/lib/matching";
import { explainFare } from "@/lib/openrouter";
import type { VehicleType } from "@prisma/client";

const QUOTE_TTL_MS = 3 * 60_000;

/** One Google Routes call, then a signed quote for every vehicle type. */
export const POST = handler(["RIDER"], async (req, _ctx, user) => {
  const { pickup, drop } = quoteSchema.parse(await req.json());
  const route = await computeRoute(pickup, drop).catch((e) => {
    console.error(e);
    throw new HttpError(502, "Could not compute route. Check the Google Routes key.");
  });
  const rules = await prisma.pricingRule.findMany();
  if (!rules.length) throw new HttpError(500, "Pricing rules not seeded. Run: npm run db:seed");

  const quotes = [];
  for (const rule of rules) {
    const ratio = await demandRatio(rule.vehicleType as VehicleType);
    const f = computeFare({
      distanceM: route.distanceM, durationSec: route.durationSec,
      staticDurationSec: route.staticDurationSec, rule, demandRatio: ratio,
    });
    const created = await prisma.fareQuote.create({
      data: {
        riderId: user.id, vehicleType: rule.vehicleType,
        pickupLat: pickup.lat, pickupLng: pickup.lng, pickupAddress: pickup.address,
        dropLat: drop.lat, dropLng: drop.lng, dropAddress: drop.address,
        distanceM: route.distanceM, durationSec: route.durationSec, polyline: route.polyline,
        ...f, pricingVersion: rule.version, expiresAt: new Date(Date.now() + QUOTE_TTL_MS), signature: "pending",
      },
    });
    const signature = signQuote({
      id: created.id, riderId: user.id, total: created.total, distanceM: created.distanceM,
      durationSec: created.durationSec, surgeMultiplier: created.surgeMultiplier,
      pricingVersion: created.pricingVersion, expiresAt: created.expiresAt,
    });
    await prisma.fareQuote.update({ where: { id: created.id }, data: { signature } });
    quotes.push({ ...created, signature });
  }

  const best = quotes[0];
  const explanation = await explainFare({
    distanceKm: route.distanceM / 1000, durationMin: route.durationSec / 60,
    surgeMultiplier: Math.max(...quotes.map((q) => q.surgeMultiplier)),
    totalRupees: best.total / 100,
    trafficDelayPct: Math.round((route.durationSec / route.staticDurationSec - 1) * 100),
  });
  return ok({
    route: { distanceM: route.distanceM, durationSec: route.durationSec, polyline: route.polyline },
    explanation,
    quotes: quotes.map((q) => ({
      id: q.id, vehicleType: q.vehicleType, total: q.total, surgeMultiplier: q.surgeMultiplier,
      surgeAmount: q.surgeAmount, bookingFee: q.bookingFee, baseFare: q.baseFare,
      distanceFare: q.distanceFare, timeFare: q.timeFare, expiresAt: q.expiresAt,
    })),
  });
});
