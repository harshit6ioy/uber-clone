import { z } from "zod";
import { EARNINGS_RANGES } from "@/lib/earnings";

export const EarningsQuery = z.object({ range: z.enum(EARNINGS_RANGES).default("week") });
