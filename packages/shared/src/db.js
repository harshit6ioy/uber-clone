// Tiny PostgreSQL helper on top of `pg`. No ORM, no code generation, no binary downloads.
//   const db = createDb(process.env.RIDE_DATABASE_URL);
//   await db.migrate(new URL("../schema.sql", import.meta.url));   // creates the DB + tables if missing
//   const ride = await db.find("Ride", { id });                       // one row or null
//   const row  = await db.insert("Ride", { riderId, ... });          // returns the new row
//   const rows = await db.updateWhere("Ride", { id, status: "REQUESTED" }, { status: "ACCEPTED" }); // [] if no match
//   const list = await db.rows("SELECT * FROM \"Ride\" WHERE \"riderId\" = $1", [riderId]);
// Table and column names are quoted (camelCase), values are ALWAYS sent as parameters ($1, $2...).
import fs from "fs";
import pg from "pg";

// COUNT(*) / SUM() come back as bigint (string) by default. Our numbers are small, so use JS numbers.
pg.types.setTypeParser(20, (v) => parseInt(v, 10));

const ident = (name) => {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`Invalid SQL identifier: ${name}`);
  return `"${name}"`;
};

// Plain objects/arrays become JSON (for jsonb columns). Dates, strings, numbers pass through.
const toParam = (v) =>
  v !== null && typeof v === "object" && !(v instanceof Date) && !Buffer.isBuffer(v) ? JSON.stringify(v) : v;

/** { a: 1, b: null, c: ["x","y"] } -> `"a" = $1 AND "b" IS NULL AND "c" = ANY($2)` */
function buildWhere(where, params) {
  const parts = [];
  for (const [k, v] of Object.entries(where)) {
    if (v === undefined) throw new Error(`where.${k} is undefined`); // fail loudly instead of matching everything
    if (v === null) parts.push(`${ident(k)} IS NULL`);
    else if (Array.isArray(v)) {
      params.push(v);
      parts.push(`${ident(k)} = ANY($${params.length})`);
    } else {
      params.push(toParam(v));
      parts.push(`${ident(k)} = $${params.length}`);
    }
  }
  return parts.length ? parts.join(" AND ") : "TRUE";
}

function api(exec) {
  const rows = async (text, params = []) => (await exec.query(text, params)).rows;
  const maybe = async (text, params = []) => (await rows(text, params))[0] ?? null;

  return {
    rows,
    maybe,
    /** Like maybe(), but throws if there is no row. */
    async one(text, params = []) {
      const r = await maybe(text, params);
      if (!r) throw new Error("Expected one row, got none");
      return r;
    },
    query: (text, params = []) => exec.query(text, params),
    async find(table, where) {
      const params = [];
      const w = buildWhere(where, params);
      return maybe(`SELECT * FROM ${ident(table)} WHERE ${w} LIMIT 1`, params);
    },
    async insert(table, data) {
      const entries = Object.entries(data).filter(([, v]) => v !== undefined);
      if (!entries.length) return maybe(`INSERT INTO ${ident(table)} DEFAULT VALUES RETURNING *`);
      const cols = entries.map(([k]) => ident(k)).join(", ");
      const marks = entries.map((_, i) => `$${i + 1}`).join(", ");
      return maybe(
        `INSERT INTO ${ident(table)} (${cols}) VALUES (${marks}) RETURNING *`,
        entries.map(([, v]) => toParam(v)),
      );
    },
    /** UPDATE ... WHERE (all equal) ... RETURNING *. Returns the changed rows; [] means nothing matched. */
    async updateWhere(table, where, data) {
      const entries = Object.entries(data).filter(([, v]) => v !== undefined);
      if (!entries.length) throw new Error("updateWhere needs at least one column");
      const params = entries.map(([, v]) => toParam(v));
      const set = entries.map(([k], i) => `${ident(k)} = $${i + 1}`).join(", ");
      const w = buildWhere(where, params);
      return rows(`UPDATE ${ident(table)} SET ${set} WHERE ${w} RETURNING *`, params);
    },
  };
}

export function createDb(connectionString) {
  if (!connectionString) throw new Error("Database URL is missing. Run `npm run setup` to create the .env file.");
  const pool = new pg.Pool({ connectionString, max: 10 });
  pool.on("error", (e) => console.error("pg pool error", e.message));

  async function ensureDatabase() {
    const url = new URL(connectionString);
    const name = decodeURIComponent(url.pathname.slice(1));
    const admin = new URL(connectionString);
    admin.pathname = "/postgres";
    const c = new pg.Client({ connectionString: admin.toString() });
    await c.connect();
    try {
      const { rowCount } = await c.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
      if (!rowCount) {
        await c.query(`CREATE DATABASE ${ident(name)}`);
        console.log(`created database ${name}`);
      }
    } catch (e) {
      if (e.code !== "42P04") throw e; // 42P04 = already exists (two processes raced)
    } finally {
      await c.end();
    }
  }

  return {
    ...api(pool),
    pool,
    /** Transaction: `await db.tx(async (t) => { await t.insert(...); await t.insert(...); })` */
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await fn(api(client));
        await client.query("COMMIT");
        return result;
      } catch (e) {
        await client.query("ROLLBACK").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
    /** Create the database if it is missing, then run an idempotent schema.sql (CREATE ... IF NOT EXISTS). */
    async migrate(schemaFile) {
      try {
        await ensureDatabase();
      } catch (e) {
        if (
          e.code === "ECONNREFUSED" ||
          e.code === "ENOTFOUND" ||
          e.code === "ETIMEDOUT" ||
          e.errors?.some?.((x) => x.code === "ECONNREFUSED")
        )
          throw new Error(
            `Cannot connect to PostgreSQL (${new URL(connectionString).host}). Is it running? Start it with "npm run infra" (needs Docker).`,
          );
        if (e.code === "28P01")
          throw new Error("PostgreSQL rejected the password. Check the *_DATABASE_URL lines in .env.");
        throw e;
      }
      const sql = fs.readFileSync(schemaFile, "utf8");
      // A lock makes sure two instances starting together do not fight over CREATE TABLE.
      const client = await pool.connect();
      try {
        await client.query("SELECT pg_advisory_lock(727274)");
        await client.query(sql);
      } finally {
        await client.query("SELECT pg_advisory_unlock(727274)").catch(() => {});
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

export const isUniqueViolation = (e) => e?.code === "23505";
