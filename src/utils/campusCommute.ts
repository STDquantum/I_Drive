import { pathForRun, type Activity, type Coordinate } from './utils';
import boundaries from '@/static/campus-boundaries.json';

export const CAMPUSES = {
  yuquan: {
    label: '玉泉',
    center: [120.11804, 30.26653] as Coordinate,
    boundary: boundaries.yuquan.ring as Coordinate[],
  },
  zijingang: {
    label: '紫金港',
    center: [120.08128, 30.307] as Coordinate,
    boundary: boundaries.zijingang.ring as Coordinate[],
  },
};

export const DEFAULT_CAMPUS_BUFFER = 100;
export const CAMPUS_BUFFER_OPTIONS: readonly number[] = [0, 50, 100, 200];
const LEGACY_CAMPUS_RADII = [350, 500, 650, 1000, 1500];
type CampusScope = { boundaryBuffer: number } | { legacyRadius: number };

export const campusScopeFromQuery = (
  buffer: string | null,
  radius: string | null
): CampusScope => {
  if (buffer !== null && CAMPUS_BUFFER_OPTIONS.includes(Number(buffer)))
    return { boundaryBuffer: Number(buffer) };
  if (radius !== null && LEGACY_CAMPUS_RADII.includes(Number(radius)))
    return { legacyRadius: Number(radius) };
  return { boundaryBuffer: DEFAULT_CAMPUS_BUFFER };
};

export type CampusDirection = 'north' | 'south';
export type CampusTrip = {
  id: string;
  part: number;
  activity: Activity;
  direction: CampusDirection;
  year: string;
  distance: number;
  segments: Coordinate[][];
  segmentIndexes: number[][];
  transects: number[] | null;
};

const LATITUDE_METERS = 111_195;
const LONGITUDE_METERS = LATITUDE_METERS * Math.cos((30.29 * Math.PI) / 180);
const SECTION_LATITUDES = [30.278, 30.2875, 30.297];
const MAX_DETAIL_GAP = 500;
const MAX_CANDIDATE_GAP = 3500;
const MAX_TRIP_DISTANCE = 18_000;
const MIN_POINT_SPACING = 15;

const toMeters = ([lon, lat]: Coordinate) =>
  [(lon - 120.1) * LONGITUDE_METERS, (lat - 30.29) * LATITUDE_METERS] as const;

const campusAreas = (Object.keys(CAMPUSES) as (keyof typeof CAMPUSES)[]).map(
  (name) => {
    const ring = CAMPUSES[name].boundary.map(toMeters);
    const xs = ring.map(([x]) => x);
    const ys = ring.map(([, y]) => y);
    return {
      name,
      ring,
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      minY: Math.min(...ys),
      maxY: Math.max(...ys),
    };
  }
);

const withinBoundary = (
  x: number,
  y: number,
  area: (typeof campusAreas)[number],
  buffer: number
) => {
  if (
    x < area.minX - buffer ||
    x > area.maxX + buffer ||
    y < area.minY - buffer ||
    y > area.maxY + buffer
  )
    return false;

  let inside = false;
  for (let i = 1; i < area.ring.length; i++) {
    const [x1, y1] = area.ring[i - 1];
    const [x2, y2] = area.ring[i];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = dx * dx + dy * dy;
    if (length === 0) continue;

    if (y1 > y !== y2 > y && x < x1 + ((y - y1) * dx) / dy) inside = !inside;
    const fraction = Math.max(
      0,
      Math.min(1, ((x - x1) * dx + (y - y1) * dy) / length)
    );
    const offsetX = x - x1 - fraction * dx;
    const offsetY = y - y1 - fraction * dy;
    if (offsetX * offsetX + offsetY * offsetY <= buffer * buffer + 1e-8)
      return true;
  }
  return inside;
};

export const campusDistance = (a: Coordinate, b: Coordinate) =>
  Math.hypot((a[0] - b[0]) * LONGITUDE_METERS, (a[1] - b[1]) * LATITUDE_METERS);

const validPoint = ([longitude, latitude]: Coordinate) =>
  Number.isFinite(longitude) &&
  Number.isFinite(latitude) &&
  Math.abs(longitude) <= 180 &&
  Math.abs(latitude) <= 90;

const cleanPath = (points: Coordinate[]) => {
  const cleaned: Coordinate[] = [];
  const indexes: number[] = [];
  const validIndexes = points.flatMap((point, index) =>
    validPoint(point) ? [index] : []
  );
  validIndexes.forEach((index, offset) => {
    const point = points[index];
    const previous = cleaned[cleaned.length - 1];
    const next = points[validIndexes[offset + 1]];
    if (previous && next) {
      const leg = campusDistance(point, previous);
      if (leg < MIN_POINT_SPACING) return;
      // Drop a one-point jump that immediately returns to the preceding spot.
      const returnLeg = campusDistance(point, next);
      if (
        Math.min(leg, returnLeg) > 100 &&
        campusDistance(previous, next) <
          Math.max(35, Math.min(leg, returnLeg) * 0.12)
      )
        return;
    }
    cleaned.push(point);
    indexes.push(index);
  });
  return { points: cleaned, indexes };
};

const splitAtGaps = (points: Coordinate[], indexes: number[]) => {
  const lines = [{ points: [points[0]], indexes: [indexes[0]] }];
  let distance = 0;
  let largestGap = 0;
  for (let i = 1; i < points.length; i++) {
    const leg = campusDistance(points[i - 1], points[i]);
    distance += leg;
    largestGap = Math.max(largestGap, leg);
    if (leg > MAX_DETAIL_GAP) lines.push({ points: [], indexes: [] });
    const current = lines[lines.length - 1];
    current.points.push(points[i]);
    current.indexes.push(indexes[i]);
  }
  const visible = lines.filter((line) => line.points.length > 1);
  return {
    distance,
    largestGap,
    segments: visible.map((line) => line.points),
    segmentIndexes: visible.map((line) => line.indexes),
  };
};

const findCrossing = (
  segments: Coordinate[][],
  latitude: number,
  direction: CampusDirection
) => {
  for (const segment of segments) {
    for (let i = 1; i < segment.length; i++) {
      const [x1, y1] = segment[i - 1];
      const [x2, y2] = segment[i];
      const crosses =
        direction === 'north'
          ? y1 < latitude && y2 >= latitude
          : y1 > latitude && y2 <= latitude;
      if (crosses) return x1 + ((latitude - y1) / (y2 - y1)) * (x2 - x1);
    }
  }
  return null;
};

export const campusAt = (point: Coordinate, scope: CampusScope) => {
  if ('boundaryBuffer' in scope) {
    const [x, y] = toMeters(point);
    return campusAreas.find((area) =>
      withinBoundary(x, y, area, scope.boundaryBuffer)
    )?.name;
  }

  const south = campusDistance(point, CAMPUSES.yuquan.center);
  const north = campusDistance(point, CAMPUSES.zijingang.center);
  if (Math.min(south, north) > scope.legacyRadius) return undefined;
  return south <= north ? 'yuquan' : 'zijingang';
};

// From the last observed sample in one campus area to the first in the next.
// Returning to the same area before reaching the other only updates departure.
export const sliceCampusTrack = (path: Coordinate[], scope: CampusScope) => {
  const { points, indexes } = cleanPath(path);
  const parts: { from: number; to: number; direction: CampusDirection }[] = [];
  let lastCampus: ReturnType<typeof campusAt>;
  let lastInside = 0;
  points.forEach((point, index) => {
    const campus = campusAt(point, scope);
    if (!campus) return;
    if (lastCampus && lastCampus !== campus && index - lastInside > 1) {
      parts.push({
        from: lastInside,
        to: index,
        direction: lastCampus === 'yuquan' ? 'north' : 'south',
      });
    }
    lastCampus = campus;
    lastInside = index;
  });
  return parts.flatMap(({ from, to, direction }) => {
    const { distance, largestGap, segments, segmentIndexes } = splitAtGaps(
      points.slice(from, to + 1),
      indexes.slice(from, to + 1)
    );
    if (distance > MAX_TRIP_DISTANCE || largestGap > MAX_CANDIDATE_GAP)
      return [];
    const transects = SECTION_LATITUDES.map((latitude) =>
      findCrossing(segments, latitude, direction)
    );
    return [
      {
        from,
        to,
        direction,
        distance,
        segments,
        segmentIndexes,
        transects: transects.every(
          (longitude): longitude is number => longitude !== null
        )
          ? transects
          : null,
      },
    ];
  });
};

export const findCampusTrips = (
  activities: Activity[],
  scope: CampusScope = { boundaryBuffer: DEFAULT_CAMPUS_BUFFER }
): CampusTrip[] => {
  const trips: CampusTrip[] = [];
  for (const activity of activities) {
    const parts = sliceCampusTrack(pathForRun(activity), scope);
    parts.forEach(({ from, to, ...part }, index) =>
      trips.push({
        ...part,
        id: `${activity.run_id}-${from}-${to}`,
        part: index + 1,
        activity,
        year: activity.start_date_local.slice(0, 4),
      })
    );
  }
  return trips.sort((a, b) =>
    b.activity.start_date_local.localeCompare(a.activity.start_date_local)
  );
};

export type CampusCorridor = {
  representative: CampusTrip;
  trips: CampusTrip[];
};

const transectOffsets = (a: number[], b: number[]) =>
  a.map(
    (longitude, index) => Math.abs(longitude - b[index]) * LONGITUDE_METERS
  );

export const groupCampusCorridors = (trips: CampusTrip[]): CampusCorridor[] => {
  const groups: CampusCorridor[] = [];
  for (const trip of trips) {
    if (!trip.transects) continue;
    let closest: CampusCorridor | undefined;
    let bestOffset = Infinity;
    for (const group of groups) {
      const offsets = transectOffsets(
        trip.transects,
        group.representative.transects!
      );
      // A small average difference must not hide a distinct middle section.
      if (offsets.some((offset) => offset > 300)) continue;
      const overallOffset = offsets.reduce((sum, offset) => sum + offset, 0);
      if (overallOffset < bestOffset) {
        bestOffset = overallOffset;
        closest = group;
      }
    }
    if (closest) closest.trips.push(trip);
    else groups.push({ representative: trip, trips: [trip] });
  }
  return groups.sort((a, b) => b.trips.length - a.trips.length);
};
