# Contributing

Empyre Pulse maps gross short-term rental earnings. Most of the behavior you
should not break is already described in the [README](./README.md). This file
is the workflow: where a change goes, and how the background collector is
allowed to talk to Airbnb.

## Branches

`main` is the app. `dev` is the long-lived integration branch. It is never
deleted, and neither branch is force-pushed.

- Code, UI, and docs changes open a pull request into `dev`. They need Amir's
  yes before anything merges to `main`.
- Files under `data/collected/` may be committed straight onto `dev` and
  `main`. A scheduled collector does this. Do not rewrite those commits, and
  do not base a review on a stale `dev` if new data commits have landed.
- Do not add secrets or a `.env`. The app needs no API keys.

## Checks

Collector changes should pass the offline check before a pull request. It
exercises the throttle, the per-run cap, the Europe/Paris daily cap, and
resume. It does not call Airbnb.

```bash
npm install
npm run check:collector
npm run typecheck
npm run lint
```

If a documented number and the code disagree, the constants in
`src/lib/collector.ts` and `src/lib/scan.ts` win. Update the docs in the same
change.

## Background collector

`npm run collect` resumes the 0.25° quarter sweep. Each finished 0.5° land
cell (latitude 34–72, longitude -25–40) is split into four 0.25° cells.
Oceans are skipped using the bundled Natural Earth mask, then every remaining
land square contributes four quarters. The cell counts are in the README.
`--step 0.5` selects the coarse sweep instead. Pass `--step 0.25` to name the
default. The sweeps do not share a cursor.

Quarter cells are ordered populated-first:

1. A cell with a local Inside Airbnb sample of at least 3 listings of the
   requested room type is stored as `inside-airbnb` and does not call Airbnb.
   Monthly and nights are that model's annual gross divided by 12.
2. A cell inside a local market's bounds with no usable sample is skipped.
   The collector does not download new Inside Airbnb dumps. It only reads
   `data/snapshots/` and `.cache/markets`.
3. Quarters whose 0.5° parent already stored a non-empty result for this query.
4. Other land within 80 km of a European market city.
5. The remaining land.

The coarse sweep keeps the same Inside Airbnb rules, then the 80 km band, then
the remaining land.

The live scan is a different path. It is capped at 400 cells, runs 8 requests
at a time, and does not write `data/collected/` or move the resume cursor.

### Rate limits

These are the defaults and the hard stops. One Airbnb request is in flight.

| Rule | Value |
| --- | --- |
| Minimum gap | 5 seconds (`MIN_REQUEST_GAP_MS`) |
| Default wait | 25 seconds plus up to 5 seconds of jitter, then floored at 5 seconds |
| Default budget | 150 attempts, including retries (`--budget`) |
| Hard budget | 200. A larger `--budget` is rejected |
| Daily cap | 1200 Airbnb attempts across every run on one Europe/Paris calendar day (8 runs at the default budget of 150) |
| Transient retries | 2, with exponential backoff. Each try spends budget |
| HTTP 429 or 403 | Stop on that cell. Later runs that same Paris day exit with `http-cooldown` and make no Airbnb requests |
| Error spike | 3 consecutive Airbnb cell errors, or more than 20% errors after 5 finished Airbnb cells |

Inside Airbnb cells do not spend the budget or the daily cap. A run later the
same Paris day only receives the attempts the day has left, and stops with
`daily-cap`.

`stopReason` is one of `budget`, `daily-cap`, `complete`, `http-429`,
`http-403`, `http-cooldown`, `error-spike-consecutive`, or `error-spike-rate`.

```bash
npm run collect -- --step 0.25 --budget 150 --delay-ms 25000 --jitter-ms 5000 --fresh-days 30 --room ENTIRE_HOME --bedrooms 2 --currency EUR
```

`--room` accepts `ENTIRE_HOME` or `PRIVATE_ROOM`. Bedrooms are an integer from
0 to 20. Currency is a 3-letter code, stored uppercase. A stored cell younger
than `--fresh-days` (default 30) is not fetched again.

### Resume cursor

`data/collected/cursor.json` is the only sweep cursor. It is `null` when no
sweep is in progress. While a run is active, `stopReason` is null. When the
run ends, the file keeps `sweepId`, `nextIndex`, `lastCellId`, `total`, the
room type, bedrooms, currency, `source`, and `stopReason`.

`cursor.json` is the sweep `npm run collect` is writing. `cursors.json` keeps
every sweep id, including the finished
`europe-v1-0.5-ENTIRE_HOME-2-EUR-<local coverage stamp>` cursor. The 0.25° id
is `europe-v1-0.25-ENTIRE_HOME-2-EUR-<stamp>`. The stamp is the set of local
Inside Airbnb files that shaped cell order. The next run resumes at
`nextIndex` only when all of these hold:

- the sweep id, room type, bedrooms, and currency match
- `nextIndex` is still inside the grid
- `stopReason` is not `complete`

A new room, bedroom count, currency, or local dataset starts the grid over at
index 0. `nextIndex` is the next cell to visit, and it equals `total` when
the grid is finished. `GET /api/store` can read the cursor. It does not
change it.
