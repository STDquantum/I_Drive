import type { Coordinate } from './utils';

const EARTH_RADIUS_METERS = 6371008.8;
const DEG_TO_RAD = Math.PI / 180;
const TRACK_WIDTH = 800;
const TRACK_HEIGHT = 360;
const TRACK_PADDING = 26;

export const PLAYBACK_VIEW_BOX = '0 0 800 360';

type ScreenPoint = [number, number];

interface PlaybackLeg {
  coordinates: Coordinate[];
  points: ScreenPoint[];
  distances: number[];
  length: number;
  offset: number;
  line: string;
  vertexEnds: number[];
}

export interface PlaybackRoute {
  legs: PlaybackLeg[];
  length: number;
  gapCount: number;
  distanceAtPoint: number[];
}

const wrappedLongitude = (degrees: number) =>
  ((((degrees + 180) % 360) + 360) % 360) - 180;

const isValidPoint = (point: Coordinate) =>
  Number.isFinite(point[0]) &&
  Number.isFinite(point[1]) &&
  Math.abs(point[0]) <= 180 &&
  Math.abs(point[1]) <= 90;

const distanceBetween = (from: Coordinate, to: Coordinate) => {
  const latitude = ((to[1] - from[1]) * DEG_TO_RAD) / 2;
  const longitude = (wrappedLongitude(to[0] - from[0]) * DEG_TO_RAD) / 2;
  const chord =
    Math.sin(latitude) ** 2 +
    Math.cos(from[1] * DEG_TO_RAD) *
      Math.cos(to[1] * DEG_TO_RAD) *
      Math.sin(longitude) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(chord)));
};

const mercatorLatitude = (latitude: number) =>
  Math.asinh(Math.tan(Math.max(-85, Math.min(85, latitude)) * DEG_TO_RAD));

export const buildPlaybackRoute = (
  route: Coordinate[]
): PlaybackRoute | null => {
  const steps = route.slice(1).map((point, index) => {
    const previous = route[index];
    return isValidPoint(previous) && isValidPoint(point)
      ? distanceBetween(previous, point)
      : Infinity;
  });

  const measuredSteps = steps.filter(
    (step) => step > 2 && Number.isFinite(step)
  );
  if (!measuredSteps.length) return null;

  measuredSteps.sort((a, b) => a - b);
  const medianStep = measuredSteps[Math.floor((measuredSteps.length - 1) / 2)];
  const maximumStep = Math.max(300, medianStep * 12);
  const jumps = new Set<number>();

  // Discard both sides of an isolated spike. A gap never becomes a straight connector.
  for (let index = 1; index < steps.length; index++) {
    const incoming = steps[index - 1];
    const outgoing = steps[index];
    if (
      Math.min(incoming, outgoing) > Math.max(75, medianStep * 4) &&
      Number.isFinite(incoming + outgoing) &&
      distanceBetween(route[index - 1], route[index + 1]) <
        Math.min(incoming, outgoing) * 0.15
    ) {
      jumps.add(index - 1);
      jumps.add(index);
    }
  }

  const rawLegs: { points: Coordinate[]; distances: number[] }[] = [];
  const distanceAtPoint = [0];
  let playedLength = 0;
  let previousLeg: { points: Coordinate[]; distances: number[] } | undefined;
  let lastEnd: Coordinate | undefined;
  steps.forEach((step, index) => {
    distanceAtPoint[index + 1] = playedLength;
    const start = route[index];
    const end = route[index + 1];
    if (step > maximumStep || jumps.has(index)) {
      previousLeg = undefined;
      lastEnd = undefined;
      return;
    }
    if (step <= 2) return;

    if (!previousLeg) {
      previousLeg = { points: [start], distances: [0] };
      rawLegs.push(previousLeg);
    }
    // Small movements skipped between retained edges do not need duplicate vertices.
    const incremental = lastEnd ? distanceBetween(lastEnd, end) : step;
    playedLength += incremental;
    distanceAtPoint[index + 1] = playedLength;
    previousLeg.points.push(end);
    previousLeg.distances.push(
      previousLeg.distances[previousLeg.distances.length - 1] + incremental
    );
    lastEnd = end;
  });

  if (!rawLegs.length) return null;

  const anchor = rawLegs[0].points[0][0];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const projected = rawLegs.map((leg) =>
    leg.points.map(([longitude, latitude]) => {
      const x = wrappedLongitude(longitude - anchor) * DEG_TO_RAD;
      const y = mercatorLatitude(latitude);
      minX = Math.min(x, minX);
      minY = Math.min(y, minY);
      maxX = Math.max(x, maxX);
      maxY = Math.max(y, maxY);
      return [x, y] as ScreenPoint;
    })
  );
  const scale = Math.min(
    (TRACK_WIDTH - 2 * TRACK_PADDING) / (maxX - minX || 1e-9),
    (TRACK_HEIGHT - 2 * TRACK_PADDING) / (maxY - minY || 1e-9)
  );

  let routeLength = 0;
  const legs = rawLegs.map((leg, index) => {
    const points = projected[index].map(
      ([x, y]): ScreenPoint => [
        Number((TRACK_WIDTH / 2 + (x - (minX + maxX) / 2) * scale).toFixed(3)),
        Number((TRACK_HEIGHT / 2 - (y - (minY + maxY) / 2) * scale).toFixed(3)),
      ]
    );
    let line = '';
    const vertexEnds = points.map(([x, y], pointIndex) => {
      line += `${pointIndex === 0 ? 'M' : ' L'}${x} ${y}`;
      return line.length;
    });
    const length = leg.distances[leg.distances.length - 1];
    const offset = routeLength;
    routeLength += length;
    return {
      coordinates: leg.points.map(
        ([lon, lat]): Coordinate => [
          anchor + wrappedLongitude(lon - anchor),
          lat,
        ]
      ),
      points,
      distances: leg.distances,
      length,
      offset,
      line,
      vertexEnds,
    };
  });

  return {
    legs,
    length: routeLength,
    gapCount: legs.length - 1,
    distanceAtPoint,
  };
};

export const buildPlaybackTimeline = (
  route: PlaybackRoute,
  times: (number | null)[]
) => {
  if (times.length !== route.distanceAtPoint.length) return null;
  const start = times.find((time) => time !== null);
  if (start === undefined || start === null) return null;
  const samples = times.flatMap((time, index) =>
    time === null
      ? []
      : [{ time: time - start, distance: route.distanceAtPoint[index] }]
  );
  const duration = samples.at(-1)?.time ?? 0;
  return duration > 0 ? { samples, duration } : null;
};

export const playbackDistanceAtTime = (
  timeline: NonNullable<ReturnType<typeof buildPlaybackTimeline>>,
  time: number
) => {
  const { samples, duration } = timeline;
  if (time <= 0) return samples[0].distance;
  if (time >= duration) return samples[samples.length - 1].distance;
  let low = 0;
  let high = samples.length - 1;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (samples[middle].time <= time) low = middle;
    else high = middle;
  }
  const from = samples[low];
  const to = samples[high];
  return (
    from.distance +
    (to.distance - from.distance) * ((time - from.time) / (to.time - from.time))
  );
};

export const playbackFrame = (route: PlaybackRoute, distance: number) => {
  const progress = Math.max(0, Math.min(distance, route.length));
  const legIndex = route.legs.findIndex(
    (entry) => entry.offset + entry.length >= progress
  );
  const leg = route.legs[legIndex];

  const inLeg = progress - leg.offset;
  if (inLeg <= 0)
    return {
      legIndex,
      position: leg.points[0],
      coordinate: leg.coordinates[0],
      completeVertices: 0,
      line: '',
    };
  if (progress === leg.offset + leg.length) {
    return {
      legIndex,
      position: leg.points[leg.points.length - 1],
      coordinate: leg.coordinates[leg.coordinates.length - 1],
      completeVertices: leg.coordinates.length,
      line: leg.line,
    };
  }
  let lower = 0;
  let upper = leg.points.length - 1;
  while (upper - lower > 1) {
    const middle = Math.floor((upper + lower) / 2);
    if (leg.distances[middle] < inLeg) lower = middle;
    else upper = middle;
  }

  const from = leg.points[lower];
  const to = leg.points[upper];
  const length = leg.distances[upper] - leg.distances[lower];
  const fraction = length ? (inLeg - leg.distances[lower]) / length : 0;
  const position: ScreenPoint = [
    Number((from[0] + (to[0] - from[0]) * fraction).toFixed(3)),
    Number((from[1] + (to[1] - from[1]) * fraction).toFixed(3)),
  ];
  const [startLongitude, startLatitude] = leg.coordinates[lower];
  const [endLongitude, endLatitude] = leg.coordinates[upper];
  const startY = mercatorLatitude(startLatitude);
  const coordinate: Coordinate = [
    startLongitude + (endLongitude - startLongitude) * fraction,
    Math.atan(
      Math.sinh(startY + (mercatorLatitude(endLatitude) - startY) * fraction)
    ) / DEG_TO_RAD,
  ];
  // End the actual SVG geometry at the same point as the marker.
  return {
    legIndex,
    position,
    coordinate,
    completeVertices: lower + 1,
    line: `${leg.line.slice(0, leg.vertexEnds[lower])} L${position[0]} ${position[1]}`,
  };
};
