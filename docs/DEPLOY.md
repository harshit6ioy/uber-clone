# Deploying RideX (free tiers)

RideX runs as three pieces:

| Piece                               | Where      | Why                                                    |
| ----------------------------------- | ---------- | ------------------------------------------------------ |
| Next.js app (pages + API)           | **Vercel** | Made for Next.js, free Hobby plan                      |
| Socket.IO server (`socket-server/`) | **Render** | Vercel functions can't hold WebSocket connections open |
| PostgreSQL                          | **Neon**   | Free serverless Postgres                               |

All three go in **Singapore** (closest free region to India) so they talk to each other fast. Time needed: about 20 minutes. You only need a browser and your GitHub login.

> **Secrets:** you need three random strings and an admin password. Make them with `openssl rand -base64 32` (any terminal) or any password generator. Never commit them.

---

## Step 1: Database on Neon (5 min)

1. Go to **https://neon.com** and click **Sign up**. Choose **Continue with GitHub**.
2. Create a project:
   - **Project name:** `ridex`
   - **Region:** `AWS Asia Pacific (Singapore)`
   - Leave the Postgres version as default. Click **Create project**.
3. On the project dashboard, click **Connect**.
4. Make sure **Connection pooling** is **ON**. Copy the connection string. This is your **`DATABASE_URL`**. Its host contains `-pooler`.
5. Turn **Connection pooling OFF** and copy the string again. This is your **`DIRECT_URL`**, used only for migrations.

You don't need to create tables. The first Vercel deploy does that.

---

## Step 2: Socket server on Render (5 min)

1. Go to **https://render.com** and click **Get Started**. Choose **GitHub**.
2. Click **New +** → **Web Service** → connect your GitHub account → pick the **uber-clone** repo.
3. Fill in:

   | Field              | Value                  |
   | ------------------ | ---------------------- |
   | Name               | `ridex-socket`         |
   | Region             | `Singapore`            |
   | Branch             | `main`                 |
   | Runtime / Language | `Node`                 |
   | Build Command      | `npm ci --include=dev` |
   | Start Command      | `npm run start:socket` |
   | Instance Type      | `Free`                 |

4. Under **Environment Variables**, add:

   | Key                      | Value                                              |
   | ------------------------ | -------------------------------------------------- |
   | `NODE_VERSION`           | `22`                                               |
   | `DATABASE_URL`           | the pooled Neon string from Step 1                 |
   | `SOCKET_JWT_SECRET`      | random string #1                                   |
   | `SOCKET_INTERNAL_SECRET` | random string #2                                   |
   | `CORS_ORIGIN`            | `https://example.com` (temporary, fixed in Step 4) |

5. Open **Advanced** and set **Health Check Path** to `/health`.
6. Click **Create Web Service** and wait until the status says **Live**.
7. Copy the URL at the top, e.g. `https://ridex-socket-abcd.onrender.com`. Open `<that URL>/health` in a tab. You should see `{"ok":true,...}`.

(There's also a `render.yaml` in the repo if you prefer **New + → Blueprint**. It sets the same values.)

---

## Step 3: App on Vercel (5 min)

1. Go to **https://vercel.com/signup**, pick **Hobby** and **Continue with GitHub**.
2. Click **Add New…** → **Project** → **Import** next to **uber-clone**.
3. Framework is detected as **Next.js**. Leave the build settings alone. The repo's `vercel-build` script runs migrations, seeds the demo data and builds.
4. Open **Environment Variables** and add these. Tip: you can paste several `KEY=value` lines at once into the first box.

   | Key                       | Value                                                  |
   | ------------------------- | ------------------------------------------------------ |
   | `DATABASE_URL`            | pooled Neon string                                     |
   | `DIRECT_URL`              | direct Neon string                                     |
   | `NEXTAUTH_SECRET`         | random string #3                                       |
   | `SEED_ADMIN_PASSWORD`     | the admin password you chose (8+ characters)           |
   | `NEXT_PUBLIC_SOCKET_URL`  | your Render URL                                        |
   | `SOCKET_INTERNAL_URL`     | your Render URL                                        |
   | `SOCKET_JWT_SECRET`       | random string #1 (same as Render)                      |
   | `SOCKET_INTERNAL_SECRET`  | random string #2 (same as Render)                      |
   | `NOMINATIM_USER_AGENT`    | `RideX-demo/1.0 (https://github.com/<you>/uber-clone)` |
   | `NOMINATIM_COUNTRY_CODES` | `in`                                                   |

5. Click **Deploy** and wait about 2 minutes.
6. When it's done, click **Continue to Dashboard**. Copy the main domain under **Domains**, e.g. `https://uber-clone-abc.vercel.app`.

---

## Step 4: Connect the two (3 min)

1. **Vercel:** **Settings** → **Environment Variables** → add `NEXTAUTH_URL` = your Vercel URL. Then go to **Deployments**, open the **⋯** menu on the latest deployment and choose **Redeploy**.
2. **Render:** open `ridex-socket` → **Environment** → change `CORS_ORIGIN` to your Vercel URL with no trailing slash → **Save Changes**. Render redeploys by itself.

---

## Step 5: Try it

1. Open `<Vercel URL>/api/health`. You should see `"database":"up"`.
2. On your laptop, log in as `rider@ridex.dev` / `Password@123`.
3. On your phone, log in as `driver.bike@ridex.dev` / `Password@123`, allow location, and tap the **online** switch.
4. Book a bike from near the phone's location. The phone gets the request, accepts, and the laptop shows the driver moving.
5. Admin: `admin@ridex.dev` with your `SEED_ADMIN_PASSWORD`.

No phone handy? Open the driver in a second browser and set a fake location (Chrome DevTools → **⋮** → **More tools** → **Sensors** → **Location**), e.g. latitude `28.6330`, longitude `77.2180` near Connaught Place, New Delhi.

---

## Good to know

- **Render's free server sleeps after ~15 minutes idle.** The first visit wakes it, which takes up to a minute. Meanwhile the app keeps working by polling every few seconds, and live updates switch back on once it wakes. This is the "sockets for speed, polling for safety" design.
- **Every push to `main` redeploys both** Vercel and Render. New migrations run automatically on Vercel.
- **Demo data is reseeded on each deploy** but never overwritten (the seed only creates what's missing).
- **Rate limits are per server instance** (in memory). That's fine for a demo. A shared store like Upstash would make them exact.
- **OSRM and Nominatim are free public demo servers** with fair-use limits. RideX caches and throttles calls, but don't load-test them.

## Troubleshooting

| Symptom                                                         | Fix                                                                                                                                                                 |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel build fails at `prisma migrate deploy`                   | Check `DIRECT_URL` is the **non-pooled** Neon string.                                                                                                               |
| Build fails with `SEED_ADMIN_PASSWORD`                          | Add it in Vercel env vars (8+ characters), then redeploy.                                                                                                           |
| Login does nothing or loops                                     | `NEXTAUTH_URL` must be exactly your Vercel URL (https, no trailing slash). Redeploy after changing it.                                                              |
| Rider shows "Updating every few seconds", never "Live tracking" | The Render server is asleep or blocked. Open `<Render URL>/health`, then check `CORS_ORIGIN` on Render matches the Vercel URL and both secrets match on both sides. |
| `NEXT_PUBLIC_SOCKET_URL` change has no effect                   | `NEXT_PUBLIC_*` values are baked in at build time. Redeploy on Vercel.                                                                                              |
| Driver never gets offers                                        | The driver must be online, approved, sharing location, within 5 km of the pickup, and on the same vehicle type the rider picked.                                    |
