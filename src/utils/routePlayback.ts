import type { Coordinate } from './utils';

const EARTH_RADIUS_METERS = 6371008.8;
const DEG_TO_RAD = Math.PI / 180;
export const PLAYBACK_VIEW_BOX = '0 0 800 360';
export const PLAYBACK_CHUNK_SEGMENTS = 128;

export const playbackHref = (activityIds: readonly number[]) => {
  const params = new URLSearchParams({ view: 'playback' });
  for (const id of activityIds) params.append('activity', String(id));
  return '/route-studies?' + params.toString();
};

export interface PlaybackRoute {
  coordinates: Coordinate[];
  distances: number[];
  length: number;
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
  const retained: Coordinate[] = [];
  const distances: number[] = [];
  const distanceAtPoint: number[] = [];
  let length = 0;
  let previous: Coordinate | undefined;
  for (const point of route) {
    if (isValidPoint(point)) {
      // Connect consecutive recorded positions, including across signal loss.
      const step = previous ? distanceBetween(previous, point) : 0;
      if (!previous || step > 2) {
        length += step;
        retained.push(point);
        distances.push(length);
        previous = point;
      }
    }
    distanceAtPoint.push(length);
  }
  if (!length) return null;

  const anchor = retained[0][0];
  const coordinates = retained.map(
    ([lon, lat]): Coordinate => [
      anchor + wrappedLongitude(lon - anchor),
      Math.max(-85, Math.min(85, lat)),
    ]
  );
  return {
    coordinates,
    distances,
    length,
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

export const distanceAtPlaybackElapsed = (
  route: PlaybackRoute,
  timeline: ReturnType<typeof buildPlaybackTimeline>,
  elapsed: number,
  duration: number
) => {
  if (elapsed <= 0) return 0;
  if (elapsed >= duration) return route.length;
  const fraction = elapsed / duration;
  return timeline
    ? playbackDistanceAtTime(timeline, timeline.duration * fraction)
    : route.length * fraction;
};

export const playbackFrame = (route: PlaybackRoute, distance: number) => {
  const progress = Math.max(0, Math.min(distance, route.length));
  if (progress <= 0) {
    return {
      coordinate: route.coordinates[0],
      completeVertices: 0,
    };
  }
  if (progress >= route.length) {
    return {
      coordinate: route.coordinates.at(-1)!,
      completeVertices: route.coordinates.length,
    };
  }
  let lower = 0;
  let upper = route.coordinates.length - 1;
  while (upper - lower > 1) {
    const middle = Math.floor((upper + lower) / 2);
    if (route.distances[middle] < progress) lower = middle;
    else upper = middle;
  }

  const length = route.distances[upper] - route.distances[lower];
  const fraction = length ? (progress - route.distances[lower]) / length : 0;
  const [startLongitude, startLatitude] = route.coordinates[lower];
  const [endLongitude, endLatitude] = route.coordinates[upper];
  const startY = mercatorLatitude(startLatitude);
  const coordinate: Coordinate = [
    startLongitude + (endLongitude - startLongitude) * fraction,
    Math.atan(
      Math.sinh(startY + (mercatorLatitude(endLatitude) - startY) * fraction)
    ) / DEG_TO_RAD,
  ];
  return {
    coordinate,
    completeVertices: lower + 1,
  };
};

export const playbackChunkCount = (coordinates: Coordinate[]) =>
  Math.ceil((coordinates.length - 1) / PLAYBACK_CHUNK_SEGMENTS);

export const playbackChunkProgress = (
  route: PlaybackRoute,
  frame: ReturnType<typeof playbackFrame>
) => {
  const { coordinates } = route;
  if (frame.completeVertices >= coordinates.length)
    return { completed: playbackChunkCount(coordinates), tail: [] };

  const completed = Math.floor(
    Math.max(0, frame.completeVertices - 1) / PLAYBACK_CHUNK_SEGMENTS
  );
  const tail = [
    ...coordinates.slice(
      completed * PLAYBACK_CHUNK_SEGMENTS,
      frame.completeVertices
    ),
    frame.coordinate,
  ];
  return { completed, tail };
};
