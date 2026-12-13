import { createDb } from "@ridex/shared";

export const db = createDb(process.env.PAYMENT_DATABASE_URL);
await db.migrate(new URL("../schema.sql", import.meta.url)); // creates the database + tables if missing
