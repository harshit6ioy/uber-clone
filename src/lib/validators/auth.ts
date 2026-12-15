import { z } from "zod";

// Trim + lowercase BEFORE checking the format, so "Riya@X.com " is accepted.
const Email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email"));

/** 10-digit Indian mobile number. Riders and drivers call each other during a ride. */
export const Phone = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number");

export const SignupRole = z.enum(["RIDER", "DRIVER"]); // ADMIN can't self-register

export const RegisterSchema = z.object({
  name: z.string().trim().min(2, "Name is too short").max(80),
  email: Email,
  // bcrypt only uses the first 72 bytes, so cap it there.
  password: z.string().min(8, "Use at least 8 characters").max(72),
  // Required: the driver needs a number to call the rider at pickup (and back).
  phone: Phone,
  role: SignupRole.default("RIDER"),
});

export const LoginSchema = z.object({
  email: Email,
  password: z.string().min(1).max(72),
});

// PATCH /api/me { phone }: Google sign-ups and older accounts add their number here.
export const UpdateProfileSchema = z.object({ phone: Phone });

export type RegisterInput = z.infer<typeof RegisterSchema>;
export type LoginInput = z.infer<typeof LoginSchema>;
