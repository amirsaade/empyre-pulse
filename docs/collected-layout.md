# Collected data layout

`data/collected/` is the gross-earnings store written by `npm run collect`.
The live scan does not write it. The typed API is `src/lib/store.ts`. Rate
limits and resume rules are in [CONTRIBUTING.md](../CONTRIBUTING.md).

These files may be committed directly on `dev` and `main`. Do not rewrite
them in place to tidy history. A run should add or replace only the cell
files it collected, and append one line to the run log.

```
data/collected/cursor.json
data/collected/runs.jsonl
data/collected/cells/<slug>__<source>__<room>__<bedrooms>__<currency>__<hash>.json
```

`cells/.gitkeep` keeps the directory when it is empty.

## Cell files

One JSON file per dedupe key: `cellId`, `source`, `roomTypeCategory`,
`bedrooms`, and `currency`. Currency is stored uppercase. Upsert rewrites
that one file. Other cells are left untouched, which is why a data commit
can be reviewed as a normal diff.

`cellId` looks like `35.0,24.5` (latitude, longitude, one decimal). The
filename slug replaces every character outside `A–Z`, `a–z`, `0–9`, `.`,
and `-` with `_`, trims underscores, and keeps at most 64 characters. A
comma therefore becomes an underscore: `35.0_24.5`.

The hash is the first 12 hex characters of SHA-256 over the dedupe key
joined with NUL bytes:

```
cellId \0 source \0 roomTypeCategory \0 bedrooms \0 currency
```

```
35.0_24.5__airbnb-host-estimate__ENTIRE_HOME__2__EUR__748d7e578dae.json
```

The file is pretty-printed JSON and ends with a newline. Writes go to a
temporary file in the same directory and then rename over the target.

Fields:

| Field | Meaning |
| --- | --- |
| `cellId` | Grid id, `latitude,longitude` |
| `latitude`, `longitude` | Cell center |
| `monthly` | Gross monthly booking revenue, not profit |
| `nightly` | Gross nightly rate behind `monthly` |
| `nights` | Nights booked behind the gross monthly figure |
| `currency` | 3-letter code, uppercase |
| `roomTypeCategory` | `ENTIRE_HOME`, `PRIVATE_ROOM`, `SHARED_ROOM`, or `HOTEL_ROOM` |
| `bedrooms` | Integer from 0 to 20 |
| `source` | `airbnb-host-estimate` or `inside-airbnb` |
| `fetchedAt` | ISO-8601 time this figure was stored |

Inside Airbnb labels are mapped before writing: `Entire home/apt` to
`ENTIRE_HOME`, and the same way for private, shared, and hotel rooms.
Those cells still use this filename and this record shape.

## Cursor

`cursor.json` is either JSON `null` (no sweep in progress) or one object.
There is a single cursor. `clearCursor` writes `null` and leaves the file
in the repo.

| Field | Meaning |
| --- | --- |
| `sweepId` | Sweep identity, including room, bedrooms, currency, and the local coverage stamp |
| `nextIndex` | Zero-based index of the next cell. Equal to `total` when the grid is finished. Never greater than `total` |
| `lastCellId` | Last cell the sweep touched, or `null` |
| `total` | Land cells in this sweep, or `null` |
| `roomTypeCategory`, `bedrooms`, `currency` | Query this cursor belongs to |
| `source` | Remote query source recorded for the sweep |
| `stopReason` | Why the last run left the cursor. `null` while a run is in progress |
| `updatedAt` | ISO-8601 time of the last cursor write |

## Run log

`runs.jsonl` is append-only. One JSON object per line, oldest first.
`appendRun` does not rewrite earlier lines. A new line contains only:

| Field | Meaning |
| --- | --- |
| `date` | ISO-8601 time the run finished or stopped |
| `cellsCollected` | Cells stored this run, both sources |
| `cellsBySource` | Those cells split into `airbnb-host-estimate` and `inside-airbnb`. The two counts sum to `cellsCollected` |
| `airbnbAttempts` | Airbnb HTTP attempts this run, including retries and empty responses |
| `errors` | `{ "status", "message", "count" }`. `status` is an HTTP code (including 429 and 403) or `null` |
| `stopped` | `true` when the sweep did not finish |
| `stopReason` | Why the run ended, or `null` on lines written before this field existed |
| `prsOpened` | Pull request URLs opened for the data in this run. Often `[]` |

Lines written before `airbnbAttempts` existed omit it. The reader fills it
in as stored Airbnb cells plus recorded errors. Some historical lines also
carry `europeParis`, `europeProgress`, and `projectedFinish`. The reader
ignores those keys and still accepts the line. New lines from `appendRun`
do not include them.

`GET /api/store` reads this directory. It does not change it.
