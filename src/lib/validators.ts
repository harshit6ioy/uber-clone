import { z } from "zod";

export const vehicleType = z.enum(["BIKE", "AUTO", "CAR"]);
const lat = z.number().min(-90).max(90);
const lng = z.number().min(-180).max(180);

export const registerSchema = z.object({
  name: z.string().min(2).max(60),
  email: z.string().email(),
  password: z.string().min(8).max(72),
  role: z.enum(["RIDER", "DRIVER"]),
  vehicleType: vehicleType.optional(),
  vehicleNo: z.string().min(4).max(20).optional(),
  vehicleName: z.string().min(2).max(40).optional(),
});

const point = z.object({ lat, lng, address: z.string().min(2).max(300) });

export const quoteSchema = z.object({ pickup: point, drop: point });

export const createRideSchema = z.object({
  quoteId: z.string().min(1),
  acknowledgeSurge: z.boolean().default(false),
  paymentMethod: z.enum(["CASH", "ONLINE"]).default("CASH"),
});

export const locationSchema = z.object({ lat, lng });
export const startSchema = z.object({ otp: z.string().length(4) });
export const rateSchema = z.object({ score: z.number().int().min(1).max(5), comment: z.string().max(300).optional() });
export const disputeSchema = z.object({
  reason: z.enum(["OVERCHARGED", "DETOUR", "NO_SHOW", "OTHER"]),
  details: z.string().max(500).optional(),
});
export const verifyPaymentSchema = z.object({
  razorpay_order_id: z.string(),
  razorpay_payment_id: z.string(),
  razorpay_signature: z.string(),
});
