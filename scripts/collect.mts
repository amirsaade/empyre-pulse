import {
  DEFAULT_BUDGET,
  DEFAULT_DELAY_MS,
  DEFAULT_GRID_STEP,
  DEFAULT_JITTER_MS,
  runCollector,
} from "@/lib/collector";
import type { GridStep } from "@/lib/grid-coords";
import type { StoredRoomTypeCategory } from "@/lib/store";

function flag(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index === -1) return undefined;
  const value = process.argv[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`Missing value for ${name}`);
  }
  return value;
}

function integerFlag(name: string, fallback: number): number {
  const raw = flag(name);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value)) throw new Error(`${name} must be an integer`);
  return value;
}

function stepFlag(): GridStep {
  const raw = flag("--step");
  if (raw === undefined) return DEFAULT_GRID_STEP;
  if (raw === "0.25" || raw === "0.5") return Number(raw) as GridStep;
  throw new Error("--step must be 0.25 or 0.5");
}

if (process.argv.includes("--help")) {
  console.log(
    `Usage: npm run collect -- [--step ${DEFAULT_GRID_STEP}] [--budget ${DEFAULT_BUDGET}] [--delay-ms ${DEFAULT_DELAY_MS}] [--jitter-ms ${DEFAULT_JITTER_MS}] [--fresh-days 30] [--room ENTIRE_HOME] [--bedrooms 2] [--currency EUR]`,
  );
  console.log("Default --step 0.25 walks four 0.25° quarters inside each finished 0.5° land cell.");
  console.log("--step 0.5 resumes the coarse sweep. The two sweeps keep separate cursors.");
  console.log("Budget is the number of Airbnb requests, including retries. The default is 150. It cannot exceed 200.");
  console.log("A Europe/Paris calendar day caps every run combined at 1200 requests (8 runs at the default budget).");
  console.log("If a run that day stopped on HTTP 429 or 403, later runs that Paris day exit without Airbnb requests.");
  process.exit(0);
}

const room = (flag("--room") ?? "ENTIRE_HOME") as StoredRoomTypeCategory;
const freshDays = integerFlag("--fresh-days", 30);

let result;
try {
  result = await runCollector({
    budget: integerFlag("--budget", DEFAULT_BUDGET),
    delayMs: integerFlag("--delay-ms", DEFAULT_DELAY_MS),
    jitterMs: integerFlag("--jitter-ms", DEFAULT_JITTER_MS),
    freshMs: freshDays * 24 * 60 * 60 * 1000,
    roomTypeCategory: room,
    bedrooms: integerFlag("--bedrooms", 2),
    currency: flag("--currency") ?? "EUR",
    step: stepFlag(),
    log: (message) => console.log(message),
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

for (const attempt of result.attempts) {
  const outcome = attempt.empty ? "empty" : attempt.stored ? "stored" : "not-stored";
  console.log(
    `airbnb ${attempt.cellId} status ${attempt.status ?? "network"} ${outcome} waitedMs ${attempt.waitedMs}`,
  );
}

console.log(
  `stop ${result.stopReason} stopped ${result.stopped} step ${result.step} cells ${result.totalLandCells} next ${result.nextIndex} attempts ${result.airbnbAttempts} inside-airbnb ${result.cellsBySource["inside-airbnb"]} airbnb-host-estimate ${result.cellsBySource["airbnb-host-estimate"]}`,
);
if (result.errors.length > 0) {
  console.log(`errors ${JSON.stringify(result.errors)}`);
}
