// Import this FIRST in every service so env vars exist before other modules read them.
import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });
