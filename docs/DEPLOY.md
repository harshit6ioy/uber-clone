# Deploying RideX on AWS

RideX goes on **one small AWS Lightsail server** that runs both parts of the app, with the database on **Neon**:

```
Browser ──HTTPS──▶ Caddy (port 443, free auto-renewing certificate)
                     ├── /socket.io/*  ──▶ Socket.IO server (port 4000)
                     └── everything else ─▶ Next.js app (port 3000)
Next.js ──localhost──▶ Socket.IO /internal/emit   (never exposed to the internet)
Both ──────────────▶ Neon PostgreSQL
```

**Why one server:** it's the simplest AWS setup you can still explain in an interview. There are no containers or load balancers, the server never sleeps, and live updates use the same web address as the site. **PM2** keeps both Node processes running and restarts them after a crash or reboot. **Caddy** handles HTTPS.

Time needed: about 25 minutes, all in your browser. You need an AWS account and your Neon connection strings.

---

## Step 1: Copy your Neon connection strings

1. In the **Neon Console**, open your project and click **Connect**.
2. Pick branch **production** and database **neondb**.
3. With **Connection pooling ON**, copy the string into a notepad. This is your **`DATABASE_URL`** (its host contains `-pooler`).
4. With **Connection pooling OFF**, copy it again. This is your **`DIRECT_URL`**.
5. Note your Neon **region** (Project settings). You'll put the server close to it.

You don't need to create any tables. The setup script does that.

---

## Step 2: Create the server (Lightsail)

1. Sign in at **https://lightsail.aws.amazon.com**. If you don't have an AWS account yet, create one at https://aws.amazon.com first; it asks for a card.
2. Click **Create instance**.
3. **Instance location:** click **Change AWS Region** and pick the one closest to your Neon region, e.g. **Singapore** or **Mumbai**.
4. **Pick your instance image:** **Linux/Unix** → **OS Only** → **Ubuntu 24.04 LTS**.
5. **Choose your instance plan:** keep **Dual-stack**, not "IPv6-only". Pick the **2 GB RAM** plan. The 1 GB plan also works, but building takes longer. Check the monthly price shown before you continue.
6. **Name your instance:** `ridex`. Click **Create instance** and wait until it says **Running** (about a minute).

## Step 3: Give it a fixed IP address

The site's address is built from the server's IP, so fix it before setup.

1. Click the **ridex** instance → **Networking** tab.
2. Under **IPv4 networking**, click **Attach static IP** (or **Create static IP**), name it `ridex-ip` and click **Create**.

## Step 4: Open the HTTPS port

1. Still on the **Networking** tab, find **IPv4 Firewall**. SSH (22) and HTTP (80) are already open.
2. Click **Add rule** → Application **HTTPS** → **Create**.

---

## Step 5: Run the setup script

1. Go to the instance's **Connect** tab and click **Connect using SSH**. A terminal opens in your browser.
2. Paste these two lines and press Enter. To paste into the Lightsail terminal, use the **clipboard** icon at the bottom right or **Ctrl+Shift+V**.

   ```bash
   curl -fsSLO https://raw.githubusercontent.com/harshit6ioy/uber-clone/main/deploy/aws/setup.sh
   bash setup.sh
   ```

3. When asked, paste your **DATABASE_URL** and press Enter, then your **DIRECT_URL** and press Enter.
4. Wait 5 to 10 minutes. The script:
   - adds 4 GB of swap memory so small servers can build
   - installs Node.js 22, PM2 and Caddy
   - downloads the app and writes its private `.env` with fresh random secrets
   - creates the tables and demo accounts in Neon
   - builds the app, starts both processes and turns on HTTPS
5. At the end it prints:

   ```
   RideX is live: https://13-250-1-2.sslip.io
   Admin login: admin@ridex.dev / 1a2b3c4d5e6f7a8b   (write this down)
   ```

   `sslip.io` is a free service that turns your IP into a web address, so you get HTTPS without buying a domain.

---

## Step 6: Try it

1. Open `https://<your address>/api/health`. You should see `"database":"up"`.
2. On your laptop, log in as `rider@ridex.dev` / `Password@123`.
3. On your phone, log in as `driver.bike@ridex.dev` / `Password@123`, allow location and turn the **online** switch on.
4. Book a bike near the phone. The phone gets the request, accepts, and the laptop shows the driver moving live.
5. Admin: `admin@ridex.dev` with the password the script printed.

No phone handy? Open the driver in a second browser and fake its location (Chrome DevTools → **⋮** → **More tools** → **Sensors** → **Location**), e.g. `28.6330, 77.2180` near Connaught Place, New Delhi.

---

## Everyday commands (in the Lightsail SSH terminal)

| Task                               | Command                                                       |
| ---------------------------------- | ------------------------------------------------------------- |
| Deploy the latest code from GitHub | `bash ~/ridex/deploy/aws/update.sh`                           |
| Are both apps running?             | `pm2 status`                                                  |
| Live logs                          | `pm2 logs` (Ctrl+C to exit)                                   |
| Restart both apps                  | `pm2 restart all`                                             |
| HTTPS / Caddy logs                 | `sudo journalctl -u caddy -n 50`                              |
| See or change settings             | `nano ~/ridex/.env`, then `bash ~/ridex/deploy/aws/update.sh` |

## Good to know

- **Costs:** Lightsail charges for the instance for as long as it exists, even when stopped. When you're done, delete the instance **and** release the static IP. Neon's free plan stays free.
- **Secrets** live only in `~/ridex/.env` on the server (readable by your user only). They are never in Git.
- **Using your own domain later:**
  1. Point an **A record** at the static IP.
  2. In `~/ridex/.env`, replace the sslip.io address in `NEXTAUTH_URL`, `NEXT_PUBLIC_SOCKET_URL` and `CORS_ORIGIN`.
  3. In `/etc/caddy/Caddyfile`, replace it on the first line.
  4. Run `sudo systemctl reload caddy && bash ~/ridex/deploy/aws/update.sh`.
- **Rate limits** are in memory. With one server they're exact.
- **OSRM and Nominatim** are free public demo servers with fair-use limits. RideX caches and throttles calls, but don't load-test them.

## Troubleshooting

| Symptom                                                         | Fix                                                                                                                                                                                                         |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Script stops at `prisma migrate deploy`                         | `DIRECT_URL` must be the **non-pooled** Neon string. Fix it in `~/ridex/.env` and run `bash setup.sh` again.                                                                                                |
| "did not answer yet" at the end                                 | Open port **443** (Step 4), then `sudo systemctl restart caddy`. Check `sudo journalctl -u caddy -n 30` for certificate errors.                                                                             |
| Build stops with "JavaScript heap out of memory"                | Fixed in the script: it now adds 4 GB of swap and gives Node a bigger memory limit. Download the script again with the same `curl -fsSLO ...` line, then `bash setup.sh`. Your settings in `.env` are kept. |
| Login does nothing                                              | `NEXTAUTH_URL` in `.env` must be exactly the https address you open. Run `update.sh` after changing it.                                                                                                     |
| Rider shows "Updating every few seconds", never "Live tracking" | Run `pm2 status`. `ridex-socket` must be **online**. Try `pm2 logs ridex-socket`.                                                                                                                           |
| Driver never gets offers                                        | The driver must be online, approved, sharing location, within 5 km of the pickup, and on the vehicle type the rider picked.                                                                                 |

---

## Alternative: Vercel + Render (no server to manage)

The repo also supports hosting the app on Vercel and the socket server on Render's free tier (`vercel.json`, `render.yaml`, and the `vercel-build` script that migrates and seeds). Render's free server sleeps after 15 idle minutes, and the app falls back to polling meanwhile. Use the pooled and direct Neon strings from Step 1.

### A. Socket server on Render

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

### B. App on Vercel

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

### C. Connect the two

1. **Vercel:** **Settings** → **Environment Variables** → add `NEXTAUTH_URL` = your Vercel URL. Then go to **Deployments**, open the **⋯** menu on the latest deployment and choose **Redeploy**.
2. **Render:** open `ridex-socket` → **Environment** → change `CORS_ORIGIN` to your Vercel URL with no trailing slash → **Save Changes**. Render redeploys by itself.
