import streets from '@/static/campus-streets.json';
import type { CampusTrip } from './campusCommute';

const CELL_SIZE = 80;
const MAX_OFFSET = 42;
const MAX_GPS_STEP = 180;
const SAMPLE_SPACING = 24;

const project = ([lon, lat]: number[]) => ({
  x: (lon - 120.1) * 96_100,
  y: (lat - 30.28) * 111_195,
});

const cellKey = (x: number, y: number) => `${x},${y}`;

interface StreetSegment {
  name: string;
  x: number;
  y: number;
  ux: number;
  uy: number;
  length: number;
}

const indexStreets = () => {
  const grid = new Map<string, StreetSegment[]>();
  for (const { name, points } of streets) {
    for (let i = 1; i < points.length; i++) {
      const from = project(points[i - 1]);
      const to = project(points[i]);
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const length = Math.hypot(dx, dy);
      if (!length) continue;
      const segment = {
        name,
        ...from,
        ux: dx / length,
        uy: dy / length,
        length,
      };
      const minX = Math.floor(
        (Math.min(from.x, to.x) - MAX_OFFSET) / CELL_SIZE
      );
      const maxX = Math.floor(
        (Math.max(from.x, to.x) + MAX_OFFSET) / CELL_SIZE
      );
      const minY = Math.floor(
        (Math.min(from.y, to.y) - MAX_OFFSET) / CELL_SIZE
      );
      const maxY = Math.floor(
        (Math.max(from.y, to.y) + MAX_OFFSET) / CELL_SIZE
      );
      for (let x = minX; x <= maxX; x++) {
        for (let y = minY; y <= maxY; y++) {
          const key = cellKey(x, y);
          const cell = grid.get(key);
          if (cell) cell.push(segment);
          else grid.set(key, [segment]);
        }
      }
    }
  }
  return grid;
};

let streetIndex: ReturnType<typeof indexStreets> | undefined;

const nearbyStreet = (x: number, y: number, ux: number, uy: number) => {
  const grid = (streetIndex ??= indexStreets());
  const segments =
    grid.get(cellKey(Math.floor(x / CELL_SIZE), Math.floor(y / CELL_SIZE))) ??
    [];
  let best = MAX_OFFSET;
  let name: string | undefined;
  for (const segment of segments) {
    if (Math.abs(ux * segment.ux + uy * segment.uy) < 0.8) continue;
    const dx = x - segment.x;
    const dy = y - segment.y;
    const along = Math.max(
      0,
      Math.min(segment.length, dx * segment.ux + dy * segment.uy)
    );
    const offset = Math.hypot(dx - segment.ux * along, dy - segment.uy * along);
    if (offset < best) {
      best = offset;
      name = segment.name;
    }
  }
  return name;
};

export interface StreetVisit {
  trip: CampusTrip;
  meters: number;
}

export const findCampusStreetMatches = (trips: CampusTrip[]) => {
  const byStreet = new Map<string, StreetVisit[]>();
  for (const trip of trips) {
    const totals = new Map<string, { meters: number; longest: number }>();
    for (const leg of trip.segments) {
      let previousStreet: string | undefined;
      let consecutive = 0;
      for (let i = 1; i < leg.length; i++) {
        const from = project(leg[i - 1]);
        const to = project(leg[i]);
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const length = Math.hypot(dx, dy);
        if (length < 1 || length > MAX_GPS_STEP) {
          previousStreet = undefined;
          consecutive = 0;
          continue;
        }
        const steps = Math.ceil(length / SAMPLE_SPACING);
        const spacing = length / steps;
        for (let step = 0; step < steps; step++) {
          const fraction = (step + 0.5) / steps;
          const name = nearbyStreet(
            from.x + dx * fraction,
            from.y + dy * fraction,
            dx / length,
            dy / length
          );
          if (name !== previousStreet) consecutive = 0;
          previousStreet = name;
          if (!name) continue;
          consecutive += spacing;
          const stats = totals.get(name) ?? { meters: 0, longest: 0 };
          stats.meters += spacing;
          stats.longest = Math.max(stats.longest, consecutive);
          totals.set(name, stats);
        }
      }
    }
    for (const [name, stats] of totals) {
      if (stats.meters < 150 || stats.longest < 90) continue;
      const visits = byStreet.get(name);
      const visit = { trip, meters: stats.meters };
      if (visits) visits.push(visit);
      else byStreet.set(name, [visit]);
    }
  }
  return [...byStreet.entries()]
    .map(([name, visits]) => ({ name, visits }))
    .sort(
      (a, b) =>
        b.visits.length - a.visits.length || a.name.localeCompare(b.name, 'zh')
    );
};
