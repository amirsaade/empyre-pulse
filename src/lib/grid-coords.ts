/**
 * Grid coordinates shared by the collector and the world map.
 * No land mask and no filesystem, so the client can import this.
 */

export const COARSE_STEP = 0.5;
export const DETAIL_STEP = 0.25;
/** Half of a 0.25° square. A 0.5° cell splits into four centers at ± this offset. */
export const QUARTER_OFFSET = 0.125;

export type GridStep = typeof COARSE_STEP | typeof DETAIL_STEP;

export function roundDegrees(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return rounded === 0 ? 0 : rounded;
}

/** Fixed decimals so 35 and 35.0 stay `35.0`, and -0 stays `0.0`. */
export function formatCoord(value: number, decimals = 1): string {
  const rounded = roundDegrees(value, decimals);
  return (rounded === 0 ? 0 : rounded).toFixed(decimals);
}

export function formatCellId(latitude: number, longitude: number, decimals = 1): string {
  return `${formatCoord(latitude, decimals)},${formatCoord(longitude, decimals)}`;
}

/** Nearest 0.5° grid center. */
export function snapToGrid(value: number): number {
  return Math.round(value * 2) / 2;
}

function onGrid(value: number, step: number): boolean {
  const units = value / step;
  return Math.abs(units - Math.round(units)) <= 1e-6;
}

/** True when both coordinates are centers of the finished 0.5° sweep. */
export function isCoarseCenter(latitude: number, longitude: number): boolean {
  return onGrid(latitude, COARSE_STEP) && onGrid(longitude, COARSE_STEP);
}

/** Square size to draw. 0.5° centers stay 0.5°. Every other stored center is a 0.25° quarter. */
export function cellSpanDegrees(latitude: number, longitude: number): number {
  return isCoarseCenter(latitude, longitude) ? COARSE_STEP : DETAIL_STEP;
}

export function parentCellIdOf(latitude: number, longitude: number): string {
  return formatCellId(snapToGrid(latitude), snapToGrid(longitude));
}

export type QuarterCell = {
  cellId: string;
  latitude: number;
  longitude: number;
  parentCellId: string;
};

/**
 * The 0.25° square that contains this point, cut from its 0.5° parent.
 * The parent center is the corner where the four quarters meet.
 */
export function quarterCellFor(latitude: number, longitude: number): QuarterCell {
  const parentLatitude = snapToGrid(latitude);
  const parentLongitude = snapToGrid(longitude);
  const quarterLatitude = roundDegrees(
    parentLatitude + (latitude >= parentLatitude ? QUARTER_OFFSET : -QUARTER_OFFSET),
    3,
  );
  const quarterLongitude = roundDegrees(
    parentLongitude + (longitude >= parentLongitude ? QUARTER_OFFSET : -QUARTER_OFFSET),
    3,
  );
  return {
    cellId: formatCellId(quarterLatitude, quarterLongitude, 3),
    latitude: quarterLatitude,
    longitude: quarterLongitude,
    parentCellId: formatCellId(parentLatitude, parentLongitude),
  };
}

/** Step encoded in `europe-v1-0.5-...` and `europe-v1-0.25-...` sweep ids. */
export function stepFromSweepId(sweepId: string): GridStep | null {
  const match = /^europe-v\d+-(0\.25|0\.5)(?:-|$)/.exec(sweepId);
  if (match?.[1] === "0.25") return DETAIL_STEP;
  if (match?.[1] === "0.5") return COARSE_STEP;
  return null;
}
