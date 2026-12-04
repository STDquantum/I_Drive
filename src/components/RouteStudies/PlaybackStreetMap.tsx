import { useLayoutEffect, useMemo, useRef } from 'react';
import { Layer, Source, useMap, type MapRef } from 'react-map-gl/maplibre';
import type { FeatureCollection, LineString, Point } from 'geojson';
import {
  PLAYBACK_CHUNK_SEGMENTS,
  PLAYBACK_VIEW_BOX,
  playbackChunkProgress,
  type playbackFrame,
} from '@/utils/routePlayback';
import type { Coordinate } from '@/utils/utils';
import type { PlayableTrack, PlaybackTrack } from './RoutePlayer';
import RouteStudyMap, { studyBounds, type StudyBounds } from './RouteStudyMap';

const mercatorY = (latitude: number) =>
  Math.asinh(Math.tan((Math.max(-85, Math.min(85, latitude)) * Math.PI) / 180));

const START_COLOR = '#a3e635';
const END_COLOR = '#fb7185';
const CHUNK_SOURCE = 'playback-chunks';

const PlaybackChunks = ({
  data,
  completed,
}: {
  data: FeatureCollection<LineString>;
  completed: number;
}) => {
  const { current: map } = useMap();
  const applied = useRef<{
    source: ReturnType<MapRef['getSource']>;
    count: number;
  }>();

  useLayoutEffect(() => {
    if (!map) return;
    const update = () => {
      const source = map.getSource(CHUNK_SOURCE);
      if (!source) return;
      const previous = applied.current;
      const count = previous?.source === source ? previous.count : 0;
      for (
        let id = Math.min(count, completed);
        id < Math.max(count, completed);
        id++
      )
        map.setFeatureState(
          { source: CHUNK_SOURCE, id },
          { played: id < completed }
        );
      applied.current = { source, count: completed };
    };

    const onSourceData = ({ sourceId }: { sourceId?: string }) => {
      if (sourceId === CHUNK_SOURCE) update();
    };
    update();
    map.on('sourcedata', onSourceData);
    return () => {
      map.off('sourcedata', onSourceData);
    };
  }, [completed, map]);

  return (
    <Source id={CHUNK_SOURCE} type="geojson" data={data}>
      <Layer
        id="playback-chunk-lines"
        type="line"
        layout={{ 'line-cap': 'round', 'line-join': 'round' }}
        paint={{
          'line-color': ['get', 'color'],
          'line-width': 4,
          'line-opacity': [
            'case',
            ['boolean', ['feature-state', 'played'], false],
            1,
            0,
          ],
        }}
      />
    </Source>
  );
};

const PlaybackSketch = ({
  baseline,
  played,
  chunks,
  completed,
  endpoints,
  bounds,
  follow,
}: {
  baseline: FeatureCollection<LineString>;
  played: FeatureCollection<LineString | Point>;
  chunks: FeatureCollection<LineString>;
  completed: number;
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
        {[
          ...endpoints.features,
          ...chunks.features.slice(0, completed),
          ...played.features,
        ].map(({ geometry, properties, id }) => {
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
        })}
      </g>
    </svg>
  );
};

const PlaybackStreetMap = ({
  shown,
  focus,
  tracks,
  activeIndex,
  frame,
  view,
}: {
  shown: PlaybackTrack[];
  focus: PlaybackTrack;
  tracks: PlayableTrack[];
  activeIndex: number;
  frame?: ReturnType<typeof playbackFrame>;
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
          id: 'endpoint-' + index,
          properties: { color: index === 0 ? START_COLOR : END_COLOR },
          geometry: { type: 'Point', coordinates },
        })
      ),
    }),
    [focus]
  );
  const { chunks, offsets } = useMemo(() => {
    const chunks: FeatureCollection<LineString> = {
      type: 'FeatureCollection',
      features: [],
    };
    const offsets = tracks.map(({ track, route }) => {
      const first = chunks.features.length;
      for (
        let start = 0;
        start < route.coordinates.length - 1;
        start += PLAYBACK_CHUNK_SEGMENTS
      ) {
        chunks.features.push({
          type: 'Feature',
          id: chunks.features.length,
          properties: { color: track.color },
          geometry: {
            type: 'LineString',
            coordinates: route.coordinates.slice(
              start,
              start + PLAYBACK_CHUNK_SEGMENTS + 1
            ),
          },
        });
      }
      return first;
    });
    return { chunks, offsets };
  }, [tracks]);

  const active = tracks[activeIndex];
  const { played, completed } = useMemo(() => {
    const played: FeatureCollection<LineString | Point> = {
      type: 'FeatureCollection',
      features: [],
    };
    if (!active || !frame) return { played, completed: 0 };

    const { completed, tail } = playbackChunkProgress(active.route, frame);
    const properties = { color: active.track.color };
    if (tail.length > 1)
      played.features.push({
        type: 'Feature',
        id: 'line',
        properties,
        geometry: { type: 'LineString', coordinates: tail },
      });
    // The marker and line tip share one small source update, including on seeks.
    played.features.push({
      type: 'Feature',
      id: 'dot',
      properties,
      geometry: { type: 'Point', coordinates: frame.coordinate },
    });
    return { played, completed: offsets[activeIndex] + completed };
  }, [active, activeIndex, frame, offsets]);
  const follow = view === 'follow' ? frame?.coordinate : undefined;

  return (
    <RouteStudyMap
      bounds={bounds}
      follow={follow}
      label="轨迹回放地图"
      fallback={
        <PlaybackSketch
          baseline={baseline}
          played={played}
          chunks={chunks}
          completed={completed}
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
      <PlaybackChunks data={chunks} completed={completed} />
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
