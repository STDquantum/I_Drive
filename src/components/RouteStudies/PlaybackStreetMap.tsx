import { useMemo } from 'react';
import { Layer, Source } from 'react-map-gl/maplibre';
import type { FeatureCollection, LineString, Point } from 'geojson';
import { PLAYBACK_VIEW_BOX } from '@/utils/routePlayback';
import type { Coordinate } from '@/utils/utils';
import type { ActivePlaybackFrame, PlaybackTrack } from './RoutePlayer';
import RouteStudyMap, { studyBounds, type StudyBounds } from './RouteStudyMap';

const mercatorY = (latitude: number) =>
  Math.asinh(Math.tan((Math.max(-85, Math.min(85, latitude)) * Math.PI) / 180));

const START_COLOR = '#a3e635';
const END_COLOR = '#fb7185';

const PlaybackSketch = ({
  baseline,
  played,
  endpoints,
  bounds,
  follow,
}: {
  baseline: FeatureCollection<LineString>;
  played: FeatureCollection<LineString | Point>;
  endpoints: FeatureCollection<Point>;
  bounds: StudyBounds;
  follow?: Coordinate;
}) => {
  const scale =
    Math.min(
      748 / (((bounds[1][0] - bounds[0][0]) * Math.PI) / 180 || 1e-9),
      308 / (mercatorY(bounds[1][1]) - mercatorY(bounds[0][1]) || 1e-9)
    ) * (follow ? 3 : 1);
  const centerX =
    ((follow?.[0] ?? (bounds[1][0] + bounds[0][0]) / 2) * Math.PI) / 180;
  const centerY = follow
    ? mercatorY(follow[1])
    : (mercatorY(bounds[1][1]) + mercatorY(bounds[0][1])) / 2;
  const project = ([lon, lat]: number[]) => [
    400 + ((lon * Math.PI) / 180 - centerX) * scale,
    180 - (mercatorY(lat) - centerY) * scale,
  ];
  return (
    <svg
      viewBox={PLAYBACK_VIEW_BOX}
      className="block w-full"
      role="img"
      aria-label="回放轨迹图"
    >
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {baseline.features.map(({ geometry, properties, id }) => (
          <polyline
            key={id}
            points={geometry.coordinates
              .map((point) => project(point).join(','))
              .join(' ')}
            stroke={properties?.color}
            strokeOpacity={0.55}
            strokeWidth={2.5}
          />
        ))}
        {[...endpoints.features, ...played.features].map(
          ({ geometry, properties, id }) => {
            if (geometry.type === 'LineString')
              return (
                <polyline
                  key={id}
                  points={geometry.coordinates
                    .map((point) => project(point).join(','))
                    .join(' ')}
                  stroke={properties?.color}
                  strokeWidth={4}
                />
              );
            const [x, y] = project(geometry.coordinates);
            return (
              <circle
                key={id}
                cx={x}
                cy={y}
                r={5}
                fill={properties?.color}
                stroke="#0f172a"
                strokeWidth={2}
              />
            );
          }
        )}
      </g>
    </svg>
  );
};

const PlaybackStreetMap = ({
  shown,
  focus,
  frames,
  view,
}: {
  shown: PlaybackTrack[];
  focus: PlaybackTrack;
  frames: ActivePlaybackFrame[];
  view: string;
}) => {
  const baseline = useMemo<FeatureCollection<LineString>>(
    () => ({
      type: 'FeatureCollection',
      features: shown.map(({ activity, coordinates, color }) => ({
        type: 'Feature',
        id: activity.run_id,
        properties: { color },
        geometry: { type: 'LineString', coordinates },
      })),
    }),
    [shown]
  );
  const allBounds = useMemo(
    () =>
      studyBounds(
        baseline.features.flatMap(
          ({ geometry }) => geometry.coordinates as Coordinate[]
        )
      ),
    [baseline]
  );
  const focusBounds = useMemo(() => studyBounds(focus.coordinates), [focus]);
  const bounds = view === 'all' ? allBounds : focusBounds;
  const endpoints = useMemo<FeatureCollection<Point>>(
    () => ({
      type: 'FeatureCollection',
      features: [focus.coordinates[0], focus.coordinates.at(-1)!].map(
        (coordinates, index) => ({
          type: 'Feature',
          id: index,
          properties: { color: index === 0 ? START_COLOR : END_COLOR },
          geometry: { type: 'Point', coordinates },
        })
      ),
    }),
    [focus]
  );
  const focusId = focus.activity.run_id;
  const follow =
    view === 'follow'
      ? frames.find(({ track }) => track.activity.run_id === focusId)?.frame
          .coordinate
      : undefined;
  const played: FeatureCollection<LineString | Point> = {
    type: 'FeatureCollection',
    features: frames.flatMap(({ track, route, frame, current }) => {
      const id = track.activity.run_id;
      const properties = { color: track.color };
      const visible =
        frame.completeVertices >= route.coordinates.length
          ? route.coordinates
          : [
              ...route.coordinates.slice(0, frame.completeVertices),
              frame.coordinate,
            ];
      return [
        ...(visible.length > 1
          ? [
              {
                type: 'Feature' as const,
                id: 'line-' + id,
                properties,
                geometry: { type: 'LineString' as const, coordinates: visible },
              },
            ]
          : []),
        ...(current
          ? [
              {
                type: 'Feature' as const,
                id: 'dot-' + id,
                properties,
                geometry: {
                  type: 'Point' as const,
                  coordinates: frame.coordinate,
                },
              },
            ]
          : []),
      ];
    }),
  };

  return (
    <RouteStudyMap
      bounds={bounds}
      follow={follow}
      label="轨迹回放地图"
      fallback={
        <PlaybackSketch
          baseline={baseline}
          played={played}
          endpoints={endpoints}
          bounds={bounds}
          follow={follow}
        />
      }
    >
      <Source id="playback-outline" type="geojson" data={baseline}>
        <Layer
          id="playback-outline-line"
          type="line"
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{
            'line-color': ['get', 'color'],
            'line-width': 2.5,
            'line-opacity': 0.55,
          }}
        />
      </Source>
      <Source id="playback-endpoints" type="geojson" data={endpoints}>
        <Layer
          id="playback-endpoint-dots"
          type="circle"
          paint={{
            'circle-color': ['get', 'color'],
            'circle-radius': 5,
            'circle-stroke-color': '#0f172a',
            'circle-stroke-width': 1.5,
          }}
        />
      </Source>
      <Source id="playback-progress" type="geojson" data={played}>
        <Layer
          id="playback-progress-line"
          type="line"
          filter={['==', '$type', 'LineString']}
          layout={{ 'line-cap': 'round', 'line-join': 'round' }}
          paint={{ 'line-color': ['get', 'color'], 'line-width': 4 }}
        />
        <Layer
          id="playback-progress-dot"
          type="circle"
          filter={['==', '$type', 'Point']}
          paint={{
            'circle-radius': 6,
            'circle-color': ['get', 'color'],
            'circle-stroke-color': '#0f172a',
            'circle-stroke-width': 2,
          }}
        />
      </Source>
    </RouteStudyMap>
  );
};

export default PlaybackStreetMap;
