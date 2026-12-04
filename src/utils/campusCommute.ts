import { pathForRun, type Activity, type Coordinate } from './utils';

export const CAMPUSES = {
  yuquan: { label: '玉泉', center: [120.11804, 30.26653] as Coordinate },
  zijingang: { label: '紫金港', center: [120.08128, 30.307] as Coordinate },
};

export type CampusDirection = 'north' | 'south';
export type CampusTrip = {
  activity: Activity;
  direction: CampusDirection;
  year: string;
  distance: number;
  segments: Coordinate[][];
  transects: number[] | null;
};

const LATITUDE_METERS = 111_195;
const LONGITUDE_METERS = LATITUDE_METERS * Math.cos((30.29 * Math.PI) / 180);
const SECTION_LATITUDES = [30.278, 30.2875, 30.297];
const MAX_DETAIL_GAP = 500;
const MAX_TRIP_DISTANCE = 18_000;
const MIN_POINT_SPACING = 15;

export const campusDistance = (a: Coordinate, b: Coordinate) =>
  Math.hypot((a[0] - b[0]) * LONGITUDE_METERS, (a[1] - b[1]) * LATITUDE_METERS);

const validPoint = ([longitude, latitude]: Coordinate) =>
  Number.isFinite(longitude) &&
  Number.isFinite(latitude) &&
  Math.abs(longitude) <= 180 &&
  Math.abs(latitude) <= 90;

const cleanPath = (points: Coordinate[]) => {
  const cleaned: Coordinate[] = [];
  points.forEach((point, index) => {
    const previous = cleaned[cleaned.length - 1];
    const next = points[index + 1];
    if (previous && next) {
      const leg = campusDistance(point, previous);
      if (leg < MIN_POINT_SPACING) return;
      // Drop a one-point jump that immediately returns to the preceding spot.
      if (leg > 100 && campusDistance(previous, next) < 35) return;
    }
    cleaned.push(point);
  });
  return cleaned;
};

const splitAtGaps = (points: Coordinate[]) => {
  const segments = [[points[0]]];
  let distance = 0;
  for (let i = 1; i < points.length; i++) {
    const leg = campusDistance(points[i - 1], points[i]);
    distance += leg;
    if (leg > MAX_DETAIL_GAP) segments.push([]);
    segments[segments.length - 1].push(points[i]);
  }
  return {
    distance,
    segments: segments.filter((segment) => segment.length > 1),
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

const matchDirection = (
  from: Coordinate,
  to: Coordinate,
  radius: number
): CampusDirection | null => {
  const closeToA = campusDistance(from, CAMPUSES.yuquan.center);
  const closeToB = campusDistance(from, CAMPUSES.zijingang.center);
  const endToA = campusDistance(to, CAMPUSES.yuquan.center);
  const endToB = campusDistance(to, CAMPUSES.zijingang.center);
  if (closeToA <= radius && endToB <= radius) return 'north';
  if (closeToB <= radius && endToA <= radius) return 'south';
  return null;
};

export const findCampusTrips = (
  activities: Activity[],
  radius: number
): CampusTrip[] => {
  const trips: CampusTrip[] = [];
  for (const activity of activities) {
    const path = pathForRun(activity).filter(validPoint);
    if (path.length < 2) continue;
    const direction = matchDirection(path[0], path[path.length - 1], radius);
    if (!direction) continue;
    const { distance, segments } = splitAtGaps(cleanPath(path));
    if (Math.max(distance, activity.distance) > MAX_TRIP_DISTANCE) continue;
    const transects = SECTION_LATITUDES.map((latitude) =>
      findCrossing(segments, latitude, direction)
    );
    trips.push({
      activity,
      direction,
      year: activity.start_date_local.slice(0, 4),
      distance,
      segments,
      transects: transects.every(
        (longitude): longitude is number => longitude !== null
      )
        ? transects
        : null,
    });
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
