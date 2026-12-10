import { COARSE_STEP, DETAIL_STEP, parentCellIdOf } from "./grid-coords";
import type { EstimateSource, StoredRoomTypeCategory } from "./store";

/**
 * MapLibre zoom. Below this the world map draws 0.5° squares.
 * At this zoom and closer it draws collected 0.25° squares on top of the parent.
 * At mid-latitudes a 0.25° cell is then about 20px, large enough to read, while a
 * continent view stays on the coarse grid.
 */
export const WORLD_DETAIL_ZOOM = 6;

type ZoomCell = {
  cellId: string;
  latitude: number;
  longitude: number;
  cellHeight: number;
};

function isDetailCell(cell: ZoomCell): boolean {
  return cell.cellHeight < (COARSE_STEP + DETAIL_STEP) / 2;
}

/**
 * Zoomed out: 0.5° cells only.
 * Zoomed in: every 0.5° cell, then the 0.25° cells that have been collected so
 * they paint over the parent quadrant. A parent with no quarter data stays as
 * the 0.5° square. In 3D, a parent that already has a quarter is omitted so
 * the two columns do not occupy the same footprint.
 */
export function cellsForZoom<T extends ZoomCell>(
  cells: readonly T[],
  zoom: number,
  options?: { extruded?: boolean },
): T[] {
  const coarse: T[] = [];
  const detail: T[] = [];
  for (const cell of cells) {
    if (isDetailCell(cell)) detail.push(cell);
    else coarse.push(cell);
  }
  if (zoom < WORLD_DETAIL_ZOOM) return coarse;
  if (options?.extruded) {
    const covered = new Set(detail.map((cell) => parentCellIdOf(cell.latitude, cell.longitude)));
    return [...coarse.filter((cell) => !covered.has(cell.cellId)), ...detail];
  }
  return [...coarse, ...detail];
}

/** A stored gross cell the world map can paint. One currency, never converted. */
export type MapEstimate = {
  cellId: string;
  latitude: number;
  longitude: number;
  /** Degrees. 0.5 for a coarse land cell, 0.25 for a collected quarter. */
  cellHeight: number;
  cellWidth: number;
  /** Gross booking revenue for a month. */
  monthly: number;
  nightly: number;
  nights: number;
  currency: string;
  roomTypeCategory: StoredRoomTypeCategory;
  bedrooms: number;
  source: EstimateSource;
  fetchedAt: string;
};

export type CollectedProgress = {
  nextIndex: number;
  total: number;
  stopReason: string | null;
  lastRunAt: string | null;
};

export type CollectedResponse = {
  /** Every figure in `cells` is gross booking revenue, never host profit. */
  revenueBasis: "gross";
  currency: string;
  roomType: StoredRoomTypeCategory;
  cellDegrees: number;
  cells: MapEstimate[];
  currencies: { currency: string; count: number }[];
  counts: { source: EstimateSource; count: number }[];
  progress: CollectedProgress | null;
};
