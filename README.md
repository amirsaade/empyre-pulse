<img src="public/empyre-pulse-logo.png" alt="Empyre" width="96" />

# Empyre Pulse

Map what Airbnb hosts actually earn.

Pick an area and Empyre Pulse sweeps a grid of coordinates across it, asking Airbnb
the same question its own host landing page asks - *how much could you earn
here?* - once per cell. The result is an earnings heatmap built from Airbnb's own
figures rather than a statistical reconstruction, painted progressively as the
answers stream back.

A second layer cross-checks that against [Inside Airbnb](https://insideairbnb.com),
whose public-domain scrapes cover every individual listing in 123 markets.

## Why this exists

Airbnb publishes no earnings API. The commercial products that answer this
question - AirDNA, Mashvisor - are closed and paid. The open alternatives are
one-off Kaggle notebooks rather than something you can point at your own market
and use.

Empyre Pulse is that missing tool, and it is MIT licensed.

## The two data sources

### Airbnb host estimate - live, official, coarse

Airbnb's host landing page calls a GraphQL operation named
`GetHostEstimateData`. It is undocumented but unauthenticated: the only
credential is the public web API key that ships in Airbnb's own front-end
bundle. Critically, its location argument accepts a raw `lat,lng` string, so it
can be sampled anywhere rather than only at named places.

Each cell returns Airbnb's own answer - average monthly earnings, the nightly
rate behind it, and nights booked per month - plus around 20 nearby comparable
listings with coordinates and prices.

Because it is an internal endpoint it may change without notice. Scans are
capped at 400 cells and run 8 requests at a time.

### Inside Airbnb - public domain, complete, modelled

[Inside Airbnb](https://insideairbnb.com/get-the-data/) publishes CC0 scrapes of
every listing in 123 markets. That per-listing coverage is what makes the
neighbourhood ranking possible, but Airbnb does not publish bookings, so revenue
is reconstructed with the San Francisco Model that Inside Airbnb itself
publishes:

```
bookings      = reviews in last 12 months / review rate
nights booked = min(bookings × typical stay, 365 × occupancy ceiling)
revenue       = nights booked × nightly price
```

All three assumptions are sliders in the UI, so you can see how sensitive the
answer is to them.

## Reading the numbers honestly

- Both figures are **gross booking revenue**. They exclude cleaning costs,
  Airbnb's host fee, furnishing, management, taxes and mortgage.
- A scrape is a single snapshot, so seasonal pricing is baked in rather than
  averaged out.
- Short-term rental rules vary by street, not just by city. A bright cell does
  not mean letting is permitted there.

## Running it

```bash
npm install
npm run dev
```

Then open <http://localhost:44317>. No API keys and no `.env`. The Airbnb
endpoint needs only its public key and the basemap is CARTO's free dark style.
Collected estimates are JSON files in this repo, not a database server.

Four markets ship pre-baked in `data/snapshots/` so the Inside Airbnb tab works
offline; the other 119 download on first use and cache to `.cache/`.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on port 44317 |
| `npm run build` | Production build |
| `npm run typecheck` | `next typegen && tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run build:catalog` | Refresh `src/data/markets.json` from Inside Airbnb |
| `npm run snapshot -- <slug>` | Pre-bake a market for offline use |
| `npm run collect` | Resume the 0.25° European quarter sweep |
| `npm run check:collector` | Check throttle, stop, and resume without calling Airbnb |

Inside Airbnb re-scrapes each city roughly quarterly, which changes the download
URLs. Re-run `npm run build:catalog` to pick up new scrapes.

## Collected estimates

`npm run collect` resumes a 0.25° quarter sweep of Europe and stores every gross
figure it keeps. The live scan does not write this store. The land mask is
4248 cells of 0.5° (9675 candidates; oceans are skipped), and each of those
squares is collected as four 0.25° quarters (16992). Land comes from a bundled
Natural Earth 1:110m country mask in `src/data/europe-land.json`, not from a
keyed service. The finished 0.5° sweep and its cell files stay in place.

The store is JSON committed in the repo, rather than SQLite. A SQLite file is a
binary blob: a collector cannot review it, and two runs cannot merge it. Text
JSON diffs line by line and needs no native module. Each cell is its own file,
so a commit contains only the records written in that run. The run log is
append-only JSON Lines, one run per line.

```
data/collected/cells/<cell>__<source>__<room>__<bedrooms>__<currency>__<hash>.json
data/collected/cursor.json     active sweep cursor, or null when idle
data/collected/cursors.json    other sweep cursors, keyed by sweep id
data/collected/runs.jsonl      append-only run log
```

File names, the hash, and which run-log keys the reader keeps are in
[docs/collected-layout.md](./docs/collected-layout.md).

`src/lib/store.ts` is the typed API:

- `readEstimates` / `readEstimate` read stored cells.
- `upsertEstimate` inserts or replaces one cell. The dedupe key is `cellId` plus
  `source`, `roomTypeCategory`, `bedrooms`, and `currency` (stored uppercase).
- `lookupFreshness` reports whether that key is already stored and still inside
  the freshness window (default 30 days), so a collector can skip it.
- `readCursor` / `writeCursor` / `clearCursor` persist the active grid sweep
  (`sweepId`, next index, last cell id, total, the query, and `stopReason`).
  `readCursorForSweep` reads that sweep from the active file or from
  `cursors.json`.
- `appendRun` / `readRuns` / `summarizeRuns` append and read the run log.

Each cell record holds `cellId`, `latitude`, `longitude`, gross `monthly`,
gross `nightly`, gross `nights`, `currency`, `roomTypeCategory`, `bedrooms`,
`source` (`airbnb-host-estimate` or `inside-airbnb`), and `fetchedAt`.
`monthly`, `nightly`, and `nights` are gross booking revenue, never profit.
Room categories are `ENTIRE_HOME`, `PRIVATE_ROOM`, `SHARED_ROOM`, and
`HOTEL_ROOM`. Map Inside Airbnb's labels onto those before writing
(`Entire home/apt` → `ENTIRE_HOME`, and the same way for private, shared, and
hotel rooms).

A run-log line holds `date`, `cellsCollected`, `cellsBySource`
(`airbnb-host-estimate` and `inside-airbnb`), `airbnbAttempts` (HTTP calls,
including retries), `errors` (`status`, `message`,
`count` — record HTTP 429 and 403 in `status`), `stopped` (the sweep did not
finish), `stopReason`, and `prsOpened`.

`GET /api/store` returns the cells, the cursor, and a short summary of the run
log. It is read-only.

### Collector

```bash
npm run collect -- --step 0.25 --budget 150 --delay-ms 25000 --jitter-ms 5000 --fresh-days 30 --room ENTIRE_HOME --bedrooms 2 --currency EUR
```

`npm run collect` with no `--step` is that same command: it resumes the 0.25°
sweep. `--step 0.5` selects the finished coarse sweep instead. The two sweeps
have different ids (`europe-v1-0.25-...` and `europe-v1-0.5-...`). `cursor.json`
is the sweep this command is writing. `cursors.json` keeps the other sweep, so
the finished 0.5° cursor stays at 4248/4248 complete.

The 0.25° sweep splits every 0.5° land cell into four quarter cells (16992).
Quarter ids use three decimals (`48.875,2.375`). Existing 0.5° ids stay one
decimal, and those files are not rewritten. Order:

1. A quarter with a local Inside Airbnb sample of at least 3 listings.
2. A quarter inside a local market's bounds with no usable sample.
3. Quarters whose 0.5° parent already stored a non-empty result for this query.
4. Other land within 80 km of a European market in `src/data/markets.json`.
5. The remaining quarters.

The coarse sweep keeps its own order: local Inside Airbnb listings, then other
cells inside that market's bounds, then land within 80 km of a market, then
the remaining land. Oceans are not visited.

A cell covered by a committed snapshot or a cached Inside Airbnb file
(`.cache/markets`, same currency) is derived with the San Francisco model and
stored as `inside-airbnb`. Monthly and nights there are the model's annual
gross divided by 12. The summary files have no bedroom column, so the sample
is every listing of the requested room type in the cell (at least 3). The
collector does not download new Inside Airbnb dumps.

Every other cell uses `GetHostEstimateData` through `src/lib/airbnb-estimate.ts`:

- One request in flight.
- The wait is the base delay plus random jitter, and it is never under 5 seconds. The default base is 25 seconds.
- `--budget` counts every attempt, including retries. The default is 150. Values above 200 are rejected.
- All runs on one Europe/Paris calendar day share a cap of 1200 Airbnb requests, which is 8 runs at the default budget of 150. The per-run default stays 150 and a `--budget` above 200 is still rejected. The count comes from each run log's `airbnbAttempts` (older lines use stored Airbnb cells plus recorded errors). A later run the same day only receives what is left. Inside Airbnb cells do not spend this cap.
- Transient HTTP failures back off exponentially. A 429 or 403 stops the run on that cell. Later runs that same Paris day exit without Airbnb requests and record `http-cooldown` on the cursor and in the run log.
- The run also stops after 3 consecutive Airbnb cell errors, or when errors exceed 20% of finished Airbnb cells once 5 cells have finished.
- A stored cell younger than `--fresh-days` (default 30) is not fetched again.

`stopReason` is `budget`, `daily-cap`, `complete`, `http-429`, `http-403`,
`http-cooldown`, `error-spike-consecutive`, or `error-spike-rate`.
`npm run check:collector` exercises the throttle, the per-run cap, the
Paris-day cap, the 429/403 cooldown, and resume with a mocked fetch.

Collected files under `data/collected/` may be committed directly on `dev` and
on `main`. Other code changes do not: see below.

## World tab

The third tab draws what `npm run collect` has already stored. It shows one currency at a time, coloured from the 5th to the 95th percentile of gross monthly revenue. Below zoom 6 each square is the 0.5° cell. At zoom 6 and closer, a collected 0.25° square is drawn on top of the quarter it covers, and the 0.5° parent remains where that quarter has not been collected yet. The live scan does not write this store.

## Branching

The app lives on `main`. `dev` is a long-lived branch created from `main`. It
is never deleted.

- Code changes go to `dev` through pull requests, and need Amir's yes before
  they merge into `main`.
- Collected data files may be committed directly to `dev` and to `main`.
- Do not delete or force-push either branch.

Contributor workflow and the background collector's rate limits are in
[CONTRIBUTING.md](./CONTRIBUTING.md).

## How it fits together

```
src/lib/airbnb-estimate.ts   Client for Airbnb's GetHostEstimateData
src/lib/scan.ts              Grid construction over a bounding box
src/lib/store.ts             Collected cells, cursor, and run log
src/lib/collector.ts         European grid collector (one Airbnb call at a time)
src/lib/inside-airbnb.ts     CSV download, parse and cache
src/lib/revenue.ts           The San Francisco occupancy model
src/lib/market-stats.ts      Filtering and neighbourhood rollups
src/app/api/scan             Streams grid results as NDJSON
src/app/api/store            Reads collected cells and the run-log summary
src/app/api/place            Resolves a place name to a scan area
src/app/api/markets/[slug]   Serves a parsed Inside Airbnb market
src/components/dashboard.tsx Map, layers and panel state
src/components/world-panel.tsx World tab over the collected cells
src/app/api/collected    One currency of stored gross cells for that tab
```

Next.js, TypeScript, Tailwind, shadcn/ui, MapLibre GL and deck.gl.

## Licence

MIT - see [LICENSE](./LICENSE).

Inside Airbnb data is CC0. Airbnb data retrieved through `GetHostEstimateData`
belongs to Airbnb; this project queries a public endpoint the same way their own
website does, but you are responsible for your own use of it.
