import { type Activity, type Coordinate, pathForRun } from './utils';

type Point = [number, number];
type Area = [west: number, south: number, east: number, north: number];

export const OVERLAP_AREAS = {
  hangzhou: {
    label: '杭州城区',
    bounds: [119.95, 30.12, 120.34, 30.45] as Area,
  },
  campuses: {
    label: '玉泉–紫金港周边',
    bounds: [120.035, 30.23, 120.155, 30.34] as Area,
  },
  all: { label: '全部地点', bounds: undefined },
};

export type OverlapArea = keyof typeof OVERLAP_AREAS;

export const OVERLAP_GRID_METERS = 75;
const METERS_PER_DEGREE = 111195;
const EAST_METERS_PER_DEGREE = METERS_PER_DEGREE * Math.cos(Math.PI / 6);
const MAX_GPS_GAP = 450;
const MIN_TRIP_METERS = 1000;
const MIN_POINT_SPACING = 32;
const MIN_UNIQUE_DAYS = 2;
const MAX_CHAIN_EDGES = 24;
const RESULT_LIMIT = 10;

const toCell = ([x, y]: Point): Point => [
  Math.round(x / OVERLAP_GRID_METERS),
  Math.round(y / OVERLAP_GRID_METERS),
];
const project = ([lon, lat]: Coordinate): Point => [
  lon * EAST_METERS_PER_DEGREE,
  lat * METERS_PER_DEGREE,
];
const cellToCoordinate = ([x, y]: Point): Coordinate => [
  (x * OVERLAP_GRID_METERS) / EAST_METERS_PER_DEGREE,
  (y * OVERLAP_GRID_METERS) / METERS_PER_DEGREE,
];
const keyFor = ([x, y]: Point) => `${x},${y}`;
const validPoint = ([lon, lat]: Coordinate) =>
  Math.abs(lon) <= 180 && Math.abs(lat) <= 85;
const inArea = ([lon, lat]: Coordinate, area?: Area) =>
  !area ||
  (lon >= area[0] && lat >= area[1] && lon <= area[2] && lat <= area[3]);

type TraversedEdge = { key: string; from: Point; to: Point };
type Edge = TraversedEdge & { first: number; repeats?: number[] };
type Candidate = TraversedEdge & { activities: number[]; days: number };

export type OverlapSegment = {
  id: string;
  points: Coordinate[];
  length: number;
  activities: number;
  days: number;
  sampleActivity: Activity;
  edgeKeys: string[];
};

export type OverlapResult = { segments: OverlapSegment[]; considered: number };

const activityEdges = (
  path: Coordinate[],
  area?: Area,
  sample?: {
    edge: (_from: Point, _to: Point, _length: number) => void;
    crossing: (_key: string, _fraction: number) => void;
  }
) => {
  const edges = new Map<string, TraversedEdge>();
  let anchor: Point | undefined;
  for (const coordinate of path) {
    if (!validPoint(coordinate)) {
      anchor = undefined;
      continue;
    }

    const point = project(coordinate);
    const previous = anchor;
    if (!previous) {
      anchor = point;
      continue;
    }
    const dx = point[0] - previous[0];
    const dy = point[1] - previous[1];
    const gap = Math.hypot(dx, dy);
    if (gap < MIN_POINT_SPACING) continue;
    anchor = point;
    if (gap > MAX_GPS_GAP) continue;
    sample?.edge(previous, point, gap);

    // Sample within the grid scale so a sparse line still visits the cells it crosses.
    const steps = Math.ceil(gap / (OVERLAP_GRID_METERS / 3));
    let from = toCell(previous);
    let fromKey = keyFor(from);
    for (let step = 1; step <= steps; step++) {
      const to = toCell([
        previous[0] + (dx * step) / steps,
        previous[1] + (dy * step) / steps,
      ]);
      const toKey = keyFor(to);
      if (fromKey === toKey) continue;
      const key =
        fromKey < toKey ? `${fromKey}|${toKey}` : `${toKey}|${fromKey}`;
      sample?.crossing(key, (step - 0.5) / steps);
      if (
        !edges.has(key) &&
        inArea(cellToCoordinate(from), area) &&
        inArea(cellToCoordinate(to), area)
      ) {
        edges.set(key, { key, from, to });
      }
      from = to;
      fromKey = toKey;
    }
  }
  return edges;
};

const distinctDays = (indices: number[], dates: string[]) => {
  let last = '';
  let count = 0;
  for (const index of indices) {
    if (dates[index] !== last) count++;
    last = dates[index];
  }
  return count;
};

const intersect = (a: number[], b: number[]) => {
  const result: number[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      result.push(a[i++]);
      j++;
    } else if (a[i] < b[j]) i++;
    else j++;
  }
  return result;
};

const samePoint = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1];
const movesForward = (before: Point, at: Point, after: Point) =>
  (at[0] - before[0]) * (after[0] - at[0]) +
    (at[1] - before[1]) * (after[1] - at[1]) >=
  0;

export const analyzeRouteOverlap = (
  activities: Activity[],
  year: string,
  area: OverlapArea
): OverlapResult => {
  const scope = OVERLAP_AREAS[area].bounds;
  const records = activities
    .filter(
      (activity) =>
        activity.distance >= MIN_TRIP_METERS &&
        (year === 'all' || activity.start_date_local.startsWith(`${year}-`))
    )
    .sort((a, b) => a.start_date_local.localeCompare(b.start_date_local));
  const dates = records.map((activity) =>
    activity.start_date_local.slice(0, 10)
  );
  const seenIds = new Set<number>();
  const edges = new Map<string, Edge>();
  let considered = 0;

  records.forEach((activity, index) => {
    if (seenIds.has(activity.run_id)) return;
    seenIds.add(activity.run_id);
    const traversed = activityEdges(pathForRun(activity), scope);
    if (!traversed.size) return;
    considered++;
    for (const edge of traversed.values()) {
      const existing = edges.get(edge.key);
      if (existing) (existing.repeats ??= []).push(index);
      else edges.set(edge.key, { ...edge, first: index });
    }
  });

  const candidates: Candidate[] = [];
  const adjacent = new Map<string, Candidate[]>();
  for (const edge of edges.values()) {
    if (!edge.repeats) continue;
    const hits = [edge.first, ...edge.repeats];
    const days = distinctDays(hits, dates);
    if (days < MIN_UNIQUE_DAYS) continue;
    const candidate: Candidate = { ...edge, activities: hits, days };
    candidates.push(candidate);
    for (const end of [edge.from, edge.to]) {
      const vertex = keyFor(end);
      const existing = adjacent.get(vertex);
      if (existing) existing.push(candidate);
      else adjacent.set(vertex, [candidate]);
    }
  }

  candidates.sort(
    (a, b) =>
      b.activities.length - a.activities.length ||
      b.days - a.days ||
      a.key.localeCompare(b.key)
  );
  const used = new Set<string>();
  const segments: OverlapSegment[] = [];

  for (const seed of candidates) {
    // A joined segment can never have greater support than its seed edge.
    if (
      segments.length === RESULT_LIMIT &&
      seed.activities.length < segments[RESULT_LIMIT - 1].activities
    )
      break;
    if (used.has(seed.key)) continue;
    const visited = new Set([keyFor(seed.from), keyFor(seed.to)]);
    const points = [seed.from, seed.to];
    const joined = [seed.key];
    let shared = seed.activities;
    const minimumShared = Math.max(2, Math.ceil(shared.length * 0.7));

    // Keep the same supporting activities along the whole chain to avoid joining at a busy junction alone.
    for (const atStart of [false, true]) {
      while (joined.length < MAX_CHAIN_EDGES) {
        const end = atStart ? points[0] : points[points.length - 1];
        const previous = atStart ? points[1] : points[points.length - 2];
        let best:
          | { edge: Candidate; next: Point; common: number[] }
          | undefined;
        for (const edge of adjacent.get(keyFor(end)) ?? []) {
          const next = samePoint(edge.from, end) ? edge.to : edge.from;
          if (
            used.has(edge.key) ||
            visited.has(keyFor(next)) ||
            !movesForward(previous, end, next)
          )
            continue;
          const common = intersect(shared, edge.activities);
          if (
            common.length < minimumShared ||
            (best && best.common.length >= common.length) ||
            distinctDays(common, dates) < MIN_UNIQUE_DAYS
          )
            continue;
          best = { edge, next, common };
        }
        if (!best) break;
        if (atStart) points.unshift(best.next);
        else points.push(best.next);
        joined.push(best.edge.key);
        visited.add(keyFor(best.next));
        shared = best.common;
      }
    }

    joined.forEach((key) => used.add(key));
    let length = 0;
    for (let i = 1; i < points.length; i++)
      length +=
        Math.hypot(
          points[i][0] - points[i - 1][0],
          points[i][1] - points[i - 1][1]
        ) * OVERLAP_GRID_METERS;
    segments.push({
      id: seed.key,
      points: points.map(cellToCoordinate),
      length,
      activities: shared.length,
      days: distinctDays(shared, dates),
      sampleActivity: records[shared[shared.length - 1]],
      edgeKeys: joined,
    });
    segments.sort(
      (a, b) =>
        b.activities - a.activities || b.days - a.days || b.length - a.length
    );
    if (segments.length > RESULT_LIMIT) segments.pop();
  }

  return { segments, considered };
};

// Show a real GPS example of the grid matches instead of drawing links between cell centers.
export const overlapSample = (segment: OverlapSegment): Coordinate[][] => {
  const edges = new Set(segment.edgeKeys);
  type Section = {
    points: Point[];
    distances: number[];
    spans: [number, number][];
  };
  const sections: Section[] = [];
  let current: Section | undefined;
  let start = 0;
  let length = 0;
  activityEdges(pathForRun(segment.sampleActivity), undefined, {
    edge: (from, to, distance) => {
      if (current?.points.at(-1) !== from) {
        current = { points: [from], distances: [0], spans: [] };
        sections.push(current);
      }
      start = current.distances.at(-1)!;
      length = distance;
      current.points.push(to);
      current.distances.push(start + length);
    },
    crossing: (key, fraction) => {
      if (!current || !edges.has(key)) return;
      const middle = start + length * fraction;
      const low = Math.max(0, middle - OVERLAP_GRID_METERS / 2);
      const high = middle + OVERLAP_GRID_METERS / 2;
      const last = current.spans.at(-1);
      // Follow the actual GPS record between nearby hits. Sections never bridge GPS gaps.
      if (last && low - last[1] <= OVERLAP_GRID_METERS) last[1] = high;
      else current.spans.push([low, high]);
    },
  });

  const geographic = ([x, y]: Point): Coordinate => [
    x / EAST_METERS_PER_DEGREE,
    y / METERS_PER_DEGREE,
  ];
  return sections.flatMap(({ points, distances, spans }) => {
    let i = 1;
    const at = (distance: number): Coordinate => {
      while (i < distances.length - 1 && distances[i] < distance) i++;
      const before = points[i - 1];
      const after = points[i];
      const fraction =
        (distance - distances[i - 1]) / (distances[i] - distances[i - 1]);
      return geographic([
        before[0] + (after[0] - before[0]) * fraction,
        before[1] + (after[1] - before[1]) * fraction,
      ]);
    };
    return spans.map(([low, high]) => {
      const first = at(low);
      const line = [first];
      const end = Math.min(high, distances.at(-1)!);
      while (distances[i] < end) {
        line.push(geographic(points[i]));
        i++;
      }
      line.push(at(end));
      return line;
    });
  });
};
