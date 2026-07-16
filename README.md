# Counter Ledger

A daily stock/sales register for bars — Cashier and Admin roles, PIN-protected,
multiple bars/outlets, each with its own brands, rates, and history.

## What's inside

- **server.js** — Express backend. Real auth (PINs hashed with bcrypt, sessions as JWTs),
  REST API, serves the frontend.
- **public/** — the frontend (plain HTML/CSS/JS, no build step, works on any phone browser).
- **data.json** — created automatically on first run. This is your database. **Back it up.**

No native dependencies (no SQLite/Postgres required to get started), so it runs
anywhere Node.js runs — a laptop, a $5/month VPS, or a free-tier host.

## Running it locally

```bash
npm install
npm start
```

Open `http://localhost:3000` on the same computer, or `http://<that-computer's-LAN-IP>:3000`
from any phone on the same WiFi (e.g. the bar's counter WiFi). On first load you'll be asked
to create your first bar (name + an Admin PIN + a Cashier PIN).

Set a real JWT secret in production:
```bash
JWT_SECRET="something-long-and-random" PORT=3000 npm start
```

## Installing it like an app on a phone

This is a "PWA" — on Chrome/Safari, open the site, then **Add to Home Screen**. It'll launch
full-screen without browser chrome, like a real app, once you've deployed it somewhere reachable
(see below) or even over your local WiFi.

---

## Ways to actually run this in real life

Pick based on how much you want to manage vs. how much control/cost you want.

### 1. Same-WiFi, no internet needed (cheapest, most private)
Run `npm start` on any always-on computer at the bar (an old laptop, a Raspberry Pi, a mini PC
behind the counter). The cashier's phone and your admin phone just need to be on the same WiFi
and visit `http://<that-machine's-local-IP>:3000`.
- **Pros:** free, works with no internet connection, all data stays on your premises.
- **Cons:** you can only check sales from inside the bar's WiFi (or set up a VPN/port-forward
  to reach it remotely); you're responsible for backing up `data.json` yourself (copy it to a
  USB drive or cloud folder periodically).
- Good fit if: you mainly want the admin to check numbers from a phone *at* the bar, and
  multiple bars would each run their own instance.

### 2. Small cloud host (recommended for most people)
Deploy this exact code to a low-cost always-on host:
- **Render.com** or **Railway.app** — connect a GitHub repo, they auto-detect Node.js,
  free/cheap tier, gives you a public HTTPS URL instantly. Easiest option.
- **Fly.io** — similar, slightly more control, still simple.
- A cheap VPS (DigitalOcean, Hetzner, AWS Lightsail — roughly $4–6/month) — you install Node,
  run `npm start` under a process manager like `pm2`, and put it behind a domain + free
  HTTPS via Let's Encrypt/Caddy.

  With any of these, note that `data.json` lives on that server's disk — most of these
  platforms wipe local disk on redeploy, so for anything beyond a demo, add a persistent
  volume (Render/Fly/Railway all support this) or migrate to a real database (see below).

- **Pros:** admin (and cashier, if useful) can reach it from anywhere with internet;
  one URL for every device; easy to add HTTPS and a real domain.
- **Cons:** small monthly cost (or a bit of setup for free tiers); needs internet at the bar.

### 3. Firebase / Supabase (less code to maintain long-term)
Rebuild the same UI on top of a managed backend instead of `server.js`:
- **Firebase**: Auth (or just PIN-checking Cloud Functions) + Firestore for data + Firebase
  Hosting for the frontend. Real-time sync between cashier and admin out of the box.
- **Supabase**: Postgres database + built-in auth + auto-generated REST API + free hosting
  for the frontend on Vercel/Netlify.
- **Pros:** offloads backups, scaling, and uptime to the provider; both have generous free tiers.
- **Cons:** more setup work up front to port the API calls in `app.js` to their SDKs; you're
  now depending on a third-party service being up.

### 4. No-code (fastest to try, least flexible)
Tools like **Glide**, **AppSheet**, or **Softr** can turn a Google Sheet into a phone-friendly
app with roles and forms in an afternoon — good for validating the idea with real cashiers
before investing in custom software, though you'll hit limits (tally-style +/- steppers,
custom category browsing) faster than with the code here.

---

## Scaling up the storage

`data.json` (a single file) comfortably handles many bars, years of daily data, and normal
bar traffic — writes are debounced and it's all in memory during requests. If you ever have:
- many outlets writing at the same time, or
- you want proper backups/point-in-time recovery, or
- multiple servers behind a load balancer,

swap `loadData()`/`persist()` in `server.js` for a real database — SQLite (via `better-sqlite3`)
for a single-server setup, or Postgres (e.g. via Supabase or a managed Postgres add-on on
Render/Railway) if you need multiple servers or heavier concurrent writes. The API routes and
frontend wouldn't need to change, only the storage functions.

## Security notes before relying on this daily

- PINs are hashed (bcrypt) and never stored in plain text, but a 4-digit PIN is guessable if
  someone can attempt logins repeatedly — consider adding rate-limiting (e.g. `express-rate-limit`)
  before exposing this to the public internet, and use 6+ digit PINs.
- Set `JWT_SECRET` to a long random value in production — don't leave the default.
- Serve over HTTPS in production (Render/Railway/Fly give you this automatically; on a VPS,
  use Caddy or Let's Encrypt).
