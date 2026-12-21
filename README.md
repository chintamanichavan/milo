# Milo

Milo — couch to 5K, progressive lifting, the week, food, water and a second brain.
Carried daily, grows slowly. A PWA with no accounts that works offline. Only the Brain tab has a server,
and it needs it only to share notes between devices.

- Build: `npm install && npm run build` (output lands in `dist/`); `npm test` checks the progression rules
- Run: `docker compose up -d` — serves on `http://127.0.0.1:8200`
- Share to your phone: `tailscale serve --bg --https=8443 http://127.0.0.1:8200`
- Home screen: open that HTTPS address in Safari, Share → Add to Home Screen. It then works offline and runs full screen.

## The tabs

- **RUN** — nine weeks to a 5k, four coaches with their own scripts and voices, optional GPS with
  splits and a route map, weekly tips, warm-ups and stretches, a certificate, and four 5K+ plans.
- **LIFT** — 116 exercises, routines and a plan generator, set types, RPE, records, body
  measurements, charts, plate maths and deloads.
- **BRAIN** — notes the way *Building a Second Brain* files them: say it in the Inbox, then put it in a
  project, area, resource or the archive. A Study page for what you are learning, and search over it all.
- **WEEK** — one page for four weekly systems: clean, cook, workout, study. 22 boxes, a Sunday
  review, and a plan whose run days set Run's reminder. A run or lift logged in Milo ticks Workout.

## Data

Brain notes are in IndexedDB on each device and in `data/brain.db` on this computer, with photos in
`data/photos` and a copy of the database for each of the last 14 days in `data/backups`. Devices sync through
`/api/brain/sync` (`server/`, Go). If the database is lost, the next device to sync fills it again.
Brain notes are not in the JSON export.

Everything else lives in this browser: `c25k.v1` (run), `c25k.lift.v1`,
`c25k.water.v1`, `c25k.week.v1`, `c25k.fuel.v1` (weigh-ins) — names from before the app was called Milo.
Photos live in IndexedDB. **Export** in run settings downloads everything as one JSON; **Import** takes it back.
